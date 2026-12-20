export const MAX_SUGGEST_LENGTH = 4000;

/** Require recognizable syntax so prose and language-neutral snippets stay quiet. */
export function suggestLanguage(source: string): string | null {
  if (source.length > MAX_SUGGEST_LENGTH) return null;
  const code = source.trim();
  if (!code) return null;

  if (/^#![^\n]*\bpython\d?(?:\.\d+)?\b/.test(code)) return "python";
  if (/^#![^\n]*\b(?:ba|da|z|k)?sh\b/.test(code)) return "bash";

  if (code.startsWith("{") || code.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(code);
      const object = (value: unknown): boolean => value !== null && typeof value === "object" &&
        !Array.isArray(value) && Object.keys(value).length > 0;
      if (object(parsed) || (Array.isArray(parsed) && parsed.length > 0 && parsed.every(object))) return "json";
    } catch {
      // The block can still match another language.
    }
  }

  if (/^diff --git a\/\S+ b\/\S+\n[\s\S]*\n@@ -\d/.test(code) ||
      /^--- \S[^\n]*\n\+\+\+ \S[^\n]*\n@@ -\d/.test(code)) return "diff";
  if (/^(?:async )?def [A-Za-z_]\w*\([^\n]*\)(?:\s*->[^:\n]+)?:[^\S\n]*\n[ \t]+\S/m.test(code)) return "python";
  if (/^package \w+[ \t]*\n/.test(code) && /^(?:import\b|func \w+\()/m.test(code)) return "go";
  if (/^(?:export\s+)?(?:const|let) [A-Za-z_$][\w$]*[ \t]*:[ \t]*[\w[\]<>, |]+[ \t]*=/m.test(code) ||
      /^(?:export\s+)?interface [A-Za-z_$][\w$]*\s*\{\s*[\w$]+\??:\s*\w/m.test(code)) return "typescript";
  if (/^(?:export\s+)?(?:const|let) [A-Za-z_$][\w$]*[ \t]*=[^=\n][^\n]*;[ \t]*$/m.test(code) ||
      /^(?:export\s+)?(?:async\s+)?function [A-Za-z_$][\w$]*\([\w$, \t]*\)\s*\{[\s\S]*\}$/.test(code)) return "javascript";
  if (/^<!doctype html\b/i.test(code) || /^<(html|div|section|article|script|table|p)\b[^>]*>[\s\S]*<\/\1>$/i.test(code)) return "html";
  if (/^SELECT\s+[^;\n]+\s+FROM\s+[A-Za-z_]\w*[^;]*;$/i.test(code)) return "sql";
  return null;
}
