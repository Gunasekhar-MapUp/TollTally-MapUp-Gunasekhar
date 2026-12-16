//! GET /vehicles?from=&to= : each vehicle with its trips, tolls and cost (every vehicle, even one with no trips).
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::doc;
use serde_json::{Value, json};
use tolltally_api::{ApiError, aggregate, date_filter, param, serve};

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(vehicles).await
}

async fn vehicles(db: Database, req: Request) -> Result<Value, ApiError> {
    let filter = date_filter(&req)?;
    let rows = aggregate(&db, "vehicles", vec![
        doc! { "$lookup": {
            "from": "trips", "localField": "_id", "foreignField": "vehicle_id", "as": "t",
            "pipeline": [
                { "$match": filter },
                { "$group": {
                    "_id": null,
                    "trips": { "$sum": 1 },
                    "toll_count": { "$sum": "$toll_count" },
                    "cost": { "$sum": "$toll_cost" },
                    "cost_max": { "$sum": "$toll_cost_max" },
                    "distance_km": { "$sum": "$distance_km" },
                } },
            ],
        } },
        doc! { "$unwind": { "path": "$t", "preserveNullAndEmptyArrays": true } },
        doc! { "$project": {
            "_id": 0, "vehicle_id": "$_id", "vehicle_type": 1,
            "trips": { "$ifNull": ["$t.trips", 0] },
            "toll_count": { "$ifNull": ["$t.toll_count", 0] },
            "cost": { "$round": [{ "$ifNull": ["$t.cost", 0] }, 2] },
            "cost_max": { "$round": [{ "$ifNull": ["$t.cost_max", 0] }, 2] },
            "distance_km": { "$round": [{ "$ifNull": ["$t.distance_km", 0] }, 1] },
        } },
        doc! { "$sort": { "cost": -1, "vehicle_id": 1 } },
    ])
    .await?;
    Ok(json!({ "from": param(&req, "from"), "to": param(&req, "to"), "dates": param(&req, "dates"), "count": rows.len(), "vehicles": rows }))
}
