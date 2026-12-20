# gogoga Code Block 写法说明

[English](format.md) | **简体中文**

gogoga Code Block 没有自己的文件格式。代码块就是标准的 Markdown 围栏代码块，插件加的东西（标题、行号、行高亮、折叠）都写在开头那行、语言后面。关掉插件，或者用别的 Markdown 软件、在 GitHub 上打开，代码照常按语言高亮，多写的那些词只是不显示。

这一页写全了所有规则：插件认哪些代码块、每个参数什么意思、还认哪些旧写法、往笔记里写东西时改了什么。手写、用脚本生成、让 AI 写都行，照这一页写，插件就能正确读出来。

## 目录

- [认哪些代码块](#认哪些代码块)
- [开头那行](#开头那行)
- [参数](#参数)
- [规则](#规则)
- [也认的旧写法](#也认的旧写法)
- [插件写笔记时改什么](#插件写笔记时改什么)
- [存在笔记外面的东西](#存在笔记外面的东西)
- [不装插件时的样子](#不装插件时的样子)
- [完整示例](#完整示例)

## 认哪些代码块

- 围栏代码块：` ``` ` 或 `~~~`，3 个及以上，开头缩进不超过 3 格。结尾围栏用同一种字符，个数不少于开头，后面只能有空格。
- 列表项、引用、callout、多层引用里的代码块。代码块每一行的前缀和开头围栏那行一样。
- 不处理：四个空格缩进的代码块；开头那行里有反引号的（Obsidian 自己也不把它当代码块）。
- 由别的插件或 Obsidian 自己渲染的语言，比如 `mermaid`、`math`、`query`、`dataview`，保持它们原来的样子：不加标题栏、行号和行高亮。

## 开头那行

````markdown
```ts title="api/request.ts" {2,4-5} showLineNumbers fold
````

第一个词是语言，和普通 Markdown 一样；大小写不敏感，常见的别名都认（`js` 和 `javascript`、`yml` 和 `yaml`、`sh` 和 `bash`）。纯文本可以不写语言。语言后面是参数，用空格隔开，顺序随意。

没写语言的代码块如果有明确的语法特征，标题栏可能会显示**设为 Python**、**设为 JSON**等建议。点选建议后才会把语言写到围栏上。也可以通过原有的语言列表手动选择。

## 参数

| 参数 | 意思 |
|---|---|
| `title="..."` | 标题栏上显示的标题，一般写文件名。引号里可以有空格和中文。标题里有 `"` 时改用单引号：`title='他说 "好"'`。空标题（`title=""`）就是没有标题 |
| `{1,3-5}` | 高亮的行。逗号分隔，`a-b` 是一段。超出代码块行数的忽略 |
| `ins={2,4-5}` / `del={3}` | 按显示行号标出新增行（绿）和删除行（红） |
| `diff` 或 `diff=true` | 给以 `+` 或 `-` 开头的行着色。`diff` 语言默认开启此效果，`diff=false` 关闭按前缀着色 |
| `/word/` | 高亮每行中完全匹配的文字，区分大小写。可以写多个，例如 `/用户 ID/ /token/`。斜线写成 `\/` |
| `fold` | 默认整块收起，只剩标题栏，点开才看到代码。`fold=true` 一样 |
| `fold=false` | 再长也不自动收起 |
| `showLineNumbers` | 这个代码块显示行号，设置里关了行号也显示。`showLineNumbers=true` 一样 |
| `showLineNumbers=false` | 这个代码块不显示行号，设置里开着也不显示 |
| `showLineNumbers=10` | 显示行号，从 10 开始数 |
| `startLineNumber=10` | 和 `showLineNumbers=10` 一样 |

没写 `showLineNumbers`、`startLineNumber` 的代码块，跟着设置「显示行号」走（默认开）。

没写 `fold`、`fold=false` 的代码块，超过设置「长代码自动收起：超过多少行」（默认 30 行，填 `0` 不收起）时只显示前面这些行，底部一条「展开全部（共 N 行）」。

## 规则

- **行高亮按显示的行号算。** 写了 `showLineNumbers=10`，第一行就是 10，`{12}` 高亮的是第三行。
- **写两次以后一个为准。** 同一个参数写了两次，算后面那个。
- **认不出的词原样留着。** 插件不认识的词不删、不报错，给别的工具写的参数（比如 `collapse={2}`）不会丢。
- **参数可以写在最前面。** 没写语言的代码块，第一个词是 `fold`、`showLineNumbers`、`{2}`、`title="..."`、`title:x` 或任何 `名字=值` 时，当参数读，不当语言。以后补上语言，参数的意思也不变。
- **标题的限制。** 标题里不能有反引号，也不能同时有 `"` 和 `'`。在标题栏里输入这样的标题时，插件会提示，笔记不改。
- **Obsidian 认法不一样的代码块。** 列表里缩进写错的少数情况，Obsidian 编辑器和 Markdown 标准对代码块到哪一行结束认得不一样。插件照编辑器的认法显示，但在缩进改好之前不改这个代码块（不格式化、不改语言和标题）。

## 也认的旧写法

这些写法来自别的代码块工具。插件能读，已有的笔记照常显示；新笔记请写上面的标准参数。

| 旧写法 | 读成 |
|---|---|
| `title:名字`、`title:"a b"` | `title="..."` |
| `file:名字` | `title="..."` |
| `hl:1,3-5` | `{1,3-5}` |
| `ln:true`、`ln:false`、`ln:27` | `showLineNumbers`、`showLineNumbers=false`、`showLineNumbers=27` |
| `fold:"点开看查询语句"` | `fold`，收起时显示这句话，代替行数 |

不支持下面两种，因为 Obsidian 自己遇到它们就认不出语言、不高亮了：

- `js{1,4}`：改成 `js {1,4}`。
- `python:main.py`：改成 `python title="main.py"`。

## 插件写笔记时改什么

插件不会自己改笔记：打开、保存时不补语言、不调参数顺序、不把旧写法换成新写法。只在你让它改的时候才写：

- **改语言**（在标题栏上）：换掉第一个词；没写语言的代码块，把语言插到最前面。
- **改标题**：只换 `title=` 那一段；旧写法 `title:`、`file:` 换成 `title="..."`；清空就删掉标题；标题里有 `"` 时写成 `title='...'`。
- **格式化**（标题栏上的按钮、`Shift+Alt+F`、命令「格式化当前代码块」）：只改两道围栏中间的代码，开头和结尾那行不动。支持 JavaScript、TypeScript、JSX、TSX、DataviewJS、JSON、JSONC、JSON5、CSS、SCSS、Less、HTML、Vue、YAML、Markdown、GraphQL、Java、C、C++、C#、Objective-C、PHP、XML、Rust、Bash、Python、Go 和 SQL，SQL 含 MySQL、PostgreSQL、SQLite、MariaDB、T-SQL、PL/SQL、BigQuery、Snowflake、Redshift、DuckDB、Hive、Spark SQL、Trino 等方言。
- **编辑增强**（回车、Tab、退格、右括号、粘贴、切换注释）：只改你正在输入的地方，和编辑器自带的按键一样。

开头那行里别的东西（其他参数、空格、顺序）一字不动。实时预览里每次改动都能一次撤销。

## 存在笔记外面的东西

- **设置**存在 `.obsidian/plugins/gogoga-codeblock/data.json`：代码块外观、行号、编辑增强、更新提示这几个开关，长代码自动收起的行数，上次看到的插件版本，以及点过「不再提示」的冲突插件。
- **展开 / 收起**不存在任何地方：只是显示状态，不写进笔记，也不写进设置。

## 不装插件时的样子

| 在哪里 | 看到什么 |
|---|---|
| Obsidian 阅读视图 | 普通的代码块，按语言高亮；参数看不到，没有标题、行号、折叠 |
| Obsidian 实时预览、源码模式 | 开头那行显示完整原文，比如 ` ```ts title="..." {1,3-5} `，代码照常高亮 |
| GitHub 和别的 Markdown 软件 | 按语言高亮，参数被忽略 |

## 完整示例

````markdown
```python title="app/models.py" showLineNumbers=120 {122}
class User(Base):
    __tablename__ = "users"
    email = Column(String, unique=True)
```

```yaml title="docker-compose.yml" fold
services:
  web:
    image: nginx
    ports:
      - "8080:80"
```

```text fold=false showLineNumbers=false
一段很长的日志，要一直完整显示，不要行号。
```
````

- **Python 和 Go** 分别用 [Ruff](https://github.com/wasm-fmt/ruff_fmt/tree/v0.17.7) 和 [Go 标准格式化器](https://github.com/wasm-fmt/gofmt/tree/v0.8.0) 离线格式化。Python 沿用块内缩进。Go 使用 gofmt 风格，接受完整文件，以及语法完整的声明、语句和表达式片段。缺少上下文的片段可能会报语法错误。

在插件设置中打开**统一语法高亮**，阅读视图和实时预览会使用 Shiki，并随 Obsidian 的亮暗模式切换配色。未内置的语言、超出大小限制的代码块和语法着色失败的块沿用 Obsidian 原生高亮。

[离线引擎与手测入口](offline-engines.md)
