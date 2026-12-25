# Smart Notes API — Learning Notes

Plain-English explanations of each phase and likely interview questions.

---

## Phase 0: Scaffold

### What was built and why
- **Folder structure (`src/` layers, `tests/`, `docs/`):** Separates HTTP wiring (`routes`, `controllers`), business rules (`services`), SQL (`repositories`), shared middleware (`middleware`), validation (`validators`), and config (`config`) so each file has one clear job.
- **Dependencies:** Installed only the packages listed in the spec (`express`, `pg`, `dotenv`, `zod`, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `morgan`, plus `nodemon`, `jest`, and `supertest` for development/testing).
- **Environment validation (`src/config/env.js`):** Loads `.env` with `dotenv` and immediately throws an error if a required variable (`JWT_SECRET`, the active database URL, or AI credentials when `AI_PROVIDER !== 'mock'`) is missing. Failing fast on boot prevents cryptic runtime errors later during a user request.
- **Split between `src/app.js` and `src/server.js`:** `app.js` builds and exports the Express app without calling `listen()`. `server.js` loads `env` first and starts the HTTP server. This lets Supertest import `app` directly in Phase 7 without binding a real port.
- **`GET /health` endpoint:** Lives outside `/api/v1` so hosting platforms and uptime monitors can check if the service is alive. Returns `{ "data": { "status": "ok" } }` for now and will verify PostgreSQL connectivity in Phase 1.
- **`.gitignore` and `.env.example`:** `.gitignore` keeps secrets (`.env`) and `node_modules/` out of Git. `.env.example` documents the required environment variables safely with placeholder values.
- **Windows-friendly `test` script:** Uses `"test": "jest --runInBand"` instead of `NODE_ENV=test jest --runInBand` because Windows PowerShell does not support POSIX inline env syntax (`VAR=val cmd`), and Jest automatically sets `NODE_ENV=test` when unset.

### Interview questions & short answers

1. **Why do you separate `app.js` and `server.js` instead of putting `app.listen()` in `app.js`?**
   - So automated tests (Supertest) can import the Express app and send requests in memory without opening a network port or leaving a hanging server process.

2. **Why validate environment variables at startup (`fail fast`) instead of reading `process.env` inside controllers or services?**
   - If a secret or database URL is missing, it is much safer for the app to crash immediately during deployment than to start up healthy and fail randomly when a user hits that endpoint. It also keeps all config parsing and defaults in one place.

3. **Why is `.env` in `.gitignore` while `.env.example` is committed to Git?**
   - `.env` contains real secrets (passwords, JWT signing key, API keys) that must never be exposed in version control history. `.env.example` shows teammates and reviewers which variable names are needed using safe dummy values.

---

## Phase 1: Database

### What was built and why
- **Connection pool (`src/db/pool.js`):** Creates a single shared `pg.Pool` using `DATABASE_URL` (or `TEST_DATABASE_URL` in test mode) from `src/config/env.js`. In production (`NODE_ENV=production`), it enables TLS (`ssl: { rejectUnauthorized: false }`) for managed hosts like Neon/Render—note that in stricter enterprise environments you would supply the provider's CA certificate instead of disabling cert verification.
- **Initial schema (`src/db/migrations/001_init.sql`):** Defines four relational tables:
  - `users` (`email` unique, `password_hash` never returned to clients)
  - `notes` (`user_id` foreign key to `users` with `ON DELETE CASCADE`)
  - `tags` (unique per `(user_id, name)` so each user has their own tag namespace)
  - `note_tags` (join table connecting `notes` and `tags` in a many-to-many relationship)
  - Plus two indexes: `idx_notes_user_created` for fast paginated user note listings and `idx_note_tags_tag_id` for fast tag filtering.
