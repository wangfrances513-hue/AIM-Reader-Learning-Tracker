# Audio Sharpness Windows/Chrome Runtime Protocol

## 1. Purpose and Authority

Use this SOP on the authoritative Windows/Chrome device to identify the initiating control, active audio source, actual voice, concurrency behavior, and output-device dependency.

This protocol authorizes evidence collection only. It does not authorize source modification, candidate merge, release, storage migration, extension reinstallation, or production deployment.

Record every result in [AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md](AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md).

## 2. Stop Conditions

Stop and mark the run blocked if:

- the existing installed extension card cannot be identified confidently;
- the production extension ID cannot be recorded;
- testing would require uninstalling or re-adding the extension;
- testing would require clearing site data or extension storage;
- the fixed word, sentence, volume, speed, or output device cannot be held stable;
- the test would expose cookies, tokens, account information, article text, saved vocabulary, or personal data.

Do not load, merge, release, or deploy candidate `eae49ab` as part of this protocol.

## 3. Test Preparation

1. Use the existing installed extension card.
2. Do not uninstall or re-add the extension.
3. Record the production extension ID before changing extension state.
4. Confirm the same extension card remains present throughout the run.
5. Do not clear site data, browser storage, or extension storage.
6. Do not reset extension preferences.
7. Record Windows edition/version and build.
8. Record Chrome and Edge versions, even if only one browser is tested.
9. Record extension version and the current branch/build identity.
10. Use one fixed non-personal English word for every applicable test:

    ```text
    pronunciation
    ```

11. Use one fixed non-personal English sentence:

    ```text
    The reader pronounced the word clearly.
    ```

12. Set AIM Reader sentence speed to `1.0×` for the baseline.
13. Keep browser volume and system volume unchanged.
14. Disable audio enhancements only if that comparison is separately approved; otherwise record their current state without changing it.
15. Close unrelated tabs or applications that may produce sound, without clearing their data.
16. Record the starting output device.

## 4. Required Metadata

Record before testing:

- test date and local time;
- tester;
- operating system;
- Chrome version;
- Edge version;
- extension version;
- extension ID;
- current branch/build;
- AIM Reader page type, without copying article content;
- browser volume;
- system volume;
- output device;
- fixed word;
- fixed sentence;
- baseline speed.

## 5. Voice Evidence

### 5.1 Inventory

In the relevant browser context, use the browser's read-only DevTools console to list voice metadata:

```js
speechSynthesis.getVoices().map(({ name, lang, default: isDefault, localService }) => ({
  name,
  lang,
  default: isDefault,
  localService
}));
```

Record for each relevant voice:

```text
SpeechSynthesisVoice.name
SpeechSynthesisVoice.lang
SpeechSynthesisVoice.default
SpeechSynthesisVoice.localService
```

Do not record unrelated console state or page data.

### 5.2 Actual Extension Selection

For an extension Speak action:

1. Open DevTools for the extension context that owns the control.
2. Set a breakpoint immediately before its `speechSynthesis.speak(utterance)` call.
3. Trigger the fixed word or sentence once.
4. Inspect only:

    ```text
    utterance.voice.name
    utterance.voice.lang
    utterance.voice.default
    utterance.voice.localService
    utterance.rate
    utterance.pitch
    utterance.volume
    ```

5. Resume execution and record the audible result.

If `utterance.voice` is `null`, record:

```text
Explicit extension voice: NOT SET
Actual selected voice: NOT PROVEN
```

Do not infer a voice name from the first inventory entry or from its display label. The implementation gate remains blocked until the actual selected voice is established.

## 6. Isolation Groups

Test each group separately. Stop all other known audio before every test.

### ISO-EXT — Extension Speak

1. Keep the extension enabled.
2. Confirm AIM Reader sentence/word audio is stopped.
3. Trigger one extension-owned Speak control once.
4. Record the actual voice evidence and audible result.
5. Repeat for the fixed word and sentence when both controls support them.

### ISO-AIM-WORD — AIM Reader Word Pronunciation

1. Do not touch an extension Speak control.
2. Trigger AIM Reader word pronunciation once.
3. Record the initiating control and audio source reported by the browser.
4. Record whether the symptom occurs.

### ISO-AIM-SENTENCE — AIM Reader Sentence Pronunciation

1. Set speed to `1.0×`.
2. Do not touch an extension Speak control.
3. Trigger AIM Reader sentence pronunciation once.
4. Record the audio source and symptom.

### ISO-ONLINE — Website Online Audio

1. Use a condition in which the website reports or demonstrably uses online audio.
2. Trigger one sentence once.
3. Record start time, end time, source, and symptom.
4. Do not infer online-audio use solely from sound quality.

### ISO-FALLBACK — Website Native Fallback

1. Use only a naturally reproducible or separately approved fallback condition.
2. Do not clear site data or manipulate account state.
3. Trigger one sentence once.
4. Record the fallback indicator, voice, timing, and symptom.
5. If fallback cannot be established safely, mark this test `NOT RUN`.

### ISO-OS — Browser or OS Speech Outside AIM Reader

