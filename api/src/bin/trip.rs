//! GET /trips/{id} : one trip, with the road it drove, every toll on it, and the costs.
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::{Bson, Document, doc};
use serde_json::{Value, json};
use tolltally_api::{ApiError, aggregate, path_param, serve, to_json, toll_fields};

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(trip).await
}

async fn trip(db: Database, req: Request) -> Result<Value, ApiError> {
    let id = path_param(&req, "id")?;
    let trip = db
        .collection::<Document>("trips")
        .find_one(doc! { "_id": &id })
        .await?
        .ok_or_else(|| ApiError::not_found(format!("no trip {id}")))?;
    // Every toll on the trip, express lanes too (marked, and not in the trip's cost).
    let tolls = aggregate(&db, "tolls", vec![
        doc! { "$match": { "trip_id": &id } },
        doc! { "$sort": { "seq": 1 } },
        doc! { "$project": toll_fields() },
    ])
    .await?;
    // The road driven: the route the API matched the GPS to.
    let route = match trip.get_str("request_key") {
        Ok(key) => db.collection::<Document>("api_responses").find_one(doc! { "_id": key }).await?,
        Err(_) => None,
    };
    let polyline = route.and_then(|r| r.get_str("polyline").ok().map(str::to_string));

    let mut out = to_json(Bson::Document(trip));
    let fields = out.as_object_mut().unwrap();
    let trip_id = fields.remove("_id").unwrap_or(Value::Null);
    for internal in ["request_key", "updated_at"] {
        fields.remove(internal);
    }
    fields.insert("trip_id".into(), trip_id);
    fields.insert("tolls".into(), json!(tolls));
    fields.insert("route".into(), json!({
        "polyline": polyline,
        "format": "Google encoded polyline, precision 5 (lat, lng)",
    }));
    Ok(out)
}
