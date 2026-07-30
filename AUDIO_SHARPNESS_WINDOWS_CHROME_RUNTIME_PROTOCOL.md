# Audio Sharpness Windows/Chrome Runtime Protocol

## Purpose

This protocol is written so a non-developer can follow it step by step. Use it
to determine whether the reported sharp, piercing,
metallic, distorted, or overlapping audio belongs to:

- the Learning Tracker extension;
- AIM Reader online sentence audio;
- AIM Reader device-native fallback;
- Chrome's Web Speech engine or a particular installed voice;
- playback speed;
- Windows audio processing or the output device;
- multiple contributing factors.

This is an evidence-collection procedure, not authorization to patch or merge
audio code.

## Safety Rules

- Use the authoritative Windows/Chrome environment.
- Do not delete and re-add the production extension.
- Do not clear browsing data, extension storage, site storage, or saved
  Learning Tracker data.
- Do not change, rename, delete, migrate, import, or export a storage key.
- Do not modify extension source, `manifest.json`, or version metadata during
  the primary isolation run.
- Do not install another extension or dependency.
- Do not merge Draft PR #1.
- Do not use real private article text in the evidence record.
- Do not copy cookies, tokens, signed media URLs, account identifiers, or full
  network requests into the evidence record.
- Use a fresh diagnostic Chrome profile for candidate-build comparison. Keep
  production user data out of that profile.
- Stop if the extension ID changes unexpectedly or any saved data appears
  missing.

Record every result in
[`AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md`](AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md).

## 1. Establish the Fixed Test Conditions

Choose and record:

| Fixed condition | Tester entry |
| --- | --- |
| One non-sensitive English word | |
| One short non-sensitive English sentence | |
| One AIM Reader sentence label whose online playback is repeatable | |
| Chrome volume | |
| Windows system volume | |
| Output device | |
| AIM Reader voice/accent preference | |
| AIM Reader sentence speed | 1.0× |

Use the same stimuli and settings for every comparison. Do not change more
than one variable between adjacent cases.

## 2. Record the Environment Before Listening

1. Open `chrome://version` and record only:
   - Chrome version;
   - Windows version;
   - profile type: production or fresh diagnostic.
2. Open `chrome://extensions`.
3. Record the Learning Tracker:
   - extension ID;
   - enabled/disabled state;
   - displayed version;
   - loaded folder path with the Windows username redacted;
   - confirmation that the existing production extension card was not
     reloaded, removed, or re-added.
4. Record the current repository commit with:

   ```powershell
   git rev-parse HEAD
   git status --short
   ```

5. Confirm the source tree is clean before the test.
6. Confirm the extension has not been removed and re-added.

Expected repository state for the public baseline is commit
`b60f58cc0ff599310ca8ddcce66f4977bdc962dd`. The Draft PR candidate began at
`eae49abc53b4b8612c9a648c51fb0a3f4281f6e4`. Record the actual commit rather
than assuming either value is current.

## 3. Capture the Chrome Voice Inventory

Open DevTools for the exact context being tested. For the popup or review
workspace, inspect that extension page. For AIM Reader content-script speech,
select the extension content-script execution context rather than the website
page context.

Run this read-only snippet:

```js
speechSynthesis.getVoices().map((voice, index) => ({
  index,
  name: voice.name,
  lang: voice.lang,
  default: voice.default,
  localService: voice.localService
}));
```

If the list is empty, wait for `voiceschanged` and run it once more. Record the
English and Chinese candidates, the default voice, and whether each is local.
Do not infer the voice from its gender or accent label.

For the Draft PR candidate only, in the relevant extension execution context,
record the helper's selected English voice:

```js
(() => {
  const voice = globalThis.AimReadSpeech?.selectVoice(
    speechSynthesis.getVoices(),
    "en-US"
  );
  return voice
    ? {
        name: voice.name,
        lang: voice.lang,
        default: voice.default,
        localService: voice.localService
      }
    : null;
})();
```

A `null` result is evidence; do not force a different voice during the case.

## 4. Primary Listening Sequence at 1.0×

Wait for all sound to stop between cases. Use one click unless the case
explicitly tests rapid input.

