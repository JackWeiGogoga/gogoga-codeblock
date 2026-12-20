/** 可搜索的语言列表（规划 F1）：常用的在前，后面是 Obsidian 能高亮的全部语言。手机上 SuggestModal 自己全屏 */
import { type App, loadPrism, SuggestModal } from "obsidian";
import { langItems, type LangItem, normalizeLang, searchLangs } from "../core/lang";
import { t } from "../editor/i18n";

/** Prism 登记的语言，同一份语法的几个名字归成一组（js / javascript）；读不到就只有自己的语言表 */
async function prismLangs(): Promise<string[][]> {
  try {
    const prism = (await loadPrism()) as { languages?: Record<string, unknown> };
    const groups = new Map<unknown, string[]>();
    for (const [word, grammar] of Object.entries(prism.languages ?? {})) {
      // extend、insertBefore、DFS 是工具函数；plain 一类没有语法的不列
      if (typeof grammar !== "object" || grammar === null || !Object.keys(grammar).length) continue;
      const g = groups.get(grammar);
      if (g) g.push(word);
      else groups.set(grammar, [word]);
    }
    return [...groups.values()];
  } catch {
    return [];
  }
}

class LangPicker extends SuggestModal<LangItem> {
  private picked = false;

  constructor(
    app: App,
    private readonly items: LangItem[],
    private readonly current: string,
    private readonly done: (word: string | null) => void,
  ) {
    super(app);
    this.limit = 1000;
    this.setPlaceholder(t("pickLang"));
    this.modalEl.addClass("ggc-lang-modal");
  }

  getSuggestions(query: string): LangItem[] {
    return searchLangs(this.items, query);
  }

  renderSuggestion(item: LangItem, el: HTMLElement): void {
    el.addClass("ggc-lang-item");
    el.createSpan({ text: item.name });
    const on = normalizeLang(this.current) === normalizeLang(item.word);
    el.toggleClass("is-current", on);
    el.createSpan({ cls: "ggc-lang-word", text: on ? t("currentLang") : item.word });
  }

  // SuggestModal 先关窗、再调 onChooseSuggestion：等这一轮过去才知道是不是取消
  onChooseSuggestion(item: LangItem): void {
    this.picked = true;
    this.done(item.word);
  }

  onClose(): void {
    super.onClose();
    window.setTimeout(() => {
      if (!this.picked) this.done(null);
    }, 0);
  }
}

/** 弹出列表；取消返回 null */
export async function pickLang(app: App, current: string): Promise<string | null> {
  const items = langItems(await prismLangs());
  return new Promise((done) => new LangPicker(app, items, current, done).open());
}
