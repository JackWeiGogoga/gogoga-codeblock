/**
 * 语言表（纯 TS）：别名、显示名、常用语言列表、行注释符号、缩进惯例。
 * 语言词大小写不敏感；不认识的语言原样显示，没有注释写法。
 */

/** 行注释（每行前面加）或块注释（每行包一对） */
export type CommentStyle = { line: string } | { block: readonly [string, string] };
/** 缩进惯例：tab，或几个空格 */
export type IndentUnit = "tab" | 2 | 4;

export interface LangDef {
  /** 小写的标准名（也是 lang 别名表的键） */
  id: string;
  /** 标题栏显示的名字 */
  name: string;
  /** 其他写法（小写） */
  aliases: readonly string[];
  comment?: CommentStyle;
  indent?: IndentUnit;
}

const line = (s: string): CommentStyle => ({ line: s });
const SLASH = line("//");
const HASH = line("#");
const DASH = line("--");
const PCT = line("%");
const SEMI = line(";");
const XML: CommentStyle = { block: ["<!--", "-->"] };
const CSS: CommentStyle = { block: ["/*", "*/"] };

function L(id: string, name: string, aliases: string[], comment?: CommentStyle, indent?: IndentUnit): LangDef {
  const d: LangDef = { id, name, aliases };
  if (comment) d.comment = comment;
  if (indent !== undefined) d.indent = indent;
  return d;
}

export const LANGS: readonly LangDef[] = [
  L("javascript", "JavaScript", ["js", "mjs", "cjs", "node"], SLASH),
  L("jsx", "JSX", [], SLASH),
  L("typescript", "TypeScript", ["ts", "mts", "cts"], SLASH),
  L("tsx", "TSX", [], SLASH),
  L("dataviewjs", "DataviewJS", [], SLASH),
  L("json", "JSON", []),
  L("jsonc", "JSON with Comments", [], SLASH),
  L("json5", "JSON5", [], SLASH),
  L("css", "CSS", [], CSS),
  L("scss", "SCSS", [], SLASH),
  L("less", "Less", [], SLASH),
  L("html", "HTML", ["htm", "xhtml"], XML),
  L("vue", "Vue", [], XML),
  L("yaml", "YAML", ["yml"], HASH, 2),
  L("markdown", "Markdown", ["md"], XML),
  L("graphql", "GraphQL", ["gql"], HASH),
  L("sql", "SQL", [], DASH),
  L("mysql", "MySQL", [], DASH),
  L("postgresql", "PostgreSQL", ["postgres", "psql", "pgsql"], DASH),
  L("sqlite", "SQLite", [], DASH),
  L("plsql", "PL/SQL", ["oracle"], DASH),
  L("tsql", "T-SQL", ["mssql", "sqlserver", "transactsql"], DASH),
  L("mariadb", "MariaDB", [], DASH),
  L("bigquery", "BigQuery", [], DASH),
  L("snowflake", "Snowflake", [], DASH),
  L("redshift", "Redshift", [], DASH),
  L("duckdb", "DuckDB", [], DASH),
  L("hive", "Hive", ["hiveql"], DASH),
  L("sparksql", "Spark SQL", ["spark"], DASH),
  L("trino", "Trino", ["presto"], DASH),
  // 行注释 //
  L("java", "Java", [], SLASH),
  L("c", "C", ["h"], SLASH),
  L("cpp", "C++", ["c++", "cc", "cxx", "hpp", "hh"], SLASH),
  L("csharp", "C#", ["cs", "c#", "dotnet"], SLASH),
  L("objectivec", "Objective-C", ["objc", "objective-c"], SLASH),
  L("go", "Go", ["golang"], SLASH, "tab"),
  L("rust", "Rust", ["rs"], SLASH),
  L("swift", "Swift", [], SLASH),
  L("kotlin", "Kotlin", ["kt", "kts"], SLASH),
  L("scala", "Scala", ["sc"], SLASH),
  L("groovy", "Groovy", ["gradle"], SLASH),
  L("dart", "Dart", [], SLASH),
  L("php", "PHP", [], SLASH),
  L("zig", "Zig", [], SLASH),
  L("solidity", "Solidity", ["sol"], SLASH),
  L("protobuf", "Protocol Buffers", ["proto"], SLASH),
  L("glsl", "GLSL", ["hlsl", "wgsl"], SLASH),
  L("arduino", "Arduino", ["ino"], SLASH),
  // 行注释 #
  L("python", "Python", ["py", "py3", "python3"], HASH, 4),
  L("bash", "Bash", ["sh", "zsh", "shell", "shellscript", "console", "fish", "ksh"], HASH),
  L("powershell", "PowerShell", ["ps1", "ps", "pwsh", "psm1"], HASH),
  L("toml", "TOML", [], HASH),
  L("ruby", "Ruby", ["rb"], HASH),
  L("perl", "Perl", ["pl"], HASH),
  L("r", "R", [], HASH),
  L("julia", "Julia", ["jl"], HASH),
  L("elixir", "Elixir", ["ex", "exs"], HASH),
  L("nim", "Nim", [], HASH),
  L("crystal", "Crystal", ["cr"], HASH),
  L("dockerfile", "Dockerfile", ["docker", "containerfile"], HASH),
  L("makefile", "Makefile", ["make", "mk", "mak"], HASH, "tab"),
  L("cmake", "CMake", [], HASH),
  L("nginx", "Nginx", ["nginxconf"], HASH),
  L("properties", "Properties", ["conf", "env", "dotenv"], HASH),
  L("gitignore", "gitignore", ["ignore"], HASH),
  L("tcl", "Tcl", [], HASH),
  L("coffeescript", "CoffeeScript", ["coffee"], HASH),
  L("nix", "Nix", [], HASH),
  L("hcl", "HCL", ["terraform", "tf"], HASH),
  // 行注释 --
  L("lua", "Lua", [], DASH),
  L("haskell", "Haskell", ["hs"], DASH),
  L("elm", "Elm", [], DASH),
  L("ada", "Ada", [], DASH),
  L("vhdl", "VHDL", [], DASH),
  L("applescript", "AppleScript", [], DASH),
  // 行注释 %
  L("latex", "LaTeX", ["tex"], PCT),
  L("matlab", "MATLAB", ["octave"], PCT),
  L("erlang", "Erlang", ["erl"], PCT),
  L("prolog", "Prolog", [], PCT),
  // 行注释 ;
  L("lisp", "Lisp", ["commonlisp", "elisp", "emacs-lisp"], SEMI),
  L("clojure", "Clojure", ["clj", "cljs", "edn"], SEMI),
  L("scheme", "Scheme", ["racket", "rkt"], SEMI),
  L("ini", "INI", ["cfg"], SEMI),
  L("asm", "Assembly", ["assembly", "nasm", "x86asm", "armasm"], SEMI),
  // 其他
  L("mermaid", "Mermaid", [], line("%%")),
  L("vim", "Vim Script", ["vimscript", "viml"], line('"')),
  L("xml", "XML", ["xsl", "xslt", "rss", "atom", "plist"], XML),
  L("svg", "SVG", [], XML),
  L("batch", "Batch", ["bat", "cmd"], line("REM")),
  L("vb", "Visual Basic", ["vbnet", "vba", "vbscript"], line("'")),
  L("fortran", "Fortran", ["f90", "f95"], line("!")),
  L("diff", "Diff", ["patch"]),
  L("text", "Plain text", ["txt", "plain", "plaintext"]),
  L("csv", "CSV", []),
  L("math", "Math", ["latexmath"]),
  L("dataview", "Dataview", [], SLASH),
  L("query", "Query", []),
];

