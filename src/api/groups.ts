import { invoke } from "@tauri-apps/api/core";
import type { Group } from "../types";

/**
 * 获取全部自定义分组列表。
 *
 * @returns 分组数组
 */
export async function listGroups(): Promise<Group[]> {
  return invoke<Group[]>("list_groups");
}

/**
 * 创建新分组。
 *
 * @param name 分组名称
 * @returns 新建的分组对象
 */
export async function addGroup(name: string): Promise<Group> {
  return invoke<Group>("add_group", { name });
}

/**
 * 重命名既有分组。
 *
 * @param id 分组 ID
 * @param name 新名称
 * @returns 更新后的分组对象
 */
export async function renameGroup(id: number, name: string): Promise<Group> {
  return invoke<Group>("rename_group", { id, name });
}

/**
 * 删除指定分组；所属便贴自动回退为未分组。
 *
 * @param id 分组 ID
 * @returns 无返回值
 */
export async function deleteGroup(id: number): Promise<void> {
  return invoke("delete_group", { id });
}
