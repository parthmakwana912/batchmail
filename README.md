# BatchMail — Bulk Email Studio

Send personalized bulk email **from your own Gmail account**. Upload a CSV or Excel contact list, write one template with `{{placeholders}}`, preview every message, and send — immediately, on a schedule from the browser, or on a schedule from Google's cloud while your computer is off.

**Live:** [batchmail-ten.vercel.app](https://batchmail-ten.vercel.app)

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [How the backend works](#how-the-backend-works)
  - [1. Authentication (Firebase + Google OAuth)](#1-authentication-firebase--google-oauth)
  - [2. Sending now (Gmail REST API)](#2-sending-now-gmail-rest-api)
  - [3. Scheduled sending — browser mode](#3-scheduled-sending--browser-mode)
  - [4. Scheduled sending — Cloud Auto-Send (Apps Script relay)](#4-scheduled-sending--cloud-auto-send-apps-script-relay)
  - [5. Cross-device sync (Cloud Firestore)](#5-cross-device-sync-cloud-firestore)
- [Data storage map](#data-storage-map)
- [Security model](#security-model)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Firebase setup](#firebase-setup)
- [Deployment (Vercel)](#deployment-vercel)
- [Limits](#limits)
- [Troubleshooting](#troubleshooting)

---

## Features

- **Recipients** — import `.csv`, `.xlsx`, or pasted text; pick a sheet in multi-sheet workbooks; auto-detects the name and email columns; validates every address; select or deselect rows.
- **Compose** — rich-text or plain-text editor with `{{name}}`, `{{first_name}}`, `{{email}}`, and **any CSV column** as a placeholder (`{{company}}`, `{{role}}` …). Reply-To, fallback name, and attachments up to 15 MB.
- **Templates** — starter templates plus your own saved templates.
- **Send** — per-recipient preview, MIME **dry run** validation, configurable delay between sends, live delivery log, stop and retry failed sends, and a CSV delivery report export.
- **Scheduling** — schedule a campaign for later, in either:
  - **Browser mode** — the open tab sends at the scheduled time.
  - **Cloud Auto-Send** — a personal Google Apps Script relay sends it from Google's servers, so the computer can be off.
- **Quota awareness** — tracks sends in the last 24 hours against Gmail's daily limits (500 personal / 2,000 Workspace).
- Light and dark themes.

## Tech stack

| Layer | Technology |
| :--- | :--- |
| UI | React 19, TypeScript, Tailwind CSS v4, Motion, Phosphor and Lucide icons |
| Build | Vite 8 |
| Auth | Firebase Authentication (Google provider, `gmail.send` scope) |
| Database | Cloud Firestore (per-user, cross-device sync only) |
| Email delivery | Gmail REST API (`users.messages.send`) from the browser |
| Scheduled delivery | Google Apps Script Web App deployed in the **user's own** Google account (`MailApp`, time-based triggers, Drive `drive.file`) |
| Spreadsheet parsing | Custom CSV parser + `fflate`-based XLSX reader |
| Hosting | Vercel (static site) |

---

## Architecture

BatchMail has **no server of its own**. The Vite build is a static single-page app; every privileged action runs either in the user's browser with the user's own Google token, or inside an Apps Script project the user owns. Firebase only handles sign-in and a small amount of synced metadata.

```mermaid
flowchart LR
    subgraph Browser["User's browser (React SPA on Vercel)"]
        UI["UI: Recipients / Compose / Templates / Send"]
        LIB["src/lib: csv, template, html, gmail, schedule"]
        LS[("localStorage<br/>templates, theme,<br/>browser schedules,<br/>24h send counter")]
        MEM[("In-memory only<br/>Gmail OAuth access token")]
    end

    subgraph Firebase["Firebase project"]
        AUTH["Firebase Auth<br/>(Google sign-in)"]
        FS[("Cloud Firestore<br/>/users/{uid}/...")]
    end

    subgraph Google["Google APIs"]
        GMAIL["Gmail API<br/>messages.send"]
    end

    subgraph UserCloud["User's own Google account"]
        GAS["Apps Script Web App<br/>(Cloud Auto-Send relay)"]
        PROPS[("Script Properties<br/>job metadata")]
        DRIVE[("Drive: BatchMail Cloud Queue<br/>batchmail-*.json")]
        TRIG["Time-based trigger"]
        MAILAPP["MailApp.sendEmail"]
    end

    UI --> LIB
    LIB <--> LS
    UI -- "signInWithPopup + gmail.send scope" --> AUTH
    AUTH -- "Google access token" --> MEM
    MEM -- "Bearer token" --> GMAIL
    UI <-- "relay config + campaign metadata" --> FS
    UI -- "POST {action, secret}" --> GAS
    GAS <--> PROPS
    GAS <--> DRIVE
    GAS --> TRIG
    TRIG --> GAS
    GAS --> MAILAPP
```

### Request lifecycle at a glance

1. **Sign in** — Firebase Auth opens the Google popup and requests the `gmail.send` scope. The returned Google OAuth access token is kept **in memory only**.
2. **Build** — the browser parses contacts, renders the template per recipient, sanitizes HTML, and builds an RFC 2822 MIME message.
3. **Deliver** — either:
   - the browser calls the Gmail API directly with the access token, or
   - the browser hands a pre-rendered batch to the user's Apps Script relay, which sends it later with `MailApp`.
4. **Sync** — Cloud Auto-Send relay settings and compact campaign status are mirrored to Firestore so another device signed into the same Google account sees the same queue.

---

## How the backend works

The "backend" is made up of three Google-hosted pieces: **Firebase Auth**, **Cloud Firestore**, and a **per-user Google Apps Script relay**. There is no custom API server.

### 1. Authentication (Firebase + Google OAuth)

`src/lib/firebase.ts`, `src/lib/auth.ts`

```mermaid
sequenceDiagram
    participant U as User
    participant App as BatchMail SPA
    participant FA as Firebase Auth
    participant G as Google OAuth

    U->>App: Click "Sign in with Google"
    App->>FA: signInWithPopup(GoogleAuthProvider + gmail.send, prompt=select_account)
    FA->>G: OAuth consent
    G-->>FA: ID token + Google access token
    FA-->>App: UserCredential
    App->>App: GoogleAuthProvider.credentialFromResult() -> accessToken
    App->>App: Cache token in a module variable (never persisted)
```

- Firebase is initialized from `firebase-applet-config.json`, using a **named Firestore database** (`firestoreDatabaseId`).
- The only Google API scope requested is `https://www.googleapis.com/auth/gmail.send` (send-only; it cannot read the mailbox).
- The access token lives in a module-level variable. It is **not** written to `localStorage` or `sessionStorage`, so after a page reload the Firebase session is still restored, but the app asks the user to sign in again before it can send.
- Common Firebase errors (`auth/unauthorized-domain`, `auth/popup-blocked`, `auth/operation-not-allowed`, `auth/network-request-failed`) are turned into actionable messages. A closed popup is treated as a cancel, not an error.

### 2. Sending now (Gmail REST API)

`src/lib/gmail.ts`, `src/lib/template.ts`, `src/lib/html.ts`, send loop in `src/App.tsx`

For each selected, valid recipient:

1. **Render** — `renderTemplateString()` replaces `{{ token }}` placeholders. Built-in tokens are `name`, `full_name`, `first_name`, `last_name`, and `email`, plus every CSV column (normalized to `snake_case`). In HTML mode, substituted values are HTML-escaped. Unresolved tokens are reported in the preview.
2. **Sanitize** — HTML bodies pass through an allowlist sanitizer (`sanitizeEmailHtml`) that strips scripts, event handlers, unsafe URLs, and dangerous CSS.
3. **Build MIME** — `buildRawMimeMessage()` creates the RFC 2822 message:
   - `From`, `To`, optional `Reply-To`, and `Subject` headers, with CR/LF stripped to block header injection and non-ASCII encoded as `=?UTF-8?B?…?=`.
   - Base64 body (`text/plain` or `text/html`).
   - `multipart/mixed` with one part per attachment when files are attached.
4. **Send** — the message is base64url-encoded and `POST`ed to `https://gmail.googleapis.com/gmail/v1/users/me/messages/send` with `Authorization: Bearer <accessToken>`.
5. **Pace and log** — the loop waits `delayMs` (default 1.5 s) between messages and updates the delivery log (`pending → sending → sent | failed | skipped`).

Errors are wrapped in `GmailApiError`:

| Condition | Behavior |
| :--- | :--- |
| HTTP 401 (token expired) | Stop the batch, clear the token, ask the user to sign in again, then "Retry failed" |
| HTTP 429 or 403 rate/quota reason | Pause the rest of the batch to protect the account |
| Other errors | Mark that recipient as failed and continue |

**Dry run** — `validateMimeDryRun()` builds every message without sending it and checks the recipient and Reply-To addresses, empty subject or body, attachment size, malformed headers, and total payload size (24 MB safe limit, below Gmail's 25 MB cap).

### 3. Scheduled sending — browser mode

`src/lib/schedule.ts`, scheduler effects in `src/App.tsx`

- The campaign snapshot (rendered settings, recipients, attachments, delay) is saved to `localStorage` under `dispatch_scheduled_campaigns_v1`.
- A 1-second ticker checks whether the next campaign is due and, if nothing else is sending, runs the same Gmail send loop as above.
- A `beforeunload` warning is shown while a browser-mode campaign is armed, because **the tab must stay open** and the user must be signed in.
- If the scheduled time passes while the tab is closed, the campaign is marked `missed`. If the token is gone at dispatch time, it is marked `auth-required`. An outcome dialog is shown on the next sign-in.

### 4. Scheduled sending — Cloud Auto-Send (Apps Script relay)

`src/lib/cloudScheduler.ts`, `src/components/CloudSchedulerModal.tsx`

Cloud Auto-Send lets campaigns go out while the computer is off, **without BatchMail running any servers or holding long-lived credentials**. The user deploys a small Apps Script Web App into their own Google account; BatchMail generates its code.

#### One-time setup

1. BatchMail generates a random **shared secret** (16–128 chars) and embeds it in a generated `Code.gs`.
2. BatchMail also generates a locked `appsscript.json` manifest with the minimum scopes:
   - `script.send_mail` — send-only `MailApp` (cannot read the inbox)
   - `script.scriptapp` — create time-based triggers
   - `script.external_request` — call the Drive REST API
   - `drive.file` — access **only** files this script creates
   - `userinfo.email` — report which account is connected
3. The user pastes both files at [script.google.com](https://script.google.com) and deploys a **Web app** with *Execute as: Me* and *Who has access: Anyone*.
4. The user pastes the `/exec` URL into BatchMail, which sends a `ping`. On success, the URL + secret are saved to Firestore for that account.

#### Relay API

Every call is a `POST` with `Content-Type: text/plain` (which avoids a CORS preflight) and a JSON body `{ action, secret, ... }`. The relay checks the secret with a constant-time comparison before doing anything.

| Action | Purpose |
| :--- | :--- |
| `ping` | Verify the deployment; return the connected email and remaining `MailApp` quota |
| `schedule` | Accept a job (up to 500 pre-rendered messages, up to 15 attachments), write its payload to Drive, store its metadata, and (re)arm the trigger |
| `reschedule` | Change the time of a job that has not completed |
| `cancel` | Delete the job's Drive file and metadata |
| `sendNow` | Make the job due immediately and dispatch it |
| `status` | Return all job metadata plus the remaining quota |

#### Dispatch flow

```mermaid
sequenceDiagram
    participant App as BatchMail SPA
    participant GAS as Apps Script doPost
    participant Drive as Drive (drive.file)
    participant Props as Script Properties
    participant Trig as Time trigger
    participant Mail as MailApp

    App->>GAS: schedule {secret, job: messages[], attachments[], scheduledAt}
    GAS->>Drive: create batchmail-<id>.json in "BatchMail Cloud Queue"
    GAS->>Props: bm_job_<id> = {status: scheduled, cursor: 0, fileId}
    GAS->>Trig: syncTriggers_() -> one trigger at the earliest due time
    Note over Trig: ...computer can be off...
    Trig->>GAS: dispatchBatchMailQueue()
    GAS->>GAS: LockService script lock
    GAS->>Drive: read payload
    loop each message from cursor
        GAS->>Mail: sendEmail(to, subject, text, {htmlBody, replyTo, name, attachments})
        GAS->>Props: update sentCount / failedCount / cursor
    end
    alt time budget (~4m20s) reached
        GAS->>Props: status = dispatching, save cursor
        GAS->>Trig: re-arm in ~65s to resume
    else finished
        GAS->>Props: status = completed
        GAS->>Drive: delete payload file
    end
    App->>GAS: status (every 30s while a job is due)
    GAS-->>App: jobs[], remainingQuota
    App->>App: mirror status to Firestore
```

Key design points:

- **Messages are pre-rendered in the browser**, so the relay never needs the CSV or template logic; it only sends what it was given.
- **Resumable batches** — Apps Script runs are capped at 6 minutes, so the dispatcher stops after about 4m20s, saves a `cursor`, and schedules itself to continue.
- **A single trigger** — `syncTriggers_()` always removes old triggers and creates one trigger for the next due job, keeping well under Apps Script's trigger limits.
- **Concurrency safety** — `LockService.getScriptLock()` prevents two dispatches from running at once.
- **Bounded pacing** — the delay between messages is clamped to 250 ms – 5 s.

### 5. Cross-device sync (Cloud Firestore)

`src/lib/firestoreSync.ts`, `firestore.rules`, `firebase-blueprint.json`, `security_spec.md`

Firestore stores only two kinds of private, per-user documents:

```
users/{uid}/
├── settings/cloudScheduler           # CloudSchedulerSettings
│     ownerId, webAppUrl, secret, connectedEmail,
│     remainingQuota, connectedAt, lastSyncedAt, createdAt, updatedAt
└── scheduledCampaigns/{campaignId}   # ScheduledCampaignRecord (compact)
      id, ownerId, senderEmail, subject, scheduledAt, createdAtMs,
      recipientCount, attachmentCount, dispatchMode: "cloud",
      status, statusNote, sentCount, failedCount, completedAt,
      lastError, outcomeNotified, createdAt, updatedAt
```

- Signing into the same Google account on a new device loads the relay config, so the user does **not** have to set up Apps Script again.
- Campaign records are **metadata only**: no bodies, recipient lists, or attachments. The full payload lives only in the user's own Drive until it is sent.
- Every write is clamped and validated on the client and validated again by the security rules.

---

## Data storage map

| Data | Where | Why |
| :--- | :--- | :--- |
| Gmail OAuth access token | Browser memory only | Never persisted; it is lost on reload |
| Contacts, draft, attachments | React state (browser memory) | Never leaves the browser except as sent email |
| Saved templates | `localStorage` `dispatch_saved_templates_v1` | Local convenience |
| Browser-mode scheduled campaigns | `localStorage` `dispatch_scheduled_campaigns_v1` | The open tab sends them |
| 24h send counter | `localStorage` `dispatch_send_timestamps_v1` | Daily-limit warnings |
| Theme | `localStorage` `dispatch_theme_v1` | UI preference |
| Cloud relay URL + secret | Firestore `users/{uid}/settings/cloudScheduler` | Reuse on other devices |
| Cloud campaign status | Firestore `users/{uid}/scheduledCampaigns/{id}` | Same queue on every device |
| Cloud campaign payload | User's Google Drive (`drive.file`) | Read by the relay at send time, deleted after |
| Cloud job metadata | Apps Script Script Properties | The relay's own queue state |

---

## Security model

- **Least-privilege OAuth** — the browser only requests `gmail.send`. The relay's manifest is locked to send-only mail and per-file Drive access.
- **No BatchMail server** — mail goes directly from the user's browser or the user's own Apps Script to Google. Contact lists are never uploaded to a BatchMail backend.
- **Firestore rules** (`firestore.rules`):
  - Access is denied unless `request.auth != null` **and** `email_verified == true`.
  - A user can only access `/users/{request.auth.uid}/...`, and `ownerId` must match.
  - The only allowed settings document ID is `cloudScheduler`.
  - Schemas are strict: `webAppUrl` must match `^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$`, the `secret` must be 16–128 chars, every string has a size bound, and numbers have min/max bounds.
  - `ownerId` and `createdAt` cannot be changed after creation, and `updatedAt == request.time` on every write.
  - Completed campaigns are locked; only `outcomeNotified` can change, from `false` to `true`.
  - Every other path is denied by default.
  - Test cases for these rules are listed in `firestore.rules.test.ts`. See `security_spec.md` for the full access matrix.
- **Relay authentication** — a per-account shared secret, checked with a constant-time comparison. Job IDs, message counts, attachment counts, and recipient addresses are validated inside the relay.
- **Email safety** — header values are stripped of CR/LF, HTML is sanitized with an allowlist, placeholder values are escaped in HTML mode, and MIME types and filenames are sanitized.

---

## Project structure

```
.
├── index.html
├── vite.config.ts
├── firebase-applet-config.json   # Firebase web config (public client identifiers)
├── firestore.rules               # Firestore security rules
├── firestore.rules.test.ts       # Allow/deny test matrix for the rules
├── firebase-blueprint.json       # Firestore entity schemas
├── security_spec.md              # Access matrix and invariants
└── src/
    ├── main.tsx                  # React entry
    ├── App.tsx                   # App shell, state, send loop, schedulers
    ├── types.ts                  # Shared domain types
    ├── lib/
    │   ├── firebase.ts           # Firebase app, Auth, Firestore, error helper
    │   ├── auth.ts               # Google sign-in, in-memory token
    │   ├── gmail.ts              # MIME builder, dry run, Gmail send, quotas
    │   ├── csv.ts                # CSV/XLSX parsing, column detection, validation, reports
    │   ├── template.ts           # {{placeholder}} rendering, starter templates
    │   ├── html.ts               # HTML sanitizer and text helpers
    │   ├── schedule.ts           # Date/time helpers, browser-mode persistence
    │   ├── cloudScheduler.ts     # Relay client and generated Code.gs / appsscript.json
    │   └── firestoreSync.ts      # Firestore read/write for relay config and campaigns
    └── components/
        ├── RecipientsView.tsx    # Import, map, and validate contacts
        ├── ComposeView.tsx       # Subject/body, placeholders, attachments
        ├── RichEmailEditor.tsx   # Rich-text editor
        ├── TemplatesView.tsx     # Starter and saved templates
        ├── SendView.tsx          # Preview, dry run, send, log, schedule queue
        ├── ConfirmSendModal.tsx
        ├── CloudSchedulerModal.tsx
        ├── ScheduleOutcomeModal.tsx
        ├── GoogleSignInButton.tsx
        ├── SanitizedHtmlPreview.tsx
        ├── TimeComboInput.tsx
        ├── HeaderMailFlight.tsx
        ├── MotionPrimitives.tsx
        └── ErrorBoundary.tsx
```

---

## Getting started

**Requirements:** Node.js 20+ (or Bun) and a Firebase project with Google sign-in enabled.

```bash
git clone https://github.com/parthmakwana912/batchmail.git
cd batchmail
bun install          # or: npm install
bun run dev          # or: npm run dev  ->  http://localhost:3000
```

| Script | Description |
| :--- | :--- |
| `dev` | Start the Vite dev server on port 3000 |
| `build` | Production build to `dist/` |
| `preview` | Serve the production build locally |
| `lint` | Type-check with `tsc --noEmit` |

No environment variables are needed to run the app. Firebase is configured through `firebase-applet-config.json`.

## Firebase setup

To use your own Firebase project:

1. **Create a project** at [console.firebase.google.com](https://console.firebase.google.com) and add a **Web app**.
2. Replace the values in `firebase-applet-config.json` with your app's config (`apiKey`, `authDomain`, `projectId`, `appId`, `storageBucket`, `messagingSenderId`) and set `firestoreDatabaseId` to your Firestore database ID (use `(default)` for the default database).
3. **Authentication → Sign-in method** → enable **Google**.
4. **Authentication → Settings → Authorized domains** → add each domain the app runs on:
   - `localhost`
   - `batchmail-ten.vercel.app`
   - any custom domain or preview domain you use

   If a domain is missing, sign-in fails with `auth/unauthorized-domain`.
5. **Google Cloud Console → APIs & Services**, for the same project:
   - Enable the **Gmail API**.
   - On the **OAuth consent screen**, add the `.../auth/gmail.send` scope. While the app is in *Testing*, add your Google accounts as **test users**.
6. **Firestore** → create the database, then publish the contents of `firestore.rules` from the **Rules** tab in the console. To use the Firebase CLI instead, run `firebase init firestore` to create a `firebase.json` (the repo doesn't include one), then run `firebase deploy --only firestore:rules`.

> The Firebase web config is a set of public client identifiers, not secrets. Access is protected by Authorized domains and `firestore.rules`.

## Deployment (Vercel)

The app is a static Vite build:

- **Framework preset:** Vite
- **Build command:** `vite build` (`npm run build`)
- **Output directory:** `dist`

After the first deploy, add the production domain (and any custom domains) to Firebase **Authorized domains**.

---

## Limits

| Limit | Value |
| :--- | :--- |
| Gmail daily sends (personal `@gmail.com`) | ~500 / 24h |
| Gmail daily sends (Google Workspace) | ~2,000 / 24h |
| Attachments per message (total) | 15 MB (about 20 MB after base64) |
| Encoded message payload | 24 MB safe limit (Gmail cap is 25 MB) |
| Cloud Auto-Send messages per job | 500 |
| Cloud Auto-Send attachments per job | 15 |
| Cloud Auto-Send daily quota | `MailApp.getRemainingDailyQuota()` for the account |

## Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| "Google sign-in is not enabled for <domain>" | Add the domain under Firebase → Authentication → Settings → Authorized domains |
| Popup blocked | Allow popups for the site |
| "Google sign-in is disabled for this Firebase project" | Enable the Google provider under Authentication → Sign-in method |
| Token expired mid-send | Sign in again and use **Retry failed** |
| Gmail rate limit | The batch pauses automatically; wait, then retry |
| Apps Script returns a login page | Redeploy with *Execute as: Me* and *Who has access: Anyone* as a **new version** |
| "Invalid security token" from the relay | Copy `Code.gs` from BatchMail again (the secret changed) and deploy a new version |
| Browser-mode campaign marked *missed* | The tab was closed at the scheduled time; use Cloud Auto-Send to send while offline |
