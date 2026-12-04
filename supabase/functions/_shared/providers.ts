// OAuth for each provider: the sign-in URL, the code exchange, the accounts it unlocks, and token refresh.
// App ids and secrets come from Edge Function secrets (see docs/social-setup.md); nothing is hard-coded.
import { CALLBACK_URL, GRAPH_VERSION, LINKEDIN_VERSION, PlatformError, call, env, form, secondsFromNow } from './util.ts';

export type Provider = 'meta' | 'threads' | 'linkedin' | 'linkedin_org' | 'google' | 'tiktok';
export const PROVIDERS: Provider[] = ['meta', 'threads', 'linkedin', 'linkedin_org', 'google', 'tiktok'];

export type Token = {
  access_token: string;
  refresh_token?: string | null;
  expires_at?: string | null;
  refresh_expires_at?: string | null;
  scope?: string | null;
};

export type ConnectedAccount = {
  platform: string;
  external_id: string;
  name: string;
  handle?: string | null;
  avatar_url?: string | null;
  profile_url?: string | null;
  meta?: Record<string, unknown>;
  token: Token;
};

const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const THREADS = 'https://graph.threads.net/v1.0';

const need = (...names: string[]) => {
  const missing = names.filter(name => !env(name));
  if (missing.length) throw new PlatformError(`Missing Edge Function secret: ${missing.join(', ')}. See docs/social-setup.md.`);
  return names.map(name => env(name));
};

// ---------------------------------------------------------------------------
// Sign-in URL
// ---------------------------------------------------------------------------
export function authorizeUrl(provider: Provider, state: string): string {
  switch (provider) {
    case 'meta': {
      const [appId] = need('META_APP_ID');
      const params = new URLSearchParams({ client_id: appId, redirect_uri: CALLBACK_URL, state, response_type: 'code' });
      // Facebook Login for Business uses a configuration id; classic Facebook Login uses scopes.
      if (env('META_CONFIG_ID')) params.set('config_id', env('META_CONFIG_ID'));
      else params.set('scope', env('META_SCOPES', 'pages_show_list,pages_read_engagement,pages_manage_posts,business_management,instagram_basic,instagram_content_publish'));
      return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params}`;
    }
    case 'threads': {
      const [appId] = need('THREADS_APP_ID');
      return `https://threads.net/oauth/authorize?${new URLSearchParams({ client_id: appId, redirect_uri: CALLBACK_URL, scope: env('THREADS_SCOPES', 'threads_basic,threads_content_publish,threads_manage_replies,threads_delete'), response_type: 'code', state })}`;
    }
    case 'linkedin':
    case 'linkedin_org': {
      const [clientId] = need(provider === 'linkedin' ? 'LINKEDIN_CLIENT_ID' : 'LINKEDIN_ORG_CLIENT_ID');
      const scope = provider === 'linkedin'
        ? 'openid profile w_member_social'
        : env('LINKEDIN_ORG_SCOPES', 'r_organization_social w_organization_social rw_organization_admin');
      return `https://www.linkedin.com/oauth/v2/authorization?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: CALLBACK_URL, state, scope })}`;
    }
    case 'google': {
      const [clientId] = need('GOOGLE_CLIENT_ID');
      return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: clientId, redirect_uri: CALLBACK_URL, response_type: 'code', state,
        scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
        access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true',
      })}`;
    }
    case 'tiktok': {
      const [clientKey] = need('TIKTOK_CLIENT_KEY');
      return `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: clientKey, scope: 'user.info.basic,video.publish', response_type: 'code', redirect_uri: CALLBACK_URL, state })}`;
    }
  }
}

// ---------------------------------------------------------------------------
// Code exchange → accounts
// ---------------------------------------------------------------------------
export async function exchange(provider: Provider, code: string): Promise<ConnectedAccount[]> {
  switch (provider) {
    case 'meta': return metaAccounts(code);
    case 'threads': return threadsAccount(code);
    case 'linkedin': return linkedinMember(code);
    case 'linkedin_org': return linkedinOrgs(code);
    case 'google': return youtubeChannel(code);
    case 'tiktok': return tiktokUser(code);
  }
}

// Facebook Pages (and the Instagram professional accounts linked to them).
// A Page token made from a long-lived user token does not expire.
async function metaAccounts(code: string): Promise<ConnectedAccount[]> {
  const [appId, secret] = need('META_APP_ID', 'META_APP_SECRET');
  const short = await call(`${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: appId, client_secret: secret, redirect_uri: CALLBACK_URL, code })}`, {}, 'Facebook sign-in');
  const long = await call(`${GRAPH}/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: appId, client_secret: secret, fb_exchange_token: short.data.access_token })}`, {}, 'Facebook long-lived token');
  const userToken = long.data.access_token;
  const fields = 'id,name,link,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}';
  const pages: any[] = [];
  let next: string | null = `${GRAPH}/me/accounts?${new URLSearchParams({ fields, limit: '100', access_token: userToken })}`;
  while (next) {
    const { data } = await call(next, {}, 'Facebook Pages');
    pages.push(...(data.data || []));
    next = data.paging?.next || null;
  }
  if (!pages.length) throw new PlatformError('No Facebook Page came back. When Facebook asks, tick your Page (and its Instagram account), then try again.');
  const accounts: ConnectedAccount[] = [];
  for (const page of pages) {
    accounts.push({
      platform: 'facebook', external_id: page.id, name: page.name, handle: null,
      avatar_url: page.picture?.data?.url || null, profile_url: page.link || `https://www.facebook.com/${page.id}`,
      token: { access_token: page.access_token },
    });
    const ig = page.instagram_business_account;
    if (ig?.id) accounts.push({
      platform: 'instagram', external_id: ig.id, name: ig.name || ig.username, handle: ig.username ? `@${ig.username}` : null,
      avatar_url: ig.profile_picture_url || null, profile_url: ig.username ? `https://www.instagram.com/${ig.username}/` : null,
      meta: { page_id: page.id }, token: { access_token: page.access_token },
    });
  }
  return accounts;
}

