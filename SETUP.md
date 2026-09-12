# Connecting Google Drive

**You do not need this to use the app.** Everything works without it — your data is saved on your device, and **Setup → Backup (JSON)** downloads a file you can keep anywhere.

Connect Drive when you want one of these:

- the same data on your phone *and* your laptop, kept in step
- your data to survive clearing your browser, or losing the phone

It takes about fifteen minutes, once, and most of that is waiting on Google.

---

## What it actually does

The app keeps **one file in your own Google Drive**, called `kanakku-vazhakku.json`. You can open it, download it, or delete it like any file you own.

It asks for exactly one permission — **`drive.file`** — which lets an app touch only the files it created itself. It cannot see your photos, your documents, or anything else in your Drive.

There is still no server. The file is in **your** account, not mine. I cannot read it.

When two devices both have changes, the app **merges** them entry by entry rather than letting the newer device overwrite the older one. Add an expense on your phone and one on your laptop, and you end up with both.

---

## Why you have to do this yourself

Google requires every app to have its own identity — a *client ID*. You are creating one for your own copy, which is why it is your Drive the file lands in and why nobody else's app can touch it.

It is free, and nothing you create here costs money or expires.

---

## Step 1 — Create a Google project

1. Go to <https://console.cloud.google.com/> and sign in.
2. Top bar, project dropdown → **New Project**. Name it `Kanakku` → **Create**.
3. Wait until the top bar shows that project. **Everything after this has to happen inside it** — the wrong project is the second most common cause of failure.

## Step 2 — Turn on the Drive API

1. Left menu → **APIs & Services → Library**.
2. Search for **Google Drive API** → click it → **Enable**.

## Step 3 — The consent screen

Google has two versions of this page depending on how old the project is. Use whichever you see.

**New layout — "Google Auth Platform"** (most projects now)

1. Go to <https://console.cloud.google.com/auth/audience> — check the project name in the top bar first.
2. If it asks you to configure: app name `Kanakku`, your email as support contact, audience **External**, your email as developer contact → **Create**.
3. Leave publishing status as **Testing**.
4. Scroll to **Test users** → **+ Add users** → add **your own Gmail address**, and any other account that will use the app → **Save**.

**Old layout — "OAuth consent screen"**

1. **APIs & Services → OAuth consent screen**.
2. User type **External** → **Create**.
3. App name `Kanakku`, your email for support and developer contact → **Save and continue**.
4. **Scopes** → skip → **Save and continue**.
5. **Test users** → **+ Add users** → add every account that will sign in → **Save and continue**.

> ### This is the step that bites
>
> **Every Google account that signs in must be on the Test users list — including your own.** Miss it and you get *"Access blocked: … has not completed the Google verification process"* / *"Error 403: access_denied"*.
>
> Leave it in **Testing**. It never needs Google's verification review for your own use.

## Step 4 — Create the client ID

1. **APIs & Services → Credentials → + Create credentials → OAuth client ID**.
2. Application type: **Web application**. Name: `Kanakku web`.
3. Under **Authorised JavaScript origins** → **+ Add URI** → paste the exact address you open the app at:

   ```
   https://gokulkrish1997.github.io
   ```

   - **no trailing slash**
   - **no path** — just the `https://host` part
   - `https://`, not `http://`

   If you are running your own copy locally, add `http://localhost:8899` too.
4. **Create**, then copy the **Client ID**. It ends in `.apps.googleusercontent.com`.

## Step 5 — Paste it into the app

1. Open the app → **Setup → Google Drive sync** → paste the client ID → **Save client ID**.
2. Tap **Sync now**. A Google popup appears — choose your account.
3. You will see **"Google hasn't verified this app"**. That is expected: it is *your* app, in testing, and Google has not reviewed it because it does not need to. Click **Advanced → Go to Kanakku (unsafe) → Continue**.
4. You should get a confirmation, and `kanakku-vazhakku.json` now exists in your Drive.

## Step 6 — Your other devices

On the second device: **Setup → Google Drive sync** → paste the **same client ID** → **Sync now** → sign in with the **same Google account**.

**Do not retype the client ID by hand.** It is about seventy characters and one wrong character gives *"The OAuth client was not found. Error 401: invalid_client"*.

The easy way to move it:

1. On the first device: **Setup → Backup (JSON)**.
2. Send the file to the other device. **Google Drive is the reliable route** — WhatsApp and some mail apps rename or wrap `.json` attachments. Save it to the device's own storage (Downloads) first.
3. On the second device: **Setup → Restore** → pick the file from **Downloads**, not from inside the chat app.
4. The client ID comes across with it, already correct. Then **Sync now**.

**Test it:** add an expense on one device → **Sync now**. On the other → **Sync now**. It should appear.

---

## When sign-in fails

| What you see | What is actually wrong | Fix |
|---|---|---|
| `access_denied` — "has not completed the Google verification process" | The **account** is not on the Test users list | Add it at <https://console.cloud.google.com/auth/audience> → **Test users**. Check the project name in the top bar matches |
| `invalid_client` — "The OAuth client was not found" | The **ID** is wrong — characters lost in a paste, or the client was deleted | **Setup → Change ID** and re-paste from **Credentials**. Use the backup-file route rather than typing on a phone |
| `redirect_uri_mismatch` / `origin_mismatch` | The **URL** is not an authorised origin | Add the exact address under **Credentials → your client → Authorised JavaScript origins**, with no trailing slash |
| `unauthorized_client` | Same as above | Same as above |
| Popup closes instantly | The browser blocked it | Allow popups for the site, then retry |
| Worked yesterday, asks again today | Testing-mode sign-ins are short-lived | Sign in again. Nothing is lost |

**How to tell them apart:** `access_denied` means the *account* is wrong. `invalid_client` means the *ID* is wrong. `origin_mismatch` means the *URL* is wrong. The app names which one it got instead of making you guess.

The Setup screen prints the tail of the client ID it is using. If two devices disagree, that is your bug.

---

## Turning it off

**Setup → forget this ID** removes the client ID and signs out. Your data stays on the device, and the file stays in your Drive until you delete it yourself.

Deleting `kanakku-vazhakku.json` from Drive is safe — the app makes a new one on the next sync. But it is your only copy in the cloud, so take a **Backup (JSON)** first if it matters.
