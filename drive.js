/* ============================================================
   Optional Google Drive sync.

   Keeps ONE private file in the app's own hidden Drive folder
   (appDataFolder). It is invisible in your normal Drive view and
   readable only by this app — the scope grants no access to any
   other file you own.

   Needs a one-time OAuth client ID (see README). Everything here
   is inert until the user pastes one in Setup.
   ============================================================ */
window.BPDrive = (function () {
'use strict';

/* Two separate permissions, and the wider one is only ever asked for when the
   Drive backup is switched on — so syncing keeps working untouched for anyone
   who never turns it on.
     drive.appdata — the hidden folder only this app can see (syncing)
     drive.file    — only the files this app itself creates (the backup you can
                     actually open); it grants nothing over the rest of your Drive */
const SCOPE_SYNC = 'https://www.googleapis.com/auth/drive.appdata';
const SCOPE_BACKUP = 'https://www.googleapis.com/auth/drive.file';
const FILENAME = 'budget-data.json';
const BACKUP_NAME = 'budget-backup.json';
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

/* a cached token is only good if it already carries the permission being asked for */
function haveToken(needBackup) {
  if (!token || token.expiresAt <= Date.now() + 30000) return false;
  return needBackup ? !!token.backup : true;
}

/* Google's raw codes say nothing useful to the person staring at the screen. */
function explain(code) {
  switch (code) {
    case 'access_denied':
      return 'Google blocked this account. Add it as a Test user in Google Cloud Console ' +
             '(Google Auth Platform → Audience → Test users), then try again.';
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
        ? 'Sign-in failed (' + code + '). Check the client ID, the authorised origin, and that ' +
          'your account is listed as a Test user.'
        : 'Sign-in was cancelled';
  }
}

/* interactive=false tries to refresh silently once consent already exists */
function getToken(clientId, interactive, needBackup) {
  if (haveToken(needBackup)) return Promise.resolve(token.value);
  const scope = needBackup ? SCOPE_SYNC + ' ' + SCOPE_BACKUP : SCOPE_SYNC;
  return loadGis().then(() => new Promise((resolve, reject) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: scope,
      callback: resp => {
        if (resp && resp.access_token) {
          const granted = String(resp.scope || scope);
          if (needBackup && granted.indexOf('drive.file') === -1) {
            return reject(new Error('Google did not grant permission to write the backup file. ' +
              'Tick the Drive box on the consent screen and try again.'));
          }
          token = {
            value: resp.access_token,
            expiresAt: Date.now() + (resp.expires_in || 3600) * 1000,
            backup: granted.indexOf('drive.file') > -1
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

function findFile() {
  return api('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder' +
             '&fields=files(id,name,modifiedTime)&pageSize=10')
    .then(r => r.json())
    .then(j => (j.files || []).filter(f => f.name === FILENAME)[0] || null);
}

function createFile(json) {
  return api('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FILENAME, parents: ['appDataFolder'] })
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

/* ---------- the visible backup file ----------
   One file in your own Drive, replaced every time rather than piling up.
   With drive.file the app can only ever see files it created itself, so the
   search below cannot reach anything else you own. */
function findBackup() {
  return api('https://www.googleapis.com/drive/v3/files?q=' +
             encodeURIComponent("name='" + BACKUP_NAME + "' and trashed=false") +
             '&fields=files(id,name,modifiedTime)&pageSize=10')
    .then(r => r.json())
    .then(j => (j.files || [])[0] || null);
}

function createBackup(json) {
  return api('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: BACKUP_NAME, mimeType: 'application/json' })
  }).then(r => r.json()).then(meta => writeFile(meta.id, json).then(() => meta.id));
}

function saveBackup(clientId, stateObj, fileId, interactive) {
  const json = JSON.stringify(stateObj, null, 2);
  const orFind = () => findBackup().then(f => f
    ? writeFile(f.id, json).then(() => f.id)
    : createBackup(json));
  return getToken(clientId, !!interactive, true).then(() => {
    if (!fileId) return orFind();
    // the file may have been deleted from Drive by hand — fall back to making a new one
    return writeFile(fileId, json).then(() => fileId).catch(orFind);
  });
}

function loadBackup(clientId, fileId) {
  return getToken(clientId, false, true)
    .then(() => (fileId ? { id: fileId } : findBackup()))
    .then(f => {
      if (!f) throw new Error('No backup file in your Drive yet — tap “Back up now” first.');
      return readFile(f.id).then(data => ({ data: data, fileId: f.id }));
    });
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
function fetchRemote(clientId) {
  return getToken(clientId, false)
    .then(findFile)
    .then(f => {
      if (!f) return { remote: null, fileId: null, modifiedTime: null };
      return readFile(f.id).then(data => ({ remote: data, fileId: f.id, modifiedTime: f.modifiedTime }));
    });
}

function push(clientId, stateObj, fileId) {
  const json = JSON.stringify(stateObj);
  return getToken(clientId, false).then(() => {
    if (fileId) return writeFile(fileId, json).then(() => fileId);
    return findFile().then(f => f ? writeFile(f.id, json).then(() => f.id) : createFile(json));
  });
}

return {
  connect: connect,
  signOut: signOut,
  fetchRemote: fetchRemote,
  push: push,
  saveBackup: saveBackup,
  loadBackup: loadBackup,
  isSignedIn: haveToken
};
})();
