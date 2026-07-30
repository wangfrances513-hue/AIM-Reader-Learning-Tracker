# macOS Natural Voice Candidate Patch Report

## 1. Status

```text
PASS — MACOS CHROME LISTENING ACCEPTED
AUTHORIZED FOR MERGE
```

This is an isolated candidate based on `origin/main`. On 2026-07-31, the user
completed the required macOS Chrome listening test and accepted both the B
content-page Speak path and the C Review Queue Speak path.

## 2. Confirmed Runtime Evidence

The supplied macOS Chrome evidence established:

- AIM Reader website word pronunciation was normal.
- AIM Reader website sentence pronunciation was normal.
- Temporarily disabling Learning Tracker did not change website audio.
- Learning Tracker Speak was extremely sharp on one click.
- Rapid clicking produced the same sharp voice; overlap was not the primary
  observed symptom.
- Mac internal speakers and another output device produced the same result.
- A manual browser-default Web Speech utterance at rate, pitch, and volume
  `1/1/1` was also extremely sharp.
- Chrome exposed 44 English voices, including Google US English, Samantha,
  Google UK English Female, and Google UK English Male.

Classification:

```text
E. BROWSER DEFAULT SPEECH VOICE ISSUE
AUTHORIZED FOR MINIMAL PATCH
```

The first candidate listening test failed. Computer-controlled runtime
inspection on 2026-07-31 established that the patch selected:

```text
Google US English
en-US
localService: false
rate/pitch/volume: 1/1/1
```

The user confirmed that this explicitly selected Google voice remained sharp
and unnatural. Rapidly clicking Speak twice produced two sequential readings
of the same word. The same Chrome voice inventory exposed local
`Samantha / en-US` with `localService: true`.

The final classification is:

```text
E. MULTIPLE CONTRIBUTING FACTORS
1. WRONG VOICE PRIORITY — NONLOCAL GOOGLE VOICE REMAINS SHARP
2. CONTENT / REVIEW ENTRYPOINTS DID NOT USE THE SHARED VOICE CONTROLLER
```

The user observed that a rapid double click produces two sequential readings
and explicitly accepted that behavior as normal. It is not classified as an
audio-naturalness defect because the readings do not overlap or reintroduce
the sharp voice.

## 3. Old Voice Behavior

The `origin/main` popup path was:

```text
capture-speak / capture-save-speak
→ speakCaptured() / saveAndSpeakCaptured()
→ speakText()
→ browser-default SpeechSynthesisVoice
```

`speakText()` left `utterance.voice` unset, used `lang = "en-US"`, set
`rate = 0.92`, and left pitch and volume at browser defaults. It also called
`speechSynthesis.cancel()` unconditionally.

The supplied manual browser-default control used `rate = 1`, `pitch = 1`, and
`volume = 1` and reproduced the same sharpness. This separates the confirmed
default-voice issue from the popup's old `0.92` rate.

## 4. New Voice Preference Order

The resolver uses normalized, case-insensitive voice names and languages. It
never uses a voice-array index.

1. local Samantha with `en-US`
2. any remaining Samantha with `en-US`
3. another non-novelty local `en-US` voice
4. local Daniel with `en-GB`
5. another non-novelty local `en-GB` voice
6. Google US English with `en-US`
7. Google UK English Female with `en-GB`
8. another non-novelty Google `en-US` voice
9. another non-novelty `en-US` voice
10. another non-novelty `en-GB` voice
11. another non-novelty English voice
12. browser default only when no normal English voice is available

Fallback candidates are sorted by normalized name and language, so Chrome
voice-array order does not determine the result.

The resolver excludes the scoped novelty/effect voice set required by the
authorization, including Albert, Bad News, Bahh, Bells, Boing, Bubbles,
Cellos, Eddy, Flo, Good News, Grandma, Grandpa, Jester, Organ, Reed, Rocko,
Sandy, Shelley, Superstar, Trinoids, Whisper, Wobble, and Zarvox. Localized
names such as `Eddy (英语（美国）)` are also excluded.

## 5. Selected Voice on the Test Mac

The first candidate was observed selecting nonlocal Google US English and
failed the listening test. After the revised files were reloaded in Chrome,
computer-controlled runtime verification observed:

```text
selectedVoiceName: "Samantha"
selectedLanguage: "en-US"
selectedVoiceLocalService: true
rate: 1
pitch: 1
volume: 1
duplicateSuppressed: true
```

