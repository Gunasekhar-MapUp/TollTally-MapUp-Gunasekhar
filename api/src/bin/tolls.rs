//! GET /tolls?vehicle=&road=&state=&type=&q=&from=&to=&express=&sort=&order=&page=&page_size= : the tolls passed, a
//! page at a time, in time order unless `sort` says otherwise. `q` searches the toll's name.
//! Only the tolls that count (no express lanes, unless `express=true`), so `total` and `total_cost` match /summary for
//! the same dates.
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::doc;
use serde_json::{Value, json};
use tolltally_api::{ApiError, aggregate, and, counted_tolls, date_filter, equals, paging, param, serve, sorting, toll_fields};

const SORTABLE: [&str; 7] = ["time", "vehicle_id", "toll_name", "road", "state", "cost", "cost_max"];

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(tolls).await
}

async fn tolls(db: Database, req: Request) -> Result<Value, ApiError> {
    let mut filter = and(counted_tolls(&req)?, date_filter(&req)?);
    for (name, field) in [("vehicle", "vehicle_id"), ("road", "road"), ("state", "state"), ("type", "toll_type")] {
        filter = and(filter, equals(&req, name, field));
    }
    if let Some(text) = param(&req, "q") {
        // plain text, not a pattern: every character that means something in a regex is escaped
        let text: String = text.chars().flat_map(|c| if c.is_alphanumeric() || c == ' ' { vec![c] } else { vec!['\\', c] }).collect();
        filter = and(filter, doc! { "toll_name": { "$regex": text, "$options": "i" } });
    }
    let (sort, order, sort_by) = sorting(&req, &SORTABLE, "time", "asc")?;
    let (skip, limit, page, page_size) = paging(&req)?;
    let rows = aggregate(&db, "tolls", vec![
        doc! { "$match": filter },
        doc! { "$facet": {
            "totals": [{ "$group": { "_id": null, "n": { "$sum": 1 }, "cost": { "$sum": "$cost" },
                                     "max": { "$sum": "$cost_max" } } }],
            "tolls": [
                { "$sort": sort_by },
                { "$skip": skip as i64 },
                { "$limit": limit },
                { "$project": toll_fields() },
            ],
        } },
    ])
    .await?;
    let mut answer = rows.into_iter().next().unwrap_or_default();
    let totals = &answer["totals"][0];
    let cents = |v: &Value| (v.as_f64().unwrap_or(0.0) * 100.0).round() / 100.0;
    Ok(json!({ "total": totals["n"].as_u64().unwrap_or(0), "total_cost": cents(&totals["cost"]),
               "total_cost_max": cents(&totals["max"]), "page": page, "page_size": page_size, "sort": sort, "order": order, "tolls": answer["tolls"].take() }))
}
