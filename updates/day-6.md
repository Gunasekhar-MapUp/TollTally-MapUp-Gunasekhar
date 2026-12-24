# Day 6: 24 Dec 2026 (fixes after the review)

- **Express lanes beside the total.** The Toll cost tile now says "Express lanes not included: $1,139.67" right under $66,747. Before, you had to read the note further down or use the switch.
- **Phone header.** At 390 px the title has the first row for itself, and the Express lanes switch is under it. They overlapped. Checked on all 9 pages.
- **One file per page.** `app.js` was 902 lines. Now it's the router and the top bar (149 lines), and each page has its own file in `dashboard/pages/`. No file is over 210 lines.
- **20 tests for the dashboard** (`node --test tests/dashboard.test.js`): the date filter, search, sorting, the Compare page and miles. I broke the code in 8 places to see if they notice: 7 failed as they should, and I added the missing case for the 8th.
- **Miles.** Every distance and the cost per 100 miles, on the pages and in the CSV exports. The API and the database keep km.
- **Screen readers.** The bars of "Tolls by hour" had labels that a screen reader skips. axe found 24 of them on the Dashboard, and now finds nothing. The red bubbles on the toll map are darker, so their white text is easier to read.
- **Wide screens.** The pages use the full width. There was a limit of 1,480 px.
- **Found while testing:** when the connection dropped once, the page showed an error. Now it asks once more, as it already did when the server failed.
- **Checked:** the text of 15 pages against the old version. Only the distances, the costs per mile and the new line changed: $66,747.33 and 7,151 tolls are the same.
