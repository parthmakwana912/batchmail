# BatchMail — Bulk Email Studio

Send personalized bulk email from your own Gmail account. Upload a CSV or Excel contact list, write one template with `{{placeholders}}`, preview it, and send now or schedule it for later.

**Live:** [batchmail-ten.vercel.app](https://batchmail-ten.vercel.app)

## Features

- Import contacts from `.csv`, `.xlsx`, or pasted text
- Rich-text or plain-text templates using `{{name}}`, `{{email}}`, or any CSV column
- Attachments, Reply-To, saved templates, and per-recipient preview
- Send now with a live delivery log, or schedule for later
- **Cloud Auto-Send** — scheduled campaigns keep sending even when your computer is off

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS · Firebase Auth · Cloud Firestore · Gmail API · Google Apps Script · Vercel

## Architecture

BatchMail is a static single-page app with **no backend server of its own**. Everything runs in the browser or in Google services owned by the user.

```mermaid
flowchart LR
    User((User)) --> App["BatchMail app<br/>(browser, hosted on Vercel)"]
    App -- "Google sign-in" --> Auth["Firebase Auth"]
    App -- "Send now" --> Gmail["Gmail API"]
    App -- "Sync settings & status" --> DB[("Cloud Firestore")]
    App -- "Schedule campaign" --> Relay["Apps Script relay<br/>(user's Google account)"]
    Relay -- "Send at scheduled time" --> Inbox["Recipients"]
    Gmail --> Inbox
```

- **Sign in:** Firebase Auth signs the user in with Google and grants send-only Gmail access.
- **Send now:** the browser fills in each email and sends it directly through the Gmail API.
- **Schedule:** the campaign is handed to a small Google Apps Script the user deploys in their own account, which sends it at the scheduled time.
- **Sync:** Firestore stores only the relay settings and campaign status so they show up on every device. Contacts and email content are never uploaded to a BatchMail server.

## Getting started

```bash
git clone https://github.com/parthmakwana912/batchmail.git
cd batchmail
npm install
npm run dev   # http://localhost:3000
```

Firebase is configured in `firebase-applet-config.json`. To use your own Firebase project, enable **Google** sign-in under Authentication, and add `localhost` and your deployed domain (e.g. `batchmail-ten.vercel.app`) under **Authentication > Settings > Authorized domains**.

## Deployment

Import the repo into [Vercel](https://vercel.com) — it is detected as a Vite app and deploys with no extra configuration.
