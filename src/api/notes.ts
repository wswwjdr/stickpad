import { invoke } from "@tauri-apps/api/core";
import type { MoveGroupFilter, Note } from "../types";

/**
 * 获取当前排序下的全部便贴列表。
 *
 * @returns 便贴数组
 */
export async function listNotes(): Promise<Note[]> {
  return invoke<Note[]>("list_notes");
}

/**
 * 新建便贴；若内容已存在则置顶该条目并按需更新备注。
 *
 * @param content 便贴正文
 * @param remark 可选备注
 * @param groupId 目标分组 ID；null 表示未分组
 * @returns 新增或置顶后的便贴对象
 */
export async function addNote(
  content: string,
  remark: string,
  groupId: number | null,
): Promise<Note> {
  return invoke<Note>("add_note", { content, remark, groupId });
}

/**
 * 更新指定便贴的内容、备注、敏感标记与所属分组。
 *
 * @param id 便贴 ID
 * @param content 更新后的正文
 * @param remark 更新后的备注
 * @param isSensitive 是否标记为敏感脱敏
 * @param groupId 目标分组 ID；null 表示未分组
 * @returns 更新后的便贴对象
 */
export async function updateNote(
  id: number,
  content: string,
  remark: string,
  isSensitive: boolean,
  groupId: number | null,
): Promise<Note> {
  return invoke<Note>("update_note", {
    id,
    content,
    remark,
    isSensitive,
    groupId,
  });
}

/**
 * 原子地将多条便贴批量设置到指定分组；null 表示移至未分组。
 *
 * @param ids 待修改的便贴 ID 列表
 * @param groupId 目标分组 ID；null 表示未分组
 * @returns 更新后的完整便贴列表
 */
export async function setNotesGroup(ids: number[], groupId: number | null): Promise<Note[]> {
  return invoke<Note[]>("set_notes_group", { ids, groupId });
}

/**
 * 删除指定便贴。
 *
 * @param id 便贴 ID
 * @returns 无返回值
 */
export async function deleteNote(id: number): Promise<void> {
  return invoke("delete_note", { id });
}

/**
 * 将便贴正文写入系统剪贴板。
 *
 * @param content 待复制的纯文本正文
 * @returns 无返回值
 */
export async function copyNote(content: string): Promise<void> {
  return invoke("copy_note", { content });
}

/**
 * 将便贴在当前分组作用域内上移一位。
 *
 * @param id 便贴 ID
 * @param groupFilter 当前排序作用域
 * @returns 重排后的完整便贴列表
 */
export async function moveNoteUp(id: number, groupFilter: MoveGroupFilter): Promise<Note[]> {
  return invoke<Note[]>("move_note_up", { id, groupFilter });
}

/**
 * 将便贴在当前分组作用域内下移一位。
 *
 * @param id 便贴 ID
 * @param groupFilter 当前排序作用域
 * @returns 重排后的完整便贴列表
 */
export async function moveNoteDown(id: number, groupFilter: MoveGroupFilter): Promise<Note[]> {
  return invoke<Note[]>("move_note_down", { id, groupFilter });
}

/**
 * 将便贴移动到当前分组作用域内的指定 1-based 位置。
 *
 * @param id 便贴 ID
 * @param position 目标位置（从 1 开始）
 * @param groupFilter 当前排序作用域
 * @returns 重排后的完整便贴列表
 */
export async function moveNoteToPosition(
  id: number,
  position: number,
  groupFilter: MoveGroupFilter,
): Promise<Note[]> {
  return invoke<Note[]>("move_note_to_position", { id, position, groupFilter });
}
