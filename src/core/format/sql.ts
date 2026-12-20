/** sql-formatter（打进 main.js，第一次格式化 SQL 才初始化）。关键字大小写等都用默认值 */
import type { SqlLanguage } from "sql-formatter";

export async function sqlFormat(dialect: string, code: string, o: { useTabs: boolean; tabWidth: number; pause?: () => Promise<void> }): Promise<string> {
  await o.pause?.();
  const { format } = await import("sql-formatter");
  await o.pause?.();
  return format(code, { language: dialect as SqlLanguage, useTabs: o.useTabs, tabWidth: o.tabWidth });
}
