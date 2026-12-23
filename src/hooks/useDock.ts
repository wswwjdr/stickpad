import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { expandDock, getDockState, setImeComposing } from "../api/window";
import type { DockViewState } from "../types";

const DEFAULT_DOCK_STATE: DockViewState = {
  mode: "normal",
  edge: null,
};

/**
 * 订阅宿主的吸附状态，通知宿主输入法组字的起止。
 *
 * @returns 当前吸附视图、原生拖动与悬停展开入口
 */
export function useDock() {
  const [dockState, setDockState] = useState<DockViewState>(DEFAULT_DOCK_STATE);

  useEffect(() => {
    void getDockState().then(setDockState);

    const unlistenDock = listen<DockViewState>("dock-state-changed", (event) => {
      setDockState(event.payload);
    });

    return () => {
      void unlistenDock.then((unlisten) => unlisten());
    };
  }, []);

  useEffect(() => {
    /**
     * 组字期间暂停伪移动和候选框失焦引起的吸附处理。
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
   * 从标题栏或贴边手柄开始原生拖动。
   *
   * @returns 无返回值
   */
  const startDrag = useCallback(() => {
    void getCurrentWindow().startDragging();
  }, []);

  return { dockState, startDrag, expandDock };
}
