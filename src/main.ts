import createKindeClient from '@kinde-oss/kinde-auth-pkce-js';

type BadgeState = 'pass' | 'fail' | 'pending' | 'info';

const logContainer = document.getElementById('log-entries')!;

function log(label: string, msg: string, _type: BadgeState = 'info') {
  const time = new Date().toLocaleTimeString('en', {hour12: false});
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  entry.innerHTML = `<span class="log-time">${time}</span> <span class="log-label">[${label}]</span> <span class="log-msg">${esc(msg)}</span>`;
  logContainer.prepend(entry);
}

document.getElementById('log-clear')!.addEventListener('click', () => {
  logContainer.innerHTML = '';
});

function setResult(
  id: string,
  msg: string,
  _type: 'pass' | 'fail' | 'info' | 'warn'
) {
  const el = document.getElementById(id)!;
  el.textContent = msg;
}

function setBadge(id: string, state: BadgeState) {
  const el = document.getElementById(id)!;
  el.textContent = `[${state}]`;
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fmt(v: unknown) {
  return JSON.stringify(v, null, 2);
}

function truncate(s: string, len = 60) {
  return s.length > len ? s.slice(0, len) + '…' : s;
}

const KINDE_PREFIXES = [
  'kinde',
  'accessToken',
  'idToken',
  'refreshToken',
  'pkce'
];

function scanStorage(storage: Storage) {
  const entries: [string, string][] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)!;
    if (
      KINDE_PREFIXES.some((p) => key.toLowerCase().includes(p.toLowerCase()))
    ) {
      entries.push([key, storage.getItem(key)!]);
    }
  }
  return entries;
}

function renderStorage() {
  const renderEntries = (entries: [string, string][], containerId: string) => {
    const el = document.getElementById(containerId)!;
    if (entries.length === 0) {
      el.innerHTML = '<span class="storage-empty">— empty —</span>';
      return;
    }
    el.innerHTML = entries
      .map(
        ([k, v]) =>
          `<div><span class="storage-key">${esc(k)}</span>: ${esc(truncate(v, 80))}</div>`
      )
      .join('');
  };

  renderEntries(scanStorage(localStorage), 'storage-local');
  renderEntries(scanStorage(sessionStorage), 'storage-session');
}

document
  .getElementById('storage-refresh')!
  .addEventListener('click', renderStorage);

setInterval(renderStorage, 2000);

function setAuthBar(isAuth: boolean, user?: Record<string, unknown> | null) {
  const statusEl = document.getElementById('auth-status')!;
  const userEl = document.getElementById('auth-user')!;
  statusEl.textContent = isAuth ? '[authenticated]' : '[not authenticated]';
  userEl.textContent = user
    ? `${user.given_name ?? ''} ${user.family_name ?? ''} <${user.email ?? ''}>`
    : '';
}

const CALLBACK_LOG_KEY = 'kinde_t1_callback_log';
const RESTORE_LOG_KEY = 'kinde_t1_restore_log';

type LogEntry = {
  n: number;
  time: string;
  userId: string | null;
  email: string | null;
  appStateKeys: string[];
};

function renderLog(storageKey: string, elId: string, label: string) {
  const el = document.getElementById(elId)!;
  const entries = JSON.parse(
    sessionStorage.getItem(storageKey) || '[]'
  ) as LogEntry[];
  if (entries.length === 0) {
    el.textContent = `(${label} not fired yet)`;
    return;
  }
  el.textContent = entries
    .map(
      (e) =>
        `#${e.n} [${e.time}] ${label}\n  user=${e.userId ?? 'null'} <${e.email ?? ''}>\n  appState keys: [${e.appStateKeys.join(', ')}]`
    )
    .join('\n\n');
}

function appendLog(storageKey: string, user: unknown, appState: unknown) {
  const prev = JSON.parse(
    sessionStorage.getItem(storageKey) || '[]'
  ) as LogEntry[];
  prev.push({
    n: prev.length + 1,
    time: new Date().toLocaleTimeString('en', {hour12: false}),
    userId: (user as Record<string, unknown>)?.id as string ?? null,
    email: (user as Record<string, unknown>)?.email as string ?? null,
    appStateKeys: Object.keys((appState as Record<string, unknown>) ?? {})
  });
  sessionStorage.setItem(storageKey, JSON.stringify(prev));
}

function renderCallbackLog() {
  renderLog(CALLBACK_LOG_KEY, 't1-callback-log', 'on_redirect_callback');
}

