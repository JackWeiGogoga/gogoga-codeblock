# Offline engines

gogoga Code Block uses Obsidian’s highlighting by default. Optional unified highlighting uses the bundled Shiki grammars and follows Obsidian’s light and dark modes. Source mode and code blocks the bundled highlighter cannot handle use Obsidian’s highlighting.

The optional gogoga Code Formatter companion contains the offline formatting engines. Build the companion from source to use formatting. See the [installation instructions](../README.md#install).

- Prettier and its Java, PHP and XML plugins handle their respective languages.
- Ruff formats Python, gofmt formats Go, and the dprint rustfmt plugin formats Rust. Rust input needs a complete item such as a function. Use a Bash fence tagged `bash` to format it with shfmt.
- Clang-Format handles C, C++, C# and Objective-C, including some incomplete fragments. Use a compiler to check syntax.
- SQL Formatter supports multiple SQL dialects.

Licenses ship inside each bundle. See the [highlighting notices](third-party-highlighting-notices.txt), [formatter notices](third-party-notices.txt) and [gzip notice](third-party-gzip-notice.txt).
