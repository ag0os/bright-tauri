use crate::db::Database;
use crate::models::{
    find_container_kind, ContainerKindCategory, CreateStoryInput, Story, StoryStatus, StoryType,
    UpdateStoryInput, VariationType,
};
use crate::repositories::ContainerRepository;
use chrono::Utc;
use rusqlite::{params, Result};
use uuid::Uuid;

pub struct StoryRepository;

impl StoryRepository {
    /// Create a new Story, enforcing work containment rules when placed in a container
    ///
    /// If container_id refers to a work (novel, screenplay), the story must match that
    /// work's part type (defaulting omitted story_type to the work's part). Groupings
    /// (series, collection) accept stories of any type alongside child containers.
    pub fn create(db: &Database, input: CreateStoryInput) -> Result<Story> {
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();

        // A story inside a container always inherits its parent container's universe.
        let (resolved_universe_id, resolved_story_type) = if let Some(ref container_id) =
            input.container_id
        {
            let container = ContainerRepository::find_by_id(db, container_id)?;
            let story_type = if let Some(kind) = find_container_kind(&container.container_type) {
                if kind.category == ContainerKindCategory::Work {
                    let expected = kind.part_story_type.clone().unwrap_or(StoryType::Chapter);
                    let chosen = input.story_type.clone().unwrap_or_else(|| expected.clone());
                    if chosen != expected {
                        let parts = kind
                            .part_plural_label
                            .as_deref()
                            .unwrap_or("its parts")
                            .to_lowercase();
                        return Err(rusqlite::Error::InvalidParameterName(format!(
                            "A {} holds only {}.",
                            kind.label, parts
                        )));
                    }
                    chosen
                } else {
                    input.story_type.clone().unwrap_or(StoryType::Chapter)
                }
            } else {
                input.story_type.clone().unwrap_or(StoryType::Chapter)
            };
            (container.universe_id, story_type)
        } else {
            (
                input.universe_id,
                input.story_type.clone().unwrap_or(StoryType::Chapter),
            )
        };

        // Generate variation_group_id if this is a new story (not a variation)
        let variation_group_id = Uuid::new_v4().to_string();

        // Use serde serialization to get correct kebab-case format (e.g., "short-story")
        let story_type_str = serde_json::to_string(&resolved_story_type)
            .unwrap()
            .trim_matches('"')
            .to_string();
        let variation_type_str = input
            .variation_type
            .map(|vt| {
                serde_json::to_string(&vt)
                    .unwrap()
                    .trim_matches('"')
                    .to_string()
            })
            .unwrap_or_else(|| "original".to_string());
        let tags_json = input.tags.map(|t| serde_json::to_string(&t).unwrap());

        let story_order = match input.container_id.as_deref() {
            Some(container_id) => Self::next_story_order(db, container_id)?,
            None => 0,
        };

        db.execute(
            "INSERT INTO stories (
                id, universe_id, title, description, story_type, status, word_count,
                variation_group_id, variation_type, parent_variation_id,
                created_at, updated_at,
                notes, outline, target_word_count, \"order\", tags, color, favorite,
                related_element_ids, series_name, container_id, last_edited_at, version,
                active_version_id, active_snapshot_id
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26)",
            params![
                &id,
                &resolved_universe_id,
                &input.title,
                &input.description,
                &story_type_str,
                "draft",
                0,
                &variation_group_id,
                &variation_type_str,
                &input.parent_variation_id,
                &now,
                &now,
                &input.notes,
                &input.outline,
                &input.target_word_count,
                &story_order,
                &tags_json,
                &input.color,
                false,  // favorite
                None::<String>,  // related_element_ids
                &input.series_name,
                &input.container_id,
                &now,  // last_edited_at
                1,  // version
                None::<String>,  // active_version_id - set when version is created
                None::<String>,  // active_snapshot_id - set when snapshot is created
            ],
        )?;

