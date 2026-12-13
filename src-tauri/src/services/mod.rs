pub mod container_service;
pub mod story_service;
pub mod story_snapshot_service;
pub mod story_version_service;

/// Convert a repository error into an author-facing message without internal
/// rusqlite variant prefixes for domain validation errors.
pub(crate) fn format_repo_error(err: rusqlite::Error) -> String {
    match err {
        rusqlite::Error::InvalidParameterName(msg) => msg,
        other => other.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_format_repo_error_unwraps_validation_messages_and_preserves_other_errors() {
        let validation =
            rusqlite::Error::InvalidParameterName("A Novel holds only chapters.".to_string());
        assert_eq!(
            format_repo_error(validation),
            "A Novel holds only chapters."
        );

        let missing = rusqlite::Error::QueryReturnedNoRows;
        assert_eq!(
            format_repo_error(missing),
            rusqlite::Error::QueryReturnedNoRows.to_string()
        );
    }
}