Two immediate identical controller requests created one request ID and one
audible submission in the diagnostic harness. In the real B/C UI, the user
observed two sequential readings from a rapid double click and accepted that
as normal. Both paths used the natural voice without sharpness or overlap.

After one candidate Speak click, inspect the popup execution context and run:

```js
globalThis.AimReadSpeech?.getDiagnostics()
```

Expected diagnostic fields:

```text
selectedVoiceName: "Samantha"
selectedLanguage: "en-US"
selectedVoiceLocalService: true
rate: 1
pitch: 1
volume: 1
fallbackReason: "selected-local-english-voice"
duplicateSuppressed: false
```

This diagnostic contains no text, vocabulary, account data, cookie, token, or
saved record and performs no storage write.

## 6. Changed Files

Runtime:

- `speech.js`
- `popup.js`
- `content.js`
- `review.js`

Validation and documentation:

- `manifest.json` — adds packaged `speech.js` before `content.js`; no permission,
  host, version, or identity change
- `review.html` — loads packaged `speech.js` before `review.js`
- `tests/speech.test.js`
- `tests/popup-speech.test.js`
- `tests/speech-entrypoints.test.js`
- `AUDIO_NATURALNESS_FAILURE_DIAGNOSTIC_PROMPT.md`
- `AUDIO_MACOS_NATURAL_VOICE_PATCH_REPORT.md`

The scope was expanded after the user confirmed that the remaining sharp
controls were B content-page Speak and C Review Queue Speak.

## 7. Cancellation Ownership

The speech controller tracks:

- a monotonically increasing request ID;
- the one pending `voiceschanged` wait;
- the active popup-owned utterance.

A newer request:

1. invalidates and resolves the previous pending voice wait without calling
   global cancellation;
2. suppresses a second identical request submitted within 700 ms without
   creating or cancelling another utterance;
3. calls `speechSynthesis.cancel()` only if the controller still tracks an
   active utterance that it created;
4. constructs an utterance only after the voice list resolves and the request
   is confirmed current.

A different word is never delayed by the duplicate guard; it immediately
replaces the active extension-owned utterance.

Ownership is cleared on `onend`, `onerror`, successful explicit replacement,
or popup `pagehide`. If the browser throws while cancelling, ownership remains
tracked and a replacement is rejected, preventing an untracked overlap. The
controller does not call cancel merely because `speechSynthesis.speaking` is
true.

The shared controller now owns English speech for popup, AIM Reader
content-page Speak, the in-page Review Queue sidecar (which routes through
`content.js`), and the standalone Review workspace (which routes through
`review.js`). Content `pagehide`, Review window close, Review `pagehide`, and
popup `pagehide` invoke only the shared controller's owned-speech cleanup. The
existing Review non-English `zh-CN` fallback remains separate.

## 8. Voice Loading and Fallback

- Calls `speechSynthesis.getVoices()` immediately.
- Resolves immediately when voices already exist.
- When empty, waits for `voiceschanged` for at most 1200 ms.
- Ignores `voiceschanged` events that still expose an empty voice list.
- Removes the listener and clears its timer on a populated event, timeout, or
  invalidation.
- Does not retry indefinitely.
- Rejects a stale request before constructing an utterance.
- Uses browser default only after the bounded wait returns no normal English
  voice.

The candidate does not add online audio, cloud speech, or an external
dependency.

## 9. Automated Checks

The dependency-free Node test uses only `node:test` and `node:assert/strict`.
It covers:

- exact Google US English, Samantha, and Google UK English Female priority;
- local Samantha priority over nonlocal Google US English;
- localized modern macOS novelty-voice exclusion;
- Google `en-US`, normal `en-US`, `en-GB`, and other-English fallback;
- novelty exclusion and novelty-only `null`;
- empty-list `null`;
- voice-array order independence;
- stale pending request suppression;
- bounded timeout and listener cleanup;
- empty `voiceschanged` event followed by a populated event;
- one request creating and submitting one utterance;
- rate, pitch, and volume `1/1/1`;
- cancellation only for an active owned utterance;
- thrown-cancellation ownership preservation and overlap prevention;
- rapid popup-request suppression;
- stale popup module-load suppression;
- popup `pagehide` invalidation and owned-speech cancellation.
- rapid identical-request suppression;
- immediate replacement for a different word.
- manifest content-script ordering for B;
- Review script ordering for C;
- B delegation to the shared controller;
- in-page C Review Queue delegation through the content controller;
- standalone Review workspace English delegation to the shared controller.

