# Audio Sharpness Pre-Implementation Audit

- Date: 2026-07-30
- Audit mode: read-only inspection of extension source and Git history
- Canonical status: tracked repository copy

## Provenance

This report was originally generated outside the Git worktree at:

```text
/Users/fanwang/Documents/AIM-Reader-GitHub-Publish-v1.3.6.2-Mac/AUDIO_SHARPNESS_PRE_IMPLEMENTATION_AUDIT.md
```

Verified source SHA-256:

```text
48c0f378e244043e6d99bff8173aa74a346df4c2a83991c4078c3a8cb9a92cca
```

This file is the canonical tracked copy. Its technical findings describe the audited Mac package and the quarantined candidate commit identified below. Canonicalization did not repeat the static audit or add runtime evidence.

## 1. Gate Decision

Final classification:

```text
H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED
```

Implementation authorization:

```text
BLOCKED — MORE RUNTIME EVIDENCE REQUIRED
```

Accepted diagnostic status:

```text
BLOCKED — RUNTIME EVIDENCE INSUFFICIENT
```

Neither the reported root cause nor an extension-owned interaction point was confirmed. No extension source file, function, or line is approved for an audio-sharpness patch.

## 2. Audited Baseline

The external package was a wrapper around a Git worktree. At audit time:

- Wrapper regular-file count, including `.git`: `86`
- Project regular-file count, excluding `.git`: `20`
- Git-tracked files: `20`
- Untracked files in the worktree: `0`
- Symlinks in the project: `0`
- Audited branch: `agent/unified-clear-speech`
- Audited HEAD: `eae49abc53b4b8612c9a648c51fb0a3f4281f6e4`
- Audited upstream: `origin/agent/unified-clear-speech`
- Worktree status: clean
- Manifest name: `Aim Reader Learning Tracker`
- Manifest version: `1.3.6.2`
- Manifest version name: `V1.3.6.2 Stable`
- Manifest format: `3`

The authoritative Windows device and checkout were not available. The audit therefore made no claim about Windows/Chrome runtime behavior.

This canonical documentation branch is based on `origin/main` and intentionally excludes `eae49ab`.

## 3. Evidence Availability

The audit did not receive:

- the required Windows/Chrome runtime reproduction;
- a reproduction recording or audio capture;
- browser evidence identifying the initiating control;
- a trace distinguishing AIM Reader online audio from device-native fallback;
- device, voice, speed, and extension-enabled/disabled comparison results;
- usable AIM Reader DOM snapshots at the requested evidence paths.

No audio was played or heard during the audit.

## 4. Static Audio Architecture

The audited extension candidate contained no:

- `HTMLAudioElement` construction;
- `<audio>` creation or monkey patch;
- extension-owned online-audio request or fallback pair;
- Web Audio graph;
- `playbackRate` control;
- `preservesPitch` control;
- object-URL audio ownership;
- external audio dependency.

Its audio-producing mechanism was the Web Speech API through the candidate-only `speech.js`.

Normal call sites were extension controls:

- delegated content-script controls in `content.js`;
- popup Speak and Save + Speak controls in `popup.js`;
- the review-page pronunciation control in `review.js`.

`content.js` had a module-level initialization guard and one normal delegated click registration. Static inspection did not establish a same-action duplicate invocation or repeated handler installation.

## 5. Existing Unaudited Audio Candidate

The audited branch already contained:

```text
eae49abc53b4b8612c9a648c51fb0a3f4281f6e4 Unify clear speech voice selection
```

Relative to `origin/main`, that pre-existing candidate changed:

```text
config.js
content.js
manifest.json
popup.html
popup.js
review.html
review.js
speech.js (new)
```

It centralized Web Speech calls, added a latest-request token, selected preferred voices, and applied rate `0.86`, pitch `0.95`, and volume `1`.

Those changes did not prove the reported root cause:

- candidate `speech.js:93-96` called global `speechSynthesis.cancel()` without proving an extension-owned active utterance;
- candidate `speech.js:122-124` called global cancellation again before speaking;
- candidate `content.js:1627` invoked the global cancellation path when the review sidecar closed, without proving active-speech ownership;
- candidate `config.js:14-27` and `speech.js:49-65,116-120` applied preferred voice/rate/pitch policy without runtime evidence that those choices caused the reported sharpness.

