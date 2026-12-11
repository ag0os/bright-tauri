//! Contract tests for containers (docs/contracts/containers.md).

use bright_tauri_lib::db::Database;
use bright_tauri_lib::models::{
    ContainerKindCategory, CreateContainerInput, CreateStoryInput, StoryType, UpdateContainerInput,
    UpdateStoryInput,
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
    assert!(wrong_story_in_novel.contains("Novel holds only chapters"));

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
    assert!(child_container_in_novel.contains("Novel holds only chapters"));

    // Changing a story inside a work to another type is refused
    let wrong_update = StoryRepository::update(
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
    .unwrap_err()
    .to_string();
    assert!(wrong_update.contains("story inside a Novel must be a chapter"));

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
    assert!(chapter_in_screenplay.contains("Screenplay holds only scenes"));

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
    assert!(container_in_screenplay.contains("Screenplay holds only scenes"));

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
    assert!(kind_mismatch.contains("Cannot change to Screenplay"));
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
fn container_view_003_reordering_containers_and_stories_persists_across_restart() {
    let temp_dir = TempDir::new().unwrap();
    let db_path = temp_dir.path().join("restart.db");

    let (novel_id, ch1_id, ch2_id, series_id, book1_id, book2_id, ep1_id, ep2_id) = {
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

        // Work with two chapters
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

        // Grouping with two child containers and two child stories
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

        (
            novel.id, ch1.id, ch2.id, series.id, book1.id, book2.id, ep1.id, ep2.id,
        )
    };

    // Reopen a fresh SQLite connection to simulate restarting the app
    let reopened = Database::new(db_path).unwrap();

    let chapters = StoryRepository::list_by_container(&reopened, &novel_id).unwrap();
    let chapter_ids: Vec<&str> = chapters.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(chapter_ids, vec![ch2_id.as_str(), ch1_id.as_str()]);

    let child_containers = ContainerRepository::list_children(&reopened, &series_id).unwrap();
    let child_container_ids: Vec<&str> = child_containers.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(
        child_container_ids,
        vec![book2_id.as_str(), book1_id.as_str()]
    );

    let child_stories = StoryRepository::list_by_container(&reopened, &series_id).unwrap();
    let child_story_ids: Vec<&str> = child_stories.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(child_story_ids, vec![ep2_id.as_str(), ep1_id.as_str()]);
}
