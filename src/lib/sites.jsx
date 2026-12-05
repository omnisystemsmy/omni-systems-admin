// The public site this admin manages: omnisystems.my. Used for "View live" links and for images saved as
// site-relative paths.
import React, { createContext, useContext } from 'react';

const trim = url => (url || '').replace(/\/$/, '');
export const SITES = {
  website: { label: 'Website', url: trim(import.meta.env.VITE_WEBSITE_URL) || 'https://www.omnisystems.my' },
};

// The blog (Articles, Newsletter, Subscribers) is on the same website: omnisystems.my/blog and /ms/blog.
export const BLOG_URL = SITES.website.url;

// "/assets/x.png" lives on the site that serves it; full URLs (Supabase Storage) are used as they are.
export const siteAsset = (site, src) => (src && src.startsWith('/') && SITES[site]?.url ? SITES[site].url + src : src);
export const siteLink = (site, path) => (path && SITES[site]?.url ? SITES[site].url + path : '');

export const SiteContext = createContext('website');
export function SiteImg({ src, ...rest }) {
  const site = useContext(SiteContext);
  return <img src={siteAsset(site, src)} {...rest} />;
}
