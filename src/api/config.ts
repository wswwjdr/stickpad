import { invoke } from "@tauri-apps/api/core";
import { isTheme } from "../themes";
import type { AppConfig, SaveSettingsInput, Theme } from "../types";

type AppConfigRaw = Partial<AppConfig> & {
  windowWidth?: number;
  windowHeight?: number;
  windowOpacity?: number;
  dockOpacity?: number;
  theme?: string;
};

export const DEFAULT_CONFIG: AppConfig = {
  window_width: 384,
  window_height: 540,
  window_opacity: 0.95,
  dock_opacity: 0.72,
  theme: "light",
};

/**
 * 校验并归一化后端返回的配置对象，统一字段命名为 snake_case。
 *
 * @param raw 后端返回的原始配置对象
 * @returns 归一化后的应用配置
 */
export function normalizeAppConfig(raw: AppConfigRaw): AppConfig {
  const theme: Theme = isTheme(raw.theme) ? raw.theme : DEFAULT_CONFIG.theme;

  return {
    window_width: raw.window_width ?? raw.windowWidth ?? DEFAULT_CONFIG.window_width,
    window_height: raw.window_height ?? raw.windowHeight ?? DEFAULT_CONFIG.window_height,
    window_opacity: raw.window_opacity ?? raw.windowOpacity ?? DEFAULT_CONFIG.window_opacity,
    dock_opacity: raw.dock_opacity ?? raw.dockOpacity ?? DEFAULT_CONFIG.dock_opacity,
    theme,
  };
}

/**
 * 读取当前持久化的应用配置。
 *
 * @returns 当前应用配置
 */
export async function getConfig(): Promise<AppConfig> {
  const raw = await invoke<AppConfigRaw>("get_config");
  return normalizeAppConfig(raw);
}

/**
 * 保存窗口尺寸、透明度与主题设置。
 *
 * @param input 待保存的配置项
 * @returns 后端校验并落盘后的最终配置
 */
export async function saveSettings(input: SaveSettingsInput): Promise<AppConfig> {
  const raw = await invoke<AppConfigRaw>("save_settings", {
    windowWidth: input.window_width,
    windowHeight: input.window_height,
    windowOpacity: input.window_opacity,
    dockOpacity: input.dock_opacity,
    theme: input.theme,
  });
  return normalizeAppConfig(raw);
}

/**
 * 将全部设置恢复为系统默认值。
 *
 * @returns 默认应用配置
 */
export async function resetSettings(): Promise<AppConfig> {
  const raw = await invoke<AppConfigRaw>("reset_settings");
  return normalizeAppConfig(raw);
}
