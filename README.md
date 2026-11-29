# TechVerse 2.0 – Digital Evaluation Portal

A university departmental exhibition evaluation portal. The initial workspace has an independent React/Vite frontend and Express API. PostgreSQL and application features are planned for later stages.

## Project structure

- `frontend/` — React UI built with Vite
- `backend/` — Express API
- `backend/src/server.js` — API entry point, including `GET /api/health`
- `database/migrations/` — reserved for future SQL migrations
- `docs/` — project documentation

## Requirements

- Node.js and npm

## Run the frontend

```sh
cd frontend
npm install
npm run dev
```

Vite prints the local URL after startup (usually `http://localhost:5173`). For a production build, run `npm run build`; to preview that build, run `npm run preview`.

## Run the backend

```sh
cd backend
npm install
npm run dev
```

The API listens on port `3001` by default. Set `PORT` to choose another port. Visit `http://localhost:3001/api/health`; the response is `{"status":"ok"}`. For production, run `npm start` from `backend/`.

Frontend and backend have separate package files and can be installed and run independently. No database, authentication, or evaluation features are configured in this stage.
