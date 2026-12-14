//! Shared code for my Lambda functions (one per endpoint, in `src/bin/`).
//!
//! Each function connects to MongoDB once when it starts, and reuses the connection for every request,
//! as a Lambda does on AWS. A handler reads the query string, runs one MongoDB query, and returns JSON.

use std::future::Future;

use lambda_http::http::StatusCode;
use lambda_http::{Body, Error, Request, RequestExt, Response, service_fn};
use mongodb::Database;
use mongodb::bson::{Bson, Document, doc};
use serde_json::{Value, json};

pub use futures_util::TryStreamExt;

/// An answer that isn't 200: a bad request (400), something that doesn't exist (404), or a database error (500).
#[derive(Debug)]
pub struct ApiError(pub StatusCode, pub String);

impl ApiError {
    pub fn bad_request(msg: impl Into<String>) -> Self {
        ApiError(StatusCode::BAD_REQUEST, msg.into())
    }
    pub fn not_found(msg: impl Into<String>) -> Self {
        ApiError(StatusCode::NOT_FOUND, msg.into())
    }
}

impl From<mongodb::error::Error> for ApiError {
    fn from(e: mongodb::error::Error) -> Self {
        eprintln!("database error: {e}");
        ApiError(StatusCode::INTERNAL_SERVER_ERROR, "database error".into())
    }
}

/// Starts a Lambda function: connect to MongoDB once, then answer every request with `handler`.
pub async fn serve<F, Fut>(handler: F) -> Result<(), Error>
where
    F: Fn(Database, Request) -> Fut + Sync,
    Fut: Future<Output = Result<Value, ApiError>> + Send,
{
    let url = std::env::var("MONGO_URL").unwrap_or_else(|_| "mongodb://localhost:27017".into());
    let name = std::env::var("MONGO_DB").unwrap_or_else(|_| "tolltally".into());
    let db = mongodb::Client::with_uri_str(&url).await?.database(&name);
    let handler = &handler;
    lambda_http::run(service_fn(move |req: Request| {
        let answer = handler(db.clone(), req);
        async move { Ok::<_, Error>(reply(answer.await)) }
    }))
    .await
}

fn reply(answer: Result<Value, ApiError>) -> Response<Body> {
    let (status, body) = match answer {
        Ok(body) => (StatusCode::OK, body),
        Err(ApiError(status, msg)) => (status, json!({ "error": msg })),
    };
    Response::builder()
        .status(status)
        .header("content-type", "application/json")
        .body(Body::from(body.to_string()))
        .expect("a valid response")
}

/// A query-string parameter; an empty one counts as missing.
pub fn param(req: &Request, name: &str) -> Option<String> {
    req.query_string_parameters_ref()
        .and_then(|q| q.first(name))
        .filter(|v| !v.is_empty())
        .map(str::to_string)
}

/// A path parameter, such as `{id}` in `/trips/{id}`.
pub fn path_param(req: &Request, name: &str) -> Result<String, ApiError> {
    req.path_parameters_ref()
        .and_then(|p| p.first(name))
        .map(str::to_string)
        .ok_or_else(|| ApiError::bad_request(format!("missing {name} in the path")))
}

/// `from` and `to` are UTC days (YYYY-MM-DD), both included. Trips and their tolls belong to the day
/// the trip starts (the `date` field), the same rule as `results/daily_summary.csv`.
pub fn date_filter(req: &Request) -> Result<Document, ApiError> {
    let mut range = Document::new();
    for (name, op) in [("from", "$gte"), ("to", "$lte")] {
        if let Some(text) = param(req, name) {
            let day = chrono::NaiveDate::parse_from_str(&text, "%Y-%m-%d")
                .map_err(|_| ApiError::bad_request(format!("{name} must be a date like 2026-10-16")))?;
            range.insert(op, day.format("%Y-%m-%d").to_string());
        }
    }
    Ok(if range.is_empty() { doc! {} } else { doc! { "date": range } })
}

/// `page` (from 1) and `page_size` (default 100, at most 1000), as (skip, limit, page, page_size).
pub fn paging(req: &Request) -> Result<(u64, i64, u64, u64), ApiError> {
    let number = |name: &str, default: u64| match param(req, name) {
        None => Ok(default),
        Some(v) => v
            .parse::<u64>()
            .ok()
            .filter(|n| *n >= 1)
            .ok_or_else(|| ApiError::bad_request(format!("{name} must be a whole number from 1"))),
    };
    let page = number("page", 1)?;
    let size = number("page_size", 100)?.min(1000);
    Ok(((page - 1) * size, size as i64, page, size))
}

