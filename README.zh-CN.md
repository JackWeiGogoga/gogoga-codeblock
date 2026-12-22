# gogoga Code Block

[English](https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/README.md) | **简体中文**

给代码块加上标题栏、行号、行高亮和折叠，写代码时缩进自动跟着走。**文件里仍然是标准的 Markdown 代码块**，没装插件、在手机上、在 GitHub 上打开都是正常代码块。

![点代码块的标题原地改名，从列表里换一种语言，再把一段长代码收起、展开](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/header-zh.gif)

界面跟随 Obsidian 的语言（简体中文 / 英文） · 桌面端、移动端都能用 · 装好就生效，已有的代码块马上有标题栏

## 功能亮点

### 每个代码块一条标题栏

语言、标题（一般写文件名），以及复制、收起按钮。点语言名从可搜索的列表里换一种；点标题原地改。长代码自动只显示前 30 行，底部一条「展开全部」。

### 缩进跟着代码走

在 `{`、`(`、`[`、Python / YAML 的 `:`、HTML 标签后面回车多缩进一级；右括号自动和开头那行对齐；Tab、Shift+Tab、退格按这个代码块自己的缩进一级一级走；粘贴的代码对齐到光标。

![在代码块里写一个函数：大括号后回车自动缩进，右括号自己对齐](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/edit-zh.gif)

### 可选离线格式化

