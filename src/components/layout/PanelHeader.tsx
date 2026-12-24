import {
  ArrowLeft,
  BookOpen,
  CheckSquare,
  Minus,
  Moon,
  SlidersHorizontal,
  Sun,
  Tag,
} from "lucide-react";
import { useState, type MouseEvent } from "react";
import { THEME_LIST } from "../../themes";
import type { Theme } from "../../types";
import { BrandMark } from "../ui/BrandMark";
import { DropdownMenu, type DropdownAnchor, type DropdownMenuItem } from "../ui/DropdownMenu";

interface PanelHeaderProps {
  view: "notes" | "settings";
  theme: Theme;
  showGroupBadge: boolean;
  batchMode: boolean;
  selectedCount: number;
  onStartDrag: () => void;
  onSelectTheme: (theme: Theme) => void;
  onToggleShowGroupBadge: () => void;
  onToggleBatchMode: () => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onMinimize: () => void;
}

/**
 * 渲染当前主题对应的极简状态图标。
 *
 * @param theme 当前主题标识
 * @returns 对应 Lucide 图标
 */
function renderThemeIcon(theme: Theme) {
  if (theme === "dark") {
    return <Moon size={15} strokeWidth={1.8} />;
  }
  if (theme === "paper") {
    return <BookOpen size={15} strokeWidth={1.8} />;
  }
  return <Sun size={15} strokeWidth={1.8} />;
}

/**
 * 主窗口与设置页共用的极简顶部栏：拖拽区域 + 卡片分组显示开关 + 批量切换 + 三主题快选 + 设置 + 隐藏至托盘。
 *
 * @param props 视图模式、主题、卡片分组显示状态与操作回调
 * @returns 标题栏元素
 */
export function PanelHeader({
  view,
  theme,
  showGroupBadge,
  batchMode,
  selectedCount,
  onStartDrag,
  onSelectTheme,
  onToggleShowGroupBadge,
  onToggleBatchMode,
  onOpenSettings,
  onCloseSettings,
  onMinimize,
}: PanelHeaderProps) {
  const [themeAnchor, setThemeAnchor] = useState<DropdownAnchor | null>(null);
  const isSettings = view === "settings";

  /**
   * 在主题按钮正下方打开三主题选择浮层。
   *
   * @param event 按钮点击事件
   */
  const openThemeMenu = (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setThemeAnchor((current) =>
      current ? null : { x: rect.right, y: rect.bottom + 6, align: "right" },
    );
  };

  const themeItems: DropdownMenuItem[] = THEME_LIST.map((option) => ({
    id: option.id,
    label: option.label,
    active: option.id === theme,
    icon: <span className="theme-swatch" data-theme={option.id} aria-hidden="true" />,
    onSelect: () => onSelectTheme(option.id),
  }));

  return (
    <header className="header">
      {isSettings ? (
        <button type="button" className="header__back" onClick={onCloseSettings}>
          <ArrowLeft size={15} strokeWidth={1.9} />
          <span>设置</span>
        </button>
      ) : (
        <div className="header__drag" data-tauri-drag-region onMouseDown={onStartDrag}>
          <div className="header__brand">
            <span className="header__logo">
              <BrandMark />
            </span>
            <span className="header__title">StickPad</span>
          </div>
          {batchMode && <span className="header__badge">已选 {selectedCount}</span>}
        </div>
      )}

      {isSettings && (
        <div className="header__drag" data-tauri-drag-region onMouseDown={onStartDrag} />
      )}

      <div className="header__actions">
        {!isSettings && (
          <>
            <button
              type="button"
              className={`icon-btn${showGroupBadge ? " icon-btn--active" : ""}`}
              aria-label={showGroupBadge ? "隐藏卡片分组" : "显示卡片分组"}
              aria-pressed={showGroupBadge}
              title={showGroupBadge ? "隐藏卡片分组" : "显示卡片分组"}
              onClick={(event) => {
                onToggleShowGroupBadge();
                if (event.detail > 0) {
                  event.currentTarget.blur();
                }
              }}
            >
              <Tag size={14.5} strokeWidth={1.85} />
            </button>
            <button
              type="button"
              className={`icon-btn${batchMode ? " icon-btn--active" : ""}`}
              aria-label={batchMode ? "退出批量整理" : "批量整理分组"}
              aria-pressed={batchMode}
              title={batchMode ? "退出批量整理" : "批量整理分组"}
              onClick={onToggleBatchMode}
            >
              <CheckSquare size={15} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className={`icon-btn${themeAnchor ? " icon-btn--active" : ""}`}
              aria-label="切换外观主题"
              aria-haspopup="menu"
              aria-expanded={themeAnchor !== null}
              title="切换外观主题"
              onClick={openThemeMenu}
            >
              {renderThemeIcon(theme)}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="打开设置"
              title="设置"
              onClick={onOpenSettings}
            >
              <SlidersHorizontal size={15} strokeWidth={1.8} />
            </button>
          </>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label="隐藏至托盘"
          title="隐藏至托盘"
          onClick={onMinimize}
        >
          <Minus size={15} strokeWidth={1.9} />
        </button>
      </div>

      <DropdownMenu
        open={themeAnchor !== null}
        anchor={themeAnchor}
        ariaLabel="外观主题"
        items={themeItems}
        onClose={() => setThemeAnchor(null)}
      />
    </header>
  );
}
