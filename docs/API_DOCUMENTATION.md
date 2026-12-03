# Metooo — API Documentation

## 1. Base Path & Conventions

- **API Prefix:** `/api/v1` (configurable via `API_PREFIX`)
- **Default Local Base URL:** `http://localhost:4000/api/v1`
- **Content-Type:** `application/json`
- **Request Tracing:** Every request receives an `X-Request-Id` response header (echoing an incoming `X-Request-Id` if provided, or generating a UUID v4).

## 2. Standard Response Structures

### Success Response

```json
{
  "success": true,
  "message": "Request completed successfully",
  "data": {},
  "meta": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

### Error Response

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message"
  },
  "meta": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

In production (`NODE_ENV=production`), internal exception details, stack traces, and database connection details are never included in API responses.

---

## 3. Health Endpoints

### `GET /api/v1/health/live`

Verifies that the Node.js/Express process is running. Does **not** depend on MongoDB availability.

- **Status `200 OK`:**

```json
{
  "success": true,
  "message": "Backend process is alive",
  "data": {
    "status": "ok",
    "service": "metooo-backend",
    "uptimeSeconds": 42,
    "timestamp": "2026-01-01T12:00:00.000Z"
  },
  "meta": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

### `GET /api/v1/health/ready`

Verifies that the backend is ready to serve traffic, including live MongoDB connectivity verified via a bounded `admin().ping()` check.

- **Status `200 OK` (Database Connected):**

```json
{
  "success": true,
  "message": "Backend is ready to serve requests",
  "data": {
    "ready": true,
    "status": "ready",
    "checks": {
      "database": {
        "status": "up",
        "latencyMs": 3
      }
    },
    "timestamp": "2026-01-01T12:00:00.000Z"
  },
  "meta": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

- **Status `503 Service Unavailable` (Database Unavailable):**

```json
{
  "success": false,
  "error": {
    "code": "SERVICE_UNAVAILABLE",
    "message": "Backend dependencies are not ready"
  },
  "meta": {
    "requestId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

---

## 4. HTTP Status Codes & Security Policies

| Status Code | Meaning                            | Typical Error Code                 |
| ----------- | ---------------------------------- | ---------------------------------- |
| `200`       | Success                            | —                                  |
| `400`       | Validation error or malformed JSON | `VALIDATION_ERROR`, `INVALID_JSON` |
| `403`       | Blocked by CORS origin allowlist   | `CORS_FORBIDDEN`                   |
| `404`       | Endpoint does not exist            | `ROUTE_NOT_FOUND`                  |
| `429`       | Rate limit exceeded                | `RATE_LIMIT_EXCEEDED`              |
| `500`       | Unexpected internal server error   | `INTERNAL_ERROR`                   |
| `503`       | Dependency (MongoDB) unavailable   | `SERVICE_UNAVAILABLE`              |

- **CORS:** Controlled via `CORS_ORIGIN` (comma-separated allowlist, default `http://localhost:5173`). Shared between Express and Socket.IO.
- **Rate Limiting:** Default `120` requests per `60000 ms` per IP under `API_PREFIX`.
- **Payload Limit:** Request bodies capped at `BODY_LIMIT` (default `100kb`).
