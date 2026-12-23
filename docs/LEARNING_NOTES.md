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
