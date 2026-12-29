// Connexion Google et sauvegarde en ligne (Supabase). La clé est publique ; la base ne laisse chacun lire que sa propre ligne.
import { mergeState, shared, same } from './merge.js';

// Identifiant public de l'app chez Google. Vide : le compte et le groupe sont masqués.
export const CLIENT_ID = '613850792980-b3c7gto6qlj9v95tj6kth5suv2ddlvf4.apps.googleusercontent.com';
const API = 'https://hqmmhiidbqtzolhxvazj.supabase.co', KEY = 'sb_publishable_EyHt7B-2ml7FeD59lQEQLw_4dNR5Jyx';
const SESSION = 'cocon-session', PENDING = 'cocon-connexion';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map(n => n.toString(16).padStart(2, '0')).join('');

class Refused extends Error {}
async function call(path, { token = KEY, ...options } = {}) {
  const r = await fetch(API + path, { ...options, headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...options.headers } });
  if ([400, 401, 403].includes(r.status)) throw new Refused(`${r.status} ${await r.text()}`);
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status });
  return r.status === 204 ? null : r.json();
}
function keep(s) {
  const session = { access: s.access_token, refresh: s.refresh_token, until: Date.now() + s.expires_in * 1000, id: s.user.id, email: s.user.email };
  localStorage.setItem(SESSION, JSON.stringify(session));
  return session;
}
export const session = () => read(SESSION);

export async function signIn() {
  const nonce = random(), state = random();
  localStorage.setItem(PENDING, JSON.stringify({ nonce, state }));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: CLIENT_ID, redirect_uri: location.origin + location.pathname, response_type: 'id_token', scope: 'openid email',
    nonce: [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join(''), state, prompt: 'select_account',
  })}`);
}

// Au retour de Google. Renvoie null si la page n'en revient pas.
export async function finishSignIn(hash) {
  const back = new URLSearchParams(hash.slice(1));
  if (!back.has('state')) return null;
  const pending = read(PENDING);
  localStorage.removeItem(PENDING);
  if (back.get('state') !== pending?.state || !back.get('id_token')) throw new Refused(back.get('error') ?? 'retour inattendu');
  return keep(await call('/auth/v1/token?grant_type=id_token', {
    method: 'POST', body: JSON.stringify({ provider: 'google', id_token: back.get('id_token'), nonce: pending.nonce }),
  }));
}

export async function signOut() {
  const s = session();
  localStorage.removeItem(SESSION);
  if (s) await call('/auth/v1/logout?scope=local', { method: 'POST', token: s.access }).catch(() => {}); // hors ligne : la session locale est déjà effacée
}

async function fresh() {
  const s = session();
  if (!s || s.until > Date.now() + 60000) return s;
  try {
    return keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refresh }) }));
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    const now = session();
    if (now && now.refresh !== s.refresh) return now; // un autre onglet vient de la renouveler
    localStorage.removeItem(SESSION);
    return null;
  }
}

// state.synced = dernière version commune avec le serveur, rangée avec l'état pour que les deux ne se séparent jamais.
// shortcut: se connecter avec un autre compte sur le même appareil y ajoute les données présentes ; demander avant si l'appareil est partagé.
// busy() : quelqu'un tape, on ne remplace rien sous ses doigts. Renvoie 'off', 'later' ou 'done'.
export async function sync(state, defaults, { apply, busy }) {
  for (let tries = 0; tries < 4; tries++) {
    const s = await fresh();
    if (!s) return 'off';
    const [row] = await call('/rest/v1/cocon_state?select=rev,data', { token: s.access });
    if (session()?.id !== s.id) return 'off'; // déconnexion pendant l'échange
    const base = state.synced?.id === s.id ? state.synced.data : defaults;
    const mine = shared(state), next = row ? mergeState(base, mine, row.data) : mine;
    if (!same(shared(next), mine) && busy()) return 'later';
    let rev = row?.rev ?? 0;
    if (!row || !same(next, row.data)) {
      rev++;
      const body = JSON.stringify({ rev, data: next, updated_at: new Date().toISOString() });
      const headers = { Prefer: 'return=representation' };
      try {
        const saved = await call(row ? `/rest/v1/cocon_state?user_id=eq.${s.id}&rev=eq.${row.rev}&select=rev` : '/rest/v1/cocon_state?select=rev',
          { token: s.access, method: row ? 'PATCH' : 'POST', body, headers });
        if (!saved.length) continue; // un autre appareil a écrit entre-temps : on refusionne
      } catch (e) {
        if (e.status === 409) continue;
        throw e;
      }
      if (session()?.id !== s.id) return 'off';
    }
    const local = mergeState(mine, shared(state), shared(next)); // l'état a pu changer pendant l'envoi
    apply(local, { id: s.id, data: shared(next) });
    return 'done';
  }
  return 'later';
}

export async function rpc(name, body) {
  const s = await fresh();
  if (!s) throw new Refused('déconnecté');
  return call(`/rest/v1/rpc/${name}`, { method: 'POST', token: s.access, body: JSON.stringify(body) });
}
