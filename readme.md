# Playground — Manual Test Harness

A Vite app that runs against a real Kinde tenant to manually verify the `feat/upgrade-store` migration.

---

## Setup

```bash
# 1. Build the SDK (playground reads from dist/)
npm run build        # run from repo root

# 2. Create the env file
cp playground/.env.example playground/.env
```

Fill in `playground/.env`:

```
VITE_KINDE_CLIENT_ID=your_client_id
VITE_KINDE_DOMAIN=https://your-subdomain.kinde.com
VITE_KINDE_REDIRECT_URL=http://localhost:3000
VITE_KINDE_LOGOUT_URL=http://localhost:3000
```

```bash
# 3. Start the dev server
npm run dev          # run from repo root
# open http://localhost:3000
```

After any change to `src/`, run `npm run build` again and hard-refresh (`Cmd+Shift+R`).

---

## Test sections

### T1 — Fresh Login

**What it tests:** `on_redirect_callback` fires exactly once on the Kinde redirect, with the consumer's stored `app_state`. `on_session_restore_callback` fires on every subsequent authenticated page load.

**How to run:**

1. Click **login()** — you are redirected to Kinde.
2. Complete auth — you are redirected back with `?code=` in the URL.
3. `on_redirect_callback` fires. The result box shows the user object and `app_state`.
4. Reload the page — `on_session_restore_callback` fires. Its log shows `{kindeOriginUrl, kinde: {event: 'session_restore'}}`, not the consumer's original `app_state`.

**Navigation simulation checkbox:** Simulates a consumer who calls `window.location.href = '/'` inside `on_redirect_callback`. With this checked, the page navigates after the redirect. On the next load, `on_session_restore_callback` fires instead — confirming there is no navigation loop (the old SDK's `on_redirect_callback` would have fired on both loads and created a loop).

---

### T2 — Session Persistence

**What it tests:** After a full login, sessions survive page reloads. `checkAuth()` reads `kinde_refreshToken0` from localStorage and silently restores the access and id tokens into MemoryStorage.

**How to run:**

1. Log in via T1.
2. Click **window.location.reload()** or reload manually.
3. Click **isAuthenticated() now** — must return `true` with user details.

**Migration simulation (fixed):**

Tests that users who were logged in with the old SDK are not silently logged out on upgrade. The old SDK stored the refresh token as `kinde_refresh_token`; the new SDK writes `kinde_refreshToken0`. `migrateLegacyRefreshTokenKey()` now runs before `checkAuth()` on every init and copies the old key to the new key automatically.

1. Log in so a refresh token exists in localStorage.
2. Click **simulate old SDK storage** — copies `kinde_refreshToken0` to `kinde_refresh_token` and deletes the new key.
3. Reload the page.
4. Expected: **authenticated** — the migration runs, copies the old key to the new key, and `checkAuth()` succeeds.
5. Click **restore new SDK storage** to reset back to the normal state.

---

### T3 — Logout clears all storage

**What it tests:** `logout()` clears tokens from MemoryStorage and localStorage. Both `kinde_refreshToken0` and `kinde_refresh_token` are removed. `isAuthenticated()` returns false.

**How to run:**

1. Log in.
2. Click **logout()** — page redirects to the logout URI and back.
3. Click **check storage now** — all token keys must be absent, `isAuthenticated()` must be false.

---

### T4 — getClaim / getPermissions

**What it tests:** Claims are readable from the access token via `js-utils` after the storage migration. Verifies `getClaim()`, `getPermissions()`, and `getOrganization()` all return values.

**How to run:**

1. Log in.
2. Click **run checks** — shows `org_code`, `iss`, `sub`, `permissions`, and `organization` from the access token.

---

### T5 — getAccessToken / getIdToken

**What it tests:** Access and id tokens are stored in MemoryStorage only (not in localStorage). `getAccessToken()` and `getIdToken()` return valid JWTs. The refresh token is in localStorage under the new key `kinde_refreshToken0`.

**How to run:**

1. Log in.
2. Click **run checks** — shows:
   - Whether `getAccessToken()` and `getIdToken()` return valid 3-part JWTs.
   - Confirms access and id tokens are NOT leaking into localStorage.
   - Shows which refresh token key is present (`kinde_refreshToken0` for new SDK, `kinde_refresh_token` for old).

---

### T6 — portal()

**What it tests:** A signed portal URL is generated using the access token and the browser is redirected to the Kinde user portal.

**How to run:**

1. Log in.
2. Click **portal()** — should redirect to the Kinde user portal.

---

## Storage Inspector

Refreshes every 2 seconds. Shows all Kinde-related keys in localStorage and sessionStorage. Useful for watching tokens appear and disappear across T1–T6 without opening DevTools.

---

## Event Log

Appended to on every SDK action. Shows init, login, logout, callback invocations, and errors with timestamps. Cleared with the **clear** button. Does not persist across page reloads (unlike the T1 callback logs which use sessionStorage).
