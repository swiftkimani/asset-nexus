# Tests

Automated tests for Asset Nexus: API contract and permission tests, browser end-to-end tests,
and a load profile. Everything runs against a throwaway SQLite database, so a run needs no
Turso credentials and leaves nothing behind.

```bash
npm test             # everything (builds the app, boots it, runs both projects)
npm run test:api     # API and permission tests only
npm run test:e2e     # browser tests only
npm run test:report  # open the HTML report from the last run
npm run test:load    # k6 load profile — needs the app already running
```

## How a run is set up

`tests/support/reset-db.mjs` deletes `.e2e/` before Playwright starts, so every run begins from
an identical database. The app's own `ensureInitialized()` then creates the schema and seeds the
default users on the first request, which `initialise()` triggers with `POST /api/init`.

The suite runs **serially, one worker**. A single SQLite file backs the whole application; with
parallel workers, interleaved writes turn a real failure into a flaky one and a flaky suite stops
being evidence of anything.

Seeded fixtures — a disposable local database, not credentials for any deployed system:

| User | Role |
|---|---|
| `admin@company.com` / `Admin@123` | admin |
| `ceo@company.com` / `Viewer@123` | viewer |

## What is covered

**`tests/api/auth.spec.ts`** — the login contract. Missing fields are 400; a wrong password and an
unknown address return 401 with *the same message*, asserted against each other so the endpoint
cannot become an account-existence oracle; a successful login returns a three-segment JWT and sets
an `httpOnly` session cookie; `/api/auth/me` is 401 without one.

**`tests/api/assets-rbac.spec.ts`** — the permission matrix on `/api/assets`, asserted rather than
assumed:

| | anonymous | viewer | admin |
|---|---|---|---|
| `GET /api/assets` | 403 | 200 | 200 |
| `POST /api/assets` | 403 | 403 | created |

Anonymous is 403 rather than 401 because the route calls `requireRole()` before it looks at the
session. That is the contract as built, so that is what the test pins — if it should be 401, the
test is where the decision gets recorded.

Two boundary tests sit alongside it. The route does `Math.min(limit, 200)`, so a request for 5,000
rows must still return at most 200 — without that test a refactor can quietly drop the cap and turn
one request into a full-table read. And no response may carry a soft-deleted row.

**`tests/e2e/login.spec.ts`** — the sign-in journey in a real browser: the page renders, a wrong
password surfaces an error and keeps the user where they are, an admin reaches the dashboard, the
session survives a reload, and an unauthenticated visitor cannot open `/dashboard` directly.

**`tests/load/assets-list.js`** — a ramping profile against the read path every signed-in user hits
first: 0 → 25 virtual users over 30s, held for a minute, drained over 20s. It authenticates once in
`setup()` and carries the session cookie, because the API has no bearer-header path.

Thresholds fail the run rather than printing numbers somebody has to interpret, which is what lets
it gate a release:

| Threshold | Budget |
|---|---|
| `http_req_failed` | under 1% |
| `http_req_duration` p(95) | 800 ms |
| `http_req_duration` p(99) | 1500 ms |

Point it at a deployed environment with `BASE_URL=https://… k6 run tests/load/assets-list.js`.

## In CI

`.github/workflows/tests.yml` runs lint, then the Playwright suite on every push and pull request,
uploading the HTML report as an artefact (kept 14 days) whether the run passed or failed. The load
profile runs after the suite, against a freshly built instance.

## Defects found

**AN-1 · `POST /api/assets` returns 500 for a missing required field** — open.

`asset_unique_id` is `NOT NULL UNIQUE` in the schema. The route checks that the value is *unique*
but never that it is *present*, so a create without it reaches the INSERT, the NOT NULL constraint
raises inside the `try`, and the bare `catch` returns `500 {"detail":"Failed to create asset"}`.

A caller cannot distinguish a malformed request from a broken server, and nothing tells them which
field was missing. The same path swallows every other insert failure too.

*Reproduce:* `POST /api/assets` as an admin with `{"asset_name":"anything"}`.
*Expected:* `400` naming the missing field. *Actual:* `500 Failed to create asset`.
*Covered by:* `assets-rbac.spec.ts` › "a create with no asset_unique_id is a client error, not a
server error", annotated `test.fail()` — the suite stays green while the defect is open and turns
red the moment it is fixed, which is the signal to drop the annotation.

**AN-2 · the sign-in page exposes no heading** — open.

The visible page title is a `CardTitle`, and `src/components/ui/card.tsx` renders that as a
`<div class="font-semibold …">`. The landing page of the application therefore has no heading
element at all, so assistive technology gets no document structure and WCAG 1.3.1's heading order
has nothing to work with.

The dashboard already does this correctly with a real `<h1>`, so the fix is one element rather than
a change of pattern.

*Reproduce:* open `/` and query for `role=heading`. *Expected:* at least one.
*Actual:* none. *Covered by:* `login.spec.ts` › "the sign-in page exposes a heading to assistive
technology", annotated `test.fail()`.

This one surfaced from a wrong assumption in the test, not a deliberate check: the first version
located the title by heading role, which is how the markup *reads*, and the failure is what
revealed the markup doesn't do that.

## Known gaps

Honest about what is not here yet: the procurement and assignment workflows, the QR scan path,
report exports and the GraphQL endpoint have no tests. Mobile browser projects are not configured.
Those are the next things to cover.
