# gogoga Code Block

**English** | [简体中文](https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/README.zh-CN.md)

Code blocks with a title bar, line numbers, highlighted lines and folding, and smarter indentation while you type. **Notes stay plain Markdown code blocks**, so they read fine without the plugin, on mobile and on GitHub.

![Clicking a code block's title to rename it, picking another language from the list, then collapsing and expanding a long block](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/header-en.gif)

Interface in English or Simplified Chinese, following Obsidian · Desktop and mobile · Works as soon as it's on: existing code blocks get a title bar right away

## Highlights

### A title bar on every code block

The language, a title (usually a file name) and buttons to copy or collapse. Click the language to pick another one from a searchable list; click the title to edit it in place. Long code blocks collapse to their first 30 lines with a "Show all" bar.

### Indentation that follows the code

Enter after `{`, `(`, `[`, a Python or YAML `:` or an HTML tag indents one level; a closing bracket lines up with its opening line; Tab, Shift+Tab and Backspace move one level at a time using the block's own indentation; pasted code is aligned to the cursor.

![Typing a function inside a code block: Enter indents after the brace, and the closing brace lines up by itself](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/edit-en.gif)

### Optional offline formatting

**gogoga Code Formatter** is an optional plugin with its own [installation instructions](#optional-formatter). Enable both plugins to use the format button in the title bar, `Shift+Alt+F` or the command "Format current code block". It supports JavaScript, TypeScript, JSON, CSS, HTML, Vue, YAML, Markdown, GraphQL, Java, C, C++, C#, Objective-C, PHP, XML, Rust, Bash, Python, Go and SQL. The formatter includes its offline engines. If the engine reports a parse error, your code stays as it was. The notice includes a line or column when the engine supplies it. Use a fence tagged `bash` for Bash formatting.

![Clicking the format button on a JSON file written on one line and a CSS rule squeezed into one line](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/format-en.gif)

### Still plain Markdown

The title, line numbers, highlighted lines and folding are words after the language on the opening line, such as ` ```ts title="api.ts" {2-3} fold `. Obsidian without the plugin, GitHub and other Markdown apps ignore them and still highlight the code, so your notes are never locked in.

![A code block as the plugin draws it on the left, and the same note's source on the right](https://raw.githubusercontent.com/JackWeiGogoga/gogoga-codeblock/main/docs/readme/source-en.png)

### And more

- **Everywhere code shows**: Live Preview, reading view, embeds, hover previews, canvas cards, and code blocks inside lists, quotes and callouts
- **Line numbers and highlighted lines**: on by default; per block, start at any number or turn them off
- **Toggle comment** (Cmd/Ctrl+/) uses the language's own comment marks
- **Select all** (Cmd/Ctrl+A) selects the code block first, then the whole note
- **PDF export** expands every block and keeps its language. When source options can be matched, it also keeps the title, line numbers and highlights
- **Mobile**: large tap targets, long-press the language for a menu, and Indent / Outdent commands for the toolbar

## Install

Install **gogoga Code Block** from the GitHub release.

1. Open the [Releases page](https://github.com/JackWeiGogoga/gogoga-codeblock/releases/latest) and download the three files `main.js`, `manifest.json`, `styles.css` under **Assets**. **Don't download the Source code archives**: they are the source code, which Obsidian can't load.
2. In your vault's folder, go to `.obsidian/plugins/`, create a folder named `gogoga-codeblock`, and put the files in it, so you end up with paths like `<vault>/.obsidian/plugins/gogoga-codeblock/main.js`.
   - `.obsidian` is a hidden folder: press `⌘ ⇧ .` in Finder on macOS; on Windows, tick **Hidden items** under **View** in File Explorer.
3. Restart Obsidian (or click the refresh button under Settings → Community plugins), then enable **gogoga Code Block** in the list of installed plugins.

### Optional formatter

Download `main.js` and `manifest.json` from the same [gogoga Code Formatter release](https://github.com/JackWeiGogoga/gogoga-code-formatter/releases/latest). Copy them to `.obsidian/plugins/gogoga-code-formatter/` and enable both plugins. The [Formatter repository](https://github.com/JackWeiGogoga/gogoga-code-formatter) also has its source build instructions.

### Build from source

For a local Code Block build, run `pnpm install --frozen-lockfile` and `pnpm build`. Copy `dist/gogoga-codeblock` into the vault's `.obsidian/plugins/` folder and enable gogoga Code Block.

## Usage

It works as soon as it's on: every fenced code block in Live Preview and reading view gets a title bar. Everything else is optional words on the opening line.

### Syntax cheat sheet

````markdown
```ts title="api/request.ts" {2,4-5} showLineNumbers=10 fold
````

| Write | Meaning |
|---|---|
| `title="..."` | Title in the title bar, usually a file name. Use `title='...'` if the title contains `"` |
| `{1,3-5}` | Highlight lines 1, 3, 4 and 5 |
| `fold` | Start collapsed, showing only the title bar |
| `fold=false` | Never collapse this block automatically, however long |
| `showLineNumbers` / `showLineNumbers=false` | Show / hide line numbers for this block, whatever the setting |
| `showLineNumbers=10` or `startLineNumber=10` | Line numbers starting at 10 (highlighted lines then count from 10 too) |

Parameters go after the language, in any order. Mark words with `/word/` or added and removed lines with `ins={2}` and `del={3}`. Forms written for other code block tools are read too: `title:x`, `file:x`, `hl:1,3-5`, `ln:false`, `ln:27`, `fold:"text"`. The complete rules are in [Syntax](https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/docs/format.md).

<details>
<summary><b>Title bar: language, title, copy, collapse, format</b></summary>

- **Language**: click it for a searchable list, common languages first, then every language Obsidian can highlight. A block without a language shows "Plain text" and works the same way.
- **Title**: click it to edit in place. Enter or clicking elsewhere saves, Esc cancels, and clearing it removes the title. With no title, hover the empty part of the title bar for "Add title". A title can't contain backticks, or both single and double quotes; you get a message if it does.
- Changing the language or title rewrites only that part of the opening line; other parameters stay exactly as they were, and one Cmd/Ctrl+Z in Live Preview undoes it. This also works in reading view, embeds, hover previews and canvas cards.
- **Copy**: copies the code without the fences, and without the list or quote indentation around it.
- **Collapse / expand**: the button collapses any block to its title bar. Put the cursor on the title bar line in Live Preview to see and edit the opening line's text.

</details>

<details>
<summary><b>Folding and long code</b></summary>

- `fold` on the opening line makes a block start collapsed; the collapsed title bar shows how many lines the block has.
- Code blocks longer than 30 lines show their first 30, with a "Show all N lines" bar at the bottom; when expanded, a "Collapse" bar takes them back. Change the limit in the settings, or set it to 0 to turn this off. `fold=false` opts a single block out.
- Folding only changes the view. It never changes the file or the undo history.
- Switching between Live Preview and reading view in the same tab keeps blocks expanded or collapsed.
- Known limit: when Find (Cmd/Ctrl+F) matches text inside a collapsed part, the block doesn't expand by itself.

</details>

<details>
<summary><b>Editing inside code blocks</b></summary>

In Live Preview and source mode, also inside lists, quotes and callouts:

- **Enter** after `{`, `[`, `(`, a Python or YAML `:`, or an opening HTML tag indents one more level; between a pair of brackets it splits them onto three lines.
- **Closing brackets** line up with the line that opened them.
- **Tab, Shift+Tab and Backspace** move one level at a time, using the indentation the block already uses (tabs or spaces).
- **Paste** aligns the pasted code to the cursor.
- **Toggle comment** (Cmd/Ctrl+/) uses the language's comment marks: `//`, `#`, `--`, `<!-- -->` and so on.
- **Select all** (Cmd/Ctrl+A) selects the code block first; press it again for the whole note.
- **Indent code** and **Outdent code** are commands you can add to the mobile toolbar.

Turn off "Better editing inside code blocks" in the settings to get Obsidian's original keys back.

</details>

<details>
<summary><b>Formatting</b></summary>

- Formatting requires the optional **gogoga Code Formatter**. With both plugins enabled, use the format button in the title bar (shown only for supported languages), `Shift+Alt+F` while the cursor is in a code block, or the command "Format current code block".
- Supported: JavaScript, TypeScript, JSX, TSX, DataviewJS, JSON, JSONC, JSON5, CSS, SCSS, Less, HTML, Vue, YAML, Markdown, GraphQL, Java, C, C++, C#, Objective-C, PHP, XML, Rust, Bash, Python, Go and SQL, including MySQL, PostgreSQL, SQLite, MariaDB, T-SQL, PL/SQL, BigQuery, Snowflake, Redshift, DuckDB, Hive, Spark SQL and Trino.
- Indentation follows the code block's own style. When the engine reports a parse error, your code stays as it was. The plugin shows the available location and highlights the reported line when it can.
- The button also works in reading view, embeds, hover previews and canvas cards, writing straight back to the note.
- `Shift+Alt+F` follows the "Better editing inside code blocks" switch; the button and the command remain available while both plugins are enabled.

</details>

<details>
<summary><b>Reading view, embeds, PDF and mobile</b></summary>

- Reading view, embeds, hover previews and canvas cards get the same title bar, line numbers, highlighted lines, folding and copy button.
- PDF export expands every block and omits controls. It preserves titles, line numbers and marks when it can resolve the source options. If matching is ambiguous, the title bar shows the language.
- Code blocks of other plugins and of Obsidian itself (`mermaid`, `dataview`, `math`, `query` and the like) keep their own look.
- On phones and tablets the title bar buttons are always visible and easy to tap. Long titles are shortened instead of pushing the buttons away. Long-press the language for a menu to change the language or add or edit the title.

</details>

<details>
<summary><b>Settings</b></summary>

- **Code block appearance (title bar, folding, line numbers, highlighted lines)** (on by default): turn off to get Obsidian's original code blocks.
- **Show line numbers** (on by default): a single block can override it with `showLineNumbers`, `showLineNumbers=false` or `showLineNumbers=10`.
- **Collapse long code blocks after** (30 by default): 0 turns it off.
- **Better editing inside code blocks** (on by default): Enter, Tab, Backspace, closing brackets, paste, Toggle comment, Select all and `Shift+Alt+F`.
- **Unified syntax highlighting** (off by default) uses Shiki for bundled languages in Live Preview and reading view. Source mode and unsupported, oversized or failed highlights use Obsidian’s colors. Choose separately for light and dark mode from 15 built-in themes, or import a VS Code JSON or JSONC file up to 512 KB. The block background follows the selected theme. For themes that inherit colors, run `Developer: Generate Color Theme From Current Settings` in VS Code and import the exported file.
- **Show what's new after updates** (on by default).

</details>

<details>
<summary><b>Using it with other code block plugins</b></summary>

Some plugins also change how code blocks look (adding their own title bar, line numbers or copy button), and some also handle Tab, Enter and Select all inside code blocks. With such a plugin on as well:

- **Both change how code blocks look**: the two title bars, line numbers and buttons are drawn on top of each other, and parts of either may be covered or misaligned.
- **Both handle keys in code blocks**: the two compete for Tab, Enter and Select all, so these keys may not do what either plugin intends.

When the plugin finds one of these at startup, it shows a notice naming it, with **Go turn it off** and **Don't show again**; the settings page lists it at the top. Nothing is turned off for you. What to do:

- Keep one plugin for each job: turn off the other plugin, or
- Keep both, and turn off the overlapping part here: **Code block appearance** for display, or **Better editing inside code blocks** for keys. The notice then no longer counts that part.

Plugins that only format code when you click something don't get in the way and aren't reported.

</details>

## Using it with AI

A code block is plain Markdown, so any AI that writes notes can write these. [`skills/gogoga-codeblock/SKILL.md`](https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/skills/gogoga-codeblock/SKILL.md) tells it the parameters. In Claude Code, or another tool that supports Agent Skills, copy the `skills/gogoga-codeblock` folder into its skills folder (for Claude Code, `~/.claude/skills/`). With other AI tools, paste the file's content into the conversation as instructions.

## Community

Bugs and feature requests: please open an [issue](https://github.com/JackWeiGogoga/gogoga-codeblock/issues) with a screenshot or recording and the version. Usage questions are welcome in [GitHub Discussions](https://github.com/JackWeiGogoga/gogoga-site/discussions/categories/q-a). Chinese-speaking users can also join the WeChat group: add `JackWeiGogoga` with the note “gogoga”, or scan the QR code on the [community page](https://obsidian.gogoga.top/en/community/).

## Support

gogoga is free and open source. If this plugin helps you, you can support its development on [afdian (爱发电)](https://afdian.com/a/jackweigogoga). Bug reports and ideas help just as much.

## License

[MIT](LICENSE)
