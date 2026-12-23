import { invoke } from "@tauri-apps/api/core";
import type { ImportSnapshot } from "../types";
import { normalizeAppConfig } from "./config";

/**
 * 导出当前全部分组、便贴与设置到指定 JSON 文件路径。
 *
 * @param filePath 目标备份文件路径
 * @returns 无返回值
 */
export async function exportData(filePath: string): Promise<void> {
  await invoke("export_to_path", { path: filePath });
}

/**
 * 从指定备份文件导入并合并数据，直接返回最新全量快照供前端同步状态。
 *
 * @param filePath 待导入的备份文件路径
 * @returns 导入后的便贴、分组与设置快照
 */
export async function importData(filePath: string): Promise<ImportSnapshot> {
  const snapshot = await invoke<ImportSnapshot>("import_from_path", { path: filePath });
  return {
    notes: snapshot.notes,
    groups: snapshot.groups,
    settings: normalizeAppConfig(snapshot.settings),
  };
}
