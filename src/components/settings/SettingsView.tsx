import { open, save } from "@tauri-apps/plugin-dialog";
import { AlertCircle, CheckCircle2, Download, RotateCcw, Upload } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { exportData, importData } from "../../api/backup";
import { THEME_LIST } from "../../themes";
import type { AppConfig, ImportSnapshot, SaveSettingsInput, Theme } from "../../types";
import { ConfirmDialog } from "../ui/ConfirmDialog";

const WIDTH_MIN = 300;
const WIDTH_MAX = 640;
const HEIGHT_MIN = 380;
const HEIGHT_MAX = 860;
const OPACITY_MIN = 0;
const OPACITY_MAX = 100;

const SIZE_PRESETS: ReadonlyArray<{ label: string; width: number; height: number }> = [
  { label: "紧凑", width: 340, height: 480 },
  { label: "标准", width: 384, height: 540 },
  { label: "宽舒", width: 460, height: 620 },
];

const BACKUP_FILTER = {
  name: "StickPad 备份",
  extensions: ["stickpad.json", "json"],
};

/**
 * 生成带本地时间戳的备份默认文件名。
 *
 * @returns 形如 stickpad-backup-YYYYMMDD-HHmmss.stickpad.json 的文件名
 */
function formatBackupFilename(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `stickpad-backup-${datePart}-${timePart}.stickpad.json`;
}

/**
 * 计算滑块进度百分比 CSS 变量，用于渲染高亮填充轨道。
 *
 * @param value 当前数值
 * @param min 最小值
 * @param max 最大值
 * @returns 带 `--slider-pct` 的行内样式对象
 */
function sliderTrackStyle(value: number, min: number, max: number): CSSProperties {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return { "--slider-pct": `${pct}%` } as CSSProperties;
}

interface SettingsViewProps {
  config: AppConfig;
  onSave: (input: SaveSettingsInput) => Promise<AppConfig>;
  onReset: () => Promise<AppConfig>;
  onSelectTheme: (theme: Theme) => Promise<void>;
  onBack: () => void;
  onImported: (snapshot: ImportSnapshot) => void;
  onOpacityPreview: (opacity: number) => void;
  onDockOpacityPreview: (opacity: number) => void;
  dockPreviewActive: boolean;
}

/**
 * 卡片化设置页：三主题视觉预览卡、窗口比例预设、填充进度条滑块与统一应用内导入确认弹窗。
 *
 * @param props 配置状态、保存/重置/导入回调与实时预览回调
 * @returns 设置视图元素
 */
