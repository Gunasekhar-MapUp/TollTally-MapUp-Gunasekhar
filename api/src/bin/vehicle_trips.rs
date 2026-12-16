//! GET /vehicles/{id}/trips?from=&to=&express= : one vehicle's trips, in time order.
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::{Document, doc};
use serde_json::{Value, json};
use tolltally_api::{ApiError, add_express, aggregate, and, date_filter, param, path_param, serve, trip_fields};

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(vehicle_trips).await
}

async fn vehicle_trips(db: Database, req: Request) -> Result<Value, ApiError> {
    let id = path_param(&req, "id")?;
    if db.collection::<Document>("vehicles").find_one(doc! { "_id": &id }).await?.is_none() {
        return Err(ApiError::not_found(format!("no vehicle {id}")));
    }
    let filter = and(doc! { "vehicle_id": &id }, date_filter(&req)?);
    let mut pipeline = vec![doc! { "$match": filter }];
    pipeline.extend(add_express(&req)?);
    pipeline.extend([doc! { "$sort": { "start_time": 1 } }, doc! { "$project": trip_fields() }]);
    let trips = aggregate(&db, "trips", pipeline).await?;
    Ok(json!({ "vehicle_id": id, "from": param(&req, "from"), "to": param(&req, "to"), "dates": param(&req, "dates"),
               "count": trips.len(), "trips": trips }))
}
