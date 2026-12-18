const projectUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
const sessionKey = 'wassaa_supabase_auth_v1';
const recoveryKey = 'wassaa_password_recovery_v1';
let refreshInFlight: Promise<string | null> | null = null;
let pendingRecoveryTokenHash: string | null = null;

try { localStorage.removeItem('wassaa_session_token'); } catch { /* storage may be unavailable */ }

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  expires_at?: number;
  user: { id: string; phone?: string; email?: string; user_metadata?: Record<string, unknown> };
}

export interface AuthRedirectResult {
  kind: 'recovery' | 'session' | 'error' | null;
  error?: string;
}

let lastRedirectResult: AuthRedirectResult = { kind: null };

function markPasswordRecovery(active: boolean): void {
  try {
    if (active) localStorage.setItem(recoveryKey, '1');
    else localStorage.removeItem(recoveryKey);
  } catch { /* storage may be unavailable */ }
}

export function isPasswordRecovery(): boolean {
  try { return localStorage.getItem(recoveryKey) === '1'; } catch { return false; }
}

export function getAuthRedirectResult(): AuthRedirectResult {
  return lastRedirectResult;
}

function config() {
  if (!projectUrl || !publishableKey) throw new Error('Supabase Auth is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  return { projectUrl, publishableKey };
}

export function readSession(): AuthSession | null {
  try { const raw = localStorage.getItem(sessionKey); return raw ? JSON.parse(raw) as AuthSession : null; } catch { return null; }
}

function writeSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(sessionKey);
      localStorage.removeItem(recoveryKey);
    } else {
      if (!session.expires_at && session.expires_in) session.expires_at = Math.floor(Date.now() / 1000) + session.expires_in;
      localStorage.setItem(sessionKey, JSON.stringify(session));
    }
  } catch { /* private browsing may disable local storage */ }
}

async function request<T>(path: string, method = 'POST', body?: unknown, accessToken?: string): Promise<T> {
  const { projectUrl: url, publishableKey: key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method,
    headers: { apikey: key, 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || `Authentication failed (${response.status})`);
  return data as T;
}

export async function getAccessToken(forceRefresh = false): Promise<string | null> {
  const current = readSession();
  if (!current) return null;
  if (!forceRefresh && current.expires_at && current.expires_at > Math.floor(Date.now() / 1000) + 60) return current.access_token;
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const latest = readSession();
      if (!forceRefresh && latest?.expires_at && latest.expires_at > Math.floor(Date.now() / 1000) + 60) return latest.access_token;
      const next = await request<AuthSession>('token?grant_type=refresh_token', 'POST', { refresh_token: latest?.refresh_token || current.refresh_token });
      writeSession(next);
      return next.access_token;
    } catch {
      writeSession(null);
      return null;
    } finally { refreshInFlight = null; }
  })();
  return refreshInFlight;
}

/**
 * Email is the primary identity: a confirmed address is required, and Supabase
 * creates the account on first request when `create_user` is set.
 */
export async function sendEmailOtp(email: string): Promise<void> {
  await request('otp', 'POST', { email, create_user: true });
}

export async function confirmEmailOtp(email: string, token: string): Promise<AuthSession> {
  const session = await request<AuthSession>('verify', 'POST', { email, token, type: 'email' });
  writeSession(session);
  return session;
}

/**
 * Phone verification is optional and only ever adds a number to the signed-in
 * account, so it always runs through the `phone_change` flow.
 */
export async function sendPhoneChangeCode(phone: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sign in before adding a phone number.');
  await request('user', 'PUT', { phone }, token);
}

export async function confirmPhoneChange(phone: string, token: string): Promise<void> {
  const accessToken = await getAccessToken();
  if (!accessToken) throw new Error('Sign in before adding a phone number.');
  const session = await request<AuthSession>('verify', 'POST', { phone, token, type: 'phone_change' }, accessToken);
  if (session.access_token) writeSession(session);
}

export async function signInWithGoogleIdToken(idToken: string, nonce: string): Promise<AuthSession> {
  const session = await request<AuthSession>('token?grant_type=id_token', 'POST', { provider: 'google', id_token: idToken, nonce });
  writeSession(session);
  return session;
}

/**
 * Password accounts. Sign-up returns a session immediately when Supabase has
 * "Confirm email" off (the live setting); if confirmation is enabled later,
 * the verification link lands back in the app with the session in the URL
 * fragment, which consumeRedirectSession folds in.
 */
export async function signUpWithPassword(email: string, password: string): Promise<{ confirmed: boolean }> {
  // Send the verification link back to whichever origin the member signed up
  // on, so production never inherits a localhost redirect.
  const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;
  const data = await request<Partial<AuthSession>>('signup', 'POST', {
    email,
    password,
    ...(redirectTo ? { options: { emailRedirectTo: redirectTo } } : {})
  });
  if ('access_token' in data && data.access_token && data.refresh_token) {
    writeSession(data as AuthSession);
    return { confirmed: true };
  }
  // Confirmation email is on the way. Auto-confirm deployments return
  // neither token nor error — treat no tokens as "waiting on the link".
  return { confirmed: false };
}

