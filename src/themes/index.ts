import type { Theme } from "../types";

export interface ThemeMeta {
  id: Theme;
  label: string;
}

/**
 * 全应用唯一主题注册表：标题栏切换菜单、设置页预览卡与配置校验均以此为准。
 */
export const THEME_LIST: ReadonlyArray<ThemeMeta> = [
  { id: "light", label: "陶瓷白" },
  { id: "dark", label: "曜石黑" },
  { id: "paper", label: "质感暖纸" },
];

const THEME_ID_SET: ReadonlySet<string> = new Set(THEME_LIST.map((item) => item.id));

/**
 * 判断未知值是否为受支持的主题标识。
 *
 * @param value 待校验的主题值
 * @returns 是否为合法的 Theme 枚举值
 */
export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && THEME_ID_SET.has(value);
}
