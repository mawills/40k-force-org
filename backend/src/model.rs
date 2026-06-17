use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{error::AppError, AppState};

/// A model's parent: exactly one of a model-typed category or a unit. Validates
/// the "exactly one" rule and that the referenced parent exists and is eligible.
async fn resolve_parent(
    state: &AppState,
    category_id: Option<String>,
    unit_id: Option<String>,
) -> Result<(Option<String>, Option<String>), AppError> {
    match (category_id, unit_id) {
        (Some(_), Some(_)) => Err(AppError::bad_request(
            "provide exactly one of category_id or unit_id",
        )),
        (None, None) => Err(AppError::bad_request(
            "a model must have a parent (category_id or unit_id)",
        )),
        (Some(cid), None) => {
            let child_type: Option<String> =
                sqlx::query_scalar("SELECT child_type FROM category WHERE id = ?")
                    .bind(&cid)
                    .fetch_optional(&state.db)
                    .await?;
            match child_type {
                None => Err(AppError::bad_request("parent category not found")),
                Some(t) if t != "model" => {
                    Err(AppError::bad_request("parent category does not accept models"))
                }
                Some(_) => Ok((Some(cid), None)),
            }
        }
        (None, Some(uid)) => {
            let exists: Option<i64> = sqlx::query_scalar("SELECT 1 FROM unit WHERE id = ?")
                .bind(&uid)
                .fetch_optional(&state.db)
                .await?;
            match exists {
                None => Err(AppError::bad_request("parent unit not found")),
                Some(_) => Ok((None, Some(uid))),
            }
        }
    }
}

#[derive(Deserialize)]
pub struct CreateModel {
    id: i64,
    name: String,
    #[serde(rename = "type")]
    type_: Option<String>,
    lore: Option<String>,
    image_url: Option<String>,
    // Omitted by the viewer's create flow; when absent the model is appended
    // after its current siblings so models keep the order they were entered in.
    sort_order: Option<i64>,
    category_id: Option<String>,
    unit_id: Option<String>,
}

pub async fn create(
    State(state): State<AppState>,
    Json(body): Json<CreateModel>,
) -> Result<(StatusCode, Json<Value>), AppError> {
    if !(0..=9999).contains(&body.id) {
        return Err(AppError::bad_request(
            "model id must be a 4-digit number (0000-9999)",
        ));
    }
    let (category_id, unit_id) =
        resolve_parent(&state, body.category_id, body.unit_id).await?;

    let taken: Option<i64> = sqlx::query_scalar("SELECT 1 FROM model WHERE id = ?")
        .bind(body.id)
        .fetch_optional(&state.db)
        .await?;
    if taken.is_some() {
        return Err(AppError::conflict(format!(
            "model id {} is already in use",
            body.id
        )));
    }

    // Default sort_order to "end of this container" so newly added models keep
    // entry order; an explicit value (e.g. from drag-reorder) is honored as-is.
    let sort_order = match body.sort_order {
        Some(s) => s,
        None => {
            let max: Option<i64> = sqlx::query_scalar(
                "SELECT MAX(sort_order) FROM model WHERE category_id IS ? AND unit_id IS ?",
            )
            .bind(&category_id)
            .bind(&unit_id)
            .fetch_one(&state.db)
            .await?;
            max.map_or(0, |m| m + 1)
        }
    };

    sqlx::query(
        "INSERT INTO model(id, category_id, unit_id, name, type, lore, image_url, sort_order) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(body.id)
    .bind(&category_id)
    .bind(&unit_id)
    .bind(&body.name)
    .bind(&body.type_)
    .bind(&body.lore)
    .bind(&body.image_url)
    .bind(sort_order)
    .execute(&state.db)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": body.id,
            "category_id": category_id,
            "unit_id": unit_id,
            "name": body.name,
            "type": body.type_,
            "lore": body.lore,
            "image_url": body.image_url,
            "sort_order": sort_order,
        })),
    ))
}

#[derive(Deserialize)]
pub struct UpdateModel {
    name: Option<String>,
    #[serde(rename = "type")]
    type_: Option<String>,
    lore: Option<String>,
    image_url: Option<String>,
    sort_order: Option<i64>,
    // If either is provided, the model is re-parented (and the other is cleared).
    category_id: Option<String>,
    unit_id: Option<String>,
}

type ModelRow = (
    Option<String>,
    Option<String>,
    String,
    Option<String>,
    Option<String>,
    Option<String>,
    i64,
);

pub async fn update(
    Path(id): Path<i64>,
    State(state): State<AppState>,
    Json(body): Json<UpdateModel>,
) -> Result<Json<Value>, AppError> {
    let current: Option<ModelRow> = sqlx::query_as(
        "SELECT category_id, unit_id, name, type, lore, image_url, sort_order \
         FROM model WHERE id = ?",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?;
    let Some((category_id, unit_id, name, type_, lore, image_url, sort_order)) = current else {
        return Err(AppError::not_found("model not found"));
    };

    // Re-parent only when the request names a new parent; otherwise keep current.
    let (category_id, unit_id) = if body.category_id.is_some() || body.unit_id.is_some() {
        resolve_parent(&state, body.category_id, body.unit_id).await?
    } else {
        (category_id, unit_id)
    };
    let name = body.name.unwrap_or(name);
    let type_ = body.type_.or(type_);
    let lore = body.lore.or(lore);
    let image_url = body.image_url.or(image_url);
    let sort_order = body.sort_order.unwrap_or(sort_order);

    sqlx::query(
        "UPDATE model SET category_id = ?, unit_id = ?, name = ?, type = ?, lore = ?, \
         image_url = ?, sort_order = ? WHERE id = ?",
    )
    .bind(&category_id)
    .bind(&unit_id)
    .bind(&name)
    .bind(&type_)
    .bind(&lore)
    .bind(&image_url)
    .bind(sort_order)
    .bind(id)
    .execute(&state.db)
    .await?;

    Ok(Json(json!({
        "id": id,
        "category_id": category_id,
        "unit_id": unit_id,
        "name": name,
        "type": type_,
        "lore": lore,
        "image_url": image_url,
        "sort_order": sort_order,
    })))
}

pub async fn delete(
    Path(id): Path<i64>,
    State(state): State<AppState>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM model WHERE id = ?")
        .bind(id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::not_found("model not found"));
    }
    Ok(StatusCode::NO_CONTENT)
}
