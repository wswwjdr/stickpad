import { AnimatePresence, motion, Reorder, useDragControls } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Check,
  ChevronDown,
  Copy,
  Folder,
  GripVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { copyNote } from "../../api/notes";
import type { Group, Note } from "../../types";
import { maskSensitiveContent } from "../../utils/maskContent";
import { DropdownMenu, type DropdownAnchor, type DropdownMenuItem } from "../ui/DropdownMenu";
import { NoteHoverPreview } from "../ui/NoteHoverPreview";

const HOVER_PREVIEW_DELAY_MS = 320;
const ACTIONS_OVERLAP_BUFFER_PX = 6;

interface NoteCardProps {
  note: Note;
  index: number;
  total: number;
  groups: Group[];
  showGroupBadge: boolean;
  batchMode: boolean;
  selected: boolean;
  onToggleSelected: (id: number) => void;
  onUpdate: (
    id: number,
    content: string,
    remark: string,
    isSensitive: boolean,
    groupId: number | null,
  ) => Promise<void>;
  onDelete: (id: number) => void;
  onMoveUp: (id: number) => void;
  onMoveDown: (id: number) => void;
  onMoveTo: (id: number, position: number) => void;
  onDragStartNote: (id: number) => void;
  onDragEndNote: (id: number) => void;
}

/**
 * 呼吸卡片流单条便贴卡片：支持拖拽排序、序号直达、双击/单击复制、右键菜单与结构化内联编辑。
 *
 * @param props 便贴数据、位置、分组与交互回调
 * @returns 单条可拖拽卡片元素
 */
