use crate::db::Database;
use crate::models::{CommandError, CreateStoryInput, Story, StoryDetail, UpdateStoryInput};
use crate::repositories::{StoryRepository, StorySnapshotRepository, StoryVersionRepository};
use crate::services::format_repo_error;

/// Create a story with full versioning initialization (story + version + snapshot + pointers).
/// All operations are wrapped in a transaction for atomicity.
pub fn create_story(db: &Database, input: CreateStoryInput) -> Result<StoryDetail, CommandError> {
    {
        let conn = db.connection();
        let conn = conn.lock().unwrap();
        conn.execute("BEGIN TRANSACTION", [])
            .map_err(|e| CommandError::Internal(e.to_string()))?;
    }

    let story = match StoryRepository::create(db, input) {
        Ok(s) => s,
        Err(e) => {
            let conn = db.connection();
            let conn = conn.lock().unwrap();
            let _ = conn.execute("ROLLBACK", []);
            return Err(format_repo_error(e));
        }
    };

    let version = match StoryVersionRepository::create(db, &story.id, "Original") {
        Ok(v) => v,
        Err(e) => {
            let conn = db.connection();
            let conn = conn.lock().unwrap();
            let _ = conn.execute("ROLLBACK", []);
            return Err(CommandError::Internal(e.to_string()));
        }
    };

    let snapshot = match StorySnapshotRepository::create(db, &version.id, "") {
        Ok(s) => s,
        Err(e) => {
            let conn = db.connection();
            let conn = conn.lock().unwrap();
            let _ = conn.execute("ROLLBACK", []);
            return Err(CommandError::Internal(e.to_string()));
        }
    };

    if let Err(e) = StoryRepository::set_active_version(db, &story.id, &version.id) {
        let conn = db.connection();
        let conn = conn.lock().unwrap();
        let _ = conn.execute("ROLLBACK", []);
        return Err(CommandError::Internal(e.to_string()));
    }

    if let Err(e) = StoryRepository::set_active_snapshot(db, &story.id, &snapshot.id) {
        let conn = db.connection();
        let conn = conn.lock().unwrap();
        let _ = conn.execute("ROLLBACK", []);
        return Err(CommandError::Internal(e.to_string()));
    }

    {
        let conn = db.connection();
        let conn = conn.lock().unwrap();
        conn.execute("COMMIT", [])
            .map_err(|e| CommandError::Internal(e.to_string()))?;
    }

    let mut result = StoryRepository::find_by_id(db, &story.id)
        .map_err(|e| CommandError::Internal(e.to_string()))?;
    result.active_version = Some(version);
    result.active_snapshot = Some(snapshot);

    StoryDetail::from_story(result).map_err(CommandError::Internal)
}

/// Get a story by ID with active version and snapshot populated inline.
pub fn get_story(db: &Database, id: &str) -> Result<StoryDetail, String> {
    let mut story = StoryRepository::find_by_id(db, id).map_err(|e| e.to_string())?;

    if let Some(ref version_id) = story.active_version_id {
        if let Ok(Some(version)) = StoryVersionRepository::get(db, version_id) {
            story.active_version = Some(version);
        }
    }

    if let Some(ref snapshot_id) = story.active_snapshot_id {
        if let Ok(Some(snapshot)) = StorySnapshotRepository::get(db, snapshot_id) {
            story.active_snapshot = Some(snapshot);
        }
    }

    StoryDetail::from_story(story)
}

/// Update story metadata, enforcing work part-type rules.
pub fn update_story(
    db: &Database,
    id: &str,
    input: UpdateStoryInput,
) -> Result<Story, CommandError> {
    StoryRepository::update(db, id, input).map_err(format_repo_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CreateContainerInput, StoryType};
    use crate::services::container_service;
    use rusqlite::params;
    use tempfile::TempDir;

    fn setup_test_db() -> (Database, TempDir) {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("story_service.db");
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
    fn test_update_story_returns_clean_refusal_and_updates_valid_fields() {
        let (db, _temp_dir) = setup_test_db();

        let novel = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: "novel".to_string(),
                title: "The Sea Wall".to_string(),
                description: None,
                order: None,
            },
        )
        .unwrap();

        let chapter = create_story(
            &db,
            CreateStoryInput {
                universe_id: "universe-1".to_string(),
                title: "Chapter 1".to_string(),
                description: Some(String::new()),
                story_type: Some(StoryType::Chapter),
                notes: None,
                outline: None,
                target_word_count: None,
                tags: None,
                color: None,
                series_name: None,
                container_id: Some(novel.id),
                variation_type: None,
                parent_variation_id: None,
            },
        )
        .unwrap();

        let updated = update_story(
            &db,
            &chapter.id,
            UpdateStoryInput {
                title: Some("Chapter One".to_string()),
                description: None,
                story_type: Some(StoryType::Chapter),
                status: None,
                notes: None,
                outline: None,
                target_word_count: None,
                order: None,
                tags: None,
                color: None,
                favorite: None,
                related_element_ids: None,
                series_name: None,
            },
        )
        .unwrap();
        assert_eq!(updated.title, "Chapter One");

        let refused = update_story(
            &db,
            &chapter.id,
            UpdateStoryInput {
                title: None,
                description: None,
                story_type: Some(StoryType::Scene),
                status: None,
                notes: None,
                outline: None,
                target_word_count: None,
                order: None,
                tags: None,
                color: None,
                favorite: None,
                related_element_ids: None,
                series_name: None,
            },
        )
        .unwrap_err();
        assert_eq!(
            refused,
            CommandError::Refusal("A story inside a Novel must be a chapter.".to_string())
        );
    }
}