function renderRestoreLog() {
  renderLog(RESTORE_LOG_KEY, 't1-restore-log', 'on_session_restore_callback');
}

document.getElementById('t1-log-clear')!.addEventListener('click', () => {
  sessionStorage.removeItem(CALLBACK_LOG_KEY);
  sessionStorage.removeItem(RESTORE_LOG_KEY);
  renderCallbackLog();
  renderRestoreLog();
});

renderCallbackLog();
renderRestoreLog();

// Nav-sim checkbox — persist state in sessionStorage so it survives the
// Kinde redirect round-trip. The callback fires on the redirected-back page
// before the user can interact, so we must read from sessionStorage not the DOM.
const NAV_SIM_KEY = 'kinde_t1_nav_sim';
const navSimCheckbox = document.getElementById(
  't1-nav-sim'
) as HTMLInputElement;
navSimCheckbox.checked = sessionStorage.getItem(NAV_SIM_KEY) === 'true';
navSimCheckbox.addEventListener('change', () => {
  sessionStorage.setItem(NAV_SIM_KEY, String(navSimCheckbox.checked));
});

log('init', 'createKindeClient starting…');

const kinde = await createKindeClient({
  client_id: import.meta.env.VITE_KINDE_CLIENT_ID,
  domain: import.meta.env.VITE_KINDE_DOMAIN,
  redirect_uri: import.meta.env.VITE_KINDE_REDIRECT_URL,
  logout_uri: import.meta.env.VITE_KINDE_LOGOUT_URL,

  on_redirect_callback: (user, appState) => {
    appendLog(CALLBACK_LOG_KEY, user, appState);
    renderCallbackLog();

    if (user && user.id) {
      setResult(
        't1-result',
        `on_redirect_callback fired (Kinde redirect)\nuser.id  = ${(user as Record<string, unknown>).id}\nemail    = ${(user as Record<string, unknown>).email}\nappState = ${fmt(appState)}`,
        'pass'
      );
      setBadge('t1-badge', 'pass');
    } else {
      setResult('t1-result', `user missing or has no id\n${fmt(user)}`, 'fail');
      setBadge('t1-badge', 'fail');
    }

    setAuthBar(true, user as Record<string, unknown>);
    renderStorage();

    const navSim = sessionStorage.getItem(NAV_SIM_KEY) === 'true';
    if (navSim) {
      log('T1-sim', 'navigating to / after redirect — on_session_restore_callback will fire on next load', 'info');
      setTimeout(() => {
        window.location.href = window.location.origin + '/';
      }, 5000);
    }
  },

  on_session_restore_callback: (user, appState) => {
    appendLog(RESTORE_LOG_KEY, user, appState);
    renderRestoreLog();

    setResult(
      't1-restore-result',
      `on_session_restore_callback fired (silent restore)\nuser.id  = ${(user as Record<string, unknown>).id}\nemail    = ${(user as Record<string, unknown>).email}\nappState = ${fmt(appState)}`,
      'pass'
    );
    setBadge('t1-restore-badge', 'pass');
    setAuthBar(true, user as Record<string, unknown>);
    renderStorage();
    log('T1', 'on_session_restore_callback fired — session silently restored', 'info');
  },

  on_error_callback: (err) => {
    log('on_error_callback', fmt(err), 'fail');
  }
});

log('init', 'createKindeClient ready');

const initIsAuth = await kinde.isAuthenticated();
const initUser = initIsAuth ? await kinde.getUserProfile() : null;
setAuthBar(initIsAuth, initUser as Record<string, unknown> | null);
renderStorage();

document.getElementById('btn-login')!.addEventListener('click', () => {
  log('action', 'login() triggered from nav');
  kinde.login();
});
document.getElementById('btn-register')!.addEventListener('click', () => {
  log('action', 'register() triggered from nav');
  kinde.register();
});
document.getElementById('btn-logout')!.addEventListener('click', async () => {
  log('action', 'logout() triggered from nav');
  await kinde.logout();
});

document.getElementById('t1-login')!.addEventListener('click', () => {
  log('T1', 'login() called — watch on_redirect_callback after redirect');
  setResult(
    't1-result',
    'redirecting to Kinde… wait for callback after return',
    'info'
  );
  setBadge('t1-badge', 'pending');
  kinde.login({
    app_state: {test: 'T1-fresh-login', startedAt: new Date().toISOString()}
  });
});

