(() => {
  'use strict';
  window.__agyWorkbench?.dispose();
  const {t} = window.__agyI18n;
  const root = document.documentElement;
  const test = id => `[data-testid="${id}"]`;
  const one = (id, scope = document) => scope.querySelector(test(id));
  const visible = node => node?.getClientRects().length > 0;
  const shown = (id, scope = document) => [...scope.querySelectorAll(test(id))].find(visible);
  const editable = '[contenteditable="true"]';
  const nativeItem = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], button';
  const managed = '[data-agy-workbench-owned]';
  const overlayOwned = managed + ', [data-agy-progress-owned], [data-agy-usage-owned]';
  const hostControls = [
    'pane-titlebar-toolbar', 'agent-input-box', 'conversation-view', 'model-selector-trigger',
    'model-selector-panel', 'model-selector-effort-header', 'model-selector-effort-option',
    'changed-files-card', 'changed-files-card-header', 'conversation-list-sidebar', 'project-header-actions',
    'side-panel-new-tab-button', 'aux-panel-plus-dropdown-trigger', 'toggle-aux-sidebar',
  ].map(test).concat('[data-testid^="new-tab-card-"]', '[data-testid^="side-panel-plus-"]', '[data-sidebar-section-drop-id]').join(', ');
  const abort = new AbortController();
  const listen = (target, type, handler, options) => target.addEventListener(type, handler, {...options, signal: abort.signal});
  const element = (tag, text = '', className = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  };
  const button = (label, action, className = '') => {
    const node = element('button', label, className);
    node.type = 'button';
    if (action) node.addEventListener('click', action);
    return node;
  };
  const opt = (label, value) => Object.assign(element('option', label), {value});
  const style = element('style', /*__AGY_WORKBENCH_CSS__*/ '');
  document.head.append(style);

  const trigger = button(t('workbench'), null, 'agy-wb-button');
  const panel = element('section', '', 'agy-wb-surface agy-wb-panel');
  const tree = element('section', '', 'agy-wb-tree');
  const sprite = element('div', '', 'agy-wb-sprite');
  const invoked = element('span', '', 'agy-wb-model');
  const menu = element('div', '', 'agy-wb-surface agy-wb-context-menu');
  for (const node of [trigger, panel, tree, sprite, invoked, menu]) node.dataset.agyWorkbenchOwned = '';
  panel.id = 'agy-workbench';
  menu.id = 'agy-workbench-actions';
  panel.popover = menu.popover = 'auto';
  panel.setAttribute('aria-label', t('workbench'));
  menu.setAttribute('aria-label', t('shortcuts'));
  trigger.setAttribute('popovertarget', panel.id);
  sprite.setAttribute('aria-hidden', 'true');
  document.body.append(panel, menu);

  const title = element('h2', t('workbench'));
  const close = button('×', () => panel.hidePopover());
  close.setAttribute('aria-label', t('close'));
  const head = element('header', '', 'agy-wb-heading');
  head.append(title, close);
  panel.append(head);

  let saved, preferences, sent, frame, activeComposer, activeConversation, diff, request;
  let fileURL, previewGeneration = 0, model = '', folderSelection = '', projectSelection = '';
  let pendingNative, nativeTimer;
  let modelPlate;
  const knownProjects = new Map();
  const system = matchMedia('(prefers-color-scheme: dark)');

  function change(key, value) {
    preferences = {...preferences, [key]: value};
    applyAppearance();
    schedule();
  }

  function field(label, node) {
    const row = element('label', '', 'agy-wb-field');
    node.setAttribute('aria-label', label);
    row.append(element('span', label), node);
    return row;
  }

  const appearance = element('div', '', 'agy-wb-appearance');
  const controls = {};
  function select(key, values) {
    const node = element('select');
    for (const [value, label] of values) node.append(opt(label, value));
    node.addEventListener('change', () => change(key, key === 'prop' ? Number(node.value) : node.value));
    controls[key] = node;
    appearance.append(field(t(key), node));
  }
  function toggle(key, container, label = key) {
    const node = element('input');
    node.type = 'checkbox';
    node.addEventListener('change', () => change(key, node.checked));
    controls[key] = node;
    container.append(field(t(label), node));
  }
  select('theme', ['system', 'slate', 'coal', 'obsidian', 'frost', 'paper'].map(key => [key, t(key)]));
  select('picker', ['flat', 'keys', 'native'].map(key => [key, t(key)]));
  toggle('glow', appearance);
  select('pet', ['off', 'rover', 'finch', 'sprout'].map(key => [key, t(key)]));
  select('prop', Array.from({length: 12}, (_, i) => [i, t(i ? `prop${i}` : 'off')]));
  panel.append(appearance);

  const actions = element('div', '', 'agy-wb-actions');
  const filePicker = element('input');
  filePicker.type = 'file';
  filePicker.hidden = true;
  filePicker.addEventListener('change', () => {
    const file = filePicker.files[0];
    filePicker.value = '';
    if (file) showFile(file);
  });
  const filePreview = element('div', '', 'agy-wb-file-preview');
  filePreview.hidden = true;
  function clearFile() {
    ++previewGeneration;
    filePreview.hidden = true;
    filePreview.replaceChildren();
    if (fileURL) URL.revokeObjectURL(fileURL);
    fileURL = null;
  }
  async function showFile(file) {
    clearFile();
    const generation = previewGeneration;
    const label = element('header', '', 'agy-wb-heading');
    const closeFile = button('×', clearFile);
    closeFile.setAttribute('aria-label', t('close'));
    label.append(element('strong', file.name), closeFile);
    filePreview.hidden = false;
    filePreview.append(label);
    const extension = file.name.split('.').at(-1).toLowerCase();
    let media;
    if (/^(avif|bmp|gif|ico|jpe?g|png|svg|webp)$/.test(extension)) media = element('img');
    if (/^(mp4|m4v|webm|ogv|mov)$/.test(extension)) media = element('video');
    if (/^(mp3|m4a|aac|flac|ogg|opus|wav)$/.test(extension)) media = element('audio');
    if (extension === 'pdf') media = element('object');
    if (media) {
      fileURL = URL.createObjectURL(extension === 'pdf' ? file.slice(0, file.size, 'application/pdf') : file);
      if (extension === 'pdf') {
        media.type = 'application/pdf';
        media.data = fileURL;
        media.append(element('p', t('previewUnavailable')));
      } else {
        media.src = fileURL;
        media.alt = file.name;
        if (media instanceof HTMLMediaElement) {
          media.controls = true;
          media.preload = 'metadata';
        }
        media.addEventListener('error', () => media.replaceWith(element('p', t('previewUnavailable'))), {once: true});
      }
      media.setAttribute('aria-label', file.name);
      filePreview.append(media);
      return;
    }
    let data;
    try { data = await file.slice(0, 256 * 1024).text(); } catch (_) {}
    if (generation !== previewGeneration) return;
    filePreview.append(data == null || data.includes('\0') ? element('p', t('previewUnavailable')) : element('pre', data));
    if (data != null && file.size > 256 * 1024) filePreview.append(element('p', t('previewLimited')));
  }

  function nativeAction(primary, card) {
    pendingNative = {primary, card, opened: new Set()};
    clearTimeout(nativeTimer);
    nativeTimer = setTimeout(() => { pendingNative = null; }, 1200);
    advanceNative();
  }

  function advanceNative() {
    if (!pendingNative) return;
    const {primary, card, opened} = pendingNative;
    const action = shown(primary) || shown(card);
    if (action && !action.matches('[disabled], [aria-disabled="true"]')) {
      pendingNative = null;
      clearTimeout(nativeTimer);
      action.click();
      return;
    }
    const plus = shown('aux-panel-plus-dropdown-trigger');
    const next = [plus, shown('side-panel-new-tab-button'), shown('toggle-aux-sidebar')]
      .find(node => node && !opened.has(node));
    if (!next) return;
    opened.add(next);
    next.click();
    if (next === plus && !shown(primary) && plus.getAttribute('aria-expanded') !== 'true') {
      plus.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}));
    }
  }

  const browserAction = button(t('browser'), () => {
    panel.hidePopover();
    nativeAction('side-panel-plus-new-preview', 'new-tab-card-new-preview');
  });
  const openAction = button(t('openFile'), () => {
    panel.hidePopover();
    nativeAction('side-panel-plus-open-file', 'new-tab-card-open-file');
  });
  actions.append(browserAction, openAction, button(t('previewFile'), () => filePicker.click()), filePicker);
  panel.append(actions, filePreview);

  function editor() {
    return activeComposer?.querySelector(editable);
  }

  function insertCommand(command) {
    const input = editor();
    if (!input) return;
    const composerText = input.textContent.trim();
    if (composerText || input.querySelector('[contenteditable="false"]') ||
        (command === '/btw ' && !activeConversation)) {
      input.focus();
      return;
    }
    input.focus();
    document.execCommand('insertText', false, command);
  }
  const slashAction = button('/', () => { panel.hidePopover(); insertCommand('/'); });
  slashAction.setAttribute('aria-label', t('slash'));
  const sideQuestion = () => insertCommand('/btw ');
  const btwAction = button('/btw', () => { panel.hidePopover(); sideQuestion(); });
  actions.append(slashAction, btwAction);
  const contextActions = element('div', '', 'agy-wb-actions');
  const contextBtw = button(`/btw · ${t('sideQuestion')}`, () => { menu.hidePopover(); sideQuestion(); });
  contextActions.append(contextBtw, button(t('slash'), () => { menu.hidePopover(); insertCommand('/'); }));
  menu.append(contextActions);

  const partitionEditor = element('details', '', 'agy-wb-partition-editor');
  partitionEditor.append(element('summary', t('partitions')));
  toggle('partitions', partitionEditor, 'showPartitions');
  const folderEditor = element('div');
  const folder = element('select');
  folder.setAttribute('aria-label', t('partition'));
  const folderName = element('input');
  folderName.type = 'text';
  folderName.maxLength = 80;
  folderName.placeholder = t('partitionName');
  const folderActions = element('div', '', 'agy-wb-actions');
  function modifyFolder(kind) {
    const name = folderName.value.trim();
    if (!name && kind !== 'remove') { folderName.focus(); return; }
    const folders = preferences.folders;
    if (kind === 'add' && folders.length < 128 && depth(folderSelection) < 3) {
      const id = crypto.randomUUID();
      folderName.value = '';
      const parent = folderSelection || null;
      folderSelection = id;
      change('folders', [...folders, {id, name, parent}]);
    } else if (kind === 'rename') {
      change('folders', folders.map(f => f.id === folderSelection ? {...f, name} : f));
    } else if (kind === 'remove' && folderSelection) {
      const removed = new Set([folderSelection]);
      for (const f of folders) if (removed.has(f.parent)) removed.add(f.id);
      folderSelection = '';
      preferences = {...preferences, projects: Object.fromEntries(
        Object.entries(preferences.projects).filter(([, project]) => !removed.has(project.folder)))};
      change('folders', folders.filter(f => !removed.has(f.id)));
    }
    renderPartitions();
  }
  const add = button(t('addPartition'), () => modifyFolder('add'));
  const rename = button(t('rename'), () => modifyFolder('rename'));
  const remove = button(t('remove'), () => modifyFolder('remove'));
  folderActions.append(add, rename, remove);
  const project = element('select');
  const destination = element('select');
  const assign = button(t('save'), () => {
    if (!projectSelection || !/^[\w.:-]{1,160}$/.test(projectSelection)) return;
    let projects = {...preferences.projects};
    if (destination.value) {
      const name = knownProjects.get(projectSelection) || projects[projectSelection]?.name;
      if (!name || (!projects[projectSelection] && Object.keys(projects).length >= 512)) return;
      projects = {...projects, [projectSelection]: {folder: destination.value, name: name.slice(0, 80)}};
    } else {
      delete projects[projectSelection];
    }
    change('projects', projects);
    renderPartitions();
  });
  folderEditor.append(field(t('partition'), folder), field(t('partitionName'), folderName), folderActions,
    field(t('project'), project), field(t('assignTo'), destination), assign);
  partitionEditor.append(folderEditor);
  panel.append(partitionEditor);

  function depth(key) {
    if (!key) return 0;
    return 1 + depth(preferences.folders.find(f => f.id === key)?.parent);
  }

  function orderedFolders(parent = null) {
    return preferences.folders.filter(f => f.parent === parent).flatMap(f => [f, ...orderedFolders(f.id)]);
  }

  function projectRow(id) {
    return document.querySelector(`[data-sidebar-section-drop-id="${CSS.escape(id)}"]:has(${test('project-header')})`);
  }

  function renderPartitions() {
    folderEditor.hidden = !preferences.partitions;
    if (!preferences.partitions) { tree.remove(); return; }
    const folders = orderedFolders();
    const previous = new Map([...tree.querySelectorAll('details')].map(node => [node.dataset.folder, node.open]));
    folder.replaceChildren(opt(t('rootPartition'), ''));
    destination.replaceChildren(opt(t('unassigned'), ''));
    for (const f of folders) {
      const label = `${'　'.repeat(depth(f.id) - 1)}${f.name}`;
      folder.append(opt(label, f.id));
      destination.append(opt(label, f.id));
    }
    folder.value = folderSelection;
    add.disabled = depth(folderSelection) >= 3 || folders.length >= 128;
    rename.disabled = remove.disabled = !folderSelection;
    const options = new Map(Object.entries(preferences.projects).map(([key, value]) => [key, value.name]));
    for (const [key, name] of knownProjects) options.set(key, name);
    const signature = JSON.stringify([...options]);
    if (project.dataset.signature !== signature) {
      project.replaceChildren(opt(t('chooseProject'), ''));
      for (const [key, name] of options) project.append(opt(name, key));
      project.dataset.signature = signature;
    }
    project.value = projectSelection;
    destination.value = preferences.projects[projectSelection]?.folder || '';
    assign.disabled = !projectSelection;
    tree.replaceChildren();
    tree.setAttribute('aria-label', t('partitions'));
    function appendFolders(host, parent = null) {
      for (const f of preferences.folders.filter(item => item.parent === parent)) {
        const section = element('details');
        section.dataset.folder = f.id;
        section.open = previous.get(f.id) ?? true;
        section.append(element('summary', f.name));
        appendFolders(section, f.id);
        for (const [id, p] of Object.entries(preferences.projects)) {
          if (p.folder !== f.id) continue;
          const link = element('a', knownProjects.get(id) || p.name);
          link.href = `/?project=${encodeURIComponent(id)}`;
          link.addEventListener('click', event => {
            const row = projectRow(id);
            if (!row || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            row.scrollIntoView({block: 'nearest'});
            const header = one('project-header', row);
            if (row.dataset.sidebarSectionCollapsed === 'true') header.click();
            header.focus({preventScroll: true});
          });
          section.append(link);
        }
        host.append(section);
      }
    }
    appendFolders(tree);
  }

  folder.addEventListener('change', () => {
    folderSelection = folder.value;
    folderName.value = preferences.folders.find(f => f.id === folderSelection)?.name || '';
    renderPartitions();
  });
  project.addEventListener('change', () => {
    projectSelection = project.value;
    destination.value = preferences.projects[projectSelection]?.folder || '';
    assign.disabled = !projectSelection;
  });

  const pixelAssets = {
    rover: ['..xxxx..','.xxxxxx.','xx.x..xx','xxxxxxxx','xxyyyyxx','.yyyyyy.','.xx..xx.'],
    finch: ['....xx..','...xxxy.','..xx.xyy','.xxxxxx.','xyyyxx..','.yyyx...','..x.x...'],
    sprout: ['.y...y..','.yy.yy..','..yyy...','...y....','.xxxxxx.','..x..x..','..xxxx..'],
  };
  const props = [
    ['..yy..','.yyyy.','yy..yy','.yy.y.','..xx..'],
    ['..x...','.xxx..','xyyyx.','.xxx..','..x...'],
    ['..yy..','.y..y.','y...y.','y..y..','.yy...'],
    ['..y...','.yyy..','yxyxy.','.yyy..','..y...'],
    ['..yy..','.yyyy.','yyyyyy','..xx..','..xx..'],
    ['...x..','..yxy.','.yxxxy','..xxx.','...x..'],
    ['..yy..','.yyyy.','.yxxxy','.yxxxy','.yyyy.'],
    ['......','.yyyy.','yxxxx.','yxxxx.','.yyyy.'],
    ['.x..x.','xxxxxx','x.yy.x','.xxxx.','..xx..'],
    ['..xx..','.xyyx.','xyyyyx','.y..y.','..xx..'],
    ['...y..','..yy..','.yyyy.','..yy..','.xxxx.'],
  ];
  function draw(pixels, role, dark) {
    const canvas = element('canvas', '', `agy-wb-${role}`);
    canvas.width = Math.max(...pixels.map(row => row.length));
    canvas.height = pixels.length;
    const brush = canvas.getContext('2d');
    if (!brush) return canvas;
    const colors = dark ? {prop: ['#99a9c7', '#ebbb6b'], rover: ['#72b6bf', '#edd59f'],
      finch: ['#df9078', '#f3c96c'], sprout: ['#e09b73', '#9dc585']}
      : {prop: ['#465a78', '#b77625'], rover: ['#317078', '#bda157'],
        finch: ['#9c563d', '#b98a24'], sprout: ['#a66546', '#4a8050']};
    const [primary, accent] = colors[role === 'prop' ? 'prop' : preferences.pet];
    pixels.forEach((row, y) => [...row].forEach((pixel, x) => {
      if (pixel === '.') return;
      brush.fillStyle = pixel === 'x' ? primary : accent;
      brush.fillRect(x, y, 1, 1);
    }));
    return canvas;
  }

  let nativeTheme = null;
  let syncingTheme = false;
  function syncRootDark(dark) {
    if (!preferences) return;
    const body = document.body;
    if (preferences.theme === 'system') {
      if (nativeTheme !== null) {
        syncingTheme = true;
        root.classList.toggle('dark', nativeTheme.dark);
        root.classList.toggle('light', nativeTheme.light);
        body?.classList.toggle('dark', nativeTheme.bodyClassDark);
        body?.classList.toggle('theme-dark', nativeTheme.bodyDark);
        body?.classList.toggle('theme-light', nativeTheme.bodyLight);
        syncingTheme = false;
        nativeTheme = null;
      }
      return;
    }
    if (nativeTheme === null) {
      nativeTheme = {
        dark: root.classList.contains('dark'),
        light: root.classList.contains('light'),
        bodyClassDark: Boolean(body?.classList.contains('dark')),
        bodyDark: Boolean(body?.classList.contains('theme-dark')),
        bodyLight: Boolean(body?.classList.contains('theme-light')),
      };
    }
    const needBody = body && (body.classList.contains('dark') !== dark ||
      body.classList.contains('theme-dark') !== dark || body.classList.contains('theme-light') === dark);
    if (root.classList.contains('dark') !== dark || (dark && root.classList.contains('light')) || needBody) {
      syncingTheme = true;
      root.classList.toggle('dark', dark);
      if (dark) root.classList.remove('light');
      body?.classList.toggle('dark', dark);
      body?.classList.toggle('theme-dark', dark);
      body?.classList.toggle('theme-light', !dark);
      syncingTheme = false;
    }
  }

  function applyAppearance() {
    for (const [key, node] of Object.entries(controls)) {
      if (node.type === 'checkbox') node.checked = preferences[key];
      else node.value = preferences[key];
    }
    controls.prop.disabled = preferences.pet === 'off';
    root.dataset.agyWorkbenchTheme = preferences.theme === 'system' ? (system.matches ? 'slate' : 'frost') : preferences.theme;
    root.dataset.agyWorkbenchPicker = preferences.picker;
    root.toggleAttribute('data-agy-workbench-glow', preferences.glow);
    const dark = ['slate', 'coal', 'obsidian'].includes(root.dataset.agyWorkbenchTheme);
    syncRootDark(dark);
    const signature = `${preferences.pet}:${preferences.prop}:${dark}`;
    if (sprite.dataset.signature !== signature) {
      sprite.dataset.signature = signature;
      sprite.replaceChildren(...(preferences.pet === 'off' ? [] : [draw(pixelAssets[preferences.pet], 'pet', dark)]));
      if (preferences.pet !== 'off' && preferences.prop) sprite.append(draw(props[preferences.prop - 1], 'prop', dark));
    }
  }

  function syncEffort() {
    if (preferences.picker === 'native') {
      document.querySelectorAll('.agy-wb-effort').forEach(node => node.remove());
      return;
    }
    const header = shown('model-selector-effort-header');
    if (!header) return;
    const choices = [...header.parentElement.querySelectorAll(test('model-selector-effort-option'))]
      .map(label => ({label, control: label.closest(nativeItem)}))
      .filter(({control}) => control && !control.matches('[disabled], [aria-disabled="true"], [data-disabled]'));
    if (choices.length < 2) return;
    const names = choices.map(({label}) => label.textContent.trim());
    const signature = JSON.stringify(names);
    const old = header.nextElementSibling;
    if (old?.classList.contains('agy-wb-effort') && old.dataset.signature === signature) return;
    if (old?.classList.contains('agy-wb-effort')) old.remove();
    const scale = element('div', '', 'agy-wb-effort');
    scale.dataset.agyWorkbenchOwned = '';
    scale.dataset.signature = signature;
    scale.toggleAttribute('data-orchestrated', /\borchestrator\b/i.test(
      (shown('model-selector-trigger', activeComposer || document)?.dataset.modelLabel || '')));
    const range = element('input');
    range.type = 'range';
    range.min = 0;
    range.max = choices.length - 1;
    range.value = Math.max(0, choices.findIndex(({control}) => control.matches(
      '[aria-checked="true"], [aria-selected="true"], [data-selected="true"], [data-checked], [data-state="checked"]')));
    range.setAttribute('aria-label', t('effort'));
    const value = element('output', names[range.value]);
    range.setAttribute('aria-valuetext', value.textContent);
    range.addEventListener('input', () => {
      value.textContent = names[range.value];
      range.setAttribute('aria-valuetext', value.textContent);
    });
    range.addEventListener('change', () => {
      const current = choices[range.value].control;
      if (current.isConnected) current.click();
    });
    range.addEventListener('keydown', event => { if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation(); });
    const track = element('div', '', 'agy-wb-effort-track');
    const ticks = element('div', '', 'agy-wb-effort-ticks');
    ticks.setAttribute('aria-hidden', 'true');
    ticks.append(...choices.map(() => element('i')));
    track.append(range, ticks);
    scale.append(track, value);
    header.after(scale);
  }

  const elementModels = [
    {match: /\bhydrogen\b/i, symbol: 'H', col: 1, row: 1},
    {match: /\bcarbon\b/i, symbol: 'C', col: 14, row: 2},
    {match: /\bneon\b/i, symbol: 'Ne', col: 18, row: 2},
    {match: /\bargon\b/i, symbol: 'Ar', col: 18, row: 3},
  ];
  const periods = [
    [1, 18],
    [1, 2, 13, 14, 15, 16, 17, 18],
    [1, 2, 13, 14, 15, 16, 17, 18],
    Array.from({length: 18}, (_, i) => i + 1),
    Array.from({length: 18}, (_, i) => i + 1),
    Array.from({length: 18}, (_, i) => i + 1),
    Array.from({length: 18}, (_, i) => i + 1),
  ];
  const periodicSymbols = [
    'H He',
    'Li Be B C N O F Ne',
    'Na Mg Al Si P S Cl Ar',
    'K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr',
    'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe',
    'Cs Ba La Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn',
    'Fr Ra Ac Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og',
  ].map(period => period.split(' '));

  function removeModelPlate() {
    if (!modelPlate) return;
    const {group, paint, showSelected, keys} = modelPlate;
    group.removeEventListener('pointerover', paint);
    group.removeEventListener('focusin', paint);
    group.removeEventListener('pointerleave', showSelected);
    group.classList.remove('agy-wb-grid');
    group.querySelectorAll('.agy-wb-plate-owned').forEach(node => node.remove());
    for (const {control, label} of keys) {
      delete control.dataset.agyWbKey;
      delete control.dataset.agyWbModelFamily;
      delete control.dataset.agyWbCurrent;
      control.style.removeProperty('--agy-key-column');
      control.style.removeProperty('--agy-key-row');
      if (label == null) control.removeAttribute('aria-label');
      else control.setAttribute('aria-label', label);
    }
    modelPlate = null;
  }

  function syncModelGrid(modelTrigger) {
    const picker = shown('model-selector-panel');
    if (!picker || preferences.picker === 'native') {
      removeModelPlate();
      return;
    }
    const groups = new Map();
    const items = ['model-selector-item', 'model-selector-effort-group', 'model-selector-orchestrator'].map(test).join(', ');
    for (const item of picker.querySelectorAll(items)) {
      const control = item.matches(nativeItem) ? item : item.closest(nativeItem);
      if (!control?.parentElement || !picker.contains(control)) continue;
      const group = control.parentElement;
      if (!groups.has(group)) groups.set(group, new Map());
      const title = item.dataset.modelBase || control.dataset.modelLabel ||
        item.querySelector('.truncate')?.textContent.trim() ||
        [...item.childNodes].filter(node => !node.matches?.(managed)).map(node => node.textContent).join('').trim();
      if (title) groups.get(group).set(control, title);
    }
    const [group, options] = [...groups].sort((a, b) => b[1].size - a[1].size)[0] || [];
    const selection = modelTrigger?.dataset.modelLabel || '';
    if (modelPlate?.group === group && group && modelPlate.selection === selection &&
        options.size === modelPlate.keys.length &&
        modelPlate.keys.every(({control, title}) => options.get(control) === title)) return;
    removeModelPlate();
    if (!group || options.size < 2) return;

    const owned = (tag, text, className) => {
      const node = element(tag, text, className + ' agy-wb-plate-owned');
      node.dataset.agyWorkbenchOwned = '';
      node.setAttribute('aria-hidden', 'true');
      return node;
    };
    const readout = owned('div', '', 'agy-wb-model-readout');
    const readoutSymbol = element('span', '', 'agy-wb-readout-symbol');
    const readoutTitle = element('strong');
    const readoutDetail = element('span');
    const readoutCopy = element('div');
    readoutCopy.append(readoutTitle, readoutDetail);
    readout.append(readoutSymbol, readoutCopy);
    group.append(readout);

    const keys = [];
    const occupied = new Set();
    let auxiliary = 0;
    for (const [control, title] of options) {
      const match = elementModels.find(slot => slot.match.test(title) && !occupied.has(slot.symbol));
      if (match) occupied.add(match.symbol);
      const family = match || /gemini/i.test(title) ? 'element' :
        /orchestrator/i.test(title) ? 'orch' : /claude/i.test(title) ? 'claude' : 'other';
      const short = match?.symbol || (/orchestrator/i.test(title) ? 'Orch' : /opus/i.test(title) ? 'Opus' :
        /sonnet/i.test(title) ? 'Sonnet' : /flash/i.test(title) ? 'Flash' : /gpt/i.test(title) ? 'GPT' : title);
      const detail = one('model-selector-effort-group', control)?.nextElementSibling?.textContent.trim() ||
        one('model-selector-orchestrator-model', control)?.textContent.trim() || '';
      const label = control.getAttribute('aria-label');
      control.setAttribute('aria-label', detail ? `${title} · ${detail}` : title);
      control.dataset.agyWbKey = match ? 'element' : 'auxiliary';
      control.dataset.agyWbModelFamily = family;
      control.style.setProperty('--agy-key-column', match ? match.col : `${1 + 3 * (auxiliary % 6)} / span 3`);
      control.style.setProperty('--agy-key-row', match ? match.row : 8 + Math.floor(auxiliary++ / 6));
      const glyph = owned('span', short, 'agy-wb-key-label');
      control.append(glyph);
      keys.push({control, title, detail, short, family, label, match});
    }
    group.prepend(...periods.flatMap((columns, index) => columns.flatMap((column, slot) => {
      const row = index + 1;
      if ((row <= 3 && column >= 4 && column <= 12) ||
          keys.some(key => key.match?.col === column && key.match.row === row)) return [];
      const cell = owned('span', periodicSymbols[index][slot], 'agy-wb-engraving');
      cell.style.gridArea = `${row} / ${column}`;
      return [cell];
    })));
    const current = keys.find(({control}) => control.matches('[data-selected="true"], [aria-checked="true"], [data-checked]')) ||
      keys.find(({title}) => selection.toLowerCase().startsWith(title.toLowerCase()));
    if (current) current.control.dataset.agyWbCurrent = '';
    const display = key => {
      if (!key) return;
      readout.dataset.agyWbModelFamily = key.family;
      readoutSymbol.textContent = key.short;
      readoutTitle.textContent = key.title;
      readoutDetail.textContent = key.detail;
    };
    const paint = event => display(keys.find(({control}) => control === event.target.closest?.('[data-agy-wb-key]')));
    const showSelected = () => display(current || keys[0]);
    group.addEventListener('pointerover', paint);
    group.addEventListener('focusin', paint);
    group.addEventListener('pointerleave', showSelected);
    group.classList.add('agy-wb-grid');
    showSelected();
    modelPlate = {group, keys, selection, paint, showSelected};
  }

  function openDiff(card, step, conversation) {
    if (diff?.card === card) { closeDiff(); return; }
    closeDiff();
    const container = element('section', '', 'agy-wb-surface agy-wb-diff');
    container.dataset.agyWorkbenchOwned = '';
    container.setAttribute('aria-label', t('inlineDiff'));
    card.after(container);
    diff = {card, container, conversation, step};
    requestDiff(-1);
  }

  function closeDiff() {
    diff?.container.remove();
    diff = request = null;
  }

  function requestDiff(file) {
    request = {conversation: diff.conversation, step: diff.step, file,
      id: Math.floor(performance.timeOrigin * 1000 + performance.now() * 1000)};
    diff.container.replaceChildren(element('p', t('loading')));
  }

  function renderDiff(preview) {
    if (diff && location.pathname !== `/c/${diff.conversation}`) closeDiff();
    if (!diff || !request || preview?.id !== request.id) return;
    const fileIndex = request.file;
    request = null;
    const {container} = diff;
    const data = preview.data;
    container.replaceChildren();
    const head = element('header', '', 'agy-wb-heading');
    const close = button('×', closeDiff);
    close.setAttribute('aria-label', t('close'));
    if (data?.files?.length) {
      const files = element('select');
      files.setAttribute('aria-label', t('openFile'));
      files.append(opt(t('chooseFile'), -1));
      for (const [i, file] of data.files.entries()) {
        files.append(opt(`${file.name}  +${file.additions} −${file.deletions}`, i));
      }
      files.value = fileIndex;
      files.addEventListener('change', () => requestDiff(Number(files.value)));
      head.append(files);
    } else head.append(element('span', t('previewUnavailable')));
    head.append(close);
    container.append(head);
    if (data?.lines?.length) {
      const code = element('pre');
      code.tabIndex = 0;
      for (const line of data.lines) {
        const row = element('span', `${line}\n`);
        row.dataset.change = ({'+': 'added', '-': 'removed', '@': 'hunk'})[line[0]] || 'context';
        code.append(row);
      }
      container.append(code);
    } else if (fileIndex >= 0 && data && !data.limited) container.append(element('p', t('noChanges')));
    if (data?.limited) container.append(element('p', t('previewLimited')));
  }

  function mountDiffActions() {
    if (!activeConversation) return;
    const conversation = location.pathname.match(/^\/c\/([a-f0-9-]{36})$/)?.[1];
    if (!conversation || (activeConversation.dataset.cascadeId && activeConversation.dataset.cascadeId !== conversation)) return;
    for (const card of activeConversation.querySelectorAll(test('changed-files-card'))) {
      const header = one('changed-files-card-header', card);
      if (!header || header.querySelector('.agy-wb-diff-action')) continue;
      // The virtualized transcript can unmount the user message while its changed-files card is visible.
      // Read the turn index from the card props when available, without changing React state.
      const key = Object.keys(card).find(name => name.startsWith('__reactFiber$'));
      let fiber = key ? card[key] : null;
      let step;
      for (let depth = 0; fiber && depth < 10; depth++, fiber = fiber.return) {
        const index = fiber.memoizedProps?.turnDiff?.turnStartIndex;
        if (Number.isInteger(index)) { step = index; break; }
      }
      const user = card.closest('[data-turn-content]')?.querySelector(test('user-message') + '[data-step-index]');
      step ??= user ? Number(user.dataset.stepIndex) : null;
      if (!Number.isInteger(step) || step < 0) continue;
      const action = button(t('inlineDiff'), event => {
        event.stopPropagation();
        openDiff(card, step, conversation);
      }, 'agy-wb-diff-action');
      action.dataset.agyWorkbenchOwned = '';
      header.append(action);
    }
  }

  function place(node, parent, before = false) {
    if (node.parentElement === parent) return;
    if (!parent) node.remove();
    else if (before) parent.prepend(node);
    else parent.append(node);
  }

  function position() {
    if (!panel.matches(':popover-open') && !trigger.isConnected) return;
    const rect = trigger.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const above = rect.top;
    const opensAbove = below < 360 && above > below;
    panel.style.top = opensAbove ? 'auto' : `${rect.bottom + 6}px`;
    panel.style.bottom = opensAbove ? `${innerHeight - rect.top + 6}px` : 'auto';
    panel.style.maxHeight = `${Math.max(52, (opensAbove ? above : below) - 14)}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8))}px`;
  }

  function sync() {
    frame = 0;
    if (!preferences || document.hidden) return;
    const route = location.pathname.split('/')[2];
    const routePane = route && [...document.querySelectorAll(test('conversation-view'))]
      .find(node => node.dataset.cascadeId === route && visible(node));
    const modelTrigger = shown('model-selector-trigger', routePane || document) || shown('model-selector-trigger');
    activeComposer = modelTrigger?.closest(test('agent-input-box')) || shown('agent-input-box');
    activeConversation = activeComposer?.closest(test('conversation-view')) || shown('conversation-view');
    const toolbar = shown('pane-titlebar-toolbar', activeConversation || document) || shown('pane-titlebar-toolbar');
    place(trigger, toolbar || modelTrigger?.parentElement || null, true);
    if (panel.matches(':popover-open') && !trigger.isConnected) panel.hidePopover();
    slashAction.disabled = !editor();
    btwAction.disabled = !activeConversation || !editor();
    const hasNativeActions = Boolean(shown('aux-panel-plus-dropdown-trigger') || shown('side-panel-new-tab-button') || shown('toggle-aux-sidebar'));
    browserAction.disabled = openAction.disabled = !hasNativeActions;
    if (sprite.parentElement && (preferences.pet === 'off' || sprite.parentElement !== activeComposer)) {
      sprite.parentElement.classList.remove('agy-wb-pet-host');
    }
    if (preferences.pet !== 'off' && activeComposer && getComputedStyle(activeComposer).position === 'static') {
      activeComposer.classList.add('agy-wb-pet-host');
    }
    place(sprite, preferences.pet === 'off' ? null : activeComposer);
    root.toggleAttribute('data-agy-workbench-home', Boolean(activeComposer && !activeConversation));
    const actual = /\borchestrator\b/i.test(modelTrigger?.dataset.modelLabel || '') ? model : '';
    if (invoked.textContent !== actual) invoked.textContent = actual;
    invoked.title = actual ? `${t('invokedModel')} · ${actual}` : '';
    place(invoked, actual ? modelTrigger.parentElement.parentElement : null);
    const sidebar = one('conversation-list-sidebar');
    if (preferences.partitions && sidebar) {
      const parent = sidebar.parentElement;
      if (tree.parentElement !== parent && preferences.folders.length) sidebar.before(tree);
      for (const row of sidebar.querySelectorAll('[data-sidebar-section-drop-id]')) {
        const header = one('project-header', row);
        const id = row.dataset.sidebarSectionDropId;
        if (!header || !/^[\w.:-]{1,160}$/.test(id)) continue;
        const name = [...header.querySelectorAll('[title]')].map(node => node.title.trim()).find(Boolean) ||
          header.textContent.trim();
        if (name && knownProjects.get(id) !== name) {
          knownProjects.set(id, name);
          renderPartitions();
        }
        const host = one('project-header-actions', row);
        const existing = host?.querySelector('.agy-wb-assign');
        if (!host || (existing?.dataset.project === id)) continue;
        existing?.remove();
        const assignButton = button('▤', event => {
          event.stopPropagation();
          projectSelection = id;
          renderPartitions();
          partitionEditor.open = true;
          if (!panel.matches(':popover-open')) panel.showPopover({source: trigger});
        }, 'agy-wb-assign');
        assignButton.dataset.agyWorkbenchOwned = '';
        assignButton.dataset.project = id;
        assignButton.title = t('assignTo');
        assignButton.setAttribute('aria-label', t('assignTo'));
        host.prepend(assignButton);
      }
      if (!preferences.folders.length) tree.remove();
    } else {
      tree.remove();
      document.querySelectorAll('.agy-wb-assign').forEach(node => node.remove());
    }
    if (diff && (!diff.card.isConnected || diff.conversation !== location.pathname.split('/')[2])) closeDiff();
    advanceNative();
    mountDiffActions();
    syncModelGrid(modelTrigger);
    syncEffort();
  }

  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(sync);
  }

  panel.addEventListener('toggle', event => {
    if (event.newState === 'open') position();
    else clearFile();
  });
  listen(window, 'resize', position);
  listen(system, 'change', () => { if (preferences) applyAppearance(); });
  listen(document, 'visibilitychange', schedule);
  listen(document, 'contextmenu', event => {
    if (!event.altKey || !activeConversation?.contains(event.target) || !editor() || event.target.closest(editable)) return;
    event.preventDefault();
    event.stopPropagation();
    menu.style.left = `${Math.max(4, Math.min(event.clientX, innerWidth - 190))}px`;
    menu.style.top = `${Math.max(4, Math.min(event.clientY, innerHeight - 78))}px`;
    menu.showPopover();
  }, {capture: true});
  const observer = new MutationObserver(records => {
    if (records.some(record => {
      const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      if (target?.closest(overlayOwned)) return false;
      if (record.type !== 'childList') return target?.matches(hostControls);
      const changes = [...record.addedNodes, ...record.removedNodes].filter(node => !node.matches?.(overlayOwned));
      return changes.some(node => node.matches?.(hostControls) || node.querySelector?.(hostControls)) ||
        (changes.length && target?.closest(test('model-selector-panel') + ', ' + test('project-header-actions')));
    })) schedule();
  });
  observer.observe(document.body, {childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-model-label', 'aria-expanded', 'data-sidebar-section-drop-id', 'hidden']});
  const rootObserver = new MutationObserver(() => {
    if (syncingTheme || !preferences || preferences.theme === 'system') return;
    const body = document.body;
    nativeTheme = {
      dark: root.classList.contains('dark'),
      light: root.classList.contains('light'),
      bodyClassDark: Boolean(body?.classList.contains('dark')),
      bodyDark: Boolean(body?.classList.contains('theme-dark')),
      bodyLight: Boolean(body?.classList.contains('theme-light')),
    };
    syncRootDark(['slate', 'coal', 'obsidian'].includes(root.dataset.agyWorkbenchTheme));
  });
  rootObserver.observe(root, {attributes: true, attributeFilter: ['class']});
  if (document.body) rootObserver.observe(document.body, {attributes: true, attributeFilter: ['class']});

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  window.__agyWorkbench = {
    publish(next, invokedModel, preview) {
      if (!saved || !same(saved, next)) {
        const keepDraft = sent && same(sent, next) && !same(sent, preferences);
        saved = next;
        if (!keepDraft) preferences = next;
        sent = null;
        applyAppearance();
        renderPartitions();
        schedule();
      }
      if (model !== (invokedModel || '')) {
        model = invokedModel || '';
        schedule();
      }
      renderDiff(preview);
      sent = same(preferences, saved) ? null : preferences;
      return {preferences: sent ? {base: saved, value: sent} : null, preview: request};
    },
    dispose() {
      abort.abort();
      observer.disconnect();
      rootObserver.disconnect();
      if (nativeTheme !== null) {
        root.classList.toggle('dark', nativeTheme.dark);
        root.classList.toggle('light', nativeTheme.light);
        document.body?.classList.toggle('dark', nativeTheme.bodyClassDark);
        document.body?.classList.toggle('theme-dark', nativeTheme.bodyDark);
        document.body?.classList.toggle('theme-light', nativeTheme.bodyLight);
        nativeTheme = null;
      }
      cancelAnimationFrame(frame);
      clearTimeout(nativeTimer);
      clearFile();
      closeDiff();
      sprite.parentElement?.classList.remove('agy-wb-pet-host');
      removeModelPlate();
      for (const attr of ['theme', 'picker', 'glow', 'home']) root.removeAttribute(`data-agy-workbench-${attr}`);
      document.querySelectorAll(managed).forEach(node => node.remove());
      style.remove();
    }
  };
})();
