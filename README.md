# BrisPark

Drive, or ride? Decide before you leave. BrisPark compares three ways to make a trip in South East Queensland: parking near your destination, park & ride, and public transport all the way. Then it suggests one, and says why. For parking it also shows which streets are usually easy, what your stay costs, and what could get you fined. It is a companion to [BrisPulse](https://github.com/stevensu04/brispulse).

> **Status: the comparison, the links to BrisPulse and the brand are done (M3).** Next: test it with people (M4).

BrisPark is open-source and non-commercial. It is independent, and not affiliated with or endorsed by Translink, Brisbane City Council or The University of Queensland.

## Commands

```sh
npm install
npm run dev         # http://localhost:5190
npm run build       # static site in dist/
npm run data        # download the sources and rebuild public/data (about 20 seconds)
npm test            # needs public/data to exist
npm run typecheck
npm run preview     # the built site, with the same security headers as the live one
```

`npm run data` replaces the files only after every check passes. If one source fails, its earlier files are kept and the command exits with an error.

## What is in `public/data`

| File | Contents |
| --- | --- |
| `manifest.json` | Dates covered, zone order, public holidays, sources and licences |
| `council/zones.json` | Paid parking zones: prices, limits, hours, bans, and why a zone cannot be used |
| `council/forecast/<date>.json` | How hard it is likely to be to park, by hour: 1 (easy) to 5 (hard), 0 (not available) |
| `brispulse/routes.json` | The routes BrisPulse has a page for, so no link leads to an error |
| `osm/lots.json` | Park & ride sites and their known capacity |
| `osm/river.json` | The Brisbane River and the places people can walk across it |

Prices for UQ St Lucia and Toowong Village are kept by hand in [src/domain/checked.ts](src/domain/checked.ts), with the date they were checked. After 90 days the site says they may be out of date.

## Trip times and place search

Routes and place names come from [Transitous](https://transitous.org/), a free service run by volunteers, straight from the browser. Its [rules](https://transitous.org/api/) shape the code in [src/data/routing.ts](src/data/routing.ts):

- The project must stay open-source and non-commercial, show a way to contact its maker, and link to the sources page.
- More than 720 route requests a day need their agreement first. One comparison makes four, the way back one more when someone opens the details, and answers are kept until the page is reloaded.
- The browser must send a `Referer`, so never set `no-referrer`.
- The place search waits for a pause in typing. Its answers are ordered again in [src/domain/places.ts](src/domain/places.ts), together with the council's street names and a short list of nicknames such as UQ.
- Photon's public server is not an option: since December 2026 it is only for trying Photon out, and it refuses this site.

The starting point is rounded to about 100 metres before it goes into a link or a request. How the options are compared is in [src/domain/options.ts](src/domain/options.ts).

## Publishing

The site is a folder of static files, hosted on [Vercel](https://vercel.com/) and rebuilt from every commit on `main`. [vercel.json](vercel.json) holds the security headers: a new outside service must be added to its `connect-src`, or the browser blocks it.

[Update data](.github/workflows/data.yml) runs every day at 4:40 am in Brisbane. It downloads the sources, runs the tests on them and commits what changed. If a source fails, its last good files stay online and the job is marked as failed. The tests for the pages use a kept copy of the data in `test/fixtures/site-data`, so new data cannot break them; `test/data.test.ts` checks the real files.

## Links to BrisPulse

The trip planner's route codes are Translink's own with a prefix, and BrisPulse uses the same codes in its addresses: `au-qld-Translink-SEQ_444-4` is `#/routes/444-4`. A code missing from `brispulse/routes.json` links to the list of routes instead. The rules are in [src/domain/brispulse.ts](src/domain/brispulse.ts).

BrisPulse shows only the present, so a link says "live" only when the trip starts within the hour. In that case the page also sends BrisPulse one empty request, because it sleeps when unused and takes up to two minutes to start.

## Brand

The main colour is plum, `--accent` in [src/styles/tokens.css](src/styles/tokens.css): BrisPulse already uses blue, red, green, amber and teal to mean something. The logo is [public/favicon.svg](public/favicon.svg), a bold P whose lower bowl makes it a B. `public/apple-touch-icon.png` is the same drawing at 180 px with square corners, because phones round them.

## Traps in the source data

- **A stay is not a parking time.** "Stay for" means time at the destination. Pass `checkParking` and `parkingCost` the result of `parkedFor`, which adds the walk each way, or a 3-hour stay gets sent to a 3-hour space and a fine.
- **Exchanged dates.** The council's quarterly forecast stores days 1 to 12 with the day and month swapped. The build repairs this only if the result is exactly one calendar quarter.
- **The closing hour.** The forecast gives a normal level for the hour in which charging stops, which can be the start of a tow-away clearway. Always use `checkParking`, never the forecast alone.
- **Public holidays.** The forecast treats them as ordinary weekdays, so BrisPark does not use it on those dates. Christmas Eve is a holiday from 6 pm.
- **The river.** Straight-line distance crosses water. Walks to the other bank go by way of a bridge people can walk on.
- **Unknown wording.** A zone whose sign text is not fully understood is never recommended.

## Licences

Code: [MIT](LICENSE). Data: `council/` is derived from Brisbane City Council open data (CC BY 4.0). `osm/` contains data from OpenStreetMap contributors and is under the ODbL 1.0. The same goes for the copies in `test/fixtures`.
