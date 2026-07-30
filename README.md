# Aim Reader Learning Tracker

## Project Identity

- Project: Aim Reader Learning Tracker
- Version: V1.3.6.2 Stable
- Type: Microsoft Edge / Google Chrome Manifest V3 extension
- Supported sites:
  - `aim-read.top`
  - `www.aim-read.top`

## What It Does

Aim Reader Learning Tracker is a local-first browser extension for recording and
reviewing learning activity while using supported AIM Reader pages.

The current source provides:

- Word and expression capture from supported AIM Reader pages.
- Manual Add when page selection is unavailable or unsuitable.
- A review queue scheduled across D0, D1, D3, D7, and D14 stages.
- Reading history with reading-progress and reading-duration records.
- Locally calculated views for saved words, word exposure, unique exposure,
  due and completed reviews, overdue items, learning minutes, and related daily
  progress.
- Friends learning-session tracking by show, season, episode, round, subtitle
  mode, date, time, duration, and notes.
- Local browser storage for learning records and extension settings.

The current version does not provide an account login, cloud synchronization,
cross-device synchronization, AI analysis, or a remote learning-record
database.

## Privacy and Local Data

- Learning records and extension settings are stored locally through
  `chrome.storage.local`.
- The current extension has no real account system and no cloud-sync service.
- The audited runtime code contains no telemetry or third-party analytics
  service.
- The audited runtime code contains no `fetch`, XHR, or WebSocket request and
  no remotely hosted executable script.
- The public source repository contains no browser profile, exported learning
  records, test dataset, account credential, or extension-signing key.
- Optional diagnostic logging is disabled in the public release configuration.
- Uninstalling the extension, deleting it, or clearing its browser extension
  data may remove locally stored records.
- Preserve any data you need before deleting or reinstalling the extension.

Local storage reduces external data exposure, but it does not guarantee that
data can never be lost.

## Installation

### Microsoft Edge

1. Download and extract the publication ZIP.
2. Open `edge://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted folder that directly contains `manifest.json`.

### Google Chrome

1. Download and extract the publication ZIP.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted folder that directly contains `manifest.json`.

Do not load the ZIP itself, and do not select an outer folder that does not
directly contain `manifest.json`. Loading the unpacked extension again can
create a different local extension identity. The publication package does not
include a private extension-signing key. To protect existing local data, do not
casually delete and re-add an extension installation that is already in use.

## Permissions

The current Manifest declares these extension permissions:

- `activeTab`: accesses the current tab after a user action so the extension
  can work with the supported page.
- `alarms`: schedules periodic checks for review reminders.
- `contextMenus`: provides a selection-based action for saving a word or
  expression.
- `notifications`: shows review reminders.
- `scripting`: runs packaged extension logic in the active supported tab when
  needed.
- `storage`: saves learning records and settings in local browser extension
  storage.

Host access is limited to `aim-read.top` and `www.aim-read.top`. V1.3.6.2
currently permits both HTTP and HTTPS variants of those hosts, and its content
script currently uses `all_frames: true`. These are known permission
characteristics of this version. Permission tightening belongs in a separately
versioned security-hardening release with browser regression testing; this
publication-preparation phase does not change them.

## Limitations

- The extension depends on the current structure of AIM Reader pages.
- AIM Reader DOM changes may affect word capture, progress tracking, or other
  in-page features.
- Publishing source code on GitHub is not the same as distribution through the
  Chrome Web Store or Microsoft Edge Add-ons.
- This publication preparation validates source identity, dependency closure,
  documentation, packaging, and privacy boundaries.
- It does not rerun live browser runtime tests or validate the latest AIM
  Reader DOM.
- Cloud synchronization is not provided.
- Automatic cross-browser data migration is not provided.

## Development and Contributions

The project uses a local-first data model. Changes should preserve existing
storage keys and the readability of previously stored data. Prefer small,
backward-compatible changes and test them against supported browser behavior.
Future problems and proposals may be reported through GitHub Issues after an
issue tracker is available.

## Audio Diagnostic Documentation

- [Pre-implementation audit](docs/audits/AUDIO_SHARPNESS_PRE_IMPLEMENTATION_AUDIT.md)
- [Runtime blocker report](docs/audits/AUDIO_SHARPNESS_RUNTIME_BLOCKER_REPORT.md)
- [Windows/Chrome runtime protocol](docs/testing/AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md)
- [Runtime evidence template](docs/testing/AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md)
- [Implementation authorization gate](docs/decisions/AUDIO_SHARPNESS_IMPLEMENTATION_GATE.md)

## License

MIT License — see [LICENSE](LICENSE).

## Disclaimer

This project is an independent tool. It does not represent AIM Reader,
Microsoft, or Google, and it does not imply official cooperation,
authorization, endorsement, or certification by any of them.