document.getElementById('t1-register')!.addEventListener('click', () => {
  log('T1', 'register() called');
  setResult('t1-result', 'redirecting to Kinde register…', 'info');
  kinde.register({
    app_state: {test: 'T1-fresh-register', startedAt: new Date().toISOString()}
  });
});

document.getElementById('t2-refresh')!.addEventListener('click', () => {
  log('T2', 'reloading page — check auth status after load');
  window.location.reload();
});

document.getElementById('t2-check')!.addEventListener('click', async () => {
  log('T2', 'checking isAuthenticated()…');
  try {
    const isAuth = await kinde.isAuthenticated();
    const user = isAuth ? await kinde.getUserProfile() : null;

    if (isAuth) {
      const lsKeys = scanStorage(localStorage).map(([k]) => k);
      const ssKeys = scanStorage(sessionStorage).map(([k]) => k);
      setResult(
        't2-result',
        ` isAuthenticated() = true\nuser = ${user ? `${user.given_name} ${user.family_name} <${user.email}>` : '(profile unavailable)'}\n\nlocalStorage keys: ${JSON.stringify(lsKeys)}\nsessionStorage keys: ${JSON.stringify(ssKeys)}`,
        'pass'
      );
      setBadge('t2-badge', 'pass');
      setAuthBar(true, user as Record<string, unknown>);
    } else {
      const lsKeys = scanStorage(localStorage).map(([k]) => k);
      setResult(
        't2-result',
        `isAuthenticated() = false\nSession did not persist.\n\nlocalStorage keys: ${JSON.stringify(lsKeys)}`,
        'fail'
      );
      setBadge('t2-badge', 'fail');
    }
  } catch (e) {
    setResult('t2-result', `error: ${String(e)}`, 'fail');
    setBadge('t2-badge', 'fail');
  }
  renderStorage();
});

(async () => {
  const isAuth = await kinde.isAuthenticated();
  if (isAuth) {
    const user = await kinde.getUserProfile();
    const lsKeys = scanStorage(localStorage).map(([k]) => k);
    setResult(
      't2-result',
      ` Session persisted across page load\nisAuthenticated() = true\nuser = ${user ? `${user.given_name} ${user.family_name} <${user.email}>` : '(profile unavailable)'}\n\nlocalStorage keys with token data: ${JSON.stringify(lsKeys)}`,
      'pass'
    );
    setBadge('t2-badge', 'pass');
    log('T2', 'auto-check on load: session persisted ', 'pass');
  } else {
    setResult(
      't2-result',
      'Not authenticated on load — log in first, then reload the page to test session persistence.',
      'info'
    );
    setBadge('t2-badge', 'pending');
    log('T2', 'auto-check on load: not authenticated', 'info');
  }
})();

// Read the chunked refresh token value js-utils wrote as kinde_refreshToken0
function readChunkedRefreshToken(): string | null {
  let value = '';
  let n = 0;
  let chunk = localStorage.getItem(`kinde_refreshToken${n}`);
  if (chunk === null) return null;
  while (chunk !== null) {
    value += chunk;
    n++;
    chunk = localStorage.getItem(`kinde_refreshToken${n}`);
  }
  return value || null;
}

document.getElementById('t2-sim-old')!.addEventListener('click', () => {
  const newKey = readChunkedRefreshToken();
  if (!newKey) {
    setResult(
      't2-sim-result',
      'No kinde_refreshToken0 found — log in first so there is a refresh token to copy.',
      'fail'
    );
    return;
  }
  // Write under old SDK key, delete new chunked key
  localStorage.setItem('kinde_refresh_token', newKey);
  localStorage.removeItem('kinde_refreshToken0');
  setResult(
    't2-sim-result',
    `Done.\nkinde_refresh_token = ${truncate(newKey, 60)} (written)\nkinde_refreshToken0 = deleted\n\nNow reload the page. T2 auto-check will show whether the new SDK recovers the session.\nExpected: authenticated — migrateLegacyRefreshTokenKey() runs before checkAuth() and copies kinde_refresh_token → kinde_refreshToken0 automatically.`,
    'info'
  );
  log('T2-sim', 'old SDK storage simulated — reload to test', 'info');
  renderStorage();
});

document.getElementById('t2-sim-reset')!.addEventListener('click', () => {
  const oldKey = localStorage.getItem('kinde_refresh_token');
  if (!oldKey) {
    setResult(
      't2-sim-result',
      'No kinde_refresh_token found — nothing to restore.',
      'info'
    );
    return;
  }
  // Write back under new key, delete old key
  localStorage.setItem('kinde_refreshToken0', oldKey);
  localStorage.removeItem('kinde_refresh_token');
  setResult(
    't2-sim-result',
    `Restored.\nkinde_refreshToken0 = ${truncate(oldKey, 60)} (written)\nkinde_refresh_token = deleted\n\nNow reload the page. T2 auto-check should pass again.`,
    'info'
  );
  log('T2-sim', 'new SDK storage restored — reload to verify', 'info');
  renderStorage();
});

