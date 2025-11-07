Setup

1. Ensure Node.js 18+ is installed.
2. Install dependencies: `npm install`.
3. Environment variables are in the project root `.env`:
   - `MONGODB_URI`
   - `DB_NAME`
   - `PORT` (defaults to 3001)
4. Start server: `npm run start`.

Disable Database

- Set `DISABLE_DB=true` in `.env` to run the API without connecting to MongoDB.
- While disabled, endpoints return `503` with `{ ok:false, error:"Database disabled." }` and the frontend should fall back to local storage.

API

- `GET /api/health` — ping database
- `POST /api/signup` — create account `{ username, email, password }`
- `POST /api/login` — login `{ username, password }`
- `GET /api/users/top?limit=10` — top users by points
- `GET /api/users/:username` — fetch a user (excluding password)