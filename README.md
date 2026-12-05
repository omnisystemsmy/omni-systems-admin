# Yusuf Aiman Admin

The private admin for both sites, at **admin.yusufaiman.me**. It manages:

| Group | Sections | Public site |
| --- | --- | --- |
| Hub | Resources, Courses, Apps, Services (and service categories) | the hub (`HUB-YUSUF-AIMAN`) |
| Portfolio | Projects, Skills, Updates | yusufaiman.me (`WEBSITE-YUSUF-AIMAN`) |

Stack: Vite + React, with the same Supabase project as the hub (ref `uyionvutboouumbliwdo`). This repo also owns the database: all migrations and seeds live in `supabase/`.

## Commands

```bash
npm run dev          # http://localhost:5180
npm run build        # production build into dist/
npx supabase db push --remote --yes                 # apply new migrations to the live database
node ../HUB-YUSUF-AIMAN/scripts/generate-seed.mjs   # rebuild supabase/seed.sql from the hub's fallback data
node --experimental-strip-types scripts/generate-portfolio-seed.mjs   # rebuild supabase/seed-portfolio.sql from the portfolio's in-code data
```

On this machine run `export PATH="/c/ProgramData/nvm/v22.23.1:$PATH"` first in Git Bash.

Seeds are **insert-only** (`on conflict (slug) do nothing`), so running one again never overwrites edits made in the admin.

## Environment

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key (safe in the browser, because RLS protects the data) |
| `VITE_HUB_URL` | The hub's live origin, used for previews of site-relative images and for "View live" links |
| `VITE_PORTFOLIO_URL` | `https://yusufaiman.me` |

Never put the secret or `service_role` key here, in Vercel, or in any client code.

## Access

- Email and password sign-in through Supabase Auth. After sign-in the app reads the user's own row in `admin_users`. No row means a "No admin access" screen.
- The UI only reflects access. The real protection is RLS: anonymous visitors can only read published rows, and only `private.is_admin()` users can write.
- Robots are blocked by a `noindex` meta tag and by `X-Robots-Tag` on every path (`vercel.json`). The page also refuses to be framed (`X-Frame-Options: DENY`).

To add an admin: create the user in Supabase → Authentication → Users (Auto Confirm), then in the SQL editor:

```sql
insert into public.admin_users (user_id) select id from auth.users where email = 'person@example.com';
```

Admin emails stay out of migrations, because migrations are committed.

## Screens

| Path | Screen |
| --- | --- |
| `/` | Dashboard (`src/admin/Dashboard.jsx`), described below |
| `/:section` | List: search, status filter (All / Published / Drafts; `?status=draft` preselects it), rows with thumbnail, group, price, status and updated date. Row actions: open, duplicate (as a draft), delete. |
| `/:section/new` | Editor for a new item |
| `/:section/:id` | Editor for an existing item |
| `/social` | Social posts: Upcoming / Published / Drafts / Failed, with each account's result; search, platform and label filters. Row actions: post now, retry failed, duplicate, delete. |
| `/social/new`, `/social/:id` | Composer: accounts grouped by brand (a toggle per platform, platform quick-picks, saved selections), one text with optional per-account text, emoji and saved hashtag sets, a Threads thread (extra parts posted as replies; "Split" cuts long text), media with video covers, per-platform settings (YouTube title/tags/category, Instagram collaborators, TikTok privacy and disclosures, LinkedIn visibility, Facebook link), private labels, feed-style previews per account, checks, and a sticky bar with Save draft / Post now / Schedule (Ctrl/⌘+S saves a draft). Once something has gone out, the post is read-only and shows links to the live posts. |
| `/social/calendar` | Month calendar (agenda list on phones) with thumbnails, a state legend and platform / label filters. Drag a post to another day to move it. |
| `/social/accounts` | Connect, reconnect and disconnect accounts; shows when a sign-in needs renewing. |
| `/blog` | Articles for yusufaiman.me/blog: a Performance strip for the whole blog (see Blog analytics), All / Live / Scheduled / Drafts, language filter, sort (recent, most viewed, most product clicks, most leads), search, numbers and an SEO score per article. Row actions: open on the site, delete. |
| `/blog/new`, `/blog/:id` | Article editor (see Blog editor below). |

