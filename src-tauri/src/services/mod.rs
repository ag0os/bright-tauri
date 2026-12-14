pub mod container_service;
pub mod story_service;
pub mod story_snapshot_service;
pub mod story_version_service;

use crate::models::CommandError;

/// Map a repository error into `CommandError::Refusal` for domain validation
/// failures (unwrapping the rusqlite variant prefix) and `CommandError::Internal`
/// for database or other technical failures.
pub(crate) fn format_repo_error(err: rusqlite::Error) -> CommandError {
    match err {
        rusqlite::Error::InvalidParameterName(msg) => CommandError::Refusal(msg),
        other => CommandError::Internal(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_format_repo_error_tags_validation_as_refusal_and_other_errors_as_internal() {
        let validation =
            rusqlite::Error::InvalidParameterName("A Novel holds only chapters.".to_string());
        assert_eq!(
            format_repo_error(validation),
            CommandError::Refusal("A Novel holds only chapters.".to_string())
        );

        let missing = rusqlite::Error::QueryReturnedNoRows;
        assert_eq!(
            format_repo_error(missing),
            CommandError::Internal(rusqlite::Error::QueryReturnedNoRows.to_string())
        );
    }
}
