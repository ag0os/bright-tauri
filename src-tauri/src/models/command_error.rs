use serde::Serialize;
use ts_rs::TS;

/// Structured command error distinguishing author-readable domain refusals
/// from internal or database failures.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
#[ts(
    export,
    export_to = "../../src/types/",
    tag = "kind",
    content = "message",
    rename_all = "camelCase"
)]
pub enum CommandError {
    /// A refusal written for the author, shown verbatim on screen.
    Refusal(String),
    /// A database, repository, or internal failure, shown via a general screen message.
    Internal(String),
}
