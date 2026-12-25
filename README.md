# Smart Notes

A full-stack note-taking application powered by **Node.js, Express 5, PostgreSQL, and a modern vanilla JS frontend**. Users register, log in with JWT authentication, and manage private notes featuring **tags, interactive checklists, pasted/dropped image attachments, Markdown editing with live preview, pin & color accents, AI-ready summaries, and exports to PDF, Word (`.docx`), Markdown (`.md`), and Plain Text (`.txt`)**.

> **Repository:** https://github.com/neelzanwar26/smart-notes-api  
> **Live URL:** `<add your deployed Coolify or Render URL>`  
> **API Docs:** [docs/API.md](docs/API.md) · **Study Notes:** [docs/LEARNING_NOTES.md](docs/LEARNING_NOTES.md)

## Features

- **Authentication & Security:** Register, login, `/auth/me` with `bcryptjs` password hashing, minimal `{ userId }` JWT payloads, `helmet` (with strict CSP allowing `blob:` image previews), configurable `cors`, `morgan` request logging, per-route rate limiters, and `404` (not `403`) ownership enforcement.
- **Notes CRUD & Organization:** Create, read, partially update, delete, **pin/unpin** (pinned-first sorting), and apply **7 color accents** (`default`, `indigo`, `emerald`, `amber`, `rose`, `sky`, `violet`).
- **Tags, Search & Pagination:** Normalized, deduplicated many-to-many tags updated inside PostgreSQL transactions, wildcard-escaped `ILIKE` search across title and content, `EXISTS`-based tag filtering, and `page`/`limit`/`meta.total` pagination.
- **Interactive Checklists:** Add, edit inline, toggle completion with live progress bar, reorder (`↑`/`↓`), and delete checklist items — saved atomically inside the same database transaction.
- **Image Attachments (PostgreSQL `BYTEA`):** Upload PNG, JPEG, WebP, or GIF files (max 5 MB, up to 10 images per note) via button click, drag-and-drop, or `Ctrl+V` clipboard paste. Validated with both `multer` MIME filtering and **magic-byte signature checks**, stored in PostgreSQL so uploads survive container restarts, and rendered securely using authenticated `fetch` + `blob:` URLs with a full-screen lightbox.
- **Document Exports:** One-click export to **PDF** (`pdfkit` with vector checkboxes and embedded PNG/JPEG), **Word (`.docx`)** (`docx` OOXML with embedded PNG/JPEG/GIF), **Markdown (`.md`)**, and **Plain Text (`.txt`)**.
- **AI-Ready Summarization:** `POST /api/v1/notes/:id/summarize` backed by `summarizer.service.js` with a deterministic `mock` provider (default) and an `openai` adapter using Node's built-in `fetch`, configurable `AI_API_KEY`/`AI_MODEL`, 10-second timeout, and `502` on provider failure.
- **Modern Interactive Web UI (`public/`):** Zero-build vanilla HTML/CSS/JS workspace served directly by Express, with Markdown formatting toolbar (`B`, `I`, `H2`, code, code block, list, quote, link), **`Write` / `Split` / `Preview`** modes using an XSS-safe DOM renderer, light/dark mode, keyboard shortcuts (`Ctrl+S`, `Ctrl+B`, `Ctrl+I`, `Ctrl+V`), toast notifications, and live `/health` status pill.

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20+ (CommonJS) |
| Backend | Express 5 |
| Database | PostgreSQL 15+ (`pg`, parameterized plain SQL — no ORM) |
| Validation | Zod 4 |
| Auth | `bcryptjs` + `jsonwebtoken` (JWT) |
| Uploads | `multer` (in-memory) + magic-byte validation + PostgreSQL `BYTEA` |
| Exports | `pdfkit` (`.pdf`), `docx` (`.docx`), native UTF-8 (`.md`, `.txt`) |
| Hardening | `helmet`, `cors`, `express-rate-limit`, `morgan` |
| Frontend | Vanilla HTML5, CSS3, ES6 JavaScript (zero build step) |
| Testing | Jest 30 + Supertest against a real PostgreSQL test DB (`19/19` passing) |
| Deployment | Docker (`node:20-alpine`), Coolify or Render + Neon |

