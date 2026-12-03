# Metooo — Architecture Overview

## 1. Monorepo Structure

Metooo uses **npm workspaces** with strict separation between applications, scripts, and documentation:

- `apps/frontend`: Mobile-first React + Vite SPA. Owns UI state, routing, TanStack Query cache, and typed Axios API calls. Contains zero secrets or database credentials.
- `apps/backend`: Express + TypeScript REST API and Socket.IO server. Owns environment validation, MongoDB/Mongoose connection lifecycle, security middleware, and real-time socket transport.
- `scripts`: Operational verification scripts.
- `docs`: Living architecture, API, database, and onboarding documentation.

## 2. Frontend / Backend Separation

The frontend and backend maintain independent `package.json`, `tsconfig.json`, build outputs, and runtime processes:

- **Frontend -> Backend HTTP:** Configured solely through `VITE_API_BASE_URL` in `apps/frontend/src/config/env.ts` and consumed via the centralized Axios instance in `apps/frontend/src/lib/api/client.ts`.
- **Error Normalization:** Axios errors are normalized into `ApiClientError` so UI components and hooks handle network failures, timeouts, and structured API errors uniformly.
- **Error Boundary:** `ErrorBoundary` wraps the React tree to catch rendering exceptions without crashing the whole tab.

## 3. Backend Modular Design

Inside `apps/backend/src`:

- `config/`: Startup environment validation (`env.ts`), MongoDB lifecycle (`database.ts`), CORS allowlist (`cors.ts`), and Pino redacting logger (`logger.ts`).
- `middleware/`: Cross-cutting Express middlewares (`request-id`, `validation`, `not-found`, `error`).
- `modules/`: Feature modules organized by domain (currently `health/`). Future modules (e.g., `identity`, `metro`, `trains`, `chat`, `games`) will follow the `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.model.ts`, `*.schema.ts` pattern.
- `shared/`: Reusable `AppError`, `ApiSuccessResponse` / `ApiErrorResponse` helpers, and `asyncHandler`.
- `realtime/`: Isolated Socket.IO initialization (`socket.server.ts`).
- `app.ts` vs `server.ts`: Express application construction (`createApp`) is decoupled from network listening and database startup (`server.ts`) so Supertest suites can exercise the HTTP pipeline without binding ports or requiring a live database.

## 4. Database Architecture

- **Primary Database:** Native **MongoDB Community Server** accessed exclusively through a single shared **Mongoose** connection pool (`apps/backend/src/config/database.ts`), configured via `MONGODB_URI` (default local: `mongodb://127.0.0.1:27017/metooo`).
- **Health Readiness:** `/api/v1/health/ready` checks Mongoose `readyState` and runs an explicit `admin().ping()` bounded by `MONGO_HEALTH_TIMEOUT_MS`.
- See [DATABASE.md](./DATABASE.md) for schema conventions and TTL expiration strategy.

## 5. Socket.IO Real-Time Architecture

- Attached to the same Node.js `http.Server` as Express in `apps/backend/src/realtime/socket.server.ts`.
- Uses the exact same CORS allowlist (`createCorsOptions`) as REST routes.
- Configured with `['websocket', 'polling']` transports, `pingInterval: 25000`, `pingTimeout: 20000`, and `maxHttpBufferSize` aligned with HTTP body limits.
- Closed gracefully during `SIGINT` / `SIGTERM` before HTTP server and MongoDB shutdown.

## 6. Future Scaling Strategy

- **Single-Instance Foundation:** Currently operates with in-memory Socket.IO room state and zero Redis overhead, matching the initial deployment footprint.
- **Horizontal Scaling:** When running multiple backend replicas behind a load balancer, attach `@socket.io/redis-adapter` (with Redis pub/sub) inside `registerSocketHandlers` in `socket.server.ts` so train rooms and broadcasts synchronize across instances, and enable sticky sessions at the load balancer if long-polling fallback is used.
