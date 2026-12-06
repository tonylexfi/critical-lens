# Critical Lens: AI Critique Workbench (Biology 2e §12.2)

**Try it:** https://tonylexfi.github.io/critical-lens/ (offline workbench, runs in the browser) · [review form](https://tonylexfi.github.io/critical-lens/feedback-form.html)

Students are shown an AI tutor's explanation or diagram about Mendelian genetics (OpenStax Biology 2e, §12.2 Characteristics and Traits). Each one is either accurate or contains **one** deliberate conceptual error, and students aren't told which. They accept or reject it, click the faulty element, name the principle, justify their answer (Claim–Evidence–Reasoning), then see textbook-grounded feedback and revise once.

There are two ways to run it:

| | Offline workbench | Hosted app (`app/`) |
|---|---|---|
| What it is | One HTML file, no server | Node server + SQLite database |
| Accounts | None | Student and instructor logins, class join codes |
| Results | Downloaded as JSON by each student | Saved automatically; instructor dashboard and CSV/JSON export |
| Answer key | In the page | Kept on the server; grading happens there |
| Item editing | Edit `items.json`, run `node build.js` | Item editor with live preview and a "Mark verified" step |

## Hosted app

Requires Node.js 22.13 or newer. There is nothing to install.

```bash
cd app
npm start
```

Open http://localhost:3000. The first time it starts, it prints an **instructor sign-up code**.

1. **Instructor:** choose "Create account" and enter the instructor code. Create a class to get a join code and a sign-up link.
2. **Students:** open the sign-up link (or enter the join code) and create an account.
3. **Instructor dashboard:** detection and acceptance rates, flagged misconceptions, per-case stats, every student's answers, and CSV/JSON export.
4. **Items tab:** edit an item as JSON with a live preview. Saving re-validates it and clears its verified status. "Mark verified" records who checked it against the textbook, and when. Each class can choose whether unverified items are served.

The app can be installed from the browser (it ships a web app manifest and service worker).

Settings (environment variables):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `DATABASE_FILE` | `app/data/critical-lens.db` | SQLite file. Put it on persistent storage when you deploy. |
| `INSTRUCTOR_CODE` | generated on first run | Code that lets someone register as an instructor |
| `COOKIE_SECURE` | unset | Set to `1` when serving over HTTPS |

Tests: `cd app && npm test` starts the server on a temporary database and runs the API end to end (grading, routing, roles, answer-key secrecy, CSRF, item validation).

Deploying: any host that runs a long-lived Node process with a persistent disk works (for example Railway, Render or Fly.io with a volume). It is a single SQLite file, so it won't run on serverless platforms without swapping the database.

## Offline workbench

Open `index.html` directly in a browser. `feedback-form.html` is the written review form for students and subject-matter experts (exports CSV and JSON).

URL flags for `index.html`:
- `?dev=1`: UNVERIFIED badges, item ids/difficulty, a jump-to-item menu
- `?strict=1`: withhold every item with `verified: false`

## Files

| File | What it is |
|---|---|
| `items.json` | Seed item bank: 10 items (7 flawed, 3 accurate), all `verified: false` until checked against the textbook |
| `PRINCIPLES.md` | Item generation principles and how to apply them to another section |
| `src/render.js`, `src/render.css` | Shared SVG renderers: every visual is drawn from `visual_spec` |
| `src/validate.js` | Item validation shared by `build.js` and the app |
| `build.js` | Validates the bank and inlines it and the renderers into the offline pages. **Run after editing `items.json` or `src/*`.** |
| `convert.js` | Importer for `questions_12_2.json/.csv` (stub until that file is added) |
| `app/` | Hosted app: `server.js`, `db.js`, `engine.js` (grading and routing), `public/` pages, `test/` |

Text notation in items: write superscripts as `X^w`, `L^M`, `c^{ch}`; the renderers turn them into real superscripts.

## Status

None of the item claims has been verified against the §12.2 text yet. Each item lists what to check in `verify_claims`.

## Attribution

Content is based on [OpenStax Biology 2e](https://openstax.org/details/books/biology-2e), Section 12.2, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Items paraphrase the section; they are not reproduced from it.