export function NoteCard({
  note,
  index,
  total,
  groups,
  showGroupBadge,
  batchMode,
  selected,
  onToggleSelected,
  onUpdate,
  onDelete,
  onMoveUp,
  onMoveDown,
  onMoveTo,
  onDragStartNote,
  onDragEndNote,
}: NoteCardProps) {
  const dragControls = useDragControls();
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.content);
  const [remarkDraft, setRemarkDraft] = useState(note.remark);
  const [sensitiveDraft, setSensitiveDraft] = useState(note.is_sensitive);
  const [groupDraft, setGroupDraft] = useState<number | null>(note.group_id);
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [positionEditing, setPositionEditing] = useState(false);
  const [positionDraft, setPositionDraft] = useState(String(index));
  const [groupMenuAnchor, setGroupMenuAnchor] = useState<DropdownAnchor | null>(null);
  const [contextAnchor, setContextAnchor] = useState<DropdownAnchor | null>(null);
  const [previewRect, setPreviewRect] = useState<DOMRect | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const contentTextRef = useRef<HTMLSpanElement>(null);
  const remarkRef = useRef<HTMLSpanElement>(null);
  const groupTagRef = useRef<HTMLSpanElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const positionInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const groupName =
    note.group_id === null ? null : (groups.find((g) => g.id === note.group_id)?.name ?? null);
  const draftGroupName =
    groupDraft === null ? "未分组" : (groups.find((g) => g.id === groupDraft)?.name ?? "未分组");

  useEffect(() => {
    if (!editing) {
      setDraft(note.content);
      setRemarkDraft(note.remark);
      setSensitiveDraft(note.is_sensitive);
      setGroupDraft(note.group_id);
      setEditError(null);
    }
  }, [note.content, note.remark, note.is_sensitive, note.group_id, editing]);

  useEffect(() => {
    if (!positionEditing) {
      setPositionDraft(String(index));
    }
  }, [index, positionEditing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  useEffect(() => {
    if (positionEditing) {
      positionInputRef.current?.focus();
      positionInputRef.current?.select();
    }
  }, [positionEditing]);

  /**
   * 立即取消待触发的悬浮预览计时器并关闭当前预览浮层。
   */
  const hidePreview = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setPreviewRect(null);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (editing || dragging || copied || contextAnchor !== null) {
      hidePreview();
    }
  }, [editing, dragging, copied, contextAnchor, hidePreview]);

  useEffect(() => {
    if (previewRect === null) {
      return;
    }

    /**
     * 按下 Escape 时关闭悬浮预览浮层。
     *
     * @param event 全局键盘事件
     */
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        hidePreview();
      }
    };

    window.addEventListener("scroll", hidePreview, { capture: true, passive: true });
    window.addEventListener("wheel", hidePreview, { passive: true });
    window.addEventListener("resize", hidePreview);
    window.addEventListener("blur", hidePreview);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("scroll", hidePreview, true);
      window.removeEventListener("wheel", hidePreview);
      window.removeEventListener("resize", hidePreview);
      window.removeEventListener("blur", hidePreview);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [previewRect, hidePreview]);

  /**
   * 写入剪贴板并触发扫光 + 左侧高亮条 + 胶囊反馈动效。
   */
  const triggerCopy = async () => {
    if (batchMode || editing || positionEditing) {
      return;
    }
    await copyNote(note.content);
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 950);
  };

  /**
   * 取消内联编辑并还原草稿。
   */
  const cancelEdit = () => {
    setDraft(note.content);
    setRemarkDraft(note.remark);
    setSensitiveDraft(note.is_sensitive);
    setGroupDraft(note.group_id);
    setEditError(null);
    setGroupMenuAnchor(null);
    setEditing(false);
  };

  /**
   * 校验并保存编辑内容；若校验或后端报错则停留在编辑态展示错误提示。
   */
  const commitEdit = async () => {
    if (saving) {
      return;
    }
    const trimmed = draft.trim();
    const trimmedRemark = remarkDraft.trim();
    if (!trimmed) {
      setEditError("正文内容不能为空");
      inputRef.current?.focus();
      return;
    }
    if (
      trimmed === note.content &&
      trimmedRemark === note.remark &&
      sensitiveDraft === note.is_sensitive &&
      groupDraft === note.group_id
    ) {
      setEditing(false);
      return;
    }

    setSaving(true);
    setEditError(null);
    try {
      await onUpdate(note.id, trimmed, trimmedRemark, sensitiveDraft, groupDraft);
      setGroupMenuAnchor(null);
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  /**
   * 编辑输入框键盘事件：Enter 保存、Esc 取消，自动避让输入法组字。
   *
   * @param event 键盘事件
   */
  const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.key === "Process") {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      void commitEdit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  };

  /**
   * 取消序号直达输入。
   */
  const cancelPositionEdit = () => {
    setPositionDraft(String(index));
    setPositionEditing(false);
  };

  /**
   * 提交目标位置跳转。
   */
  const commitPositionEdit = () => {
    const target = Number.parseInt(positionDraft, 10);
    if (!Number.isFinite(target) || target < 1 || target > total || target === index) {
      cancelPositionEdit();
      return;
    }
    setPositionEditing(false);
    onMoveTo(note.id, target);
  };

  /**
   * 处理序号直达输入框键盘事件。
   *
   * @param event 键盘事件
   */
  const handlePositionKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitPositionEdit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelPositionEdit();
    }
  };

  /**
   * 通过拖拽手柄启动卡片拖拽排序。
   *
   * @param event 指针按下事件
   */
  const handleGripPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (batchMode || editing || total <= 1) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    dragControls.start(event);
  };

  /**
   * 打开卡片内编辑态的自定义分组选择浮层。
   *
   * @param event 按钮点击事件
   */
  const openGroupPicker = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setGroupMenuAnchor((current) => (current ? null : { x: rect.left, y: rect.bottom + 5 }));
  };

  const canMoveUp = index > 1;
  const canMoveDown = index < total;
  const displayContent = note.is_sensitive ? maskSensitiveContent(note.content) : note.content;
  const visibleGroupName = showGroupBadge ? groupName : null;
  const hasMetaRow = note.remark.length > 0 || visibleGroupName !== null;

  /**
   * 判断当前单行展示是否存在截断、换行折叠或被悬浮操作栏遮挡的情况。
   *
   * @returns 需要展示悬浮完整预览时返回 true
   */
  const needsHoverPreview = (): boolean => {
    const contentEl = contentRef.current;
    const contentTextEl = contentTextRef.current;
    const remarkEl = remarkRef.current;
    const groupEl = groupTagRef.current;
    const actionsEl = actionsRef.current;

    if (contentEl && contentEl.scrollWidth > contentEl.clientWidth + 1) {
      return true;
    }
    if (remarkEl && remarkEl.scrollWidth > remarkEl.clientWidth + 1) {
      return true;
    }
    if (groupEl && groupEl.scrollWidth > groupEl.clientWidth + 1) {
      return true;
    }
    if (/[\r\n]/.test(displayContent) || /[\r\n]/.test(note.remark)) {
      return true;
    }
    if (!batchMode && actionsEl && contentTextEl) {
      const textRight = contentTextEl.getBoundingClientRect().right;
      const actionsLeft = actionsEl.getBoundingClientRect().left;
      if (textRight > actionsLeft - ACTIONS_OVERLAP_BUFFER_PX) {
        return true;
      }
    }
    return false;
  };

  /**
   * 鼠标停留在正文区域时延时检测是否需要弹出完整预览，避免快速划过列表时触发多余布局测量。
   */
  const schedulePreview = () => {
    if (editing || dragging || copied || contextAnchor !== null) {
      return;
    }
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
    }
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      if (!needsHoverPreview()) {
        return;
      }
      const rect = cardRef.current?.getBoundingClientRect() ?? null;
      if (rect) {
        setPreviewRect(rect);
      }
    }, HOVER_PREVIEW_DELAY_MS);
  };

  const groupPickerItems: DropdownMenuItem[] = [
    {
      id: "ungrouped",
      label: "未分组",
      active: groupDraft === null,
      onSelect: () => setGroupDraft(null),
    },
    ...groups.map((group) => ({
      id: String(group.id),
      label: group.name,
      active: groupDraft === group.id,
      onSelect: () => setGroupDraft(group.id),
    })),
  ];

  const contextMenuItems: DropdownMenuItem[] = [
    {
      id: "copy",
      label: "复制正文",
      icon: <Copy size={13} strokeWidth={1.8} />,
      onSelect: () => void triggerCopy(),
    },
    {
      id: "edit",
      label: "编辑便贴",
      icon: <Pencil size={13} strokeWidth={1.8} />,
      onSelect: () => setEditing(true),
    },
    {
      id: "top",
      label: "移至顶部",
      icon: <ArrowUpToLine size={13} strokeWidth={1.8} />,
      disabled: !canMoveUp,
      dividerBefore: true,
      onSelect: () => onMoveTo(note.id, 1),
    },
    {
      id: "up",
      label: "上移一位",
      icon: <ArrowUp size={13} strokeWidth={1.8} />,
      disabled: !canMoveUp,
      onSelect: () => onMoveUp(note.id),
    },
    {
      id: "down",
      label: "下移一位",
      icon: <ArrowDown size={13} strokeWidth={1.8} />,
      disabled: !canMoveDown,
      onSelect: () => onMoveDown(note.id),
    },
    {
      id: "delete",
      label: "删除便贴",
      icon: <Trash2 size={13} strokeWidth={1.8} />,
      danger: true,
      dividerBefore: true,
      onSelect: () => onDelete(note.id),
    },
  ];

  return (
    <Reorder.Item
      value={note}
      className="note-card-item"
      dragListener={false}
      dragControls={dragControls}
      style={{ zIndex: dragging ? 20 : "auto" }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      onDragStart={() => {
        setDragging(true);
        onDragStartNote(note.id);
      }}
      onDragEnd={() => {
        setDragging(false);
        onDragEndNote(note.id);
      }}
    >
      <motion.div
        ref={cardRef}
        className={`note-card${dragging ? " note-card--dragging" : ""}${
          editing ? " note-card--editing" : ""
        }${batchMode ? " note-card--batch" : ""}${selected ? " note-card--selected" : ""}${
          copied ? " note-card--copied" : ""
        }`}
        animate={{
          scale: dragging ? 1.02 : copied ? [1, 0.992, 1.008, 1] : 1,
        }}
        transition={{ duration: copied ? 0.32 : 0.16, ease: [0.22, 1, 0.36, 1] }}
        onPointerDown={hidePreview}
        onClick={() => {
          if (batchMode) {
            onToggleSelected(note.id);
          }
        }}
        onDoubleClick={() => {
          hidePreview();
          void triggerCopy();
        }}
        onContextMenu={(event) => {
          if (batchMode || editing) {
            return;
          }
          event.preventDefault();
          hidePreview();
          setContextAnchor({ x: event.clientX, y: event.clientY });
        }}
      >
        <AnimatePresence>
          {copied && (
            <>
              <motion.span
                className="note-card__copy-bar"
                initial={{ scaleY: 0, opacity: 0 }}
                animate={{ scaleY: 1, opacity: 1 }}
                exit={{ scaleY: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 520, damping: 32 }}
              />
              <motion.span
                className="note-card__copy-shimmer"
                initial={{ x: "-115%", opacity: 0 }}
                animate={{ x: "115%", opacity: [0, 0.75, 0] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              />
              <motion.span
                className="note-card__copy-pill"
                initial={{ opacity: 0, scale: 0.85, y: "-42%" }}
                animate={{ opacity: 1, scale: 1, y: "-50%" }}
                exit={{ opacity: 0, scale: 0.9, y: "-46%", transition: { duration: 0.16 } }}
                transition={{ type: "spring", stiffness: 500, damping: 28 }}
              >
                <Check size={12} strokeWidth={2.6} />
                <span>已复制</span>
              </motion.span>
            </>
          )}
        </AnimatePresence>

        {!editing && (
          <div className="note-card__lead">
            {batchMode ? (
              <span
                className={`note-card__checkbox${selected ? " note-card__checkbox--checked" : ""}`}
                role="checkbox"
                aria-checked={selected}
                aria-label={`选择便贴 ${index}`}
              >
                {selected && <Check size={12} strokeWidth={2.8} />}
              </span>
            ) : (
              <>
                {total > 1 && (
                  <button
                    type="button"
                    className="note-card__grip"
                    aria-label="按住拖拽排序"
                    title="按住拖拽排序"
                    onPointerDown={handleGripPointerDown}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <GripVertical size={13} strokeWidth={2} />
                  </button>
                )}
                {positionEditing ? (
                  <input
                    ref={positionInputRef}
                    type="text"
                    inputMode="numeric"
                    className="note-card__index-input"
                    value={positionDraft}
                    aria-label="输入目标序号"
                    onChange={(event) => setPositionDraft(event.target.value)}
                    onKeyDown={handlePositionKeyDown}
                    onBlur={commitPositionEdit}
                    onClick={(event) => event.stopPropagation()}
                  />
                ) : (
                  <button
                    type="button"
                    className="note-card__index"
                    aria-label={`序号 ${index}，点击跳转到指定位置`}
                    title="点击输入序号快速跳转"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPositionEditing(true);
                    }}
                  >
                    {index}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {editing ? (
          <div
            className="note-editor"
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <input
              ref={inputRef}
              type="text"
              className="note-editor__field"
              placeholder="便贴正文…"
              value={draft}
              disabled={saving}
              spellCheck={false}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleEditKeyDown}
            />
            <input
              type="text"
              className="note-editor__field note-editor__field--remark"
              placeholder="备注说明（可选）…"
              value={remarkDraft}
              disabled={saving}
              spellCheck={false}
              onChange={(event) => setRemarkDraft(event.target.value)}
              onKeyDown={handleEditKeyDown}
            />
            <div className="note-editor__controls">
              <button
                type="button"
                className="note-editor__group-trigger"
                disabled={saving}
                aria-haspopup="menu"
                aria-expanded={groupMenuAnchor !== null}
                onClick={openGroupPicker}
              >
                <Folder size={13} strokeWidth={1.8} />
                <span className="note-editor__group-name">{draftGroupName}</span>
                <ChevronDown size={13} strokeWidth={1.8} />
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={sensitiveDraft}
                className="switch-row"
                disabled={saving}
                onClick={() => setSensitiveDraft((prev) => !prev)}
              >
                <span className={`switch${sensitiveDraft ? " switch--on" : ""}`}>
                  <span className="switch__thumb" />
                </span>
                <span>敏感脱敏</span>
              </button>
            </div>

            {editError && <div className="note-editor__error">{editError}</div>}

            <div className="note-editor__footer">
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={saving}
                onClick={cancelEdit}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn--sm btn--primary"
                disabled={saving}
                onClick={() => void commitEdit()}
              >
                {saving ? "保存中…" : "保存"}
              </button>
            </div>
          </div>
        ) : (
          <div
            className="note-card__main"
            onMouseEnter={schedulePreview}
            onMouseLeave={hidePreview}
          >
            <div
              ref={contentRef}
              className={`note-card__content${
                note.is_sensitive ? " note-card__content--masked" : ""
              }`}
            >
              <span ref={contentTextRef}>{displayContent}</span>
            </div>
            {hasMetaRow && (
              <div className="note-card__meta">
                {visibleGroupName && (
                  <span ref={groupTagRef} className="note-card__tag note-card__tag--group">
                    {visibleGroupName}
                  </span>
                )}
                {note.remark && (
                  <span ref={remarkRef} className="note-card__remark">
                    {note.remark}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {!editing && !batchMode && !copied && !dragging && (
          <div
            ref={actionsRef}
            className="note-card__actions"
            onMouseEnter={hidePreview}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="note-card__action-btn"
              aria-label="复制正文"
              title="复制（或双击卡片）"
              onClick={() => void triggerCopy()}
            >
              <Copy size={13.5} strokeWidth={1.85} />
            </button>
            <button
              type="button"
              className="note-card__action-btn"
              aria-label="编辑便贴"
              title="编辑"
              onClick={() => setEditing(true)}
            >
              <Pencil size={13.5} strokeWidth={1.85} />
            </button>
            <button
              type="button"
              className="note-card__action-btn note-card__action-btn--danger"
              aria-label="删除便贴"
              title="删除"
              onClick={() => onDelete(note.id)}
            >
              <Trash2 size={13.5} strokeWidth={1.85} />
            </button>
          </div>
        )}
      </motion.div>

      <NoteHoverPreview
        open={previewRect !== null}
        anchorRect={previewRect}
        content={displayContent}
        remark={note.remark}
        groupName={visibleGroupName}
        isSensitive={note.is_sensitive}
      />

      <DropdownMenu
        open={groupMenuAnchor !== null}
        anchor={groupMenuAnchor}
        ariaLabel="选择所属分组"
        items={groupPickerItems}
        onClose={() => setGroupMenuAnchor(null)}
      />

      <DropdownMenu
        open={contextAnchor !== null}
        anchor={contextAnchor}
        ariaLabel="便贴操作"
        items={contextMenuItems}
        onClose={() => setContextAnchor(null)}
      />
    </Reorder.Item>
  );
}
