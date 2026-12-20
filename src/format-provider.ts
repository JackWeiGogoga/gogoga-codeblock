import type { App } from "obsidian";

export type FormatResult =
  | { ok: true; code: string; cursor: number | null }
  | { ok: false; message: string; line: number | null; col: number | null };

export interface FormatOptions {
  /** Indentation unit, either a tab or a run of spaces. */
  unit: string;
  cursor: number | null;
  /** Yield so the host can paint while the engine initializes. */
  pause?: () => Promise<void>;
}

export interface FormatProvider {
  canFormat(lang: string): boolean;
  formatCode(lang: string, code: string, options: FormatOptions): Promise<FormatResult>;
}

// Both plugins run in the same renderer. Scope the versioned messages to the
// same App, and use the request so either plugin can load first.
const REQUEST = "gogoga-codeblock:request-formatter-v1";
const CHANGED = "gogoga-codeblock:formatter-v1";
type ProviderEvent = CustomEvent<{ app: App; provider: FormatProvider | null }>;

export function watchFormatter(app: App, update: (provider: FormatProvider | null) => void): () => void {
  const changed = (event: Event) => {
    const { detail } = event as ProviderEvent;
    if (detail?.app === app) update(detail.provider);
  };
  window.addEventListener(CHANGED, changed);
  window.dispatchEvent(new CustomEvent(REQUEST, { detail: app }));
  return () => window.removeEventListener(CHANGED, changed);
}

export function provideFormatter(app: App, provider: FormatProvider): () => void {
  const announce = (provider: FormatProvider | null) => window.dispatchEvent(new CustomEvent(CHANGED, { detail: { app, provider } }));
  const request = (event: Event) => {
    if ((event as CustomEvent<App>).detail === app) announce(provider);
  };
  window.addEventListener(REQUEST, request);
  announce(provider);
  return () => {
    window.removeEventListener(REQUEST, request);
    announce(null);
  };
}