export async function signInWithPassword(email: string, password: string): Promise<AuthSession> {
  const session = await request<AuthSession>('token?grant_type=password', 'POST', { email, password });
  writeSession(session);
  return session;
}

/** Emails a one-time recovery link back to whichever origin requested it. */
export async function requestPasswordReset(email: string): Promise<void> {
  const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;
  const path = redirectTo ? `recover?redirect_to=${encodeURIComponent(redirectTo)}` : 'recover';
  await request(path, 'POST', { email });
}

/** Called by the recovery screen before showing the new-password form. */
export async function ensureRecoverySession(): Promise<void> {
  if (pendingRecoveryTokenHash) {
    const tokenHash = pendingRecoveryTokenHash;
    pendingRecoveryTokenHash = null;
    try {
      const session = await request<AuthSession>('verify', 'POST', { type: 'recovery', token_hash: tokenHash });
      if (!session.access_token || !session.refresh_token) {
        throw new Error('This reset link is invalid or has expired. Request a new one.');
      }
      writeSession(session);
      markPasswordRecovery(true);
    } catch (error) {
      markPasswordRecovery(false);
      throw error instanceof Error ? error : new Error('This reset link is invalid or has expired. Request a new one.');
    }
  }
  if (!readSession()?.access_token) {
    markPasswordRecovery(false);
    throw new Error('This reset link is invalid or has expired. Request a new one.');
  }
}

export async function updatePassword(newPassword: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) throw new Error('This reset link has expired. Request a new one.');
  await request('user', 'PUT', { password: newPassword }, token);
}

export function completePasswordRecovery(): void {
  markPasswordRecovery(false);
  pendingRecoveryTokenHash = null;
}

export function clearPasswordRecovery(): void {
  markPasswordRecovery(false);
  pendingRecoveryTokenHash = null;
}

export async function signOut(): Promise<void> {
  const token = await getAccessToken();
  if (token) { try { await request('logout', 'POST', undefined, token); } catch { /* clear local state even if offline */ } }
  writeSession(null);
}

export function clearSession(): void { writeSession(null); }

export function supabaseFunctionsUrl(): string {
  const { projectUrl: url } = config();
  return `${url}/functions/v1/api`;
}

export function supabaseApiKey(): string { return config().publishableKey; }

function cleanAuthRedirectUrl(): void {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  const authKeys = ['access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'type', 'error', 'error_code', 'error_description', 'token_hash', 'token'];
  const hashAuth = authKeys.some((key) => hash.has(key));
  const queryAuth = authKeys.some((key) => query.has(key));
  if (!hashAuth && !queryAuth) return;
  for (const key of authKeys) query.delete(key);
  const search = query.toString();
  window.history.replaceState(null, '', window.location.pathname + (search ? `?${search}` : '') + (hashAuth ? '' : window.location.hash));
}

/**
 * Supabase sends auth redirects with tokens or errors in the URL fragment (or
 * query string). Fold sessions into storage, remember password-recovery and
 * expired-link errors, then clean the address bar.
 */
export function consumeRedirectSession(): AuthRedirectResult {
  lastRedirectResult = { kind: null };
  if (typeof window === 'undefined') return lastRedirectResult;

  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  const authKeys = ['access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'type', 'error', 'error_code', 'error_description', 'token_hash', 'token'];
  const hasAuthParams = authKeys.some((key) => hash.has(key) || query.has(key));
  if (!hasAuthParams) return lastRedirectResult;

  const read = (key: string) => hash.get(key) || query.get(key);
  const error = read('error_description') || read('error');
  const errorCode = read('error_code');
  const type = read('type');
  const accessToken = read('access_token');
  const refreshToken = read('refresh_token');
  const tokenHash = read('token_hash') || (type === 'recovery' ? read('token') : null);

  if (error) {
    cleanAuthRedirectUrl();
    lastRedirectResult = {
      kind: 'error',
      error: errorCode === 'otp_expired' || /expired/i.test(error)
        ? 'This link has expired. Request a new password reset link.'
        : error
    };
    return lastRedirectResult;
  }

  if (type === 'recovery') {
    if (accessToken && refreshToken) {
      writeSession({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: Number(read('expires_in')) || undefined,
        user: { id: '' }
      });
      markPasswordRecovery(true);
      cleanAuthRedirectUrl();
      lastRedirectResult = { kind: 'recovery' };
      return lastRedirectResult;
    }
    if (tokenHash) {
      pendingRecoveryTokenHash = tokenHash;
      markPasswordRecovery(true);
      cleanAuthRedirectUrl();
      lastRedirectResult = { kind: 'recovery' };
      return lastRedirectResult;
    }
    cleanAuthRedirectUrl();
    lastRedirectResult = { kind: 'error', error: 'This reset link is invalid or has expired. Request a new one.' };
    return lastRedirectResult;
  }

  if (accessToken && refreshToken) {
    writeSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: Number(read('expires_in')) || undefined,
      user: { id: '' }
    });
    cleanAuthRedirectUrl();
    lastRedirectResult = { kind: 'session' };
    return lastRedirectResult;
  }

  cleanAuthRedirectUrl();
  return lastRedirectResult;
}

// Runs once when the app boots, before any screen reads the session.
consumeRedirectSession();