export function SettingsView({
  config,
  onSave,
  onReset,
  onSelectTheme,
  onBack,
  onImported,
  onOpacityPreview,
  onDockOpacityPreview,
  dockPreviewActive,
}: SettingsViewProps) {
  const [width, setWidth] = useState(config.window_width);
  const [height, setHeight] = useState(config.window_height);
  const [opacity, setOpacity] = useState(config.window_opacity);
  const [dockOpacity, setDockOpacity] = useState(config.dock_opacity);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pendingImportPath, setPendingImportPath] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  useEffect(() => {
    setWidth(config.window_width);
    setHeight(config.window_height);
    setOpacity(config.window_opacity);
    setDockOpacity(config.dock_opacity);
  }, [config]);

  const opacityPercent = Math.round(opacity * 100);
  const dockOpacityPercent = Math.round(dockOpacity * 100);
  const busy = saving || resetting || exporting || importing;

  /**
   * 持久化尺寸与透明度设置并返回便贴列表。
   */
  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSave({
        window_width: width,
        window_height: height,
        window_opacity: opacity,
        dock_opacity: dockOpacity,
        theme: config.theme,
      });
      onBack();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSaving(false);
    }
  };

  /**
   * 将全部设置恢复默认并立即生效。
   */
  const handleReset = async () => {
    setResetting(true);
    setFeedback(null);
    try {
      const defaults = await onReset();
      setWidth(defaults.window_width);
      setHeight(defaults.window_height);
      setOpacity(defaults.window_opacity);
      setDockOpacity(defaults.dock_opacity);
      onOpacityPreview(defaults.window_opacity);
      onDockOpacityPreview(defaults.dock_opacity);
      onBack();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setResetting(false);
    }
  };

  /**
   * 弹出系统文件保存框导出 JSON 备份。
   */
  const handleExport = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      const filePath = await save({
        defaultPath: formatBackupFilename(),
        filters: [BACKUP_FILTER],
      });
      if (!filePath) {
        return;
      }
      await exportData(filePath);
      setFeedback({ kind: "success", text: `已导出至 ${filePath}` });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setExporting(false);
    }
  };

  /**
   * 选择备份文件后打开应用内确认弹窗。
   */
  const handlePickImportFile = async () => {
    setFeedback(null);
    try {
      const filePath = await open({
        multiple: false,
        filters: [BACKUP_FILTER],
      });
      if (typeof filePath === "string" && filePath.length > 0) {
        setPendingImportPath(filePath);
      }
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  /**
   * 用户确认后执行备份合并导入，并用返回快照直接同步全量状态。
   */
  const confirmImport = async () => {
    if (!pendingImportPath || importing) {
      return;
    }
    setImporting(true);
    setFeedback(null);
    try {
      const snapshot = await importData(pendingImportPath);
      onImported(snapshot);
      setPendingImportPath(null);
      setFeedback({ kind: "success", text: "备份已导入并同步完成" });
    } catch (err) {
      setPendingImportPath(null);
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="settings">
      <div className="settings__scroll">
        <section className="settings-card" aria-label="外观主题">
          <div className="settings-card__header">
            <span className="settings-card__title">外观主题</span>
          </div>
          <div className="theme-grid">
            {THEME_LIST.map((card) => {
              const active = config.theme === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  className={`theme-card${active ? " theme-card--active" : ""}`}
                  aria-pressed={active}
                  onClick={() => void onSelectTheme(card.id)}
                >
                  <div className="theme-card__preview" data-theme={card.id}>
                    <div className="theme-card__mini-row">
                      <span className="theme-card__mini-dot" />
                      <span className="theme-card__mini-bar" />
                    </div>
                    <div className="theme-card__mini-row">
                      <span className="theme-card__mini-dot" style={{ opacity: 0.45 }} />
                      <span className="theme-card__mini-bar" style={{ maxWidth: "65%" }} />
                    </div>
                  </div>
                  <span className="theme-card__name">{card.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="settings-card" aria-label="窗口尺寸">
          <div className="settings-card__header">
            <span className="settings-card__title">窗口尺寸</span>
          </div>
          <div className="preset-row">
            {SIZE_PRESETS.map((preset) => {
              const isPreset =
                Math.round(width) === preset.width && Math.round(height) === preset.height;
              return (
                <button
                  key={preset.label}
                  type="button"
                  className={`preset-chip${isPreset ? " preset-chip--active" : ""}`}
                  onClick={() => {
                    setWidth(preset.width);
                    setHeight(preset.height);
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <label className="slider-field">
            <span className="slider-field__top">
              <span className="slider-field__label">宽度</span>
              <span className="slider-field__value">{Math.round(width)} px</span>
            </span>
            <input
              type="range"
              className="range-slider"
              style={sliderTrackStyle(width, WIDTH_MIN, WIDTH_MAX)}
              min={WIDTH_MIN}
              max={WIDTH_MAX}
              step={4}
              value={width}
              onChange={(event) => setWidth(Number(event.target.value))}
            />
          </label>

          <label className="slider-field">
            <span className="slider-field__top">
              <span className="slider-field__label">高度</span>
              <span className="slider-field__value">{Math.round(height)} px</span>
            </span>
            <input
              type="range"
              className="range-slider"
              style={sliderTrackStyle(height, HEIGHT_MIN, HEIGHT_MAX)}
              min={HEIGHT_MIN}
              max={HEIGHT_MAX}
              step={10}
              value={height}
              onChange={(event) => setHeight(Number(event.target.value))}
            />
          </label>
        </section>

        <section className="settings-card" aria-label="透明度">
          <div className="settings-card__header">
            <span className="settings-card__title">透明度</span>
          </div>

          <label className="slider-field">
            <span className="slider-field__top">
              <span className="slider-field__label">悬浮面板</span>
              <span className="slider-field__value">{opacityPercent}%</span>
            </span>
            <input
              type="range"
              className="range-slider"
              style={sliderTrackStyle(opacityPercent, OPACITY_MIN, OPACITY_MAX)}
              min={OPACITY_MIN}
              max={OPACITY_MAX}
              step={1}
              value={opacityPercent}
              onChange={(event) => {
                const next = Number(event.target.value) / 100;
                setOpacity(next);
                if (!dockPreviewActive) {
                  onOpacityPreview(next);
                }
              }}
            />
          </label>

          <label className="slider-field">
            <span className="slider-field__top">
              <span className="slider-field__label">贴边手柄</span>
              <span className="slider-field__value">
                <span
                  className="dock-preview-pill"
                  style={{ opacity: Math.max(0.08, dockOpacity) }}
                  aria-hidden="true"
                >
                  <span className="dock-preview-pill__bar" />
                </span>
                <span>{dockOpacityPercent}%</span>
              </span>
            </span>
            <input
              type="range"
              className="range-slider"
              style={sliderTrackStyle(dockOpacityPercent, OPACITY_MIN, OPACITY_MAX)}
              min={OPACITY_MIN}
              max={OPACITY_MAX}
              step={1}
              value={dockOpacityPercent}
              onChange={(event) => {
                const next = Number(event.target.value) / 100;
                setDockOpacity(next);
                onDockOpacityPreview(next);
              }}
            />
          </label>
        </section>

        <section className="settings-card" aria-label="数据备份">
          <div className="settings-card__header">
            <span className="settings-card__title">本地数据备份</span>
          </div>
          <div className="settings__data-row">
            <button
              type="button"
              className="btn btn--secondary"
              disabled={busy}
              onClick={() => void handleExport()}
            >
              <Download size={14} strokeWidth={1.85} />
              <span>{exporting ? "导出中…" : "导出备份"}</span>
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={busy}
              onClick={() => void handlePickImportFile()}
            >
              <Upload size={14} strokeWidth={1.85} />
              <span>{importing ? "导入中…" : "导入备份"}</span>
            </button>
          </div>

          {feedback && (
            <div className={`settings__feedback settings__feedback--${feedback.kind}`}>
              {feedback.kind === "success" ? (
                <CheckCircle2 size={14} strokeWidth={2} style={{ flexShrink: 0 }} />
              ) : (
                <AlertCircle size={14} strokeWidth={2} style={{ flexShrink: 0 }} />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </section>
      </div>

      <footer className="settings__footer">
        <button
          type="button"
          className="btn btn--ghost"
          disabled={busy}
          onClick={() => void handleReset()}
        >
          <RotateCcw size={13.5} strokeWidth={1.85} />
          <span>{resetting ? "重置中…" : "恢复默认"}</span>
        </button>

        <div className="settings__footer-right">
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={onBack}>
            取消
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={() => void handleSave()}
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </footer>

      <ConfirmDialog
        open={pendingImportPath !== null}
        title="确认导入备份？"
        description="将按 ID 合并分组，再按 ID 与创建时间合并便贴（冲突条目保留双方），并替换当前窗口与主题设置。"
        confirmLabel="开始导入"
        tone="primary"
        busy={importing}
        onConfirm={() => void confirmImport()}
        onCancel={() => setPendingImportPath(null)}
      />
    </div>
  );
}
