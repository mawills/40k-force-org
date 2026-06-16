use sqlx::SqlitePool;
use uuid::Uuid;

/// Loads a small representative fixture, but only when the database is empty, so
/// it never clobbers real data. Exercises both category child types (a unit
/// container and a model container), units with models, and edges between
/// categories — enough to drive the frontend during development.
pub async fn seed_if_empty(db: &SqlitePool) -> anyhow::Result<()> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM category")
        .fetch_one(db)
        .await?;
    if count > 0 {
        return Ok(());
    }
    tracing::info!("empty database — loading seed fixture");

    let wolf_guard = Uuid::new_v4().to_string();
    let morkais = Uuid::new_v4().to_string();
    let blood_claws = Uuid::new_v4().to_string();
    // Positions are pixel coordinates (multiples of the 20px grid).
    insert_category(db, &wolf_guard, "Wolf Guard", "unit", 0, 0).await?;
    insert_category(db, &morkais, "Morkai's Teeth", "model", 560, 120).await?;
    insert_category(db, &blood_claws, "Blood Claws", "unit", 0, 360).await?;

    let anvil = Uuid::new_v4().to_string();
    let grey_spear = Uuid::new_v4().to_string();
    let thread_cutters = Uuid::new_v4().to_string();
    insert_unit(db, &anvil, &wolf_guard, "Anvil of Asaheim", "Terminator Pack",
        Some("Veterans in Tactical Dreadnought armour."), 0).await?;
    insert_unit(db, &grey_spear, &wolf_guard, "The Grey Spear", "Vanguard Pack",
        Some("Swift hunters who strike behind enemy lines."), 1).await?;
    insert_unit(db, &thread_cutters, &blood_claws, "Thread-cutters", "Blood Claws Pack",
        None, 0).await?;

    // Models inside units.
    insert_unit_model(db, 1001, &anvil, "Kraddi", Some("Wolf Guard"),
        Some("Bearer of the frost axe."), 0).await?;
    insert_unit_model(db, 1002, &anvil, "Faier Onceeye", Some("Wolf Guard"), None, 1).await?;
    insert_unit_model(db, 1003, &grey_spear, "Gudal", Some("Wolf Guard"), None, 0).await?;
    insert_unit_model(db, 1004, &thread_cutters, "Sven Bloodhowl", Some("Blood Claw"),
        Some("Eager for his first great kill."), 0).await?;
    insert_unit_model(db, 1005, &thread_cutters, "Vandar", Some("Blood Claw"), None, 1).await?;

    // Models held directly by a model-container category.
    insert_cat_model(db, 1010, &morkais, "Tyski", Some("Lone Wolf"),
        Some("Last of his pack."), 0).await?;
    insert_cat_model(db, 1011, &morkais, "Halgrim", Some("Lone Wolf"), None, 1).await?;
    insert_cat_model(db, 1012, &morkais, "Ulf Skullsplitter", None, None, 2).await?;

    insert_edge(db, &wolf_guard, &morkais).await?;
    insert_edge(db, &wolf_guard, &blood_claws).await?;

    tracing::info!("seed fixture loaded");
    Ok(())
}

async fn insert_category(
    db: &SqlitePool,
    id: &str,
    name: &str,
    child_type: &str,
    pos_x: i64,
    pos_y: i64,
) -> anyhow::Result<()> {
    sqlx::query("INSERT INTO category(id, name, child_type, pos_x, pos_y) VALUES (?, ?, ?, ?, ?)")
        .bind(id)
        .bind(name)
        .bind(child_type)
        .bind(pos_x)
        .bind(pos_y)
        .execute(db)
        .await?;
    Ok(())
}

async fn insert_unit(
    db: &SqlitePool,
    id: &str,
    category_id: &str,
    name: &str,
    type_: &str,
    lore: Option<&str>,
    sort_order: i64,
) -> anyhow::Result<()> {
    sqlx::query(
        "INSERT INTO unit(id, category_id, name, type, lore, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id)
    .bind(category_id)
    .bind(name)
    .bind(type_)
    .bind(lore)
    .bind(sort_order)
    .execute(db)
    .await?;
    Ok(())
}

async fn insert_unit_model(
    db: &SqlitePool,
    id: i64,
    unit_id: &str,
    name: &str,
    type_: Option<&str>,
    lore: Option<&str>,
    sort_order: i64,
) -> anyhow::Result<()> {
    sqlx::query(
        "INSERT INTO model(id, unit_id, name, type, lore, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id)
    .bind(unit_id)
    .bind(name)
    .bind(type_)
    .bind(lore)
    .bind(sort_order)
    .execute(db)
    .await?;
    Ok(())
}

async fn insert_cat_model(
    db: &SqlitePool,
    id: i64,
    category_id: &str,
    name: &str,
    type_: Option<&str>,
    lore: Option<&str>,
    sort_order: i64,
) -> anyhow::Result<()> {
    sqlx::query(
        "INSERT INTO model(id, category_id, name, type, lore, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id)
    .bind(category_id)
    .bind(name)
    .bind(type_)
    .bind(lore)
    .bind(sort_order)
    .execute(db)
    .await?;
    Ok(())
}

async fn insert_edge(db: &SqlitePool, source: &str, target: &str) -> anyhow::Result<()> {
    sqlx::query("INSERT INTO edge(source_category_id, target_category_id) VALUES (?, ?)")
        .bind(source)
        .bind(target)
        .execute(db)
        .await?;
    Ok(())
}
