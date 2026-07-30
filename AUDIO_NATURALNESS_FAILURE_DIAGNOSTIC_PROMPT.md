# MODEL

GPT-5.6 Codex

# REASONING / EFFORT

Extra High

# TASK TYPE

READ-ONLY SPEECH NATURALNESS FAILURE DIAGNOSTIC

Do not modify source, manifest, storage, saved data, extension registration, or
pull requests during this audit.

## Project

```text
/Users/fanwang/Documents/AIM-Reader-GitHub-Publish-v1.3.6.2-Mac/repo-macos-natural-voice-candidate
```

Expected branch:

```text
fix/macos-natural-speak-voice
```

## Confirmed Failure Evidence

- The unpacked candidate is loaded from the expected folder.
- Candidate extension ID: `gnhkipgmeglblkiffinhinffedcchoaa`.
- The other AIM Reader Learning Tracker extension was disabled.
- Candidate runtime diagnostics confirmed:

  ```text
  selectedVoiceName: Google US English
  selectedLanguage: en-US
  selectedVoice localService: false
  rate: 1
  pitch: 1
  volume: 1
  ```

- The user reports that this selected voice remains extremely sharp and
  unnatural.
- Rapidly clicking Speak twice produces two sequential readings of the same
  word.
- Chrome exposes local `Samantha / en-US` with `localService: true`.
- A controlled popup-controller test selected local Samantha and the user
  confirmed that sample sounded natural.
- Chrome configuration was rechecked: candidate ID
  `gnhkipgmeglblkiffinhinffedcchoaa` was enabled from the expected folder and
  the other AIM Reader extension was disabled.
- The remaining sharp controls were identified as:

  ```text
  B. AIM Reader content-page Save / Speak
  C. Review Queue Speak
  ```

- Static tracing confirmed that B still called the legacy `content.js`
  browser-default voice at rate `0.92`. The in-page Review Queue sidecar also
  routes its Speak control through `content.js`; the standalone Review
  workspace called the legacy `review.js` browser-default voice.

Do not repeat the earlier assumption that Google US English is natural on this
machine. Runtime listening disproved it.

## Audit Goals

1. Confirm the exact loaded folder, extension ID, branch, and commit.
2. Confirm the actual `SpeechSynthesisVoice` used by popup, content-page,
   in-page Review Queue, and standalone Review workspace English Speak.
3. Record `name`, `lang`, `default`, and `localService` for candidate English
   voices without recording user text or saved vocabulary.
4. Compare Google US English and local Samantha using one non-private fixed
   word at rate/pitch/volume `1/1/1`.
5. Trace why two rapid identical Speak requests both become audible.
6. Determine whether duplicate suppression can be scoped to identical text
   without delaying or blocking a different word.
7. Inspect listener cleanup, cancellation ownership, stale-request handling,
   popup cleanup, pagehide cleanup, and Review window cleanup.
8. Determine the smallest packaged-script loading changes needed for B and C.
   A manifest script-list edit is allowed only if permissions, version,
   extension identity, and host scope remain unchanged.
9. Verify that no fix requires storage, saved-data, website-audio, permissions,
   or version changes.

## Required Classification

Choose exactly one:

```text
A. WRONG VOICE PRIORITY — NONLOCAL GOOGLE VOICE REMAINS SHARP
B. SELECTED VOICE NOT APPLIED
C. RATE OR PITCH ARTIFACT
D. DUPLICATE REQUEST / CANCELLATION ARTIFACT
E. MULTIPLE CONTRIBUTING FACTORS
F. UNPATCHED CONTENT / REVIEW ENTRYPOINTS
G. INCONCLUSIVE
```

## Safe Evidence Commands

In each candidate extension execution context, collect only:

```js
globalThis.AimReadSpeech?.getDiagnostics()
```

and the non-sensitive voice metadata:

```js
speechSynthesis.getVoices()
  .filter(voice => voice.lang?.toLowerCase().startsWith("en"))
  .map(({ name, lang, default: isDefault, localService }) => ({
    name,
    lang,
    default: isDefault,
    localService
  }))
```

Do not capture cookies, tokens, article text, account information, saved words,
or complete storage contents.

## Deliverable

Report:

1. verdict;
2. exact selected voice;
3. whether it is local or remote;
4. exact duplicate-request path;
5. smallest safe fix;
6. exact files that would change;
7. protected files that remain unchanged;
8. manual listening gate.

Do not declare the audio production-ready without user listening acceptance.