document.getElementById('t3-check')!.addEventListener('click', async () => {
  log('T3', 'checking storage and auth state');
  const isAuth = await kinde.isAuthenticated();
  const lsKeys = scanStorage(localStorage);
  const ssKeys = scanStorage(sessionStorage);

  const hasTokenKeys = [...lsKeys, ...ssKeys].some(([k]) =>
    [
      'accessToken',
      'idToken',
      'refreshToken',
      'kinde_access_token',
      'kinde_id_token',
      'kinde_refresh_token'
    ].some((t) => k.includes(t))
  );

  if (!isAuth && !hasTokenKeys) {
    setResult(
      't3-result',
      ` All token storage cleared\nisAuthenticated() = false\nlocalStorage Kinde keys: ${JSON.stringify(lsKeys.map(([k]) => k))}\nsessionStorage Kinde keys: ${JSON.stringify(ssKeys.map(([k]) => k))}`,
      'pass'
    );
    setBadge('t3-badge', 'pass');
  } else {
    setResult(
      't3-result',
      `${isAuth ? 'Still authenticated after logout' : ' Not authenticated'}\n${hasTokenKeys ? 'Token keys still present in storage' : ' No token keys in storage'}\n\nlocalStorage: ${JSON.stringify(lsKeys)}\nsessionStorage: ${JSON.stringify(ssKeys)}`,
      isAuth || hasTokenKeys ? 'fail' : 'pass'
    );
    setBadge('t3-badge', isAuth || hasTokenKeys ? 'fail' : 'pass');
  }
  renderStorage();
});

document.getElementById('t3-logout')!.addEventListener('click', async () => {
  log('T3', 'logout() called — capturing storage before…');
  const beforeLs = scanStorage(localStorage).map(([k]) => k);
  log('T3', `localStorage before: ${JSON.stringify(beforeLs)}`);
  setResult(
    't3-result',
    'logout() called — page will redirect. Come back and click "check storage now".',
    'info'
  );
  await kinde.logout();
});

document.getElementById('t4-run')!.addEventListener('click', async () => {
  log('T4', 'running claim + permission checks');
  try {
    const isAuth = await kinde.isAuthenticated();
    if (!isAuth) {
      setResult('t4-result', 'Not authenticated — log in first', 'fail');
      setBadge('t4-badge', 'fail');
      return;
    }

    const orgCode = kinde.getClaim('org_code');
    const iss = kinde.getClaim('iss');
    const sub = kinde.getClaim('sub');
    const permissions = kinde.getPermissions();
    const org = kinde.getOrganization();

    const allPresent = orgCode && iss && sub && permissions.orgCode;

    const output = [
      `getClaim('org_code') = ${fmt(orgCode)}`,
      `getClaim('iss')      = ${fmt(iss)}`,
      `getClaim('sub')      = ${fmt(sub)}`,
      `getPermissions()     = ${fmt(permissions)}`,
      `getOrganization()    = ${fmt(org)}`
    ].join('\n');

    setResult(
      't4-result',
      (allPresent ? ' All claims readable\n\n' : 'Some claims missing\n\n') +
        output,
      allPresent ? 'pass' : 'fail'
    );
    setBadge('t4-badge', allPresent ? 'pass' : 'fail');
    log(
      'T4',
      allPresent ? 'all claims present ' : 'some claims missing ✗',
      allPresent ? 'pass' : 'fail'
    );
  } catch (e) {
    setResult('t4-result', `Error: ${String(e)}`, 'fail');
    setBadge('t4-badge', 'fail');
    log('T4', `error: ${String(e)}`, 'fail');
  }
});

