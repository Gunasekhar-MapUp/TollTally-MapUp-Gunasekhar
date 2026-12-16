//! GET /trips?vehicle=&from=&to=&tolled=&check=&express=&sort=&order=&page=&page_size= : every vehicle's trips, sorted and
//! filtered, a page at a time. `check` keeps only trips to look at: `not_priced` (the toll API refused them) or
//! `gps_lost` (they start after the GPS went silent while driving). (An extra route: the dashboard needs it.)
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::doc;
use serde_json::{Value, json};
use tolltally_api::{ApiError, add_express, aggregate, and, date_filter, equals, paging, param, serve, sorting, trip_fields};

const SORTABLE: [&str; 6] = ["start_time", "vehicle_id", "distance_km", "toll_count", "toll_cost", "toll_cost_max"];

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(trips).await
}

async fn trips(db: Database, req: Request) -> Result<Value, ApiError> {
    let mut filter = and(date_filter(&req)?, equals(&req, "vehicle", "vehicle_id"));
    match param(&req, "check").as_deref() {
        None => {}
        Some("not_priced") => filter = and(filter, doc! { "status": { "$ne": "ok" } }),
        Some("gps_lost") => filter = and(filter, doc! { "starts_after_gap": true }),
        Some(_) => return Err(ApiError::bad_request("check must be not_priced or gps_lost")),
    }
    let (sort, order, sort_by) = sorting(&req, &SORTABLE, "start_time", "desc")?;
    let (skip, limit, page, page_size) = paging(&req)?;
    let mut pipeline = vec![doc! { "$match": filter }];
    pipeline.extend(add_express(&req)?);
    if param(&req, "tolled").as_deref() == Some("true") {
        pipeline.push(doc! { "$match": { "toll_count": { "$gt": 0 } } });
    }
    pipeline.push(doc! { "$facet": {
        "total": [{ "$count": "n" }],
        "trips": [
            { "$sort": sort_by },
            { "$skip": skip as i64 },
            { "$limit": limit },
            { "$project": trip_fields() },
        ],
    } });
    let rows = aggregate(&db, "trips", pipeline).await?;
    let mut answer = rows.into_iter().next().unwrap_or_default();
    Ok(json!({ "total": answer["total"][0]["n"].as_u64().unwrap_or(0), "page": page, "page_size": page_size,
               "sort": sort, "order": order, "trips": answer["trips"].take() }))
}
