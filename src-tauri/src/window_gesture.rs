//! Windows 原生移动与缩放共享一个消息循环，松手时只结算一次。
use crate::dock::{finish_gesture, Gesture};
use std::cell::Cell;
use tauri::WebviewWindow;
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{WM_EXITSIZEMOVE, WM_MOVING, WM_NCDESTROY, WM_SIZING},
    },
};

struct Listener {
    window: WebviewWindow,
    gesture: Cell<Option<Gesture>>,
}

/// 在主线程为指定窗口安装一次手势监听，返回安装结果。
pub fn install(window: &WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    let listener = Box::new(Listener {
        window: window.clone(),
        gesture: Cell::new(None),
    });
    let data = Box::into_raw(listener);
    // SAFETY: 安装和消息分发都在窗口所属线程。成功后由 WM_NCDESTROY 释放数据。
    unsafe {
        if SetWindowSubclass(hwnd.0, Some(on_message), 1, data as usize) == 0 {
            drop(Box::from_raw(data));
            return Err("无法监听主窗口拖动".into());
        }
    }
    Ok(())
}

/// 接收系统传入的窗口、消息、两个消息参数、子类 ID 和监听器指针，返回原窗口过程的处理结果。
unsafe extern "system" fn on_message(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    id: usize,
    data: usize,
) -> LRESULT {
    // SAFETY: data 来自 install，只在窗口销毁前访问。调用其他窗口过程前结束借用，允许消息重入。
    let listener = data as *mut Listener;
    let mut pending = None;
    match message {
        WM_MOVING => (*listener).gesture.set(Some(Gesture::Move)),
        WM_SIZING => (*listener).gesture.set(Some(Gesture::Resize)),
        WM_EXITSIZEMOVE => {
            if let Some(gesture) = (*listener).gesture.take() {
                pending = Some(((*listener).window.clone(), gesture));
            }
        }
        WM_NCDESTROY => {
            RemoveWindowSubclass(hwnd, Some(on_message), id);
            drop(Box::from_raw(listener));
        }
        _ => {}
    }
    let result = DefSubclassProc(hwnd, message, wparam, lparam);
    if let Some((window, gesture)) = pending {
        if let Err(error) = finish_gesture(&window, gesture) {
            eprintln!("保存窗口布局失败: {error}");
        }
    }
    result
}
