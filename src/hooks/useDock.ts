import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  expandDock,
  finishCollapseDock,
  getDockState,
  setImeComposing,
} from "../api/window";
import type { DockViewState } from "../types";

const DEFAULT_DOCK_STATE: DockViewState = {
  mode: "normal",
  edge: null,
};

/** 悬停手柄的短暂意图防抖，避免指针划过屏幕边缘误展开，也方便按住拖拽手柄。 */
const HOVER_EXPAND_DELAY_MS = 85;

/**
 * 订阅宿主的吸附状态、协调贴边展开/收起过渡动画，并通知宿主输入法组字的起止。
 *
 * @returns 当前吸附视图、展开前隐身准备态、悬停展开/取消、收起提交与原生拖动入口
 */
export function useDock() {
  const [dockState, setDockState] = useState<DockViewState>(DEFAULT_DOCK_STATE);
  const [preparingExpand, setPreparingExpand] = useState(false);

  const hoverTimerRef = useRef<number | null>(null);
  const expandRafRef = useRef<number | null>(null);
  const expandRafInnerRef = useRef<number | null>(null);

  /**
   * 清理悬停展开定时器与待执行动画帧，并退出展开准备态。
   */
  const cancelExpandDock = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (expandRafRef.current !== null) {
      window.cancelAnimationFrame(expandRafRef.current);
      expandRafRef.current = null;
    }
    if (expandRafInnerRef.current !== null) {
      window.cancelAnimationFrame(expandRafInnerRef.current);
      expandRafInnerRef.current = null;
    }
    setPreparingExpand(false);
  }, []);

  useEffect(() => {
    void getDockState().then(setDockState);

    const unlistenDock = listen<DockViewState>("dock-state-changed", (event) => {
      cancelExpandDock();
      setDockState(event.payload);
    });

    return () => {
      cancelExpandDock();
      void unlistenDock.then((unlisten) => unlisten());
    };
  }, [cancelExpandDock]);

  useEffect(() => {
    /**
     * 组字期间暂缓处理候选框引起的窗口失焦。
     *
     * @returns 无返回值
     */
    const onCompositionStart = () => {
      void setImeComposing(true);
    };

    /**
     * 结束组字，交由宿主判断是否仍需收起面板。
     *
     * @returns 无返回值
     */
    const onCompositionEnd = () => {
      void setImeComposing(false);
    };

    document.addEventListener("compositionstart", onCompositionStart);
    document.addEventListener("compositionend", onCompositionEnd);
    document.addEventListener("compositioncancel", onCompositionEnd);

    return () => {
      document.removeEventListener("compositionstart", onCompositionStart);
      document.removeEventListener("compositionend", onCompositionEnd);
      document.removeEventListener("compositioncancel", onCompositionEnd);
      void setImeComposing(false);
    };
  }, []);

  /**
   * 悬停贴边手柄后短暂确认意图，先隐藏手柄提交透明帧再通知宿主扩窗，避免手柄被瞬间拉伸闪烁。
   */
  const scheduleExpandDock = useCallback(() => {
    if (hoverTimerRef.current !== null || expandRafRef.current !== null) {
      return;
    }
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setPreparingExpand(true);
      // 连续两帧确保透明画面已提交至合成器，再由宿主原子放大窗口。
      expandRafRef.current = window.requestAnimationFrame(() => {
        expandRafRef.current = null;
        expandRafInnerRef.current = window.requestAnimationFrame(() => {
          expandRafInnerRef.current = null;
          void expandDock().catch(() => {
            setPreparingExpand(false);
          });
        });
      });
    }, HOVER_EXPAND_DELAY_MS);
  }, []);

  /**
   * 滑回边缘动画结束后通知宿主将窗口原子收缩为贴边手柄。
   */
  const commitCollapseDock = useCallback(() => {
    void finishCollapseDock();
  }, []);

  /**
   * 从标题栏或贴边手柄开始原生拖动；拖动前取消待触发的悬停展开。
   *
   * @returns 无返回值
   */
  const startDrag = useCallback(() => {
    cancelExpandDock();
    void getCurrentWindow().startDragging();
  }, [cancelExpandDock]);

  return {
    dockState,
    preparingExpand,
    startDrag,
    scheduleExpandDock,
    cancelExpandDock,
    commitCollapseDock,
  };
}
