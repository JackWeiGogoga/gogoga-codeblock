import { normalizeLang } from "../lang";

/** 格式化用什么：Prettier 的解析器名，或 sql-formatter 的方言名 */
export type ClangFilename = "block.c" | "block.cpp" | "block.cs" | "block.m";
export type FormatterSpec = { kind: "prettier"; parser: string } | { kind: "sql"; dialect: string } | { kind: "ruff" } | { kind: "gofmt" } | { kind: "clang"; filename: ClangFilename } | { kind: "rustfmt" } | { kind: "shfmt" };

const pre = (parser: string): FormatterSpec => ({ kind: "prettier", parser });
const sql = (dialect: string): FormatterSpec => ({ kind: "sql", dialect });

const specs = new Map<string, FormatterSpec>(Object.entries({
  javascript: pre("babel"),
  jsx: pre("babel"),
  typescript: pre("babel-ts"),
  tsx: pre("babel-ts"),
  dataviewjs: pre("babel"),
  json: pre("json"),
  jsonc: pre("jsonc"),
  json5: pre("json5"),
  css: pre("css"),
  scss: pre("scss"),
  less: pre("less"),
  html: pre("html"),
  vue: pre("vue"),
  yaml: pre("yaml"),
  markdown: pre("markdown"),
  graphql: pre("graphql"),
  sql: sql("sql"),
  mysql: sql("mysql"),
  postgresql: sql("postgresql"),
  sqlite: sql("sqlite"),
  plsql: sql("plsql"),
  tsql: sql("tsql"),
  mariadb: sql("mariadb"),
  bigquery: sql("bigquery"),
  snowflake: sql("snowflake"),
  redshift: sql("redshift"),
  duckdb: sql("duckdb"),
  hive: sql("hive"),
  sparksql: sql("spark"),
  trino: sql("trino"),
  java: pre("java"),
  c: { kind: "clang", filename: "block.c" },
  cpp: { kind: "clang", filename: "block.cpp" },
  csharp: { kind: "clang", filename: "block.cs" },
  objectivec: { kind: "clang", filename: "block.m" },
  go: { kind: "gofmt" },
  rust: { kind: "rustfmt" },
  php: pre("php"),
  python: { kind: "ruff" },
  bash: { kind: "shfmt" },
  xml: pre("xml"),
}));

export function formatterFor(word: string): FormatterSpec | null {
  const formatter = specs.get(normalizeLang(word));
  // The language picker shares a group across shell dialects and console output.
  if (formatter?.kind === "shfmt" && word.trim().toLowerCase() !== "bash") return null;
  return formatter ?? null;
}
