# Metooo

**Metooo** is a lightweight, mobile-first web application for **Pune Metro** passengers (Purple Line and Aqua Line) to connect with co-travellers on the same physical train directly from a mobile browser without login or app installation.

> **Current Phase:** Foundational Architecture & Development Environment Setup.  
> Business modules (anonymous identity, metro routes/timetables, train matching, group chat, tunnel resilience, mini-games, journey summary) will be built in subsequent phases.

---

## Technology Stack

### Frontend (`apps/frontend`)

- **React 19** + **TypeScript**
- **Vite** + **Tailwind CSS** (`@tailwindcss/vite`)
- **React Router** (`react-router-dom`)
- **TanStack Query** (`@tanstack/react-query`)
- **Axios** + **Zod**
- **Lucide React** icons

### Backend (`apps/backend`)

- **Node.js** + **Express 5** + **TypeScript**
- **MongoDB Community Server** (native local or managed URI) + **Mongoose ODM**
- **Socket.IO** real-time server foundation
- **Zod** environment & request validation
- **Pino** + `pino-http` structured logging with secret redaction
- **Helmet**, **CORS**, and **Express Rate Limit**

### Tooling

- **npm workspaces** monorepo
- **ESLint** (flat config) & **Prettier**
- **Vitest**, **Supertest**, **React Testing Library**

---

## Project Architecture

```text
                 METOOO APPLICATION

              React + TypeScript
                  FRONTEND
                     |
                REST API / HTTP
                     |
               Node.js + Express
                  BACKEND
                     |
          +----------+----------+
          |                     |
       Mongoose              Socket.IO
          |                     |
   Native MongoDB           WebSocket
                            Foundation
```

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for full details.

---

## Prerequisites

- **Node.js**: `>= 24.0.0` (see `.nvmrc`)
- **npm**: `>= 10.0.0`
- **MongoDB Community Server** installed natively on your machine (or a reachable MongoDB connection string):
  - Official guide: https://www.mongodb.com/docs/manual/administration/install-community/

---

## Installation & Environment Setup

1. **Install dependencies from the repository root:**

   ```bash
   npm install
   ```

2. **Create environment files from examples:**

   ```powershell
   Copy-Item apps/backend/.env.example apps/backend/.env
   Copy-Item apps/frontend/.env.example apps/frontend/.env
   ```

   By default, `apps/backend/.env.example` points to your native local MongoDB instance (`mongodb://127.0.0.1:27017/metooo`). If you use authentication, URL-encode special characters in the password inside `MONGODB_URI`.

3. **Ensure local MongoDB Community Server is running** on `127.0.0.1:27017`.

4. **Start Frontend and Backend together:**

   ```bash
   npm run dev
   ```

   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000/api/v1`

---

## Available Scripts

| Command                | Description                                                 |
| ---------------------- | ----------------------------------------------------------- |
| `npm run dev`          | Start backend and frontend concurrently (`concurrently -k`) |
| `npm run dev:backend`  | Start only the Express backend (`tsx watch`)                |
| `npm run dev:frontend` | Start only the Vite React frontend                          |
| `npm run build`        | Type-check and build both applications                      |
| `npm run typecheck`    | Run TypeScript type checks across workspaces                |
| `npm run lint`         | Run ESLint across workspaces                                |
| `npm run format`       | Format repository files with Prettier                       |
| `npm run test`         | Run Vitest suites across backend and frontend               |

---

## Documentation

- [Architecture Overview](./docs/ARCHITECTURE.md)
- [API Documentation](./docs/API_DOCUMENTATION.md)
- [Database Guide](./docs/DATABASE.md)
- [Developer Setup Guide](./docs/DEVELOPMENT_SETUP.md)

---

## Troubleshooting

- **`/api/v1/health/ready` returns `503` or backend exits on startup:** Confirm your native MongoDB service (`mongod`) is running on `127.0.0.1:27017` and `MONGODB_URI` in `apps/backend/.env` is valid.
- **CORS blocked in browser:** Verify `CORS_ORIGIN` in `apps/backend/.env` matches the frontend origin (`http://localhost:5173`).