- **Migration runner (`src/db/migrate.js`):** Tracks applied SQL files in a `schema_migrations` table so each migration runs only once, even if `npm run migrate` is executed repeatedly. Each file runs inside a `BEGIN`/`COMMIT` transaction (with `ROLLBACK` on error), and `client.release()` runs in `finally` so connections are never leaked.
- **Database health check (`src/app.js`):** Updated `GET /health` to run `SELECT 1`. It returns `200` when Postgres responds and `503` in the standard error format when the database is unreachable.

### How a connection pool works (plain English)
Opening a brand-new TCP connection and authenticating to PostgreSQL for every HTTP request is slow and quickly exhausts database connection limits under load. A **connection pool** keeps a small, reusable set of open database connections warm in memory:
1. When a request runs `pool.query(...)`, the pool lends it an idle connection (or waits briefly if all are busy).
2. As soon as the query finishes, the connection is returned to the pool for the next request.
3. For multi-step operations like migrations or transactions, we explicitly borrow a client with `pool.connect()` so every statement (`BEGIN`, queries, `COMMIT`/`ROLLBACK`) runs on the **same** connection, and then return it with `client.release()` inside a `finally` block.

### Interview questions & short answers

1. **What is a database connection pool, and why do you use one instead of opening a connection per request?**
   - It is a cache of reusable database connections shared across requests. Opening a fresh TCP/TLS connection and authenticating per request adds heavy latency and can overwhelm Postgres under traffic spikes.

2. **Why does `migrate.js` record applied files in `schema_migrations` and wrap each file in a transaction?**
   - `schema_migrations` makes migrations idempotent—running `npm run migrate` twice skips already-applied files. Wrapping each file in `BEGIN`/`COMMIT` (with `ROLLBACK` on error) guarantees a failed migration does not leave half-created tables or record itself as applied.

3. **Why do foreign keys use `ON DELETE CASCADE` in `001_init.sql`?**
   - Deleting a user automatically removes their notes, tags, and `note_tags` rows (and deleting a note removes its `note_tags` links), preventing orphaned rows and maintaining referential integrity inside the database itself.

---

## Phase 2: Authentication

### What was built and why
- **Error handling (`src/utils/AppError.js`, `src/middleware/notFound.js`, `src/middleware/errorHandler.js`):** Every known failure throws an `AppError(statusCode, code, message, details)`. Express 5 automatically forwards rejected promises from `async` route handlers to `errorHandler`, so controllers do not need repetitive `try/catch` blocks. Unknown errors return a generic `500` while logging details server-side, and malformed JSON bodies return a clean `400 INVALID_JSON`.
- **Zod validation (`src/middleware/validate.js`, `src/validators/auth.schemas.js`):** Validates request bodies before controllers run, returning `{ error: { code: "VALIDATION_ERROR", message, details } }`. Emails are trimmed and lowercased so `User@Example.com` and `user@example.com` map to the same account. Parsed values are stored on `req.validated` because `req.query` is read-only in Express 5.
- **Auth layers (`users.repository.js` -> `auth.service.js` -> `auth.controller.js` -> `auth.routes.js`):**
  - `POST /api/v1/auth/register` checks for duplicate email, hashes the password with `bcryptjs` (10 rounds), handles Postgres unique violation `23505` for race conditions, and returns `201 { data: { id, email } }` (never `password_hash`).
  - `POST /api/v1/auth/login` returns the exact same `401` message (`"Invalid email or password"`) whether the email does not exist or the password is wrong, preventing attackers from enumerating valid accounts.
  - `GET /api/v1/auth/me` is protected by `requireAuth` and returns the authenticated user's profile without `password_hash`.
- **Auth middleware (`src/middleware/requireAuth.js`):** Reads `Authorization: Bearer <token>`, verifies the signature and expiry using `JWT_SECRET`, checks that `userId` is an integer, and attaches `req.user = { id }`. Any missing, invalid, or expired token returns `401` without logging the token.