| Case ID | Action | Extension | Expected evidence |
| --- | --- | --- | --- |
| EXT-CONTENT-WORD | Use the Learning Tracker's in-page word Speak control | Enabled | Audible classification and speech state |
| EXT-CONTENT-SENTENCE | Use the Learning Tracker's in-page sentence/selection Speak control | Enabled | Same fixed sentence; voice information |
| EXT-POPUP-WORD | Use popup Speak for the fixed word | Enabled | Popup-context voice and audible result |
| EXT-REVIEW-WORD | Use Review workspace Speak for the fixed word | Enabled | Review-context voice and audible result |
| WEB-WORD | Use AIM Reader's own word pronunciation | Enabled | Website-owned word-audio result |
| WEB-SENTENCE-ONLINE | Use AIM Reader's online sentence audio | Enabled | Media player state and audible result |
| WEB-SENTENCE-FALLBACK | Use the website's device fallback only when it occurs naturally or through a documented website control | Enabled | Fallback identity and speech state |
| SYSTEM-SPEECH | Use the same installed Windows/Chrome voice outside AIM Reader | Not applicable | Whether the voice alone reproduces sharpness |
| ORDINARY-MEDIA | Play a short non-sensitive local/system sample | Not applicable | Whether ordinary audio is also affected |

Do not force website fallback by blocking unknown endpoints. If fallback cannot
be identified safely, mark the case `NOT AVAILABLE`.

For each case, classify the sound as:

- normal;
- high-pitch voice;
- metallic timbre;
- clipping/distortion;
- duplicate/chorus;
- short sharp beep;
- rate-related artifact;
- device-only artifact;
- unknown.

## 5. Extension Enable/Disable Isolation

Use the same AIM Reader account, page, sentence, 1.0× speed, output device, and
volume.

1. With the existing extension enabled, run `WEB-WORD`,
   `WEB-SENTENCE-ONLINE`, and `WEB-SENTENCE-FALLBACK` when available.
2. In `chrome://extensions`, toggle the existing Learning Tracker card off.
   Do not remove it.
3. Reload the same AIM Reader page.
4. Repeat the three website-owned cases.
5. Re-enable the same extension card and reload the same AIM Reader page once.
6. Confirm the extension ID is unchanged.
7. Confirm old Learning Tracker records are still visible.

Interpretation:

- symptom disappears only when the extension is disabled:
  extension interaction is plausible;
- symptom remains with the extension disabled:
  website, browser, OS, or device ownership is more plausible;
- result varies between runs without a controlled change:
  mark inconclusive and repeat once.

## 6. Concurrent-Source Evidence

While the symptom is audible, open DevTools for the AIM Reader page and run
the following read-only diagnostic. It reports only the media source type and
origin, never the private URL path or query:

```js
(() => {
  const mediaOrigin = (value) => {
    if (!value) return "";
    if (value.startsWith("blob:")) return "blob:";
    if (value.startsWith("data:")) return "data:";
    try {
      return new URL(value, location.href).origin;
    } catch {
      return "unparseable";
    }
  };
  const media = [...document.querySelectorAll("audio, video")];
  return {
    speech: {
      speaking: speechSynthesis.speaking,
      pending: speechSynthesis.pending,
      paused: speechSynthesis.paused
    },
    activeAudioElementCount: media.filter(
      (element) => element.tagName === "AUDIO" && !element.paused && !element.ended
    ).length,
    media: media.map((element, index) => ({
      index,
      tag: element.tagName,
      sourceTypeOrOrigin: mediaOrigin(element.currentSrc || element.src),
      paused: element.paused,
      ended: element.ended,
      currentTime: Number(element.currentTime.toFixed(3)),
      playbackRate: element.playbackRate,
      volume: element.volume,
      muted: element.muted,
      preservesPitch: "preservesPitch" in element ? element.preservesPitch : null
    }))
  };
})();
```

Do not separately copy `src` or `currentSrc`; it may contain a signed or
private URL. The snippet deliberately reduces it to `blob:`, `data:`, or a
network origin.

Repeat in each relevant frame using the DevTools execution-context selector.

Also open Chrome DevTools **Media** and record:

- number of active players;
- whether two players are active during one click;
- playback rate;
- start/stop timestamps;
- whether speech synthesis is speaking at the same moment.

Objective duplicate evidence requires more than hearing a metallic tone.
Record an event timeline that shows two active sources or two playback starts
for one user action.

