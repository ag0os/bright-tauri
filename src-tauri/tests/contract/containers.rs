//! Contract tests for containers (docs/contracts/containers.md).

use bright_tauri_lib::commands;
use bright_tauri_lib::db::Database;
use bright_tauri_lib::models::{
    CommandError, ContainerKindCategory, CreateContainerInput, CreateStoryInput, StoryType,
    UpdateContainerInput, UpdateStoryInput,
};
use bright_tauri_lib::repositories::{ContainerRepository, StoryRepository};
use bright_tauri_lib::services::{container_service, story_service};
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

fn make_story_input(
    title: &str,
    story_type: Option<StoryType>,
    container_id: Option<String>,
) -> CreateStoryInput {
    CreateStoryInput {
        universe_id: "universe-1".to_string(),
        title: title.to_string(),
        description: Some("Draft".to_string()),
        story_type,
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
fn container_kinds_002_work_accepts_only_its_part_and_refuses_anything_else() {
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

    let screenplay = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: None,
            container_type: "screenplay".to_string(),
            title: "Low Tide".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap();

    // Novel accepts chapter and refuses other story types and child containers
    let chapter = story_service::create_story(
        &db,
        make_story_input(
            "Chapter 1",
            Some(StoryType::Chapter),
            Some(novel.id.clone()),
        ),
    )
    .unwrap();
    assert_eq!(chapter.story_type, StoryType::Chapter);

    let wrong_story_in_novel = story_service::create_story(
        &db,
        make_story_input("Scene 1", Some(StoryType::Scene), Some(novel.id.clone())),
    )
    .unwrap_err();
    assert_eq!(
        wrong_story_in_novel,
        CommandError::Refusal("A Novel holds only chapters.".to_string())
    );

    let child_container_in_novel = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: Some(novel.id.clone()),
            container_type: "novel".to_string(),
            title: "Inner Novel".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap_err();
    assert_eq!(
        child_container_in_novel,
        CommandError::Refusal("A Novel holds only chapters, not child containers.".to_string())
    );

    // Changing a story inside a work to another type is refused with a plain author-readable reason
    let wrong_update = story_service::update_story(
        &db,
        &chapter.id,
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
    .unwrap_err();
    assert_eq!(
        wrong_update,
        CommandError::Refusal("A story inside a Novel must be a chapter.".to_string())
    );

    // Screenplay accepts scene (including when story_type is omitted) and refuses chapters and containers
    let scene = story_service::create_story(
        &db,
        make_story_input("Opening", None, Some(screenplay.id.clone())),
    )
    .unwrap();
    assert_eq!(scene.story_type, StoryType::Scene);

    let chapter_in_screenplay = story_service::create_story(
        &db,
        make_story_input(
            "Wrong Part",
            Some(StoryType::Chapter),
            Some(screenplay.id.clone()),
        ),
    )
    .unwrap_err();
    assert_eq!(
        chapter_in_screenplay,
        CommandError::Refusal("A Screenplay holds only scenes.".to_string())
    );

    let container_in_screenplay = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: Some(screenplay.id.clone()),
            container_type: "collection".to_string(),
            title: "Inner Collection".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap_err();
    assert_eq!(
        container_in_screenplay,
        CommandError::Refusal("A Screenplay holds only scenes, not child containers.".to_string())
    );

    // Changing a work with chapters to screenplay is refused
    let kind_mismatch = container_service::update_container(
        &db,
        &novel.id,
        UpdateContainerInput {
            title: None,
            description: None,
            container_type: Some("screenplay".to_string()),
            order: None,
        },
    )
    .unwrap_err();
    assert_eq!(
        kind_mismatch,
        CommandError::Refusal(
            "Cannot change to Screenplay because this container holds stories other than scenes. A Screenplay holds only scenes."
                .to_string()
        )
    );

    // Changing a grouping holding child containers to a work is refused
    let series_with_child = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: None,
            container_type: "series".to_string(),
            title: "Coastal Saga".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap();
    container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: Some(series_with_child.id.clone()),
            container_type: "novel".to_string(),
            title: "Book One".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap();

    let kind_change_with_child_containers = container_service::update_container(
        &db,
        &series_with_child.id,
        UpdateContainerInput {
            title: None,
            description: None,
            container_type: Some("novel".to_string()),
            order: None,
        },
    )
    .unwrap_err();
    assert_eq!(
        kind_change_with_child_containers,
        CommandError::Refusal(
            "Cannot change to Novel because this container holds child containers. A Novel holds only chapters."
                .to_string()
        )
    );
}

#[test]
fn container_kinds_002_legacy_rows_violating_work_rule_save_when_kind_and_type_are_unchanged() {
    let (db, _temp_dir) = setup_test_db();

    // Seed older rows that predate the work rule: a novel holding a child container and a poem
    db.execute(
        "INSERT INTO containers (id, universe_id, parent_container_id, container_type, title, description, \"order\", created_at, updated_at)
         VALUES (?1, ?2, NULL, 'novel', 'Legacy Novel With Child', NULL, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
        params!["legacy-novel-1", "universe-1"],
    )
    .unwrap();
    db.execute(
        "INSERT INTO containers (id, universe_id, parent_container_id, container_type, title, description, \"order\", created_at, updated_at)
         VALUES (?1, ?2, ?3, 'novel', 'Nested Child', NULL, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
        params!["legacy-child-1", "universe-1", "legacy-novel-1"],
    )
    .unwrap();

    // Saving title while keeping the same kind goes through
    let saved_container = container_service::update_container(
        &db,
        "legacy-novel-1",
        UpdateContainerInput {
            title: Some("Legacy Novel Renamed".to_string()),
            description: None,
            container_type: Some("novel".to_string()),
            order: None,
        },
    )
    .unwrap();
    assert_eq!(saved_container.title, "Legacy Novel Renamed");
    assert_eq!(saved_container.container_type, "novel");

    // Changing to a different work kind is still refused
    let changed_kind_err = container_service::update_container(
        &db,
        "legacy-novel-1",
        UpdateContainerInput {
            title: None,
            description: None,
            container_type: Some("screenplay".to_string()),
            order: None,
        },
    )
    .unwrap_err();
    assert_eq!(
        changed_kind_err,
        CommandError::Refusal(
            "Cannot change to Screenplay because this container holds child containers. A Screenplay holds only scenes."
                .to_string()
        )
    );

    // Seed an older novel holding a poem story
    db.execute(
        "INSERT INTO containers (id, universe_id, parent_container_id, container_type, title, description, \"order\", created_at, updated_at)
         VALUES (?1, ?2, NULL, 'novel', 'Legacy Novel With Poem', NULL, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
        params!["legacy-novel-2", "universe-1"],
    )
    .unwrap();
    db.execute(
        "INSERT INTO stories (id, universe_id, container_id, title, description, story_type, status, word_count, variation_group_id, variation_type, created_at, updated_at, last_edited_at, version)
         VALUES (?1, ?2, ?3, 'Old Poem', '', 'poem', 'draft', 0, 'vg-legacy', 'original', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 1)",
        params!["legacy-poem-1", "universe-1", "legacy-novel-2"],
    )
    .unwrap();

    // Saving the novel without changing kind succeeds
    let saved_poem_novel = container_service::update_container(
        &db,
        "legacy-novel-2",
        UpdateContainerInput {
            title: Some("Legacy Novel With Poem Renamed".to_string()),
            description: None,
            container_type: Some("novel".to_string()),
            order: None,
        },
    )
    .unwrap();
    assert_eq!(saved_poem_novel.title, "Legacy Novel With Poem Renamed");

    // Saving the poem without changing its story type succeeds
    let saved_poem = story_service::update_story(
        &db,
        "legacy-poem-1",
        UpdateStoryInput {
            title: Some("Old Poem Revised".to_string()),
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
    )
    .unwrap();
    assert_eq!(saved_poem.title, "Old Poem Revised");
    assert_eq!(saved_poem.story_type, StoryType::Poem);

    // Changing the poem to another disallowed type is still refused
    let wrong_change = story_service::update_story(
        &db,
        "legacy-poem-1",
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
        wrong_change,
        CommandError::Refusal("A story inside a Novel must be a chapter.".to_string())
    );

    // Correcting the poem to the work's part type succeeds
    let corrected = story_service::update_story(
        &db,
        "legacy-poem-1",
        UpdateStoryInput {
            title: None,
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
    assert_eq!(corrected.story_type, StoryType::Chapter);
}

#[test]
fn container_kinds_003_grouping_accepts_any_containers_and_stories_together() {
    let (db, _temp_dir) = setup_test_db();

    for grouping_kind in ["series", "collection"] {
        let grouping = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: grouping_kind.to_string(),
                title: format!("My {grouping_kind}"),
                description: None,
                order: None,
            },
        )
        .unwrap();

        // Add containers of every defined kind inside the grouping
        for child_kind in ["novel", "screenplay", "series", "collection"] {
            let child = container_service::create_container(
                &db,
                CreateContainerInput {
                    universe_id: "universe-1".to_string(),
                    parent_container_id: Some(grouping.id.clone()),
                    container_type: child_kind.to_string(),
                    title: format!("Child {child_kind}"),
                    description: None,
                    order: None,
                },
            );
            assert!(
                child.is_ok(),
                "{grouping_kind} must accept child container of kind '{child_kind}'"
            );
        }

        // Add stories of every story type alongside those child containers
        let all_story_types = [
            StoryType::Chapter,
            StoryType::ShortStory,
            StoryType::Scene,
            StoryType::Episode,
            StoryType::Poem,
            StoryType::Outline,
            StoryType::Treatment,
            StoryType::Script,
        ];
        for (index, story_type) in all_story_types.iter().enumerate() {
            let story = story_service::create_story(
                &db,
                make_story_input(
                    &format!("Story {index}"),
                    Some(story_type.clone()),
                    Some(grouping.id.clone()),
                ),
            );
            assert!(
                story.is_ok(),
                "{grouping_kind} must accept story of type '{story_type:?}' alongside containers"
            );
        }

        // And adding another container after stories already exist still succeeds
        let later_container = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: Some(grouping.id.clone()),
                container_type: "novel".to_string(),
                title: "Later Book".to_string(),
                description: None,
                order: None,
            },
        );
        assert!(later_container.is_ok());

        let child_containers = ContainerRepository::list_children(&db, &grouping.id).unwrap();
        let child_stories = StoryRepository::list_by_container(&db, &grouping.id).unwrap();
        assert_eq!(child_containers.len(), 5);
        assert_eq!(child_stories.len(), all_story_types.len());
    }
}

#[test]
fn container_kinds_003_grouping_enforces_nesting_depth_limit() {
    let (db, _temp_dir) = setup_test_db();

    let mut parent_id: Option<String> = None;
    for level in 0..10 {
        let created = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: parent_id.clone(),
                container_type: "collection".to_string(),
                title: format!("Level {level}"),
                description: None,
                order: None,
            },
        )
        .unwrap();
        parent_id = Some(created.id);
    }

    let too_deep = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: parent_id,
            container_type: "collection".to_string(),
            title: "Level 10".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap_err();
    assert_eq!(
        too_deep,
        CommandError::Refusal(
            "Maximum container nesting depth of 10 levels exceeded. Current depth: 10".to_string()
        )
    );
}

#[test]
fn container_view_003_reordering_containers_and_stories_persists_across_restart() {
    let temp_dir = TempDir::new().unwrap();
    let db_path = temp_dir.path().join("restart.db");

    let (
        novel_id,
        ch1_id,
        ch2_id,
        ch3_id,
        series_id,
        book1_id,
        book2_id,
        book3_id,
        ep1_id,
        ep2_id,
        ep3_id,
    ) = {
        let db = Database::new(db_path.clone()).unwrap();
        {
            let conn = db.connection();
            let conn = conn.lock().unwrap();
            bright_tauri_lib::db::migrations::run_migrations(&conn).unwrap();
        }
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

        // Work with two chapters, reordered, then a third chapter appended at the end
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
        let ch1 = story_service::create_story(
            &db,
            make_story_input(
                "Chapter 1",
                Some(StoryType::Chapter),
                Some(novel.id.clone()),
            ),
        )
        .unwrap();
        let ch2 = story_service::create_story(
            &db,
            make_story_input(
                "Chapter 2",
                Some(StoryType::Chapter),
                Some(novel.id.clone()),
            ),
        )
        .unwrap();
        ContainerRepository::reorder_children(&db, &novel.id, vec![ch2.id.clone(), ch1.id.clone()])
            .unwrap();
        let ch3 = story_service::create_story(
            &db,
            make_story_input(
                "Chapter 3",
                Some(StoryType::Chapter),
                Some(novel.id.clone()),
            ),
        )
        .unwrap();

        // Grouping with two child containers and two child stories, reordered, then new children appended
        let series = container_service::create_container(
            &db,
            CreateContainerInput {
                universe_id: "universe-1".to_string(),
                parent_container_id: None,
                container_type: "series".to_string(),
                title: "The Tides".to_string(),
                description: None,
                order: None,
            },
        )
        .unwrap();
        let book1 = container_service::create_container(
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
        let book2 = container_service::create_container(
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
        let ep1 = story_service::create_story(
            &db,
            make_story_input(
                "Episode 1",
                Some(StoryType::Episode),
                Some(series.id.clone()),
            ),
        )
        .unwrap();
        let ep2 = story_service::create_story(
            &db,
            make_story_input(
                "Episode 2",
                Some(StoryType::Episode),
                Some(series.id.clone()),
            ),
        )
        .unwrap();
        ContainerRepository::reorder_children(
            &db,
            &series.id,
            vec![
                book2.id.clone(),
                book1.id.clone(),
                ep2.id.clone(),
                ep1.id.clone(),
            ],
        )
        .unwrap();
        let book3 = container_service::create_container(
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
        let ep3 = story_service::create_story(
            &db,
            make_story_input(
                "Episode 3",
                Some(StoryType::Episode),
                Some(series.id.clone()),
            ),
        )
        .unwrap();

        let chapters_before = StoryRepository::list_by_container(&db, &novel.id).unwrap();
        let chapter_ids_before: Vec<&str> = chapters_before.iter().map(|s| s.id.as_str()).collect();
        assert_eq!(
            chapter_ids_before,
            vec![ch2.id.as_str(), ch1.id.as_str(), ch3.id.as_str()]
        );

        let containers_before = ContainerRepository::list_children(&db, &series.id).unwrap();
        let container_ids_before: Vec<&str> =
            containers_before.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(
            container_ids_before,
            vec![book2.id.as_str(), book1.id.as_str(), book3.id.as_str()]
        );

        let stories_before = StoryRepository::list_by_container(&db, &series.id).unwrap();
        let story_ids_before: Vec<&str> = stories_before.iter().map(|s| s.id.as_str()).collect();
        assert_eq!(
            story_ids_before,
            vec![ep2.id.as_str(), ep1.id.as_str(), ep3.id.as_str()]
        );

        (
            novel.id, ch1.id, ch2.id, ch3.id, series.id, book1.id, book2.id, book3.id, ep1.id,
            ep2.id, ep3.id,
        )
    };

    // Reopen a fresh SQLite connection to simulate restarting the app
    let reopened = Database::new(db_path).unwrap();

    let chapters = StoryRepository::list_by_container(&reopened, &novel_id).unwrap();
    let chapter_ids: Vec<&str> = chapters.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(
        chapter_ids,
        vec![ch2_id.as_str(), ch1_id.as_str(), ch3_id.as_str()]
    );

    let child_containers = ContainerRepository::list_children(&reopened, &series_id).unwrap();
    let child_container_ids: Vec<&str> = child_containers.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(
        child_container_ids,
        vec![book2_id.as_str(), book1_id.as_str(), book3_id.as_str()]
    );

    let child_stories = StoryRepository::list_by_container(&reopened, &series_id).unwrap();
    let child_story_ids: Vec<&str> = child_stories.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(
        child_story_ids,
        vec![ep2_id.as_str(), ep1_id.as_str(), ep3_id.as_str()]
    );
}

#[test]
fn container_view_001_002_children_created_inside_a_container_always_take_the_parents_universe() {
    let (db, _temp_dir) = setup_test_db();

    db.execute(
        "INSERT INTO universes (id, name, description, created_at, updated_at, status)
         VALUES (?, ?, ?, ?, ?, ?)",
        params![
            "universe-2",
            "Inland Peaks",
            "Mountain stories",
            "2026-01-20T10:00:00Z",
            "2026-01-20T10:00:00Z",
            "active"
        ],
    )
    .unwrap();

    let series = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-1".to_string(),
            parent_container_id: None,
            container_type: "series".to_string(),
            title: "Coastal Chronicles".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap();

    // Creating a child container with a mismatched universe_id stores the parent's universe
    let child_novel = container_service::create_container(
        &db,
        CreateContainerInput {
            universe_id: "universe-2".to_string(),
            parent_container_id: Some(series.id.clone()),
            container_type: "novel".to_string(),
            title: "Harbor Book".to_string(),
            description: None,
            order: None,
        },
    )
    .unwrap();
    assert_eq!(child_novel.universe_id, "universe-1");

    let universe_1_containers = ContainerRepository::list_by_universe(&db, "universe-1").unwrap();
    let universe_2_containers = ContainerRepository::list_by_universe(&db, "universe-2").unwrap();
    assert!(universe_1_containers.iter().any(|c| c.id == child_novel.id));
    assert!(universe_2_containers.is_empty());

    // Creating a story inside a work or grouping with a mismatched universe_id stores the parent's universe
    let mut chapter_input = make_story_input(
        "Chapter 1",
        Some(StoryType::Chapter),
        Some(child_novel.id.clone()),
    );
    chapter_input.universe_id = "universe-2".to_string();
    let chapter = story_service::create_story(&db, chapter_input).unwrap();
    assert_eq!(chapter.universe_id, "universe-1");

    let mut episode_input = make_story_input(
        "Episode 1",
        Some(StoryType::Episode),
        Some(series.id.clone()),
    );
    episode_input.universe_id = "universe-2".to_string();
    let episode = story_service::create_story(&db, episode_input).unwrap();
    assert_eq!(episode.universe_id, "universe-1");

    let universe_1_stories = StoryRepository::list_by_universe(&db, "universe-1").unwrap();
    let universe_2_stories = StoryRepository::list_by_universe(&db, "universe-2").unwrap();
    assert!(universe_1_stories.iter().any(|s| s.id == chapter.id));
    assert!(universe_1_stories.iter().any(|s| s.id == episode.id));
    assert!(universe_2_stories.is_empty());
}

fn invoke_ipc(
    webview: &tauri::WebviewWindow<tauri::test::MockRuntime>,
    cmd: &str,
    payload: serde_json::Value,
) -> Result<serde_json::Value, serde_json::Value> {
    let request = tauri::webview::InvokeRequest {
        cmd: cmd.to_string(),
        callback: tauri::ipc::CallbackFn(0),
        error: tauri::ipc::CallbackFn(1),
        url: "http://tauri.localhost".parse().unwrap(),
        body: tauri::ipc::InvokeBody::Json(payload),
        headers: Default::default(),
        invoke_key: tauri::test::INVOKE_KEY.to_string(),
    };
    let response = tauri::test::get_ipc_response(webview, request);
    match response {
        Ok(body) => Ok(body.deserialize().unwrap()),
        Err(value) => Err(value),
    }
}

#[test]
fn container_kinds_002_commands_tag_refusals_and_separate_technical_failures() {
    use serde_json::json;

    let (db, _temp_dir) = setup_test_db();
    let app = tauri::test::mock_builder()
        .manage(db)
        .invoke_handler(tauri::generate_handler![
            commands::create_container,
            commands::get_container,
            commands::update_container,
            commands::reorder_container_children,
            commands::create_story,
            commands::get_story,
            commands::update_story,
        ])
        .build(tauri::test::mock_context(tauri::test::noop_assets()))
        .unwrap();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", tauri::WebviewUrl::default())
        .build()
        .unwrap();

    // Seed a novel and a chapter via the real Tauri commands
    let novel = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "containerType": "novel",
                "title": "The Sea Wall"
            }
        }),
    )
    .unwrap();
    let novel_id = novel["id"].as_str().unwrap().to_string();

    let chapter = invoke_ipc(
        &webview,
        "create_story",
        json!({
            "input": {
                "universeId": "universe-1",
                "title": "Chapter 1",
                "description": "",
                "storyType": "chapter",
                "containerId": novel_id
            }
        }),
    )
    .unwrap();
    let chapter_id = chapter["id"].as_str().unwrap().to_string();

    // Authored refusals through the four refusable commands serialize as tagged refusal objects
    let update_story_refusal = invoke_ipc(
        &webview,
        "update_story",
        json!({
            "id": chapter_id,
            "input": {
                "storyType": "scene"
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        update_story_refusal,
        json!({
            "kind": "refusal",
            "message": "A story inside a Novel must be a chapter."
        })
    );

    let create_story_refusal = invoke_ipc(
        &webview,
        "create_story",
        json!({
            "input": {
                "universeId": "universe-1",
                "title": "Wrong Part",
                "description": "",
                "storyType": "scene",
                "containerId": novel_id
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        create_story_refusal,
        json!({
            "kind": "refusal",
            "message": "A Novel holds only chapters."
        })
    );

    let create_container_refusal = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "parentContainerId": novel_id,
                "containerType": "novel",
                "title": "Nested Novel"
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        create_container_refusal,
        json!({
            "kind": "refusal",
            "message": "A Novel holds only chapters, not child containers."
        })
    );

    let update_container_refusal = invoke_ipc(
        &webview,
        "update_container",
        json!({
            "id": novel_id,
            "input": {
                "containerType": "screenplay"
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        update_container_refusal,
        json!({
            "kind": "refusal",
            "message": "Cannot change to Screenplay because this container holds stories other than scenes. A Screenplay holds only scenes."
        })
    );

    // Technical failures: missing row on load, save, and reorder
    let missing_container_load = invoke_ipc(
        &webview,
        "get_container",
        json!({ "id": "missing-container" }),
    )
    .unwrap_err();
    assert_eq!(missing_container_load, json!("Query returned no rows"));

    let missing_story_load =
        invoke_ipc(&webview, "get_story", json!({ "id": "missing-story" })).unwrap_err();
    assert_eq!(missing_story_load, json!("Query returned no rows"));

    let missing_container_save = invoke_ipc(
        &webview,
        "update_container",
        json!({
            "id": "missing-container",
            "input": { "title": "Renamed" }
        }),
    )
    .unwrap_err();
    assert_eq!(
        missing_container_save,
        json!({
            "kind": "internal",
            "message": "Query returned no rows"
        })
    );

    let missing_container_settings_save = invoke_ipc(
        &webview,
        "update_container",
        json!({
            "id": "missing-container",
            "input": {
                "title": "Renamed",
                "containerType": "novel"
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        missing_container_settings_save,
        json!({
            "kind": "internal",
            "message": "Query returned no rows"
        })
    );

    let missing_story_save = invoke_ipc(
        &webview,
        "update_story",
        json!({
            "id": "missing-story",
            "input": { "title": "Renamed" }
        }),
    )
    .unwrap_err();
    assert_eq!(
        missing_story_save,
        json!({
            "kind": "internal",
            "message": "Query returned no rows"
        })
    );

    let missing_reorder_child = invoke_ipc(
        &webview,
        "reorder_container_children",
        json!({
            "parentId": novel_id,
            "childIds": ["missing-child"]
        }),
    )
    .unwrap_err();
    assert_eq!(missing_reorder_child, json!("Query returned no rows"));

    // Technical failures: foreign key constraint failure on nonexistent universe
    let fk_container = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "missing-universe",
                "containerType": "novel",
                "title": "Orphan Novel"
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        fk_container,
        json!({
            "kind": "internal",
            "message": "FOREIGN KEY constraint failed"
        })
    );

    let fk_story = invoke_ipc(
        &webview,
        "create_story",
        json!({
            "input": {
                "universeId": "missing-universe",
                "title": "Orphan Story",
                "description": "",
                "storyType": "short-story"
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        fk_story,
        json!({
            "kind": "internal",
            "message": "FOREIGN KEY constraint failed"
        })
    );

    // Technical failures: Tauri argument deserialization error (u32 overflow)
    let create_arg_err = invoke_ipc(
        &webview,
        "create_story",
        json!({
            "input": {
                "universeId": "universe-1",
                "title": "Long Story",
                "description": "",
                "storyType": "short-story",
                "targetWordCount": 5000000000_u64
            }
        }),
    )
    .unwrap_err();
    let create_arg_msg = create_arg_err
        .as_str()
        .expect("Tauri argument error should serialize as a plain string");
    assert!(
        create_arg_msg.contains("invalid args `input` for command `create_story`")
            && create_arg_msg.contains("5000000000")
            && create_arg_msg.contains("expected u32"),
        "unexpected create_story argument error: {create_arg_msg}"
    );

    let update_arg_err = invoke_ipc(
        &webview,
        "update_story",
        json!({
            "id": chapter_id,
            "input": {
                "targetWordCount": 5000000000_u64
            }
        }),
    )
    .unwrap_err();
    let update_arg_msg = update_arg_err
        .as_str()
        .expect("Tauri argument error should serialize as a plain string");
    assert!(
        update_arg_msg.contains("invalid args `input` for command `update_story`")
            && update_arg_msg.contains("5000000000")
            && update_arg_msg.contains("expected u32"),
        "unexpected update_story argument error: {update_arg_msg}"
    );
}

#[test]
fn container_kinds_001_create_container_command_validates_kinds_titles_and_child_order() {
    use serde_json::json;

    let (db, _temp_dir) = setup_test_db();
    let app = tauri::test::mock_builder()
        .manage(db)
        .invoke_handler(tauri::generate_handler![commands::create_container])
        .build(tauri::test::mock_context(tauri::test::noop_assets()))
        .unwrap();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", tauri::WebviewUrl::default())
        .build()
        .unwrap();

    let unknown_kind = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "containerType": "saga",
                "title": "Unknown Kind"
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        unknown_kind,
        json!({
            "kind": "refusal",
            "message": "Invalid container type: saga. Must be one of: novel, screenplay, series, collection"
        })
    );

    let blank_title = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "containerType": "novel",
                "title": "  "
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        blank_title,
        json!({
            "kind": "refusal",
            "message": "Title cannot be empty"
        })
    );

    let long_title = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "containerType": "novel",
                "title": "a".repeat(256)
            }
        }),
    )
    .unwrap_err();
    assert_eq!(
        long_title,
        json!({
            "kind": "refusal",
            "message": "Title too long (max 255 characters)"
        })
    );

    let series = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "containerType": "series",
                "title": "Harbor Cycle"
            }
        }),
    )
    .unwrap();
    let series_id = series["id"].as_str().unwrap().to_string();

    let first_child = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "parentContainerId": series_id,
                "containerType": "novel",
                "title": "Book One"
            }
        }),
    )
    .unwrap();
    let second_child = invoke_ipc(
        &webview,
        "create_container",
        json!({
            "input": {
                "universeId": "universe-1",
                "parentContainerId": series_id,
                "containerType": "novel",
                "title": "Book Two"
            }
        }),
    )
    .unwrap();

    assert_eq!(first_child["order"], json!(0));
    assert_eq!(second_child["order"], json!(1));
}