## Architecture & Request Flow

Every API request follows a strict layered flow — no SQL outside repositories and no `req`/`res` objects inside services:

```text
Browser UI (public/) or API Client
  │
  ▼
app.js (helmet → cors → morgan → express.json(100kb) → express.static(public/))
  │
  ▼
routes/ (rateLimiters → requireAuth → validate(zod) → uploadImage)
  │
  ▼
controllers/ (read req.validated / req.user / req.file, send JSON or binary)
  │
  ▼
services/ (business rules, bcrypt/JWT, magic-byte check, AI summarizer, exports)
  │
  ▼
repositories/ (parameterized SQL $1/$2, transactions, json_agg subqueries)
  │
  ▼
PostgreSQL (pg.Pool)
  │
  └── Errors anywhere ──▶ middleware/errorHandler.js
```

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create two empty PostgreSQL databases:**
   ```sql
   CREATE DATABASE smart_notes;
   CREATE DATABASE smart_notes_test;
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL`, `TEST_DATABASE_URL`, and `JWT_SECRET` (use a long random string).
   - `DB_SSL`: optional — set `false` for internal Docker Postgres (e.g., Coolify), `true` for TLS cloud Postgres (e.g., Neon/Render), or leave blank for automatic (`true` in production, `false` otherwise).
   - `AI_PROVIDER`: `mock` by default for offline dev/tests, or `openai` along with `AI_API_KEY` and `AI_MODEL`.

4. **Run database migrations:**
   ```bash
   npm run migrate
   ```
   Applies `001_init.sql` and `002_rich_notes.sql` once each inside transactions tracked by `schema_migrations`. Running it again safely prints `No pending migrations.`.

5. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open **http://localhost:3000** for the web UI, or **http://localhost:3000/health** for the DB liveness check.