## 7. Speed Isolation

Use the same AIM Reader sentence, website voice, output device, and volume.
Run in this order:

1. 1.0×
2. 0.75×
3. 1.25×
4. 1.5×
5. 2.0×

If AIM Reader offers 0.25× or 0.5× and the issue appears only at slow speed,
record those as optional additional cases.

For every rate, record:

- selected UI speed;
- observed media `playbackRate`;
- `preservesPitch`, when exposed;
- whether changing speed restarts playback;
- whether a second source begins;
- audible classification.

Return to 1.0× before beginning the next isolation group.

## 8. Rapid-Input and Transition Cases

At 1.0×:

1. click one extension Speak control once;
2. rapidly double-click the same control;
3. click the same control repeatedly while the first playback is active;
4. start sentence A, then immediately start sentence B;
5. replay sentence A after it finishes;
6. change website speed while sentence audio is playing;
7. close the extension panel during extension-owned playback;
8. repeat online audio after a delayed load;
9. repeat fallback only if it can be identified safely.

Expected:

```text
one intended action
→ one owned playback path
→ stale playback does not start later
→ no unexplained chorus or pitch jump
```

Record actual start and stop times. Do not add delays or patches during the
test.

## 9. Output-Device Isolation

Repeat the single most reliable failing case on available devices:

1. Windows internal speakers;
2. wired headphones;
3. Bluetooth headphones;
4. a second browser only if already installed and no new extension is needed.

Keep source, voice, speed, and volume constant. Record Bluetooth codec or audio
enhancement state only if already visible; do not change Windows enhancement
settings during the primary comparison.

A symptom limited to one device must be classified separately from an
extension defect.

## 10. Baseline Versus Draft PR Candidate

Perform this section only after the primary isolation run, in a fresh
diagnostic Chrome profile with no real Learning Tracker data.

1. Prepare two clean repository copies:
   - public baseline commit;
   - exact Draft PR candidate commit.
2. Verify each commit and clean status before loading it.
3. Load each copy once as an unpacked extension in the diagnostic profile.
4. Record both diagnostic extension IDs. They may differ because the folders
   differ; do not confuse this with the production extension ID.
5. Run only the fixed extension-owned word and sentence cases.
6. Record the actual candidate-selected voice, rate, pitch, and result.
7. Do not promote, merge, or copy the candidate into the production profile.

The comparison may show whether the candidate changes the symptom. It does not
by itself authorize merge; protected-feature regression checks and independent
review are still required.

## 11. Protected-Feature Smoke Check

After re-enabling the production extension, confirm without deleting data:

- word capture works;
- Manual Add works;
- existing D0 / D1 / D3 / D7 / D14 Review Queue entries remain visible;
- Reading History still shows old records;
- Friends records still display;
- keyboard isolation still works;
- ordinary website media is not interrupted;
- extension ID is unchanged;
- browser refresh does not lose data.

Do not create destructive test records in the production profile.

## 12. Decision Rules

Use these rules only to interpret completed observations. Do not convert them
into a final conclusion before the matching runtime case is recorded.

```text
sharpness disappears when extension is disabled
→ extension interaction is plausible

sharpness remains with extension disabled
→ extension is probably not the root cause

only one specific system voice is sharp
→ browser or OS voice selection is likely

problem occurs only above 1.0×
→ rate or resampling is likely

two active audio paths are confirmed
→ playback race or overlap is likely

problem occurs in ordinary media too
→ output device or OS audio path is likely
```

These are routing rules, not implementation authorization.

## 13. Completion and Decision Gate

The evidence package is complete only when it contains:

- exact Chrome, Windows, extension, commit, and device identity;
- fixed word and sentence;
- full relevant voice inventory and selected/default voice;
- enabled/disabled comparison;
- online/fallback separation or `NOT AVAILABLE` with reason;
- 1.0× baseline and speed matrix;
- speech/media concurrency snapshots;
- output-device comparison when available;
- protected-feature smoke result;
- evidence-based classification with counter-evidence.

Keep the audit at:

```text
H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED
BLOCKED — MORE RUNTIME EVIDENCE REQUIRED
DO NOT MERGE DRAFT PR #1
```

until an independent review of the completed record establishes root cause and
the smallest safe ownership boundary.
