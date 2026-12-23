# Horse Racing Analytics

International horse racing analytics for India, Australia, South Africa and the United Kingdom.

This project lives in the existing `Race` repository. The requested `horse-racing-analytics` GitHub repository was not found, and a new repository was not created.

## What it does

- Country chips, date selection and automatic meeting load
- Racecards with jockey, trainer, net weight and provenance
- Automatic analysis when a race is opened: timings, head-to-head, collateral form, trackwork, class, weight, draw, pedigree
- Deep H2H & Collateral Analysis on every racecard: the full field is analysed, the five highest-ranked horses are shown as evidence cards, and each card opens a transparent ranking report
- Evidence rankings with configurable weights
- Horse comparison and race-context Ask AI
- Results compared with the original pre-race snapshot

Scores are evidence ranks. They are not winning probabilities.

## Data sources

| Country | Used now | Unavailable or restricted |
| --- | --- | --- |
| India | IndiaRace racecards, horse histories, trackwork, selections, results | Telegraph India returned 403. RacingPulse is reachable but race-level selections are not yet mapped. |
| Australia | Sky Racing public schedule for meeting names | Racing Australia 403. Racing.com form is a JavaScript app with no public HTML racecard. Punters automated collection is not used. FormFav MCP is not configured. |
| South Africa | Sporting Life public JSON, including meetings hidden from the daily index | Sporting Post, 4Racing and Gold Circle were blocked or had no parseable racecards. |
| United Kingdom | Sporting Life public JSON | Racing Post and At The Races returned 403. |

No racecards are fabricated. Missing fields show **Data Unavailable**. Winner times are never copied onto other horses.

## Setup

```bash
npm install
copy .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Tests

```bash
npm test
npm run test:live
```

To try deep analysis locally, open a published race, click **Deep H2H & Collateral Analysis**, and wait for the top-five evidence cards. Open a card for the ranking explanation, timings, and historical connections. IndiaRace requests are spaced by the site crawl delay, so a full-field search can take several minutes.

## Persistence

Default storage is a JSON file store under `data/`. `db/migrations/001_init.sql` is the optional PostgreSQL schema if `DATABASE_URL` is introduced later.

## Deployment

Target domain: `horseracing.harvis.page`, subject to existing DNS. Use a separate deployment and database from any other project. Keep API keys on the server.
