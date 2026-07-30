# Audio Sharpness Pre-Implementation Audit

## 1. Artifact Status and Scope

This file is the repository audit baseline for the reported sharp, piercing,
metallic, distorted, or overlapping audio.

The path cited by the prior audit summary did not contain this file when the
2026-07-30 verification began. No copy was present in the current checkout,
local Git refs, Git history, or the project-supplied read-only reference
folder. This document is therefore a reconstruction and verification of the
reported conclusion, not a recovered original.

The reconstruction used only:

- the exact verdict and authorization supplied with the continuation request;
- a read-only comparison of `origin/main` at
  `b60f58cc0ff599310ca8ddcce66f4977bdc962dd` with the speech-candidate branch
  at `eae49abc53b4b8612c9a648c51fb0a3f4281f6e4`;
- the public-baseline repository source and the inspected speech-candidate
  branch diff;
- the supplied AIM Reader DOM snapshots as untrusted, read-only external-page
  evidence.

No Windows/Chrome listening test was available during this verification. No
audio implementation change is authorized by this report.

## 2. Verdict

**H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED**

## 3. Symptom Classification

Current classification:

- possible high-pitch or mechanical voice;
- possible duplicate or chorus playback;
- possible rate-related artifact;
- unknown until the same stimulus is reproduced and isolated in the
  authoritative Windows/Chrome environment.

There is not enough evidence to classify the symptom as clipping, hardware
distortion, or an extension-owned defect.

## 4. Reproduction Status

**NOT REPRODUCED IN THE AUTHORITATIVE ENVIRONMENT**

The current verification host is macOS. The required Windows/Chrome
environment, installed voice inventory, output device, AIM Reader session, and
audible symptom were not available. Static source review cannot determine
timbre, the voice actually selected by Chrome, or whether two sources are
audible at the same time.

Use
[`AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md`](AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md)
and record the result in
[`AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md`](AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md).

## 5. Repository and Pull Request State

- Repository: `wangfrances513-hue/AIM-Reader-Learning-Tracker`
- Default branch: `main`
- Verified public baseline: `b60f58cc0ff599310ca8ddcce66f4977bdc962dd`
- Speech-candidate branch: `agent/unified-clear-speech`
- Candidate commit at verification start:
  `eae49abc53b4b8612c9a648c51fb0a3f4281f6e4`
- Existing pull request: Draft PR #1, `Unify clear speech voice selection`
- Pull request base: `main`
- Pull request merge status for this audit: **DO NOT MERGE**

The candidate branch already contains audio-code changes. This documentation
task does not approve, alter, validate, or merge those changes.

## 6. Files Inspected

Repository files inspected read-only:

- `manifest.json`
- `config.js`
- `content.js`
- `popup.html`
- `popup.js`
- `review.html`
- `review.js`
- `speech.js` on the candidate branch
- `storage.js`
- `README.md`
- `VERSION.md`
- `CHANGELOG.md`

External read-only references inspected:

- supplied AIM Reader daily-feed loaded DOM snapshot;
- supplied AIM Reader daily-feed bottom DOM snapshot.

The external snapshots are not extension source and are not committed by this
documentation task.

## 7. Relevant Audio Paths

### 7.1 Public baseline on `origin/main`

| Surface | Baseline behavior | Static consequence |
| --- | --- | --- |
| AIM Reader content panel and review sidecar | Creates `SpeechSynthesisUtterance`, sets `lang = "en-US"` and `rate = 0.92`, then calls `speechSynthesis.speak()` | No explicit `voice`; Chrome selects the voice |
| Extension popup | Same direct Web Speech path with `lang = "en-US"` and `rate = 0.92` | No explicit `voice`; Chrome selects the voice |
| Review workspace | Creates an utterance, selects `en-US` or `zh-CN`, then speaks | No explicit `voice`, rate, or pitch |

The public baseline contains no extension-owned `HTMLAudioElement`, `new
Audio()`, `AudioContext`, gain node, filter, compressor, `playbackRate`, or
`preservesPitch` path.

### 7.2 Current Draft PR candidate

The candidate adds `speech.js` and routes content, popup, and review speech
through `AimReadSpeech`. The candidate:

- reads preferred voice names from `config.js`;
- waits for `voiceschanged` for up to 1200 ms;
- selects an exact or fallback voice;
- sets rate `0.86`, pitch `0.95`, and volume `1`;
- uses a request ID to reject stale asynchronous voice-selection completion;
- calls `speechSynthesis.cancel()` before starting its extension-owned request.

These are candidate behaviors only. They do not prove that the selected
Windows voice is natural, that cancellation is correctly scoped in every
page/frame context, or that the reported symptom is caused by the extension.

### 7.3 AIM Reader website clues

The supplied DOM snapshot includes AIM Reader release-note text describing:

- online natural sentence audio with device-native speech fallback;
- sentence playback speed from 0.25× to 2×;
- US/UK and female/male voice preferences;
- a prior fix for server sentence audio and device fallback playing together.

This establishes plausible website-owned audio paths. It does not prove which
path played during the reported symptom.

## 8. Duplicate-Playback Findings

