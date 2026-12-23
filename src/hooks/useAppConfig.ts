import { useCallback, useEffect, useState } from "react";
import { DEFAULT_CONFIG, getConfig, resetSettings, saveSettings } from "../api/config";
import type { AppConfig, SaveSettingsInput } from "../types";

/**
 * 管理应用配置状态（窗口尺寸、透明度与三主题），所有写操作均以返回值直接更新状态。
 *
 * @returns 配置状态及保存、重置、全量替换方法
 */
export function useAppConfig() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void getConfig()
      .then(setConfig)
      .finally(() => setLoading(false));
  }, []);

  /**
   * 持久化新配置并直接写入本地状态。
   *
   * @param input 待保存配置
   * @returns 生效后的配置
   */
  const save = useCallback(async (input: SaveSettingsInput) => {
    const updated = await saveSettings(input);
    setConfig(updated);
    return updated;
  }, []);

  /**
   * 重置全部配置为默认值并同步状态。
   *
   * @returns 默认配置
   */
  const reset = useCallback(async () => {
    const updated = await resetSettings();
    setConfig(updated);
    return updated;
  }, []);

  /**
   * 使用备份导入返回的配置快照直接替换当前状态。
   *
   * @param nextConfig 最新配置对象
   */
  const replaceConfig = useCallback((nextConfig: AppConfig) => {
    setConfig(nextConfig);
  }, []);

  return { config, loading, save, reset, replaceConfig };
}
