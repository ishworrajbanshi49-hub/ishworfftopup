# Ishwor FF Topup

Digital gaming top-up storefront for Nepal supporting **Garena Free Fire Diamonds**, **PUBG Mobile UC**, **TikTok Coins**, and **Facebook Stars** with **eSewa** payment verification (`9820507871`), order tracking, an authenticated **Owner Panel**, and optional **Supabase PostgreSQL** backend sync.

## Requirements

- **Node.js** `>= 22.18.0` (native TypeScript execution for `npm start`)
- **Supabase** project (recommended for persistent production storage)

## Local Setup

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`.

## Environment Variables

Configure these in `.env` (for local use) or your host's environment / secrets panel (**never commit `.env` to GitHub**):

| Variable | Required | Description |
| --- | --- | --- |
| `SUPABASE_URL` | Recommended | Your Supabase Project URL (`https://<project-ref>.supabase.co`) |
| `SUPABASE_SECRET_KEY` | Recommended | Supabase Secret key (or legacy `SUPABASE_SERVICE_ROLE_KEY`) — server-side only |
| `OWNER_EMAIL` | Recommended | Owner Panel login email (overrides built-in default) |
| `OWNER_PIN` | Recommended | Owner Panel PIN (overrides built-in default) |
| `ESEWA_NUMBER` | Optional | Default eSewa ID shown at checkout (defaults to `9820507871`) |
| `PORT` | Optional | Server port (defaults to `3000`) |

When Supabase variables are not set, orders fall back to local `data/store.json` (excluded from Git via `.gitignore`).

## Supabase Database Setup

1. Open **Supabase Dashboard → SQL Editor → New Query**.
2. Paste the contents of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
3. Sign in to the **Owner Panel** at the bottom of the site and click **eSewa QR & Prices → Check Connection** to verify both `orders` and `store_settings` tables are ready.

## Production Build & Run

```bash
npm run lint
npm run build
NODE_ENV=production npm start
```

Health check endpoint: `GET /api/health`.
