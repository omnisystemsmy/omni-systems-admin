# Social posting: setup

The admin's **Social** section posts to Facebook Pages, Instagram, Threads, LinkedIn (profile and Company Page), YouTube and TikTok. It uses each platform's own API directly, so it costs nothing. Each platform needs a free developer app, made once.

How it works:
- **Admin** (`src/admin/social/`): write the post, pick accounts, schedule it.
- **Supabase**: stores the post (`social_posts`, `social_post_targets`). `pg_cron` checks every minute; when a post is due, it calls the `social-publish` Edge Function, which posts it.
- **Sign-ins**: Connect sends you to the platform's sign-in, which comes back to `https://admin.yusufaiman.me/oauth/callback`. Vercel forwards that address to the `social-callback` Edge Function (`vercel.json`).
- **Tokens** live in `social_tokens`. Only the Edge Functions can read that table; the admin never sees a token.

**Use this redirect URI in every app:** `https://admin.yusufaiman.me/oauth/callback`

---

## 1. Supabase (once)

Run these from `ADMIN-YUSUF-AIMAN`. Claude asks before each one.

1. Push the migration (`20261205000700_social.sql`). It creates:
   - the tables;
   - the public `social` storage bucket (admins upload; 50 MB limit);
   - the two cron jobs.

   ```
   npx supabase db push
   ```
2. Deploy the functions:
   ```
   npx supabase functions deploy social-connect social-callback social-publish
   ```
3. Create the cron secret. It is a long random string that only cron and the function know.
   - Generate one: `openssl rand -hex 32`, or any password manager.
   - Store it in two places, using the same value in both:
     - **Vault**: Dashboard → SQL Editor → run
       `select vault.create_secret('PASTE_SECRET', 'social_cron_secret');`
     - **Edge Function secret** `SOCIAL_CRON_SECRET`: Dashboard → Edge Functions → Secrets.
4. Push the admin to Vercel, so that `/oauth/callback` exists.

**Where secrets go:** every app id and secret below goes into **Dashboard → Edge Functions → Secrets**. Never put them in git or in `.env` files of the sites.

---

## 2. Meta: Facebook Page and Instagram

You need:
- a Facebook Page;
- an Instagram professional account linked to that Page (yours is already linked).

