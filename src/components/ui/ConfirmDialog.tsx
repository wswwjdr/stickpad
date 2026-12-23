import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useId, useRef, type KeyboardEvent } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 统一的应用内确认弹窗，支持点击遮罩关闭、Escape 关闭与提交态防误触保护。
 *
 * @param props 弹窗属性与确认/取消回调
 * @returns 弹窗视图元素
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "取消",
  tone = "danger",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (open) {
      cancelButtonRef.current?.focus();
    }
  }, [open]);

  /**
   * 非提交状态下响应 Escape 键关闭弹窗。
   *
   * @param event 键盘事件
   */
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && !busy) {
      event.preventDefault();
      onCancel();
    }
  };

  /**
   * 点击遮罩区域等同于点击取消按钮（提交期间屏蔽，防止中断操作）。
   */
  const handleBackdropMouseDown = () => {
    if (!busy) {
      onCancel();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onMouseDown={handleBackdropMouseDown}
        >
          <motion.div
            className="modal-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            initial={{ opacity: 0, scale: 0.94, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onKeyDown={handleKeyDown}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id={titleId} className="modal-card__title">
              {title}
            </h2>
            <p id={descId} className="modal-card__desc">
              {description}
            </p>
            <div className="modal-card__actions">
              <button
                ref={cancelButtonRef}
                type="button"
                className="btn btn--secondary"
                disabled={busy}
                onClick={onCancel}
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                className={`btn ${tone === "danger" ? "btn--danger" : "btn--primary"}`}
                disabled={busy}
                onClick={onConfirm}
              >
                {busy ? "处理中…" : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
