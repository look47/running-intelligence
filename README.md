# Running Intelligence (backend core)

## Status
- Tested (synthetic fixtures): analytics in `src/lib/analytics.ts` (`npm test`).
- NOT tested: Garmin client, Supabase sync, API routes, typecheck/build (no network/credentials here).
- Verified from Garmin's official FAQ/README: base URL, token exchange (ApiKey header, 24h, no refresh), activity-list endpoint and its start/limit/startDate/endDate params. Unit-tested with a fake fetch only.
- Still UNVERIFIED: token response body shape and activity JSON field names. Call `GET /api/garmin/probe` after deploy and share the (redacted) output so the mapping can be confirmed. Raw JSON is stored in `activities.raw`.
- Wellness (HRV, sleep, Body Battery) endpoints are known but not yet imported.
- Not built: Supabase Auth login, dashboard/activity/training pages, laps/records/wellness import, in-app LLM coach, GPT Action OpenAPI route.

## Setup
1. Supabase: run migrations in order (`0001_init.sql`, then `0002_fit_pace_analysis.sql`); create your user; insert a `profiles` row with that user id.
2. Vercel: import the repo, set the env vars in `.env.example` plus `OWNER_USER_ID`.
3. After deploy: `GET /api/garmin/probe`, then use **Sincronizza Garmin** until the full-history backfill completes. The import resumes from its saved offset and upserts by Garmin activity id, so repeating it is duplicate-safe.
4. Use **Importa campioni FIT** to import lap summaries and per-record speed/distance samples for every running activity. This is a separate resumable step because Garmin provides the FIT file per activity.
5. `npm install && npm run typecheck`, deploy, then `POST /api/sync` with header `X-API-Key`.

The pace analysis uses FIT samples, a centered five-sample speed window, measured distance increments, and excludes timer pauses, FIT laps marked rest/recovery, and gaps longer than five seconds. Activities without a readable FIT file remain visibly marked as pending or error; they are not silently estimated from activity-average pace.

Endpoints: `GET /api/health`, `POST /api/sync`, `GET /api/cron/sync` (Vercel cron), `GET /api/coach/today`, `GET /api/coach/context`.
