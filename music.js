// Lecteur de musique : une seule carte, toujours à l'écran, quel que soit le panneau ouvert.
// YouTube se pilote par messages (protocole de son lecteur intégré) ; les autres services gardent leur propre lecteur compact.
import { embed } from './links.js';
const $ = id => document.getElementById(id);
const YT = 'https://www.youtube-nocookie.com';
const videoOf = url => embed(url)?.src.match(/\/embed\/(?!videoseries)([\w-]+)/)?.[1];

export function setupMusic(state, { save, say, icon }) {
  let frame = null, now = null, info = {}, hello, dragging = false;
  const youtube = () => now?.service === 'YouTube';
  const kept = () => state.music.kept.find(k => k.url === now?.url);
  const send = (func, ...args) => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), YT);

  function load(url) {
    const found = embed(url);
    if (!found) { say('Ce lien n’est pas reconnu'); return false; }
    url = url.trim();
    state.music.url = url;
    save();
    now = { ...found, url, title: '', author: '', img: '' };
    info = {};
    const src = new URL(found.src);
    if (youtube()) for (const [k, v] of Object.entries({ enablejsapi: 1, autoplay: 1, playsinline: 1, rel: 0, origin: location.origin })) src.searchParams.set(k, v);
    frame = Object.assign(document.createElement('iframe'), { src: src.href, title: `Lecteur ${found.service}`, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', referrerPolicy: 'strict-origin-when-cross-origin' }); // YouTube refuse de jouer sans origine
    frame.height = youtube() ? 200 : { Spotify: 152, SoundCloud: 166, 'Apple Music': 175, Deezer: 200 }[found.service];
    clearInterval(hello);
    if (youtube()) hello = setInterval(() => frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT), 400);
    else describe(now);
    $('frame').replaceChildren(frame);
    $('mini').hidden = false;
    document.body.classList.add('mini-open');
    render(); renderKept();
    return true;
  }
  async function describe(track) { // titre et pochette des autres services, si le service les donne
    if (track.service !== 'Spotify') return;
    try {
      const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(track.url)}`);
      const { title, thumbnail_url } = await r.json();
      track.title = String(title ?? '').slice(0, 80);
      if (/^https:\/\/[\w.-]+\.(scdn\.co|spotifycdn\.com)\//.test(thumbnail_url)) track.img = thumbnail_url;
      learn(track);
    } catch { /* sans titre, le nom du service suffit */ }
  }
  function learn(track) { // un favori prend le vrai titre dès qu'on le connaît
    const item = state.music.kept.find(k => k.url === track.url);
    if (item && track.title && (item.name !== track.title || (track.img && item.img !== track.img))) { item.name = track.title; if (track.img) item.img = track.img; save(); renderKept(); }
    if (track === now) render();
  }
  addEventListener('message', e => {
    if (e.origin !== YT || e.source !== frame?.contentWindow || typeof e.data !== 'string') return;
    let data;
    try { data = JSON.parse(e.data); } catch { return; }
    clearInterval(hello);
    if (!data.info || typeof data.info !== 'object') return;
    Object.assign(info, data.info);
    const { title, author } = info.videoData ?? {};
    if (title && title !== now.title) { now.title = String(title).slice(0, 80); now.author = String(author ?? '').slice(0, 60); if (!info.playlist) learn(now); }
    render();
  });

  const playing = () => [1, 3].includes(info.playerState);
  function render() {
    if (!now) return;
    $('miniTitle').textContent = now.title || now.service;
    $('miniArtist').textContent = now.title ? now.author || now.service : youtube() ? 'Chargement…' : '';
    $('miniPlayer').hidden = !youtube();
    $('miniPlay').classList.toggle('on', playing());
    $('miniPlay').setAttribute('aria-label', playing() ? 'Mettre la musique en pause' : 'Lancer la musique');
    const live = info.videoData?.isLive;
    $('miniSeek').hidden = !!live || !info.duration;
    if (!dragging && info.duration) { $('miniSeek').max = Math.floor(info.duration); $('miniSeek').value = info.currentTime ?? 0; $('miniSeek').style.setProperty('--p', `${(info.currentTime ?? 0) / info.duration * 100}%`); }
    const steps = info.playlist?.length > 1 || state.music.kept.length > 1;
    $('miniPrev').disabled = $('miniNext').disabled = !steps;
    $('miniKeep').setAttribute('aria-pressed', !!kept());
    $('miniKeep').setAttribute('aria-label', kept() ? 'Retirer des favoris' : 'Ajouter aux favoris');
  }
  function step(way) { // dans une playlist, le titre voisin ; sinon le favori voisin
    if (info.playlist?.length > 1) return send(way > 0 ? 'nextVideo' : 'previousVideo');
    const list = state.music.kept, at = list.findIndex(k => k.url === now.url);
    load(list[(Math.max(at, way > 0 ? -1 : 0) + way + list.length) % list.length].url);
  }
  $('miniPlay').onclick = () => send(playing() ? 'pauseVideo' : 'playVideo');
  $('miniPrev').onclick = () => step(-1);
  $('miniNext').onclick = () => step(1);
  $('miniSeek').oninput = () => { dragging = true; $('miniSeek').style.setProperty('--p', `${$('miniSeek').value / $('miniSeek').max * 100}%`); };
  $('miniSeek').onchange = () => { dragging = false; info.currentTime = Number($('miniSeek').value); send('seekTo', info.currentTime, true); };
  $('miniClose').onclick = () => {
    clearInterval(hello);
    frame = now = null; info = {};
    $('frame').replaceChildren();
    $('mini').hidden = true;
    document.body.classList.remove('mini-open');
    renderKept();
  };
  $('miniKeep').onclick = () => {
    const { url, title, service, img } = now;
    state.music.kept = kept() ? state.music.kept.filter(k => k.url !== url) : [...state.music.kept, { name: title || service, url, ...img && { img } }];
    save(); render(); renderKept();
  };

  function renderKept() {
    $('keptEmpty').hidden = state.music.kept.length > 0;
    $('kept').replaceChildren(...state.music.kept.map(item => {
      const card = document.createElement('div'), open = document.createElement('button'), art = document.createElement('i'), name = document.createElement('span'), del = document.createElement('button');
      const video = videoOf(item.url), img = video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : item.img;
      art.textContent = '🎵';
      if (img) art.append(Object.assign(new Image(), { src: img, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onerror() { this.remove(); } }));
      name.textContent = item.name;
      open.append(art, name);
      open.setAttribute('aria-pressed', item.url === now?.url);
      open.onclick = () => load(item.url);
      del.className = 'remove';
      del.innerHTML = icon('x');
      del.setAttribute('aria-label', `Retirer ${item.name}`);
      del.onclick = () => { state.music.kept = state.music.kept.filter(k => k !== item); save(); render(); renderKept(); };
      card.append(open, del);
      return card;
    }));
  }
  const submit = () => { if (load($('musicLink').value)) { $('musicLink').value = ''; $('musicLink').blur(); } };
  $('musicForm').onsubmit = e => { e.preventDefault(); submit(); };
  $('musicLink').oninput = e => { if (e.data?.length !== 1 && !e.inputType?.startsWith('delete') && embed($('musicLink').value)) submit(); }; // un lien collé se lance tout seul, un lien tapé attend Entrée
  renderKept();
  return { renderKept };
}