/** 标题栏语言列表里排在前面的常用语言（之后是 Obsidian 能高亮的全部语言） */
export const COMMON_LANGS: readonly string[] = [
  "javascript", "typescript", "python", "java", "c", "cpp", "csharp", "go", "rust", "bash",
  "json", "yaml", "html", "css", "scss", "sql", "markdown", "php", "ruby", "kotlin",
  "swift", "dart", "lua", "jsx", "tsx", "vue", "xml", "toml", "dockerfile", "powershell", "mermaid", "text",
];

const BY_WORD = new Map<string, LangDef>();
for (const d of LANGS) for (const w of [d.id, ...d.aliases]) BY_WORD.set(w, d);

/** 语言词 → 标准名（小写）；不认识的返回小写原文 */
export function normalizeLang(word: string): string {
  const w = word.trim().toLowerCase();
  return BY_WORD.get(w)?.id ?? w;
}

/** 语言的定义；不认识返回 null */
export function langDef(word: string): LangDef | null {
  return BY_WORD.get(word.trim().toLowerCase()) ?? null;
}

/** 显示名；不认识的显示原文，没写语言返回 ""（界面显示「纯文本」） */
export function langName(word: string): string {
  return langDef(word)?.name ?? word.trim();
}

/** 注释写法；不知道返回 null（界面提示「不知道 X 的注释写法」，不改内容） */
export function commentFor(word: string): CommentStyle | null {
  return langDef(word)?.comment ?? null;
}

/** 空代码块按什么缩进；null = 跟 Obsidian 的缩进设置 */
export function indentFor(word: string): IndentUnit | null {
  return langDef(word)?.indent ?? null;
}

/** 语言列表里的一项：word = 写进笔记的词 */
export interface LangItem {
  word: string;
  name: string;
  aliases: readonly string[];
}

/** 语言列表：常用的在前，后面按名字排：语言表里的、Obsidian 能高亮的（extra，一组里的几个词是同一种语言） */
export function langItems(extra: readonly (readonly string[])[]): LangItem[] {
  const item = (d: LangDef): LangItem => ({ word: d.id, name: d.name, aliases: d.aliases });
  const common = COMMON_LANGS.map((id) => item(BY_WORD.get(id)!));
  const rest = LANGS.filter((d) => !COMMON_LANGS.includes(d.id)).map(item);
  for (const words of extra) {
    if (!words.length || words.some((w) => BY_WORD.has(w.toLowerCase()))) continue;
    rest.push({ word: words[0], name: words[0], aliases: words.slice(1) });
  }
  rest.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), "en"));
  return [...common, ...rest];
}

/** 搜索：名字、写法、别名都算；完全一样的在前，其次开头一样的，再是中间有的，同一档保持原来的顺序 */
export function searchLangs(items: readonly LangItem[], query: string): LangItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  const rank = (i: LangItem) => {
    const words = [i.name.toLowerCase(), i.word, ...i.aliases];
    return words.includes(q) ? 0 : words.some((w) => w.startsWith(q)) ? 1 : words.some((w) => w.includes(q)) ? 2 : 3;
  };
  return items.map((i) => ({ i, r: rank(i) })).filter((x) => x.r < 3).sort((a, b) => a.r - b.r).map((x) => x.i);
}
