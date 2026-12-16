//! GET /insights?from=&to=&vehicle=&express= : things TollTally doesn't show: cost by road and by state (tag, and the cash or
//! plate price), tolls by hour of the day (the truck's local time), cost per day, each toll plaza for the map, and prices
//! worth checking.
use lambda_http::{Error, Request};
use mongodb::Database;
use mongodb::bson::{Bson, doc};
use serde_json::{Value, json};
use tolltally_api::{ApiError, add_express, aggregate, and, counted_tolls, date_filter, equals, param, serve};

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
    let filter = and(date_filter(&req)?, equals(&req, "vehicle", "vehicle_id"));
    let money = || doc! { "tolls": { "$sum": 1 }, "cost": { "$sum": "$cost" }, "cost_max": { "$sum": "$cost_max" } };
    let rounded = || doc! { "_id": 0, "tolls": 1, "cost": { "$round": ["$cost", 2] }, "cost_max": { "$round": ["$cost_max", 2] } };
    let zone = doc! { "$switch": {
        "branches": TIME_ZONES.iter()
            .map(|(state, tz)| Bson::Document(doc! { "case": { "$eq": ["$state", *state] }, "then": *tz }))
            .collect::<Vec<_>>(),
        "default": "UTC",
    } };
    let tolls = aggregate(&db, "tolls", vec![
        doc! { "$match": and(counted_tolls(&req)?, filter.clone()) },
        doc! { "$facet": {
            "by_road": [
                { "$group": and(doc! { "_id": "$road", "states": { "$addToSet": "$state" } }, money()) },
                { "$sort": { "cost": -1, "_id": 1 } },
                { "$project": and(doc! { "road": "$_id", "states": 1 }, rounded()) },
            ],
            "by_state": [
                { "$group": and(doc! { "_id": "$state" }, money()) },
                { "$sort": { "cost": -1, "_id": 1 } },
                { "$project": and(doc! { "state": "$_id" }, rounded()) },
            ],
            // For the map: one row per place. A ticket toll is placed at its exit, so it has the exit's name.
            "by_plaza": [
                { "$group": and(doc! { "_id": { "lat": "$lat", "lng": "$lng" }, "road": { "$min": "$road" }, "state": { "$min": "$state" },
                                       "name": { "$min": { "$ifNull": ["$exit_name", "$toll_name"] } } }, money()) },
                { "$sort": { "tolls": -1, "_id": 1 } },
                { "$project": and(doc! { "name": 1, "road": 1, "state": 1, "lat": "$_id.lat", "lng": "$_id.lng" }, rounded()) },
            ],
            // Roads that charge by height as well as axles. Gateway doesn't: it's the same price for every height.
            "by_height": [
                { "$match": { "road": { "$in": ["Ohio Tpke", "Pennsylvania Tpke", "New York State Thruway"] },
                              "toll_name": { "$ne": "2 - Gateway" } } },
                { "$lookup": { "from": "vehicles", "localField": "vehicle_id", "foreignField": "_id", "as": "v" } },
                { "$group": and(doc! { "_id": { "road": "$road", "type": { "$first": "$v.vehicle_type" } } }, money()) },
                { "$sort": { "_id": 1 } },
                { "$project": and(doc! { "road": "$_id.road", "vehicle_type": "$_id.type" }, rounded()) },
            ],
            // Eastgate only charges westbound. A truck that pays Gateway (only charged eastbound) on the same trip
            // was going east, so its Eastgate toll shouldn't be there.
            "eastbound_eastgate": [
                { "$match": { "toll_name": { "$in": ["239 - Eastgate", "2 - Gateway"] } } },
                { "$group": { "_id": "$trip_id", "names": { "$addToSet": "$toll_name" },
                              "eastgate": { "$sum": { "$cond": [{ "$eq": ["$toll_name", "239 - Eastgate"] }, "$cost", 0] } } } },
                { "$match": { "names": { "$size": 2 } } },
                { "$group": { "_id": null, "tolls": { "$sum": 1 }, "cost": { "$sum": "$eastgate" } } },
                { "$project": { "_id": 0, "tolls": 1, "cost": { "$round": ["$cost", 2] } } },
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
    let mut pipeline = vec![doc! { "$match": filter }];
    pipeline.extend(add_express(&req)?);
    pipeline.extend([
        doc! { "$group": { "_id": "$date", "trips": { "$sum": 1 }, "tolls": { "$sum": "$toll_count" },
                           "cost": { "$sum": "$toll_cost" } } },
        doc! { "$sort": { "_id": 1 } },
        doc! { "$project": { "_id": 0, "date": "$_id", "trips": 1, "tolls": 1, "cost": { "$round": ["$cost", 2] } } },
    ]);
    let by_day = aggregate(&db, "trips", pipeline).await?;
    let mut tolls = tolls.into_iter().next().unwrap_or_default();
    Ok(json!({ "from": param(&req, "from"), "to": param(&req, "to"), "dates": param(&req, "dates"), "by_road": tolls["by_road"].take(),
               "by_state": tolls["by_state"].take(), "by_hour": tolls["by_hour"].take(), "by_day": by_day, "by_plaza": tolls["by_plaza"].take(),
               "by_height": tolls["by_height"].take(), "eastbound_eastgate": tolls["eastbound_eastgate"].get_mut(0).map(Value::take) }))
}
