import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type WheelEvent,
} from "react";
import type { Group, GroupFilter, Note } from "../../types";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { DropdownMenu, type DropdownAnchor, type DropdownMenuItem } from "../ui/DropdownMenu";

interface GroupBarProps {
  groups: Group[];
  notes: Note[];
  active: GroupFilter;
  onSelect: (filter: GroupFilter) => void;
  onCreate: (name: string) => Promise<Group>;
  onRename: (id: number, name: string) => Promise<Group>;
  onDelete: (id: number) => Promise<void>;
}

/**
 * 顶部分组过滤导航栏：显示每个分组的便贴计数，支持滚轮横滑、内联新建/重命名及显式菜单管理。
 *
 * @param props 分组与便贴列表、当前过滤态与 CRUD 回调
 * @returns 分组导航栏元素
 */
export function GroupBar({
  groups,
  notes,
  active,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: GroupBarProps) {
  const [creating, setCreating] = useState(false);
  const [createDraft, setCreateDraft] = useState("");
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deletingGroup, setDeletingGroup] = useState<Group | null>(null);
  const [menuState, setMenuState] = useState<{
    group: Group;
    anchor: DropdownAnchor;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const railRef = useRef<HTMLDivElement>(null);
  const createInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const counts = useMemo(() => {
    const byGroup = new Map<number, number>();
    let ungrouped = 0;
    for (const note of notes) {
      if (note.group_id === null) {
        ungrouped += 1;
      } else {
        byGroup.set(note.group_id, (byGroup.get(note.group_id) ?? 0) + 1);
      }
    }
    return { all: notes.length, ungrouped, byGroup };
  }, [notes]);

  useEffect(() => {
    if (creating) {
      createInputRef.current?.focus();
    }
  }, [creating]);

  useEffect(() => {
    if (renamingId !== null) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  /**
   * 将鼠标纵向滚轮转换为分组栏的平滑横向滚动。
   *
   * @param event 滚轮事件
   */
  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    const rail = railRef.current;
    if (!rail || rail.scrollWidth <= rail.clientWidth) {
      return;
    }
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      rail.scrollLeft += event.deltaY;
    }
  };

  /**
   * 打开指定分组的管理菜单（重命名 / 删除）。
   *
   * @param group 目标分组
   * @param anchor 浮层锚点位置
   */
  const openGroupMenu = (group: Group, anchor: DropdownAnchor) => {
    setMenuState({ group, anchor });
  };

  /**
   * 进入内联重命名模式。
   *
   * @param group 目标分组
   */
  const startRename = (group: Group) => {
    setRenamingId(group.id);
    setRenameDraft(group.name);
  };

  /**
   * 提交新分组创建并自动切入该分组。
   */
  const finishCreate = async () => {
    const name = createDraft.trim();
    if (!name || busy) {
      setCreating(false);
      setCreateDraft("");
      return;
    }
    setBusy(true);
    try {
      const created = await onCreate(name);
      setCreating(false);
      setCreateDraft("");
      onSelect(created.id);
    } catch {
      // 错误提示由上层统一呈现，保留输入方便修正
    } finally {
      setBusy(false);
    }
  };

  /**
   * 提交分组重命名。
   */
  const finishRename = async () => {
    if (renamingId === null || busy) {
      return;
    }
    const name = renameDraft.trim();
    const current = groups.find((group) => group.id === renamingId);
    if (!name || !current || name === current.name) {
      setRenamingId(null);
      setRenameDraft("");
      return;
    }
    setBusy(true);
    try {
      await onRename(renamingId, name);
      setRenamingId(null);
      setRenameDraft("");
    } catch {
      // 保留草稿等待修正
    } finally {
      setBusy(false);
    }
  };

  /**
   * 处理新建分组输入框键盘事件（屏蔽输入法组字回车）。
   *
   * @param event 键盘事件
   */
  const handleCreateKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.key === "Process") {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      void finishCreate();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setCreating(false);
      setCreateDraft("");
    }
  };

  /**
   * 处理重命名输入框键盘事件（屏蔽输入法组字回车）。
   *
   * @param event 键盘事件
   */
  const handleRenameKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.key === "Process") {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      void finishRename();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setRenamingId(null);
      setRenameDraft("");
    }
  };

  /**
   * 表单提交入口，防止刷新页面。
   *
   * @param event 表单提交事件
   */
  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    void finishCreate();
  };

  /**
   * 确认删除暂存分组，若正在查看该分组则平滑回到「全部」。
   */
  const confirmDelete = async () => {
    if (!deletingGroup || busy) {
      return;
    }
    setBusy(true);
    try {
      await onDelete(deletingGroup.id);
      if (active === deletingGroup.id) {
        onSelect("all");
      }
      setDeletingGroup(null);
    } finally {
      setBusy(false);
    }
  };

  /**
   * 切换当前分组过滤；鼠标点击时主动释放焦点，避免贴边窗口重获焦点后残留焦环。
   *
   * @param filter 目标分组过滤值
   * @param event 点击事件
   */
  const handleSelectTab = (filter: GroupFilter, event: MouseEvent<HTMLButtonElement>) => {
    onSelect(filter);
    if (event.detail > 0) {
      event.currentTarget.blur();
    }
  };

  /**
   * 响应分组标签上的更多图标点击。
   *
   * @param group 目标分组
   * @param event 点击事件
   */
  const handleMoreClick = (group: Group, event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    openGroupMenu(group, { x: rect.right, y: rect.bottom + 5, align: "right" });
    if (event.detail > 0) {
      event.currentTarget.blur();
    }
  };

  const menuItems: DropdownMenuItem[] = menuState
    ? [
        {
          id: "rename",
          label: "重命名分组",
          icon: <Pencil size={13} strokeWidth={1.8} />,
          disabled: busy,
          onSelect: () => startRename(menuState.group),
        },
        {
          id: "delete",
          label: "删除分组",
          icon: <Trash2 size={13} strokeWidth={1.8} />,
          danger: true,
          disabled: busy,
          dividerBefore: true,
          onSelect: () => setDeletingGroup(menuState.group),
        },
      ]
    : [];

  return (
    <div className="group-bar" role="tablist" aria-label="便贴分组">
      <div className="group-bar__scroll-wrap">
        <div className="group-bar__rail" ref={railRef} onWheel={handleWheel}>
          <button
            type="button"
            role="tab"
            aria-selected={active === "all"}
            className={`group-tab${active === "all" ? " group-tab--active" : ""}`}
            onClick={(event) => handleSelectTab("all", event)}
          >
            <span className="group-tab__label">全部</span>
            <span className="group-tab__count">{counts.all}</span>
          </button>

          {groups.map((group) => {
            const isActive = active === group.id;
            const isMenuOpen = menuState?.group.id === group.id;

            if (renamingId === group.id) {
              return (
                <input
                  key={group.id}
                  ref={renameInputRef}
                  type="text"
                  className="group-bar__inline-input"
                  value={renameDraft}
                  disabled={busy}
                  aria-label="重命名分组"
                  onChange={(event) => setRenameDraft(event.target.value)}
                  onKeyDown={handleRenameKeyDown}
                  onBlur={() => void finishRename()}
                />
              );
            }

            return (
              <div
                key={group.id}
                className={`group-tab group-tab--custom${isActive ? " group-tab--active" : ""}${
                  isMenuOpen ? " group-tab--menu-open" : ""
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="group-tab__trigger"
                  onClick={(event) => handleSelectTab(group.id, event)}
                  onDoubleClick={() => startRename(group)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    openGroupMenu(group, { x: event.clientX, y: event.clientY });
                  }}
                >
                  <span className="group-tab__label">{group.name}</span>
                  <span className="group-tab__count">{counts.byGroup.get(group.id) ?? 0}</span>
                </button>
                <button
                  type="button"
                  className="group-tab__more"
                  aria-label={`管理分组 ${group.name}`}
                  aria-haspopup="menu"
                  aria-expanded={isMenuOpen}
                  onClick={(event) => handleMoreClick(group, event)}
                >
                  <MoreHorizontal size={12} strokeWidth={2} />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            role="tab"
            aria-selected={active === "ungrouped"}
            className={`group-tab${active === "ungrouped" ? " group-tab--active" : ""}`}
            onClick={(event) => handleSelectTab("ungrouped", event)}
          >
            <span className="group-tab__label">未分组</span>
            <span className="group-tab__count">{counts.ungrouped}</span>
          </button>

          {creating && (
            <form onSubmit={handleCreateSubmit}>
              <input
                ref={createInputRef}
                type="text"
                className="group-bar__inline-input"
                placeholder="新分组名"
                value={createDraft}
                disabled={busy}
                onChange={(event) => setCreateDraft(event.target.value)}
                onKeyDown={handleCreateKeyDown}
                onBlur={() => void finishCreate()}
              />
            </form>
          )}
        </div>
      </div>

      {!creating && (
        <button
          type="button"
          className="group-bar__add"
          aria-label="新建分组"
          title="新建分组"
          onClick={() => {
            setCreating(true);
            setCreateDraft("");
            window.requestAnimationFrame(() => {
              if (railRef.current) {
                railRef.current.scrollLeft = railRef.current.scrollWidth;
              }
            });
          }}
        >
          <Plus size={14} strokeWidth={2} />
        </button>
      )}

      <DropdownMenu
        open={menuState !== null}
        anchor={menuState?.anchor ?? null}
        ariaLabel={menuState ? `${menuState.group.name} 分组操作` : "分组操作"}
        items={menuItems}
        onClose={() => setMenuState(null)}
      />

      <ConfirmDialog
        open={deletingGroup !== null}
        title="删除分组？"
        description={
          deletingGroup
            ? `删除分组「${deletingGroup.name}」后，其中的便贴将全部保留并移入「未分组」。`
            : ""
        }
        confirmLabel="删除分组"
        tone="danger"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeletingGroup(null)}
      />
    </div>
  );
}