### How `bcrypt` and `JWT` work (plain English)
- **`bcrypt` (password hashing):** Storing plain-text passwords means a single database leak exposes every user. `bcrypt` scrambles a password with a **one-way** hash (you can never reverse it back to the original password). It also adds a random **salt** per user so identical passwords produce different hashes, and it is intentionally **slow** (controlled by `SALT_ROUNDS = 10`) so brute-force guessing is expensive. At login, `bcrypt.compare` hashes the incoming password with the stored salt and checks if the two hashes match.
- **`JWT` (JSON Web Token):** After proving who you are at login, the server signs a compact token containing `{ userId }` (plus `iat`/`exp` timestamps) using `JWT_SECRET`. The token has three Base64URL-encoded parts: `header.payload.signature`. **Anyone can decode and read the payload—it is signed, not encrypted**—so we never put passwords or sensitive data inside it. On future requests, the client sends `Authorization: Bearer <token>`, and `jwt.verify` confirms the signature was created with our secret and has not expired—without hitting a session table in the database.

### Interview questions & short answers

1. **Why do you return the same error message for wrong email and wrong password on login?**
   - To prevent **user enumeration**. If wrong email returned `"User not found"` and wrong password returned `"Wrong password"`, an attacker could quickly discover which email addresses have accounts.

2. **Is a JWT encrypted? Can a user read what is inside it?**
   - No—by default a JWT is **signed**, not encrypted. Anyone with the token can Base64-decode the payload, which is why we only store `{ userId }` in it and never store secrets or personal data. The signature only proves the server issued it and nobody tampered with it.

3. **Why did you also catch PostgreSQL error code `23505` when `register` already calls `findByEmail`?**
   - Two simultaneous signup requests with the same email can both pass `findByEmail` before either inserts (**race condition / TOCTOU**). The `UNIQUE` constraint on `users.email` is the real source of truth, and catching `23505` turns that rare database error into a clean `409 EMAIL_EXISTS`.

---

## Phase 3: Notes CRUD

### What was built and why
- **Validation (`src/validators/notes.schemas.js`):** Validates `:id` params as positive integers using a strict digit regex (rejecting values like `abc`, `0`, `-1`, or `1e2`), validates `title` (required, trimmed, max 200 chars) and `content` (optional, default `''`, max 50,000 chars), and requires at least one field on `PATCH`.
- **Ownership at the SQL layer (`src/repositories/notes.repository.js`):** Every query filters by `user_id` (`WHERE user_id = $1` or `WHERE id = $1 AND user_id = $2`). Even if a caller guesses another user's note ID, Postgres returns zero rows.
- **Partial updates with `COALESCE`:** `UPDATE notes SET title = COALESCE($1, title), content = COALESCE($2, content), updated_at = now()` updates only the fields provided (omitted fields are passed as `null` so Postgres keeps the existing value), while still letting a user intentionally clear `content` to `""`. This avoids dynamic SQL string building.
- **404 instead of 403 (`src/services/notes.service.js`):** When a query returns no row—whether the note does not exist or belongs to someone else—the service throws `AppError(404, 'NOT_FOUND', 'Note not found')` so attackers cannot probe which IDs exist.
- **Router-level auth (`src/routes/notes.routes.js`):** `router.use(requireAuth)` protects all five CRUD endpoints in one line. `DELETE` returns `204 No Content` with an empty body, matching REST conventions.

### Interview questions & short answers

1. **Why do you return `404 Not Found` instead of `403 Forbidden` when user B requests user A's note?**
   - Returning `403` confirms that a note with that ID exists in the system (**IDOR / information disclosure**). Returning `404` makes missing notes and other users' notes indistinguishable.

2. **Why enforce `WHERE user_id = $2` in the SQL query instead of fetching by `id` first and checking `if (note.user_id !== userId)` in JavaScript?**
   - Enforcing ownership inside the SQL query is **defense in depth** and avoids a race condition or accidental leak—a single atomic query handles both lookup and authorization, and works identically for `SELECT`, `UPDATE`, and `DELETE`.

