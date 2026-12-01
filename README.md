# Zenth — AI Fitness OS

Zenth is an AI-powered fitness tracking platform built with Next.js 16 (App Router), TypeScript, Supabase (Postgres, Auth, RLS), Recharts, and the Google Gemini API.

> **Live Demo:** _Add your Vercel URL here after deploying_

## Features

- **Authentication & Route Protection:** Email/password auth with Supabase cookie sessions and `middleware.ts` route protection.
- **Dashboard:** Training stats (total workouts, weekly sessions, streak, total volume), quick-start workout flow, and recent activity.
- **Workouts:** Create blank workouts or start from a program template, log sets with rest timer & draft persistence, reorder/duplicate exercises, rename/delete/resume sessions.
- **Programs:** Create custom multi-day splits or start from built-in templates (Push/Pull/Legs, Upper/Lower, Full Body).
- **Progress Analytics:** Volume per workout line chart, weekly frequency bar chart, and Personal Records leaderboard.
- **AI Coach:** Context-aware strength & recovery coaching powered by Gemini (`gemini-3.5-flash`) with server-side auth, Zod validation, rate limiting, and 503 retry backoff.
- **User Profile:** Customize name, avatar, fitness goal, and preferred weight units (`kg` / `lb`).
- **PWA Support:** Installable web app with manifest and service worker.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   GEMINI_API_KEY=your_gemini_api_key
   ```
3. Run the SQL migrations in `supabase/migrations/` in your Supabase SQL Editor.
4. Start the dev server:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — Start development server
- `npm run build` — Production build
- `npm test` — Run unit tests
- `npm run lint` — Run ESLint

## Deploying on Vercel

1. Import this GitHub repository into [Vercel](https://vercel.com/new) and deploy from `main`.
2. Add environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY`
3. In **Supabase → Authentication → URL Configuration**, set **Site URL** to your Vercel production URL and add both your production URL and `http://localhost:3000/**` to **Redirect URLs**.
4. **Note:** Free-tier Supabase projects pause after 7 days of inactivity — wake it from the Supabase dashboard if needed.
