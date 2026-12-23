import { useCallback, useEffect, useState } from "react";
import { addGroup, deleteGroup, listGroups, renameGroup } from "../api/groups";
import type { Group } from "../types";

/**
 * 管理自定义分组列表状态，增删改均直接维护本地数组。
 *
 * @returns 分组状态与 CRUD 方法
 */
export function useGroups() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listGroups()
      .then((data) => {
        setError(null);
        setGroups(data);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setLoading(false));
  }, []);

  /**
   * 新建分组并追加到本地状态末尾。
   *
   * @param name 分组名称
   * @returns 新建后的分组对象
   */
  const create = useCallback(async (name: string) => {
    try {
      setError(null);
      const group = await addGroup(name);
      setGroups((prev) => [...prev, group]);
      return group;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw err;
    }
  }, []);

  /**
   * 重命名指定分组并原地更新状态。
   *
   * @param id 分组 ID
   * @param name 新分组名称
   * @returns 更新后的分组对象
   */
  const rename = useCallback(async (id: number, name: string) => {
    try {
      setError(null);
      const group = await renameGroup(id, name);
      setGroups((prev) => prev.map((item) => (item.id === id ? group : item)));
      return group;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw err;
    }
  }, []);

  /**
   * 删除指定分组并从本地状态移除。
   *
   * @param id 分组 ID
   */
  const remove = useCallback(async (id: number) => {
    try {
      setError(null);
      await deleteGroup(id);
      setGroups((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw err;
    }
  }, []);

  /**
   * 使用导入快照直接替换分组列表。
   *
   * @param nextGroups 导入后的分组数组
   */
  const replaceAll = useCallback((nextGroups: Group[]) => {
    setError(null);
    setGroups(nextGroups);
  }, []);

  /**
   * 主动清除分组操作错误提示。
   */
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return { groups, loading, error, create, rename, remove, replaceAll, clearError };
}
