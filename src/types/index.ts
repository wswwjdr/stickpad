export interface Note {
  id: number;
  content: string;
  is_sensitive: boolean;
  remark: string;
  group_id: number | null;
}

export interface Group {
  id: number;
  name: string;
}

/** 列表过滤：全部、未分组或指定分组 ID */
export type GroupFilter = "all" | "ungrouped" | number;

/** 传给后端排序命令的分组作用域参数 */
export type MoveGroupFilter = number | "ungrouped" | null;

export type SnapEdge = "top" | "left" | "right";

export type DockMode = "normal" | "docked" | "expanded";

export type Theme = "light" | "dark" | "paper";

export interface DockViewState {
  mode: DockMode;
  edge: SnapEdge | null;
}

export interface AppConfig {
  window_width: number;
  window_height: number;
  window_opacity: number;
  dock_opacity: number;
  theme: Theme;
}

export interface SaveSettingsInput {
  window_width: number;
  window_height: number;
  window_opacity: number;
  dock_opacity: number;
  theme: Theme;
}

export interface ImportSnapshot {
  notes: Note[];
  groups: Group[];
  settings: AppConfig;
}