async function threadsAccount(code: string): Promise<ConnectedAccount[]> {
  const [appId, secret] = need('THREADS_APP_ID', 'THREADS_APP_SECRET');
  const short = await call('https://graph.threads.net/oauth/access_token', {
    method: 'POST', body: form({ client_id: appId, client_secret: secret, grant_type: 'authorization_code', redirect_uri: CALLBACK_URL, code }),
  }, 'Threads sign-in');
  const long = await call(`https://graph.threads.net/access_token?${new URLSearchParams({ grant_type: 'th_exchange_token', client_secret: secret, access_token: short.data.access_token })}`, {}, 'Threads long-lived token');
  const token = long.data.access_token;
  const { data: me } = await call(`${THREADS}/me?${new URLSearchParams({ fields: 'id,username,name,threads_profile_picture_url', access_token: token })}`, {}, 'Threads profile');
  return [{
    platform: 'threads', external_id: me.id, name: me.name || me.username, handle: me.username ? `@${me.username}` : null,
    avatar_url: me.threads_profile_picture_url || null, profile_url: me.username ? `https://www.threads.net/@${me.username}` : null,
    token: { access_token: token, expires_at: secondsFromNow(long.data.expires_in) },
  }];
}

async function linkedinToken(code: string, idName: string, secretName: string): Promise<Token> {
  const [clientId, secret] = need(idName, secretName);
  const { data } = await call('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({ grant_type: 'authorization_code', code, client_id: clientId, client_secret: secret, redirect_uri: CALLBACK_URL }),
  }, 'LinkedIn sign-in');
  return {
    access_token: data.access_token, refresh_token: data.refresh_token || null, scope: data.scope || null,
    expires_at: secondsFromNow(data.expires_in), refresh_expires_at: secondsFromNow(data.refresh_token_expires_in),
  };
}

export const linkedinHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`, 'LinkedIn-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0',
});

async function linkedinMember(code: string): Promise<ConnectedAccount[]> {
  const token = await linkedinToken(code, 'LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET');
  const { data: me } = await call('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${token.access_token}` } }, 'LinkedIn profile');
  return [{
    platform: 'linkedin', external_id: me.sub, name: me.name || [me.given_name, me.family_name].filter(Boolean).join(' '),
    avatar_url: me.picture || null, profile_url: null, meta: { urn: `urn:li:person:${me.sub}` }, token,
  }];
}

// Company Pages where the signed-in member is an approved ADMINISTRATOR.
async function linkedinOrgs(code: string): Promise<ConnectedAccount[]> {
  const token = await linkedinToken(code, 'LINKEDIN_ORG_CLIENT_ID', 'LINKEDIN_ORG_CLIENT_SECRET');
  const headers = linkedinHeaders(token.access_token);
  const { data } = await call('https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=50', { headers }, 'LinkedIn Pages');
  const urns: string[] = (data.elements || []).map((el: any) => el.organization || el.organizationTarget).filter(Boolean);
  if (!urns.length) throw new PlatformError('This LinkedIn member is not an administrator of any Company Page.');
  const accounts: ConnectedAccount[] = [];
  for (const urn of urns) {
    const id = urn.split(':').pop();
    let org: any = {};
    try { org = (await call(`https://api.linkedin.com/rest/organizations/${id}`, { headers }, 'LinkedIn Page')).data; } catch { /* name stays the id */ }
    const name = org.localizedName || org.name?.localized?.en_US || `Company Page ${id}`;
    accounts.push({
      platform: 'linkedin_org', external_id: String(id), name, handle: org.vanityName || null, avatar_url: null,
      profile_url: org.vanityName ? `https://www.linkedin.com/company/${org.vanityName}/` : `https://www.linkedin.com/company/${id}/`,
      meta: { urn }, token,
    });
  }
  return accounts;
}

