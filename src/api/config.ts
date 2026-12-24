import { invoke } from "@tauri-apps/api/core";
import { isTheme } from "../themes";
import type { AppConfig, Theme } from "../types";

export const DEFAULT_CONFIG: AppConfig = {
  window_opacity: 0.95,
  dock_opacity: 0.72,
  theme: "light",
  show_group_badge: false,
};

/**
 * 校验后端返回的外观配置，缺失字段使用默认值。
 *
 * @param raw 后端返回的原始配置对象
 * @returns 归一化后的应用配置
 */
export function normalizeAppConfig(raw: Partial<AppConfig>): AppConfig {
  const theme: Theme = isTheme(raw.theme) ? raw.theme : DEFAULT_CONFIG.theme;

  return {
    window_opacity: raw.window_opacity ?? DEFAULT_CONFIG.window_opacity,
    dock_opacity: raw.dock_opacity ?? DEFAULT_CONFIG.dock_opacity,
    theme,
    show_group_badge:
      typeof raw.show_group_badge === "boolean"
        ? raw.show_group_badge
        : DEFAULT_CONFIG.show_group_badge,
  };
}

/**
 * 读取当前持久化的应用配置。
 *
 * @returns 当前应用配置
 */
export async function getConfig(): Promise<AppConfig> {
  const raw = await invoke<Partial<AppConfig>>("get_config");
  return normalizeAppConfig(raw);
}

/**
 * 保存透明度与主题设置。
 *
 * @param input 待保存的配置项
 * @returns 后端校验并落盘后的最终配置
 */
export async function saveSettings(input: AppConfig): Promise<AppConfig> {
  const raw = await invoke<Partial<AppConfig>>("save_settings", {
    windowOpacity: input.window_opacity,
    dockOpacity: input.dock_opacity,
    theme: input.theme,
    showGroupBadge: input.show_group_badge,
  });
  return normalizeAppConfig(raw);
}

/**
 * 将全部设置恢复为系统默认值。
 *
 * @returns 默认应用配置
 */
export async function resetSettings(): Promise<AppConfig> {
  const raw = await invoke<Partial<AppConfig>>("reset_settings");
  return normalizeAppConfig(raw);
}
