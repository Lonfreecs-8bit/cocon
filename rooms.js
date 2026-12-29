// Salons : messagerie temps réel de Supabase (présence + diffusion). Rien n'est enregistré côté serveur.
// La clé est publique par nature. Le salon est protégé par son code, impossible à deviner.
// shortcut: un invité malveillant pourrait se faire passer pour l'hôte ; passer à des comptes si les salons deviennent publics.
import { API, KEY } from './account.js';
const URL_ = `${API.replace('https', 'wss')}/realtime/v1/websocket?vsn=2.0.0&apikey=${KEY}`;

export const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map(n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
export const readCode = text => text.trim().match(/(?:salon=|^)([a-z0-9]{12})$/)?.[1] ?? null;

// Un message reçu ne vaut que s'il décrit un minuteur possible.
export function readTimer(p) {
  if (!p || !['focus', 'short', 'long'].includes(p.phase)) return null;
  if (!Number.isInteger(p.done) || p.done < 0 || p.done > 4) return null;
  if (!Number.isFinite(p.left) || p.left < 0 || p.left > 180 * 60000) return null;
  return { phase: p.phase, done: p.done, left: p.left, running: p.running === true, ...p.up === true && { up: true } };
}

export function connect(code, me, on) {
  const topic = `realtime:cocon-${code}`, id = crypto.randomUUID();
  let ws, beat, silent, timer, tries = 0, over = false, ref = 0, metas = {}, joined = false;
  const push = (event, payload, to = topic) => {
    if (ws?.readyState === 1) ws.send(JSON.stringify([to === topic ? '1' : null, String(++ref), to, event, payload]));
  };
  const track = () => push('presence', { type: 'presence', event: 'track', payload: me });
  const people = () => Object.entries(metas).map(([key, list]) => {
    const p = list.at(-1);
    return { key, me: key === id, host: p.host === true, name: String(p.name ?? '').slice(0, 40) || 'Invité', room: String(p.room ?? '').slice(0, 60) };
  });
  function open() {
    clearTimeout(timer);
    ws = new WebSocket(URL_);
    silent = false;
    ws.onopen = () => {
      push('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: true, key: id }, private: false } });
      beat = setInterval(() => {
        if (silent) { ws.onmessage = ws.onclose = null; ws.close(); return lost(); } // connexion morte : ne pas attendre que le navigateur s'en rende compte
        silent = true;
        push('heartbeat', {}, 'phoenix');
      }, 25000);
    };
    ws.onmessage = ({ data }) => {
      silent = false;
      if (typeof data !== 'string') return;
      const [, , to, event, payload] = JSON.parse(data);
      if (to !== topic) return;
      if (event === 'phx_reply' && !joined) {
        if (payload.status !== 'ok') return ws.close();
        joined = true; tries = 0;
        track();
        on.status(true);
      } else if (event === 'phx_error' || event === 'phx_close') ws.close();
      else if (event === 'presence_state') {
        metas = Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, v.metas]));
        on.people(people());
      } else if (event === 'presence_diff') {
        for (const [k, v] of Object.entries(payload.joins)) metas[k] = [...metas[k] ?? [], ...v.metas];
        for (const [k, v] of Object.entries(payload.leaves)) {
          const gone = v.metas.map(m => m.phx_ref);
          metas[k] = (metas[k] ?? []).filter(m => !gone.includes(m.phx_ref));
          if (!metas[k].length) delete metas[k];
        }
        on.people(people());
      } else if (event === 'broadcast' && payload.event === 'ask') on.ask();
      else if (event === 'broadcast' && payload.event === 'timer' && people().some(p => p.host && p.key === payload.payload?.from)) {
        const t = readTimer(payload.payload);
        if (t) on.timer(t);
      }
    };
    ws.onclose = lost;
  }
  function lost() {
    clearInterval(beat);
    if (over) return;
    joined = false; metas = {};
    on.status(false);
    on.people([]);
    timer = setTimeout(open, Math.min(15000, 1000 * 2 ** tries++));
  }
  open();
  return {
    timer: t => push('broadcast', { type: 'broadcast', event: 'timer', payload: { ...t, from: id } }),
    ask: () => push('broadcast', { type: 'broadcast', event: 'ask', payload: {} }),
    wake: () => { if (!over && ws.readyState > 1) { tries = 0; open(); } },
    leave: () => { over = true; clearTimeout(timer); clearInterval(beat); ws.close(); },
  };
}
