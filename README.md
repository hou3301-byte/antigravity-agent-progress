# Antigravity 执行进度

在 Antigravity 桌面版的原聊天中查看 Agent 的阶段汇报、任务进度、工具调用和耗时。「Antigravity 中文」启动入口还提供五套配色、模型周期表、上下文试管和项目工作台。

当前正式版 [v0.8.2](https://github.com/hou3301-byte/antigravity-agent-progress/releases/tag/v0.8.2) · [最新发布说明](https://github.com/hou3301-byte/antigravity-agent-progress/releases/latest)

![Antigravity 桌面版任务卡与工具计时示例](assets/execution-preview.png)

## 功能

| 功能 | 使用效果 |
| --- | --- |
| 阶段汇报 | 汇报会改变判断的新发现、方案变化、关键失败和阻塞。常规工具步骤保留在原生分组里，点「工具详情」按需展开。 |
| 流内任务清单 | 长任务的任务卡默认只显示当前阶段和完成数。验证失败后返工会保留失败记录，并标出待复核项。 |
| 等待与验收 | 任务卡可以定位原生审批或提问，也能打开可识别的失败记录、验证输出和改动审阅。 |
| 前台与后台计时 | 优先使用 Antigravity 原生读秒。拿到可靠起点时补充耗时，后台任务继续运行时单独显示。 |
| 模型选择与推理等级 | 在 18 列周期表中选择模型，悬停或聚焦键位可查看完整名称。推理滑块使用原生档位，可切换 CSS 立体键帽或原生列表。 |
| 上下文与配额 | 模型按钮旁的试管显示上下文占用。展开可查看 Token 分类、代理用量和官方额度。右上角额度支持显示 5 小时、周额度或自动选取最低剩余。 |
| 工作台与项目分区 | 在顶栏切换五套配色、首页底光和像素伙伴，启用三级项目分区或打开浏览器与本地文件预览。在改动卡片中可展开行内 Diff。 |
| 更新提醒 | 「Antigravity 中文」每两小时检查最新正式版，每个新版提醒一次。可直接查看发布说明，或稍后处理。 |
| 中文界面和中文规则 | 「Antigravity 中文」入口用本地 CDP 翻译界面控件。简体中文规则插件可以独立开关。 |

阶段汇报由插件规则引导。「Antigravity 中文」入口启动官方 App，通过仅监听本机的 CDP 增强界面。监视进程随 App 会话退出。周期表、上下文试管与配色的视觉设计参考 [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism)。

## 安装

需要 macOS、已安装的 Antigravity 桌面版和可用的 `/usr/bin/python3`。以下固定入口会安装最新正式版。首次全局安装默认包括进度插件、中文规则和中文入口。 [下载 Antigravity](https://antigravity.google/download)

```bash
(
  set -o pipefail
  curl -4 -fsSL --connect-timeout 5 --max-time 15 \
    https://raw.githubusercontent.com/hou3301-byte/antigravity-agent-progress/main/install.sh | bash
)
```

`-4` 让脚本下载走 IPv4，可避开部分网络访问 `raw.githubusercontent.com` 时的 IPv6 超时。脚本会先查询 GitHub 的最新正式版，再下载对应标签的发布包。安装完成后，终端会打印升级和卸载入口。

可以在上面命令的 `bash` 后追加以下选项。

| 用法 | 命令后缀 |
| --- | --- |
| 从只装插件切换到完整安装，启用工作台与额度面板 | `-s -- --full` |
| 只装进度插件与中文规则 | `-s -- --plugins-only` |
| 只装进度插件 | `-s -- --progress-only` |
| 只为指定项目装插件 | `-s -- --workspace "/完整项目路径"` |

全局插件安装到 `~/.gemini/config/plugins/`，项目插件安装到项目内的 `.agents/plugins/`。如果本机已有有效的全局配置，安装器会登记 `verboseConversationSteps` 的原值并开启完整步骤展示。

如果脚本下载仍然超时，可以在 Release 页下载 **Source code (tar.gz)**，解压后在目录中运行 `bash install.sh`。 [最新正式版](https://github.com/hou3301-byte/antigravity-agent-progress/releases/latest)

## 使用

1. 保存工作并按 **⌘Q** 完全退出当前 Antigravity，再从 Finder 的「应用程序」打开「Antigravity 中文」。如果安装器无法写入 `/Applications`，可从个人的 `~/Applications` 打开。
2. 新建对话，发送「演示执行进度卡」，或选用 `/progress-card` 技能。演示会检查当前目录、等待 8 秒并核对结果。等待时可以看工具行计时，结束后可展开「已完成」摘要回看清单。
3. 日常可以直接交给 Agent 一个多阶段任务，或在任务里加一句「执行过程中展示进度卡」。要停用某个规则插件，在「自定义 → 已安装」选择对应插件并禁用。

点「任务」可展开或收起任务清单，点「工具详情」可切换本轮原生工具输出。焦点在输入框外时，也可分别用 `Ctrl+T` 和 `Ctrl+O`。点击停止后，任务区会标记「已停止」，已完成项仍可展开查看。

### 模型周期表与工作台

点消息输入框旁的模型名称打开周期表。H、C、Ne、Ar 对应当前可用的 Gemini 元素模型，底部键区显示 Orchestrator、Claude、GPT 等其他模型。将鼠标停在支持推理档位的模型上，或通过键盘打开它的子菜单，即可调整推理等级。

![Antigravity 模型周期表实机预览](assets/model-picker-preview.png)

点对话顶栏的「工作台」切换配色或模型选择器样式。开启「在侧栏显示分区」后，可以建立最多三级分区，并把项目分配到分区。工作台也可打开原生斜杠指令、侧栏浏览器或本地文件预览。输入框为空时，可通过工作台或对话区的 **Option + 右键**插入 `/btw`。

在工作台选择「曜石黑」可启用纯黑配色。即使 Antigravity 原生外观设为浅色，按钮、输入框、进度卡和用量面板也会使用匹配的深色样式。选择「跟随系统」可恢复原生控件的外观。

### 上下文与额度

点模型旁的上下文试管或对话顶栏的「额度」查看用量。点「自定义布局」可以选择会话指标和调整顺序，设置会保存在本机。配额预测按同一额度周期内最近 15 分钟的观测值计算，至少需要 3 个样本。生成期间有可用样本时，面板会单独显示预占估算，并保留官方剩余百分比。

在「自定义布局 → 右上角额度」可选择「自动（最低剩余）」「5 小时」或「周额度」。选择的周期暂无可用数据时，按钮会显示可用配额中的最低剩余。

![Antigravity 桌面版额度与用量监控面板](assets/usage-monitor-preview.png)

如果本机已有同名的第三方「Antigravity 中文」入口，安装器会复用旧入口。若要使用本项目的界面功能，请按旧入口自己的卸载方法移除它，再重新安装本项目。

## 升级

旧版首次升级时运行上面的固定安装命令。安装完成后，全局安装可使用本机升级入口。

```bash
bash "$HOME/.gemini/config/antigravity-agent-progress-install/upgrade.sh"
```

项目级安装的入口位于项目内的 `.agents/antigravity-agent-progress-install/upgrade.sh`。升级时保留原安装范围。更新后按 **⌘Q** 退出，并重新打开「Antigravity 中文」。如果安装提示进度插件未登记或已修改，先按提示备份并移走对应目录，再重新安装。

从 v0.8.0 升级时，已有用量布局会保留，新增的右上角额度选项默认使用「自动（最低剩余）」。

从 v0.8.1 升级时，已选择「原生曜黑」的用户会自动切换到同一配色的新名称「曜石黑」。

以前只装插件的用户，可以在上面的固定安装命令中把 `| bash` 换成 `| bash -s -- --full`，安装工作台、模型周期表和额度面板所需的中文启动入口。

## 一键卸载与回退

推荐直接运行安装器留在本机的卸载脚本，可离线使用。

```bash
bash ~/.gemini/config/antigravity-agent-progress-install/uninstall.sh
```

也可以在线卸载。

```bash
(
  set -o pipefail
  curl -4 -fsSL --connect-timeout 5 --max-time 15 \
    https://raw.githubusercontent.com/hou3301-byte/antigravity-agent-progress/main/uninstall.sh | bash
)
```

- 想预览卸载范围，在线命令以 `bash -s -- --dry-run` 结尾。本机脚本末尾可直接加 `--dry-run`。
- 按项目安装时，本机卸载脚本位于项目的 `.agents/antigravity-agent-progress-install/uninstall.sh`，运行时加上 `--workspace "/完整项目路径"`。在线卸载则以 `bash -s -- --workspace "/完整项目路径"` 结尾。
- 卸载会停止本包启动的监视器，移除本包管理的启动入口和插件，并恢复安装时登记的完整步骤设置。修改过的插件会移动到备份目录，终端会显示路径。
- 卸载完成后，按 **⌘Q** 退出当前会话，再点击官方 Antigravity 图标，即可恢复原版界面。