document.getElementById('t5-run')!.addEventListener('click', async () => {
  log('T5', 'running token getter checks');
  try {
    const isAuth = await kinde.isAuthenticated();
    if (!isAuth) {
      setResult('t5-result', 'Not authenticated — log in first', 'fail');
      setBadge('t5-badge', 'fail');
      return;
    }

    const accessToken = await kinde.getAccessToken();
    const idToken = await kinde.getIdToken();

    const accessOk =
      typeof accessToken === 'string' && accessToken.split('.').length === 3;
    const idOk = typeof idToken === 'string' && idToken.split('.').length === 3;

    const decodeJwt = (token: string) => {
      try {
        return JSON.parse(
          atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))
        );
      } catch {
        return null;
      }
    };

    const accessPayload = accessOk ? decodeJwt(accessToken) : null;
    const idPayload = idOk ? decodeJwt(idToken) : null;

    // Access/id tokens are MemoryStorage-only. Confirm they are NOT leaking into localStorage.
    const lsAccessLeak = !!(
      localStorage.getItem('kinde_access_token') ||
      localStorage.getItem('accessToken')
    );
    const lsIdLeak = !!(
      localStorage.getItem('kinde_id_token') || localStorage.getItem('idToken')
    );
    // Refresh token: new SDK writes kinde_refreshToken0 (js-utils chunked), old wrote kinde_refresh_token
    const lsNewRefresh = !!localStorage.getItem('kinde_refreshToken0');
    const lsOldRefresh = !!localStorage.getItem('kinde_refresh_token');

    const output = [
      `getAccessToken() = ${accessOk ? ' valid JWT (' + truncate(accessToken) + ')' : 'missing or invalid'}`,
      accessPayload ? `  payload.sub  = ${accessPayload.sub}` : '',
      accessPayload
        ? `  payload.exp  = ${new Date((accessPayload.exp ?? 0) * 1000).toLocaleTimeString()}`
        : '',
      '',
      `getIdToken()     = ${idOk ? ' valid JWT (' + truncate(idToken) + ')' : 'missing or invalid'}`,
      idPayload ? `  payload.email = ${idPayload.email}` : '',
      '',
      `MemoryStorage (access + id tokens — should be readable, never in localStorage):`,
      `  getAccessToken() returned token   = ${accessOk ? ' in memory' : 'missing'}`,
      `  getIdToken()     returned token   = ${idOk ? ' in memory' : 'missing'}`,
      `  localStorage leaking accessToken  = ${lsAccessLeak ? 'LEAK — token in localStorage' : ' absent (correct)'}`,
      `  localStorage leaking idToken      = ${lsIdLeak ? 'LEAK — token in localStorage' : ' absent (correct)'}`,
      '',
      `localStorage (refresh token only):`,
      `  kinde_refreshToken0  (new, js-utils) = ${lsNewRefresh ? ' present' : '— absent'}`,
      `  kinde_refresh_token  (old, legacy)   = ${lsOldRefresh ? '⚠ present (deprecated path still writing)' : '— absent'}`
    ]
      .filter(Boolean)
      .join('\n');

    const allOk = accessOk && idOk;
    setResult('t5-result', output, allOk ? 'pass' : 'fail');
    setBadge('t5-badge', allOk ? 'pass' : 'fail');
    log(
      'T5',
      `accessToken=${accessOk ? 'ok' : 'MISSING'} idToken=${idOk ? 'ok' : 'MISSING'}`,
      allOk ? 'pass' : 'fail'
    );
  } catch (e) {
    setResult('t5-result', `Error: ${String(e)}`, 'fail');
    setBadge('t5-badge', 'fail');
    log('T5', `error: ${String(e)}`, 'fail');
  }
});

document.getElementById('t7-run')!.addEventListener('click', async () => {
  log('T7', 'portal() called');
  try {
    const isAuth = await kinde.isAuthenticated();
    if (!isAuth) {
      setResult('t7-result', 'Not authenticated — log in first', 'fail');
      setBadge('t7-badge', 'fail');
      return;
    }

    setResult(
      't7-result',
      'Calling portal()… should redirect to Kinde user portal.\nIf you see "No valid access token found" — getAccessToken() is not finding the token.',
      'info'
    );
    setBadge('t7-badge', 'pending');

    const token = await kinde.getAccessToken();
    if (!token) {
      setResult(
        't7-result',
        'getAccessToken() returned null — portal() will fail.\nVerify tokens are in storage via Storage Inspector.',
        'fail'
      );
      setBadge('t7-badge', 'fail');
      log('T7', 'getAccessToken() = null ✗', 'fail');
      return;
    }

    log('T7', `getAccessToken() = ok (${truncate(token)}) — calling portal()`);
    await kinde.portal({returnUrl: window.location.href});
  } catch (e) {
    setResult('t7-result', `Error: ${String(e)}`, 'fail');
    setBadge('t7-badge', 'fail');
    log('T7', `error: ${String(e)}`, 'fail');
  }
});
