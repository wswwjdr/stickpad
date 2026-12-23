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
 * 切换贴边状态的临时展开或收回。
 *
 * @param expanded true 展开为完整面板，false 收回为贴边胶囊
 * @returns 更新后的吸附视图状态
 */
export async function dockSetExpanded(expanded: boolean): Promise<DockViewState> {
  return invoke<DockViewState>("dock_set_expanded", { expanded });
}

/**
 * 把当前是否处于 IME 组字同步给宿主，避免候选框引起的伪 Moved 触发吸附。
 *
 * @param composing 是否正在拼音/组字
 * @returns 无返回值
 */
export async function setImeComposing(composing: boolean): Promise<void> {
  return invoke("set_ime_composing", { composing });
}
