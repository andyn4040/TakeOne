import { GOOGLE_CLIENT_ID } from '../config';

/**
 * Google sign-in without a backend, by full-page redirect (OAuth 2 token
 * flow). Redirect rather than a popup, because popups don't reliably come
 * back to an iPhone Home Screen app. Anything that must survive the trip
 * (a take waiting to upload) is in IndexedDB first.
 *
 * The access token lasts about an hour and is kept on this device only.
 * Scope `drive` is needed to read the folders you already have (to continue
 * your numbering) and to add files to them.
 */

const SCOPE = 'https://www.googleapis.com/auth/drive';
const TOKEN_KEY = 'takeone.google';
const STATE_KEY = 'takeone.google.state';

interface StoredToken {
  token: string;
  expiresAt: number;
  email?: string;
}

export function googleConfigured(): boolean {
  return Boolean(GOOGLE_CLIENT_ID);
}

function redirectUri(): string {
  return location.origin + location.pathname;
}

function readToken(): StoredToken | null {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null');
  } catch {
    return null;
  }
}

/** A token good for at least `marginMs` more, or null. */
export function validToken(marginMs = 120_000): string | null {
  const t = readToken();
  return t && t.expiresAt - marginMs > Date.now() ? t.token : null;
}

export function connectedEmail(): string | undefined {
  return readToken()?.email;
}

/** Was the user ever connected (even if the token has since expired)? */
export function wasConnected(): boolean {
  return readToken() !== null;
}

/** Leaves the app for Google's sign-in page; it comes back to this page. */
export function signIn(opts: { selectAccount?: boolean } = {}): void {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessionStorage.setItem(STATE_KEY, state);
  localStorage.setItem(STATE_KEY, state); // sessionStorage may not survive the trip in a Home Screen app
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPE,
    include_granted_scopes: 'true',
    state,
  });
  const email = connectedEmail();
  if (opts.selectAccount || !email) params.set('prompt', 'select_account');
  else params.set('login_hint', email);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + params.toString());
}

/**
 * Call once at startup: picks up the token Google put in the URL after
 * sign-in, and cleans the URL. Returns an error message if sign-in failed.
 */
export async function completeSignIn(): Promise<string | null> {
  if (!location.hash.includes('access_token=') && !location.hash.includes('error=')) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  const expected = sessionStorage.getItem(STATE_KEY) ?? localStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  localStorage.removeItem(STATE_KEY);
  if (p.get('error')) return `Google sign-in didn't finish (${p.get('error')}).`;
  if (!expected || p.get('state') !== expected) return 'Google sign-in was rejected (state mismatch). Try connecting again.';
  if (!(p.get('scope') ?? '').includes(SCOPE)) return 'TakeOne needs access to Google Drive to save videos. Connect again and allow Drive access.';
  const token = p.get('access_token')!;
  const expiresAt = Date.now() + Number(p.get('expires_in') ?? 3600) * 1000;
  let email: string | undefined;
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
      headers: { Authorization: `Bearer ${token}` },
    });
    email = (await r.json()).user?.emailAddress;
  } catch { /* the email is only for display and login_hint */ }
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expiresAt, email } satisfies StoredToken));
  return null;
}

export function signOut(): void {
  const t = readToken();
  localStorage.removeItem(TOKEN_KEY);
  if (t) fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.token)}`, { method: 'POST' }).catch(() => undefined);
}

export class NeedsSignIn extends Error {
  constructor() { super('Google sign-in needed.'); }
}

/** fetch() against Google APIs with the stored token. */
export async function gfetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = validToken(0);
  if (!token) throw new NeedsSignIn();
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ ...readToken(), expiresAt: 0 }));
    throw new NeedsSignIn();
  }
  return res;
}