async function youtubeChannel(code: string): Promise<ConnectedAccount[]> {
  const [clientId, secret] = need('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET');
  const { data } = await call('https://oauth2.googleapis.com/token', {
    method: 'POST', body: form({ code, client_id: clientId, client_secret: secret, redirect_uri: CALLBACK_URL, grant_type: 'authorization_code' }),
  }, 'Google sign-in');
  if (!data.refresh_token) throw new PlatformError('Google did not return a refresh token. Remove the app at myaccount.google.com/permissions, then connect again.');
  const { data: channels } = await call('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${data.access_token}` } }, 'YouTube channel');
  const channel = channels.items?.[0];
  if (!channel) throw new PlatformError('This Google account has no YouTube channel. Pick the account (or Brand Account) that owns the channel.');
  return [{
    platform: 'youtube', external_id: channel.id, name: channel.snippet.title, handle: channel.snippet.customUrl || null,
    avatar_url: channel.snippet.thumbnails?.default?.url || null,
    profile_url: channel.snippet.customUrl ? `https://www.youtube.com/${channel.snippet.customUrl}` : `https://www.youtube.com/channel/${channel.id}`,
    token: { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: secondsFromNow(data.expires_in), scope: data.scope },
  }];
}

async function tiktokUser(code: string): Promise<ConnectedAccount[]> {
  const [key, secret] = need('TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET');
  const { data } = await call('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({ client_key: key, client_secret: secret, code, grant_type: 'authorization_code', redirect_uri: CALLBACK_URL }),
  }, 'TikTok sign-in');
  if (data.error) throw new PlatformError(`TikTok sign-in failed: ${data.error_description || data.error}`);
  const { data: info } = await call('https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name', { headers: { Authorization: `Bearer ${data.access_token}` } }, 'TikTok profile');
  const user = info.data?.user || {};
  return [{
    platform: 'tiktok', external_id: data.open_id, name: user.display_name || 'TikTok account', avatar_url: user.avatar_url || null,
    token: {
      access_token: data.access_token, refresh_token: data.refresh_token, scope: data.scope,
      expires_at: secondsFromNow(data.expires_in), refresh_expires_at: secondsFromNow(data.refresh_expires_in),
    },
  }];
}

// ---------------------------------------------------------------------------
// Refresh. Returns the new token, or null when this platform's token cannot be refreshed.
// ---------------------------------------------------------------------------
export async function refresh(platform: string, token: Token): Promise<Token | null> {
  switch (platform) {
    case 'youtube': {
      const [clientId, secret] = need('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET');
      const { data } = await call('https://oauth2.googleapis.com/token', {
        method: 'POST', body: form({ client_id: clientId, client_secret: secret, refresh_token: token.refresh_token, grant_type: 'refresh_token' }),
      }, 'Google token refresh');
      return { ...token, access_token: data.access_token, expires_at: secondsFromNow(data.expires_in) };
    }
    case 'tiktok': {
      const [key, secret] = need('TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET');
      const { data } = await call('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form({ client_key: key, client_secret: secret, grant_type: 'refresh_token', refresh_token: token.refresh_token }),
      }, 'TikTok token refresh');
      if (data.error) throw new PlatformError(`TikTok token refresh failed: ${data.error_description || data.error}`, { auth: true });
      return {
        access_token: data.access_token, refresh_token: data.refresh_token, scope: data.scope,
        expires_at: secondsFromNow(data.expires_in), refresh_expires_at: secondsFromNow(data.refresh_expires_in),
      };
    }
    case 'threads': {
      const { data } = await call(`https://graph.threads.net/refresh_access_token?${new URLSearchParams({ grant_type: 'th_refresh_token', access_token: token.access_token })}`, {}, 'Threads token refresh');
      return { ...token, access_token: data.access_token, expires_at: secondsFromNow(data.expires_in) };
    }
    case 'linkedin':
    case 'linkedin_org': {
      if (!token.refresh_token) return null;
      const [clientId, secret] = need(platform === 'linkedin' ? 'LINKEDIN_CLIENT_ID' : 'LINKEDIN_ORG_CLIENT_ID', platform === 'linkedin' ? 'LINKEDIN_CLIENT_SECRET' : 'LINKEDIN_ORG_CLIENT_SECRET');
      const { data } = await call('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form({ grant_type: 'refresh_token', refresh_token: token.refresh_token, client_id: clientId, client_secret: secret }),
      }, 'LinkedIn token refresh');
      return {
        ...token, access_token: data.access_token, refresh_token: data.refresh_token || token.refresh_token,
        expires_at: secondsFromNow(data.expires_in), refresh_expires_at: secondsFromNow(data.refresh_token_expires_in) || token.refresh_expires_at,
      };
    }
    default:
      return null; // Facebook / Instagram Page tokens do not expire
  }
}
