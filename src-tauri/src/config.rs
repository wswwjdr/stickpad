use std::path::PathBuf;

pub const DEFAULT_WINDOW_WIDTH: f64 = 384.0;
pub const DEFAULT_WINDOW_HEIGHT: f64 = 540.0;
pub const DEFAULT_WINDOW_OPACITY: f64 = 0.95;
pub const DEFAULT_DOCK_OPACITY: f64 = 0.72;
pub const DEFAULT_SHOW_GROUP_BADGE: bool = false;

pub const MIN_WINDOW_WIDTH: f64 = 300.0;
pub const MAX_WINDOW_WIDTH: f64 = 640.0;
pub const MIN_WINDOW_HEIGHT: f64 = 380.0;
pub const MAX_WINDOW_HEIGHT: f64 = 860.0;
pub const MIN_WINDOW_OPACITY: f64 = 0.0;
pub const MAX_WINDOW_OPACITY: f64 = 1.0;

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Theme {
    Light,
    Dark,
    Paper,
}

impl Default for Theme {
    fn default() -> Self {
        Self::Light
    }
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct AppConfig {
    pub window_opacity: f64,
    pub dock_opacity: f64,
    #[serde(default)]
    pub theme: Theme,
    #[serde(default)]
    pub show_group_badge: bool,
}

impl Default for AppConfig {
    /// 返回默认外观配置，无参数。
    fn default() -> Self {
        Self {
            window_opacity: DEFAULT_WINDOW_OPACITY,
            dock_opacity: DEFAULT_DOCK_OPACITY,
            theme: Theme::default(),
            show_group_badge: DEFAULT_SHOW_GROUP_BADGE,
        }
    }
}

/// 校验数据库或系统传入的逻辑宽高，返回可用于面板的尺寸。
pub fn panel_size(width: f64, height: f64) -> tauri::LogicalSize<f64> {
    tauri::LogicalSize::new(
        width.clamp(MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH),
        height.clamp(MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT),
    )
}

/// 限制完整面板的原生拖动范围，无参数，返回逻辑像素约束。
pub fn panel_constraints() -> tauri::WindowSizeConstraints {
    use tauri::LogicalUnit;
    tauri::WindowSizeConstraints {
        min_width: Some(LogicalUnit(MIN_WINDOW_WIDTH).into()),
        min_height: Some(LogicalUnit(MIN_WINDOW_HEIGHT).into()),
        max_width: Some(LogicalUnit(MAX_WINDOW_WIDTH).into()),
        max_height: Some(LogicalUnit(MAX_WINDOW_HEIGHT).into()),
    }
}

pub fn clamp_window_opacity(value: f64) -> f64 {
    value.clamp(MIN_WINDOW_OPACITY, MAX_WINDOW_OPACITY)
}

pub fn data_dir() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = exe
        .parent()
        .ok_or_else(|| "无法定位 exe 目录".to_string())?
        .join("data");
    Ok(dir)
}
