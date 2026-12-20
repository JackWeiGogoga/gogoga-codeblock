# gogoga Code Block syntax

**English** | [简体中文](format.zh-CN.md)

gogoga Code Block has no file format of its own. A code block is a standard fenced Markdown code block, and everything the plugin adds (title, line numbers, highlighted lines, folding) is written as words after the language on the opening fence line. Turn the plugin off, or open the note in another Markdown app or on GitHub, and the code is still highlighted by its language; the extra words are simply not shown.

This page lists every rule: which code blocks the plugin handles, what each parameter means, which older forms it also reads, and what it changes when it writes to a note. Write by hand, generate with a script or have an AI write it: follow this page and the plugin reads it correctly.

## Contents

- [Which code blocks](#which-code-blocks)
- [The opening line](#the-opening-line)
- [Parameters](#parameters)
- [Rules](#rules)
- [Older forms the plugin also reads](#older-forms-the-plugin-also-reads)
- [What the plugin changes when it writes](#what-the-plugin-changes-when-it-writes)
- [Data kept outside the note](#data-kept-outside-the-note)
- [Without the plugin](#without-the-plugin)
- [Full example](#full-example)

## Which code blocks

- Fenced code blocks: ` ``` ` or `~~~`, three or more characters, indented at most 3 spaces. The closing fence uses the same character, at least as many of them, with nothing but spaces after it.
- Code blocks in list items, quotes, callouts and nested quotes. Every line of the block carries the same prefix as its opening fence.
- Not handled: four-space indented code blocks, and lines whose info string contains a backtick (Obsidian doesn't treat those as fences either).
- Languages that another plugin or Obsidian itself renders, such as `mermaid`, `math`, `query` or `dataview`, keep their own look: the plugin adds no title bar, line numbers or highlighting to them.

## The opening line

````markdown
```ts title="api/request.ts" {2,4-5} showLineNumbers fold
````

The first word is the language, exactly as in plain Markdown. It is case-insensitive, and common aliases work (`js` and `javascript`, `yml` and `yaml`, `sh` and `bash`). Leave it out for plain text. After the language come the parameters, separated by spaces, in any order.

For an unlabeled code block, the title bar may offer **Use Python**, **Use JSON**, or another language when the syntax is recognizable. Choosing the suggestion writes just the language. The usual language picker is also available.

## Parameters

| Parameter | Meaning |
|---|---|
| `title="..."` | Title shown in the title bar, usually a file name. Spaces and any language are fine inside the quotes. If the title contains `"`, use single quotes: `title='say "hi"'`. An empty title (`title=""`) means no title |
| `{1,3-5}` | Highlighted lines. Items are separated by commas; `a-b` is a range. Numbers beyond the end of the block are ignored |
| `ins={2,4-5}` / `del={3}` | Green added lines and red removed lines, using displayed line numbers |
| `diff` or `diff=true` | Color lines starting with `+` or `-`. The `diff` language enables this by default. `diff=false` disables prefix-based coloring |
| `/word/` | Highlight literal, case-sensitive matches within each line. Use more than one selector if needed, e.g. `/user ID/ /token/`. Escape a slash as `\/` |
| `fold` | The block starts collapsed: only the title bar shows until the reader expands it. `fold=true` means the same |
| `fold=false` | The block is never collapsed automatically, however long it is |
| `showLineNumbers` | Line numbers for this block, even when they are turned off in the settings. `showLineNumbers=true` means the same |
| `showLineNumbers=false` | No line numbers for this block, even when they are on in the settings |
| `showLineNumbers=10` | Line numbers starting at 10 |
| `startLineNumber=10` | Same as `showLineNumbers=10` |

Without `showLineNumbers` or `startLineNumber`, a block follows the "Show line numbers" setting (on by default).

Without `fold` or `fold=false`, a block longer than the "Collapse long code blocks after" setting (30 lines by default, `0` turns it off) shows its first lines and a "Show all N lines" bar.

## Rules

- **Highlighted lines use the displayed numbers.** With `showLineNumbers=10`, the first line is 10, so `{12}` highlights the third line.
- **The last one wins.** If a parameter is written twice, the later one counts.
- **Unknown words are kept.** Words the plugin doesn't recognise are left in place and ignored, so parameters meant for other tools (such as `ins={2}`) survive.
- **Parameters can come first.** In a block without a language, a first word such as `fold`, `showLineNumbers`, `{2}`, `title="..."`, `title:x` or any `name=value` is read as a parameter, not as a language. Adding a language later doesn't change what the parameters mean.
- **Title limits.** A title can't contain a backtick, and can't contain both `"` and `'`. When you type such a title in the title bar, the plugin tells you and leaves the note unchanged.
- **Blocks Obsidian reads differently.** In a few mis-indented cases inside lists, Obsidian's editor and the Markdown standard disagree on where a code block ends. The plugin draws such a block the way the editor does, but won't change it (no formatting, no language or title changes) until the indentation is fixed.

## Older forms the plugin also reads

These forms come from other code block tools. The plugin reads them so existing notes keep working, but write the standard parameters above in new notes.

| Older form | Read as |
|---|---|
| `title:name`, `title:"a b"` | `title="..."` |
| `file:name` | `title="..."` |
| `hl:1,3-5` | `{1,3-5}` |
| `ln:true`, `ln:false`, `ln:27` | `showLineNumbers`, `showLineNumbers=false`, `showLineNumbers=27` |
| `fold:"Click to see the query"` | `fold`, and the text is shown on the collapsed block instead of the line count |

Not supported, because Obsidian itself then loses the language and stops highlighting:

- `js{1,4}`: write `js {1,4}`.
- `python:main.py`: write `python title="main.py"`.

## What the plugin changes when it writes

The plugin never rewrites a note on its own: it doesn't fill in missing languages, reorder parameters or convert older forms when a note is opened or saved. It writes only when you ask it to:

- **Changing the language** in the title bar replaces the first word. In a block with no language, the language is inserted at the start.
- **Changing the title** replaces only the `title=` part. An older `title:` or `file:` is rewritten as `title="..."`. Clearing the title removes it. A title with `"` is written as `title='...'`.
- **Formatting** (the button in the title bar, `Shift+Alt+F`, or the command "Format current code block") rewrites the code between the fences and keeps the opening and closing lines as they are. Supported languages: JavaScript, TypeScript, JSX, TSX, DataviewJS, JSON, JSONC, JSON5, CSS, SCSS, Less, HTML, Vue, YAML, Markdown, GraphQL, Java, C, C++, C#, Objective-C, PHP, XML, Rust, Bash, Python, Go and SQL, including dialects such as MySQL, PostgreSQL, SQLite, MariaDB, T-SQL, PL/SQL, BigQuery, Snowflake, Redshift, DuckDB, Hive, Spark SQL and Trino.
- **The editing helpers** (Enter, Tab, Backspace, closing brackets, paste, Toggle comment) change only what you type, like the editor's own keys.

Everything else on the opening line (other parameters, spaces, order) stays exactly as it was. In Live Preview, each change is one undo step.

## Data kept outside the note

- **Settings** are stored in `.obsidian/plugins/gogoga-codeblock/data.json`: the switches for code block appearance, line numbers, editing helpers and update notices, the long code limit, the plugin version you last saw, and the conflict notices you chose not to see again.
- **Expanded and collapsed blocks** are not saved anywhere: they are a view state, never written to the note or to the settings.

## Without the plugin

| Where | What you see |
|---|---|
| Obsidian reading view | A normal code block highlighted by its language. Parameters are hidden; no title, line numbers or folding |
| Obsidian Live Preview and source mode | The opening line shows the full text, such as ` ```ts title="..." {1,3-5} `, and the code is highlighted as usual |
| GitHub and other Markdown apps | Highlighted by the language; the parameters are ignored |

## Full example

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
A long log that should always show in full, without line numbers.
```
````

- **Python and Go** use [Ruff](https://github.com/wasm-fmt/ruff_fmt/tree/v0.17.7) and [Go’s standard formatter](https://github.com/wasm-fmt/gofmt/tree/v0.8.0) offline. Python uses the block’s indentation. Go uses gofmt style and accepts files and syntactically complete declaration, statement and expression fragments. A fragment that needs surrounding context can return a syntax error.

Enable **Unified syntax highlighting** in the plugin settings to use Shiki in reading view and live preview. Colors follow the current light or dark theme. Other languages, blocks above the highlighting limit, and grammar errors use Obsidian’s native highlighter.
