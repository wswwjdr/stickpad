import { AnimatePresence, motion } from "framer-motion";
import { CheckCheck, FolderInput, X } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { Group } from "../../types";
import { DropdownMenu, type DropdownAnchor, type DropdownMenuItem } from "../ui/DropdownMenu";

interface BatchActionBarProps {
  visible: boolean;
  totalCount: number;
  selectedCount: number;
  groups: Group[];
  busy: boolean;
  onToggleSelectAll: () => void;
  onApplyGroup: (groupId: number | null) => void;
  onExit: () => void;
}

/**
 * 批量整理模式下的底部悬浮操作坞：替代原先拥挤的标题栏批量控件，并使用自定义主题浮层菜单选择目标分组。
 *
 * @param props 显示状态、选中计数、分组列表与操作回调
 * @returns 底部悬浮操作坞元素
 */
export function BatchActionBar({
  visible,
  totalCount,
  selectedCount,
  groups,
  busy,
  onToggleSelectAll,
  onApplyGroup,
  onExit,
}: BatchActionBarProps) {
  const [menuAnchor, setMenuAnchor] = useState<DropdownAnchor | null>(null);
  const allSelected = totalCount > 0 && selectedCount === totalCount;

  /**
   * 在「移至分组」按钮上方弹出分组列表浮层。
   *
   * @param event 按钮点击事件
   */
  const openMoveMenu = (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setMenuAnchor((current) =>
      current ? null : { x: rect.right, y: rect.top, align: "right", preferTop: true },
    );
  };

  const groupItems: DropdownMenuItem[] = [
    {
      id: "ungrouped",
      label: "移至未分组",
      disabled: busy,
      onSelect: () => onApplyGroup(null),
    },
    ...groups.map((group, idx) => ({
      id: String(group.id),
      label: group.name,
      disabled: busy,
      dividerBefore: idx === 0,
      onSelect: () => onApplyGroup(group.id),
    })),
  ];

  return (
    <>
      <AnimatePresence>
        {visible && (
          <motion.div
            className="batch-dock"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="batch-dock__left">
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={totalCount === 0 || busy}
                onClick={onToggleSelectAll}
              >
                <CheckCheck size={14} strokeWidth={1.9} />
                <span>{allSelected ? "取消全选" : "全选"}</span>
              </button>
              <span className="batch-dock__count">
                {selectedCount}/{totalCount}
              </span>
            </div>

            <div className="batch-dock__right">
              <button
                type="button"
                className="btn btn--sm btn--primary"
                disabled={selectedCount === 0 || busy}
                aria-haspopup="menu"
                aria-expanded={menuAnchor !== null}
                onClick={openMoveMenu}
              >
                <FolderInput size={13.5} strokeWidth={1.9} />
                <span>{busy ? "移动中…" : "移至分组"}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="退出批量模式"
                title="完成"
                disabled={busy}
                onClick={onExit}
              >
                <X size={15} strokeWidth={1.9} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <DropdownMenu
        open={menuAnchor !== null && visible}
        anchor={menuAnchor}
        ariaLabel="批量设置目标分组"
        items={groupItems}
        onClose={() => setMenuAnchor(null)}
      />
    </>
  );
}
