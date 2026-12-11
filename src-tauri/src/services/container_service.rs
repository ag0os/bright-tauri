use crate::db::Database;
use crate::models::{
    container_kinds, find_container_kind, valid_container_kind_list, Container, ContainerKind,
    CreateContainerInput, UpdateContainerInput,
};
use crate::repositories::ContainerRepository;

/// Return all container kind definitions from the single bundled source.
pub fn list_container_kinds() -> Vec<ContainerKind> {
    container_kinds().to_vec()
}

fn validate_container_kind(kind: &str) -> Result<(), String> {
    if find_container_kind(kind).is_none() {
        return Err(format!(
            "Invalid container type: {kind}. Must be one of: {}",
            valid_container_kind_list()
        ));
    }
    Ok(())
}

/// Validate inputs and create a container.
pub fn create_container(db: &Database, input: CreateContainerInput) -> Result<Container, String> {
    let trimmed_title = input.title.trim();
    if trimmed_title.is_empty() {
        return Err("Title cannot be empty".to_string());
    }
    if input.title.len() > 255 {
        return Err("Title too long (max 255 characters)".to_string());
    }

    validate_container_kind(&input.container_type)?;

    ContainerRepository::create(
        db,
        input.universe_id,
        input.parent_container_id,
        input.container_type,
        input.title,
        input.description,
        input.order.unwrap_or(0),
    )
    .map_err(|e| e.to_string())
}

/// Validate inputs and update a container.
pub fn update_container(
    db: &Database,
    id: &str,
    input: UpdateContainerInput,
) -> Result<Container, String> {
    if let Some(ref container_type) = input.container_type {
        validate_container_kind(container_type)?;
    }

    ContainerRepository::update(
        db,
        id,
        input.title,
        input.description,
        input.container_type,
        input.order,
    )
    .map_err(|e| e.to_string())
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

    fn make_create_input(kind: &str, title: &str) -> CreateContainerInput {
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: None,
            container_type: kind.to_string(),
            title: title.to_string(),
            description: None,
            order: None,
        }
    }

    #[test]
    fn test_list_container_kinds_returns_all_defined_kinds() {
        let kinds = list_container_kinds();
        let ids: Vec<&str> = kinds.iter().map(|kind| kind.id.as_str()).collect();
        assert_eq!(ids, vec!["novel", "screenplay", "series", "collection"]);
    }

    #[test]
    fn test_create_container_validates_title_boundaries() {
        let (db, _temp_dir) = setup_test_db();

        let empty = create_container(&db, make_create_input("novel", "   "));
        assert_eq!(empty.unwrap_err(), "Title cannot be empty");

        let exact_max = create_container(&db, make_create_input("novel", &"a".repeat(255)));
        assert!(exact_max.is_ok());

        let too_long = create_container(&db, make_create_input("novel", &"a".repeat(256)));
        assert_eq!(too_long.unwrap_err(), "Title too long (max 255 characters)");
    }

    #[test]
    fn test_create_container_validates_kind_and_order() {
        let (db, _temp_dir) = setup_test_db();

        let mut input = make_create_input("screenplay", "Pilot Script");
        input.order = Some(3);
        let created = create_container(&db, input).unwrap();
        assert_eq!(created.container_type, "screenplay");
        assert_eq!(created.order, 3);

        let default_order = create_container(&db, make_create_input("novel", "Book One")).unwrap();
        assert_eq!(default_order.order, 0);

        let invalid = create_container(&db, make_create_input("book", "Bad Kind"));
        let err = invalid.unwrap_err();
        assert!(err.contains("Invalid container type: book"));
        assert!(err.contains("novel, screenplay, series, collection"));
    }

    #[test]
    fn test_update_container_validates_kind() {
        let (db, _temp_dir) = setup_test_db();

        let created = create_container(&db, make_create_input("novel", "Book One")).unwrap();

        // Updating without changing kind succeeds and preserves kind
        let renamed = update_container(
            &db,
            &created.id,
            UpdateContainerInput {
                title: Some("Book One Revised".to_string()),
                description: None,
                container_type: None,
                order: None,
            },
        )
        .unwrap();
        assert_eq!(renamed.title, "Book One Revised");
        assert_eq!(renamed.container_type, "novel");

        // Updating to a defined kind succeeds
        let changed = update_container(
            &db,
            &created.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("screenplay".to_string()),
                order: None,
            },
        )
        .unwrap();
        assert_eq!(changed.container_type, "screenplay");

        // Updating to an undefined kind fails and does not modify stored row
        let rejected = update_container(
            &db,
            &created.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("book".to_string()),
                order: None,
            },
        );
        let err = rejected.unwrap_err();
        assert!(err.contains("Invalid container type: book"));
        assert!(err.contains("novel, screenplay, series, collection"));

        let stored = ContainerRepository::find_by_id(&db, &created.id).unwrap();
        assert_eq!(stored.container_type, "screenplay");
    }
}
