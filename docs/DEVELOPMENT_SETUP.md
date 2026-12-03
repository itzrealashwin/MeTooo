# Metooo — Developer Setup Guide

Follow these steps to set up the Metooo monorepo on a new development machine using a native MongoDB Community Server installation.

## 1. Prerequisites

1. **Node.js** (`>= 24.0.0`, see `.nvmrc`) and **npm** (`>= 10.0.0`).
2. **MongoDB Community Server** installed natively on your OS:
   - Official installation instructions: https://www.mongodb.com/docs/manual/administration/install-community/
3. **Git**.

Verify Node.js and npm:

```bash
node -v
npm -v
```

## 2. Install Workspace Dependencies

Run from the repository root:

```bash
npm install
```

This installs root tooling plus both `@metooo/frontend` and `@metooo/backend` workspace dependencies.

## 3. Configure Environment Variables

Copy the `.env.example` templates into active `.env` files (which are git-ignored):

### Windows PowerShell

```powershell
Copy-Item apps/backend/.env.example apps/backend/.env
Copy-Item apps/frontend/.env.example apps/frontend/.env
```

### macOS / Linux

```bash
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env
```

`apps/backend/.env` defaults to `MONGODB_URI=mongodb://127.0.0.1:27017/metooo`. If your MongoDB instance requires authentication or runs on a different URI, update `MONGODB_URI` accordingly (URL-encoding any special characters in the password).

## 4. Start & Verify Native MongoDB

- **Windows:** Ensure the `MongoDB` service is running (`Get-Service -Name "*Mongo*"` or Services console), or start `mongod` manually.
- **macOS (Homebrew):** `brew services start mongodb-community`
- **Linux (systemd):** `sudo systemctl start mongod`

Verify port `27017` is listening:

```powershell
Test-NetConnection -ComputerName 127.0.0.1 -Port 27017
```

## 5. Run the Applications

Start both backend (`http://localhost:4000`) and frontend (`http://localhost:5173`) together:

```bash
npm run dev
```

Or run them individually:

```bash
npm run dev:backend
npm run dev:frontend
```

Open `http://localhost:5173` in your browser. The Metooo Foundation landing page will verify that the backend API is reachable and MongoDB readiness passes.

## 6. Verification & Quality Checks

Run all checks from the repository root:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

When the backend is running, you can also run the foundation smoke script:

```bash
node scripts/verify-foundation.mjs
```

## 7. Stopping Services

- Press `Ctrl + C` in the `npm run dev` terminal to gracefully shut down both frontend and backend processes.
