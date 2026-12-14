//! GET /trips?vehicle=&from=&to=&tolled=&sort=&order=&page=&page_size= : every vehicle's trips, sorted and
//! filtered, a page at a time. (Not in the brief's list: the dashboard's Trips page needs it.)
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::doc;
use serde_json::{Value, json};
use tolltally_api::{ApiError, aggregate, and, date_filter, paging, param, serve, trip_fields};

const SORTABLE: [&str; 6] = ["start_time", "vehicle_id", "distance_km", "toll_count", "toll_cost", "toll_cost_max"];

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(trips).await
}

async fn trips(db: Database, req: Request) -> Result<Value, ApiError> {
    let mut filter = date_filter(&req)?;
    if let Some(vehicle) = param(&req, "vehicle") {
        filter = and(filter, doc! { "vehicle_id": vehicle });
    }
    if param(&req, "tolled").as_deref() == Some("true") {
        filter = and(filter, doc! { "toll_count": { "$gt": 0 } });
    }
    let sort = param(&req, "sort").unwrap_or_else(|| "start_time".into());
    if !SORTABLE.contains(&sort.as_str()) {
        return Err(ApiError::bad_request(format!("sort must be one of {}", SORTABLE.join(", "))));
    }
    let order = match param(&req, "order").as_deref() {
        None | Some("desc") => -1,
        Some("asc") => 1,
        Some(_) => return Err(ApiError::bad_request("order must be asc or desc")),
    };
    let (skip, limit, page, page_size) = paging(&req)?;
    let rows = aggregate(&db, "trips", vec![
        doc! { "$match": filter },
        doc! { "$facet": {
            "total": [{ "$count": "n" }],
            "trips": [
                { "$sort": { &sort: order, "_id": 1 } },
                { "$skip": skip as i64 },
                { "$limit": limit },
                { "$project": trip_fields() },
            ],
        } },
    ])
    .await?;
    let mut answer = rows.into_iter().next().unwrap_or_default();
    Ok(json!({ "total": answer["total"][0]["n"].as_u64().unwrap_or(0), "page": page, "page_size": page_size,
               "sort": sort, "order": if order == 1 { "asc" } else { "desc" }, "trips": answer["trips"].take() }))
}
