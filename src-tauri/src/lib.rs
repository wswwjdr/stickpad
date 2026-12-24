mod backup;
mod config;
mod db;
mod dock;
#[cfg(windows)]
mod window_gesture;

use db::{AppState, Group, Note, NoteGroupScope};
use dock::DockViewState;
use serde::Deserialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WindowEvent,
};

/// 收起动画兜底超时（毫秒）：前端正常在约 180ms 内主动提交，此超时防止 WebView 节流时卡在隐藏态。
const COLLAPSE_FALLBACK_MS: u64 = 280;

/// 处理尚未取消的主窗口失焦。系统文件对话框会禁用父窗口，此时保留面板。
///
/// `window` 为主窗口，`state` 为应用状态，返回处理结果，失败时提供错误信息。
fn handle_pending_blur(window: &tauri::WebviewWindow, state: &AppState) -> Result<(), String> {
    if !state.dock_focus.lock().unwrap().take_blur()
        || !window.is_enabled().map_err(|e| e.to_string())?
    {
        return Ok(());
    }

    if let Some(token) = dock::begin_collapse(window, state)? {
        let app = window.app_handle().clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(COLLAPSE_FALLBACK_MS));
            let app_inner = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Some(win) = app_inner.get_webview_window("main") {
                    let st = win.state::<AppState>();
                    if let Err(error) = dock::commit_collapse(&win, &st, Some(token)) {
                        eprintln!("失焦收起兜底失败: {error}");
                    }
                }
            });
        });
    }
    Ok(())
}

/// 同步组字状态，组字结束后处理候选框显示期间发生的失焦。
///
/// `window` 为主窗口，`state` 为应用状态，`composing` 表示是否正在组字。
/// 返回同步结果，收起失败时提供错误信息。
#[tauri::command]
fn set_ime_composing(
    window: tauri::WebviewWindow,
    state: tauri::State<AppState>,
    composing: bool,
) -> Result<(), String> {
    state.dock_focus.lock().unwrap().composing = composing;
    if !composing {
        handle_pending_blur(&window, &state)?;
    }
    Ok(())
}

/// 记录主窗口焦点变化，失焦后恢复置顶并处理贴边面板；收起过渡中被重新点击时平滑还原展开态。
///
/// `app` 为应用句柄，`focused` 表示主窗口是否获得焦点。无返回值。
fn handle_window_focus(app: &tauri::AppHandle, focused: bool) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let cancelled_collapse = state.dock_focus.lock().unwrap().set_focused(focused);
    if focused {
        if cancelled_collapse {
            let app = app.clone();
            std::thread::spawn(move || {
                let app_inner = app.clone();
                let _ = app.run_on_main_thread(move || {
                    let Some(window) = app_inner.get_webview_window("main") else {
                        return;
                    };
                    let state = window.state::<AppState>();
                    if let Ok(layout) = db::get_layout(&state) {
                        let _ = window.emit("dock-state-changed", layout.view());
                    }
                });
            });
        }
        return;
    }

    // 离开窗口事件回调再调用窗口 API，避免同步修改窗口属性导致死锁。
    let app = app.clone();
    std::thread::spawn(move || {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let _ = window.set_always_on_top(true);
        let _ = app.run_on_main_thread(move || {
            let state = window.state::<AppState>();
            if let Err(error) = handle_pending_blur(&window, &state) {
                eprintln!("失焦收起失败: {error}");
            }
        });
    });
}

#[tauri::command]
fn list_notes(state: tauri::State<AppState>) -> Result<Vec<Note>, String> {
    db::list_notes(&state).map_err(|e| e.to_string())
}

#[tauri::command]
fn add_note(
    state: tauri::State<AppState>,
    content: String,
    remark: String,
    group_id: Option<i64>,
) -> Result<Note, String> {
    let content = content.trim();
    if content.is_empty() {
        return Err("内容不能为空".into());
    }
    let remark = remark.trim();
    db::add_note(&state, content, remark, group_id).map_err(|e| {
        if matches!(e, rusqlite::Error::QueryReturnedNoRows) {
            "分组不存在".into()
        } else {
            e.to_string()
        }
    })
}

#[tauri::command]
fn update_note(
    state: tauri::State<AppState>,
    id: i64,
    content: String,
    remark: String,
    is_sensitive: bool,
    group_id: Option<i64>,
) -> Result<Note, String> {
    let content = content.trim();
    if content.is_empty() {
        return Err("内容不能为空".into());
    }
    let remark = remark.trim();
    if db::note_with_content_exists(&state, content, Some(id)).map_err(|e| e.to_string())? {
        return Err("内容已存在".into());
    }
    db::update_note(&state, id, content, remark, is_sensitive, group_id).map_err(|e| {
        if matches!(e, rusqlite::Error::QueryReturnedNoRows) {
            "笔记或分组不存在".into()
        } else {
            e.to_string()
        }
    })
}

