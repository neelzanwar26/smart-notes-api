# Smart Notes API Reference

Base URL for versioned routes: `/api/v1`  
Health check URL: `/health` (no `/api/v1` prefix)

All request and response bodies are JSON (`Content-Type: application/json`). Protected routes require:

```http
Authorization: Bearer <token>
```

## Response Formats

### Success (single resource)
```json
{
  "data": { }
}
```

### Success (paginated list)
```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 0
  }
}
```

### Error
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      { "field": "email", "message": "Must be a valid email address" }
    ]
  }
}
```
*(The `details` array is included only on `VALIDATION_ERROR` responses.)*

Common error codes: `VALIDATION_ERROR` (400), `INVALID_JSON` (400), `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401), `NOT_FOUND` (404), `EMAIL_EXISTS` (409), `PAYLOAD_TOO_LARGE` (413), `TOO_MANY_REQUESTS` (429), `INTERNAL_ERROR` (500), `AI_PROVIDER_ERROR` (502), `SERVICE_UNAVAILABLE` (503).

---

## Health

### `GET /health`
- **Auth:** None (not rate-limited)
- **Purpose:** Liveness probe that runs `SELECT 1` against PostgreSQL.
- **Responses:**
  - `200`: `{ "data": { "status": "ok", "database": "up" } }`
  - `503`: `{ "error": { "code": "SERVICE_UNAVAILABLE", "message": "Database is unavailable" } }`

---

## Authentication

Rate limit: **10 requests per 15 minutes per IP** on `/auth/register` and `/auth/login`.

### `POST /api/v1/auth/register`
- **Auth:** None
- **Body:**
  - `email` (string, valid email, trimmed and lowercased)
  - `password` (string, 8–128 characters)
- **Responses:**
  - `201`: `{ "data": { "id": 1, "email": "alice@example.com" } }`
  - `400`: `VALIDATION_ERROR`
  - `409`: `EMAIL_EXISTS`
  - `429`: `TOO_MANY_REQUESTS`

```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}'
```

### `POST /api/v1/auth/login`
- **Auth:** None
- **Body:**
  - `email` (string, valid email, trimmed and lowercased)
  - `password` (string, required)
- **Responses:**
  - `200`: `{ "data": { "token": "<jwt>" } }`
  - `400`: `VALIDATION_ERROR`
  - `401`: `INVALID_CREDENTIALS` (identical message for wrong email and wrong password)
  - `429`: `TOO_MANY_REQUESTS`

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}'
```

### `GET /api/v1/auth/me`
- **Auth:** Bearer token required
- **Responses:**
  - `200`: `{ "data": { "id": 1, "email": "alice@example.com", "created_at": "2026-12-23T12:00:00.000Z" } }`
  - `401`: `UNAUTHORIZED`

```bash
curl http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer <token>"
```

---

## Notes

All `/api/v1/notes` routes require a valid Bearer token. Users can only read, modify, summarize, or delete their own notes; accessing another user's note returns `404` (never `403`).

### Note Object
```json
{
  "id": 1,
  "user_id": 1,
  "title": "Postgres Notes",
  "content": "Parameterized queries prevent SQL injection.",
  "summary": null,
  "is_pinned": false,
  "color": "indigo",
  "created_at": "2026-12-23T12:00:00.000Z",
  "updated_at": "2026-12-23T12:00:00.000Z",
  "tags": ["backend", "postgres"],
  "checklist": [
    { "id": 1, "text": "Write tests", "is_checked": true, "position": 0 }
  ],
  "images": [
    {
      "id": 1,
      "filename": "diagram.png",
      "mime_type": "image/png",
      "size_bytes": 12480,
      "created_at": "2026-12-25T08:50:00.000Z"
    }
  ]
}
```
*(Binary `BYTEA` image data is never included in JSON responses; fetch it via `GET /api/v1/notes/:id/images/:imageId`.)*

### `GET /api/v1/notes`
- **Auth:** Bearer token required
- **Query parameters:**
  - `search` (optional, max 200 chars): case-insensitive `ILIKE` match on `title` or `content` (wildcards escaped)
  - `tag` (optional, max 50 chars): trimmed, lowercased exact tag name filter (matched notes still return all of their tags)
  - `page` (optional, integer ≥ 1, default `1`)
  - `limit` (optional, integer 1–50, default `10`)
- **Responses:**
  - `200`: `{ "data": [ ...notes ], "meta": { "page": 1, "limit": 10, "total": 1 } }`
  - `400`: `VALIDATION_ERROR`
  - `401`: `UNAUTHORIZED`

```bash
curl "http://localhost:3000/api/v1/notes?search=postgres&tag=backend&page=1&limit=10" \
  -H "Authorization: Bearer <token>"
