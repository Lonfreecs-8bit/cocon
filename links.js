// Transforme un lien de partage en adresse de lecteur intégré, ou renvoie null. Seuls ces services sont acceptés.
export function embed(text) {
  let url;
  try { url = new URL(text.trim()); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^(www|m)\./, ''), path = url.pathname, safe = /^[\w-]+$/;
  let m;
  if (host === 'open.spotify.com' && (m = path.match(/^\/(?:intl-\w+\/)?(playlist|album|track|artist|episode|show)\/(\w+)/)))
    return { service: 'Spotify', src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, height: 352 };
  if (['youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
    const list = url.searchParams.get('list') ?? '';
    const id = url.searchParams.get('v') ?? path.match(host === 'youtu.be' ? /^\/([\w-]+)/ : /^\/(?:live|shorts|embed)\/([\w-]+)/)?.[1] ?? '';
    const base = 'https://www.youtube-nocookie.com/embed/';
    if (safe.test(id)) return { service: 'YouTube', src: base + id + (safe.test(list) ? `?list=${list}` : ''), height: 320 };
    if (safe.test(list)) return { service: 'YouTube', src: `${base}videoseries?list=${list}`, height: 320 };
  }
  if (host === 'music.apple.com' && path.length > 1) return { service: 'Apple Music', src: `https://embed.music.apple.com${path}${url.search}`, height: 352 };
  if (host === 'deezer.com' && (m = path.match(/^\/(?:\w\w\/)?(playlist|album|track)\/(\d+)/)))
    return { service: 'Deezer', src: `https://widget.deezer.com/widget/dark/${m[1]}/${m[2]}`, height: 352 };
  if (host === 'soundcloud.com' && path.length > 1)
    return { service: 'SoundCloud', src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url.origin + path)}`, height: 320 };
  return null;
}
