use crate::db::Database;
use crate::models::{
    container_kinds, find_container_kind, valid_container_kind_list, CommandError, Container,
    ContainerKind, ContainerKindCategory, CreateContainerInput, UpdateContainerInput,
};
use crate::repositories::{ContainerRepository, StoryRepository};
use crate::services::format_repo_error;

/// Return all container kind definitions from the single bundled source.
pub fn list_container_kinds() -> Vec<ContainerKind> {
    container_kinds().to_vec()
}

fn validate_container_kind(kind: &str) -> Result<&'static ContainerKind, CommandError> {
    find_container_kind(kind).ok_or_else(|| {
        CommandError::Refusal(format!(
            "Invalid container type: {kind}. Must be one of: {}",
            valid_container_kind_list()
        ))
    })
}

fn validate_kind_change_for_children(
    db: &Database,
    container_id: &str,
    target_kind: &ContainerKind,
) -> Result<(), CommandError> {
    if target_kind.category != ContainerKindCategory::Work {
        return Ok(());
    }

    let parts = target_kind
        .part_plural_label
        .as_deref()
        .unwrap_or("its parts")
        .to_lowercase();

    let child_containers = ContainerRepository::list_children(db, container_id)
        .map_err(|e| CommandError::Internal(e.to_string()))?;
    if !child_containers.is_empty() {
        return Err(CommandError::Refusal(format!(
            "Cannot change to {} because this container holds child containers. A {} holds only {}.",
            target_kind.label, target_kind.label, parts
        )));
    }

    let child_stories = StoryRepository::list_by_container(db, container_id)
        .map_err(|e| CommandError::Internal(e.to_string()))?;
    if child_stories
        .iter()
        .any(|story| Some(story.story_type.clone()) != target_kind.part_story_type)
    {
        return Err(CommandError::Refusal(format!(
            "Cannot change to {} because this container holds stories other than {}. A {} holds only {}.",
            target_kind.label, parts, target_kind.label, parts
        )));
    }

    Ok(())
}

/// Validate inputs and create a container.
pub fn create_container(
    db: &Database,
    input: CreateContainerInput,
) -> Result<Container, CommandError> {
    let trimmed_title = input.title.trim();
    if trimmed_title.is_empty() {
        return Err(CommandError::Refusal("Title cannot be empty".to_string()));
    }
    if input.title.len() > 255 {
        return Err(CommandError::Refusal(
            "Title too long (max 255 characters)".to_string(),
        ));
    }

    validate_container_kind(&input.container_type)?;

    let order = match (input.order, input.parent_container_id.as_deref()) {
        (Some(explicit), _) => explicit,
        (None, Some(parent_id)) => ContainerRepository::next_child_order(db, parent_id)
            .map_err(|e| CommandError::Internal(e.to_string()))?,
        (None, None) => 0,
    };

    ContainerRepository::create(
        db,
        input.universe_id,
        input.parent_container_id,
        input.container_type,
        input.title,
        input.description,
        order,
    )
    .map_err(format_repo_error)
}

