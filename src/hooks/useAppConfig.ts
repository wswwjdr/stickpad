import { useCallback, useEffect, useState } from "react";
import { DEFAULT_CONFIG, getConfig, resetSettings, saveSettings } from "../api/config";
import type { AppConfig } from "../types";

/**
 * 管理应用配置状态（透明度、主题与卡片分组显示开关），所有写操作均以返回值直接更新状态。
 *
 * @returns 配置状态、加载与错误信息，以及保存、重置、全量替换方法
 */
export function useAppConfig() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getConfig()
      .then((loaded) => {
        setError(null);
        setConfig(loaded);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setLoading(false));
  }, []);

  /**
   * 持久化新配置并直接写入本地状态。
   *
   * @param input 待保存配置
   * @returns 生效后的配置
   */
  const save = useCallback(async (input: AppConfig) => {
    try {
      setError(null);
      const updated = await saveSettings(input);
      setConfig(updated);
      return updated;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }, []);

  /**
   * 重置全部配置为默认值并同步状态。
   *
   * @returns 默认配置
   */
  const reset = useCallback(async () => {
    try {
      setError(null);
      const updated = await resetSettings();
      setConfig(updated);
      return updated;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }, []);

  /**
   * 使用备份导入返回的配置快照直接替换当前状态。
   *
   * @param nextConfig 最新配置对象
   */
  const replaceConfig = useCallback((nextConfig: AppConfig) => {
    setError(null);
    setConfig(nextConfig);
  }, []);

  return { config, loading, error, save, reset, replaceConfig };
}