3. **How does `PATCH` differ from `PUT`, and why does `COALESCE($1, title)` fit `PATCH` well?**
   - `PATCH` applies a partial update (only the fields sent), while `PUT` replaces the entire resource. Passing `null` for omitted fields into `COALESCE($1, title)` lets Postgres keep the existing value without concatenating dynamic SQL strings.

---

## Phase 4: Tags, Search & Pagination

### What was built and why
- **Tag normalization (`src/validators/notes.schemas.js`):** Tags are trimmed, lowercased, capped (max 50 chars each, max 20 tags per note), and deduplicated before reaching the database so `["Work", " work "]` becomes `["work"]`. On `PATCH`, omitting `tags` leaves existing tags untouched, while sending `tags: []` clears them.
- **Transactional tag upsert (`src/repositories/notes.repository.js`):** Creating or updating a note with tags borrows one client from the pool (`pool.connect()`), wraps the note write + `DELETE FROM note_tags` + tag upserts + `INSERT INTO note_tags` inside `BEGIN`/`COMMIT` (with `ROLLBACK` on failure), and always calls `client.release()` in `finally`.
- **Upsert trick (`ON CONFLICT ... DO UPDATE`):** In Postgres, `ON CONFLICT (user_id, name) DO NOTHING RETURNING id` returns zero rows when the tag already exists. Using `DO UPDATE SET name = EXCLUDED.name RETURNING id` atomically returns the tag ID whether the tag is new or already existed.
- **Search (`ILIKE` + escaping):** Searches `title` or `content` case-insensitively with parameterized values (`$n`). Special wildcard characters (`\`, `%`, `_`) are escaped so searching for `100%` matches literally instead of matching everything.
- **Tag filter (`EXISTS` subquery):** Filters notes having the requested tag without turning the main `LEFT JOIN` into an `INNER JOIN`—so matching notes still return **all** of their tags, and `COUNT(*)` is never inflated by duplicate joined rows.
- **Pagination (`page`, `limit`, `meta.total`):** Defaults to `page=1`, `limit=10` (max `50`). Uses `OFFSET = (page - 1) * limit` and returns `{ data: notes, meta: { page, limit, total } }`.

### What is a database transaction? (plain English)
A **transaction** groups multiple SQL statements into one **all-or-nothing** unit of work:
- Either **every** statement succeeds and is permanently saved (`COMMIT`),
- Or if **any** statement fails, Postgres undoes everything done since `BEGIN` (`ROLLBACK`).

When creating a note with tags `["work", "urgent"]`, we insert the note, insert any missing tags, and link them in `note_tags`. Without a transaction, a crash halfway through could leave a note with only half its tags or no tags at all. With a transaction, the database never exposes a half-finished state.

### Why does the `note_tags` join table exist? (plain English)
One note can have many tags, and one tag can belong to many notes—a **many-to-many** relationship. In relational databases, storing a comma-separated string like `"work,urgent"` in the `notes` table makes searching, updating, renaming, and indexing tags clumsy and error-prone. Instead, we split it into:
- `notes` (one row per note)
- `tags` (one row per unique `(user_id, name)`)
- `note_tags` (one row per `(note_id, tag_id)` pair, with a composite primary key that blocks duplicate links)

### Interview questions & short answers

1. **What does ACID mean for a database transaction, and which property matters most when saving a note and its tags?**
   - **A**tomicity (all-or-nothing), **C**onsistency (constraints always hold), **I**solation (concurrent transactions don't corrupt each other), **D**urability (committed data survives crashes). **Atomicity** ensures a note and its tags are saved together or not at all.

2. **Why did you use `EXISTS (...)` to filter by tag instead of changing the `LEFT JOIN` to an `INNER JOIN`?**
   - An `INNER JOIN` on the main query would hide the note's *other* tags (filtering by `tag=work` on a note tagged `["work", "backend"]` would only return `["work"]`) and can duplicate rows during pagination/counting. `EXISTS` cleanly filters notes while keeping all tags intact and `total` accurate.

3. **How do you handle a tag upsert in PostgreSQL when you need the tag's `id` back?**
   - `INSERT INTO tags (user_id, name) VALUES ($1, $2) ON CONFLICT (user_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`. Unlike `DO NOTHING`, `DO UPDATE` guarantees Postgres always returns the row's `id` whether it was inserted or already existed.

---

## Phase 5: Hardening

### What was built and why
- **Security headers (`helmet`):** Sets defensive HTTP headers (such as `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Strict-Transport-Security`) and hides Express's `X-Powered-By` fingerprint header.
- **Configurable CORS (`cors`):** Reads `CORS_ORIGIN` from `env.js`. Supports `*` in local dev or a comma-separated allowlist of exact frontend origins in production—without code changes.
- **HTTP logging (`morgan`):** Uses compact colored `'dev'` logs locally and standard `'combined'` logs in production. Skipped in `test` mode to keep Jest output clean. Morgan never logs request bodies or `Authorization` headers, so passwords and JWTs stay out of logs.
- **Rate limiters (`src/middleware/rateLimiters.js`):**
  - `generalLimiter`: 100 requests per 15 minutes per IP on `/api/v1` (leaves `/health` unthrottled so hosting uptime probes never fail with `429`).
  - `authLimiter`: 10 requests per 15 minutes per IP on `/auth/login` and `/auth/register` to slow down brute-force and credential-stuffing attacks.
  - Custom `handler` forwards `AppError(429, 'TOO_MANY_REQUESTS', ...)` into `errorHandler` so even `429` matches the standard JSON error shape.
  - `app.set('trust proxy', 1)` in production ensures Render's reverse proxy forwards the real client IP instead of throttling every user under one proxy IP.
- **Consistent error handling (`src/middleware/errorHandler.js`):** Added a `res.headersSent` guard and `413 PAYLOAD_TOO_LARGE` handling to pair with `express.json({ limit: '100kb' })`. Every error (`400`, `401`, `404`, `409`, `413`, `429`, `500`, `503`) now uses `{ error: { code, message, details? } }`.

### Interview questions & short answers

1. **Why do you put a stricter rate limit on `/auth/login` and `/auth/register` than on the rest of the API?**
   - Those endpoints are unauthenticated and prime targets for brute-force password guessing, credential stuffing, and spam account creation. Throttling them to 10 attempts per 15 minutes per IP sharply limits attacks without bothering normal logged-in usage.

2. **Why is `app.set('trust proxy', 1)` important when deploying behind Render or Nginx?**
   - Behind a reverse proxy, `req.ip` would otherwise be the proxy's internal IP address, meaning every user shares one rate-limit bucket and one attacker could lock out everyone. Setting `trust proxy` to `1` tells Express to trust the first proxy hop's `X-Forwarded-For` header.

3. **Does CORS protect my API from `curl` or Postman attacks?**
   - No. CORS is enforced only by **web browsers** to stop malicious websites from reading your API responses with a victim's browser. It does not block direct HTTP clients like `curl`—authentication (`requireAuth`), validation, and rate limiting handle those.

---

## Phase 6: Summarizer Service

### What was built and why
- **Provider abstraction (`src/services/summarizer.service.js`):** Exposes a single function, `summarize(text)`, and chooses an implementation based on `AI_PROVIDER` from `env.js`:
  - `mock` (default): deterministically extracts the first sentence (whitespace-normalized, capped at 150 characters with `...`). Lets local dev and automated tests run fast, offline, and free.
  - `openai`: calls OpenAI's official Chat Completions endpoint (`POST https://api.openai.com/v1/chat/completions`) using Node's built-in `fetch`, reading `AI_API_KEY` and `AI_MODEL` strictly from environment variables (nothing hardcoded).
- **Fail-fast config (`src/config/env.js`):** Validates `AI_PROVIDER` is either `mock` or `openai`, and requires `AI_API_KEY` and `AI_MODEL` when `openai` is selected.
- **Timeout & `502 Bad Gateway`:** Uses `AbortSignal.timeout(10_000)` so a hung upstream API cannot exhaust server resources. Network errors, timeouts, non-2xx responses, invalid JSON, and empty completions all map to `AppError(502, 'AI_PROVIDER_ERROR', 'Failed to generate summary')`—never leaking keys, raw provider error payloads, or note content.
- **Endpoint (`POST /api/v1/notes/:id/summarize`):** Protected by `requireAuth`, validates `:id`, enforces ownership (`404` for other users' notes), summarizes `content` (falling back to `title` if `content` is empty), persists the summary with `updateSummary`, and returns `200 { data: note }`.

### Interview questions & short answers

1. **Why return `502 Bad Gateway` instead of `500 Internal Server Error` when the AI API fails?**
   - `500` means *our* server hit an unexpected bug. `502 Bad Gateway` specifically tells clients and monitoring tools that an *upstream dependency* we called failed or timed out.

2. **Why put `summarize(text)` behind a provider switch (`mock` vs `openai`)?**
   - It decouples business logic (`notes.service.js`) from any specific vendor (the **Adapter/Strategy pattern**). Tests stay fast and deterministic on `mock`, and swapping to Anthropic or a local model later only changes `summarizer.service.js`.

3. **Why is a timeout (`AbortSignal.timeout`) mandatory when calling external HTTP APIs?**
   - Without a timeout, a slow or stalled third-party server leaves Node requests hanging indefinitely, holding sockets and memory until your API becomes unresponsive (**cascading failure**).

---

## Phase 7: Automated Tests

### What was built and why
- **Test setup helper (`tests/setup.js`):** Forces `NODE_ENV=test` and `AI_PROVIDER=mock` before importing `env`/`pool`, so tests always target `TEST_DATABASE_URL` and never accidentally touch production data or call a paid AI API. Provides `prepareDatabase()` (runs idempotent migrations), `resetDatabase()` (`TRUNCATE ... RESTART IDENTITY CASCADE` between tests), and `closeDatabase()` (`pool.end()` so Jest exits cleanly without open handles).
- **Auth integration tests (`tests/auth.test.js`):** Tests `/health`, registration success + email normalization + no `password_hash`, duplicate email (`409`), short password / invalid email (`400`), login success, identical `401` message for wrong email vs wrong password, and `/auth/me` with valid/missing/invalid tokens.
- **Notes integration tests (`tests/notes.test.js`):** Tests `401` without token, full CRUD with normalized/deduplicated tags, partial `PATCH` behavior (omitted tags preserved, array replaced, `[]` cleared), ownership enforcement (`404` for User B on read/update/delete/summarize), validation errors (`400`), pagination `meta`, `ILIKE` search with literal `%` escaping, tag filtering (keeping all tags on matched notes), and `POST /notes/:id/summarize` with the `mock` provider.
- **Why `--runInBand`:** Integration tests share one real Postgres test database and truncate tables between tests. Running suites sequentially prevents two test files from wiping each other's rows mid-test.

### Integration tests vs. unit tests (plain English)
- **Unit tests** test **one small function in isolation** (for example, `mockSummarize(text)` or a password helper), mocking out databases and network calls. They run in milliseconds and pinpoint exactly which line of logic broke.
- **Integration tests** test **how multiple layers work together**—here, Supertest sends real HTTP requests through Express middleware, Zod validation, JWT auth, controllers, services, repositories, and a real PostgreSQL test database. They are slightly slower than unit tests, but they catch real bugs that mocks miss (SQL syntax errors, missing foreign-key constraints, Express 5 middleware quirks, transaction bugs).

### Interview questions & short answers

1. **Why do you run integration tests against a real PostgreSQL test database instead of mocking `pg`?**
   - Mocking `pg` only proves your code called a fake function—it would miss SQL syntax mistakes, wrong column names, broken `UNIQUE` constraints, and transaction rollback bugs. Testing against a real Postgres test DB verifies the actual queries end to end.

2. **Why is `--runInBand` used in the `npm test` script?**
   - Jest normally runs test files in parallel workers. Because our integration tests share one `smart_notes_test` database and `TRUNCATE` tables between tests, parallel execution would cause race conditions where one file deletes rows another file just inserted.

3. **Why does `app.js` export `app` separately from `server.js` calling `app.listen()`?**
   - Supertest accepts the Express app object directly and handles ephemeral HTTP requests internally. Importing `server.js` would bind port 3000, clash across runs, and keep Jest hanging after tests finish.

---

## Phase 8: Shipping & Deployment

### What was built and why
- **Containerization (`Dockerfile`, `.dockerignore`):** Uses the lightweight `node:20-alpine` image, copies `package.json` and `package-lock.json` before `src/` so Docker caches `npm ci --omit=dev` across code changes, excludes secrets/tests/docs via `.dockerignore`, and runs as the non-root `node` user.
- **API reference (`docs/API.md`):** Documents every endpoint, auth requirement, validation rule, response envelope, error code, and copy-paste `curl` example.
- **README (`README.md`):** Interview-ready overview covering tech stack, request-flow diagram, local setup, endpoints, key design decisions, Docker usage, and future improvements.

### Interview questions & short answers

1. **Why do you copy `package.json` and `package-lock.json` and run `npm ci --omit=dev` before `COPY src ./src` in the `Dockerfile`?**
   - Docker caches image layers. Keeping dependency installation in its own earlier layer means editing source code in `src/` reuses the cached `node_modules` layer instead of reinstalling packages on every build. `npm ci --omit=dev` gives reproducible installs and skips dev tools like Jest and Nodemon.

2. **Why add `USER node` in the `Dockerfile`?**
   - By default containers run as `root`. Running the Node process as the non-root `node` user follows the principle of least privilege and reduces blast radius if the app is ever compromised.

3. **Why does Render's free tier sometimes take ~30–60 seconds to answer the first request?**
   - Free web services spin down when idle and cold-start on the next request. Opening `/health` a few minutes before a demo or interview warms the service up.

---

## Upgrade: Checklists, Images, Exports & Modern UI

### What was built and why
- **Database migration (`002_rich_notes.sql`):** Added `is_pinned` and `color` columns on `notes`, a `checklist_items` table (`ON DELETE CASCADE`), and a `note_images` table storing uploaded images as `BYTEA` in PostgreSQL so attachments survive stateless Docker/cloud restarts.
- **Safe image uploads (`src/middleware/uploadImage.js`, `src/services/notes.service.js`):** Uses `multer` in memory (5 MB cap, MIME allowlist) plus **magic-byte verification** (checking real PNG/JPEG/GIF/WebP file signatures so renamed executables are rejected). Images are served with `X-Content-Type-Options: nosniff` and fetched via `Authorization: Bearer` + `blob:` URLs (with `img-src 'self' data: blob:` in `helmet` CSP) so JWTs are never placed in URL query strings.
- **Correlated subqueries (`src/repositories/notes.repository.js`):** Loads `checklist` and `images` metadata via `json_agg` subqueries so joining `note_tags` never multiplies rows, and never returns `note_images.data` (`BYTEA`) inside list/detail JSON payloads.
- **Exports (`src/services/export.service.js`):** Generates real `.pdf` (`pdfkit` with vector checkboxes and embedded PNG/JPEG), `.docx` (`docx` OOXML with embedded PNG/JPEG/GIF), `.md`, and `.txt` files with sanitized `Content-Disposition` filenames.
- **Modern UI (`public/`):** Added pin/unpin (pinned-first sorting), 7 color accents, interactive checklist with animated progress bar and reordering, Markdown formatting toolbar + XSS-safe DOM live preview (`Write` / `Split` / `Preview`), drag-and-drop & `Ctrl+V` clipboard image import with lightbox preview, and an export dropdown menu.
- **Jest + ESM (`package.json`):** Updated `npm test` to invoke Jest with Node's `--experimental-vm-modules` flag because `pdfkit`'s `fontkit` dependency ships ESM.
