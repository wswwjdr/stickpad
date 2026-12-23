import { getCurrentWindow } from "@tauri-apps/api/window";
import type { MouseEvent } from "react";

const directions = [
  "NorthWest", "North", "NorthEast",
  "West", "East",
  "SouthWest", "South", "SouthEast",
] as const;

/**
 * 在面板边缘启动系统缩放，后续拖动由窗口管理器负责。
 *
 * @param event 边缘或角落的鼠标按下事件
 * @param direction 对应的原生缩放方向
 * @returns 无返回值
 */
function startResize(event: MouseEvent, direction: (typeof directions)[number]) {
  if (event.button !== 0) {
    return;
  }
  event.preventDefault();
  void getCurrentWindow().startResizeDragging(direction);
}

/**
 * 在无边框窗口内侧提供四边和四角的缩放区域。
 *
 * @returns 四边及四角的鼠标操作区域
 */
export function ResizeHandles() {
  return (
    <div className="resize-handles" aria-hidden="true">
      {directions.map((direction) => (
        <div
          key={direction}
          data-direction={direction}
          onMouseDown={(event) => startResize(event, direction)}
        />
      ))}
    </div>
  );
}