1. Use a neutral, non-personal test surface outside AIM Reader.
2. Use the same fixed word or sentence.
3. Keep volume and output device unchanged.
4. Record voice metadata and symptom.

### ISO-MEDIA — Ordinary Video or Music

1. Use a neutral, non-personal media fixture.
2. Do not use an AIM Reader or extension pronunciation control.
3. Record whether sharpness, metallic sound, or distortion occurs.

## 7. Extension Enabled/Disabled Comparison

Do not uninstall the extension.

1. With the extension enabled, run:
   - ISO-AIM-WORD;
   - ISO-AIM-SENTENCE;
   - ISO-ONLINE when available;
   - ISO-FALLBACK when available.
2. Record all results.
3. Temporarily disable the same extension card.
4. Confirm the recorded extension ID/card identity is unchanged.
5. Repeat the same website tests using the same fixtures, speed, volume, and device.
6. Re-enable the same extension card immediately after the comparison.
7. Confirm the extension ID remains unchanged.
8. Do not remove or re-add the extension.

Extension Speak cannot be tested while disabled; mark that cell `NOT APPLICABLE`.

## 8. Interaction Tests

Run these using the extension-owned Speak control only after ISO-EXT is recorded:

### INT-01 — Single Click

Trigger once. Record the number of audible sources and completion behavior.

### INT-02 — Rapid Double Click

Trigger twice rapidly. Record whether audio restarts, queues, overlaps, echoes, or continues late.

### INT-03 — Repeated Click

Trigger the same control three times at a consistent interval. Record each start/stop transition.

### INT-04 — Sentence A Followed by Sentence B

Use the fixed sentence as A and a second non-personal sentence as B. Trigger B before A completes. Record stale, overlapping, or late speech.

### INT-05 — Replay

Allow one utterance to finish, then replay it once. Record whether quality changes.

### INT-06 — Close Panel During Speech

Start extension speech, close only the owning extension panel, and record whether speech stops, continues, or affects unrelated website audio.

### INT-07 — Navigate During Speech

Start extension speech, navigate within AIM Reader without closing the browser, and record whether speech stops, continues, restarts, or overlaps.

## 9. Website Timing and Concurrency Tests

When online and fallback paths can be distinguished safely, record:

1. normal online success;
2. delayed online completion;
3. online failure followed by fallback;
4. a late online response after fallback begins;
5. replay after an online or fallback result.

For every user action, determine whether it produces:

```text
one voice
two overlapping voices
echo
chorus
metallic sound
late fallback
late online playback
speech continuing after cancellation
```

Record source start times to the nearest practical tenth of a second. Do not call two sources concurrent based only on perceived timbre; identify each source independently.

## 10. Speed Tests

For the confirmed failing source only, test:

```text
0.75×
1.0×
1.25×
1.5×
2.0×
```

Keep the text, voice, volume, and output device fixed. Record pitch changes separately from overlap or distortion.

Do not force the extension's Web Speech rate to match the website speed unless that is the existing behavior under test.

## 11. Output-Device Tests

When available, repeat the baseline failing and passing tests with:

1. internal speaker;
2. wired headphones;
3. Bluetooth headphones.

Before each device:

- confirm system and browser volume;
- record the exact device category;
- wait for Bluetooth codec/profile negotiation to settle;
- replay the fixed fixture;
- record device-specific differences.

A device-only result must not be classified as an extension source-code fix.

## 12. Protected-Feature Smoke Checks

After re-enabling the same extension card, confirm without deleting data:

1. word capture works;
2. Manual Add works;
3. D0/D1/D3/D7/D14 Review Queue is readable;
4. Reading History displays existing records;
5. Friends data displays;
6. keyboard isolation works;
7. left/right arrow handling remains correct;
8. page scrolling remains correct;
9. ordinary video playback is not interrupted;
10. refresh retains existing data.

Do not create or expose personal test records for evidence.

## 13. Safety and Privacy

Do not collect or include:

```text
cookies
tokens
account information
article text
saved vocabulary
personal data
browser profile files
extension storage contents
```

Use only the fixed non-personal fixtures. Crop screenshots to the minimum required control and metadata. Redact unrelated page content before sharing evidence.

Do not:

- clear site or extension data;
- reset preferences;
- remove and re-add the extension;
- change the production extension ID;
- modify candidate or production source;
- merge, release, or deploy `eae49ab`;
- claim PASS from static or mock results.

## 14. Completion Gate

A complete run must contain:

- all required metadata;
- extension-enabled and disabled website comparisons;
- actual initiating control;
- identified audio source;
- actual extension voice name;
- concurrency confirmed or excluded;
- at least one output-device result;
- completed classification;
- completed authorization decision;
- tester and reviewer sign-off.

If any required item is absent, classify the evidence:

```text
H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED
```

and authorize:

```text
BLOCKED — MORE RUNTIME EVIDENCE REQUIRED
```

## 15. Cleanup

1. Re-enable the same extension card if it was temporarily disabled.
2. Confirm its ID is unchanged.
3. Restore only temporary audio-output selection changes.
4. Close DevTools.
5. Do not clear history, site data, or extension storage.
6. Save only the redacted evidence template and approved attachments.
7. Record any uncompleted test as `NOT RUN` with a reason.
