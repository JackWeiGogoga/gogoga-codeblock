import { Plugin } from "obsidian";
import { canFormat, formatCode } from "./core/format";
import { provideFormatter } from "./format-provider";

export default class CodeFormatterPlugin extends Plugin {
  onload(): void {
    this.register(provideFormatter(this.app, { canFormat, formatCode }));
  }
}
