use axum::{
    extract::State,
    routing::{get, patch, post},
    Json, Router,
};
use serde_json::{json, Value};
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::SqlitePool;
use std::net::SocketAddr;
use std::str::FromStr;

mod category;
mod edge;
mod error;
mod model;
mod org;
mod seed;
mod unit;

#[derive(Clone)]
pub(crate) struct AppState {
    pub(crate) db: SqlitePool,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let database_url =
        std::env::var("DATABASE_URL").unwrap_or_else(|_| "sqlite://app.db?mode=rwc".into());

    // create_if_missing makes the .db file on first boot; foreign_keys enforces
    // the ON DELETE CASCADE / REFERENCES wiring (SQLite leaves it off by default).
    let connect_opts = SqliteConnectOptions::from_str(&database_url)?
        .create_if_missing(true)
        .foreign_keys(true);

    let db = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(connect_opts)
        .await?;

    sqlx::migrate!("./migrations").run(&db).await?;
    tracing::info!("migrations applied");

    seed::seed_if_empty(&db).await?;

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/org", get(org::get_org))
        .route("/api/categories", post(category::create))
        .route(
            "/api/categories/:id",
            patch(category::update).delete(category::delete),
        )
        .route("/api/units", post(unit::create))
        .route("/api/units/:id", patch(unit::update).delete(unit::delete))
        .route("/api/models", post(model::create))
        .route("/api/models/:id", patch(model::update).delete(model::delete))
        .route("/api/edges", post(edge::create).delete(edge::delete))
        .with_state(AppState { db });

    let addr = SocketAddr::from(([0, 0, 0, 0], 8080));
    tracing::info!("listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;
    Ok(())
}

async fn health(State(state): State<AppState>) -> Json<Value> {
    // Round-trips the pool so health reflects DB connectivity, not just the process.
    let db_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();
    Json(json!({ "status": "ok", "db": db_ok }))
}
