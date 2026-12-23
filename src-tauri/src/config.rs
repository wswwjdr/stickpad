use std::path::PathBuf;

pub const DEFAULT_WINDOW_WIDTH: f64 = 384.0;
pub const DEFAULT_WINDOW_HEIGHT: f64 = 540.0;
pub const DEFAULT_WINDOW_OPACITY: f64 = 0.95;
pub const DEFAULT_DOCK_OPACITY: f64 = 0.72;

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
    pub window_width: f64,
    pub window_height: f64,
    pub window_opacity: f64,
    pub dock_opacity: f64,
    #[serde(default)]
    pub theme: Theme,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            window_width: DEFAULT_WINDOW_WIDTH,
            window_height: DEFAULT_WINDOW_HEIGHT,
            window_opacity: DEFAULT_WINDOW_OPACITY,
            dock_opacity: DEFAULT_DOCK_OPACITY,
            theme: Theme::default(),
        }
    }
}

pub fn clamp_window_width(value: f64) -> f64 {
    value.clamp(MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH)
}

pub fn clamp_window_height(value: f64) -> f64 {
    value.clamp(MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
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
