use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{error::AppError, AppState};

async fn category_exists(state: &AppState, id: &str) -> Result<bool, AppError> {
    let found: Option<i64> = sqlx::query_scalar("SELECT 1 FROM category WHERE id = ?")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    Ok(found.is_some())
}

#[derive(Deserialize)]
pub struct EdgeKey {
    source: String,
    target: String,
}

pub async fn create(
    State(state): State<AppState>,
    Json(body): Json<EdgeKey>,
) -> Result<(StatusCode, Json<Value>), AppError> {
    if body.source == body.target {
        return Err(AppError::bad_request("an edge cannot connect a category to itself"));
    }
    if !category_exists(&state, &body.source).await? {
        return Err(AppError::bad_request("source category not found"));
    }
    if !category_exists(&state, &body.target).await? {
        return Err(AppError::bad_request("target category not found"));
    }

    let dup: Option<i64> = sqlx::query_scalar(
        "SELECT 1 FROM edge WHERE source_category_id = ? AND target_category_id = ?",
    )
    .bind(&body.source)
    .bind(&body.target)
    .fetch_optional(&state.db)
    .await?;
    if dup.is_some() {
        return Err(AppError::conflict("edge already exists"));
    }

    sqlx::query("INSERT INTO edge(source_category_id, target_category_id) VALUES (?, ?)")
        .bind(&body.source)
        .bind(&body.target)
        .execute(&state.db)
        .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({ "source": body.source, "target": body.target })),
    ))
}

pub async fn delete(
    State(state): State<AppState>,
    Query(key): Query<EdgeKey>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM edge WHERE source_category_id = ? AND target_category_id = ?")
        .bind(&key.source)
        .bind(&key.target)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::not_found("edge not found"));
    }
    Ok(StatusCode::NO_CONTENT)
}
