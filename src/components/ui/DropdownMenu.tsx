import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export interface DropdownMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface DropdownAnchor {
  x: number;
  y: number;
  align?: "left" | "right";
  preferTop?: boolean;
}

interface DropdownMenuProps {
  open: boolean;
  anchor: DropdownAnchor | null;
  ariaLabel: string;
  items: DropdownMenuItem[];
  onClose: () => void;
}

/**
 * 通用自定义浮层菜单，使用 Portal 挂载到 body，自动视口防溢出、支持点击外部与键盘导航关闭。
 *
 * @param props 菜单开关、定位锚点、菜单项与关闭回调
 * @returns Portal 渲染的浮层菜单
 */
export function DropdownMenu({ open, anchor, ariaLabel, items, onClose }: DropdownMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    /**
     * 点击菜单区域外部时立即关闭浮层。
     *
     * @param event 指针按下事件
     */
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };

    /**
     * 按下 Escape 关闭浮层。
     *
     * @param event 全局键盘事件
     */
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !anchor || !menu) {
      return;
    }

    const bounds = menu.getBoundingClientRect();
    const pad = 10;
    let left = anchor.align === "right" ? anchor.x - bounds.width : anchor.x;
    let top = anchor.preferTop ? anchor.y - bounds.height - 6 : anchor.y;

    if (top + bounds.height > window.innerHeight - pad) {
      top = Math.max(pad, anchor.y - bounds.height - 6);
    }
    if (top < pad) {
      top = pad;
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - bounds.width - pad));

    setPosition({ left, top });
  }, [open, anchor, items.length]);

  /**
   * 支持上下方向键在菜单项之间循环切换焦点。
   *
   * @param event 菜单内键盘事件
   */
  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }

    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
    );
    if (buttons.length === 0) {
      return;
    }
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = (currentIndex + step + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[nextIndex]?.focus();
  };

  return createPortal(
    <AnimatePresence>
      {open && anchor && (
        <motion.div
          ref={menuRef}
          className="dropdown-menu"
          role="menu"
          aria-label={ariaLabel}
          style={{
            left: position?.left ?? anchor.x,
            top: position?.top ?? anchor.y,
            visibility: position ? "visible" : "hidden",
          }}
          initial={{ opacity: 0, scale: 0.95, y: anchor.preferTop ? 4 : -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: anchor.preferTop ? 3 : -3 }}
          transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item) => (
            <div key={item.id}>
              {item.dividerBefore && <div className="dropdown-menu__divider" role="separator" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={`dropdown-menu__item${item.active ? " dropdown-menu__item--active" : ""}${
                  item.danger ? " dropdown-menu__item--danger" : ""
                }`}
                onClick={(event) => {
                  event.stopPropagation();
                  onClose();
                  item.onSelect();
                }}
              >
                {item.icon}
                <span className="dropdown-menu__label">{item.label}</span>
                {item.active && <Check size={13} strokeWidth={2.2} />}
              </button>
            </div>
          ))}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
