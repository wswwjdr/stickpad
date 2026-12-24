import { AnimatePresence, motion } from "framer-motion";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface NoteHoverPreviewProps {
  open: boolean;
  anchorRect: DOMRect | null;
  content: string;
  remark: string;
  groupName: string | null;
  isSensitive: boolean;
}

interface PreviewLayout {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

const VIEWPORT_PADDING = 10;
const ANCHOR_GAP = 6;
const MAX_PREVIEW_HEIGHT = 280;

/**
 * 便贴单行截断时的悬浮完整预览浮层，挂载至 body 以避免被列表滚动区域裁切，
 * 并依据卡片位置自动选择下方或上方展开且不拦截鼠标事件。
 *
 * @param props 显示状态、锚点卡片矩形、展示正文（敏感条目已脱敏）、备注与分组名
 * @returns Portal 渲染的预览浮层
 */
export function NoteHoverPreview({
  open,
  anchorRect,
  content,
  remark,
  groupName,
  isSensitive,
}: NoteHoverPreviewProps) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<PreviewLayout | null>(null);

  const hasMeta = remark.length > 0 || groupName !== null;

  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!open || !anchorRect || !preview) {
      setLayout(null);
      return;
    }

    const width = Math.min(anchorRect.width, window.innerWidth - VIEWPORT_PADDING * 2);
    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(anchorRect.left, window.innerWidth - width - VIEWPORT_PADDING),
    );

    const spaceBelow = Math.max(0, window.innerHeight - anchorRect.bottom - ANCHOR_GAP - VIEWPORT_PADDING);
    const spaceAbove = Math.max(0, anchorRect.top - ANCHOR_GAP - VIEWPORT_PADDING);
    const naturalHeight = preview.scrollHeight;

    const placeBelow = naturalHeight <= spaceBelow || spaceBelow >= spaceAbove;
    const availableSpace = placeBelow ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(64, Math.min(MAX_PREVIEW_HEIGHT, availableSpace));
    const renderedHeight = Math.min(naturalHeight, maxHeight);

    const top = placeBelow
      ? Math.min(anchorRect.bottom + ANCHOR_GAP, window.innerHeight - renderedHeight - VIEWPORT_PADDING)
      : Math.max(VIEWPORT_PADDING, anchorRect.top - ANCHOR_GAP - renderedHeight);

    setLayout({
      left,
      top,
      width,
      maxHeight,
    });
  }, [open, anchorRect, content, remark, groupName, isSensitive]);

  return createPortal(
    <AnimatePresence>
      {open && anchorRect && (
        <motion.div
          ref={previewRef}
          className="note-hover-preview"
          role="tooltip"
          style={{
            left: layout?.left ?? anchorRect.left,
            top: layout?.top ?? anchorRect.bottom + ANCHOR_GAP,
            width: layout?.width ?? anchorRect.width,
            maxHeight: layout?.maxHeight ?? MAX_PREVIEW_HEIGHT,
            visibility: layout ? "visible" : "hidden",
          }}
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985 }}
          transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
        >
          <div
            className={`note-hover-preview__content${
              isSensitive ? " note-hover-preview__content--masked" : ""
            }`}
          >
            {content}
          </div>
          {hasMeta && (
            <div className="note-hover-preview__meta">
              {groupName && <span className="note-hover-preview__group">{groupName}</span>}
              {remark && <span className="note-hover-preview__remark">{remark}</span>}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
