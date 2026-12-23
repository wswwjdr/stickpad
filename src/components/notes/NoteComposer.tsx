import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, StickyNote } from "lucide-react";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";

interface NoteComposerProps {
  onSubmit: (content: string, remark: string) => Promise<void>;
}

/**
 * 顶部单行智能录入卡：默认只占一行空间，点击「备注」平滑展开备注输入行，回车即时保存。
 *
 * @param props 提交便贴回调
 * @returns 快捷录入组件
 */
export function NoteComposer({ onSubmit }: NoteComposerProps) {
  const [content, setContent] = useState("");
  const [remark, setRemark] = useState("");
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const mainInputRef = useRef<HTMLInputElement>(null);
  const remarkInputRef = useRef<HTMLInputElement>(null);

  const canSubmit = content.trim().length > 0 && !submitting;

  /**
   * 校验并提交当前输入，成功后清空字段并自动收起空备注区。
   */
  const submit = async () => {
    const trimmedContent = content.trim();
    if (!trimmedContent || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(trimmedContent, remark.trim());
      setContent("");
      setRemark("");
      setRemarkOpen(false);
      mainInputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * 回车提交；IME 组字阶段忽略 Enter 以免误提交拼音。
   *
   * @param event 输入框键盘事件
   */
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.key === "Process") {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      void submit();
    } else if (event.key === "Escape" && remarkOpen && remark.trim().length === 0) {
      event.preventDefault();
      setRemarkOpen(false);
      mainInputRef.current?.focus();
    }
  };

  /**
   * 表单提交处理。
   *
   * @param event 表单事件
   */
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  /**
   * 切换备注行展开状态；展开后自动聚焦备注输入框。
   */
  const toggleRemark = () => {
    setRemarkOpen((prev) => {
      const next = !prev;
      if (next) {
        window.requestAnimationFrame(() => remarkInputRef.current?.focus());
      } else {
        mainInputRef.current?.focus();
      }
      return next;
    });
  };

  return (
    <div className="composer-wrap">
      <form className="composer" onSubmit={handleSubmit}>
        <div className="composer__main">
          <input
            ref={mainInputRef}
            type="text"
            className="composer__input"
            placeholder="记一条文本、命令或链接…"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
            spellCheck={false}
          />
          <div className="composer__tools">
            <button
              type="button"
              className={`composer__remark-toggle${
                remarkOpen || remark.length > 0 ? " composer__remark-toggle--active" : ""
              }`}
              aria-expanded={remarkOpen}
              aria-label="添加或收起备注"
              title="可选备注"
              onClick={toggleRemark}
            >
              <span>备注</span>
            </button>
            <button
              type="submit"
              className={`composer__submit${canSubmit ? " composer__submit--ready" : ""}`}
              disabled={!canSubmit}
              aria-label="添加便贴"
              title="按 Enter 保存"
            >
              <CornerDownLeft size={14} strokeWidth={2} />
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {remarkOpen && (
            <motion.div
              className="composer__remark-row"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="composer__remark-inner">
                <StickyNote size={13} strokeWidth={1.8} className="composer__remark-icon" />
                <input
                  ref={remarkInputRef}
                  type="text"
                  className="composer__remark-input"
                  placeholder="补充备注说明（可选）…"
                  value={remark}
                  onChange={(event) => setRemark(event.target.value)}
                  onKeyDown={handleKeyDown}
                  spellCheck={false}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </div>
  );
}
