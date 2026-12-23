import { invoke } from "@tauri-apps/api/core";
import type { DockViewState } from "../types";

/**
 * 将主窗口隐藏至系统托盘。
 *
 * @returns 无返回值
 */
export async function hideToTray(): Promise<void> {
  return invoke("hide_to_tray");
}

/**
 * 查询当前边缘吸附状态。
 *
 * @returns 当前吸附视图状态
 */
export async function getDockState(): Promise<DockViewState> {
  return invoke<DockViewState>("get_dock_state");
}

/**
 * 请求展开贴边面板并激活主窗口，视图由吸附状态事件同步。
 *
 * @returns 请求完成后无返回值
 */
export async function expandDock(): Promise<void> {
  return invoke("expand_dock");
}

/**
 * 将组字状态同步给宿主，避免候选框引起的暂时失焦收起面板。
 *
 * @param composing 是否正在拼音/组字
 * @returns 无返回值
 */
export async function setImeComposing(composing: boolean): Promise<void> {
  return invoke("set_ime_composing", { composing });
}