6. **Run automated integration tests:**
   ```bash
   npm test
   ```
   Runs `node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand` (needed for `pdfkit`'s ESM `fontkit` dependency) against `TEST_DATABASE_URL` with `AI_PROVIDER=mock`. Covers auth, CRUD, tags, checklists, pin/color ordering, image magic-byte validation/upload/fetch/delete, cross-user `404` checks, pagination, search, mock summarization, and PDF/DOCX/MD/TXT exports (**2 suites, 19 tests**).

## Endpoints

Full request/response schemas and error codes are documented in [docs/API.md](docs/API.md).

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Liveness + PostgreSQL connectivity check (`200` / `503`) |
| `POST` | `/api/v1/auth/register` | No | Register account (`201`, `409` duplicate email) |
| `POST` | `/api/v1/auth/login` | No | Log in and receive `{ token }` (`200`, `401`) |
| `GET` | `/api/v1/auth/me` | Yes | Return current user profile (no `password_hash`) |
| `GET` | `/api/v1/notes` | Yes | List own notes (pinned first) with `search`, `tag`, `page`, `limit`, `meta` |
| `POST` | `/api/v1/notes` | Yes | Create note with optional `tags`, `is_pinned`, `color`, `checklist` (`201`) |
| `GET` | `/api/v1/notes/:id` | Yes | Get one own note with tags, checklist, and image metadata (`200`, `404`) |
| `PATCH` | `/api/v1/notes/:id` | Yes | Partial update (`title`, `content`, `tags`, `is_pinned`, `color`, `checklist`) (`200`, `404`) |
| `DELETE` | `/api/v1/notes/:id` | Yes | Delete own note and cascaded relations (`204`, `404`) |
| `POST` | `/api/v1/notes/:id/summarize` | Yes | Generate & save summary (`200`, `404`, `502` on provider error) |
| `POST` | `/api/v1/notes/:id/images` | Yes | Upload image (`multipart/form-data`, field `image`, max 5 MB) (`201`) |
| `GET` | `/api/v1/notes/:id/images/:imageId` | Yes | Fetch raw image bytes with `nosniff` header (`200`, `404`) |
| `DELETE` | `/api/v1/notes/:id/images/:imageId` | Yes | Delete attached image (`204`, `404`) |
| `GET` | `/api/v1/notes/:id/export?format=pdf\|docx\|md\|txt` | Yes | Download note as PDF, Word (`.docx`), Markdown, or plain text (`200`, `404`) |

### Quick `curl` Examples

```bash
# Health check
curl http://localhost:3000/health

# Register & log in
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}'

curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}'

# Create a note with tags, color, pin, and checklist
curl -X POST http://localhost:3000/api/v1/notes \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Demo","content":"First sentence. Second sentence.","tags":["Work","SQL"],"is_pinned":true,"color":"emerald","checklist":[{"text":"Write tests","is_checked":true}]}'

# Upload an image & export as PDF
curl -X POST http://localhost:3000/api/v1/notes/1/images \
  -H "Authorization: Bearer <TOKEN>" \
  -F "image=@diagram.png"

curl -L "http://localhost:3000/api/v1/notes/1/export?format=pdf" \
  -H "Authorization: Bearer <TOKEN>" \
  -o demo.pdf
```

## Key Design Decisions

- **Why PostgreSQL (no ORM):** Relational tables (`users`, `notes`, `tags`, `note_tags`, `checklist_items`, `note_images`) enforce ownership, uniqueness, and cascading deletes directly in the database. Plain SQL with `pg` keeps joins, upserts, transactions, and indexes transparent.
- **Why parameterized SQL (`$1`, `$2`):** Separates query structure from user input so values can never execute as SQL — preventing SQL injection (including escaped `ILIKE` wildcards).
- **Why correlated `json_agg` subqueries:** Loads `checklist` and `images` metadata without multiplying rows alongside `LEFT JOIN note_tags`, and excludes `BYTEA` blobs from list/detail JSON responses.
- **Why PostgreSQL `BYTEA` for images:** Keeps uploads transactional, user-scoped, and persistent across ephemeral Docker/cloud container restarts without external object-storage setup. Magic-byte validation blocks spoofed file extensions.
- **Why `404` instead of `403` for other users' resources:** Prevents attackers from probing whether another user's note or image ID exists.
- **Why `DB_SSL` env toggle:** Lets the same codebase connect seamlessly to TLS-required managed hosts (Neon/Render) and non-TLS internal Docker networks (Coolify) without code changes.
- **Why stateless JWT + `blob:` previews:** Keeps auth scalable (`{ userId }` payload only) and avoids putting JWTs in `<img src>` URL query strings.

## Deployment (Docker / Coolify / Render)

### Docker (local)
```bash
docker build -t smart-notes-api .
docker run -p 3000:3000 --env-file .env -e NODE_ENV=development -e DATABASE_URL="postgres://postgres:YOUR_PASSWORD@host.docker.internal:5432/smart_notes" smart-notes-api
```

### Coolify (self-hosted open-source PaaS)
1. Spin up a PostgreSQL database inside your Coolify project and copy its **internal URL**.
2. Add a new **Application → Public Repository** pointing to `https://github.com/neelzanwar26/smart-notes-api.git` (`master`, Build Pack: `Dockerfile`, Port: `3000`, Health Check: `/health`).
3. Set `NODE_ENV=production`, `PORT=3000`, `DATABASE_URL=<internal URL>`, **`DB_SSL=false`**, `JWT_SECRET=<64-char hex>`, `JWT_EXPIRES_IN=1h`, `CORS_ORIGIN=*` (or your domain), and `AI_PROVIDER=mock`.
4. Deploy, then run `node src/db/migrate.js` once in the container Terminal (or configure it as a Pre-deployment Command).

### Render + Neon (managed cloud)
1. Provision a PostgreSQL database on Neon and run `npm run migrate` against its connection string.
2. Create a Render Web Service from GitHub (Runtime: `Docker` or `Node`, Health Check: `/health`).
3. Set the same environment variables with `DB_SSL=true` (or leave `DB_SSL` unset — SSL defaults to `true` in production).

## Future Improvements

- S3/R2 object storage migration for large media libraries
- Refresh token rotation and logout/revocation list
- Redis caching for paginated note queries
- GitHub Actions CI pipeline running `npm test` against a Postgres service container
- PostgreSQL full-text search (`tsvector` + GIN index)
- Additional AI provider adapters (e.g., Anthropic) alongside `mock` and `openai`
