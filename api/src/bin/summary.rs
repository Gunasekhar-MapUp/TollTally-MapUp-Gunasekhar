//! GET /summary?from=&to=&express= : total toll cost, tolls, trips, and cost per vehicle. `express_lanes` is always
//! there: the express-lane tolls in these dates, whether they're counted in the totals or not.
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::doc;
use serde_json::{Value, json};
use tolltally_api::{ApiError, add_express, aggregate, and, date_filter, param, serve};

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(summary).await
}

async fn summary(db: Database, req: Request) -> Result<Value, ApiError> {
    let filter = date_filter(&req)?;
    let express = aggregate(&db, "tolls", vec![
        doc! { "$match": and(doc! { "express_lane": true }, filter.clone()) },
        doc! { "$group": { "_id": null, "tolls": { "$sum": 1 }, "cost": { "$sum": "$cost" },
                           "without_price": { "$sum": { "$cond": [{ "$eq": ["$cost", null] }, 1, 0] } } } },
        doc! { "$project": { "_id": 0, "tolls": 1, "cost": { "$round": ["$cost", 2] }, "without_price": 1 } },
    ])
    .await?;
    let mut pipeline = vec![doc! { "$match": filter }];
    pipeline.extend(add_express(&req)?);
    pipeline.push(
        doc! { "$facet": {
            "totals": [
                { "$group": {
                    "_id": null,
                    "trips": { "$sum": 1 },
                    "trips_not_priced": { "$sum": { "$cond": [{ "$eq": ["$status", "ok"] }, 0, 1] } },
                    "toll_count": { "$sum": "$toll_count" },
                    "total_cost": { "$sum": "$toll_cost" },
                    "total_cost_max": { "$sum": "$toll_cost_max" },
                    "distance_km": { "$sum": "$distance_km" },
                    "vehicles": { "$addToSet": "$vehicle_id" },
                    // the currencies the money is in (a trip with no tolls has no money in it)
                    "currencies": { "$addToSet": { "$cond": [{ "$gt": ["$toll_cost", 0] }, "$currency", "$$REMOVE"] } },
                } },
                { "$project": {
                    "_id": 0, "trips": 1, "trips_not_priced": 1, "toll_count": 1, "currencies": 1,
                    "total_cost": { "$round": ["$total_cost", 2] },
                    "total_cost_max": { "$round": ["$total_cost_max", 2] },
                    "distance_km": { "$round": ["$distance_km", 1] },
                    "vehicles": { "$size": "$vehicles" },
                } },
            ],
            "by_vehicle": [
                { "$group": {
                    "_id": "$vehicle_id",
                    "trips": { "$sum": 1 },
                    "toll_count": { "$sum": "$toll_count" },
                    "cost": { "$sum": "$toll_cost" },
                    "cost_max": { "$sum": "$toll_cost_max" },
                } },
                { "$project": {
                    "_id": 0, "vehicle_id": "$_id", "trips": 1, "toll_count": 1,
                    "cost": { "$round": ["$cost", 2] }, "cost_max": { "$round": ["$cost_max", 2] },
                } },
                { "$sort": { "cost": -1, "vehicle_id": 1 } },
            ],
        } },
    );
    let rows = aggregate(&db, "trips", pipeline).await?;
    let mut answer = rows.into_iter().next().unwrap_or_default();
    let totals = answer["totals"].get(0).cloned().unwrap_or_else(|| {
        json!({ "trips": 0, "trips_not_priced": 0, "toll_count": 0, "total_cost": 0.0, "total_cost_max": 0.0,
                "distance_km": 0.0, "vehicles": 0, "currencies": [] })
    });
    let mut out = json!({ "from": param(&req, "from"), "to": param(&req, "to"), "dates": param(&req, "dates") });
    out.as_object_mut().unwrap().extend(totals.as_object().cloned().unwrap_or_default());
    out["express_lanes"] = express.into_iter().next().unwrap_or_else(|| json!({ "tolls": 0, "cost": 0.0, "without_price": 0 }));
    out["by_vehicle"] = answer["by_vehicle"].take();
    Ok(out)
}
