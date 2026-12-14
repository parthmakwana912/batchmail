# BatchMail Firestore Security Specification

## Overview
BatchMail uses Cloud Firestore solely to synchronize two strictly private, per-account resources across devices for an authenticated Google user:
1. `/users/{userId}/settings/cloudScheduler` (`CloudSchedulerSettings`): Stores the user's personal Google Apps Script Web App URL, relay secret, and quota metadata so signing into the same Google account on a new device reuses the existing relay without re-running setup.
2. `/users/{userId}/scheduledCampaigns/{campaignId}` (`ScheduledCampaignRecord`): Stores compact metadata for Cloud Auto-Send scheduled campaigns (no attachments or large email bodies) so the Scheduled Queue and login outcome popups stay synchronized across devices.

## Roles & Trust Boundaries
- **Unauthenticated user (`request.auth == null`)**: Denied all reads and writes everywhere.
- **Authenticated user (`request.auth != null && request.auth.token.email_verified == true`)**: May only read/write documents inside `/users/{request.auth.uid}/...` where `ownerId == request.auth.uid`.
- **Cross-account isolation**: Account A can never read, list, create, update, or delete any document under `/users/{AccountB}/...`.
- **No public collections**: All unmatched paths are explicitly denied by a default-deny rule.

## Collection Access Matrix

| Path | get | list | create | update | delete |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/users/{userId}/settings/{settingId}` | Owner (`userId == auth.uid`) & `settingId == 'cloudScheduler'` | Denied | Owner & `settingId == 'cloudScheduler'` & strict schema + `request.time` | Owner & `settingId == 'cloudScheduler'` & immutable `ownerId`/`createdAt` + allowlisted action fields | Owner & `settingId == 'cloudScheduler'` |
| `/users/{userId}/scheduledCampaigns/{campaignId}` | Owner & `resource.data.ownerId == auth.uid` | Owner & `resource.data.ownerId == auth.uid` | Owner & valid ID & strict schema + `request.time` | Owner & immutable fields & explicit action (reschedule, status sync before completion, or `outcomeNotified: false -> true`) | Owner & `resource.data.ownerId == auth.uid` |
| `/{document=**}` | Denied | Denied | Denied | Denied | Denied |

## Invariants
- `webAppUrl` must match `^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$`.
- `secret` must be 16–128 characters.
- All string fields enforce explicit `.size()` bounds; numeric counts enforce min/max bounds.
- `ownerId` and `createdAt` are immutable once written; `updatedAt == request.time` on every write.
- Completed `ScheduledCampaignRecord` documents are locked from status/schedule/count modification; only `outcomeNotified` may transition from `false` to `true`.
