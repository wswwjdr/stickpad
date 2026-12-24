import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { AlertCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { hideToTray } from "./api/window";
import { GroupBar } from "./components/groups/GroupBar";
import { DockHandle } from "./components/layout/DockHandle";
import { PanelHeader } from "./components/layout/PanelHeader";
import { ResizeHandles } from "./components/layout/ResizeHandles";
import { BatchActionBar } from "./components/notes/BatchActionBar";
import { NoteComposer } from "./components/notes/NoteComposer";
import { NoteList } from "./components/notes/NoteList";
import { SettingsView } from "./components/settings/SettingsView";
import { useAppConfig } from "./hooks/useAppConfig";
import { useDock } from "./hooks/useDock";
import { useGroups } from "./hooks/useGroups";
import { useNotes } from "./hooks/useNotes";
import type { DockMode, GroupFilter, ImportSnapshot, SnapEdge, Theme } from "./types";

type AppView = "notes" | "settings";

/**
 * 计算面板收进指定吸附边缘时的起始/结束位移。
 *
 * @param edge 吸附边方向
 * @returns 对应边缘方向的百分比位移
 */
function edgeHiddenOffset(edge: SnapEdge | null): { x: string; y: string } {
  if (edge === "left") {
    return { x: "-100%", y: "0%" };
  }
  if (edge === "right") {
    return { x: "100%", y: "0%" };
  }
  if (edge === "top") {
    return { x: "0%", y: "-100%" };
  }
  return { x: "0%", y: "0%" };
}

/**
 * 计算贴边手柄从对应屏幕边缘探出的初始像素位移。
 *
 * @param edge 吸附边方向
 * @returns 手柄初始像素位移
 */
function handlePeekOffset(edge: SnapEdge | null): { x: number; y: number } {
  if (edge === "left") {
    return { x: -16, y: 0 };
  }
  if (edge === "right") {
    return { x: 16, y: 0 };
  }
  return { x: 0, y: -16 };
}

/**
 * StickPad 根容器：协调浮动态 / 贴边胶囊态 / 临时展开态、三套主题与主列表/设置页切换。
 *
 * @returns 应用根组件
 */
export default function App() {
  const [view, setView] = useState<AppView>("notes");
  const [previewOpacity, setPreviewOpacity] = useState<number | null>(null);
  const [previewDockOpacity, setPreviewDockOpacity] = useState<number | null>(null);
  const [activeFilter, setActiveFilter] = useState<GroupFilter>("all");
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [batchSaving, setBatchSaving] = useState(false);

  const {
    config,
    error: configError,
    save: saveConfig,
    reset: resetConfig,
    replaceConfig,
  } = useAppConfig();
  const {
    notes,
    loading,
    error: noteError,
    create: createNote,
    update: updateNote,
    setGroup: batchSetGroup,
    remove: removeNote,
    moveUp,
    moveDown,
    moveTo,
    clearGroupFromNotes,
    replaceAll: replaceAllNotes,
  } = useNotes();
  const {
    groups,
    error: groupError,
    create: createGroup,
    rename: renameGroup,
    remove: removeGroup,
    replaceAll: replaceAllGroups,
  } = useGroups();
  const {
    dockState,
    preparingExpand,
    startDrag,
    scheduleExpandDock,
    cancelExpandDock,
    commitCollapseDock,
  } = useDock();

  const panelControls = useAnimationControls();
  const prevDockModeRef = useRef<DockMode | null>(null);
  const panelAnimSeqRef = useRef(0);
  const panelOpacityRef = useRef(0.95);

  useEffect(() => {
    document.documentElement.dataset.theme = config.theme;
  }, [config.theme]);

  useEffect(() => {
    if (activeFilter === "all" || activeFilter === "ungrouped") {
      return;
    }
    if (!groups.some((group) => group.id === activeFilter)) {
      setActiveFilter("all");
      setBatchMode(false);
      setSelectedIds(new Set());
    }
  }, [groups, activeFilter]);

  const filteredNotes = useMemo(() => {
    if (activeFilter === "all") {
      return notes;
    }
    if (activeFilter === "ungrouped") {
      return notes.filter((item) => item.group_id === null);
    }
    return notes.filter((item) => item.group_id === activeFilter);
  }, [notes, activeFilter]);

  const groupFilterParam =
    activeFilter === "all"
      ? null
      : activeFilter === "ungrouped"
        ? "ungrouped"
        : activeFilter;

  const isDocked = dockState.mode === "docked";
  const isDockPanel = dockState.mode === "expanded" || dockState.mode === "collapsing";
  const panelOpacity = previewOpacity ?? config.window_opacity;
  const dockOpacity = previewDockOpacity ?? config.dock_opacity;
  const panelError = noteError ?? groupError ?? configError;
  panelOpacityRef.current = panelOpacity;

  useLayoutEffect(() => {
    const prevMode = prevDockModeRef.current;
    const nextMode = dockState.mode;
    prevDockModeRef.current = nextMode;
    const seq = ++panelAnimSeqRef.current;
    const targetOpacity = panelOpacityRef.current;

    if (nextMode === "docked") {
      panelControls.stop();
      panelControls.set({
        ...edgeHiddenOffset(dockState.edge),
        scale: 1,
        opacity: 0,
      });
      return;
    }

    if (nextMode === "expanded") {
      if (prevMode === "docked") {
        panelControls.set({
          ...edgeHiddenOffset(dockState.edge),
          scale: 1,
          opacity: Math.min(targetOpacity, 0.35),
        });
      }
      void panelControls.start({
        x: "0%",
        y: "0%",
        scale: 1,
        opacity: targetOpacity,
        transition: {
          x: { duration: 0.24, ease: [0.16, 1, 0.3, 1] },
          y: { duration: 0.24, ease: [0.16, 1, 0.3, 1] },
          scale: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
          opacity: { duration: 0.16, ease: "easeOut" },
        },
      });
      return;
    }

    if (nextMode === "collapsing") {
      void panelControls
        .start({
          ...edgeHiddenOffset(dockState.edge),
          scale: 1,
          opacity: 0,
          transition: {
            x: { duration: 0.18, ease: [0.32, 0, 0.67, 0] },
            y: { duration: 0.18, ease: [0.32, 0, 0.67, 0] },
            opacity: { duration: 0.15, ease: "easeIn" },
          },
        })
        .then(() => {
          if (panelAnimSeqRef.current === seq) {
            commitCollapseDock();
          }
        });
      return;
    }

    // normal 浮动态：首次启动或从贴边手柄拖离恢复时轻盈淡入。
    if (prevMode === null || prevMode === "docked") {
      panelControls.set({ x: "0%", y: "0%", scale: 0.95, opacity: 0 });
    }
    void panelControls.start({
      x: "0%",
      y: "0%",
      scale: 1,
      opacity: targetOpacity,
      transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
    });
  }, [dockState.mode, dockState.edge, panelControls, commitCollapseDock]);

  useEffect(() => {
    if (dockState.mode === "normal" || dockState.mode === "expanded") {
      void panelControls.start({
        opacity: panelOpacity,
        transition: { duration: 0.1, ease: "easeOut" },
      });
    }
  }, [panelOpacity, dockState.mode, panelControls]);

  /**
   * 退出批量整理模式并清空勾选集合。
   */
  const exitBatchMode = () => {
    setBatchMode(false);
    setSelectedIds(new Set());
  };

  /**
   * 切换批量整理模式。
   */
  const toggleBatchMode = () => {
    if (batchMode) {
      exitBatchMode();
    } else {
      setBatchMode(true);
    }
  };

  /**
   * 勾选或取消勾选单条便贴。
   *
   * @param id 便贴 ID
   */
  const toggleSelected = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  /**
   * 全选或取消全选当前分组可见便贴。
   */
  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      if (filteredNotes.length > 0 && filteredNotes.every((item) => prev.has(item.id))) {
        return new Set();
      }
      return new Set(filteredNotes.map((item) => item.id));
    });
  };

  /**
   * 将当前勾选的便贴原子批量移至指定分组或未分组。
   *
   * @param groupId 目标分组 ID；null 为未分组
   */
  const applyBatchGroup = async (groupId: number | null) => {
    if (selectedIds.size === 0 || batchSaving) {
      return;
    }
    setBatchSaving(true);
    try {
      await batchSetGroup([...selectedIds], groupId);
      exitBatchMode();
    } finally {
      setBatchSaving(false);
    }
  };

  /**
   * 切换分组 Tab 时重置批量勾选范围，确保批量操作严格作用于当前可见列表。
   *
   * @param nextFilter 目标分组过滤态
   */
  const handleSelectFilter = (nextFilter: GroupFilter) => {
    setActiveFilter(nextFilter);
    setSelectedIds(new Set());
  };

  /**
   * 立即切换并持久化所选外观主题；保存失败时由配置状态统一呈现错误提示。
   *
   * @param nextTheme 目标主题
   */
  const handleSelectTheme = async (nextTheme: Theme) => {
    if (nextTheme === config.theme) {
      return;
    }
    try {
      await saveConfig({ ...config, theme: nextTheme });
    } catch {
      // 错误已写入 configError 并在面板提示
    }
  };

  /**
   * 切换并持久化便贴卡片上的分组标签显示开关；保存失败时由配置状态统一呈现错误提示。
   */
  const handleToggleShowGroupBadge = async () => {
    try {
      await saveConfig({ ...config, show_group_badge: !config.show_group_badge });
    } catch {
      // 错误已写入 configError 并在面板提示
    }
  };

  /**
   * 打开设置页并重置未保存的透明度预览值。
   */
  const openSettings = () => {
    setPreviewOpacity(null);
    setPreviewDockOpacity(null);
    exitBatchMode();
    setView("settings");
  };

  /**
   * 关闭设置页并恢复正式持久化透明度。
   */
  const closeSettings = () => {
    setPreviewOpacity(null);
    setPreviewDockOpacity(null);
    setView("notes");
  };

  /**
   * 在当前分组下新建一条便贴（「全部」与「未分组」下归为未分组）。
   *
   * @param content 正文内容
   * @param remark 可选备注
   */
  const handleCreateNote = async (content: string, remark: string) => {
    const groupId =
      activeFilter === "all" || activeFilter === "ungrouped" ? null : activeFilter;
    await createNote(content, remark, groupId);
  };

  /**
   * 删除分组并原地把原属该组的便贴移至未分组，避免额外刷新查询。
   *
   * @param id 分组 ID
   */
  const handleDeleteGroup = async (id: number) => {
    await removeGroup(id);
    clearGroupFromNotes(id);
  };

  /**
   * 使用备份导入命令直接返回的全量快照同步本地全部状态。
   *
   * @param snapshot 导入后的便贴、分组与配置快照
   */
  const handleImported = (snapshot: ImportSnapshot) => {
    replaceAllNotes(snapshot.notes);
    replaceAllGroups(snapshot.groups);
    replaceConfig(snapshot.settings);
    exitBatchMode();
  };

  const stageEdgeClass =
    isDockPanel && dockState.edge ? ` window-stage--dock-${dockState.edge}` : "";
  const panelEdgeClass = isDockPanel && dockState.edge ? ` panel--dock-${dockState.edge}` : "";
  const handleInitial = handlePeekOffset(dockState.edge);

  // 收起时保留面板组件，避免切换窗口丢失未提交的便贴和设置。
  const panel = (
    <div className={`window-stage${stageEdgeClass}`} hidden={isDocked}>
      <motion.div
        className={`panel${panelEdgeClass}${panelOpacity <= 0 ? " panel--transparent" : ""}`}
        animate={panelControls}
      >
        <PanelHeader
          view={view}
          theme={config.theme}
          showGroupBadge={config.show_group_badge}
          batchMode={batchMode}
          selectedCount={selectedIds.size}
          onStartDrag={startDrag}
          onSelectTheme={(nextTheme) => void handleSelectTheme(nextTheme)}
          onToggleShowGroupBadge={() => void handleToggleShowGroupBadge()}
          onToggleBatchMode={toggleBatchMode}
          onOpenSettings={openSettings}
          onCloseSettings={closeSettings}
          onMinimize={() => void hideToTray()}
        />

        <div className="panel__body">
          <AnimatePresence mode="wait" initial={false}>
            {view === "settings" ? (
              <motion.div
                key="settings"
                className="panel__body"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 14 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <SettingsView
                  config={config}
                  onSave={saveConfig}
                  onReset={resetConfig}
                  onSelectTheme={handleSelectTheme}
                  onBack={closeSettings}
                  onImported={handleImported}
                  onOpacityPreview={setPreviewOpacity}
                  onDockOpacityPreview={setPreviewDockOpacity}
                  dockPreviewActive={isDocked}
                />
              </motion.div>
            ) : (
              <motion.div
                key="notes"
                className="panel__body"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <GroupBar
                  groups={groups}
                  notes={notes}
                  active={activeFilter}
                  onSelect={handleSelectFilter}
                  onCreate={createGroup}
                  onRename={renameGroup}
                  onDelete={handleDeleteGroup}
                />

                {!batchMode && <NoteComposer onSubmit={handleCreateNote} />}

                {panelError && (
                  <div className="panel__error" role="alert">
                    <AlertCircle size={14} strokeWidth={2} style={{ flexShrink: 0 }} />
                    <span>{panelError}</span>
                  </div>
                )}

                <NoteList
                  notes={filteredNotes}
                  groups={groups}
                  showGroupBadge={config.show_group_badge}
                  loading={loading}
                  batchMode={batchMode}
                  selectedIds={selectedIds}
                  onToggleSelected={toggleSelected}
                  onUpdate={async (id, content, remark, isSensitive, groupId) => {
                    await updateNote(id, content, remark, isSensitive, groupId);
                  }}
                  onDelete={(id) => void removeNote(id)}
                  onMoveUp={(id) => void moveUp(id, groupFilterParam)}
                  onMoveDown={(id) => void moveDown(id, groupFilterParam)}
                  onMoveTo={(id, position) => void moveTo(id, position, groupFilterParam)}
                />

                <BatchActionBar
                  visible={batchMode}
                  totalCount={filteredNotes.length}
                  selectedCount={selectedIds.size}
                  groups={groups}
                  busy={batchSaving}
                  onToggleSelectAll={toggleSelectAll}
                  onApplyGroup={(groupId) => void applyBatchGroup(groupId)}
                  onExit={exitBatchMode}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
      <ResizeHandles />
    </div>
  );

  return (
    <>
      {panel}
      {isDocked && !preparingExpand && (
        <motion.div
          key={`dock-${dockState.edge ?? "top"}`}
          className="dock-shell"
          initial={{ opacity: 0, x: handleInitial.x, y: handleInitial.y }}
          animate={{ opacity: dockOpacity, x: 0, y: 0 }}
          transition={{
            x: { type: "spring", stiffness: 460, damping: 32, mass: 0.7 },
            y: { type: "spring", stiffness: 460, damping: 32, mass: 0.7 },
            opacity: { duration: 0.14, ease: "easeOut" },
          }}
        >
          <DockHandle
            edge={dockState.edge}
            onMouseEnter={scheduleExpandDock}
            onMouseLeave={cancelExpandDock}
            onMouseDown={startDrag}
          />
        </motion.div>
      )}
    </>
  );
}
