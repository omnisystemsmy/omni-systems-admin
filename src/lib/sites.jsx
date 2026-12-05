// The public sites this admin manages: used for "View live" links and for images saved as site-relative paths.
// website = omnisystems.my (tracked on the dashboard); hub and portfolio are the inherited content sections, still to be
// moved over to Omni (their URLs come from .env).
import React, { createContext, useContext } from 'react';

const trim = url => (url || '').replace(/\/$/, '');
export const SITES = {
  website: { label: 'Website', url: trim(import.meta.env.VITE_WEBSITE_URL) || 'https://www.omnisystems.my' },
  hub: { label: 'Hub', url: trim(import.meta.env.VITE_HUB_URL) || 'https://hub.yusufaiman.me' },
  portfolio: { label: 'Portfolio', url: trim(import.meta.env.VITE_PORTFOLIO_URL) || 'https://www.yusufaiman.me' },
};

// "/assets/x.png" lives on the site that serves it; full URLs (Supabase Storage) are used as they are.
export const siteAsset = (site, src) => (src && src.startsWith('/') && SITES[site]?.url ? SITES[site].url + src : src);
export const siteLink = (site, path) => (path && SITES[site]?.url ? SITES[site].url + path : '');

export const SiteContext = createContext('hub');
export function SiteImg({ src, ...rest }) {
  const site = useContext(SiteContext);
  return <img src={siteAsset(site, src)} {...rest} />;
}