The latest-request token prevented a stale asynchronous request from speaking in a mock race. That result did not establish real-browser audio quality, ownership isolation, or AIM Reader online/fallback behavior.

The candidate is not validated, is not part of this documentation branch, and is not authorized for merge or release.

## 6. Finding Matrix

| ID | Severity | Evidence | Risk | Required next evidence | Patch impact |
| --- | --- | --- | --- | --- | --- |
| AUD-AUDIO-001 | Gate blocker | Windows/Chrome runtime trace absent | Root cause cannot be distinguished among extension Web Speech, AIM Reader audio/fallback, browser voice, OS, or device | Controlled reproduction with initiating-control and source isolation | No source file approved |
| AUD-AUDIO-002 | High | Candidate `speech.js:93-96,122-124`; candidate `content.js:1627` | Global cancellation was not demonstrably limited to an extension-owned utterance | Trace active utterance ownership and verify page speech is unaffected | Existing candidate cannot pass ownership gate |
| AUD-AUDIO-003 | High | Candidate `config.js:14-27`; candidate `speech.js:49-65,116-120` | Preferred voice/rate/pitch may mask symptoms without proving cause | Compare the same text using recorded voice and settings on the affected device | No voice/rate/pitch patch authorized |
| AUD-AUDIO-004 | Medium | No extension-owned online/fallback, media, or playback-rate code | Online/fallback or pitch-preservation strategies do not match the inspected extension path | Identify a concrete extension/page interaction before choosing a strategy | No target identified |
| AUD-AUDIO-005 | Medium | Generic delegated selectors existed; matching live AIM Reader evidence was absent | A page/extension control collision remained possible but unconfirmed | Compare live AIM Reader control attributes with extension selectors | No selector patch authorized |

## 7. Safety Gate Results

1. Supplied Mac package: confirmed.
2. File count: recorded.
3. Git status: recorded and clean at audit baseline.
4. Manifest name/version: recorded.
5. Exact audit-approved source files: none.
6. Source backup: not required because no source edit was authorized.
7. Storage deletion or migration: not required.
8. Implementation plan: runtime evidence first; no extension patch.

## 8. Imported Check Results

The following results are historical audit evidence and were not rerun during documentation canonicalization:

- Eight JavaScript files passed `node --check` with exit code `0`.
- `manifest.json` parsed successfully and all nine referenced local assets existed.
- In-memory storage save/dedup/D0/export smoke passed with exit code `0`.
- Mock latest-request speech test passed with exit code `0` and produced one speak call for the newest request.
- Search found no audio-element monkey patch, Web Audio path, playback-rate control, pitch-preservation control, storage clear/remove, package dependency, or storage-key change.

These checks establish syntax and limited static behavior only. They do not authorize a patch or prove audible correctness.

## 9. Evidence Required to Re-Audit

Use the existing extension card; do not remove and re-add it.

Record:

1. whether the symptom occurs from an AIM Reader website audio control without touching an extension Speak control;
2. whether it occurs from an extension-owned Speak control while website sentence audio is stopped;
3. the exact initiating control and whether one or multiple audible sources start;
4. fixed-text results at `1.0×` and the reported failing speed;
5. online success, delayed online response, and online failure/fallback results;
6. the actual browser/OS voice and output device;
7. internal-speaker, wired-headphone, and Bluetooth results when available;
8. evidence showing each extension `speak()` invocation for one user action;
9. live control attributes needed to confirm or exclude a delegated-selector collision;
10. extension-enabled and temporarily disabled comparisons.

Use the [Windows/Chrome runtime protocol](../testing/AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md) and record results in the [runtime evidence template](../testing/AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md).

## 10. Final Audit Verdict

```text
H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED
```

```text
BLOCKED — MORE RUNTIME EVIDENCE REQUIRED
```

The extension is not established as the root cause. Candidate `eae49ab` remains quarantined and was not merged, reverted, extended, or included in this documentation branch.
