use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::{error::AppError, AppState};

#[derive(Deserialize)]
pub struct CreateCategory {
    name: String,
    child_type: String,
    #[serde(default)]
    pos_x: i64,
    #[serde(default)]
    pos_y: i64,
}

pub async fn create(
    State(state): State<AppState>,
    Json(body): Json<CreateCategory>,
) -> Result<(StatusCode, Json<Value>), AppError> {
    if body.child_type != "model" && body.child_type != "unit" {
        return Err(AppError::bad_request("child_type must be 'model' or 'unit'"));
    }
    let id = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO category(id, name, child_type, pos_x, pos_y) VALUES (?, ?, ?, ?, ?)")
        .bind(&id)
        .bind(&body.name)
        .bind(&body.child_type)
        .bind(body.pos_x)
        .bind(body.pos_y)
        .execute(&state.db)
        .await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": id,
            "name": body.name,
            "child_type": body.child_type,
            "position": { "x": body.pos_x, "y": body.pos_y },
            "children": [],
        })),
    ))
}

#[derive(Deserialize)]
pub struct UpdateCategory {
    // child_type is intentionally immutable here: changing it would orphan
    // existing children of the old type. Covers rename, drag (position), and
    // drag-resize (width/height).
    name: Option<String>,
    pos_x: Option<i64>,
    pos_y: Option<i64>,
    width: Option<i64>,
    height: Option<i64>,
}

type CategoryRow = (String, String, i64, i64, Option<i64>, Option<i64>);

pub async fn update(
    Path(id): Path<String>,
    State(state): State<AppState>,
    Json(body): Json<UpdateCategory>,
) -> Result<Json<Value>, AppError> {
    let current: Option<CategoryRow> = sqlx::query_as(
        "SELECT name, child_type, pos_x, pos_y, width, height FROM category WHERE id = ?",
    )
    .bind(&id)
    .fetch_optional(&state.db)
    .await?;
    let Some((name, child_type, pos_x, pos_y, width, height)) = current else {
        return Err(AppError::not_found("category not found"));
    };

    let name = body.name.unwrap_or(name);
    let pos_x = body.pos_x.unwrap_or(pos_x);
    let pos_y = body.pos_y.unwrap_or(pos_y);
    let width = body.width.or(width);
    let height = body.height.or(height);

    sqlx::query(
        "UPDATE category SET name = ?, pos_x = ?, pos_y = ?, width = ?, height = ? WHERE id = ?",
    )
    .bind(&name)
    .bind(pos_x)
    .bind(pos_y)
    .bind(width)
    .bind(height)
    .bind(&id)
    .execute(&state.db)
    .await?;

    Ok(Json(json!({
        "id": id,
        "name": name,
        "child_type": child_type,
        "position": { "x": pos_x, "y": pos_y },
        "width": width,
        "height": height,
    })))
}

pub async fn delete(
    Path(id): Path<String>,
    State(state): State<AppState>,
) -> Result<StatusCode, AppError> {
    // FK ON DELETE CASCADE removes child units/models and incident edges.
    let res = sqlx::query("DELETE FROM category WHERE id = ?")
        .bind(&id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::not_found("category not found"));
    }
    Ok(StatusCode::NO_CONTENT)
}
