# 更新日志

gogoga Code Block 每个版本的主要变化都记在这里。格式参照 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循[语义化版本](https://semver.org/lang/zh-CN/)。English: [CHANGELOG.md](CHANGELOG.md).

## [Unreleased]

## [0.2.0] - 2026-12-22

### 新增

- 开启「统一语法高亮」后，可从 15 套精选 Shiki 内置配色中选择，其中浅色 6 套、深色 9 套，按需加载。Shiki 默认仍关闭。
- 可为 Obsidian 的浅色和深色模式分别选择配色，浅色模式也能用深色配色，反之亦然。代码块底色、标题栏、行号、高亮行和光标都会跟随所选配色。
- 可在设置中导入 VS Code 的 `.json` 或 `.jsonc` 配色文件，也可删除已导入的配色。同步插件设置时，导入的配色会一并同步到其他设备。

### 改进

- 代码格式化功能改为独立发布。如需使用，请从[独立发行页](https://github.com/JackWeiGogoga/gogoga-code-formatter/releases/latest)安装可选的格式化插件。

## [0.1.1] - 2026-12-21

### 修复

- 修复了阻塞 Obsidian 社区插件目录审核的构建问题。

## [0.1.0] - 2026-12-20

### 新增

- **每个代码块一条标题栏**：语言、标题（`title="api.ts"`），以及复制和收起按钮。点语言名从可搜索的列表里换一种，点标题原地改。实时预览、阅读视图、嵌入、悬停预览、canvas 卡片，以及列表、引用、callout 里的代码块都有。
- **行号、行高亮和折叠**：行号默认开（单个代码块可写 `showLineNumbers=false`，或 `showLineNumbers=10` 从 10 开始数）；`{1,3-5}` 高亮这几行；写 `fold` 默认整块收起；超过 30 行的代码只显示前 30 行，底部「展开全部」（设置里可改行数或关掉）。用 `/word/` 高亮文字，`ins={2}` 和 `del={3}` 标记增删行。折叠只改变显示。
- **缩进跟着代码走**：括号、Python / YAML 的冒号、HTML 标签后面回车多缩进一级；右括号自动对齐；Tab、Shift+Tab、退格按这个代码块自己的缩进一级一级走；粘贴的代码对齐到光标；「切换注释」按语言加注释符号；Cmd/Ctrl+A 先选中这个代码块。另有「缩进代码」「取消缩进代码」命令，可以放进手机工具栏。
- **可选的统一语法高亮**为实时预览和阅读视图的内置语言使用 Shiki，设置默认关闭。
- **文件里还是标准 Markdown**：这些都写在开头那行、语言后面，没装插件、在 GitHub 上看也是正常代码块。给别的代码块工具写的 `title:`、`hl:`、`ln:`、`fold:` 也认。导出 PDF 展开代码块，能确定原文参数时保留标题、行号和高亮。
- **手机、平板和别的插件**：按钮一直显示、好点，长按语言名弹出菜单。还开着别的也改代码块的插件时，会提示是哪一个，不会替你停用。

### 可选格式化

gogoga Code Formatter 是可从源码构建的独立插件。两个插件都启用后可使用离线格式化。0.1.0 的发布附件用于安装 gogoga Code Block。

[Unreleased]: https://github.com/JackWeiGogoga/gogoga-codeblock/compare/0.2.0...HEAD
[0.2.0]: https://github.com/JackWeiGogoga/gogoga-codeblock/compare/0.1.1...0.2.0
[0.1.1]: https://github.com/JackWeiGogoga/gogoga-codeblock/compare/0.1.0...0.1.1
[0.1.0]: https://github.com/JackWeiGogoga/gogoga-codeblock/releases/tag/0.1.0