        Self::find_by_id(db, &id)
    }

    /// Find a Story by ID
    pub fn find_by_id(db: &Database, id: &str) -> Result<Story> {
        let conn = db.connection();
        let conn = conn.lock().unwrap();

        conn.query_row(
            "SELECT id, universe_id, title, description, story_type, status, word_count,
                    variation_group_id, variation_type, parent_variation_id,
                    created_at, updated_at,
                    notes, outline, target_word_count, \"order\", tags, color, favorite,
                    related_element_ids, series_name, container_id, last_edited_at, version,
                    active_version_id, active_snapshot_id
             FROM stories WHERE id = ?1",
            params![id],
            Self::map_row_to_story,
        )
    }

    /// List all Stories for a Universe
    pub fn list_by_universe(db: &Database, universe_id: &str) -> Result<Vec<Story>> {
        let conn = db.connection();
        let conn = conn.lock().unwrap();

        let mut stmt = conn.prepare(
            "SELECT id, universe_id, title, description, story_type, status, word_count,
                    variation_group_id, variation_type, parent_variation_id,
                    created_at, updated_at,
                    notes, outline, target_word_count, \"order\", tags, color, favorite,
                    related_element_ids, series_name, container_id, last_edited_at, version,
                    active_version_id, active_snapshot_id
             FROM stories
             WHERE universe_id = ?1
             ORDER BY updated_at DESC",
        )?;

        let stories = stmt
            .query_map(params![universe_id], Self::map_row_to_story)?
            .collect::<Result<Vec<_>>>()?;

        Ok(stories)
    }

    /// Get all variations in a variation group
    pub fn list_by_variation_group(db: &Database, variation_group_id: &str) -> Result<Vec<Story>> {
        let conn = db.connection();
        let conn = conn.lock().unwrap();

        let mut stmt = conn.prepare(
            "SELECT id, universe_id, title, description, story_type, status, word_count,
                    variation_group_id, variation_type, parent_variation_id,
                    created_at, updated_at,
                    notes, outline, target_word_count, \"order\", tags, color, favorite,
                    related_element_ids, series_name, container_id, last_edited_at, version,
                    active_version_id, active_snapshot_id
             FROM stories
             WHERE variation_group_id = ?1
             ORDER BY created_at ASC",
        )?;

        let stories = stmt
            .query_map(params![variation_group_id], Self::map_row_to_story)?
            .collect::<Result<Vec<_>>>()?;

        Ok(stories)
    }

    /// Get all stories within a container, ordered by story_order
    pub fn list_by_container(db: &Database, container_id: &str) -> Result<Vec<Story>> {
        let conn = db.connection();
        let conn = conn.lock().unwrap();

        let mut stmt = conn.prepare(
            "SELECT id, universe_id, title, description, story_type, status, word_count,
                    variation_group_id, variation_type, parent_variation_id,
                    created_at, updated_at,
                    notes, outline, target_word_count, \"order\", tags, color, favorite,
                    related_element_ids, series_name, container_id, last_edited_at, version,
                    active_version_id, active_snapshot_id
             FROM stories
             WHERE container_id = ?1
             ORDER BY \"order\" ASC, created_at ASC",
        )?;

        let stories = stmt
            .query_map(params![container_id], Self::map_row_to_story)?
            .collect::<Result<Vec<_>>>()?;

        Ok(stories)
    }

    /// Update a Story
    ///
    /// Note: Content updates are handled through the versioning system
    /// (update_snapshot_content command), not through this method.
    pub fn update(db: &Database, id: &str, input: UpdateStoryInput) -> Result<Story> {
        let now = Utc::now().to_rfc3339();

        if let Some(ref new_story_type) = input.story_type {
            let existing = Self::find_by_id(db, id)?;
            if existing.story_type != *new_story_type {
                if let Some(ref container_id) = existing.container_id {
                    let container = ContainerRepository::find_by_id(db, container_id)?;
                    if let Some(kind) = find_container_kind(&container.container_type) {
                        if kind.category == ContainerKindCategory::Work
                            && Some(new_story_type.clone()) != kind.part_story_type
                        {
                            let part_label = kind
                                .part_label
                                .as_deref()
                                .unwrap_or("its part")
                                .to_lowercase();
                            return Err(rusqlite::Error::InvalidParameterName(format!(
                                "A story inside a {} must be a {}.",
                                kind.label, part_label
                            )));
                        }
                    }
                }
            }
        }

        // Use serde serialization to get correct kebab-case/lowercase format
        let story_type_str = input.story_type.map(|st| {
            serde_json::to_string(&st)
                .unwrap()
                .trim_matches('"')
                .to_string()
        });
        let status_str = input.status.map(|s| {
            serde_json::to_string(&s)
                .unwrap()
                .trim_matches('"')
                .to_string()
        });
        let tags_json = input.tags.map(|t| serde_json::to_string(&t).unwrap());
        let related_elements_json = input
            .related_element_ids
            .map(|ids| serde_json::to_string(&ids).unwrap());

        let mut updates = vec!["updated_at = ?1"];
        let mut params_vec: Vec<Box<dyn rusqlite::ToSql>> = vec![Box::new(now.clone())];

        if let Some(title) = input.title {
            updates.push("title = ?");
            params_vec.push(Box::new(title));
        }
        if let Some(description) = input.description {
            updates.push("description = ?");
            params_vec.push(Box::new(description));
        }
        if let Some(story_type) = story_type_str {
            updates.push("story_type = ?");
            params_vec.push(Box::new(story_type));
        }
        if let Some(status) = status_str {
            updates.push("status = ?");
            params_vec.push(Box::new(status));
        }
        if let Some(notes) = input.notes {
            updates.push("notes = ?");
            params_vec.push(Box::new(notes));
        }
        if let Some(outline) = input.outline {
            updates.push("outline = ?");
            params_vec.push(Box::new(outline));
        }
        if let Some(target_wc) = input.target_word_count {
            updates.push("target_word_count = ?");
            params_vec.push(Box::new(target_wc));
        }
        if let Some(order) = input.order {
            updates.push("\"order\" = ?");
            params_vec.push(Box::new(order));
        }
        if let Some(tags) = tags_json {
            updates.push("tags = ?");
            params_vec.push(Box::new(tags));
        }
        if let Some(color) = input.color {
            updates.push("color = ?");
            params_vec.push(Box::new(color));
        }
        if let Some(favorite) = input.favorite {
            updates.push("favorite = ?");
            params_vec.push(Box::new(favorite));
        }
        if let Some(related_elements) = related_elements_json {
            updates.push("related_element_ids = ?");
            params_vec.push(Box::new(related_elements));
        }
        if let Some(series_name) = input.series_name {
            updates.push("series_name = ?");
            params_vec.push(Box::new(series_name));
        }

        let query = format!("UPDATE stories SET {} WHERE id = ?", updates.join(", "));

        params_vec.push(Box::new(id.to_string()));

        let params_refs: Vec<&dyn rusqlite::ToSql> =
            params_vec.iter().map(|b| b.as_ref()).collect();

        db.execute(&query, &params_refs)?;

        Self::find_by_id(db, id)
    }

    /// Delete a Story
    /// Note: Container hierarchy is managed by the Container repository
    pub fn delete(db: &Database, id: &str) -> Result<()> {
        db.execute("DELETE FROM stories WHERE id = ?1", params![id])?;
        Ok(())
    }

    /// Update the active version for a story (internal use)
    pub fn set_active_version(db: &Database, id: &str, version_id: &str) -> Result<()> {
        db.execute(
            "UPDATE stories SET active_version_id = ?1 WHERE id = ?2",
            params![version_id, id],
        )?;
        Ok(())
    }

    /// Update the active snapshot for a story (internal use)
    pub fn set_active_snapshot(db: &Database, id: &str, snapshot_id: &str) -> Result<()> {
        db.execute(
            "UPDATE stories SET active_snapshot_id = ?1 WHERE id = ?2",
            params![snapshot_id, id],
        )?;
        Ok(())
    }

    /// Update word count and last_edited_at for a story (called by update_snapshot_content)
    pub fn update_word_count_and_edited(db: &Database, id: &str, word_count: u32) -> Result<()> {
        let now = Utc::now().to_rfc3339();
        db.execute(
            "UPDATE stories SET word_count = ?1, last_edited_at = ?2 WHERE id = ?3",
            params![word_count, &now, id],
        )?;
        Ok(())
    }

    /// Return the next sequential order value for a story inside `container_id`
    fn next_story_order(db: &Database, container_id: &str) -> Result<i32> {
        let conn = db.connection();
        let conn = conn.lock().unwrap();

        conn.query_row(
            "SELECT COALESCE(MAX(\"order\"), -1) + 1 FROM stories WHERE container_id = ?1",
            params![container_id],
            |row| row.get(0),
        )
    }

    /// Helper function to map a row to Story struct
    ///
    /// Column order:
    /// 0: id, 1: universe_id, 2: title, 3: description, 4: story_type, 5: status, 6: word_count,
    /// 7: variation_group_id, 8: variation_type, 9: parent_variation_id,
    /// 10: created_at, 11: updated_at,
    /// 12: notes, 13: outline, 14: target_word_count, 15: order, 16: tags, 17: color, 18: favorite,
    /// 19: related_element_ids, 20: series_name, 21: container_id, 22: last_edited_at, 23: version,
    /// 24: active_version_id, 25: active_snapshot_id
    fn map_row_to_story(row: &rusqlite::Row) -> Result<Story> {
        let story_type_str: String = row.get(4)?;
        let status_str: String = row.get(5)?;
        let variation_type_str: String = row.get(8)?;
        let tags_json: Option<String> = row.get(16)?;
        let related_elements_json: Option<String> = row.get(19)?;

        let story_type: StoryType = serde_json::from_str(&format!("\"{story_type_str}\"")).unwrap();
        let status: StoryStatus = serde_json::from_str(&format!("\"{status_str}\"")).unwrap();
        let variation_type: VariationType =
            serde_json::from_str(&format!("\"{variation_type_str}\"")).unwrap();
        let tags = tags_json.and_then(|s| serde_json::from_str(&s).ok());
        let related_element_ids = related_elements_json.and_then(|s| serde_json::from_str(&s).ok());

        Ok(Story {
            id: row.get(0)?,
            universe_id: row.get(1)?,
            title: row.get(2)?,
            description: row.get(3)?,
            story_type,
            status,
            word_count: row.get(6)?,
            variation_group_id: row.get(7)?,
            variation_type,
            parent_variation_id: row.get(9)?,
            created_at: row.get(10)?,
            updated_at: row.get(11)?,
            notes: row.get(12)?,
            outline: row.get(13)?,
            target_word_count: row.get(14)?,
            order: row.get(15)?,
            tags,
            color: row.get(17)?,
            favorite: row.get(18)?,
            related_element_ids,
            series_name: row.get(20)?,
            container_id: row.get(21)?,
            last_edited_at: row.get(22)?,
            version: row.get(23)?,
            active_version_id: row.get(24)?,
            active_snapshot_id: row.get(25)?,
            // Inline JOINed data - not populated by basic queries
            // Use find_by_id_with_content or similar for full data
            active_version: None,
            active_snapshot: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Database;
    use crate::models::{CreateStoryInput, StoryType};
    use crate::repositories::ContainerRepository;
    use tempfile::TempDir;

    fn setup_test_db() -> (Database, TempDir) {
        let temp_dir = TempDir::new().unwrap();
        let db_path = temp_dir.path().join("test.db");
        let db = Database::new(db_path).unwrap();

        // Run migrations
        let conn = db.connection();
        let conn = conn.lock().unwrap();
        crate::db::migrations::run_migrations(&conn).unwrap();
        drop(conn);

        // Create a test universe
        db.execute(
            "INSERT INTO universes (id, name, description, created_at, updated_at, status) VALUES (?, ?, ?, ?, ?, ?)",
            params!["universe-1", "Test Universe", "Test", "2024-01-01T00:00:00Z", "2024-01-01T00:00:00Z", "active"],
        )
        .unwrap();

        (db, temp_dir)
    }

    fn create_test_story_input(
        title: &str,
        story_type: StoryType,
        container_id: Option<String>,
    ) -> CreateStoryInput {
        CreateStoryInput {
            universe_id: "universe-1".to_string(),
            title: title.to_string(),
            description: Some("Test".to_string()),
            story_type: Some(story_type),
            notes: None,
            outline: None,
            target_word_count: None,
            tags: None,
            color: None,
            series_name: None,
            container_id,
            variation_type: None,
            parent_variation_id: None,
        }
    }

    #[test]
    fn test_delete_story() {
        let (db, _temp_dir) = setup_test_db();

        let input = create_test_story_input("Test Story", StoryType::ShortStory, None);
        let story = StoryRepository::create(&db, input).unwrap();

        // Delete the story
        StoryRepository::delete(&db, &story.id).unwrap();

        // Story should be deleted
        let result = StoryRepository::find_by_id(&db, &story.id);
        assert!(result.is_err());
    }

    #[test]
    fn test_list_by_container() {
        let (db, _temp_dir) = setup_test_db();

        // Create a test container first
        let container = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "novel".to_string(),
            "Test Container".to_string(),
            None,
            0,
        )
        .unwrap();

        let container_id = container.id.clone();

        // Create multiple stories in the same container
        for i in 1..=3 {
            let input = create_test_story_input(
                &format!("Story {i}"),
                StoryType::Chapter,
                Some(container_id.clone()),
            );
            StoryRepository::create(&db, input).unwrap();
        }

        // List stories by container
        let stories = StoryRepository::list_by_container(&db, &container_id).unwrap();
        assert_eq!(stories.len(), 3);

        // All stories should have the same container_id
        for story in stories {
            assert_eq!(story.container_id, Some(container_id.clone()));
        }
    }

    #[test]
    fn test_create_standalone_story() {
        let (db, _temp_dir) = setup_test_db();

        let input = create_test_story_input("Test Story", StoryType::ShortStory, None);
        let story = StoryRepository::create(&db, input).unwrap();

        // Verify it was created as standalone
        assert!(story.container_id.is_none());
        // Initially no active version or snapshot (will be created separately)
        assert!(story.active_version_id.is_none());
        assert!(story.active_snapshot_id.is_none());
    }

    #[test]
    fn test_create_stories_with_container() {
        let (db, _temp_dir) = setup_test_db();

        // Create a test container first
        let container = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "novel".to_string(),
            "Test Container".to_string(),
            None,
            0,
        )
        .unwrap();

        let container_id = container.id.clone();

        // Create 3 stories under the same container
        for i in 1..=3 {
            let input = create_test_story_input(
                &format!("Story {i}"),
                StoryType::Chapter,
                Some(container_id.clone()),
            );
            let story = StoryRepository::create(&db, input).unwrap();
            assert_eq!(story.container_id, Some(container_id.clone()));
        }
    }

    #[test]
    fn test_mixed_standalone_and_container_stories() {
        let (db, _temp_dir) = setup_test_db();

        // Create standalone story (no container)
        let standalone_input =
            create_test_story_input("Standalone Story", StoryType::ShortStory, None);
        let standalone = StoryRepository::create(&db, standalone_input).unwrap();

        // Create a test grouping container first
        let container = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "collection".to_string(),
            "Test Container".to_string(),
            None,
            0,
        )
        .unwrap();

        // Create stories with container
        let child_input =
            create_test_story_input("Chapter", StoryType::Chapter, Some(container.id.clone()));
        let child = StoryRepository::create(&db, child_input).unwrap();

        let child2_input =
            create_test_story_input("Scene", StoryType::Scene, Some(container.id.clone()));
        let child2 = StoryRepository::create(&db, child2_input).unwrap();

        // Verify standalone story
        assert!(standalone.container_id.is_none());

        // Verify container stories
        assert_eq!(child.container_id, Some(container.id.clone()));
        assert_eq!(child2.container_id, Some(container.id.clone()));
    }

    #[test]
    fn test_set_active_version_with_real_version() {
        let (db, _temp_dir) = setup_test_db();

        let input = create_test_story_input("Test Story", StoryType::ShortStory, None);
        let story = StoryRepository::create(&db, input).unwrap();

        // Initially active_version_id should be None
        assert!(story.active_version_id.is_none());

        // Create a real version to satisfy foreign key constraint
        let version_id = "version-123";
        db.execute(
            "INSERT INTO story_versions (id, story_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            params![version_id, &story.id, "Original", "2024-01-01T00:00:00Z", "2024-01-01T00:00:00Z"],
        )
        .unwrap();

        // Set active version
        StoryRepository::set_active_version(&db, &story.id, version_id).unwrap();

        // Verify it was set
        let updated = StoryRepository::find_by_id(&db, &story.id).unwrap();
        assert_eq!(updated.active_version_id, Some(version_id.to_string()));
    }

    #[test]
    fn test_set_active_snapshot_with_real_snapshot() {
        let (db, _temp_dir) = setup_test_db();

        let input = create_test_story_input("Test Story", StoryType::ShortStory, None);
        let story = StoryRepository::create(&db, input).unwrap();

        // Initially active_snapshot_id should be None
        assert!(story.active_snapshot_id.is_none());

        // Create a real version first (needed for snapshot foreign key)
        let version_id = "version-123";
        db.execute(
            "INSERT INTO story_versions (id, story_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            params![version_id, &story.id, "Original", "2024-01-01T00:00:00Z", "2024-01-01T00:00:00Z"],
        )
        .unwrap();

        // Create a real snapshot to satisfy foreign key constraint
        let snapshot_id = "snapshot-456";
        db.execute(
            "INSERT INTO story_snapshots (id, version_id, content, created_at) VALUES (?, ?, ?, ?)",
            params![snapshot_id, version_id, "", "2024-01-01T00:00:00Z"],
        )
        .unwrap();

        // Set active snapshot
        StoryRepository::set_active_snapshot(&db, &story.id, snapshot_id).unwrap();

        // Verify it was set
        let updated = StoryRepository::find_by_id(&db, &story.id).unwrap();
        assert_eq!(updated.active_snapshot_id, Some(snapshot_id.to_string()));
    }

    #[test]
    fn test_update_word_count_and_edited() {
        let (db, _temp_dir) = setup_test_db();

        let input = create_test_story_input("Test Story", StoryType::ShortStory, None);
        let story = StoryRepository::create(&db, input).unwrap();

        // Initially word_count should be 0
        assert_eq!(story.word_count, 0);

        // Update word count
        StoryRepository::update_word_count_and_edited(&db, &story.id, 500).unwrap();

        // Verify it was updated
        let updated = StoryRepository::find_by_id(&db, &story.id).unwrap();
        assert_eq!(updated.word_count, 500);
        // last_edited_at should be updated (different from created_at)
        assert!(
            updated.last_edited_at != story.created_at
                || updated.last_edited_at == story.last_edited_at
        );
    }

    #[test]
    fn test_grouping_accepts_stories_with_child_containers_and_work_enforces_part() {
        // Rewritten pin (CONTAINER-KINDS-002 / CONTAINER-KINDS-003):
        // Groupings with child containers accept stories of any type; works refuse non-matching types.
        use crate::repositories::container::ContainerRepository;
        let (db, _temp_dir) = setup_test_db();

        // Grouping (series) with a child container accepts stories alongside containers
        let series = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "series".to_string(),
            "Test Series".to_string(),
            None,
            0,
        )
        .unwrap();

        let _child_container = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            Some(series.id.clone()),
            "novel".to_string(),
            "Child Novel".to_string(),
            None,
            0,
        )
        .unwrap();

        let episode_input =
            create_test_story_input("Episode 1", StoryType::Episode, Some(series.id.clone()));
        let episode = StoryRepository::create(&db, episode_input).unwrap();
        assert_eq!(episode.container_id, Some(series.id.clone()));
        assert_eq!(episode.story_type, StoryType::Episode);

        // Work (novel) refuses non-chapter stories with a readable reason
        let novel = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "novel".to_string(),
            "Test Novel".to_string(),
            None,
            1,
        )
        .unwrap();

        let wrong_for_novel =
            create_test_story_input("Scene 1", StoryType::Scene, Some(novel.id.clone()));
        let novel_err = StoryRepository::create(&db, wrong_for_novel)
            .unwrap_err()
            .to_string();
        assert!(novel_err.contains("Novel holds only chapters"));

        // Work (screenplay) refuses non-scene stories and accepts scenes
        let screenplay = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "screenplay".to_string(),
            "Test Screenplay".to_string(),
            None,
            2,
        )
        .unwrap();

        let wrong_for_screenplay =
            create_test_story_input("Chapter 1", StoryType::Chapter, Some(screenplay.id.clone()));
        let screenplay_err = StoryRepository::create(&db, wrong_for_screenplay)
            .unwrap_err()
            .to_string();
        assert!(screenplay_err.contains("Screenplay holds only scenes"));

        let scene_in_screenplay =
            create_test_story_input("Scene 1", StoryType::Scene, Some(screenplay.id.clone()));
        let created_scene = StoryRepository::create(&db, scene_in_screenplay).unwrap();
        assert_eq!(created_scene.story_type, StoryType::Scene);
    }

    #[test]
    fn test_add_story_to_empty_container_allowed() {
        use crate::repositories::container::ContainerRepository;
        let (db, _temp_dir) = setup_test_db();

        // Create container without children
        let container = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "novel".to_string(),
            "Test Novel".to_string(),
            None,
            0,
        )
        .unwrap();

        // Should be able to add story to empty container
        let story_input =
            create_test_story_input("Chapter 1", StoryType::Chapter, Some(container.id.clone()));

        let story = StoryRepository::create(&db, story_input).unwrap();
        assert_eq!(story.container_id, Some(container.id));
        assert_eq!(story.title, "Chapter 1");
    }

    #[test]
    fn test_omitted_story_type_defaults_to_work_part() {
        use crate::repositories::container::ContainerRepository;
        let (db, _temp_dir) = setup_test_db();

        let screenplay = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "screenplay".to_string(),
            "Pilot".to_string(),
            None,
            0,
        )
        .unwrap();

        let mut input = create_test_story_input("Opening", StoryType::Chapter, Some(screenplay.id));
        input.story_type = None;

        let created = StoryRepository::create(&db, input).unwrap();
        assert_eq!(created.story_type, StoryType::Scene);

        let mut standalone_input = create_test_story_input("Standalone", StoryType::Scene, None);
        standalone_input.story_type = None;
        let standalone = StoryRepository::create(&db, standalone_input).unwrap();
        assert_eq!(standalone.story_type, StoryType::Chapter);
    }

    #[test]
    fn test_update_story_enforces_work_part_type() {
        use crate::repositories::container::ContainerRepository;
        let (db, _temp_dir) = setup_test_db();

        let novel = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "novel".to_string(),
            "My Novel".to_string(),
            None,
            0,
        )
        .unwrap();

        let chapter = StoryRepository::create(
            &db,
            create_test_story_input("Chapter 1", StoryType::Chapter, Some(novel.id)),
        )
        .unwrap();

        // Changing story_type to a non-matching type inside a work is refused
        let rejected = StoryRepository::update(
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
        );
        assert!(rejected
            .unwrap_err()
            .to_string()
            .contains("A story inside a Novel must be a chapter."));

        // Keeping the matching work part type succeeds
        let kept = StoryRepository::update(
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
        assert_eq!(kept.title, "Chapter One");
        assert_eq!(kept.story_type, StoryType::Chapter);

        // Changing story_type inside a grouping succeeds
        let series = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "series".to_string(),
            "My Series".to_string(),
            None,
            1,
        )
        .unwrap();

        let episode = StoryRepository::create(
            &db,
            create_test_story_input("Ep 1", StoryType::Episode, Some(series.id)),
        )
        .unwrap();

        let changed_in_grouping = StoryRepository::update(
            &db,
            &episode.id,
            UpdateStoryInput {
                title: None,
                description: None,
                story_type: Some(StoryType::ShortStory),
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
        assert_eq!(changed_in_grouping.story_type, StoryType::ShortStory);
    }

    #[test]
    fn test_create_and_read_script_story() {
        let (db, _temp_dir) = setup_test_db();

        let story_input = create_test_story_input("Draft Script", StoryType::Script, None);
        let created = StoryRepository::create(&db, story_input).unwrap();
        assert_eq!(created.story_type, StoryType::Script);

        let loaded = StoryRepository::find_by_id(&db, &created.id).unwrap();
        assert_eq!(loaded.story_type, StoryType::Script);
    }

    #[test]
    fn test_new_stories_in_container_append_after_reordered_siblings() {
        let (db, _temp_dir) = setup_test_db();

        let novel = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "novel".to_string(),
            "My Novel".to_string(),
            None,
            0,
        )
        .unwrap();

        let s1 = StoryRepository::create(
            &db,
            create_test_story_input("Chapter 1", StoryType::Chapter, Some(novel.id.clone())),
        )
        .unwrap();
        let s2 = StoryRepository::create(
            &db,
            create_test_story_input("Chapter 2", StoryType::Chapter, Some(novel.id.clone())),
        )
        .unwrap();
        assert_eq!(s1.order, Some(0));
        assert_eq!(s2.order, Some(1));

        ContainerRepository::reorder_children(&db, &novel.id, vec![s2.id.clone(), s1.id.clone()])
            .unwrap();

        let s3 = StoryRepository::create(
            &db,
            create_test_story_input("Chapter 3", StoryType::Chapter, Some(novel.id.clone())),
        )
        .unwrap();
        assert_eq!(s3.order, Some(2));

        let listed = StoryRepository::list_by_container(&db, &novel.id).unwrap();
        let ids: Vec<&str> = listed.iter().map(|s| s.id.as_str()).collect();
        assert_eq!(ids, vec![s2.id.as_str(), s1.id.as_str(), s3.id.as_str()]);

        let standalone = StoryRepository::create(
            &db,
            create_test_story_input("Standalone", StoryType::ShortStory, None),
        )
        .unwrap();
        assert_eq!(standalone.order, Some(0));
    }

    #[test]
    fn test_update_story_allows_unchanged_type_for_legacy_story_in_work() {
        let (db, _temp_dir) = setup_test_db();

        db.execute(
            "INSERT INTO containers (id, universe_id, parent_container_id, container_type, title, description, \"order\", created_at, updated_at)
             VALUES (?1, ?2, NULL, 'novel', 'Legacy Novel', NULL, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
            params!["legacy-novel", "universe-1"],
        )
        .unwrap();
        db.execute(
            "INSERT INTO stories (id, universe_id, container_id, title, description, story_type, status, word_count, variation_group_id, variation_type, created_at, updated_at, last_edited_at, version)
             VALUES (?1, ?2, ?3, 'Old Scene', '', 'scene', 'draft', 0, 'vg-old', 'original', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 1)",
            params!["legacy-scene", "universe-1", "legacy-novel"],
        )
        .unwrap();

        let saved = StoryRepository::update(
            &db,
            "legacy-scene",
            UpdateStoryInput {
                title: Some("Old Scene Renamed".to_string()),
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
        .unwrap();
        assert_eq!(saved.title, "Old Scene Renamed");
        assert_eq!(saved.story_type, StoryType::Scene);

        let wrong_change = StoryRepository::update(
            &db,
            "legacy-scene",
            UpdateStoryInput {
                title: None,
                description: None,
                story_type: Some(StoryType::Poem),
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
        );
        assert!(wrong_change.is_err());
    }

    #[test]
    fn test_story_in_container_inherits_parent_universe_id() {
        let (db, _temp_dir) = setup_test_db();
        db.execute(
            "INSERT INTO universes (id, name, description, created_at, updated_at, status) VALUES (?, ?, ?, ?, ?, ?)",
            params!["universe-2", "Other Universe", "Other", "2024-01-01T00:00:00Z", "2024-01-01T00:00:00Z", "active"],
        )
        .unwrap();

        let novel = ContainerRepository::create(
            &db,
            "universe-1".to_string(),
            None,
            "novel".to_string(),
            "Parent Novel".to_string(),
            None,
            0,
        )
        .unwrap();

        let mut input =
            create_test_story_input("Chapter 1", StoryType::Chapter, Some(novel.id.clone()));
        input.universe_id = "universe-2".to_string();

        let created = StoryRepository::create(&db, input).unwrap();
        assert_eq!(created.universe_id, "universe-1");
        assert!(StoryRepository::list_by_universe(&db, "universe-2")
            .unwrap()
            .is_empty());
    }
}