1. Go to [developers.facebook.com](https://developers.facebook.com) → **My Apps** → **Create app**.
   - Type: **Business**.
   - Use cases: **Manage everything on your Page**, and **Manage messaging & content on Instagram** (the Instagram API with Facebook Login).
2. Add the product **Facebook Login for Business**.
   - Settings → **Valid OAuth Redirect URIs**: the redirect URI above.
3. Create a **Configuration** under Facebook Login for Business:
   - token type: **User access token**;
   - permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `business_management`, `instagram_basic`, `instagram_content_publish`.

   Copy its **Configuration ID**.
4. Go to **App settings → Basic** and fill in:
   - Privacy Policy URL: `https://hub.yusufaiman.me/privacy-policy`
   - Terms URL: `https://hub.yusufaiman.me/terms`
   - User data deletion: the privacy policy URL
   - App icon and category
5. Switch the app to **Live**. In Development mode, Page posts are visible only to people with a role on the app.
   - You are the app's admin and the Page's admin, so **standard access** covers your own Page and Instagram. You don't need App Review.
6. Add these secrets:
   - `META_APP_ID` and `META_APP_SECRET` (App settings → Basic)
   - `META_CONFIG_ID` (from step 3)

**Connect**: Social → Accounts → Facebook Page & Instagram. When Facebook asks, tick the Page and its Instagram account.

**What the APIs allow:**
- Instagram needs at least one photo or video.
- Photos must be between 4:5 and 1.91:1. The admin converts photos to JPEG for you.
- A single video posts as a Reel.
- Up to 50 posts a day.
- Page tokens don't expire. Reconnect only if you change your Facebook password or remove the app.

## 3. Threads

1. In the same Meta app, add the use case **Access the Threads API**.
   - Permissions: `threads_basic`, `threads_content_publish`, `threads_manage_replies`, `threads_delete`.
   - `threads_manage_replies` lets a post go out as a **thread** (each extra part is a reply to the one before). `threads_delete` lets the admin delete a live post. If you add either after connecting, **reconnect** Threads.
2. In that use case's **Settings**:
   - **Redirect Callback URLs**: the redirect URI.
   - Uninstall and Delete callback URLs: the privacy policy URL is fine.
3. Add yourself as a **Threads Tester** (App roles → Roles), then accept the invite in the Threads app (Settings → Account → Website permissions → Invites).
4. Add the secrets `THREADS_APP_ID` and `THREADS_APP_SECRET`. These are the **Threads** app id and secret from that use case's settings, not the main Meta app's.

**What the APIs allow:**
- 500 characters per post (per part of a thread).
- Up to 250 posts a day; each part of a thread counts as one.
- Tokens last 60 days. The daily cron job renews them.

## 4. LinkedIn profile (posts as you)

1. Go to [linkedin.com/developers](https://www.linkedin.com/developers) → **Create app**.
   - LinkedIn asks for a Company Page to link the app to. Use yours.
2. On **Products**, add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**. Both are approved instantly.
3. On **Auth** → **Authorized redirect URLs**, add the redirect URI.
4. Add the secrets `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`.

LinkedIn profile sign-ins last about **60 days**, and LinkedIn gives no way to renew them automatically.
- The Accounts page warns 10 days before the sign-in ends.
- When it does, click **Reconnect**.

## 5. LinkedIn Company Page (separate app)

LinkedIn requires the **Community Management API** to be the only product on its app, so it needs a second app.

1. Create another app, linked to the same Company Page.
2. On **Products**, request **Community Management API**.
   - The form asks for a **verified business email**: an address on your own domain, not Gmail.
   - Pick the **Development** tier (free).
   - Approval takes a few days.
3. Add the redirect URI under **Auth**.
4. Add the secrets `LINKEDIN_ORG_CLIENT_ID` and `LINKEDIN_ORG_CLIENT_SECRET`.
   - If LinkedIn lists different scopes on the Auth tab than `r_organization_social w_organization_social rw_organization_admin`, also set `LINKEDIN_ORG_SCOPES` to what it lists.

You must be an **administrator** of the Company Page.

**LinkedIn API version:** LinkedIn retires versions after a year. The functions send `LINKEDIN_VERSION` (default `202609`). If posts fail with a version error, set the secret to a recent month in `YYYYMM` form.

## 6. YouTube

1. Go to [console.cloud.google.com](https://console.cloud.google.com) → new project → **APIs & Services → Library**, and enable **YouTube Data API v3**.
2. Set up the **OAuth consent screen** (Google Auth Platform):
   - type: **External**;
   - app name, support email;
   - authorized domain: `yusufaiman.me`;
   - privacy policy and terms URLs.
3. Add the scopes `youtube.upload` and `youtube.readonly`.
4. **Publish the app (In production).**
   - In *Testing*, Google ends the sign-in after 7 days.
   - Until Google verifies the app, the sign-in shows "Google hasn't verified this app": click **Advanced → Go to …**. That is fine for your own channel.
5. Go to **Credentials → Create OAuth client ID → Web application**. Add the redirect URI under *Authorized redirect URIs*.
6. Add the secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
7. **Public uploads:** videos uploaded by an unaudited API project are locked to **private**.
   - Fill in Google's free [YouTube API audit form](https://support.google.com/youtube/contact/yt_api_form).
   - Until it is approved, set videos public by hand in YouTube Studio.

**Limits:**
- 10,000 quota units a day, which is plenty for a few uploads.
- The admin's 50 MB file cap applies.
- When you connect, pick the Google account (or Brand Account) that owns the channel.

## 7. TikTok

1. Go to [developers.tiktok.com](https://developers.tiktok.com) → **Manage apps** → **Connect an app**.
2. Fill in the app details:
   - icon, description;
   - terms and privacy URLs (as above);
   - platform **Web**, with `https://www.yusufaiman.me`.
3. Add these products:
   - **Login Kit**: redirect URI as above;
   - **Content Posting API**: turn on **Direct Post**.

   Scopes: `user.info.basic` and `video.publish`.
4. While the app is under review, use a **Sandbox**: create one and add your TikTok account as a target user.
5. Add the secrets `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` (use the sandbox's keys while testing).

**Before TikTok's audit:**
- posts can only be **Only me**;
- your TikTok account must be **private**;
- posts stay private even after the audit passes.

The audit is free and takes from a few days to 2 weeks: submit it from the app page, with a screen recording of the composer.

**Format:**
- one video per post (MP4 or MOV, up to 50 MB here);
- TikTok photo posts are not supported.

---

## Everyday use

**Writing a post (New post):**
- **Accounts**: one row per brand. Click the brand to pick all its accounts, or a platform icon for one. The chips above pick every account of a platform; **Save selection** keeps a set you use often.
- **Text**: write once. A tab per account lets it have its own text. **Emoji** and **Hashtags** (saved sets) insert at the cursor; the counters show what is left per platform.
- **Thread** (when Threads is picked): add parts; each goes out as a reply to the one before. **Split into Threads thread** cuts long text into parts of up to 500 characters; other platforms keep the full text.
- **Media**: drag to reorder. On a video, **Set cover** picks a frame or an image. The cover is used by Instagram Reels, TikTok (the frame), YouTube (custom thumbnails need a verified channel) and LinkedIn.
- **Platform settings**: YouTube title, tags, category, visibility; Instagram collaborators; TikTok privacy and disclosures; LinkedIn visibility; Facebook link.
- **Labels** are private, for filtering Posts and the Calendar.
- **Preview** shows each account as it will look in its feed. **Checks** lists anything a platform will refuse.

**Sending it:**
- **Schedule** sends it at the chosen time.
- **Post now** sends it straight away.
- **Save draft** keeps it unscheduled.

**After posting:**
- **Posts** shows each account's result, with a link to the live post.
- Failed ones can be retried.
- Temporary errors (rate limits, outages) are retried automatically 3 times.

**Calendar:** drag a post to another day to move it.

**Accounts:** shows when a sign-in needs renewing.

## Edge Function secrets

| Secret | For |
| --- | --- |
| `SOCIAL_CRON_SECRET` | Lets pg_cron call `social-publish`. The same value goes in Vault as `social_cron_secret` |
| `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID` | Facebook and Instagram |
| `THREADS_APP_ID`, `THREADS_APP_SECRET` | Threads |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | LinkedIn profile |
| `LINKEDIN_ORG_CLIENT_ID`, `LINKEDIN_ORG_CLIENT_SECRET` | LinkedIn Company Page |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | YouTube |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | TikTok |

Optional:
- `META_GRAPH_VERSION` (default `v24.0`);
- `LINKEDIN_VERSION` (default `202609`);
- `LINKEDIN_ORG_SCOPES`;
- `META_SCOPES` (only without `META_CONFIG_ID`);
- `ADMIN_URL` (default `https://admin.yusufaiman.me`);
- `SOCIAL_CALLBACK_URL` (default `<ADMIN_URL>/oauth/callback`).

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the functions itself.

## When something fails

- **Connect says the functions are not deployed**: run step 1.2.
- **Connect says "Missing Edge Function secret …"**: add the secret named in the message.
- **The redirect URI is refused by a platform**: the URI must match exactly, `https://admin.yusufaiman.me/oauth/callback`, with no trailing slash.
- **Nothing goes out at the scheduled time**: check that both cron secrets exist and match. Then check Dashboard → Edge Functions → `social-publish` → Logs, and Integrations → Cron → job runs.
- **The free plan pauses a project after a week without activity.** While paused, nothing is posted. Visits to the hub and portfolio use the API, which keeps the project active.

## Deleting a post

**Delete** (Posts row, or the post's page) removes it from the admin. For a post that already went out, tick **Also delete it from …** to remove the live copies too:
- Facebook Pages, Threads (every part of a thread) and LinkedIn: deleted by the admin.
- Instagram, TikTok and YouTube: their APIs do not let this app delete posts. The dialog links to each one; delete it in the app.

If a platform refuses, the post stays in the admin with the reason, so you can try again.