**Sidebar** (`AdminShell` in `src/admin/AdminApp.jsx`): sections grouped as Overview (Dashboard), Social (Posts, Calendar, Accounts), Hub and Portfolio, each with an icon; the active one is filled. At the bottom: links to both live sites, the account menu (email, Sign out) and the theme toggle. The panel button in the top bar collapses it to an icon rail (labels show on hover; remembered in this browser). Under 1024px the same button opens it as a drawer.

**Top bar** (`src/admin/chrome.jsx`):
- **Search** (click, or Ctrl/⌘ K): pages, Create actions, every row of every section, and social posts. Arrow keys and Enter.
- **Notifications** (bell): accounts that need reconnecting, plus recent downloads, buy clicks, app opens, WhatsApp enquiries, resume downloads, contact forms, and social posts that went out or failed. Refreshes every minute; the badge counts what is new since you last opened it (remembered in this browser).

**Dashboard** shows real data only: `dashboard_stats(days)` over `site_events`, plus the content tables.
- **Period:** 7, 30 or 90 days, compared with the period before.
- **KPI cards:**
  - visitors (one per browser-tab visit);
  - page views;
  - downloads (hub files plus the resume);
  - enquiries (WhatsApp plus the contact form);
  - clicks out (buy, open app, outbound links).
- **Traffic:** page views per day, portfolio vs hub, with a table view.
- **Where visitors come from:** sources and devices.
- **Top pages** and **Top actions**.
- **Latest activity:** a table across both sites.
- **Needs attention.**
- **Content:** a table per section.
- **Recent edits.**

**How events are recorded:**
- **Hub:** `src/lib/track.js` writes to `site_events` with the publishable key.
- **Portfolio:** `components/analytics/Tracker.tsx` sends to its own `/api/track`, which writes to Supabase on the server.
- **What is filtered:** only `*.yusufaiman.me` is recorded, and bots are skipped.
- **Privacy:** no IP, user agent or personal data is stored.
- **Excluding your own visits:** open a site with `?notrack=1` once per device and browser; `?notrack=0` turns tracking back on.

## Editor

- **Layout**: a two-column form, with a right rail holding Publishing (Draft/Published, Featured, Position) and a live Preview.
- **Slug**: generated from the title until you edit it by hand. The hint shows the public URL.
- **Creatable dropdowns** list existing values and offer **Create "…"**. A new service category inserts a row into `service_divisions` and becomes a tab on the hub.
- **Uploads** go straight to Supabase Storage (`covers` for images up to 5 MB; `downloads` for free files up to 50 MB). SVG is not allowed. Paid files are never uploaded.
- **Install as an app**: the admin is a PWA (`public/manifest.webmanifest`, `public/sw.js`, icons `icon-192.png` / `icon-512.png` / `apple-touch-icon.png` with an "ADMIN" label). The sidebar's **Install app** opens the browser's install prompt on Chrome and Edge (desktop and Android); on iPhone and iPad it explains Share → Add to Home Screen (`install.jsx`). The service worker only caches the app itself (pages network-first, `/assets/*` once loaded); Supabase requests always go to the network. It registers on the built site only, not in `npm run dev`. Bump `VERSION` in `sw.js` to clear old caches.
- **Image sizes**: every image upload shows the ratio and pixel size the sites display it at (`IMAGE_SIZES` in `controls.jsx`), and once an image is in, whether it fits or will be cropped or blurry. Resource covers 4:5 (1080 × 1350); course and service covers 4:3 (1600 × 1200, cards crop from the top); project and achievement images 16:9 (1920 × 1080, cards show the middle 4:3); app icons, skill logos and experience logos 1:1 (512 × 512); project gallery 16:10 (1600 × 1000); update covers 1200 × 630. These come from the hub's and portfolio's CSS: change both together.
- **Saving**: Ctrl+S saves. The browser warns before leaving with unsaved changes. Toasts confirm each action.
- **Errors**: a duplicate slug or code is shown on the matching field.
- **View live**: shown for published items.

