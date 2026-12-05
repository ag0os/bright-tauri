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

/// Whether a predefined item's label is the app menu's Quit: on macOS muda labels it
/// "Quit <app name>", trimmed, so "Quit" alone when the name is empty.
pub fn is_quit_label(label: &str) -> bool {
    label == "Quit" || label.starts_with("Quit ")
}

/// Tauri's default menu, with the app submenu's predefined Quit (its last item)
/// replaced by the custom Quit item. Everything else stays as Tauri builds it. If the
/// last item is not the predefined Quit (a Tauri change), the default menu is kept
/// unchanged: Cmd+Q then quits without saving first, rather than leaving a broken menu.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn app_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(app_submenu)) = menu.items()?.into_iter().next() {
        if let Some(MenuItemKind::Predefined(last)) = app_submenu.items()?.pop() {
            if is_quit_label(&last.text()?) {
                app_submenu.remove(&last)?;
                let quit = MenuItem::with_id(
                    app,
                    QUIT_MENU_ID,
                    format!("Quit {}", app.package_info().name),
                    true,
                    Some("CmdOrCtrl+Q"),
                )?;
                app_submenu.append(&quit)?;
                return Ok(menu);
            }
        }
    }
    eprintln!("Bright: the default app menu has no Quit where expected; keeping it unchanged, so Cmd+Q quits without saving first");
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
    fn the_predefined_quit_is_recognised_by_its_label() {
        // On macOS muda labels it "Quit <app name>", or "Quit" when the name is empty
        assert!(is_quit_label("Quit bright-tauri"));
        assert!(is_quit_label("Quit"));
    }

    #[test]
    fn other_app_menu_items_are_not_taken_for_quit() {
        assert!(!is_quit_label("Hide Others"));
        assert!(!is_quit_label("About bright-tauri"));
        assert!(!is_quit_label(""));
    }

    #[test]
    fn items_that_only_mention_quit_are_not_taken_for_it() {
        assert!(!is_quit_label("About Quit Tracker"));
        assert!(!is_quit_label("Hide Quit Tracker"));
        assert!(!is_quit_label("Quitter"));
    }

    #[test]
    fn other_menu_items_are_ignored() {
        assert_eq!(menu_action("copy", Some("main")), MenuAction::Ignore);
        assert_eq!(menu_action::<&str>("copy", None), MenuAction::Ignore);
    }
}
