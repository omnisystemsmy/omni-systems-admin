// Embeds in articles and newsletters: `:::embed {url="…" caption="…"} :::`.
// Same rules as the portfolio's src/lib/embeds.ts (keep them in step): a YouTube video or a post on Instagram,
// Facebook, Threads, LinkedIn, TikTok or X becomes the platform's embed; any other link becomes a link card.
export const PLATFORM_LABEL = {
  youtube: "YouTube", instagram: "Instagram", facebook: "Facebook", threads: "Threads", linkedin: "LinkedIn", tiktok: "TikTok", x: "X", link: "Link",
};

export function parseEmbed(raw) {
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^(www|m|mobile)\./, "");
  const path = u.pathname;
  const url = u.toString();
  const make = (platform, src, height, extra = {}) => ({ platform, label: PLATFORM_LABEL[platform], url, src, height, ...extra });

  if (host === "youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    const id = host === "youtu.be" ? path.slice(1).split("/")[0]
      : u.searchParams.get("v") || /^\/(?:shorts|live|embed|v)\/([\w-]{6,})/.exec(path)?.[1] || "";
    if (!/^[\w-]{6,20}$/.test(id)) return null;
    const vertical = path.startsWith("/shorts/");
    const start = Number.parseInt(u.searchParams.get("t") || u.searchParams.get("start") || "", 10);
    return make("youtube", `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start > 0 ? `&start=${start}` : ""}`, 0, { id, vertical });
  }
  if (host === "instagram.com") {
    const m = /^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/.exec(path);
    if (!m) return make("instagram", null, 0);
    return make("instagram", `https://www.instagram.com/${m[1] === "reels" ? "reel" : m[1]}/${m[2]}/embed/captioned/`, 640, { id: m[2] });
  }
  if (host === "threads.net" || host === "threads.com") {
    const m = /^\/(@[\w.]+)\/post\/([\w-]+)/.exec(path);
    if (!m) return make("threads", null, 0);
    return make("threads", `https://www.threads.com/${m[1]}/post/${m[2]}/embed`, 520, { id: m[2] });
  }
  if (host === "facebook.com" || host === "fb.watch") {
    const video = /\/(videos|reel|watch)\b/.test(path) || host === "fb.watch";
    return make("facebook", `https://www.facebook.com/plugins/${video ? "video" : "post"}.php?href=${encodeURIComponent(url)}&show_text=true&width=500`, video ? 560 : 600);
  }
  if (host === "linkedin.com") {
    const urn = /urn:li:(activity|share|ugcPost):(\d+)/.exec(decodeURIComponent(path))
      || (/-(activity|share|ugcPost)-(\d{10,})/.exec(path));
    if (!urn) return make("linkedin", null, 0);
    return make("linkedin", `https://www.linkedin.com/embed/feed/update/urn:li:${urn[1]}:${urn[2]}`, 560, { id: urn[2] });
  }
  if (host === "tiktok.com") {
    const id = /\/video\/(\d+)/.exec(path)?.[1];
    if (!id) return make("tiktok", null, 0);
    return make("tiktok", `https://www.tiktok.com/embed/v2/${id}`, 740, { id, vertical: true });
  }
  // X has no embed that works without its own script, so its posts show as a link card.
  if (host === "x.com" || host === "twitter.com") return make("x", null, 0);
  return make("link", null, 0);
}

/** YouTube's own still for a video (always exists). */
export const youtubeThumb = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