### SEO for hub items and portfolio pages

Resources, courses, apps, services, projects, experience and achievements have `seo: '<kind>'` in `entities.jsx`, which adds (`ItemSeo.jsx`, rules in `seoRules.js`):

- **SEO card** in the right rail: focus keyword, Google preview, SEO title and meta description with length bars, **Hide from search engines**, and a score out of 100 with a checklist (keyword placement, title and description length, About length and headings, FAQ, image, links). The score also shows in each list row. Shared look with the blog: `SeoUi.jsx`.
- **About this page** (hub items, experience and achievements): the article editor (TipTap, loaded lazily via `ContentEditor.jsx`) for the page's main text, with headings, images (uploaded to `covers/items/…`), product cards, callouts and embeds. Projects use their page details instead. Experience and achievements each have their own portfolio page (`/experience/<slug>`, `/achievements/<slug>`); the text shows there as the Overview, else the short description.
- **FAQ**: up to 12 questions and answers, shown on the page and sent to Google as FAQPage data.
- **Hub rebuild**: saving, publishing, unpublishing or deleting a live hub item calls the Edge Function `site-deploy` (`deploy.js`), which starts a hub build on Vercel so its prerendered pages and sitemap catch up (about 2 minutes; at most one build a minute). It needs the secret `HUB_DEPLOY_HOOK`: in Vercel, the hub project → Settings → Git → Deploy Hooks → create one for `main`, then `npx supabase secrets set HUB_DEPLOY_HOOK=<url>`. Deploy the function with `npx supabase functions deploy site-deploy --yes`.
- **Page SEO** (`/pages`, `PageSeo.jsx`, under Portfolio in the menu): the portfolio's main pages (Home, About, Projects, Experience, Skills, Achievements, Resume, Contact), one row each in `page_seo`. Same SEO card and FAQ, plus a **Page text** shown near the end of the page under “In more detail”. Empty fields keep the wording in the portfolio's code, copied into `PAGE_DEFAULTS` in `seoRules.js` for the preview and score: keep the two in step when a page's title changes. The portfolio updates within a minute (ISR); no rebuild is needed.

### Portfolio fields

| Section | Fields |
| --- | --- |
| Projects | name, slug, category, stage (Completed / In development), summary, description, technologies, cover, live URL, "Case study page" switch (`details_available`), featured |
| Skills | name, slug, primary and secondary categories, description, icon, verification (Confirmed / Project based / Needs verification), related projects, keywords, featured |
| Experience | role (title), slug, organisation, category, period, current switch, description, skills, logo, link, featured |
| Achievements | title, slug, organisation, category, year, description, cover, link, featured |
| About page | one row per section: kind (Hero, Text, Facts, Timeline, List), small label, title (`*words*` in italics), slug (the `#anchor`), text, and items edited as rows (stats, facts, steps or points) |
| Resume | name of the resume, header (name, headline, location, email, phone, website, LinkedIn, GitHub), summary, picked experience and projects (each with its own bullet points), education rows, skills (toggles by category), picked achievements, additional rows, optional PDF. Featured = shown at /resume |
| Updates | title, slug, kind, summary, body, cover, link, published date, tags, featured |

The portfolio reads published projects, experience, skills, achievements and About sections server-side and refreshes every 60 seconds, so edits appear within about a minute (see `WEBSITE-YUSUF-AIMAN/docs/content-from-supabase.md`). Case-study pages stay in the portfolio's code. `details_available` only tells the site whether to link to one. The portfolio has no updates page yet, so updates have no "View live" link.

## Blog editor

