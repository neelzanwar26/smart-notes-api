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
