//! GET /tolls?vehicle=&from=&to=&page=&page_size= : the tolls passed, in time order, a page at a time.
//! Only tolls that are paid (no express lanes), so `total` and `total_cost` match /summary for the same dates.
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::doc;
use serde_json::{Value, json};
use tolltally_api::{ApiError, aggregate, and, date_filter, paging, paid_only, param, serve, toll_fields};

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(tolls).await
}

async fn tolls(db: Database, req: Request) -> Result<Value, ApiError> {
    let mut filter = and(paid_only(), date_filter(&req)?);
    if let Some(vehicle) = param(&req, "vehicle") {
        filter = and(filter, doc! { "vehicle_id": vehicle });
    }
    let (skip, limit, page, page_size) = paging(&req)?;
    let rows = aggregate(&db, "tolls", vec![
        doc! { "$match": filter },
        doc! { "$facet": {
            "totals": [{ "$group": { "_id": null, "n": { "$sum": 1 }, "cost": { "$sum": "$cost" } } }],
            "tolls": [
                { "$sort": { "time": 1, "_id": 1 } },
                { "$skip": skip as i64 },
                { "$limit": limit },
                { "$project": toll_fields() },
            ],
        } },
    ])
    .await?;
    let mut answer = rows.into_iter().next().unwrap_or_default();
    let totals = &answer["totals"][0];
    let total_cost = (totals["cost"].as_f64().unwrap_or(0.0) * 100.0).round() / 100.0;
    Ok(json!({ "total": totals["n"].as_u64().unwrap_or(0), "total_cost": total_cost, "page": page,
               "page_size": page_size, "tolls": answer["tolls"].take() }))
}
