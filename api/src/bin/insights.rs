//! GET /insights?from=&to= : things TollTally doesn't show: the most expensive roads, tolls by hour of the day
//! (the truck's local time), and cost per day.
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::{Bson, doc};
use serde_json::{Value, json};
use tolltally_api::{ApiError, aggregate, and, date_filter, paid_only, param, serve};

/// The main time zone of each state. A few states have two (Indiana's toll road is partly Central): I use the
/// one most of the state is in.
const TIME_ZONES: [(&str, &str); 51] = [
    ("AL", "America/Chicago"), ("AK", "America/Anchorage"), ("AZ", "America/Phoenix"), ("AR", "America/Chicago"),
    ("CA", "America/Los_Angeles"), ("CO", "America/Denver"), ("CT", "America/New_York"), ("DE", "America/New_York"),
    ("DC", "America/New_York"), ("FL", "America/New_York"), ("GA", "America/New_York"), ("HI", "Pacific/Honolulu"),
    ("ID", "America/Boise"), ("IL", "America/Chicago"), ("IN", "America/Indiana/Indianapolis"), ("IA", "America/Chicago"),
    ("KS", "America/Chicago"), ("KY", "America/New_York"), ("LA", "America/Chicago"), ("ME", "America/New_York"),
    ("MD", "America/New_York"), ("MA", "America/New_York"), ("MI", "America/Detroit"), ("MN", "America/Chicago"),
    ("MS", "America/Chicago"), ("MO", "America/Chicago"), ("MT", "America/Denver"), ("NE", "America/Chicago"),
    ("NV", "America/Los_Angeles"), ("NH", "America/New_York"), ("NJ", "America/New_York"), ("NM", "America/Denver"),
    ("NY", "America/New_York"), ("NC", "America/New_York"), ("ND", "America/Chicago"), ("OH", "America/New_York"),
    ("OK", "America/Chicago"), ("OR", "America/Los_Angeles"), ("PA", "America/New_York"), ("RI", "America/New_York"),
    ("SC", "America/New_York"), ("SD", "America/Chicago"), ("TN", "America/Chicago"), ("TX", "America/Chicago"),
    ("UT", "America/Denver"), ("VT", "America/New_York"), ("VA", "America/New_York"), ("WA", "America/Los_Angeles"),
    ("WV", "America/New_York"), ("WI", "America/Chicago"), ("WY", "America/Denver"),
];

#[tokio::main]
async fn main() -> Result<(), Error> {
    serve(insights).await
}

async fn insights(db: Database, req: Request) -> Result<Value, ApiError> {
    let dates = date_filter(&req)?;
    let zone = doc! { "$switch": {
        "branches": TIME_ZONES.iter()
            .map(|(state, tz)| Bson::Document(doc! { "case": { "$eq": ["$state", *state] }, "then": *tz }))
            .collect::<Vec<_>>(),
        "default": "UTC",
    } };
    let tolls = aggregate(&db, "tolls", vec![
        doc! { "$match": and(paid_only(), dates.clone()) },
        doc! { "$facet": {
            "by_road": [
                { "$group": { "_id": "$road", "tolls": { "$sum": 1 }, "cost": { "$sum": "$cost" } } },
                { "$sort": { "cost": -1 } },
                { "$limit": 10 },
                { "$project": { "_id": 0, "road": "$_id", "tolls": 1, "cost": { "$round": ["$cost", 2] } } },
            ],
            "by_hour": [
                { "$group": {
                    "_id": { "$hour": { "date": { "$dateFromString": { "dateString": "$time" } }, "timezone": zone } },
                    "tolls": { "$sum": 1 }, "cost": { "$sum": "$cost" },
                } },
                { "$sort": { "_id": 1 } },
                { "$project": { "_id": 0, "hour": "$_id", "tolls": 1, "cost": { "$round": ["$cost", 2] } } },
            ],
        } },
    ])
    .await?;
    let by_day = aggregate(&db, "trips", vec![
        doc! { "$match": dates },
        doc! { "$group": { "_id": "$date", "trips": { "$sum": 1 }, "tolls": { "$sum": "$toll_count" },
                           "cost": { "$sum": "$toll_cost" } } },
        doc! { "$sort": { "_id": 1 } },
        doc! { "$project": { "_id": 0, "date": "$_id", "trips": 1, "tolls": 1, "cost": { "$round": ["$cost", 2] } } },
    ])
    .await?;
    let mut tolls = tolls.into_iter().next().unwrap_or_default();
    Ok(json!({ "from": param(&req, "from"), "to": param(&req, "to"), "by_road": tolls["by_road"].take(),
               "by_hour": tolls["by_hour"].take(), "by_day": by_day }))
}
