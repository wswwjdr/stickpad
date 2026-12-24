import type { SnapEdge } from "../../types";

interface DockHandleProps {
  edge: SnapEdge | null;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onMouseDown: () => void;
}

/**
 * 贴边隐藏态的纤细胶囊手柄（与 Rust 侧 72×18 逻辑尺寸完整契合，零裁切）。
 * 悬停触发面板展开，按住可沿边缘调整位置或拖离边缘恢复浮动。
 *
 * @param props 吸附边缘与鼠标交互回调
 * @returns 贴边胶囊元素
 */
export function DockHandle({ edge, onMouseEnter, onMouseLeave, onMouseDown }: DockHandleProps) {
  const edgeModifier = edge ? ` dock-handle--${edge}` : " dock-handle--top";

  return (
    <div
      className={`dock-handle${edgeModifier}`}
      data-tauri-drag-region
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onMouseDown={onMouseDown}
      aria-label="展开 StickPad 面板"
      title="悬停展开 · 拖拽移动"
    >
      <span className="dock-handle__pill" aria-hidden="true" />
    </div>
  );
}
