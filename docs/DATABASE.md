# Metooo — Database Architecture & Conventions

## 1. Database Choice & Local Setup

**MongoDB Community Server** (installed natively on the development machine) is the sole primary database for Metooo, accessed via **Mongoose ODM**.

- Default local connection URI: `mongodb://127.0.0.1:27017/metooo`
- Configured via `MONGODB_URI` in `apps/backend/.env` (never committed to Git).
- If authentication is enabled, include username/password in `MONGODB_URI` and URL-encode any special characters in the password.
- Official MongoDB installation guide: https://www.mongodb.com/docs/manual/administration/install-community/

## 2. Mongoose Connection Management

Managed centrally in `apps/backend/src/config/database.ts`:

- Single shared Mongoose connection per backend process (`mongoose.connect(...)`).
- Validated `MONGODB_URI` at startup via Zod (`apps/backend/src/config/env.ts`).
- Configured `serverSelectionTimeoutMS` (default `5000 ms`), `connectTimeoutMS` (default `10000 ms`), and connection pooling (`maxPoolSize: 10`, `minPoolSize: 1`).
- Event logging for `connected`, `disconnected`, `reconnected`, and `error`.
- Graceful `mongoose.disconnect()` invoked during `SIGINT` / `SIGTERM` server shutdown.

## 3. Schema Design Conventions (For Future Modules)

When implementing business collections in later phases, follow these standards:

1. **Consistent Naming:** Singular PascalCase Mongoose model names (`PassengerSession`, `TrainRoom`, `ChatMessage`) mapping to plural snake_case or lowercase collections.
2. **ObjectId References:** Reference related documents via `Schema.Types.ObjectId` with `ref` where relational integrity is helpful.
3. **Timestamps & Validation:** Enable `{ timestamps: true }` (`createdAt`, `updatedAt`) and enforce strict schema validation (`strictQuery: true`, explicit field constraints).
4. **Explicit Indexes & Uniqueness:** Define all indexes explicitly on schemas (`schema.index(...)`), including unique constraints where business keys require them.
5. **Lean Queries:** Use `.lean()` on read-only queries that do not require Mongoose document hydration or instance methods.
6. **Avoid Unbounded Arrays & N+1 Queries:** Store high-volume items (e.g., chat messages, game events) in dedicated collections rather than unbounded embedded arrays, and avoid deep `.populate()` loops.

## 4. Temporary Data & TTL Expiration Strategy

Metooo is privacy-focused and designed around temporary metro journeys:

- Ephemeral collections (anonymous sessions, train rooms, temporary chat messages, mini-game states) should include an `expiresAt: Date` field indexed with a MongoDB TTL index (`{ expiresAt: 1 }, { expireAfterSeconds: 0 }`).
- **Important:** MongoDB's background TTL monitor runs approximately once every 60 seconds and does not guarantee exact-second deletion. Always filter expired documents in queries (`expiresAt: { $gt: new Date() }`) and perform explicit cleanup when a journey or room terminates.
- Never permanently retain passenger location trails or chat transcripts beyond their active journey window.

## 5. Backup Considerations

- For local native MongoDB instances, back up databases using `mongodump` / `mongorestore`.
- For production deployments, use scheduled `mongodump` snapshots or managed MongoDB point-in-time recovery.
