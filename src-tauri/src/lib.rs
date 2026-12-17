mod commands;
mod db;
mod menu;
mod models;
mod repositories;
mod services;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // macOS Quit must close the window through its close request (menu.rs).
    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu::app_menu);
    builder
        .plugin(tauri_plugin_opener::init())
        .on_menu_event(|app, event| {
            match menu::menu_action(event.id().as_ref(), app.get_webview_window("main")) {
                menu::MenuAction::CloseWindow(window) => {
                    // If the close cannot start, quit anyway rather than ignore Quit.
                    if window.close().is_err() {
                        app.exit(0);
                    }
                }
                menu::MenuAction::Exit => app.exit(0),
                menu::MenuAction::Ignore => {}
            }
        })
        .setup(|app| {
            // Get app data directory
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to get app data directory");

            // Ensure the app data directory exists
            std::fs::create_dir_all(&app_data_dir).expect("Failed to create app data directory");

            // Create database path
            let db_path = app_data_dir.join("bright.db");

            // Initialize database
            let database =
                db::Database::new(db_path).expect("Failed to create database connection");

            // Run migrations
            let conn = database.connection();
            let conn = conn.lock().unwrap();
            db::migrations::run_migrations(&conn).expect("Failed to run migrations");
            drop(conn);

            // Store database in app state
            app.manage(database);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Universe commands
            commands::create_universe,
            commands::get_universe,
            commands::list_universes,
            commands::update_universe,
            commands::delete_universe,
            // Container commands
            commands::create_container,
            commands::get_container,
            commands::list_containers,
            commands::list_container_children,
            commands::update_container,
            commands::delete_container,
            commands::reorder_container_children,
            // Story commands
            commands::create_story,
            commands::get_story,
            commands::list_stories_by_universe,
            commands::list_story_variations,
            commands::update_story,
            commands::delete_story,
            // Element commands
            commands::create_element,
            commands::get_element,
            commands::list_elements_by_universe,
            commands::list_elements_by_type,
            commands::get_related_elements,
            commands::update_element,
            commands::delete_element,
            // Snapshot commands (DBV)
            commands::create_story_snapshot,
            commands::list_story_snapshots,
            commands::update_snapshot_content,
            commands::switch_story_snapshot,
            commands::cleanup_old_snapshots,
            // Version commands (DBV)
            commands::create_story_version,
            commands::list_story_versions,
            commands::rename_story_version,
            commands::delete_story_version,
            commands::switch_story_version,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
