# Smart Notes API

A RESTful backend built with **Node.js, Express 5, and PostgreSQL** where users register, log in with JWT authentication, and manage private notes with tags, search, pagination, and an AI-ready summarization service.

> **Live URL:** `<add your Render URL after deployment>`  
> **API Docs:** [docs/API.md](docs/API.md) · **Study Notes:** [docs/LEARNING_NOTES.md](docs/LEARNING_NOTES.md)

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20+ (CommonJS) |
| Framework | Express 5 |
| Database | PostgreSQL 15+ (`pg`, plain parameterized SQL — no ORM) |
| Validation | Zod 4 |
| Auth | `bcryptjs` + `jsonwebtoken` (JWT) |
| Hardening | `helmet`, `cors`, `express-rate-limit`, `morgan` |
| Config | `dotenv` with fail-fast validation (`src/config/env.js`) |
| Testing | Jest + Supertest against a real PostgreSQL test DB |
| Deployment | Docker (`node:20-alpine`), Render + Neon |

## Architecture & Request Flow

Every request follows a strict one-way layered architecture with no SQL outside repositories and no `req`/`res` objects inside services:

```text
Client Request
  │
  ▼
app.js (helmet → cors → morgan → express.json(100kb))
  │
  ▼
routes/ (rateLimiters → requireAuth → validate(zod))
  │
  ▼
controllers/ (read req.validated / req.user, send JSON)
  │
  ▼
services/ (business rules, bcrypt/JWT, AI summarizer)
  │
  ▼
repositories/ (parameterized SQL $1/$2, transactions)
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
   Update `DATABASE_URL`, `TEST_DATABASE_URL`, and `JWT_SECRET` (use a long random string). Leave `AI_PROVIDER=mock` for offline local development and tests, or set `AI_PROVIDER=openai` along with `AI_API_KEY` and `AI_MODEL`.

4. **Run migrations:**
   ```bash
   npm run migrate
   ```
   Running `npm run migrate` again safely skips already-applied files via `schema_migrations`.

5. **Start the development server:**
   ```bash
   npm run dev
   ```

6. **Run automated integration tests:**
   ```bash
   npm test
   ```
   Uses `TEST_DATABASE_URL`, runs migrations automatically, resets tables between tests, and forces `AI_PROVIDER=mock`.

## Endpoints

Full schemas and error codes are documented in [docs/API.md](docs/API.md).

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Liveness + PostgreSQL connectivity check (`200` / `503`) |
| `POST` | `/api/v1/auth/register` | No | Register account (`201`, `409` duplicate email) |
| `POST` | `/api/v1/auth/login` | No | Log in and receive `{ token }` (`200`, `401`) |
| `GET` | `/api/v1/auth/me` | Yes | Return current user profile (no `password_hash`) |
| `GET` | `/api/v1/notes` | Yes | List own notes with `search`, `tag`, `page`, `limit`, `meta` |
| `POST` | `/api/v1/notes` | Yes | Create note with optional normalized `tags` (`201`) |
| `GET` | `/api/v1/notes/:id` | Yes | Get one own note with its tags (`200`, `404`) |
| `PATCH` | `/api/v1/notes/:id` | Yes | Partial update (`title`, `content`, `tags`) (`200`, `404`) |
| `DELETE` | `/api/v1/notes/:id` | Yes | Delete own note (`204`, `404`) |
| `POST` | `/api/v1/notes/:id/summarize` | Yes | Generate & save summary (`200`, `404`, `502` on provider error) |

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

# Create, filter, and summarize notes
curl -X POST http://localhost:3000/api/v1/notes \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Demo","content":"First sentence. Second sentence.","tags":["Work","SQL"]}'

curl "http://localhost:3000/api/v1/notes?search=sentence&tag=sql&page=1&limit=10" \
  -H "Authorization: Bearer <TOKEN>"

curl -X POST http://localhost:3000/api/v1/notes/1/summarize \
  -H "Authorization: Bearer <TOKEN>"
```

## Key Design Decisions

- **Why PostgreSQL (no ORM):** Relational tables (`users`, `notes`, `tags`, `note_tags`) enforce ownership, uniqueness, and cascading deletes directly in the database. Writing plain SQL with `pg` makes joins, upserts, transactions, and indexes completely transparent.
- **Why parameterized SQL (`$1`, `$2`):** Separates SQL structure from user input so query values can never be executed as SQL—eliminating SQL injection, including escaped `ILIKE` wildcards.
- **Why layered architecture:** Keeping `routes → controllers → services → repositories` makes business logic easy to read, test, and swap (for example, switching `AI_PROVIDER` between `mock` and `openai` only touches `summarizer.service.js`).
- **Why stateless JWT (`{ userId }` only):** Allows horizontally scaling without a server-side session table while keeping the signed (not encrypted) payload minimal.
- **Why `404` instead of `403` for other users' notes:** Avoids leaking whether a guessed note ID exists in the database (prevents IDOR probing).
- **Why transactions + `note_tags` join table:** Models many-to-many tags cleanly and guarantees a note and its tags are saved atomically (`BEGIN`/`COMMIT`/`ROLLBACK`).
- **Why `AI_PROVIDER=mock` by default:** Provides an AI-ready summarization service out of the box so local development and CI tests run deterministically with zero external cost; switching to `openai` requires only environment variables.

## Running with Docker

```bash
docker build -t smart-notes-api .
docker run -p 3000:3000 --env-file .env smart-notes-api
```

## Future Improvements

- Refresh token rotation and logout/revocation list
- Redis caching for frequently read paginated note lists
- GitHub Actions CI pipeline running `npm test` against a Postgres service container
- PostgreSQL full-text search (`tsvector` + GIN index) for ranked search at scale
- Additional AI provider adapters (e.g. Anthropic) alongside OpenAI and `mock`
