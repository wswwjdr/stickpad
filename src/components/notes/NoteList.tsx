import { AnimatePresence, Reorder } from "framer-motion";
import { Layers } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Group, Note } from "../../types";
import { NoteCard } from "./NoteCard";

interface NoteListProps {
  notes: Note[];
  groups: Group[];
  showGroupBadge: boolean;
  loading: boolean;
  batchMode: boolean;
  selectedIds: ReadonlySet<number>;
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
}

/**
 * 呼吸卡片流便贴列表，接入 Framer Motion Reorder 实现跟手拖拽排序并在松手后提交新位置。
 *
 * @param props 筛选后的便贴列表与各项操作回调
 * @returns 列表视图元素
 */
export function NoteList({
  notes,
  groups,
  showGroupBadge,
  loading,
  batchMode,
  selectedIds,
  onToggleSelected,
  onUpdate,
  onDelete,
  onMoveUp,
  onMoveDown,
  onMoveTo,
}: NoteListProps) {
  const [orderedNotes, setOrderedNotes] = useState<Note[]>(notes);
  const draggingIdRef = useRef<number | null>(null);
  const latestOrderRef = useRef<Note[]>(notes);

  useEffect(() => {
    if (draggingIdRef.current === null) {
      setOrderedNotes(notes);
      latestOrderRef.current = notes;
    }
  }, [notes]);

  /**
   * 拖拽过程中实时更新本地预览顺序，确保 60fps 跟手动画。
   *
   * @param nextOrder 拖拽重排后的临时列表
   */
  const handleReorder = (nextOrder: Note[]) => {
    latestOrderRef.current = nextOrder;
    setOrderedNotes(nextOrder);
  };

  /**
   * 记录正在拖拽的便贴 ID，防止期间外部 props 覆盖本地过渡顺序。
   *
   * @param id 正在拖拽的便贴 ID
   */
  const handleDragStartNote = (id: number) => {
    draggingIdRef.current = id;
  };

  /**
   * 拖拽松手后对比新旧 1-based 位置，有变化时一次性落库。
   *
   * @param id 刚松手的便贴 ID
   */
  const handleDragEndNote = (id: number) => {
    draggingIdRef.current = null;
    const oldIndex = notes.findIndex((item) => item.id === id);
    const newIndex = latestOrderRef.current.findIndex((item) => item.id === id);
    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      onMoveTo(id, newIndex + 1);
    } else {
      setOrderedNotes(notes);
    }
  };

  if (loading) {
    return (
      <div className="note-list__empty">
        <p className="note-list__empty-desc">加载中…</p>
      </div>
    );
  }

  if (orderedNotes.length === 0) {
    return (
      <div className="note-list__empty">
        <span className="note-list__empty-icon" aria-hidden="true">
          <Layers size={20} strokeWidth={1.7} />
        </span>
        <p className="note-list__empty-title">暂无便贴</p>
        <p className="note-list__empty-desc">在上方输入后按 Enter 保存，双击任意卡片即可复制</p>
      </div>
    );
  }

  return (
    <div className={`note-list${batchMode ? " note-list--with-batch" : ""}`}>
      <Reorder.Group
        axis="y"
        values={orderedNotes}
        onReorder={handleReorder}
        className="note-list__stack"
      >
        <AnimatePresence initial={false}>
          {orderedNotes.map((note, idx) => (
            <NoteCard
              key={note.id}
              note={note}
              index={idx + 1}
              total={orderedNotes.length}
              groups={groups}
              showGroupBadge={showGroupBadge}
              batchMode={batchMode}
              selected={selectedIds.has(note.id)}
              onToggleSelected={onToggleSelected}
              onUpdate={onUpdate}
              onDelete={onDelete}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
              onMoveTo={onMoveTo}
              onDragStartNote={handleDragStartNote}
              onDragEndNote={handleDragEndNote}
            />
          ))}
        </AnimatePresence>
      </Reorder.Group>
    </div>
  );
}