/// 将指定便贴原子地设置至同一分组；`None` 代表未分组。
#[tauri::command]
fn set_notes_group(
    state: tauri::State<AppState>,
    ids: Vec<i64>,
    group_id: Option<i64>,
) -> Result<Vec<Note>, String> {
    if ids.is_empty() {
        return Err("请先选择便贴".into());
    }
    db::set_notes_group(&state, &ids, group_id).map_err(|e| {
        if matches!(e, rusqlite::Error::QueryReturnedNoRows) {
            "笔记或分组不存在".into()
        } else {
            e.to_string()
        }
    })
}

#[tauri::command]
fn delete_note(state: tauri::State<AppState>, id: i64) -> Result<(), String> {
    db::delete_note(&state, id).map_err(|e| e.to_string())
}

#[tauri::command]
async fn copy_note(app: tauri::AppHandle, content: String) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard()
        .write_text(content)
        .map_err(|e| e.to_string())
}

/// 前端传入的排序过滤：省略/`"all"` = 全部；`"ungrouped"` = 未分组；数字 = 分组 id。
#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum GroupFilterArg {
    Name(String),
    GroupId(i64),
}

fn parse_group_scope(group_filter: Option<GroupFilterArg>) -> NoteGroupScope {
    match group_filter {
        None => NoteGroupScope::All,
        Some(GroupFilterArg::GroupId(id)) => NoteGroupScope::Group(id),
        Some(GroupFilterArg::Name(name)) if name == "ungrouped" => NoteGroupScope::Ungrouped,
        Some(GroupFilterArg::Name(_)) => NoteGroupScope::All,
    }
}

#[tauri::command]
fn move_note_up(
    state: tauri::State<AppState>,
    id: i64,
    group_filter: Option<GroupFilterArg>,
) -> Result<Vec<Note>, String> {
    db::move_note_up(&state, id, parse_group_scope(group_filter)).map_err(|e| e.to_string())
}

#[tauri::command]
fn move_note_down(
    state: tauri::State<AppState>,
    id: i64,
    group_filter: Option<GroupFilterArg>,
) -> Result<Vec<Note>, String> {
    db::move_note_down(&state, id, parse_group_scope(group_filter)).map_err(|e| e.to_string())
}

#[tauri::command]
fn move_note_to_position(
    state: tauri::State<AppState>,
    id: i64,
    position: i64,
    group_filter: Option<GroupFilterArg>,
) -> Result<Vec<Note>, String> {
    db::move_note_to_position(&state, id, position, parse_group_scope(group_filter))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_groups(state: tauri::State<AppState>) -> Result<Vec<Group>, String> {
    db::list_groups(&state).map_err(|e| e.to_string())
}

/// 将 rusqlite 错误映射为用户可读文案；唯一约束冲突单独提示。
fn map_group_write_error(e: rusqlite::Error, missing: &str) -> String {
    match &e {
        rusqlite::Error::QueryReturnedNoRows => missing.into(),
        rusqlite::Error::SqliteFailure(err, _)
            if err.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            "分组名称已存在".into()
        }
        _ => e.to_string(),
    }
}

/// 新建分组；名称 trim 后非空且唯一。
#[tauri::command]
fn add_group(state: tauri::State<AppState>, name: String) -> Result<Group, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("分组名称不能为空".into());
    }
    db::add_group(&state, name).map_err(|e| map_group_write_error(e, "分组不存在"))
}

/// 重命名分组；名称 trim 后非空且唯一。
#[tauri::command]
fn rename_group(
    state: tauri::State<AppState>,
    id: i64,
    name: String,
) -> Result<Group, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("分组名称不能为空".into());
    }
    db::rename_group(&state, id, name).map_err(|e| map_group_write_error(e, "分组不存在"))
}

/// 删除分组；所属笔记回退为无分组。
#[tauri::command]
fn delete_group(state: tauri::State<AppState>, id: i64) -> Result<(), String> {
    db::delete_group(&state, id).map_err(|e| {
        if matches!(e, rusqlite::Error::QueryReturnedNoRows) {
            "分组不存在".into()
        } else {
            e.to_string()
        }
    })
}

#[tauri::command]
fn get_config(state: tauri::State<AppState>) -> Result<config::AppConfig, String> {
    db::get_settings(&state).map_err(|e| e.to_string())
}

/// 将窗口与手柄透明度、主题及卡片分组展示开关保存到应用状态，返回校验后的外观配置或写入错误。
#[tauri::command]
fn save_settings(
    state: tauri::State<AppState>,
    window_opacity: f64,
    dock_opacity: f64,
    theme: config::Theme,
    show_group_badge: bool,
) -> Result<config::AppConfig, String> {
    let cfg = config::AppConfig {
        window_opacity: config::clamp_window_opacity(window_opacity),
        dock_opacity: config::clamp_window_opacity(dock_opacity),
        theme,
        show_group_badge,
    };
    db::save_settings(&state, &cfg).map_err(|e| e.to_string())?;
    Ok(cfg)
}

