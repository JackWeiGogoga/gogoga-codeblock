# Changelog

All notable changes to gogoga Code Block are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). 中文版见 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md).

## [Unreleased]

## [0.2.0] - 2026-12-22

### Added

- Turn on unified syntax highlighting to choose from 15 built-in Shiki themes (6 light and 9 dark). Themes load on demand. Shiki stays off by default.
- Choose a theme for each Obsidian mode. You can use a dark theme in light mode or a light theme in dark mode. The code block background, title bar, line numbers, highlighted lines and caret all follow your selection.
- Import VS Code themes from `.json` or `.jsonc` files and remove them in settings. Imported themes sync across devices when you sync plugin settings.

### Changed

- Code formatting is now distributed separately. To use it, install the optional formatter from its [release page](https://github.com/JackWeiGogoga/gogoga-code-formatter/releases/latest).

## [0.1.1] - 2026-12-21

### Fixed

- Fixed a build issue that blocked review for the Obsidian Community plugins directory.

## [0.1.0] - 2026-12-20

### Added

- **A title bar on every code block**: the language, a title (`title="api.ts"`) and buttons to copy and collapse. Click the language to pick another from a searchable list, or click the title to edit it in place. Works in Live Preview, reading view, embeds, hover previews, canvas cards, and inside lists, quotes and callouts.
- **Line numbers, highlighted lines and folding**: line numbers are on by default (per block: `showLineNumbers=false`, or `showLineNumbers=10` to start at 10); `{1,3-5}` highlights lines; `fold` starts a block collapsed, and code longer than 30 lines shows its first 30 with a "Show all" bar (change or turn off in settings). Use `/word/` to highlight text and `ins={2}` or `del={3}` to mark changes. Folding keeps the Markdown unchanged.
- **Indentation that follows the code**: Enter after a bracket, a Python or YAML colon or an HTML tag indents one level; closing brackets line up; Tab, Shift+Tab and Backspace move one level using the block's own indentation; pasted code is aligned to the cursor; Toggle comment uses the language's comment marks; Cmd/Ctrl+A selects the code block first. Indent and Outdent commands for the mobile toolbar.
- **Optional unified highlighting** uses Shiki for bundled languages in Live Preview and reading view. The setting starts off.
- **Still plain Markdown**: everything is written as words after the language on the opening line, so notes read fine without the plugin and on GitHub. Forms written for other code block tools (`title:`, `hl:`, `ln:`, `fold:`) are read too. PDF export expands all blocks and retains display options when it can match them to the source.
- **Phones and tablets, and other plugins**: buttons are always visible and easy to tap, and long-press the language for a menu. If another plugin that also changes code blocks is on, a notice tells you which one; nothing is turned off for you.

### Optional formatting

gogoga Code Formatter is a separate plugin currently available by building from source. Enable both plugins to use offline formatters. The 0.1.0 release assets install gogoga Code Block.

[Unreleased]: https://github.com/JackWeiGogoga/gogoga-codeblock/compare/0.2.0...HEAD
[0.2.0]: https://github.com/JackWeiGogoga/gogoga-codeblock/compare/0.1.1...0.2.0
[0.1.1]: https://github.com/JackWeiGogoga/gogoga-codeblock/compare/0.1.0...0.1.1
[0.1.0]: https://github.com/JackWeiGogoga/gogoga-codeblock/releases/tag/0.1.0
