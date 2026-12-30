# Aim Reader Learning Tracker

## Project Identity

- Project: Aim Reader Learning Tracker
- Version: V1.3.6.3 Stable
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

## Existing installations and backups

This is an independent local release candidate. Keep the installed directory
and extension ID. Do not install a second copy in your everyday browser.
The instructions below for loading unpacked apply to a fresh test profile.

On a supported page open Learning Panel, Today, Today details, Export JSON.
The extension popup also offers Advanced, Export JSON. Verify the downloaded
file using Check backup. Select only your own files. The checker runs in the
extension page. Previewing a file does not restore it. A second explicit action
can restore only to an empty destination with no learning store, recovery
journal or settings. No overwrite or merge is supported. Keep the original
file if validation fails. Do not clear a store to make it eligible.

Full JSON v4 contains profiles, words, reading, Friends, review tasks and daily
statistics. The full export adds focus and recall preferences and a SHA-256 checksum for
accidental changes. A checksum does not establish authorship. A structurally
valid V1.3.6.2 full export can be checked without these additions. An old file
cannot establish that nothing was omitted. Missing physical IDs, unresolved
task relationships, partial files, today's subset and CSV are ineligible.
The operation starts fresh commit metadata and does not restore reminder
history or a write journal. It preserves record IDs and review dates.

## Reader and review behavior

Reader has no confirmed protocol tying a rendered paragraph or percentage
to a particular article version. Selection, Word Picker and the context menu
open a draft. Check the text, correct it if necessary and explicitly save.
Link and title are optional for words. The same sentence on different
explicit URLs and a sentence without a link can be saved separately.

Open Reading, enter a title, total word count and progress from 0 to 100.
Enter minutes or leave that field blank for an estimate. A link is optional.
Use this URL copies the current page path on request. Verify the link before
saving. A daily-feed ID can be extracted from the link you submit. Neither
the title nor the percentage on screen proves ownership. A separate save in
another window creates another session. For the same confirmed source, the
writer calculates new progress from previously saved sessions. Verify that
the path and article ID match, including case.

Reading drafts are kept by page URL and a separate word draft is kept in
the open page. Closing the panel preserves these drafts. A page reload,
leaving the document or closing its tab can lose unsaved edits. Save or
copy drafts first. Refresh old pages after an extension or library change.

A graded card must still match the card you saw. Each new review cycle
starts at its D0 task. Successors record the cycle, anchor and immediate
predecessor. Check and restore replay prior task order per profile and
word. A grade also checks the affected history. Contradictory or ambiguous
histories are blocked. A new encounter can replace the last capture time.
Before it does, the tracker records the verified cycle identity on legacy
Again roots. Existing dates, task IDs and scores remain unchanged. Keep
the original export unchanged for recovery.

Writes are bound to the library and active profile. A request ID can replay
only a matching request. A restored library receives a fresh generation.
The journal retains 32 recent results and compact receipts for older
operations. An interrupted save cannot execute by itself when Chrome
restarts. A verified commit remains successful if only receipt storage
fails. An unresolved write should be checked in the original version
before upgrading. Check history before repeating an uncertain manual save.

## Installation in a fresh profile

### Microsoft Edge

1. Extract the release ZIP.
2. Open `edge://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted folder that directly contains `manifest.json`.

### Google Chrome

1. Extract the release ZIP.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted folder that directly contains `manifest.json`.

Do not load the ZIP itself, and do not select an outer folder that does not
directly contain `manifest.json`. Loading the unpacked extension again can
create a different local extension identity. The release package does not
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

Host access is limited to `aim-read.top` and `www.aim-read.top`. V1.3.6.3
currently permits both HTTP and HTTPS variants of those hosts, and its content
script currently uses `all_frames: true`. These are known permission
characteristics of this version. Permission tightening belongs in a separately
versioned security-hardening release with browser regression testing; this
publication-preparation phase does not change them.

## Limitations

- Automatic article attribution and progress capture are disabled. User-entered
  links and text are not verified by the site. Check them before saving.
- Site changes may affect text selection and the panel. Standalone PWA zoom
  and the site's lookup interactions require separate testing.
- Local storage is finite. Retired receipts alone used about 222–278 bytes
  per action in synthetic JSON samples. Export regularly. A failed write
  can require inspection before further work.
- Speech requires a suitable local English voice. No remote fallback is used.
- Legacy backups must contain enough history to establish one valid chain.
  There is no automatic repair or merge with an existing library.

## Development and Contributions

The project uses a local-first data model. Changes should preserve existing
storage keys and the readability of previously stored data. Prefer small,
backward-compatible changes and test them against supported browser behavior.
Future problems and proposals may be reported through GitHub Issues after an
issue tracker is available.

## License

MIT License — see [LICENSE](LICENSE).

## Disclaimer

This project is an independent tool. It does not represent AIM Reader,
Microsoft, or Google, and it does not imply official cooperation,
authorization, endorsement, or certification by any of them.
