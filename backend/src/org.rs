use std::collections::HashMap;

use axum::{extract::State, Json};
use serde::Serialize;

use crate::{error::AppError, AppState};

// ---- JSON response shape (what React Flow hydrates from) ----

#[derive(Serialize)]
pub struct OrgResponse {
    categories: Vec<Category>,
    edges: Vec<Edge>,
}

#[derive(Serialize)]
struct Category {
    id: String,
    name: String,
    child_type: String,
    position: Position,
    width: Option<i64>,
    height: Option<i64>,
    children: Vec<Child>,
}

#[derive(Serialize)]
struct Position {
    x: i64,
    y: i64,
}

/// A category's children are homogeneous, but each child is tagged with `kind`
/// so the TypeScript side gets a clean discriminated union.
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Child {
    Model(Model),
    Unit(Unit),
}

#[derive(Serialize)]
struct Model {
    id: i64,
    name: String,
    #[serde(rename = "type")]
    type_: Option<String>,
    lore: Option<String>,
    image_url: Option<String>,
}

#[derive(Serialize)]
struct Unit {
    id: String,
    name: String,
    #[serde(rename = "type")]
    type_: String,
    image_url: Option<String>,
    lore: Option<String>,
    models: Vec<Model>,
}

#[derive(Serialize)]
struct Edge {
    source: String,
    target: String,
}

// ---- DB row structs ----

#[derive(sqlx::FromRow)]
struct CategoryRow {
    id: String,
    name: String,
    child_type: String,
    pos_x: i64,
    pos_y: i64,
    width: Option<i64>,
    height: Option<i64>,
}

#[derive(sqlx::FromRow)]
struct UnitRow {
    id: String,
    category_id: String,
    name: String,
    #[sqlx(rename = "type")]
    type_: String,
    image_url: Option<String>,
    lore: Option<String>,
}

#[derive(sqlx::FromRow)]
struct ModelRow {
    id: i64,
    category_id: Option<String>,
    unit_id: Option<String>,
    name: String,
    #[sqlx(rename = "type")]
    type_: Option<String>,
    lore: Option<String>,
    image_url: Option<String>,
}

#[derive(sqlx::FromRow)]
struct EdgeRow {
    source_category_id: String,
    target_category_id: String,
}

/// GET /api/org — the full org tree (categories → units → models) + edges, in
/// one payload. Fetches each table flat, then assembles the nesting in memory.
pub async fn get_org(State(state): State<AppState>) -> Result<Json<OrgResponse>, AppError> {
    let cat_rows = sqlx::query_as::<_, CategoryRow>(
        "SELECT id, name, child_type, pos_x, pos_y, width, height FROM category ORDER BY name",
    )
    .fetch_all(&state.db)
    .await?;

    let unit_rows = sqlx::query_as::<_, UnitRow>(
        "SELECT id, category_id, name, type, image_url, lore FROM unit ORDER BY sort_order, name",
    )
    .fetch_all(&state.db)
    .await?;

    let model_rows = sqlx::query_as::<_, ModelRow>(
        "SELECT id, category_id, unit_id, name, type, lore, image_url FROM model ORDER BY sort_order, id",
    )
    .fetch_all(&state.db)
    .await?;

    let edge_rows = sqlx::query_as::<_, EdgeRow>(
        "SELECT source_category_id, target_category_id FROM edge",
    )
    .fetch_all(&state.db)
    .await?;

    // Bucket models under their single parent (a unit, or a model-typed category).
    let mut models_by_unit: HashMap<String, Vec<Model>> = HashMap::new();
    let mut models_by_category: HashMap<String, Vec<Model>> = HashMap::new();
    for m in model_rows {
        let model = Model {
            id: m.id,
            name: m.name,
            type_: m.type_,
            lore: m.lore,
            image_url: m.image_url,
        };
        if let Some(uid) = m.unit_id {
            models_by_unit.entry(uid).or_default().push(model);
        } else if let Some(cid) = m.category_id {
            models_by_category.entry(cid).or_default().push(model);
        }
    }

    // Bucket units under their category, attaching each unit's models.
    let mut units_by_category: HashMap<String, Vec<Unit>> = HashMap::new();
    for u in unit_rows {
        let models = models_by_unit.remove(&u.id).unwrap_or_default();
        units_by_category
            .entry(u.category_id)
            .or_default()
            .push(Unit {
                id: u.id,
                name: u.name,
                type_: u.type_,
                image_url: u.image_url,
                lore: u.lore,
                models,
            });
    }

    let categories = cat_rows
        .into_iter()
        .map(|c| {
            let children = match c.child_type.as_str() {
                "unit" => units_by_category
                    .remove(&c.id)
                    .unwrap_or_default()
                    .into_iter()
                    .map(Child::Unit)
                    .collect(),
                _ => models_by_category
                    .remove(&c.id)
                    .unwrap_or_default()
                    .into_iter()
                    .map(Child::Model)
                    .collect(),
            };
            Category {
                id: c.id,
                name: c.name,
                child_type: c.child_type,
                position: Position {
                    x: c.pos_x,
                    y: c.pos_y,
                },
                width: c.width,
                height: c.height,
                children,
            }
        })
        .collect();

    let edges = edge_rows
        .into_iter()
        .map(|e| Edge {
            source: e.source_category_id,
            target: e.target_category_id,
        })
        .collect();

    Ok(Json(OrgResponse { categories, edges }))
}
