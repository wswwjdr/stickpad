import { useCallback, useEffect, useState } from "react";
import {
  addNote,
  deleteNote,
  listNotes,
  moveNoteDown,
  moveNoteToPosition,
  moveNoteUp,
  setNotesGroup,
  updateNote,
} from "../api/notes";
import type { MoveGroupFilter, Note } from "../types";

/**
 * 管理便贴列表与 CRUD/排序状态。
 * 增删改操作均通过接口返回值直接更新本地状态，不额外发起列表刷新请求。
 *
 * @returns 便贴状态及全部操作方法
 */
export function useNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listNotes()
      .then((data) => {
        setError(null);
        setNotes(data);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setLoading(false));
  }, []);

  /**
   * 新增或去重置顶一条便贴，直接把返回项放到列表顶部。
   *
   * @param content 正文内容
   * @param remark 可选备注
   * @param groupId 归属分组 ID；null 为未分组
   * @returns 新增或置顶后的便贴对象
   */
  const create = useCallback(async (content: string, remark: string, groupId: number | null) => {
    try {
      setError(null);
      const created = await addNote(content, remark, groupId);
      setNotes((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      return created;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw err;
    }
  }, []);

  /**
   * 更新单条便贴并原地同步状态。
   *
   * @param id 便贴 ID
   * @param content 新正文
   * @param remark 新备注
   * @param isSensitive 是否敏感脱敏
   * @param groupId 新分组 ID
   * @returns 更新后的便贴对象
   */
  const update = useCallback(
    async (
      id: number,
      content: string,
      remark: string,
      isSensitive: boolean,
      groupId: number | null,
    ) => {
      try {
        setError(null);
        const updated = await updateNote(id, content, remark, isSensitive, groupId);
        setNotes((prev) => prev.map((item) => (item.id === id ? updated : item)));
        return updated;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        throw err;
      }
    },
    [],
  );

  /**
   * 批量原子更新所选便贴的分组归属。
   *
   * @param ids 待修改便贴 ID 列表
   * @param groupId 目标分组 ID；null 表示未分组
   */
  const setGroup = useCallback(async (ids: number[], groupId: number | null) => {
    try {
      setError(null);
      const next = await setNotesGroup(ids, groupId);
      setNotes(next);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw err;
    }
  }, []);

  /**
   * 删除单条便贴并从本地状态移除。
   *
   * @param id 便贴 ID
   */
  const remove = useCallback(async (id: number) => {
    try {
      setError(null);
      await deleteNote(id);
      setNotes((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  /**
   * 将便贴在当前作用域内上移一位。
   *
   * @param id 便贴 ID
   * @param groupFilter 排序作用域
   */
  const moveUp = useCallback(async (id: number, groupFilter: MoveGroupFilter) => {
    try {
      setError(null);
      const next = await moveNoteUp(id, groupFilter);
      setNotes(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  /**
   * 将便贴在当前作用域内下移一位。
   *
   * @param id 便贴 ID
   * @param groupFilter 排序作用域
   */
  const moveDown = useCallback(async (id: number, groupFilter: MoveGroupFilter) => {
    try {
      setError(null);
      const next = await moveNoteDown(id, groupFilter);
      setNotes(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  /**
   * 将便贴移动到当前作用域内的指定 1-based 序号位置。
   *
   * @param id 便贴 ID
   * @param position 目标位置（从 1 开始）
   * @param groupFilter 排序作用域
   */
  const moveTo = useCallback(
    async (id: number, position: number, groupFilter: MoveGroupFilter) => {
      try {
        setError(null);
        const next = await moveNoteToPosition(id, position, groupFilter);
        setNotes(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [],
  );

  /**
   * 删除分组后在本地将对应便贴归入未分组，避免额外刷新请求。
   *
   * @param deletedGroupId 被删除的分组 ID
   */
  const clearGroupFromNotes = useCallback((deletedGroupId: number) => {
    setNotes((prev) =>
      prev.map((item) => (item.group_id === deletedGroupId ? { ...item, group_id: null } : item)),
    );
  }, []);

  /**
   * 使用备份导入快照直接替换便贴列表。
   *
   * @param nextNotes 导入后的便贴数组
   */
  const replaceAll = useCallback((nextNotes: Note[]) => {
    setError(null);
    setNotes(nextNotes);
  }, []);

  /**
   * 主动清除顶部错误横幅。
   */
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    notes,
    loading,
    error,
    create,
    update,
    setGroup,
    remove,
    moveUp,
    moveDown,
    moveTo,
    clearGroupFromNotes,
    replaceAll,
    clearError,
  };
}