/// Validate inputs and update a container.
pub fn update_container(
    db: &Database,
    id: &str,
    input: UpdateContainerInput,
) -> Result<Container, CommandError> {
    if let Some(ref container_type) = input.container_type {
        let target_kind = validate_container_kind(container_type)?;
        let existing = ContainerRepository::find_by_id(db, id).map_err(format_repo_error)?;
        if existing.container_type != *container_type {
            validate_kind_change_for_children(db, id, target_kind)?;
        }
    }

    ContainerRepository::update(
        db,
        id,
        input.title,
        input.description,
        input.container_type,
        input.order,
    )
    .map_err(format_repo_error)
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
        assert_eq!(
            empty.unwrap_err(),
            CommandError::Refusal("Title cannot be empty".to_string())
        );

        let exact_max = create_container(&db, make_create_input("novel", &"a".repeat(255)));
        assert!(exact_max.is_ok());

        let too_long = create_container(&db, make_create_input("novel", &"a".repeat(256)));
        assert_eq!(
            too_long.unwrap_err(),
            CommandError::Refusal("Title too long (max 255 characters)".to_string())
        );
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
        assert_eq!(
            invalid.unwrap_err(),
            CommandError::Refusal(
                "Invalid container type: book. Must be one of: novel, screenplay, series, collection"
                    .to_string()
            )
        );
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
        assert_eq!(
            rejected.unwrap_err(),
            CommandError::Refusal(
                "Invalid container type: book. Must be one of: novel, screenplay, series, collection"
                    .to_string()
            )
        );

        let stored = ContainerRepository::find_by_id(&db, &created.id).unwrap();
        assert_eq!(stored.container_type, "screenplay");
    }

    #[test]
    fn test_update_container_refuses_incompatible_kind_changes() {
        use crate::models::{CreateStoryInput, StoryType};

        let (db, _temp_dir) = setup_test_db();

        // Series with a child novel cannot become a work
        let series = create_container(&db, make_create_input("series", "My Series")).unwrap();
        create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: Some(series.id.clone()),
                container_type: "novel".to_string(),
                title: "Book 1".to_string(),
                description: None,
                order: None,
            },
        )
        .unwrap();

        let to_novel = update_container(
            &db,
            &series.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("novel".to_string()),
                order: None,
            },
        );
        assert_eq!(
            to_novel.unwrap_err(),
            CommandError::Refusal(
                "Cannot change to Novel because this container holds child containers. A Novel holds only chapters."
                    .to_string()
            )
        );

        // Changing a series with child containers to another grouping succeeds
        let to_collection = update_container(
            &db,
            &series.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("collection".to_string()),
                order: None,
            },
        )
        .unwrap();
        assert_eq!(to_collection.container_type, "collection");

        // Novel with a chapter cannot become a screenplay, but can become a series
        let novel = create_container(&db, make_create_input("novel", "My Novel")).unwrap();
        StoryRepository::create(
            &db,
            CreateStoryInput {
                universe_id: "universe-1".to_string(),
                title: "Chapter 1".to_string(),
                description: Some("First chapter".to_string()),
                story_type: Some(StoryType::Chapter),
                notes: None,
                outline: None,
                target_word_count: None,
                tags: None,
                color: None,
                series_name: None,
                container_id: Some(novel.id.clone()),
                variation_type: None,
                parent_variation_id: None,
            },
        )
        .unwrap();

        let novel_to_screenplay = update_container(
            &db,
            &novel.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("screenplay".to_string()),
                order: None,
            },
        );
        assert_eq!(
            novel_to_screenplay.unwrap_err(),
            CommandError::Refusal(
                "Cannot change to Screenplay because this container holds stories other than scenes. A Screenplay holds only scenes."
                    .to_string()
            )
        );

        let novel_to_series = update_container(
            &db,
            &novel.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("series".to_string()),
                order: None,
            },
        )
        .unwrap();
        assert_eq!(novel_to_series.container_type, "series");

        // Series holding only chapters can become a novel
        let series_to_novel = update_container(
            &db,
            &novel.id,
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("novel".to_string()),
                order: None,
            },
        )
        .unwrap();
        assert_eq!(series_to_novel.container_type, "novel");
    }

    #[test]
    fn test_create_child_container_appends_after_reordered_siblings() {
        let (db, _temp_dir) = setup_test_db();

        let series = create_container(&db, make_create_input("series", "My Series")).unwrap();
        let c1 = create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: Some(series.id.clone()),
                container_type: "novel".to_string(),
                title: "Book 1".to_string(),
                description: None,
                order: None,
            },
        )
        .unwrap();
        let c2 = create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: Some(series.id.clone()),
                container_type: "novel".to_string(),
                title: "Book 2".to_string(),
                description: None,
                order: None,
            },
        )
        .unwrap();
        assert_eq!(c1.order, 0);
        assert_eq!(c2.order, 1);

        ContainerRepository::reorder_children(&db, &series.id, vec![c2.id.clone(), c1.id.clone()])
            .unwrap();

        let c3 = create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: Some(series.id.clone()),
                container_type: "novel".to_string(),
                title: "Book 3".to_string(),
                description: None,
                order: None,
            },
        )
        .unwrap();
        assert_eq!(c3.order, 2);

        let children = ContainerRepository::list_children(&db, &series.id).unwrap();
        let ids: Vec<&str> = children.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(ids, vec![c2.id.as_str(), c1.id.as_str(), c3.id.as_str()]);
    }

    #[test]
    fn test_update_container_allows_unchanged_kind_on_legacy_work_with_incompatible_children() {
        let (db, _temp_dir) = setup_test_db();

        db.execute(
            "INSERT INTO containers (id, universe_id, parent_container_id, container_type, title, description, \"order\", created_at, updated_at)
             VALUES (?1, ?2, NULL, 'novel', 'Legacy Novel', NULL, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
            params!["legacy-novel", "universe-1"],
        )
        .unwrap();
        db.execute(
            "INSERT INTO containers (id, universe_id, parent_container_id, container_type, title, description, \"order\", created_at, updated_at)
             VALUES (?1, ?2, ?3, 'novel', 'Legacy Child', NULL, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
            params!["legacy-child", "universe-1", "legacy-novel"],
        )
        .unwrap();

        let renamed = update_container(
            &db,
            "legacy-novel",
            UpdateContainerInput {
                title: Some("Legacy Novel Updated".to_string()),
                description: None,
                container_type: Some("novel".to_string()),
                order: None,
            },
        )
        .unwrap();
        assert_eq!(renamed.title, "Legacy Novel Updated");
        assert_eq!(renamed.container_type, "novel");

        let changed = update_container(
            &db,
            "legacy-novel",
            UpdateContainerInput {
                title: None,
                description: None,
                container_type: Some("screenplay".to_string()),
                order: None,
            },
        );
        assert_eq!(
            changed.unwrap_err(),
            CommandError::Refusal(
                "Cannot change to Screenplay because this container holds child containers. A Screenplay holds only scenes."
                    .to_string()
            )
        );
    }
}