```

### `POST /api/v1/notes`
- **Auth:** Bearer token required
- **Body:**
  - `title` (string, required, trimmed, 1–200 chars)
  - `content` (string, optional, default `""`, max 50,000 chars)
  - `tags` (array of strings, optional, default `[]`, max 20 tags; each trimmed, lowercased, 1–50 chars, deduplicated)
- **Responses:**
  - `201`: `{ "data": note }`
  - `400`: `VALIDATION_ERROR`
  - `401`: `UNAUTHORIZED`

```bash
curl -X POST http://localhost:3000/api/v1/notes \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Postgres Notes","content":"Parameterized queries prevent SQL injection.","tags":["Backend","postgres"]}'
```

### `GET /api/v1/notes/:id`
- **Auth:** Bearer token required
- **Params:** `id` (positive integer)
- **Responses:**
  - `200`: `{ "data": note }`
  - `400`: `VALIDATION_ERROR`
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`

```bash
curl http://localhost:3000/api/v1/notes/1 \
  -H "Authorization: Bearer <token>"
```

### `PATCH /api/v1/notes/:id`
- **Auth:** Bearer token required
- **Params:** `id` (positive integer)
- **Body:** at least one of:
  - `title` (string, trimmed, 1–200 chars)
  - `content` (string, max 50,000 chars; empty string `""` clears content)
  - `tags` (array of strings; omitted leaves tags unchanged, `[]` clears all tags, non-empty replaces the full tag set in a transaction)
- **Responses:**
  - `200`: `{ "data": note }`
  - `400`: `VALIDATION_ERROR`
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`

```bash
curl -X PATCH http://localhost:3000/api/v1/notes/1 \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"tags":["interview","sql"]}'
```

### `DELETE /api/v1/notes/:id`
- **Auth:** Bearer token required
- **Params:** `id` (positive integer)
- **Responses:**
  - `204`: Empty body
  - `400`: `VALIDATION_ERROR`
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`

```bash
curl -X DELETE http://localhost:3000/api/v1/notes/1 \
  -H "Authorization: Bearer <token>"
```

### `POST /api/v1/notes/:id/summarize`
- **Auth:** Bearer token required
- **Params:** `id` (positive integer)
- **Behavior:** Generates a summary of `content` (falling back to `title` if `content` is empty) using `AI_PROVIDER` (`mock` by default, or `openai` using `AI_API_KEY` and `AI_MODEL` with a 10-second timeout), saves it on the note, and returns the updated note.
- **Responses:**
  - `200`: `{ "data": note }`
  - `400`: `VALIDATION_ERROR`
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`
  - `502`: `AI_PROVIDER_ERROR`

```bash
curl -X POST http://localhost:3000/api/v1/notes/1/summarize \
  -H "Authorization: Bearer <token>"
```

---

## Images

Images are stored in PostgreSQL (`note_images.data` as `BYTEA`), capped at **5 MB per image** and **10 images per note**. Only PNG, JPEG, WebP, and GIF files passing both MIME and magic-byte validation are accepted.

### `POST /api/v1/notes/:id/images`
- **Auth:** Bearer token required
- **Body:** `multipart/form-data` with file field `image`
- **Responses:**
  - `201`: `{ "data": { "id", "filename", "mime_type", "size_bytes", "created_at" } }`
  - `400`: `VALIDATION_ERROR`, `INVALID_FILE_TYPE`, `INVALID_IMAGE`, `IMAGE_LIMIT_REACHED`
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`
  - `413`: `PAYLOAD_TOO_LARGE`

```bash
curl -X POST http://localhost:3000/api/v1/notes/1/images \
  -H "Authorization: Bearer <token>" \
  -F "image=@diagram.png"
```

### `GET /api/v1/notes/:id/images/:imageId`
- **Auth:** Bearer token required
- **Responses:**
  - `200`: Raw binary image bytes (`Content-Type` matches image MIME, `X-Content-Type-Options: nosniff`)
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`

### `DELETE /api/v1/notes/:id/images/:imageId`
- **Auth:** Bearer token required
- **Responses:**
  - `204`: Empty body
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`

---

## Export

### `GET /api/v1/notes/:id/export`
- **Auth:** Bearer token required
- **Query parameters:**
  - `format`: `pdf` (default), `docx`, `md`, or `txt`
- **Responses:**
  - `200`: Binary or text file download with sanitized `Content-Disposition: attachment; filename="..."`
  - `400`: `VALIDATION_ERROR`
  - `401`: `UNAUTHORIZED`
  - `404`: `NOT_FOUND`

```bash
curl -L "http://localhost:3000/api/v1/notes/1/export?format=pdf" \
  -H "Authorization: Bearer <token>" \
  -o note.pdf
```
