//! Contract tests for containers (docs/contracts/containers.md).

use bright_tauri_lib::db::Database;
use bright_tauri_lib::models::{
    ContainerKindCategory, CreateContainerInput, StoryType, UpdateContainerInput,
};
use bright_tauri_lib::services::container_service;
use rusqlite::params;
use tempfile::TempDir;

fn setup_test_db() -> (Database, TempDir) {
    let temp_dir = TempDir::new().unwrap();
    let db_path = temp_dir.path().join("contract.db");
    let db = Database::new(db_path).unwrap();

    let conn = db.connection();
    let conn = conn.lock().unwrap();
    bright_tauri_lib::db::migrations::run_migrations(&conn).unwrap();
    drop(conn);

    db.execute(
        "INSERT INTO universes (id, name, description, created_at, updated_at, status)
         VALUES (?, ?, ?, ?, ?, ?)",
        params![
            "universe-1",
            "Harbor Towns",
            "Coastal stories",
            "2026-01-20T10:00:00Z",
            "2026-01-20T10:00:00Z",
            "active"
        ],
    )
    .unwrap();

    (db, temp_dir)
}

#[test]
fn container_kinds_001_definition_offers_exact_four_kinds() {
    let kinds = container_service::list_container_kinds();
    let ids: Vec<&str> = kinds.iter().map(|kind| kind.id.as_str()).collect();
    assert_eq!(ids, vec!["novel", "screenplay", "series", "collection"]);

    assert_eq!(kinds[0].category, ContainerKindCategory::Work);
    assert_eq!(kinds[0].part_story_type, Some(StoryType::Chapter));
    assert_eq!(kinds[1].category, ContainerKindCategory::Work);
    assert_eq!(kinds[1].part_story_type, Some(StoryType::Scene));
    assert_eq!(kinds[2].category, ContainerKindCategory::Grouping);
    assert_eq!(kinds[2].preferred_story_type, Some(StoryType::Episode));
    assert_eq!(kinds[2].preferred_container_kind.as_deref(), Some("novel"));
    assert_eq!(kinds[3].category, ContainerKindCategory::Grouping);
    assert_eq!(kinds[3].part_story_type, None);
}

#[test]
fn container_kinds_001_backend_accepts_only_defined_kinds_on_create_and_update() {
    let (db, _temp_dir) = setup_test_db();
    let defined_kinds = container_service::list_container_kinds();

    for kind in &defined_kinds {
        let created = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: kind.id.clone(),
                title: format!("My {}", kind.label),
                description: None,
                order: None,
            },
        );
        assert!(
            created.is_ok(),
            "defined kind '{}' must be accepted",
            kind.id
        );
    }

    for invalid_kind in ["book", "chapter", "container", ""] {
        let created = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: invalid_kind.to_string(),
                title: "Invalid".to_string(),
                description: None,
                order: None,
            },
        );
        assert!(
            created.is_err(),
            "undefined kind '{invalid_kind}' must be rejected on create"
        );
    }

    let container = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: None,
            container_type: "novel".to_string(),
            title: "Editable".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap();

    for kind in &defined_kinds {
        let updated = container_service::update_container(
            &db,
            &container.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some(kind.id.clone()),
                order: None,
            },
        );
        assert!(
            updated.is_ok(),
            "defined kind '{}' must be accepted on update",
            kind.id
        );
    }

    for invalid_kind in ["book", "chapter", ""] {
        let updated = container_service::update_container(
            &db,
            &container.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some(invalid_kind.to_string()),
                order: None,
            },
        );
        assert!(
            updated.is_err(),
            "undefined kind '{invalid_kind}' must be rejected on update"
        );
    }
}
