const paths = {
  chef: '<path d="M6 14.5a5 5 0 1 1 0-10 6.4 6.4 0 0 1 12 0 5 5 0 1 1 0 10L17 21a24 24 0 0 0-10 0z"/><path d="M6 4.5a5 5 0 0 1 2.5 1m9.5-1a5 5 0 0 0-2.5 1M7 17a24 24 0 0 1 10 0m-7 0-1-5m5 5 1-5"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.6"/><path d="m16 16 5 5"/>',
  save: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/>',
  right: '<path d="M3 12h17M13 5l7 7-7 7"/>',
  left: '<path d="M21 12H4m7-7-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  prev: '<path d="m15 5-7 7 7 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  serve: '<path d="M3 17a9 9 0 0 1 18 0M1 20h22M2 17h20M12 8V5m-2 0h4"/>',
  play: '<path d="M6.5 4c0-1 .8-1.5 1.8-.9l12 7.9a1.17 1.17 0 0 1 0 2l-12 7.9c-1 .6-1.8.1-1.8-.9Z" fill="currentColor" stroke="none"/>',
  book: '<path d="M2 4.5q5.5-2 10 1 4.5-3 10-1v15q-5.5-2-10 1-4.5-3-10-1zM12 6v14"/>',
  print: '<path d="M6 8V2h12v6M6 17H2V8h20v9h-4M6 13h12v9H6zm12-2h.01"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  menu: '<path d="M3 5h18M3 12h18M3 19h18"/>',
  rays: '<path d="M3 12 6 2M9 14 18 6M11 21l11-2" stroke-width="2.7"/>',
  share: '<path d="M4 10v10h16V10M12 15V2m-5 5 5-5 5 5"/>',
  star: '<path d="M12 0c1.5 8.5 3.5 10.5 12 12-8.5 1.5-10.5 3.5-12 12-1.5-8.5-3.5-10.5-12-12C8.5 10.5 10.5 8.5 12 0" stroke="none" fill="currentColor"/>',
};
export const icon = (name) =>
  `<svg class="icon i-${name}" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const brand = `${icon("chef")}Dilly Deli`;
export function mediaUrl(value, type) {
  const url = String(value || "").trim();
  if (!url) return null;
  const allowed = type === "image" ? /\.(webp|png|jpe?g|avif|gif)$/i : /\.(mp4|webm|m4v|mov)$/i;
  if (/^media\/[a-zA-Z0-9._-]+$/.test(url) && allowed.test(url)) return { file: url };
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    const host = parsed.hostname.replace(/^www\./, "");
    if (type === "video") {
      let id;
      if (host === "youtu.be") id = parsed.pathname.slice(1);
      if (["m.youtube.com", "youtube.com", "youtube-nocookie.com"].includes(host)) {
        id =
          parsed.searchParams.get("v") || parsed.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1];
      }
      if (id && /^[\w-]{11}$/.test(id))
        return {
          embed: "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1",
          poster: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
        };
      if (["vimeo.com", "player.vimeo.com"].includes(host)) {
        const match = parsed.pathname.match(/^\/(?:video\/)?(\d+)\/?$/);
        if (match) return { embed: "https://player.vimeo.com/video/" + match[1] + "?autoplay=1&dnt=1" };
      }
    }
    return allowed.test(parsed.pathname) || type === "image" ? { file: parsed.href } : null;
  } catch {
    return null;
  }
}
