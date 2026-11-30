(() => {
  'use strict';
  window.__agyUsage?.dispose();

  const {t} = window.__agyI18n;
  const language = 'zh-CN';
  const labelFor = key => t(key === 'quota' ? 'quotaPools' : key);
  const percent = new Intl.NumberFormat(language, {maximumFractionDigits: 2});
  const percentage = new Intl.NumberFormat(language, {style: 'percent', maximumFractionDigits: 2});
  const integer = new Intl.NumberFormat(language);
  const clock = new Intl.DateTimeFormat(language, {hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false});
  const calendar = new Intl.DateTimeFormat(language, {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false});
  const duration = unit => new Intl.NumberFormat(language, {style: 'unit', unit, unitDisplay: 'short'});
  const hoursFormat = duration('hour');
  const minutesFormat = duration('minute');
  const formatPct = value => percentage.format(value / 100);
  const element = (tag, value = '', className = '') => {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  };
  const button = (value, className) => {
    const node = element('button', value, className);
    node.type = 'button';
    return node;
  };

  const style = element('style', /*__AGY_USAGE_CSS__*/ '');
  document.head.append(style);
  const trigger = button(t('quota'), 'agy-usage-trigger');
  trigger.setAttribute('popovertarget', 'agy-usage-panel');
  trigger.title = t('usage');
  const contextTrigger = button('', 'agy-usage-trigger agy-context-trigger');
  contextTrigger.setAttribute('popovertarget', 'agy-usage-panel');
  const vial = element('span', '', 'agy-context-vial');
  vial.setAttribute('aria-hidden', 'true');
  const contextLabel = element('span');
  contextTrigger.append(vial, contextLabel);
  const panel = element('section', '', 'agy-usage-panel');
  for (const node of [panel, trigger, contextTrigger]) node.dataset.agyUsageOwned = '';
  panel.id = 'agy-usage-panel';
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('aria-labelledby', 'agy-usage-heading');
  const header = element('header', '', 'agy-usage-header');
  const heading = element('h2', t('usage'));
  heading.id = 'agy-usage-heading';
  const plan = element('span', '', 'agy-usage-plan');
  const close = button('×', 'agy-usage-close');
  close.setAttribute('aria-label', t('close'));
  close.setAttribute('popovertarget', panel.id);
  close.setAttribute('popovertargetaction', 'hide');
  header.append(heading, plan, close);
  const contextSection = element('section', '', 'agy-usage-section agy-context-section');
  const contextInfo = element('div');
  contextSection.append(element('h3', t('context')), contextInfo);

  const sections = element('div', '', 'agy-usage-sections');
  const quotaSection = element('section', '', 'agy-usage-section');
  const quotaHeading = element('div', '', 'agy-usage-row');
  const quotaStatus = element('span', '', 'agy-usage-status');
  quotaHeading.append(element('h3', t('quotaPools')), quotaStatus);
  const pools = element('div', '', 'agy-usage-pools');
  const help = element('details', '', 'agy-usage-help');
  const helpTitle = element('summary', t('quotaHelp'));
  help.append(helpTitle, element('p', t('quotaHelpText')));
  quotaSection.append(quotaHeading, pools, help);
  const metricSection = element('section', '', 'agy-usage-section');
  const metricHeading = element('div', '', 'agy-usage-row');
  const metricStatus = element('span', '', 'agy-usage-status');
  metricHeading.append(element('h3', t('metrics')), metricStatus);
  const metrics = element('div', '', 'agy-usage-grid');
  metricSection.append(metricHeading, metrics);
  const settings = element('details', '', 'agy-usage-settings');
  const layoutEditor = element('div');
  settings.append(element('summary', t('customLayout')), layoutEditor);
  panel.append(header, contextSection, sections, settings);
  document.body.append(panel);

  let snapshot;
  let layout;
  let pending;
  let signature;
  let dirty = true;
  let interval;
  let anchor = trigger;

  function arrange() {
    for (const key of layout.sections) sections.append(key === 'quota' ? quotaSection : metricSection);
  }

  function updateTrigger(buckets) {
    const usable = (buckets || []).filter(bucket => !bucket.stale);
    const preference = layout?.quota_window;
    const matched = preference && preference !== 'min'
      ? usable.filter(bucket => bucket.window === preference) : usable;
    const target = matched.length ? matched : usable;
    const label = target.length ? `${t('quota')} ${formatPct(Math.min(...target.map(bucket => bucket.remaining)))}` : t('quota');
    if (trigger.textContent !== label) trigger.textContent = label;
  }

  function renderEditor(focus) {
    layoutEditor.replaceChildren();
    const triggerGroup = element('div', '', 'agy-usage-options');
    const triggerRow = element('div', '', 'agy-usage-option');
    const triggerSelect = element('select', '', 'agy-usage-select');
    triggerSelect.setAttribute('aria-label', t('quotaTriggerWindow'));
    for (const [value, text] of [['min', t('quotaWindowMin')], ['5h', t('fiveHours')], ['weekly', t('weekly')]]) {
      const option = element('option', text);
      option.value = value;
      triggerSelect.append(option);
    }
    triggerSelect.value = layout.quota_window || 'min';
    triggerSelect.addEventListener('change', () => {
      layout.quota_window = triggerSelect.value;
      pending = JSON.stringify(layout);
      updateTrigger(snapshot?.buckets);
    });
    triggerRow.append(element('span', t('quotaTriggerWindow')), triggerSelect);
    triggerGroup.append(triggerRow);
    layoutEditor.append(triggerGroup);
    for (const [key, title] of [['sections', t('sectionOrder')], ['metrics', t('metricOrder')]]) {
      const list = element('div', '', 'agy-usage-options');
      list.append(element('h4', title));
      layout[key].forEach((id, index, items) => {
        const row = element('div', '', 'agy-usage-option');
        const label = element(key === 'metrics' ? 'label' : 'span');
        if (key === 'metrics') {
          const input = element('input');
          input.type = 'checkbox';
          input.checked = !layout.hidden.includes(id);
          input.addEventListener('change', () => {
            layout.hidden = input.checked ? layout.hidden.filter(hidden => hidden !== id) : [...layout.hidden, id];
            pending = JSON.stringify(layout);
            renderMetrics();
          });
          label.append(input);
        }
        label.append(labelFor(id));
        row.append(label);
        for (const [direction, symbol, title] of [[-1, '↑', t('up')], [1, '↓', t('down')]]) {
          const move = button(symbol);
          const destination = index + direction;
          const control = `${title} · ${labelFor(id)}`;
          move.setAttribute('aria-label', control);
          move.disabled = destination < 0 || destination >= items.length;
          move.addEventListener('click', () => {
            [items[index], items[destination]] = [items[destination], items[index]];
            pending = JSON.stringify(layout);
            arrange();
            renderMetrics();
            renderEditor(destination + direction < 0 || destination + direction >= items.length
              ? `${t(direction < 0 ? 'down' : 'up')} · ${labelFor(id)}` : control);
          });
          row.append(move);
        }
        list.append(row);
      });
      layoutEditor.append(list);
    }
    if (focus) [...layoutEditor.querySelectorAll('button')].find(node => node.getAttribute('aria-label') === focus)?.focus();
  }

  function renderMetrics() {
    if (!layout) return;
    const {session = {}, buckets = [], conversation} = snapshot || {};
    metricStatus.textContent = [session.running ? t('running') : '', session.model].filter(Boolean).join(' · ');
    const usable = buckets.filter(bucket => !bucket.stale);
    const input = (session.input ?? 0) + (session.cache_read ?? 0);
    const speed = value => value == null ? null : `${percent.format(value)} tok/s`;
    const values = {
      speed: speed(session.speed), ttft: session.ttft == null ? null : `${percent.format(session.ttft)} s`,
      average_speed: speed(session.average_speed),
      tokens: session.output == null ? null : integer.format(input + session.output),
      cache: input > 0 ? formatPct(100 * (session.cache_read ?? 0) / input) : null,
      remaining: usable.length ? formatPct(Math.min(...usable.map(bucket => bucket.remaining))) : null
    };
    const visible = layout.metrics.filter(key => !layout.hidden.includes(key));
    metrics.replaceChildren(...visible.map(key => {
      const cell = element('div', '', 'agy-usage-metric');
      const value = element('strong', values[key] ?? '—');
      cell.append(element('span', labelFor(key)), value);
      if (key === 'tokens' && session.output != null) {
        value.title = t('tokenHint', integer.format(input), integer.format(session.cache_read ?? 0), integer.format(session.output));
      }
      if (key === 'speed' || key === 'average_speed') value.title = t('rateHint');
      return cell;
    }));
    if (!visible.length || !conversation) metrics.append(element('p', t(visible.length ? 'openConversation' : 'enableMetrics'), 'agy-usage-muted'));
  }

  function renderQuotas() {
    const {buckets = [], fetched, stale} = snapshot || {};
    plan.textContent = snapshot?.plan || '';
    quotaStatus.textContent = fetched ? t(stale ? 'stale' : 'updated', clock.format(fetched * 1000)) : '';
    help.hidden = !buckets.length;
    helpTitle.textContent = !stale && buckets.some(b => !b.stale && b.reset) && !buckets.some(b => b.rate != null)
      ? t('notEnoughSamples') : t('quotaHelp');
    pools.replaceChildren();
    if (!buckets.length) {
      pools.append(element('p', t(snapshot ? 'quotaMissing' : 'loading'), 'agy-usage-muted'));
      return;
    }
    const groups = new Map();
    for (const bucket of buckets) {
      if (!groups.has(bucket.pool)) {
        const group = element('article', '', 'agy-usage-pool');
        group.append(element('h4', bucket.label));
        groups.set(bucket.pool, group);
        pools.append(group);
      }
      const row = element('div', '', 'agy-usage-bucket');
      const caption = element('div', '', 'agy-usage-row');
      const windowLabel = ({'5h': t('fiveHours'), weekly: t('weekly')})[bucket.window] || bucket.window || t('quota');
      const balance = element('span', '', 'agy-usage-balance');
      balance.append(element('span', t('used', formatPct(100 - bucket.remaining))),
        element('strong', t('left', formatPct(bucket.remaining))));
      caption.append(element('span', windowLabel), balance);
      const bar = element('div', '', 'agy-usage-meter');
      bar.setAttribute('aria-hidden', 'true');
      if (bucket.stale) bar.dataset.stale = '';
      const used = element('span', '', 'agy-usage-used');
      used.style.width = `${100 - bucket.remaining}%`;
      const reserved = element('span', '', 'agy-usage-reserved');
      reserved.style.width = `${bucket.estimate || 0}%`;
      bar.append(used, reserved);
      const meta = element('div', '', 'agy-usage-row agy-usage-meta');
      const reset = element('span', t('resetUnknown'));
      if (bucket.reset) {
        reset.dataset.reset = String(bucket.reset);
        reset.title = t('resetsAt', calendar.format(bucket.reset * 1000));
      }
      const rate = bucket.rate == null ? '' : t('rate', percent.format(bucket.rate));
      const estimate = bucket.estimate == null ? '' : t('reserved', formatPct(bucket.estimate));
      meta.append(reset, element('span', [estimate, rate].filter(Boolean).join(' · ')));
      row.append(caption, bar, meta);
      if (bucket.forecast != null) row.append(element('div', bucket.exhaust_at ?
        t('exhaust', calendar.format(bucket.exhaust_at * 1000)) : t('atReset', formatPct(bucket.forecast)), 'agy-usage-forecast'));
      groups.get(bucket.pool).append(row);
    }
    updateCountdowns();
  }

  function updateCountdowns() {
    for (const node of pools.querySelectorAll('[data-reset]')) {
      const minutes = Math.ceil((Number(node.dataset.reset) - Date.now() / 1000) / 60);
      const hours = Math.floor(minutes / 60);
      const value = [hours > 0 ? hoursFormat.format(hours) : null, minutesFormat.format(minutes % 60)].filter(Boolean).join(' ');
      const label = minutes <= 0 ? t('resetDue') : t('resetsIn', value);
      if (node.textContent !== label) node.textContent = label;
    }
  }

  const contextColors = ['#63a6f9', '#827edc', '#56bcde', '#5d8ed0', '#a18ad2', '#79c6ad', '#7e9caf', '#e2a381', '#9ca4b6'];
  const groupKinds = ['chat_messages', 'system_prompt', 'tools', 'mcp_tools', 'rules', 'skills', 'plugins', 'subagents'];
  function renderContext() {
    const {context, subagents, input, cache_read, output} = snapshot?.session || {};
    contextInfo.replaceChildren();
    if (context) {
      const occupancy = 100 * context.used / context.limit;
      const total = `${integer.format(context.used)} / ${integer.format(context.limit)}`;
      const hero = element('div', '', 'agy-context-hero');
      const gauge = element('div', '', 'agy-context-gauge');
      gauge.setAttribute('aria-hidden', 'true');
      const tube = element('div', '', 'agy-context-vial agy-context-vial-detail');
      tube.style.setProperty('--fill', `${Math.min(100, occupancy)}%`);
      tube.toggleAttribute('data-critical', occupancy >= 85);
      const ticks = element('div', '', 'agy-context-ticks');
      for (const share of [.75, .5, .25]) {
        ticks.append(element('span', `${percent.format(context.limit * share / 1000)}k`));
      }
      gauge.append(tube, ticks);
      const stats = element('div', '', 'agy-context-stats');
      const caption = element('div', '', 'agy-usage-row agy-context-caption');
      caption.append(element('strong', formatPct(occupancy)), element('span', total));
      stats.append(caption);
      hero.append(gauge, stats);
      contextInfo.append(hero);
      const counts = new Map();
      for (const group of context.groups) {
        const kind = groupKinds.includes(group.kind) ? group.kind : 'other';
        counts.set(kind, (counts.get(kind) || 0) + group.tokens);
      }
      const slices = [...counts].sort((a, b) => b[1] - a[1]);
      const sum = slices.reduce((total, [, tokens]) => total + tokens, 0);
      if (sum) {
        const bar = element('div', '', 'agy-usage-meter agy-context-meter');
        bar.setAttribute('aria-hidden', 'true');
        const breakdown = element('div', '', 'agy-context-groups');
        for (const [kind, tokens] of slices) {
          const color = contextColors[groupKinds.includes(kind) ? groupKinds.indexOf(kind) : 8];
          const slice = element('span');
          slice.style.width = `${100 * tokens / sum}%`;
          slice.style.background = color;
          bar.append(slice);
          const entry = element('div', '', 'agy-context-group');
          const dot = element('i');
          dot.style.background = color;
          entry.append(dot, element('span', t(kind)), element('strong', integer.format(tokens)));
          breakdown.append(entry);
        }
        stats.append(bar, breakdown);
      }
    } else contextInfo.append(element('p', t('contextEmpty'), 'agy-usage-muted'));
    if (subagents?.count) {
      const attribution = element('div', '', 'agy-context-attribution agy-usage-row');
      const main = output == null ? '—' : integer.format((input ?? 0) + (cache_read ?? 0) + output);
      const child = subagents.measured ? integer.format(subagents.tokens) : '—';
      attribution.append(element('span', `${t('mainAgent')} · ${main}`),
        element('span', `${t('subagents')} · ${child} (${t('measured', subagents.measured, subagents.count)})`));
      contextInfo.append(attribution);
    }
  }

  function position() {
    const rect = anchor.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const above = rect.top;
    const opensAbove = below < 330 && above > below;
    panel.style.top = opensAbove ? 'auto' : `${Math.round(rect.bottom + 8)}px`;
    panel.style.bottom = opensAbove ? `${Math.round(innerHeight - rect.top + 8)}px` : 'auto';
    panel.style.right = `${Math.max(12, Math.min(Math.round(innerWidth - rect.right), innerWidth - 417))}px`;
    panel.style.maxHeight = `${Math.max(50, (opensAbove ? above : below) - 20)}px`;
  }

  function render() {
    if (!dirty) return;
    dirty = false;
    renderContext();
    renderQuotas();
    renderMetrics();
  }
  for (const control of [trigger, contextTrigger]) control.addEventListener('click', () => { anchor = control; });
  panel.addEventListener('beforetoggle', event => {
    clearInterval(interval);
    if (event.newState === 'open') {
      anchor = event.source || anchor;
      render();
      position();
      updateCountdowns();
      interval = setInterval(updateCountdowns, 15000);
    }
  });
  window.addEventListener('resize', position);

  window.__agyUsage = {
    publish(next, saved) {
      const currentRoute = location.pathname.match(/^\/c\/([^/]+)$/)?.[1];
      const visible = node => node.getClientRects().length;
      const pane = [...document.querySelectorAll('[data-testid="conversation-view"]')]
        .find(node => visible(node) && (!node.dataset.cascadeId || node.dataset.cascadeId === currentRoute));
      const toolbar = [...(pane || document).querySelectorAll('[data-testid="pane-titlebar-toolbar"]')].find(visible) ||
        [...document.querySelectorAll('[data-testid="pane-titlebar-toolbar"]')].find(visible);
      const model = [...(pane || document).querySelectorAll('[data-testid="model-selector-trigger"]')].find(visible);
      const row = model?.parentElement;
      if (contextTrigger.parentElement !== (row || null)) {
        if (anchor === contextTrigger && panel.matches(':popover-open')) panel.hidePopover();
        if (row) row.append(contextTrigger);
        else contextTrigger.remove();
      }
      if (trigger.parentElement !== toolbar) {
        if (anchor === trigger && panel.matches(':popover-open')) panel.hidePopover();
        if (toolbar) toolbar.prepend(trigger);
        else trigger.remove();
      }
      if (next?.conversation && next.conversation !== currentRoute) next = null;
      if (next && !next.conversation && currentRoute) next = {...next, conversation: currentRoute};
      const stored = JSON.stringify(saved);
      if (pending === stored) pending = null;
      if (!pending && stored !== JSON.stringify(layout)) {
        layout = saved;
        arrange();
        renderEditor();
      }
      const nextSignature = JSON.stringify([next, layout]);
      if (nextSignature !== signature) {
        snapshot = next;
        signature = nextSignature;
        dirty = true;
        if (panel.matches(':popover-open')) render();
        updateTrigger(next?.buckets);
        const context = next?.session?.context;
        const fill = context ? 100 * context.used / context.limit : 0;
        const amount = context ? formatPct(fill) : '—';
        if (contextLabel.textContent !== amount) contextLabel.textContent = amount;
        const contextTitle = context ? `${t('context')} · ${integer.format(context.used)} / ${integer.format(context.limit)}` : `${t('context')} · ${t('contextEmpty')}`;
        if (contextTrigger.title !== contextTitle) {
          contextTrigger.title = contextTitle;
          contextTrigger.setAttribute('aria-label', contextTitle);
        }
        vial.style.setProperty('--fill', `${Math.min(100, fill)}%`);
        vial.toggleAttribute('data-critical', fill >= 85);
      }
      return pending ? JSON.parse(pending) : null;
    },
    dispose() {
      clearInterval(interval);
      window.removeEventListener('resize', position);
      trigger.remove();
      contextTrigger.remove();
      panel.remove();
      style.remove();
    }
  };
})();
