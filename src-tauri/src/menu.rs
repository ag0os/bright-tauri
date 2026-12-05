//! The macOS app menu. Its built-in Quit terminates the app without a close request,
//! which would skip the editor's save on close. Here Quit is a custom item that closes
//! the main window instead, so the close request (and the save) runs first
//! (docs/contracts/story-editor.md, EDITOR-003).

use tauri::menu::{Menu, MenuItem, MenuItemKind};
use tauri::{AppHandle, Runtime};

pub const QUIT_MENU_ID: &str = "bright-quit";

/// What a menu event asks the app to do.
#[derive(Debug, PartialEq, Eq)]
pub enum MenuAction<W> {
    /// Close this window; its close request saves the editor's text first.
    CloseWindow(W),
    /// No main window is open: exit the app.
    Exit,
    /// Not the Quit item; predefined items handle themselves.
    Ignore,
}

pub fn menu_action<W>(menu_id: &str, main_window: Option<W>) -> MenuAction<W> {
    if menu_id != QUIT_MENU_ID {
        return MenuAction::Ignore;
    }
    match main_window {
        Some(window) => MenuAction::CloseWindow(window),
        None => MenuAction::Exit,
    }
}

/// Tauri's default menu, with the app submenu's predefined Quit (its last item)
/// replaced by the custom Quit item. Everything else stays as Tauri builds it.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn app_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(app_submenu)) = menu.items()?.into_iter().next() {
        if let Some(predefined_quit) = app_submenu.items()?.pop() {
            app_submenu.remove(&predefined_quit)?;
        }
        let quit = MenuItem::with_id(
            app,
            QUIT_MENU_ID,
            format!("Quit {}", app.package_info().name),
            true,
            Some("CmdOrCtrl+Q"),
        )?;
        app_submenu.append(&quit)?;
    }
    Ok(menu)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quit_closes_the_main_window() {
        assert_eq!(
            menu_action(QUIT_MENU_ID, Some("main")),
            MenuAction::CloseWindow("main")
        );
    }

    #[test]
    fn quit_exits_when_no_main_window_is_open() {
        assert_eq!(menu_action::<&str>(QUIT_MENU_ID, None), MenuAction::Exit);
    }

    #[test]
    fn other_menu_items_are_ignored() {
        assert_eq!(menu_action("copy", Some("main")), MenuAction::Ignore);
        assert_eq!(menu_action::<&str>("copy", None), MenuAction::Ignore);
    }
}