/// 将应用外观重置为默认值，返回默认配置或写入错误。
#[tauri::command]
fn reset_settings(state: tauri::State<AppState>) -> Result<config::AppConfig, String> {
    let cfg = config::AppConfig::default();
    db::save_settings(&state, &cfg).map_err(|e| e.to_string())?;
    Ok(cfg)
}

/// 从应用状态读取主窗口布局，返回前端吸附视图或查询错误。
#[tauri::command]
fn get_dock_state(state: tauri::State<AppState>) -> Result<DockViewState, String> {
    db::get_layout(&state)
        .map(|layout| layout.view())
        .map_err(|e| e.to_string())
}

/// 悬停时展开贴边面板，并向前端发布变更。
///
/// `window` 为主窗口，`state` 为应用状态。成功返回空值，失败返回错误信息。
#[tauri::command]
fn expand_dock(
    window: tauri::WebviewWindow,
    state: tauri::State<AppState>,
) -> Result<(), String> {
    if let Some(view) = dock::set_expanded(&window, &state, true)? {
        window.emit("dock-state-changed", view).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 前端滑回边缘动画结束后调用，原子收缩主窗口为贴边手柄。
///
/// `window` 为主窗口，`state` 为应用状态。成功返回空值，失败返回错误信息。
#[tauri::command]
fn finish_collapse_dock(
    window: tauri::WebviewWindow,
    state: tauri::State<AppState>,
) -> Result<(), String> {
    dock::commit_collapse(&window, &state, None)
}

/// 隐藏应用句柄对应的主窗口，记录托盘可见性，无返回值。
fn hide_main_window(app: &tauri::AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    if let Some(state) = app.try_state::<AppState>() {
        state.dock_focus.lock().unwrap().cancel_collapse();
        let _ = db::save_visibility(&state, false);
    }
    let _ = window.hide();
}

/// 显示并激活应用句柄对应的主窗口，记录可见性，无返回值。
fn show_main_window(app: &tauri::AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }
    let _ = window.show();
    let _ = window.set_focus();

    if let Some(state) = app.try_state::<AppState>() {
        let _ = db::save_visibility(&state, true);
    }
}

fn is_window_shown(window: &tauri::WebviewWindow) -> bool {
    window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
}

fn toggle_window(app: &tauri::AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    if is_window_shown(&window) {
        hide_main_window(app);
    } else {
        show_main_window(app);
    }
}

#[tauri::command]
fn hide_to_tray(app: tauri::AppHandle) {
    hide_main_window(&app);
}

#[tauri::command]
fn export_to_path(state: tauri::State<AppState>, path: String) -> Result<(), String> {
    backup::export_to_path(&state, &path)
}

/// 把路径指定的备份导入应用数据库，返回最新快照或错误。
#[tauri::command]
fn import_from_path(
    state: tauri::State<AppState>,
    path: String,
) -> Result<backup::ImportSnapshot, String> {
    backup::import_from_path(&state, &path)
}

/// 初始化数据库、窗口手势与托盘并启动桌面应用，无参数和返回值。
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = config::data_dir()?;
            std::fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
            let db_path = data_dir.join("stickpad.db");
            let app_state = AppState::new(db_path).map_err(|e| e.to_string())?;

            app.manage(app_state);
            let window = app.get_webview_window("main").ok_or("找不到主窗口")?;
            dock::restore_on_startup(&window, &app.state::<AppState>())?;
            #[cfg(windows)]
            window_gesture::install(&window)?;

            let show_item = MenuItem::with_id(app, "show", "显示 / 隐藏", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let icon = app
                .default_window_icon()
                .cloned()
                .ok_or_else(|| "缺少应用图标".to_string())?;

            TrayIconBuilder::new()
                .icon(icon)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => toggle_window(app),
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_window(tray.app_handle());
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label().to_string();
            if label != "main" {
                return;
            }

            match event {
                WindowEvent::Focused(focused) => {
                    handle_window_focus(window.app_handle(), *focused);
                }
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    hide_main_window(window.app_handle());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_notes,
            add_note,
            set_notes_group,
            delete_note,
            update_note,
            copy_note,
            move_note_up,
            move_note_down,
            move_note_to_position,
            list_groups,
            add_group,
            rename_group,
            delete_group,
            get_config,
            save_settings,
            reset_settings,
            hide_to_tray,
            get_dock_state,
            expand_dock,
            finish_collapse_dock,
            set_ime_composing,
            export_to_path,
            import_from_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