Latest static result:

```text
22 tests passed
0 failed
```

## 10. Syntax Results

Using Node v24.14.0:

```text
speech.js: PASS
popup.js: PASS
content.js: PASS
review.js: PASS
tests/speech.test.js: PASS
tests/popup-speech.test.js: PASS
tests/speech-entrypoints.test.js: PASS
```

## 11. Storage and Compatibility

- `storage.js` has no functional diff.
- No storage key was added, removed, renamed, or migrated.
- No `chrome.storage.clear()` or `chrome.storage.remove()` path was added.
- Existing saved-word, review-task, Reading History, and Friends readers are
  unchanged.
- `manifest.json` changes only the packaged content-script order by inserting
  `speech.js` before `content.js`.
- Manifest permissions, host permissions, extension ID, name, and version are
  unchanged.
- Popup HTML and styles are unchanged.

## 12. Manual macOS Chrome Checklist

### Baseline identity

Record:

- Chrome version;
- candidate extension name/version;
- candidate extension ID;
- loaded path.

Candidate path:

```text
/Users/fanwang/Documents/AIM-Reader-GitHub-Publish-v1.3.6.2-Mac/repo-macos-natural-voice-candidate
```

Do not delete or re-add the production extension. Use the established
candidate card or an isolated diagnostic Chrome profile without real saved
data.

### Voice selection

1. Use one fixed non-private word and one fixed non-private sentence.
2. Test Chrome popup Speak, AIM Reader content-page Speak, in-page Review
   Queue Speak, and standalone Review workspace Speak separately.
3. Run the safe diagnostic above in the relevant extension execution context.
4. Confirm each English path selects `Samantha` and
   `selectedVoiceLocalService` is `true`.
5. If unavailable, record the exact documented fallback voice and language.

### Listening

Test:

1. popup Speak single click and rapid double click;
2. B content-page Speak single click and rapid double click;
3. C in-page Review Queue Speak single click and rapid double click;
4. standalone Review workspace Speak single click and rapid double click;
5. sentence A followed immediately by sentence B;
6. popup close during speech;
7. Review window close during speech;
8. popup reopen and Speak again;
9. Chrome restart;
10. offline or temporary network-unavailable behavior when practical.

Expected:

- no extremely sharp browser-default voice when a preferred voice is present;
- no sharp nonlocal Google voice when local Samantha is available;
- natural and intelligible pronunciation;
- one current popup-owned utterance per action;
- no overlapping or sharp playback; two deliberate rapid clicks may produce
  two sequential readings and are accepted;
- no old utterance restarts or overlaps;
- safe final fallback when no normal English voice is available.

### Regression

Confirm:

- word capture;
- Manual Add;
- D0/D1/D3/D7/D14 Review Queue;
- Reading History;
- Friends records;
- keyboard isolation;
- popup open/close;
- saved-data persistence.

### Devices

Repeat the fixed test with:

- Mac internal speakers;
- available headphones or the previously tested second device.

## 13. Manual Acceptance Result

On 2026-07-31, after reloading candidate extension ID
`gnhkipgmeglblkiffinhinffedcchoaa` from the expected Finder worktree and
refreshing AIM Reader:

- B content-page Speak: accepted; no sharp or unnatural voice;
- C in-page Review Queue Speak: accepted; no sharp or unnatural voice;
- rapid double click: two sequential readings observed and accepted as normal;
- no saved data, review stage, storage key, permission, manifest version, or
  extension identity was changed by the listening test.

The remaining environmental limitation is that Google and operating-system
voices may differ on another device. The deterministic fallback order and
safe browser-default final fallback remain documented.

## 14. Rollback

After merge, use a normal revert of the candidate commit rather than
editing storage or removing the extension:

```text
git revert <candidate-commit>
```

No storage rollback or data migration is required.

## 15. Saved-Data Confirmation

No existing saved data was deleted.
No existing storage key was removed.
The production extension ID was not changed.
Commit `eae49ab` was not merged, reverted, cherry-picked, or extended.
The patch was authorized for merge only after manual B/C listening acceptance.
