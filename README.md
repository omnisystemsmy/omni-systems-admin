# Omni Systems Admin

The private admin for the Omni Systems website (**omnisystems.my**). It manages:

| Group | Sections |
| --- | --- |
| Website | Services, Service categories, Products, Portfolio, About page, Team (each with SEO: title, description, focus keyword, "About this page" text, FAQ) |
| Blog | Articles, Newsletter, Subscribers (published on omnisystems.my/blog and /ms/blog) |
| Social | Posts, Calendar, Accounts |

The dashboard shows visitor analytics for omnisystems.my: page views, visitors, WhatsApp/call/email clicks, contact
forms and outbound clicks, recorded by the website's `app/api/track` into `site_events`.

Stack: Vite + React and Supabase. This repo owns the database: migrations, seeds and Edge Functions live in `supabase/`.

## Commands

```bash
npm run dev          # http://localhost:5180
npm run build        # production build into dist/
```

## Environment

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | The Omni Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key (safe in the browser, because RLS protects the data) |
| `VITE_WEBSITE_URL` | Defaults to `https://www.omnisystems.my` |

Never put the secret or `service_role` key here, in Vercel, or in any client code.

## Database setup

A new Supabase project: run `supabase/setup-omni.sql` in the SQL Editor (all migrations), then
`supabase/seed-website.sql` for the website content. `supabase/setup-website.sql` is the website tables, their SEO
columns and the seed in one file. Then add your account to `admin_users` (the statement is at the end of
`setup-omni.sql`).

## Access

- Email and password sign-in through Supabase Auth. After sign-in the app reads the user's own row in `admin_users`.
  No row means a "No admin access" screen.
- The UI only reflects access. The real protection is RLS: anonymous visitors can only read published rows, and only
  `private.is_admin()` users can write.

## Website rebuilds

The website reads published rows when it builds (`scripts/pull-content.mjs` there). Saving a live item calls the
`site-deploy` Edge Function, which starts a Vercel Deploy Hook kept in the secret `WEBSITE_DEPLOY_HOOK` (at most one
build a minute).
