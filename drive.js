/* ============================================================
   Optional Google Drive sync.

   ONE file, in your own Drive, called kanakku-vazhakku.json. The app
   writes it when it syncs; you can open it, download it, email it to
   yourself or delete it like any other file you own.

   It asks for exactly one permission — drive.file — which lets an app
   touch only the files it created itself. It grants no access to
   anything else in your Drive, and nobody else can read the file: it
   lives in your account, not the author's. There is no server.

   Needs a one-time OAuth client ID (see SETUP.md). Everything here is
   inert until the user pastes one in Setup.
   ============================================================ */
window.BPDrive = (function () {
'use strict';

/* The narrowest permission Google offers for this job. An earlier version
   also asked for drive.appdata so it could keep a second, hidden file —
   two permissions and two files to explain, for no gain over one visible
   file the owner can actually see. */
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FILENAME = 'kanakku-vazhakku.json';
const GIS = 'https://accounts.google.com/gsi/client';

let token = null;         // { value, expiresAt }
let tokenClient = null;
let gisReady = false;

function loadGis() {
  if (gisReady) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (window.google && window.google.accounts) { gisReady = true; return resolve(); }
    const s = document.createElement('script');
    s.src = GIS;
    s.async = true;
    s.onload = () => { gisReady = true; resolve(); };
    s.onerror = () => reject(new Error('Could not reach Google. Check your connection.'));
    document.head.appendChild(s);
  });
}

function haveToken() {
  return !!token && token.expiresAt > Date.now() + 30000;
}

/* Google's raw codes say nothing useful to the person staring at the screen. */
function explain(code) {
  switch (code) {
    case 'access_denied':
      return 'Google blocked this account. If the app is still in testing, add the account ' +
             'as a Test user in Google Cloud Console (Google Auth Platform → Audience), ' +
             'then try again.';
    case 'popup_failed_to_open':
      return 'The sign-in popup was blocked — allow popups for this site and retry.';
    case 'invalid_client':
      return 'Google does not recognise this client ID. Tap “Change ID” and re-paste it from ' +
             'Credentials in Google Cloud Console — check nothing is missing from either end.';
    case 'unauthorized_client':
      return 'This client ID exists but is not allowed to sign in from here. Check the ' +
             'authorised JavaScript origins on the client in Google Cloud Console.';
    case 'idpiframe_initialization_failed':
      return 'This site is not an authorised JavaScript origin for that client ID.';
    default:
      return code
        ? 'Sign-in failed (' + code + '). Check the client ID and the authorised origin.'
        : 'Sign-in was cancelled';
  }
}

/* interactive=false tries to refresh silently once consent already exists */
function getToken(clientId, interactive) {
  if (haveToken()) return Promise.resolve(token.value);
  return loadGis().then(() => new Promise((resolve, reject) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: resp => {
        if (resp && resp.access_token) {
          token = {
            value: resp.access_token,
            expiresAt: Date.now() + (resp.expires_in || 3600) * 1000
          };
          resolve(token.value);
        } else {
          reject(new Error(explain(resp && resp.error)));
        }
      },
      error_callback: err => reject(new Error(
        err && err.type === 'popup_closed' ? 'Sign-in window was closed' : explain(err && err.type)))
    });
    tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' });
  }));
}

function api(url, opts) {
  opts = opts || {};
  opts.headers = Object.assign({ Authorization: 'Bearer ' + token.value }, opts.headers || {});
  return fetch(url, opts).then(r => {
    if (r.status === 401) { token = null; throw new Error('Session expired — sign in again'); }
    if (!r.ok) return r.text().then(t => { throw new Error('Drive error ' + r.status + ': ' + t.slice(0, 120)); });
    return r;
  });
}

/* With drive.file this search can only ever return files this app made,
   so it cannot see anything else the account owns. */
function findFile() {
  return api('https://www.googleapis.com/drive/v3/files?q=' +
             encodeURIComponent("name='" + FILENAME + "' and trashed=false") +
             '&fields=files(id,name,modifiedTime)&pageSize=10')
    .then(r => r.json())
    .then(j => (j.files || [])[0] || null);
}

function createFile(json) {
  return api('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FILENAME, mimeType: 'application/json' })
  }).then(r => r.json()).then(meta => writeFile(meta.id, json).then(() => meta.id));
}

function writeFile(id, json) {
  return api('https://www.googleapis.com/upload/drive/v3/files/' + id + '?uploadType=media', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: json
  }).then(r => r.json());
}

function readFile(id) {
  return api('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media')
    .then(r => r.json());
}

/* ---------- public API ---------- */

function connect(clientId) {
  return getToken(clientId, true).then(() => true);
}

function signOut() {
  if (token && window.google && window.google.accounts) {
    try { window.google.accounts.oauth2.revoke(token.value); } catch (e) { /* ignore */ }
  }
  token = null;
}

/* Returns { remote, fileId } — remote is null when nothing is stored yet. */
function fetchRemote(clientId, interactive) {
  return getToken(clientId, !!interactive)
    .then(findFile)
    .then(f => {
      if (!f) return { remote: null, fileId: null, modifiedTime: null };
      return readFile(f.id).then(data => ({ remote: data, fileId: f.id, modifiedTime: f.modifiedTime }));
    });
}

function push(clientId, stateObj, fileId) {
  /* Written readably on purpose: it is the user's own file, and somebody who
     opens it in Drive should be able to see that it is their money, not a blob. */
  const json = JSON.stringify(stateObj, null, 2);
  return getToken(clientId, false).then(() => {
    const orFind = () => findFile().then(f => f
      ? writeFile(f.id, json).then(() => f.id)
      : createFile(json));
    if (!fileId) return orFind();
    // the file may have been deleted from Drive by hand — fall back to a new one
    return writeFile(fileId, json).then(() => fileId).catch(orFind);
  });
}

return {
  connect: connect,
  signOut: signOut,
  fetchRemote: fetchRemote,
  push: push,
  isSignedIn: haveToken,
  FILENAME: FILENAME
};
})();
