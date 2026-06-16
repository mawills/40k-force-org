use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::{error::AppError, AppState};

/// Confirms a category exists and accepts units; returns a clean 4xx otherwise.
async fn assert_unit_category(state: &AppState, category_id: &str) -> Result<(), AppError> {
    let child_type: Option<String> =
        sqlx::query_scalar("SELECT child_type FROM category WHERE id = ?")
            .bind(category_id)
            .fetch_optional(&state.db)
            .await?;
    match child_type {
        None => Err(AppError::bad_request("parent category not found")),
        Some(t) if t != "unit" => {
            Err(AppError::bad_request("parent category does not accept units"))
        }
        Some(_) => Ok(()),
    }
}

#[derive(Deserialize)]
pub struct CreateUnit {
    category_id: String,
    name: String,
    #[serde(rename = "type")]
    type_: String,
    image_url: Option<String>,
    lore: Option<String>,
    #[serde(default)]
    sort_order: i64,
}

pub async fn create(
    State(state): State<AppState>,
    Json(body): Json<CreateUnit>,
) -> Result<(StatusCode, Json<Value>), AppError> {
    assert_unit_category(&state, &body.category_id).await?;

    let id = Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO unit(id, category_id, name, type, image_url, lore, sort_order) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&body.category_id)
    .bind(&body.name)
    .bind(&body.type_)
    .bind(&body.image_url)
    .bind(&body.lore)
    .bind(body.sort_order)
    .execute(&state.db)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "id": id,
            "category_id": body.category_id,
            "name": body.name,
            "type": body.type_,
            "image_url": body.image_url,
            "lore": body.lore,
            "sort_order": body.sort_order,
        })),
    ))
}

#[derive(Deserialize)]
pub struct UpdateUnit {
    category_id: Option<String>,
    name: Option<String>,
    #[serde(rename = "type")]
    type_: Option<String>,
    image_url: Option<String>,
    lore: Option<String>,
    sort_order: Option<i64>,
}

type UnitRow = (String, String, String, Option<String>, Option<String>, i64);

pub async fn update(
    Path(id): Path<String>,
    State(state): State<AppState>,
    Json(body): Json<UpdateUnit>,
) -> Result<Json<Value>, AppError> {
    let current: Option<UnitRow> = sqlx::query_as(
        "SELECT category_id, name, type, image_url, lore, sort_order FROM unit WHERE id = ?",
    )
    .bind(&id)
    .fetch_optional(&state.db)
    .await?;
    let Some((category_id, name, type_, image_url, lore, sort_order)) = current else {
        return Err(AppError::not_found("unit not found"));
    };

    let category_id = match body.category_id {
        Some(new_cat) if new_cat != category_id => {
            assert_unit_category(&state, &new_cat).await?;
            new_cat
        }
        Some(same) => same,
        None => category_id,
    };
    let name = body.name.unwrap_or(name);
    let type_ = body.type_.unwrap_or(type_);
    let image_url = body.image_url.or(image_url);
    let lore = body.lore.or(lore);
    let sort_order = body.sort_order.unwrap_or(sort_order);

    sqlx::query(
        "UPDATE unit SET category_id = ?, name = ?, type = ?, image_url = ?, lore = ?, \
         sort_order = ? WHERE id = ?",
    )
    .bind(&category_id)
    .bind(&name)
    .bind(&type_)
    .bind(&image_url)
    .bind(&lore)
    .bind(sort_order)
    .bind(&id)
    .execute(&state.db)
    .await?;

    Ok(Json(json!({
        "id": id,
        "category_id": category_id,
        "name": name,
        "type": type_,
        "image_url": image_url,
        "lore": lore,
        "sort_order": sort_order,
    })))
}

pub async fn delete(
    Path(id): Path<String>,
    State(state): State<AppState>,
) -> Result<StatusCode, AppError> {
    let res = sqlx::query("DELETE FROM unit WHERE id = ?")
        .bind(&id)
        .execute(&state.db)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::not_found("unit not found"));
    }
    Ok(StatusCode::NO_CONTENT)
}
