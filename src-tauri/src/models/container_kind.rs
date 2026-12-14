use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::StoryType;

const CONTAINER_KINDS_JSON: &str = include_str!("../config/container_kinds.json");

/// Whether a container kind is a cohesive work holding only its parts,
/// or an open grouping that holds any containers and stories together.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/types/", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum ContainerKindCategory {
    Work,
    Grouping,
}

/// Bundled definition of one container kind, shared with the frontend via `list_container_kinds`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/types/", rename_all = "camelCase")]
#[serde(rename_all = "camelCase")]
pub struct ContainerKind {
    pub id: String,
    pub label: String,
    pub category: ContainerKindCategory,
    pub icon: String,
    pub part_story_type: Option<StoryType>,
    pub part_label: Option<String>,
    pub part_plural_label: Option<String>,
    pub preferred_story_type: Option<StoryType>,
    pub preferred_container_kind: Option<String>,
}

static CONTAINER_KINDS: OnceLock<Vec<ContainerKind>> = OnceLock::new();

/// Return the single bundled list of container kinds defined for the app.
pub fn container_kinds() -> &'static [ContainerKind] {
    CONTAINER_KINDS
        .get_or_init(|| {
            serde_json::from_str(CONTAINER_KINDS_JSON)
                .expect("Bundled container_kinds.json must be valid")
        })
        .as_slice()
}

/// Look up a container kind definition by its slug id.
pub fn find_container_kind(id: &str) -> Option<&'static ContainerKind> {
    container_kinds().iter().find(|kind| kind.id == id)
}

/// Comma-separated list of valid container kind ids for error messages.
pub fn valid_container_kind_list() -> String {
    container_kinds()
        .iter()
        .map(|kind| kind.id.as_str())
        .collect::<Vec<_>>()
        .join(", ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_container_kinds_definition_loads_expected_kinds() {
        let kinds = container_kinds();
        let ids: Vec<&str> = kinds.iter().map(|kind| kind.id.as_str()).collect();
        assert_eq!(ids, vec!["novel", "screenplay", "series", "collection"]);

        let novel = find_container_kind("novel").expect("novel kind must exist");
        assert_eq!(novel.label, "Novel");
        assert_eq!(novel.category, ContainerKindCategory::Work);
        assert_eq!(novel.icon, "book");
        assert_eq!(novel.part_story_type, Some(StoryType::Chapter));
        assert_eq!(novel.part_label.as_deref(), Some("Chapter"));
        assert_eq!(novel.part_plural_label.as_deref(), Some("Chapters"));

        let screenplay = find_container_kind("screenplay").expect("screenplay kind must exist");
        assert_eq!(screenplay.label, "Screenplay");
        assert_eq!(screenplay.category, ContainerKindCategory::Work);
        assert_eq!(screenplay.icon, "film-slate");
        assert_eq!(screenplay.part_story_type, Some(StoryType::Scene));
        assert_eq!(screenplay.part_label.as_deref(), Some("Scene"));
        assert_eq!(screenplay.part_plural_label.as_deref(), Some("Scenes"));

        let series = find_container_kind("series").expect("series kind must exist");
        assert_eq!(series.label, "Series");
        assert_eq!(series.category, ContainerKindCategory::Grouping);
        assert_eq!(series.icon, "books");
        assert_eq!(series.part_story_type, None);
        assert_eq!(series.preferred_story_type, Some(StoryType::Episode));
        assert_eq!(series.preferred_container_kind.as_deref(), Some("novel"));

        let collection = find_container_kind("collection").expect("collection kind must exist");
        assert_eq!(collection.label, "Collection");
        assert_eq!(collection.category, ContainerKindCategory::Grouping);
        assert_eq!(collection.icon, "folder-open");
        assert_eq!(collection.part_story_type, None);
        assert_eq!(collection.preferred_story_type, None);
        assert_eq!(collection.preferred_container_kind, None);
    }

    #[test]
    fn test_find_container_kind_rejects_unknown_id() {
        assert!(find_container_kind("book").is_none());
        assert!(find_container_kind("chapter").is_none());
        assert!(find_container_kind("").is_none());
    }

    #[test]
    fn test_valid_container_kind_list_formats_all_ids() {
        assert_eq!(
            valid_container_kind_list(),
            "novel, screenplay, series, collection"
        );
    }
}
