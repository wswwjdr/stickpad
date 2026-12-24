use crate::{
    config,
    db::{self, AppState},
};
use serde::Serialize;
use tauri::{Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

const DOCK_ICON_ALONG: f64 = 72.0;
const DOCK_ICON_CROSS: f64 = 18.0;
/// 浮动态触发吸附的逻辑像素阈值：仅在窗口真正贴近边缘时吸附，避免留白停靠被误吸走。
const SNAP_ENTER_THRESHOLD_LOGICAL: f64 = 12.0;
/// 已吸附态脱离边缘的逻辑像素阈值：略大于进入阈值以形成滞回，沿边微调不误脱离。
const SNAP_LEAVE_THRESHOLD_LOGICAL: f64 = 28.0;

/// 协调主窗口焦点、输入法组字与贴边收起动画，避免误收起或动画竞态。
#[derive(Default)]
pub struct DockFocus {
    pub composing: bool,
    blur_pending: bool,
    collapsing: bool,
    collapse_token: u64,
}

impl DockFocus {
    /// 根据主窗口是否获得焦点（`focused`）更新待处理状态；若打断了正在进行的收起动画则返回 true。
    pub fn set_focused(&mut self, focused: bool) -> bool {
        self.blur_pending = !focused;
        if focused && self.collapsing {
            self.collapsing = false;
            self.collapse_token = self.collapse_token.wrapping_add(1);
            return true;
        }
        false
    }

    /// 组字期间保留失焦事件，返回本次是否应处理该事件。
    pub fn take_blur(&mut self) -> bool {
        !self.composing && std::mem::take(&mut self.blur_pending)
    }

    /// 标记开始执行贴边收起动画并返回本轮唯一令牌，供兜底定时器与前端完成回调核对。
    pub fn begin_collapse(&mut self) -> u64 {
        self.collapsing = true;
        self.collapse_token = self.collapse_token.wrapping_add(1);
        self.collapse_token
    }

    /// 取消尚未落地的贴边收起动画并失效旧令牌。
    pub fn cancel_collapse(&mut self) {
        if self.collapsing {
            self.collapsing = false;
            self.collapse_token = self.collapse_token.wrapping_add(1);
        }
    }

    /// 消费正在进行的收起动画状态；传入令牌不匹配或已取消时返回 false。
    pub fn finish_collapse(&mut self, expected_token: Option<u64>) -> bool {
        if !self.collapsing {
            return false;
        }
        if let Some(token) = expected_token {
            if token != self.collapse_token {
                return false;
            }
        }
        self.collapsing = false;
        self.collapse_token = self.collapse_token.wrapping_add(1);
        true
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SnapEdge {
    None,
    Top,
    Left,
    Right,
}

impl SnapEdge {
    /// 从数据库标识解析吸附边，未识别时返回浮动态。
    pub fn from_db(value: &str) -> Self {
        match value {
            "top" => SnapEdge::Top,
            "left" => SnapEdge::Left,
            "right" => SnapEdge::Right,
            _ => SnapEdge::None,
        }
    }

    /// 返回当前吸附边对应的数据库标识。
    pub fn as_db(self) -> &'static str {
        match self {
            SnapEdge::None => "none",
            SnapEdge::Top => "top",
            SnapEdge::Left => "left",
            SnapEdge::Right => "right",
        }
    }
}

/// 位置使用屏幕物理像素，尺寸始终是完整面板的逻辑像素，手柄不参与持久化。
#[derive(Debug, Clone, PartialEq)]
pub struct WindowLayout {
    pub position: PhysicalPosition<i32>,
    pub size: LogicalSize<f64>,
    pub visible: bool,
    pub edge: SnapEdge,
    pub anchor: f64,
    pub expanded: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DockViewState {
    pub mode: &'static str,
    pub edge: Option<SnapEdge>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Gesture {
    Move,
    Resize,
}

#[derive(Clone, Copy)]
struct Bounds {
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
}

impl Bounds {
    /// 读取指定窗口所在显示器的物理工作区，返回边界或查询错误。
    fn work_area(window: &WebviewWindow) -> Result<Self, String> {
        let monitor = window
            .current_monitor()
            .map_err(|e| e.to_string())?
            .ok_or("无法获取显示器")?;
        let area = monitor.work_area();
        Ok(Self {
            position: area.position,
            size: area.size,
        })
    }

    /// 计算窗口相对工作区左上角的偏移，返回横纵物理像素。
    fn offsets(&self, area: &Self) -> (f64, f64) {
        (
            f64::from(self.position.x) - f64::from(area.position.x),
            f64::from(self.position.y) - f64::from(area.position.y),
        )
    }

    /// 返回当前窗口在指定工作区内距吸附边的有符号距离，负值表示越界。
    fn distance(&self, edge: SnapEdge, area: &Self) -> f64 {
        let (x, y) = self.offsets(area);
        match edge {
            SnapEdge::Top => y,
            SnapEdge::Left => x,
            SnapEdge::Right => f64::from(area.size.width) - x - f64::from(self.size.width),
            SnapEdge::None => f64::INFINITY,
        }
    }

    /// 从工作区的上、左、右边缘中返回给定物理像素阈值内最近的一条，无匹配时返回 None 边。
    fn nearest_edge(&self, area: &Self, threshold: f64) -> SnapEdge {
        [SnapEdge::Top, SnapEdge::Left, SnapEdge::Right]
            .into_iter()
            .filter(|&edge| self.distance(edge, area) <= threshold)
            .min_by(|&a, &b| self.distance(a, area).total_cmp(&self.distance(b, area)))
            .unwrap_or(SnapEdge::None)
    }

    /// 按指定吸附边求窗口中心相对工作区起点的距离，返回物理像素。
    fn anchor(&self, edge: SnapEdge, area: &Self) -> f64 {
        let (x, y) = self.offsets(area);
        if edge == SnapEdge::Top {
            x + f64::from(self.size.width) / 2.0
        } else {
            y + f64::from(self.size.height) / 2.0
        }
    }

    /// 根据吸附边、中心锚点和目标物理尺寸返回工作区内的窗口左上角。
    fn dock_position(
        &self,
        edge: SnapEdge,
        anchor: f64,
        size: PhysicalSize<u32>,
    ) -> PhysicalPosition<i32> {
        // 高 DPI 或小屏幕下，面板可能比工作区大，至少保留标题栏可见。
        let max_x = f64::from(self.size.width.saturating_sub(size.width));
        let max_y = f64::from(self.size.height.saturating_sub(size.height));
        let (x, y) = match edge {
            SnapEdge::Top => (
                (anchor - f64::from(size.width) / 2.0).clamp(0.0, max_x),
                0.0,
            ),
            SnapEdge::Left | SnapEdge::Right => (
                if edge == SnapEdge::Right { max_x } else { 0.0 },
                (anchor - f64::from(size.height) / 2.0).clamp(0.0, max_y),
            ),
            SnapEdge::None => (0.0, 0.0),
        };
        PhysicalPosition::new(
            self.position.x + x.round() as i32,
            self.position.y + y.round() as i32,
        )
    }
}

/// 在 Windows 下通过单次 SetWindowPos 原子更新窗口位置与物理尺寸，消除展开/收起时的两段式闪跳。
#[cfg(windows)]
fn apply_window_bounds(
    window: &WebviewWindow,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
) -> Result<(), String> {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER,
    };
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    // SAFETY: 在主线程调用，仅同步更新当前窗口矩形，不改 Z-order 且不抢焦点。
    let ok = unsafe {
        SetWindowPos(
            hwnd.0,
            std::ptr::null_mut(),
            position.x,
            position.y,
            size.width as i32,
            size.height as i32,
            SWP_NOZORDER | SWP_NOACTIVATE,
        )
    };
    if ok == 0 {
        return Err("更新窗口位置与尺寸失败".into());
    }
    Ok(())
}

/// 非 Windows 平台回退为分别设置尺寸和位置。
#[cfg(not(windows))]
fn apply_window_bounds(
    window: &WebviewWindow,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
) -> Result<(), String> {
    window.set_size(size).map_err(|e| e.to_string())?;
    window.set_position(position).map_err(|e| e.to_string())
}

impl WindowLayout {
    /// 返回当前布局是否显示为固定尺寸的贴边手柄。
    fn collapsed(&self) -> bool {
        self.edge != SnapEdge::None && !self.expanded
    }

    /// 返回当前布局对应的前端显示模式及吸附边。
    pub fn view(&self) -> DockViewState {
        let mode = if self.edge == SnapEdge::None {
            "normal"
        } else if self.expanded {
            "expanded"
        } else {
            "docked"
        };
        DockViewState {
            mode,
            edge: (self.edge != SnapEdge::None).then_some(self.edge),
        }
    }

    /// 返回当前模式应显示的逻辑尺寸，贴边手柄按边缘方向旋转。
    fn display_size(&self) -> LogicalSize<f64> {
        if !self.collapsed() {
            self.size
        } else if self.edge == SnapEdge::Top {
            LogicalSize::new(DOCK_ICON_ALONG, DOCK_ICON_CROSS)
        } else {
            LogicalSize::new(DOCK_ICON_CROSS, DOCK_ICON_ALONG)
        }
    }

    /// 根据手势、最终物理边界、工作区和显示缩放比更新布局，无返回值。
    fn finish(&mut self, gesture: Gesture, bounds: Bounds, area: &Bounds, scale: f64) {
        match gesture {
            Gesture::Resize => {
                if self.collapsed() {
                    return;
                }
                // 从上边或左边缩放也会移动原点，只有移动手势才允许改变吸附边。
                let size = bounds.size.to_logical::<f64>(scale);
                self.size = config::panel_size(size.width, size.height);
            }
            Gesture::Move => {
                let enter_threshold = SNAP_ENTER_THRESHOLD_LOGICAL * scale;
                let leave_threshold = SNAP_LEAVE_THRESHOLD_LOGICAL * scale;
                if self.edge == SnapEdge::None {
                    self.edge = bounds.nearest_edge(area, enter_threshold);
                } else if bounds.distance(self.edge, area) > leave_threshold {
                    self.edge = bounds.nearest_edge(area, enter_threshold);
                    self.expanded = false;
                }
            }
        }

        if self.edge == SnapEdge::None {
            self.position = bounds.position;
            self.anchor = 0.0;
        } else {
            self.anchor = bounds.anchor(self.edge, area);
        }
    }

    /// 将布局应用到主窗口。首次恢复或切换手柄时重设原生缩放约束，返回应用结果。
    fn apply(&self, window: &WebviewWindow, update_constraints: bool) -> Result<(), String> {
        if update_constraints {
            let constraints = if self.collapsed() {
                tauri::WindowSizeConstraints::default()
            } else {
                config::panel_constraints()
            };
            window
                .set_size_constraints(constraints)
                .map_err(|e| e.to_string())?;
            window
                .set_resizable(!self.collapsed())
                .map_err(|e| e.to_string())?;
        }

        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let size = self.display_size();
        let physical_size = size.to_physical::<u32>(scale);
        let position = if self.edge == SnapEdge::None {
            self.position
        } else {
            Bounds::work_area(window)?.dock_position(self.edge, self.anchor, physical_size)
        };
        apply_window_bounds(window, position, physical_size)
    }
}

/// 按数据库布局恢复指定主窗口的尺寸、位置及可见性，返回初始化结果。
pub fn restore_on_startup(window: &WebviewWindow, state: &AppState) -> Result<(), String> {
    let layout = db::get_layout(state).map_err(|e| e.to_string())?;
    layout.apply(window, true)?;
    if layout.visible {
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 结算主窗口的一次原生移动或缩放，返回布局保存和视图同步结果。
pub fn finish_gesture(window: &WebviewWindow, gesture: Gesture) -> Result<(), String> {
    let state = window.state::<AppState>();
    state.dock_focus.lock().unwrap().cancel_collapse();
    let mut layout = db::get_layout(&state).map_err(|e| e.to_string())?;
    let before = layout.clone();
    let bounds = Bounds {
        position: window.outer_position().map_err(|e| e.to_string())?,
        size: window.inner_size().map_err(|e| e.to_string())?,
    };
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    layout.finish(gesture, bounds, &Bounds::work_area(window)?, scale);

    // 浮动面板已由系统调整完毕。贴边时对齐锚点，脱离手柄时恢复面板尺寸。
    if layout.edge != SnapEdge::None || before.collapsed() {
        layout.apply(window, before.collapsed() != layout.collapsed())?;
    }
    if layout != before {
        db::save_layout(&state, &layout).map_err(|e| e.to_string())?;
        if layout.edge != before.edge {
            window
                .emit("dock-state-changed", layout.view())
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// 在贴边手柄与展开面板间切换。
///
/// `window` 为主窗口，`state` 为应用状态，`expanded` 表示是否展开。
/// 返回实际发生变化的新视图，浮动窗口或重复请求返回 None，操作失败返回错误。
pub fn set_expanded(
    window: &WebviewWindow,
    state: &AppState,
    expanded: bool,
) -> Result<Option<DockViewState>, String> {
    state.dock_focus.lock().unwrap().cancel_collapse();
    let mut layout = db::get_layout(state).map_err(|e| e.to_string())?;
    if layout.edge == SnapEdge::None || layout.expanded == expanded {
        return Ok(None);
    }
    if expanded {
        // 悬停本身不会激活窗口，主动获取焦点才能收到后续失焦事件。
        window.set_focus().map_err(|e| e.to_string())?;
    }
    layout.expanded = expanded;
    layout.apply(window, true)?;
    db::save_layout(state, &layout).map_err(|e| e.to_string())?;
    Ok(Some(layout.view()))
}

/// 发起贴边面板收起过渡：先通知前端播放滑回边缘动画，保持窗口尺寸不变直至动画收尾。
///
/// `window` 为主窗口，`state` 为应用状态。若当前为已展开的贴边面板，返回本轮过渡令牌。
pub fn begin_collapse(window: &WebviewWindow, state: &AppState) -> Result<Option<u64>, String> {
    let layout = db::get_layout(state).map_err(|e| e.to_string())?;
    if layout.edge == SnapEdge::None || !layout.expanded {
        return Ok(None);
    }
    let token = state.dock_focus.lock().unwrap().begin_collapse();
    window
        .emit(
            "dock-state-changed",
            DockViewState {
                mode: "collapsing",
                edge: Some(layout.edge),
            },
        )
        .map_err(|e| e.to_string())?;
    Ok(Some(token))
}

/// 落地已发起的贴边收起动画：原子收缩窗口为贴边手柄并同步视图状态。
///
/// `window` 为主窗口，`state` 为应用状态，`expected_token` 为兜底定时器携带的令牌（前端回调传 None）。
pub fn commit_collapse(
    window: &WebviewWindow,
    state: &AppState,
    expected_token: Option<u64>,
) -> Result<(), String> {
    if !state
        .dock_focus
        .lock()
        .unwrap()
        .finish_collapse(expected_token)
    {
        return Ok(());
    }
    if let Some(view) = set_expanded(window, state, false)? {
        window
            .emit("dock-state-changed", view)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 以指定物理坐标和宽高构造测试矩形，返回窗口或显示器边界。
    fn bounds(x: i32, y: i32, width: u32, height: u32) -> Bounds {
        Bounds {
            position: PhysicalPosition::new(x, y),
            size: PhysicalSize::new(width, height),
        }
    }

    /// 构造浮动态测试布局，无参数，返回完整的窗口布局。
    fn floating() -> WindowLayout {
        WindowLayout {
            position: PhysicalPosition::new(100, 100),
            size: LogicalSize::new(384.0, 540.0),
            visible: true,
            edge: SnapEdge::None,
            anchor: 0.0,
            expanded: false,
        }
    }

    /// 验证拖左上角只改变尺寸与原点，随后拖标题栏才触发吸附。无参数和返回值。
    #[test]
    fn resize_near_edge_does_not_dock() {
        let mut layout = floating();
        let area = bounds(-1920, 0, 1920, 1080);
        let panel = bounds(-1910, 24, 551, 725);
        layout.finish(Gesture::Resize, panel, &area, 1.25);
        assert_eq!(layout.edge, SnapEdge::None);
        assert_eq!(layout.position, panel.position);
        assert_eq!(layout.size, LogicalSize::new(440.8, 580.0));
        layout.finish(Gesture::Move, panel, &area, 1.25);
        assert_eq!(layout.edge, SnapEdge::Left);
        assert_eq!(layout.display_size(), LogicalSize::new(18.0, 72.0));
    }

    /// 验证贴边面板缩放后仍对齐原边，收起、移动手柄、脱离时保留面板尺寸。无参数和返回值。
    #[test]
    fn expanded_resize_tracks_anchor_and_preserves_size_when_collapsed() {
        let area = bounds(0, 0, 1920, 1080);
        let mut layout = WindowLayout {
            edge: SnapEdge::Right,
            expanded: true,
            ..floating()
        };
        let panel = bounds(1520, 120, 400, 600);
        layout.finish(Gesture::Resize, panel, &area, 1.0);
        assert_eq!(layout.anchor, 420.0);
        assert_eq!(
            area.dock_position(layout.edge, layout.anchor, panel.size),
            panel.position
        );

        layout.expanded = false;
        let handle = bounds(1902, 300, 18, 72);
        layout.finish(Gesture::Resize, handle, &area, 1.0);
        layout.finish(Gesture::Move, handle, &area, 1.0);
        assert_eq!(layout.anchor, 336.0);
        layout.finish(Gesture::Move, bounds(700, 300, 18, 72), &area, 1.0);
        assert_eq!(layout.edge, SnapEdge::None);
        assert_eq!(layout.display_size(), LogicalSize::new(400.0, 600.0));
    }

    /// 验证尺寸受限且小屏幕展开时保留可见的标题栏。无参数和返回值。
    #[test]
    fn panel_bounds_and_small_work_area_are_safe() {
        assert_eq!(
            config::panel_size(1.0, 900.0),
            LogicalSize::new(300.0, 860.0)
        );
        assert_eq!(
            config::panel_size(900.0, 1.0),
            LogicalSize::new(640.0, 380.0)
        );
        let area = bounds(0, 40, 800, 600);
        let size = PhysicalSize::new(960, 1290);
        for edge in [SnapEdge::Top, SnapEdge::Right, SnapEdge::Left] {
            assert_eq!(area.dock_position(edge, 250.0, size), area.position);
        }
    }

    /// 验证一次失焦只处理一次，重新激活会取消待处理的失焦。无参数和返回值。
    #[test]
    fn blur_is_consumed_once_and_cancelled_on_refocus() {
        let mut focus = DockFocus::default();
        assert!(!focus.take_blur());
        focus.set_focused(false);
        assert!(focus.take_blur());
        assert!(!focus.take_blur());
        focus.set_focused(false);
        focus.set_focused(true);
        assert!(!focus.take_blur());
    }

    /// 验证组字结束仅处理仍然有效的失焦。无参数和返回值。
    #[test]
    fn composition_defers_blur_until_finished() {
        let mut focus = DockFocus::default();
        for refocused in [true, false] {
            focus.composing = true;
            focus.set_focused(false);
            assert!(!focus.take_blur());
            if refocused {
                focus.set_focused(true);
            }
            focus.composing = false;
            assert_eq!(focus.take_blur(), !refocused);
        }
    }

    /// 验证进入/脱离吸附阈值按 DPI 缩放且具备滞回：留有明显间隙时不误吸，贴边后才吸附，跨边拖动可直接切换吸附边。
    #[test]
    fn snap_thresholds_scale_with_dpi_and_use_hysteresis() {
        let area = bounds(0, 0, 1920, 1080);

        // 100% DPI 下距顶部 30px（留白停靠）不应吸附
        let mut layout = floating();
        layout.finish(Gesture::Move, bounds(400, 30, 384, 540), &area, 1.0);
        assert_eq!(layout.edge, SnapEdge::None);

        // 150% DPI 下距顶部 18px（= 12 逻辑 px）应触发顶部吸附
        layout.finish(Gesture::Move, bounds(400, 18, 576, 810), &area, 1.5);
        assert_eq!(layout.edge, SnapEdge::Top);

        // 已吸附顶部时向下轻抖 24px（<= 28 逻辑 px）不脱离
        let mut top_docked = WindowLayout {
            edge: SnapEdge::Top,
            expanded: false,
            ..floating()
        };
        top_docked.finish(Gesture::Move, bounds(500, 24, 72, 18), &area, 1.0);
        assert_eq!(top_docked.edge, SnapEdge::Top);

        // 向下拖离超过 28 逻辑 px 恢复浮动
        top_docked.finish(Gesture::Move, bounds(500, 35, 72, 18), &area, 1.0);
        assert_eq!(top_docked.edge, SnapEdge::None);

        // 从顶部直接拖至右侧贴边时直接切到右侧吸附
        let mut cross_edge = WindowLayout {
            edge: SnapEdge::Top,
            expanded: true,
            ..floating()
        };
        cross_edge.finish(Gesture::Move, bounds(1530, 200, 384, 540), &area, 1.0);
        assert_eq!(cross_edge.edge, SnapEdge::Right);
        assert!(!cross_edge.expanded);
    }

    /// 验证收起过渡令牌只能消费一次，且重新聚焦会中断收起并使旧令牌失效。
    #[test]
    fn collapse_token_is_single_use_and_cancelled_on_refocus() {
        let mut focus = DockFocus::default();
        let token1 = focus.begin_collapse();
        assert!(focus.finish_collapse(Some(token1)));
        assert!(!focus.finish_collapse(Some(token1)));
        assert!(!focus.finish_collapse(None));

        let token2 = focus.begin_collapse();
        assert!(focus.set_focused(true));
        assert!(!focus.set_focused(true));
        assert!(!focus.finish_collapse(Some(token2)));
        assert!(!focus.finish_collapse(None));
    }
}
