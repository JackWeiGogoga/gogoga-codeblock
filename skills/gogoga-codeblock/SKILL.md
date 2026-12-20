---
name: gogoga-codeblock
description: Write fenced code blocks for the gogoga Code Block plugin for Obsidian. Use when the user asks for a code block, snippet or 代码块 in an Obsidian note that should have a title or file name, line numbers (or numbering that starts at a given line), highlighted lines, or should start collapsed, or wants to convert code block parameters written for other tools. Covers the opening fence line (the info string): the language word, `title="..."`, `{1,3-5}`, `fold`, `fold=false`, `showLineNumbers`, `startLineNumber`, the older forms the plugin also reads, and how such a block looks without the plugin.
---

# gogoga Code Block

The plugin has no file format of its own: a code block is a standard fenced Markdown code block. Everything it adds (title, line numbers, highlighted lines, folding) is written as words after the language on the opening fence line. Obsidian, GitHub and other Markdown tools ignore those words and still highlight the code by the language, so a note stays readable without the plugin.

## The code block

````markdown
```ts title="api/request.ts" {2,4-5} showLineNumbers
export async function get(url: string) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(res.statusText);
  }
  return res.json();
}
```
````

- Fences are ` ``` ` or `~~~`, three or more characters, indented at most 3 spaces. The closing fence uses the same character, at least as many of them, alone on its line. Four-space indented code blocks are not handled.
- Code blocks in lists, quotes, callouts and nested quotes work: every line carries the same prefix as the opening fence (`> ` for a quote, the list indentation for a list item).
- The info string must not contain a backtick (Obsidian then doesn't treat the line as a fence at all).

## The opening line

The first word is the language, as in plain Markdown. After it come the parameters, separated by spaces, in any order.

| Write | Meaning |
|---|---|
| `ts`, `python`, `sql` … | Language, case-insensitive; common aliases work (`js` / `javascript`, `yml` / `yaml`, `sh` / `bash`). Leave it out for plain text |
| `title="..."` | Title shown in the title bar, usually a file name. Spaces and any language are fine inside the quotes. If the title contains `"`, write `title='...'` instead |
| `{1,3-5}` | Highlight lines 1, 3, 4 and 5. Commas between items, `a-b` for a range. Numbers outside the block are ignored |
| `ins={2,4-5}` / `del={3}` | Green added lines and red removed lines, using displayed line numbers |
| `diff` or `diff=true` | Color lines starting with `+` or `-`. The `diff` language enables this by default. `diff=false` disables prefix-based coloring |
| `/word/` | Highlight literal, case-sensitive matches within each line. Use more than one selector if needed, e.g. `/user ID/ /token/`. Escape a slash as `\/` |
| `fold` | Start collapsed: only the title bar shows until the reader expands it. `fold=true` is the same |
| `fold=false` | Never collapse this block automatically, even when it is long |
| `showLineNumbers` | Show line numbers for this block even when they are off in the settings. `showLineNumbers=true` is the same |
| `showLineNumbers=false` | Hide line numbers for this block |
| `showLineNumbers=10` | Show line numbers starting at 10 |
| `startLineNumber=10` | Same as `showLineNumbers=10` |

Rules:

- When line numbers start at N, `{…}` uses the displayed numbers: with `showLineNumbers=10`, `{12}` highlights the third line.
- If a parameter appears twice, the last one wins.
- Words the plugin doesn't know are kept as they are and ignored (for example `collapse={2}` from other tools).
- A block without a language can start directly with a parameter (` ```fold ` or ` ```title="notes" `): these are read as parameters, not as a language.
- A title can't contain a backtick, and can't contain both `"` and `'`.
- By default, blocks longer than 30 lines show their first 30 lines and a bar to expand (users can change or turn off that limit). Use `fold=false` for a long block that should always show in full, and `fold` for a block that should start collapsed.
- Code blocks of languages that other plugins render (`mermaid`, `dataview`, `math`, `query` and the like) are left alone: no title bar, numbers or highlighting.

## Older forms the plugin also reads

These come from other code block tools. The plugin reads them, but write the standard form above in new notes. When the user edits the title in the title bar, the plugin rewrites `title:` or `file:` as `title="..."`.

| Older form | Read as |
|---|---|
| `title:name`, `title:"a b"` | `title="..."` |
| `file:name` | `title="..."` |
| `hl:1,3-5` | `{1,3-5}` |
| `ln:true`, `ln:false`, `ln:27` | `showLineNumbers`, `showLineNumbers=false`, `showLineNumbers=27` |
| `fold:"Click to see the query"` | `fold`, with that text shown on the collapsed block instead of the line count |

Not supported, because Obsidian itself then loses the language: `js{1,4}` (write `js {1,4}`) and `python:main.py` (write `python title="main.py"`).

## Examples

A config file with a title, starting collapsed:

````markdown
```yaml title="docker-compose.yml" fold
services:
  web:
    image: nginx
```
````

An excerpt from line 120 of a file, with the changed line highlighted:

````markdown
```python title="app/models.py" showLineNumbers=120 {122}
class User(Base):
    __tablename__ = "users"
    email = Column(String, unique=True)
```
````

A long log that should never collapse, without line numbers:

````markdown
```text fold=false showLineNumbers=false
...
```
````

## What the plugin writes

The plugin only changes a note when the user asks it to:

- Changing the language or title in the title bar replaces just that word or the `title=` part of the opening line. Other parameters, spaces and order stay as they are.
- Formatting (title bar button, `Shift+Alt+F`, or the command "Format current code block") rewrites the code inside the block. Supported: JavaScript, TypeScript, JSX, TSX, DataviewJS, JSON, JSONC, JSON5, CSS, SCSS, Less, HTML, Vue, YAML, Markdown, GraphQL, Python, Go and SQL (with MySQL, PostgreSQL, SQLite and other dialects).
- Expanding and collapsing never change the file.
