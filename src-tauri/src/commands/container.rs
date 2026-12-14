use crate::db::Database;
use crate::models::{
    CommandError, Container, ContainerChildren, ContainerKind, CreateContainerInput, StorySummary,
    UpdateContainerInput,
};
use crate::repositories::{ContainerRepository, StoryRepository};
use crate::services::container_service;
use tauri::State;

#[tauri::command]
pub fn list_container_kinds() -> Vec<ContainerKind> {
    container_service::list_container_kinds()
}

#[tauri::command]
pub fn create_container(
    db: State<Database>,
    input: CreateContainerInput,
) -> Result<Container, CommandError> {
    container_service::create_container(&db, input)
}

#[tauri::command]
pub fn get_container(db: State<Database>, id: String) -> Result<Container, String> {
    ContainerRepository::find_by_id(&db, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_containers(db: State<Database>, universe_id: String) -> Result<Vec<Container>, String> {
    ContainerRepository::list_by_universe(&db, &universe_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_container_children(
    db: State<Database>,
    container_id: String,
) -> Result<ContainerChildren, String> {
    // Get child containers
    let containers =
        ContainerRepository::list_children(&db, &container_id).map_err(|e| e.to_string())?;

    // Get stories in this container and convert to summaries
    let stories =
        StoryRepository::list_by_container(&db, &container_id).map_err(|e| e.to_string())?;
    let story_summaries: Vec<StorySummary> = stories.into_iter().map(StorySummary::from).collect();

    Ok(ContainerChildren {
        containers,
        stories: story_summaries,
    })
}

#[tauri::command]
pub fn update_container(
    db: State<Database>,
    id: String,
    input: UpdateContainerInput,
) -> Result<Container, CommandError> {
    container_service::update_container(&db, &id, input)
}

#[tauri::command]
pub fn delete_container(db: State<Database>, id: String) -> Result<Vec<String>, String> {
    // Delete the container and all its children (CASCADE handles stories)
    ContainerRepository::delete(&db, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reorder_container_children(
    db: State<Database>,
    parent_id: String,
    child_ids: Vec<String>,
) -> Result<(), String> {
    ContainerRepository::reorder_children(&db, &parent_id, child_ids).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;
    use tempfile::TempDir;

    fn setup_test_db() -> (Database, TempDir) {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("test.db");
        let db = Database::new(db_path).unwrap();

        let conn = db.connection();
        let conn = conn.lock().unwrap();
        crate::db::migrations::run_migrations(&conn).unwrap();
        drop(conn);

        db.execute(
            "INSERT INTO universes (id, name, description, created_at, updated_at, status)
             VALUES (?, ?, ?, ?, ?, ?)",
            params![
                "universe-1",
                "Test Universe",
                "Test",
                "2024-01-01T00:00:00Z",
                "2024-01-01T00:00:00Z",
                "active"
            ],
        )
        .unwrap();

        (db, temp_dir)
    }

    #[test]
    fn test_list_container_kinds_command() {
        let kinds = list_container_kinds();
        let ids: Vec<&str> = kinds.iter().map(|kind| kind.id.as_str()).collect();
        assert_eq!(ids, vec!["novel", "screenplay", "series", "collection"]);
    }

    #[test]
    fn test_empty_title_detection() {
        let (db, _temp_dir) = setup_test_db();
        let result = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: "novel".to_string(),
                title: "   ".to_string(),
                description: None,
                order: None,
            },
        );
        assert_eq!(
            result.unwrap_err(),
            CommandError::Refusal("Title cannot be empty".to_string())
        );
    }

    #[test]
    fn test_title_length_limit() {
        let (db, _temp_dir) = setup_test_db();
        let valid = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: "novel".to_string(),
                title: "a".repeat(255),
                description: None,
                order: None,
            },
        );
        assert!(valid.is_ok());

        let invalid = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: "novel".to_string(),
                title: "a".repeat(256),
                description: None,
                order: None,
            },
        );
        assert_eq!(
            invalid.unwrap_err(),
            CommandError::Refusal("Title too long (max 255 characters)".to_string())
        );
    }

    #[test]
    fn test_valid_container_types() {
        let (db, _temp_dir) = setup_test_db();

        for valid_kind in ["novel", "screenplay", "series", "collection"] {
            let result = container_service::create_container(
                &db,
                CreateContainerInput {
                    universe_id: "universe-1".to_string(),
                    parent_container_id: None,
                    container_type: valid_kind.to_string(),
                    title: format!("Test {valid_kind}"),
                    description: None,
                    order: None,
                },
            );
            assert!(
                result.is_ok(),
                "Expected kind '{valid_kind}' to be accepted"
            );
        }

        for invalid_kind in ["book", "chapter", "invalid", ""] {
            let result = container_service::create_container(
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
                result.is_err(),
                "Expected kind '{invalid_kind}' to be rejected"
            );
        }
    }
}