Static findings:

- `content.js` has a per-frame global initialization guard:
  `__aimReaderTrackerInitialized`.
- Its principal click handling is delegated through one document listener.
- The Manifest injects the content scripts with `all_frames: true`.
- The extension has no HTML-media playback path in the inspected source.
- The baseline and candidate both use browser speech synthesis for
  extension-owned pronunciation.
- The supplied website snapshot describes independent online-audio and
  device-fallback paths.

No duplicate extension invocation or overlapping website/extension source was
proven statically. A near-synchronized website audio element and speech
synthesis utterance could sound metallic or chorus-like, but this remains a
hypothesis until a runtime timeline records both sources.

## 9. Rate, Pitch, and Voice Findings

| Source | Voice | Rate | Pitch | Status |
| --- | --- | --- | --- | --- |
| Public baseline content/popup | Browser-selected | 0.92 | Browser default | Static fact |
| Public baseline review | Browser-selected | Browser default | Browser default | Static fact |
| Draft PR candidate | Preferred-name selection with fallback | 0.86 | 0.95 | Unverified candidate |
| AIM Reader online sentence audio | Website preference/source | Website supports 0.25×–2× | Not established | Runtime evidence required |
| AIM Reader device fallback | Device/browser-selected | Not established | Not established | Runtime evidence required |

The most plausible extension-side explanation for the public baseline is that
Chrome selects a system voice whose timbre sounds mechanical or sharp on the
authoritative machine. That explanation is not confirmed. Website
online/fallback overlap and device-specific output remain viable competing
causes.

## 10. Runtime Isolation Matrix

| Test | Status | Evidence needed |
| --- | --- | --- |
| Extension Speak with Learning Tracker enabled | NOT RUN | Recording, voice name/default status, speech state |
| Same AIM Reader sentence with extension disabled | NOT RUN | Same page, sentence, speed, device, and volume |
| AIM Reader online sentence audio | NOT RUN | Media state and audible result |
| AIM Reader device-native fallback | NOT RUN | Fallback identification and speech state |
| Extension word versus sentence speech | NOT RUN | Separate results using fixed stimuli |
| 0.75× / 1.0× / 1.25× / 1.5× / 2.0× | NOT RUN | Same source and voice at each speed |
| Chrome/system speech outside AIM Reader | NOT RUN | Same voice and output device |
| Internal / wired / Bluetooth output | NOT RUN | Same source and settings |
| Baseline versus Draft PR candidate in an isolated profile | NOT RUN | Commit, extension ID, voice selection, result |

## 11. Root Cause

**Not confirmed.**

Leading hypotheses:

1. The public baseline leaves `utterance.voice` unset, so Windows Chrome may
   choose a mechanical or unusually bright default voice.
2. AIM Reader online sentence audio and its device-native fallback may overlap
   or switch in a way that produces chorus/metallic audio.
3. Playback speed, Chrome's speech engine, Windows audio processing, Bluetooth,
   or the output device may alter perceived timbre.

Counter-evidence and gaps:

- no authoritative listening test identifies the failing extension surface;
- no captured `SpeechSynthesisVoice.name` identifies the active voice;
- no media/speech timeline proves concurrent sources;
- no extension-disabled comparison establishes ownership;
- no device or speed matrix isolates an external factor.

## 12. Minimal Fix Boundary

No code fix boundary is authorized yet.

The next safe action is evidence collection only. After the completed evidence
record is independently reviewed:

- if extension-owned voice selection is confirmed, review the smallest
  extension-owned voice-selection change;
- if duplicate extension invocation is confirmed, review a scoped request or
  initialization guard;
- if website online/fallback overlap is confirmed, do not patch the extension
  to suppress website audio;
- if the result is browser, OS, or device-specific, keep the extension source
  unchanged.

Do not use a global equalizer, global media monkey patch, page-wide audio
suppression, arbitrary timeout, forced volume reduction, or storage reset as a
substitute for root-cause evidence.

## 13. Files That Would Need Modification

**UNDETERMINED — RUNTIME EVIDENCE REQUIRED**

No source file is approved for modification by this audit. The current Draft
PR's eight-file audio diff remains a candidate, not an authorized patch.

## 14. Protected Areas

Do not change during evidence collection:

- word capture;
- Manual Add;
- D0 / D1 / D3 / D7 / D14 Review Queue behavior;
- Reading History;
- Friends tracking;
- keyboard isolation;
- `manifest.json`, extension ID, or version;
- existing storage keys, schemas, readers, or saved data;
- AIM Reader website code;
- production Chrome profile data.

Do not delete and re-add the production extension. Do not merge Draft PR #1.

## 15. Data-Safety Confirmation

This audit verification did not write, delete, migrate, import, export, or
clear `chrome.storage` data. It did not change any storage key or saved user
record. No existing extension runtime source file was modified by this
documentation task. It did not open or modify a browser profile.

## 16. Implementation Authorization

**BLOCKED — MORE RUNTIME EVIDENCE REQUIRED**

The Draft voice PR must remain unmerged until the Windows/Chrome isolation
checklist is completed and an independent review updates this authorization.