The blog editor lives in `src/admin/blog/` and loads only on /blog, because TipTap is large. Articles are stored as Markdown in `blog_posts`, and the portfolio shows them at `/blog/<slug>`.

- **Writing** (`RichEditor.jsx`, TipTap): a Notion-style page with a cover, title, summary and body.
  - Type **/** for blocks: text, heading, subheading, lists, quote, callout, code, divider, image, product, video or post, FAQ section.
  - Select text for bold, italic, strike, code, link (Ctrl/⌘ K), H2, H3 or quote.
  - Drop or paste images; they upload to `covers/blog/<slug>/`. Click an image to edit its alt text.
- **Custom blocks** (`extensions.jsx`), saved in the Markdown as:
  - `:::product {type="course" slug="x"} :::`: a card for a hub resource, course, app or service;
  - `:::callout {type="tip"}` … `:::`: a tip, note or warning;
  - `:::embed {url="…" caption="…"} :::`: a YouTube video or a social post (Instagram, Facebook, Threads, LinkedIn, TikTok). Any other link, X included, shows as a link card. Add one with /video, by pasting a link on an empty line, or from "Your published posts" in `EmbedPicker.jsx`, which lists posts published from Social. The rules for each platform are in `embeds.js`, copied in the portfolio (`src/lib/embeds.ts`) and in `supabase/functions/_shared/embeds.ts`.
- **Side panel**:
  - **SEO** (`seo.js`): a score out of 100 and a Google preview. It also has the SEO title and meta description with length bars, and the focus keyword. A checklist covers keyword placement and density, length, headings, FAQ, cover and image alt text, internal and external links, and product cards. Below the fields, a preview of the share image the portfolio makes from the title, topic and cover (live articles only).
  - **Settings**: URL slug, tags, Featured, Hide from search engines (noindex).
  - **Sell**: product cards in the text, plus the products for the closing "Take the next step" section (`ProductPicker.jsx`, `catalog.js`).
  - **Outline**: headings (click to jump), words, reading time.
- **Publishing**:
  - Save draft, Schedule or Publish. Scheduling sets a future `published_at`, and the article goes live by itself.
  - Live articles get Update and Unpublish.
  - Ctrl/⌘ S saves. The browser warns before you leave with unsaved changes.
- **Languages** (English and Bahasa Melayu):
  - Each article has a `lang` (`en` or `ms`). Malay articles show at `/ms/blog/<slug>` and use Malay categories (Panduan, Pembangunan Web, Tutorial …). A slug only has to be unique within its language.
  - The list has an All / English / Malay filter (`/blog?lang=ms`), an EN/BM badge on each row and a note when an English article has no Malay edition.
  - "New Malay article" (Create menu, or `/blog/new?lang=ms`) starts a Malay article. A new article can also switch language in Settings.
  - **Editions**: in Settings → Language, "Create Malay edition" copies the article into a linked Malay draft to translate. You can instead link an existing article in the other language, or unlink. A linked pair is stored as `translation_of` (the Malay article points at the English one), and the portfolio uses it for hreflang and the "Read in English / Baca dalam Bahasa Melayu" link.

## Blog analytics

`src/admin/blog/Stats.jsx` reads `blog_stats(days, post_id)`, which counts `site_events` in the database. Real data only.

- **The reader journey**, for 7, 30 or 90 days and compared with the period before:
  1. **Views** and visitors of the article on the portfolio;
  2. **Read to the end**: visitors who reached the end of the text after at least 10 seconds (`article_read`);
  3. **Product clicks**: clicks on its product cards (`buy_click` on the portfolio);
  4. **Hub visits**: visits to the hub that came from the article's links;
  5. **Leads**: downloads, buy clicks, app opens and WhatsApp enquiries on the hub in those visits.
- **Where it shows**:
  - the Performance strip at the top of `/blog` (all articles), plus views, read rate, clicks and leads on each live row. Click the numbers to open that article's stats;
  - the **Stats** tab in the editor (`/blog/<id>?tab=stats`): the journey, views per day, where readers come from, which product cards were clicked and which leads followed.
- **How the hub knows the article**: article links carry `utm_campaign=<slug>` (`ms/<slug>` for Malay). The hub keeps it for the visit as `campaign = blog:<slug>`.
- An article is matched by its current URL, so changing a slug starts its numbers again.

## Newsletter

Readers subscribe to new guides in three places. Sign-up is double opt-in: an address is only `subscribed` after its owner clicks the link in the confirmation email.

- **Where readers sign up**:
  - a box at the end of every article and on `/blog`, in English and Malay;
  - a popup card on the blog. It appears once, when a reader is halfway through an article, or after 20 seconds on `/blog`. Closing it keeps it away for 14 days, and it never shows again after a sign-up;
  - the hub's download box. A free download asks for an email first, with "No thanks, just download" underneath. Sources are stored as `hub:<path>`.
- **Flow**:
  1. The form posts to the portfolio's `/api/newsletter`, which rate-limits per visitor and has a honeypot for bots. The hub calls the same route, allowed by CORS.
  2. That calls the Edge Function `newsletter` (`supabase/functions/newsletter`). The function saves the address as `pending` and sends the confirmation email through Resend: one per address per 5 minutes, at most 100 an hour.
  3. The link opens `yusufaiman.me/newsletter/confirm`, which confirms in the browser after the page loads, so mail scanners cannot confirm on their own.
  4. Every email has an unsubscribe link (`/newsletter/unsubscribe`, a button) and a `List-Unsubscribe` header.
- **Sending: `/blog/newsletter`** (`src/admin/blog/Newsletter.jsx`):
  - Write a newsletter with the same editor as articles. Product cards, callouts and embeds work, and images can be added. In the email a video shows as its thumbnail linked to YouTube, and a post as a card with a "View on …" button.
  - "Start from an article" fills in the subject, an intro, the link and the article's products.
  - Pick the audience: English, Malay or everyone.
  - **Preview the email**, or **Send me a test**, which goes to your admin address marked [Test].
  - **Send now** emails every confirmed subscriber in the audience, each with their own unsubscribe link.
  - Sending runs through the Edge Function `newsletter-send`, for admins only. It sends 500 addresses per call in batches of 100, and the page keeps calling until everyone has it.
  - Every address is recorded in `newsletter_deliveries`, so nobody gets the same issue twice. A send that stops (rate limit, outage, closed tab) carries on with "Carry on sending". Failed addresses can be retried.
  - Links to the sites get `utm_source=newsletter&utm_medium=email`. An issue made from an article uses that article's campaign, so its clicks show in the article's stats.
  - A sent issue can no longer be edited.
- **Admin `/blog/subscribers`** (`src/admin/blog/Subscribers.jsx`):
  - counts: subscribed, new in 30 days, pending, unsubscribed;
  - filters by status and language, and search;
  - Unsubscribe and Delete per address;
  - **Export CSV** of confirmed addresses.
- **Privacy**: the tables store only the address, language, the page it was signed up on and the dates. The public cannot read them; only the functions write them.
- **Resend limits**: the free plan sends 100 emails a day and 3,000 a month. That includes confirmation emails. Upgrade the plan before the list outgrows it.
- **Setup** (once):
  1. Push the migrations `20261208000000_newsletter.sql` and `20261209000000_newsletter_issues.sql`.
  2. Deploy the functions:
     - `npx supabase functions deploy newsletter --no-verify-jwt`
     - `npx supabase functions deploy newsletter-send`
  3. In Dashboard → Edge Functions → Secrets, add:
     - `RESEND_API_KEY`: a Resend API key with sending access;
     - `NEWSLETTER_FROM`: a sender on your verified Resend domain, e.g. `Yusuf Aiman <hello@yusufaiman.me>`.

## Code

The admin is **config-driven**. `src/admin/AdminApp.jsx` holds the shell, list and editor. Everything specific to a section is one object in `src/admin/entities.jsx`:

```js
{
  key, table, site, label, singular, titleKey,
  groupHeader, priceHeader, columns,
  blank(ctx), fromRow(row), loadContext(),
  validate(form, ctx), toPayload(form, ctx),
  Form, Preview,
  row: { thumb, sub, group, price },
  search(row, ctx), publicPath(row, ctx), duplicate(copy, ctx),
}
```

`GROUPS` sets which sections show under Hub and under Portfolio.

**To add a content type**:
1. Add a migration for the table and its RLS.
2. Add an entity object.
3. Add it to `ENTITIES` and to a group.

| File | Role |
| --- | --- |
| `src/admin/controls.jsx` | Form controls, uploads, toasts, confirm dialog |
| `src/lib/mappers.js` | Row mappers used by the hub previews |
| `src/lib/sites.jsx` | `SITES`, `siteAsset`, `siteLink`, `SiteImg`: resolve a site-relative path such as `/assets/x.png` against the right site |
| `src/styles/site.css` | A copy of the hub's `styles.css`, so previews look like the real cards. Re-copy it when the hub's card styles change. |
| `src/admin/admin.css` | Admin-only styles |
| `src/admin/social/` | Social section: `Social.jsx` (posts, calendar, accounts), `Composer.jsx`, `AccountPicker.jsx`, `Previews.jsx` + `previews.css` (feed-style previews), `platforms.jsx` (limits, checks, brand marks, brand grouping), `data.js` (queries, uploads, video covers), `social.css` |
| `src/admin/blog/` | Blog: `Blog.jsx` (list, editor page, side panel), `RichEditor.jsx`, `extensions.jsx` (product, callout, embed, slash menu), `ProductPicker.jsx`, `EmbedPicker.jsx`, `embeds.js`, `catalog.js` (hub items in one shape), `seo.js` (score and checks), `Stats.jsx` (analytics from `blog_stats`), `blog.css` |
| `supabase/functions/` | Edge Functions for social posting: `social-connect` (sign-in URL), `social-callback` (OAuth return), `social-publish` (posts due items; called by pg_cron). Shared code in `_shared/`. |

## Database

| Migration | What it does |
| --- | --- |
| `20261203000000_catalog.sql` | `admin_users`, `is_admin()`, the `touch_updated_at()` trigger, `products`, `courses`, RLS, storage buckets |
| `20261203000100_private_is_admin.sql` | Moves `is_admin()` into the `private` schema |
| `20261203000200_apps_services.sql` | `apps` and `services` |
| `20261203000300_service_divisions_and_covers.sql` | `service_divisions`, `services.cover_url` |
| `20261204000000_portfolio.sql` | `projects`, `skills`, `updates`, with the same conventions and RLS |
| `20261205000000_experiences_achievements.sql` | `experiences`, `achievements`, same conventions and RLS |
| `20261205000100_about_sections.sql` | `about_sections` (the About page), same conventions and RLS |
| `20261205000200_resumes.sql` | `resumes` (the Resume builder), same conventions and RLS |
| `20261205000300_skill_logos.sql` | `skills.logo_url`: optional uploaded logo (shown instead of the built-in brand icon) |
| `20261205000400_project_details.sql` | `projects.details` (jsonb): everything on a project's page beyond the card |
| `20261205000500_hub_events.sql` | `hub_events`: downloads, buy clicks, app opens and enquiries recorded by the hub (`src/lib/track.js`). Anyone can insert (only those columns; no personal data); only admins can read or delete. Pushed 2026-12-04; renamed by the next migration. |
| `20261205000600_site_events.sql` | `hub_events` → `site_events` for both sites: adds `site`, `session_id`, `referrer` and `device`, plus page views and portfolio events. Also adds `dashboard_stats(days)`, which does every dashboard count in the database (security invoker, so RLS applies: admins only). |
| `20261205000700_social.sql` | Social posting: `social_accounts`, `social_tokens` and `social_oauth_states` (no grants to anon/authenticated: Edge Functions only), `social_posts`, `social_post_targets`, the `social_claim_targets` work queue, the public `social` bucket (admin writes), and two pg_cron jobs (publish check every minute; token refresh daily). Pushed and functions deployed 2026-12-04. Setup: `docs/social-setup.md`. |
| `20261205000800_social_labels.sql` | `social_posts.labels` (private labels for sorting and filtering; at most 20). Pushed 2026-12-05. |
| `20261206000000_blog.sql` | `blog_posts`: Markdown articles with SEO fields and products (jsonb). `lang` and `translation_of` are ready for Malay editions. The public can read an article only when `status = published` and `published_at <= now()`, so a future date schedules it. Admins read and write everything. Pushed 2026-12-05. |
| `20261207000000_blog_analytics.sql` | `site_events.campaign` (`<utm_medium>:<utm_campaign>` of the visit; insert allowed like the other columns) and the `article_read` event. Adds `blog_stats(days, post_id)`: per article and blog-wide views, visitors, reads, product clicks, hub visits and leads, plus views per day, sources, products clicked and leads (security invoker: admins only). Pushed 2026-12-05. |
| `20261208000000_newsletter.sql` | `newsletter_subscribers` (email, lang, status pending / subscribed / unsubscribed, source page, token, dates). No access for the public; the `newsletter` Edge Function writes it; admins read, unsubscribe and delete. Adds the `newsletter_signup` site event. Pushed 2026-12-05; function deployed. |
| `20261209000000_newsletter_issues.sql` | `newsletter_issues` (subject, preview text, Markdown body, audience en / ms / all, linked article, status draft / sending / sent, counts) and `newsletter_deliveries` (one row per address per issue). Admins write drafts; only the `newsletter-send` function changes status and records deliveries. A sent issue cannot be edited. |
| `20261210000000_item_seo.sql` | `seo_title`, `seo_description`, `focus_keyword`, `faqs` (jsonb array of `{q, a}`) and `noindex` on `products`, `courses`, `apps`, `services` and `projects`, plus `content` (the About section, Markdown) on the four hub tables. Adds `site_deploys` (rebuild times for `site-deploy`; admins read, only the function writes). |
| `20261211000000_portfolio_seo.sql` | The same SEO fields plus `content` on `experiences` and `achievements`. Adds `page_seo`: one row per main portfolio page (`path` is the key, limited to the eight pages), with the SEO fields, `content` and `faqs`. Anyone reads; admins write. |

All migrations are pushed, and the seeds below were run on 2026-12-04 (7 experiences, 12 achievements, 9 About sections, 1 featured resume, details for 6 projects). RLS checked with the publishable key: anonymous reads work, anonymous inserts are refused (401). Seeds are insert-only and generated from the portfolio's code:

- `supabase/seed-experiences-achievements.sql`: `node --experimental-strip-types scripts/generate-work-seed.mjs`
- `supabase/seed-about.sql`: `node --experimental-strip-types scripts/generate-about-seed.mjs`
- `supabase/seed-resume.sql`: `node --experimental-strip-types scripts/generate-resume-seed.mjs` RLS on the portfolio tables was checked with the publishable key on 2026-12-04: anonymous inserts are refused, and reads return only published rows.
- `supabase/seed-project-details.sql` (fill-only: sets details only where still empty): `node --experimental-strip-types scripts/generate-project-details-seed.mjs`

## Deploy

1. Push this folder to its own GitHub repo, and import it as a new Vercel project.
2. Add the four env vars above in Vercel.
3. Add the domain `admin.yusufaiman.me` in Vercel, and the CNAME record it asks for at the DNS provider.
4. In Supabase → Authentication → URL Configuration, add `https://admin.yusufaiman.me` to the redirect URLs.
5. Turn off **Allow new users to sign up** in Supabase.

The hub redirects `/admin` here, so deploy this app before pushing the hub.
# yusuf-aiman-admin
# yusuf-aiman-admin
# omni-systems-admin