**gogoga Code Formatter** 是[单独安装的可选插件](#安装可选的格式化插件)。两个插件都启用后，可以点标题栏的格式化按钮、按 `Shift+Alt+F` 或执行命令「格式化当前代码块」。支持 JavaScript、TypeScript、JSON、CSS、HTML、Vue、YAML、Markdown、GraphQL、Java、C、C++、C#、Objective-C、PHP、XML、Rust、Bash、Python、Go 和 SQL。格式化插件内置离线引擎。引擎报告解析错误时保留原文，有位置时会显示行号或列号。Bash 格式化请用 `bash` 标记围栏。

![点格式化按钮，整理挤在一行里的 JSON 和 CSS](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/format-zh.gif)

### 文件里还是标准 Markdown

标题、行号、行高亮、折叠都是写在开头那行、语言后面的几个词，比如 ` ```ts title="api.ts" {2-3} fold `。没装插件的 Obsidian、GitHub 和别的 Markdown 软件会忽略它们，代码照常高亮，笔记不会被插件绑住。

![左边是插件画出来的代码块，右边是同一篇笔记的源码](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/source-zh.png)

### 还有这些

- **哪里有代码块都一样**：实时预览、阅读视图、嵌入、悬停预览、canvas 卡片，以及列表、引用、callout 里的代码块
- **行号和行高亮**：行号默认开；单个代码块可以从任意数字开始数，也可以不显示
- **切换注释**（Cmd/Ctrl+/）按语言加注释符号
- **全选**（Cmd/Ctrl+A）先选中这个代码块，再按一次全选整篇
- **导出 PDF** 展开全部代码块并保留语言。能确定原文参数时，也保留标题、行号和高亮
- **手机**：按钮好点，长按语言名弹出菜单，「缩进代码」「取消缩进代码」命令可以放进工具栏

## 安装

从 GitHub Release 安装 **gogoga Code Block**。

1. 打开 [Releases 页面](https://github.com/JackWeiGogoga/gogoga-codeblock/releases/latest)，在 **Assets** 里下载 `main.js`、`manifest.json`、`styles.css` 三个文件。**不要下载 Source code 压缩包**，那是源代码，Obsidian 用不了。
2. 进入库所在文件夹里的 `.obsidian/plugins/`，新建一个叫 `gogoga-codeblock` 的文件夹，把三个文件放进去，最后是 `<库>/.obsidian/plugins/gogoga-codeblock/main.js` 这样的路径。
   - `.obsidian` 是隐藏文件夹：macOS 在访达里按 `⌘ ⇧ .` 显示；Windows 在文件资源管理器的**查看**里勾选**隐藏的项目**。
3. 重启 Obsidian（或者在 设置 → 第三方插件 里点刷新按钮），在已安装插件列表里启用 **gogoga Code Block**。

### 安装可选的格式化插件

从同一个 [gogoga Code Formatter 发行版本](https://github.com/JackWeiGogoga/gogoga-code-formatter/releases/latest)下载 `main.js` 和 `manifest.json`，放进库的 `.obsidian/plugins/gogoga-code-formatter/`，然后启用两个插件。源码构建方法见 [Formatter 仓库](https://github.com/JackWeiGogoga/gogoga-code-formatter/blob/main/README.zh-CN.md)。

### 从源码构建

构建 Code Block 时，运行 `pnpm install --frozen-lockfile` 和 `pnpm build`。将 `dist/gogoga-codeblock` 整个目录复制到库的 `.obsidian/plugins/`，再启用 gogoga Code Block。

## 用法

装好就生效：实时预览和阅读视图里每个围栏代码块都有标题栏。其余的都是开头那行里可写可不写的词。

### 写法速查

````markdown
```ts title="api/request.ts" {2,4-5} showLineNumbers=10 fold
````

| 写法 | 意思 |
|---|---|
| `title="..."` | 标题栏上的标题，一般写文件名。标题里有 `"` 时写 `title='...'` |
| `{1,3-5}` | 高亮第 1、3、4、5 行 |
| `fold` | 默认整块收起，只剩标题栏 |
| `fold=false` | 再长也不自动收起 |
| `showLineNumbers` / `showLineNumbers=false` | 这个代码块显示 / 不显示行号，不管设置里怎么选 |
| `showLineNumbers=10` 或 `startLineNumber=10` | 行号从 10 开始（行高亮也按显示的行号算） |

参数写在语言后面，顺序随意。用 `/word/` 标出重点文字，用 `ins={2}` 和 `del={3}` 标出增删行。给别的代码块工具写的旧写法也认：`title:x`、`file:x`、`hl:1,3-5`、`ln:false`、`ln:27`、`fold:"说明"`。完整规则见[写法说明](https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/docs/format.zh-CN.md)。

<details>
<summary><b>标题栏：语言、标题、复制、收起、格式化</b></summary>

- **语言**：点它弹出可搜索的语言列表，常用的在前，后面是 Obsidian 能高亮的全部语言。没写语言的代码块显示「纯文本」，一样能点。
- **标题**：点它原地改，回车或点别处保存，`Esc` 取消，清空就是删掉标题。没有标题时，鼠标移到标题栏空白处会出现「添加标题」。标题里不能有反引号，也不能同时有单引号和双引号，遇到时会提示。
- 改语言、改标题只改开头那行里对应的那一段，别的参数一字不动；实时预览里一次 Cmd/Ctrl+Z 恢复。阅读视图、嵌入、悬停预览、canvas 卡片里也能改。
- **复制**：复制的是代码本身，不带围栏行，也不带外面列表、引用的缩进和 `>`。
- **收起 / 展开**：按钮可以把任意代码块收起到只剩标题栏。实时预览里把光标移到标题栏那一行，就显示开头那行的原文，可以直接改。

</details>

<details>
<summary><b>折叠和长代码</b></summary>

- 开头那行写 `fold`，代码块默认整块收起；收起时标题栏上显示一共几行。
- 超过 30 行的代码块只显示前 30 行，底部一条「展开全部（共 N 行）」；展开后底部变成「收起」。行数在设置里改，填 0 不收起；单个代码块写 `fold=false` 不收。
- 折叠只是显示状态，不改文件、不进撤销记录。
- 同一个标签页里在实时预览和阅读视图之间切换，展开 / 收起保持不变。
- 已知限制：查找（Cmd/Ctrl+F）命中收起部分的文字时，不会自动展开。

</details>

<details>
<summary><b>代码块里的编辑增强</b></summary>

实时预览和源码模式都有，列表、引用、callout 里也一样：

- **回车**：在 `{`、`[`、`(`、Python / YAML 的 `:`、HTML 开始标签后面回车多缩进一级；在一对括号中间回车拆成三行。
- **右括号**自动和开头那行对齐。
- **Tab、Shift+Tab、退格**按这个代码块已经在用的缩进（tab 或空格）一级一级走。
- **粘贴**的代码对齐到光标。
- **切换注释**（Cmd/Ctrl+/）按语言加注释符号：`//`、`#`、`--`、`<!-- -->` 等。
- **全选**（Cmd/Ctrl+A）先选中这个代码块，再按一次全选整篇。
- **「缩进代码」「取消缩进代码」**两个命令，可以放进手机工具栏。

设置里关掉「代码块里的编辑增强」，按键就回到 Obsidian 原来的样子。

</details>

<details>
<summary><b>格式化</b></summary>

- 格式化需要可选的 **gogoga Code Formatter**。两个插件都启用后，可以使用标题栏上的格式化按钮（支持的语言才有）、光标在代码块里时按 `Shift+Alt+F`、命令「格式化当前代码块」。
- 支持 JavaScript、TypeScript、JSX、TSX、DataviewJS、JSON、JSONC、JSON5、CSS、SCSS、Less、HTML、Vue、YAML、Markdown、GraphQL、Java、C、C++、C#、Objective-C、PHP、XML、Rust、Bash、Python、Go 和 SQL，SQL 含 MySQL、PostgreSQL、SQLite、MariaDB、T-SQL、PL/SQL、BigQuery、Snowflake、Redshift、DuckDB、Hive、Spark SQL、Trino 等方言。
- 缩进跟着代码块自己的写法。引擎报告解析错误时保留原文，并显示可用的位置。能定位到代码行时，该行会闪红。
- 阅读视图、嵌入、悬停预览、canvas 卡片里的按钮也能用，直接写回那篇笔记。
- `Shift+Alt+F` 跟着「代码块里的编辑增强」开关走；按钮和命令一直能用。

</details>

<details>
<summary><b>阅读视图、嵌入、PDF 和手机</b></summary>

- 阅读视图、嵌入、悬停预览、canvas 卡片里也有同样的标题栏、行号、行高亮、折叠和复制按钮。
- 导出 PDF 时展开所有代码块、隐藏按钮并保留语言。能确定原文参数时，保留标题、行号和高亮。定位有歧义时，标题栏只显示语言。
- 别的插件和 Obsidian 自己的代码块（`mermaid`、`dataview`、`math`、`query` 等）保持原来的样子。
- 手机和平板上标题栏按钮一直显示，都好点；标题太长会省略，不挤掉按钮；长按语言名弹出菜单，可以换语言、添加或修改标题。

</details>

<details>
<summary><b>设置</b></summary>

- **代码块外观（标题栏、折叠、行号、行高亮）**（默认开）：关掉就是 Obsidian 原来的代码块。
- **显示行号**（默认开）：单个代码块可以用 `showLineNumbers`、`showLineNumbers=false`、`showLineNumbers=10` 另外指定。
- **长代码自动收起：超过多少行**（默认 30）：填 0 不收起。
- **代码块里的编辑增强**（默认开）：回车、Tab、退格、右括号、粘贴、切换注释、全选和 `Shift+Alt+F`。
- **统一语法高亮**默认关闭。开启后，实时预览和阅读视图可用 Shiki 为内置语言着色。源码模式、不支持的语言、超长代码或着色失败时沿用 Obsidian 原生高亮。浅色和深色模式可分别从 15 套内置配色中选择，也可导入不超过 512 KB 的 VS Code JSON 或 JSONC 文件。代码块底色随所选配色变化。遇到依赖其他文件的配色，请在 VS Code 运行 `Developer: Generate Color Theme From Current Settings`，再导入导出的完整文件。
- **更新后提示新内容**（默认开）。

</details>

<details>
<summary><b>和别的代码块插件一起用</b></summary>

有些插件也改代码块的显示（加自己的标题栏、行号、复制按钮），有些也处理代码块里的 Tab、回车、全选。和这样的插件同时开着时：

- **都改显示**：两套标题栏、行号、按钮叠在一起，互相遮挡或错位。
- **都处理按键**：两边抢 Tab、回车、全选，按下去的效果可能哪边都不对。

启动时发现这类插件，会弹一条提示写明是哪个插件，可以点「去停用」或「不再提示」；设置页顶部也会列出来。只是提示，不会替你停用。怎么办：

- 一样功能只留一个插件：停用另一个；或者
- 两个都留着，把这边重叠的那部分关掉：显示冲突就关「代码块外观」，按键冲突就关「代码块里的编辑增强」。关掉以后，这部分就不再算冲突。

只在你点按钮时才格式化代码的插件不会互相影响，也不会被列出来。

</details>

## 让 AI 来写

代码块就是普通 Markdown，能写笔记的 AI 都能写。[`skills/gogoga-codeblock/SKILL.md`](https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/skills/gogoga-codeblock/SKILL.md) 告诉它有哪些参数。在 Claude Code 或其他支持 Agent Skills 的工具里，把 `skills/gogoga-codeblock` 文件夹复制到它的 skills 文件夹（Claude Code 是 `~/.claude/skills/`）；用别的 AI 工具时，把这个文件的内容贴进对话当说明。

## 交流

用法问题、建议可以加微信 `JackWeiGogoga`（备注「gogoga」），我拉你进交流群，二维码在[官网交流页](https://obsidian.gogoga.top/community/)。bug 和功能建议请在本仓库的 [Issues](https://github.com/JackWeiGogoga/gogoga-codeblock/issues) 里提，附上截图或录屏和版本号。

## 支持作者

gogoga 系列全部免费开源。如果这个插件帮到了你，欢迎在 [爱发电](https://afdian.com/a/jackweigogoga) 支持一下，Obsidian 社区插件页面里也有赞助按钮。反馈 bug、提建议同样是很大的支持。

## 许可

[MIT](LICENSE)