/// Runs an aggregation and returns its documents as JSON.
pub async fn aggregate(db: &Database, collection: &str, pipeline: Vec<Document>) -> Result<Vec<Value>, ApiError> {
    let docs: Vec<Document> = db.collection::<Document>(collection).aggregate(pipeline).await?.try_collect().await?;
    Ok(docs.into_iter().map(|d| to_json(Bson::Document(d))).collect())
}

/// BSON to plain JSON: dates become ISO strings in UTC ("2026-10-16T06:16:23Z"), numbers stay numbers.
pub fn to_json(value: Bson) -> Value {
    match value {
        Bson::DateTime(d) => Value::String(d.try_to_rfc3339_string().unwrap_or_default()),
        Bson::Document(d) => Value::Object(d.into_iter().map(|(k, v)| (k, to_json(v))).collect()),
        Bson::Array(items) => Value::Array(items.into_iter().map(to_json).collect()),
        other => other.into_relaxed_extjson(),
    }
}

/// The trip fields every list returns.
pub fn trip_fields() -> Document {
    doc! {
        "_id": 0, "trip_id": "$_id", "vehicle_id": 1, "date": 1, "start_time": 1, "end_time": 1,
        "distance_km": 1, "gps_km": 1, "toll_count": 1, "toll_cost": 1, "toll_cost_max": 1,
        "currency": 1, "status": 1, "parts": 1,
    }
}

/// The toll fields every list returns.
pub fn toll_fields() -> Document {
    doc! {
        "_id": 0, "toll_id": "$_id", "trip_id": 1, "vehicle_id": 1, "date": 1, "seq": 1, "time": 1,
        "entry_time": 1, "toll_name": 1, "road": 1, "toll_type": 1, "entry_name": 1, "exit_name": 1,
        "cost": 1, "cost_max": 1, "cost_tag": 1, "cost_cash": 1, "cost_plate": 1, "currency": 1,
        "state": 1, "agency": 1, "lat": 1, "lng": 1, "express_lane": 1,
    }
}

/// Express-lane tolls are optional lanes: listed on a trip, but never counted (see ASSUMPTIONS.md #11).
pub fn paid_only() -> Document {
    doc! { "express_lane": { "$ne": true } }
}

/// Adds the fields of `extra` to `filter`.
pub fn and(mut filter: Document, extra: Document) -> Document {
    filter.extend(extra);
    filter
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn request(query: &[(&str, &str)]) -> Request {
        let params: HashMap<String, String> = query.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        Request::default().with_query_string_parameters(params)
    }

    #[test]
    fn dates_are_whole_utc_days_both_included() {
        let f = date_filter(&request(&[("from", "2026-10-01"), ("to", "2026-10-31")])).unwrap();
        assert_eq!(f, doc! { "date": { "$gte": "2026-10-01", "$lte": "2026-10-31" } });
    }

    #[test]
    fn no_dates_means_all_the_data() {
        assert_eq!(date_filter(&request(&[])).unwrap(), doc! {});
        assert_eq!(date_filter(&request(&[("from", "")])).unwrap(), doc! {});
    }

    #[test]
    fn a_short_date_is_written_in_full_so_it_compares_right() {
        // "2026-9-3" would sort after "2026-10-01" as text
        let f = date_filter(&request(&[("from", "2026-9-3")])).unwrap();
        assert_eq!(f, doc! { "date": { "$gte": "2026-09-03" } });
    }

    #[test]
    fn a_bad_date_is_a_400() {
        let ApiError(status, _) = date_filter(&request(&[("to", "16-10-2026")])).unwrap_err();
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    #[test]
    fn pages_start_at_one_and_are_capped() {
        assert_eq!(paging(&request(&[])).unwrap(), (0, 100, 1, 100));
        assert_eq!(paging(&request(&[("page", "3"), ("page_size", "50")])).unwrap(), (100, 50, 3, 50));
        assert_eq!(paging(&request(&[("page_size", "5000")])).unwrap().1, 1000);
        assert!(paging(&request(&[("page", "0")])).is_err());
        assert!(paging(&request(&[("page", "two")])).is_err());
    }

    #[test]
    fn dates_in_json_are_iso_strings() {
        let when = mongodb::bson::DateTime::parse_rfc3339_str("2026-10-16T06:16:23Z").unwrap();
        let json = to_json(Bson::Document(doc! { "start_time": when, "toll_cost": 22.15, "toll_count": 10 }));
        assert_eq!(json, json!({ "start_time": "2026-10-16T06:16:23Z", "toll_cost": 22.15, "toll_count": 10 }));
    }
}
