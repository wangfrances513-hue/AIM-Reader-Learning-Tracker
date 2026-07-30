# macOS Natural Voice Candidate Patch Report

## 1. Status

```text
PASS — CANDIDATE PATCH READY FOR MAC LISTENING TEST
PRODUCTION FIXED — NOT CLAIMED
```

This is an isolated candidate based on `origin/main`. Manual macOS Chrome
listening acceptance is still required before merge.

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

1. Google US English with `en-US`
2. Samantha with `en-US`
3. Google UK English Female with `en-GB`
4. another non-novelty Google `en-US` voice
5. another non-novelty `en-US` voice
6. another non-novelty `en-GB` voice
7. another non-novelty English voice
8. browser default only when no normal English voice is available

Fallback candidates are sorted by normalized name and language, so Chrome
voice-array order does not determine the result.

The resolver excludes the scoped novelty/effect voice set required by the
authorization, including Albert, Bad News, Bahh, Bells, Boing, Bubbles,
Cellos, Good News, Jester, Organ, Superstar, Trinoids, Whisper, Wobble, and
Zarvox.

## 5. Selected Voice on the Test Mac

The supplied inventory confirms that Google US English is available. The
candidate is expected to select it, but the post-patch selected voice has not
yet been observed in Chrome and is not claimed as verified.

After one candidate Speak click, inspect the popup execution context and run:

```js
globalThis.AimReadSpeech?.getDiagnostics()
```

Expected diagnostic fields:

```text
selectedVoiceName: "Google US English"
selectedLanguage: "en-US"
rate: 1
pitch: 1
volume: 1
fallbackReason: "selected-natural-english-voice"
```

This diagnostic contains no text, vocabulary, account data, cookie, token, or
saved record and performs no storage write.

## 6. Changed Files

Runtime:

- `speech.js`
- `popup.js`

Validation and documentation:

- `tests/speech.test.js`
- `tests/popup-speech.test.js`
- `AUDIO_MACOS_NATURAL_VOICE_PATCH_REPORT.md`

No third runtime file was changed.

## 7. Cancellation Ownership

The speech controller tracks:

- a monotonically increasing request ID;
- the one pending `voiceschanged` wait;
- the active popup-owned utterance.

A newer request:

1. invalidates and resolves the previous pending voice wait without calling
   global cancellation;
2. calls `speechSynthesis.cancel()` only if the controller still tracks an
   active utterance that it created;
3. constructs an utterance only after the voice list resolves and the request
   is confirmed current.

Ownership is cleared on `onend`, `onerror`, successful explicit replacement,
or popup `pagehide`. If the browser throws while cancelling, ownership remains
tracked and a replacement is rejected, preventing an untracked overlap. The
controller does not call cancel merely because `speechSynthesis.speaking` is
true.

This ownership boundary applies only to the authorized popup Speak context.
Existing content-page and review-page speech paths were audited but were not
modified because expanding to them would exceed the two-runtime-file gate and
their audible behavior was not part of the supplied popup evidence.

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

Latest static result:

```text
15 tests passed
0 failed
```

## 10. Syntax Results

Using Node v24.14.0:

```text
speech.js: PASS
popup.js: PASS
tests/speech.test.js: PASS
tests/popup-speech.test.js: PASS
```

## 11. Storage and Compatibility

- `storage.js` has no functional diff.
- No storage key was added, removed, renamed, or migrated.
- No `chrome.storage.clear()` or `chrome.storage.remove()` path was added.
- Existing saved-word, review-task, Reading History, and Friends readers are
  unchanged.
- `manifest.json`, popup HTML, styles, extension ID, name, and version are
  unchanged.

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
2. Click popup Speak once.
3. Run the safe diagnostic above in the popup execution context.
4. Confirm `selectedVoiceName` is `Google US English`.
5. If unavailable, record the exact documented fallback voice and language.

### Listening

Test:

1. single click;
2. repeated click;
3. rapid double click;
4. sentence A followed immediately by sentence B;
5. popup close during speech;
6. popup reopen and Speak again;
7. Chrome restart;
8. offline or temporary network-unavailable behavior when practical.

Expected:

- no extremely sharp browser-default voice when a preferred voice is present;
- natural and intelligible pronunciation;
- one current popup-owned utterance per action;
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

## 13. Unresolved Limitations

- Audible quality cannot be validated by Node mocks.
- The candidate-selected voice has not yet been observed on the test Mac.
- Google voices may have different offline availability; record the result
  without changing the required preference order.
- The patch is intentionally limited to popup Speak. Content-page and
  review-page pronunciation remain unchanged.
- Dynamic loading of the packaged `speech.js` must be confirmed by the manual
  popup test.

## 14. Rollback

Before merge, stop using the isolated candidate and return to the unchanged
production extension card. Do not delete or re-add the production extension.

After a future merge, use a normal revert of the candidate commit rather than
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
The patch has not been declared production-ready before manual listening
acceptance.
The patch has not been declared production-ready before manual listening
acceptance.
