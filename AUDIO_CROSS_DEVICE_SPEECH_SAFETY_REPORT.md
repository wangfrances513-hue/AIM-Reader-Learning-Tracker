# Cross-Device Speech Safety Patch Report

## 1. Status

```text
PASS — UNSAFE REMOTE/DEFAULT SPEECH BLOCKED; MANUAL MULTI-DEVICE ACCEPTANCE REQUIRED
```

This is a candidate patch on `fix/trusted-local-speech-gate`, created from
`origin/main` commit `cd42e668ecc9b5d7c2e07120756be41d0a5d90b4`.
It must remain a Draft pull request until the Mac and Windows/Chrome listening
checks in this report are completed.

## 2. Original Cross-Device Risk

The previously accepted macOS behavior selected:

```text
Samantha
en-US
localService: true
rate: 1
pitch: 1
volume: 1
```

That fixed the reported sharp voice on the tested Mac, but the resolver still
allowed nonlocal English voices and ultimately allowed a null voice. A null
voice lets Chrome choose its browser default. Voice inventories vary between
devices, so the tested Mac result did not guarantee safe behavior for another
user.

The standalone Review workspace also had a separate non-ASCII path that
created a `zh-CN` utterance directly and bypassed the shared controller.

## 3. Confirmed Google-Only Behavior Before This Patch

The pre-patch cross-device simulation established:

```text
Google US English only, localService: false
→ selected automatically
→ one utterance submitted

Google UK English only, localService: false
→ selected automatically
→ one utterance submitted

remote Samantha only, localService: false
→ selected automatically
→ one utterance submitted
```

Runtime evidence on the test Mac had also shown that nonlocal
`Google US English / en-US` remained sharp and unnatural. The local Samantha
voice was the accepted natural alternative on that device.

## 4. Confirmed Browser-Default Behavior Before This Patch

Before this patch, an empty or novelty-only eligible voice list could continue
with `utterance.voice` unset:

```text
selected voice is null
→ construct SpeechSynthesisUtterance
→ call speechSynthesis.speak()
→ Chrome chooses its default voice
```

The earlier macOS listening investigation reproduced the sharp sound with the
browser-default voice at `rate = 1`, `pitch = 1`, and `volume = 1`.

## 5. Trusted-Local Voice Policy

Automatic English pronunciation now considers a voice only when all three
conditions are true:

```text
localService === true
language begins with en
voice is not in the novelty/effect exclusion list
```

Eligible voices are chosen deterministically in this order:

1. local Samantha with `en-US`;
2. another normal local `en-US` voice;
3. local Daniel with `en-GB`;
4. another normal local `en-GB` voice;
5. another normal local English voice.

Fallback candidates are sorted by normalized name, language, and `voiceURI`.
Reversing the voice array therefore does not change the selected distinguishable
voice. Candidates whose name, language, locality, and `voiceURI` are all
identical are behaviorally equivalent.

The controller never automatically selects a nonlocal Google voice, remote
Samantha, another remote English voice, a novelty/effect voice, or an unset
browser-default voice.

## 6. Fail-Closed Behavior

When no eligible local English voice exists, the controller:

```text
does not construct SpeechSynthesisUtterance
does not call speechSynthesis.speak()
returns false
records blockedReason: no-trusted-local-english-voice
```

The diagnostic record contains only request and voice-selection metadata. It
does not contain the requested text, saved vocabulary, article content,
account data, cookies, or tokens.

The controller waits at most 1200 ms for a trusted local voice. An initial
remote-only voice list does not prematurely complete that wait. The
`voiceschanged` listener is removed on a trusted result, timeout, or request
invalidation.

## 7. Affected Entrypoints and User Message

The same fail-closed result is handled by:

- popup Speak;
- AIM Reader content-page Speak;
- in-page Review Queue Speak;
- standalone Review workspace Speak.

The user-facing blocked message is:

```text
No safe local English voice is available. Install or download an English system voice, then reload Chrome.
未找到安全的本地英语语音。请先安装或下载系统英语语音，然后重新加载 Chrome。
```

Technical diagnostic identifiers are not shown to ordinary users.

The standalone Review workspace no longer has a direct non-ASCII
`speechSynthesis` path. Unicode Latin labels such as `café`, `naïve`,
`résumé`, and `coöperate` use the shared English controller. CJK-only,
Cyrillic, Arabic, numeric-only, and mixed unsupported-script labels stop
without invoking browser-default speech. This patch does not add a
multilingual TTS system.

## 8. Files Changed

Runtime:

- `speech.js`
- `popup.js`
- `content.js`
- `review.js`

Tests:

- `tests/speech.test.js`
- `tests/popup-speech.test.js`
- `tests/speech-entrypoints.test.js`

Documentation:

- `AUDIO_CROSS_DEVICE_SPEECH_SAFETY_REPORT.md`

No other file is in the candidate diff.

## 9. Tests Added and Preserved

The automated suite now proves:

- local Samantha is selected and submits one utterance;
- a normal Windows local `en-US` voice submits one utterance;
- a normal local `en-GB` voice submits one utterance;
- Google US English remote-only submits zero utterances;
- Google UK English remote-only submits zero utterances;
- remote Samantha-only submits zero utterances;
- another remote English-only list submits zero utterances;
- a remote browser-default voice submits zero utterances;
- an empty list submits zero utterances;
- a novelty-only list submits zero utterances;
- remote-only `voiceschanged` events keep waiting for a trusted local voice;
- missing or non-boolean `localService` trust markers fail closed;
- a remote-only nonzero wait times out closed and removes its listener;
- an otherwise identical local-voice tie is resolved by `voiceURI`;
- blocked diagnostics do not contain the spoken test word;
- all four extension entrypoints surface fail-closed behavior;
- precomposed and decomposed Unicode Latin Review labels route through the
  shared controller;
- unsupported-script Review labels invoke neither the shared controller nor
  direct browser speech, and the visible status shows the safe error.

Existing tests continue to cover deterministic Samantha priority,
`rate/pitch/volume = 1/1/1`, duplicate suppression, different-word
replacement, stale-request rejection, owned cancellation, listener cleanup,
popup cleanup, and packaged script loading order.

## 10. Syntax and Automated Test Results

Runtime:

```text
Node: v24.14.0
node --test tests/*.test.js
34 passed
0 failed
```

Individual syntax checks:

```text
speech.js: PASS
popup.js: PASS
content.js: PASS
review.js: PASS
tests/speech.test.js: PASS
tests/popup-speech.test.js: PASS
tests/speech-entrypoints.test.js: PASS
```

Static checks:

```text
git diff --check: PASS
direct runtime speechSynthesis.speak outside speech.js: none
Review direct zh-CN/default-speech bypass: removed
global audio monkey patch: none
external dependency added: none
```

## 11. Manifest and Permission Confirmation

`manifest.json` is byte-for-byte identical to `origin/main`.

```text
manifest version: 1.3.6.2
manifest version name: V1.3.6.2 Stable
permissions: activeTab, alarms, contextMenus, notifications, scripting, storage
host scope: only the existing aim-read.top HTTP/HTTPS patterns
```

No permission, host permission, content-script order, extension name, version,
or identity field changed.

## 12. Storage and Saved-Data Confirmation

`storage.js` is byte-for-byte identical to `origin/main`.

- No storage key was added, removed, renamed, rewritten, or migrated.
- No saved record was read for diagnostics.
- No saved data was cleared or deleted.
- Word capture, Manual Add, D0/D1/D3/D7/D14 Review Queue, Reading History,
  Friends tracking, and saved-data readers were not modified.

## 13. Mac Manual Checklist

The feature branch is physically stored in:

```text
/Users/fanwang/Documents/AIM-Reader-GitHub-Publish-v1.3.6.2-Mac/repo
```

Because an unpacked extension's ID and storage can depend on its absolute path,
test this worktree only in an isolated test Chrome profile or an already
approved disposable candidate card. Do not repoint, remove, or re-add a
data-bearing production card, and do not assume that the previously accepted
`repo-macos-natural-voice-candidate` card is this branch.

1. In the isolated test environment, open `chrome://extensions` and enable
   Developer mode.
2. Load or reload the unpacked extension from the exact path above.
3. Refresh the AIM Reader page.
4. Use the same non-private word `education` for every comparison.
5. Test popup Speak, B content-page Speak, C in-page Review Queue Speak, and
   standalone Review workspace Speak.
6. Confirm the natural local Samantha voice remains in use and no sharp voice
   is heard.
7. Test one click, a rapid double click, and two different words in sequence.
8. Confirm popup close and Review close request cleanup only while the
   controller tracks an extension-created utterance.
9. Separately confirm AIM Reader website sentence/word audio, video, and
   unrelated system speech are not interrupted.
10. Recheck word capture, Manual Add, all review stages, Reading History,
    Friends tracking, keyboard isolation, popup open/close, and saved-data
    persistence.

Record Chrome version, extension ID, loaded path, output device, selected voice
name/language/localService, and PASS/FAIL for each entrypoint. Do not record
private article text or saved vocabulary.

## 14. Windows/Chrome Manual Checklist

1. Fetch the same Draft PR branch in a clean test checkout.
2. Load that checkout as an unpacked extension; do not replace a production
   profile or delete saved data.
3. Confirm a normal local Microsoft English voice is installed and exposed
   with `localService: true`.
4. Reload the extension and refresh AIM Reader.
5. Test `education` through popup, content-page, in-page Review Queue, and
   standalone Review.
6. Confirm one local English voice is selected, nonlocal Google voices are not
   selected, and no browser-default fallback occurs.
7. Listen on the internal speaker and one available headphone/output device.
8. Repeat the lifecycle and protected-feature regression checks from the Mac
   checklist.

Record Chrome version, Windows version, extension ID, loaded path, voice name,
language, `localService`, output device, and PASS/FAIL. Naturalness must be
accepted by a listener; static tests cannot certify perceived voice quality.

## 15. Google-Only and Default-Voice Blocked-Path Checklist

Automated simulation result:

```text
Google US English only (remote): false, 0 utterances
Google UK English only (remote): false, 0 utterances
remote Samantha only: false, 0 utterances
other remote English only: false, 0 utterances
remote browser default only: false, 0 utterances
empty voice list: false, 0 utterances
novelty-only list: false, 0 utterances
```

For a real device or controlled Chrome profile with no eligible local English
voice:

1. click each extension Speak entrypoint once;
2. confirm no audio is produced;
3. confirm the bilingual safe-local-voice message appears;
4. confirm the website's own audio still works independently;
5. install/download a normal local English system voice;
6. restart or reload Chrome and the extension;
7. confirm pronunciation becomes available only after the voice is exposed as
   `localService: true`.

## 16. Rollback and Remaining Limitation

Before merge, rollback is simply to close the Draft PR and continue using
`main`; no storage or profile action is needed. If this candidate is later
merged and a concrete regression is found, revert its single patch commit with
a normal Git revert. Do not clear storage, remove the extension, or alter the
extension ID.

The first remaining limitation is perceptual: `localService: true` prevents
remote and browser-default fallback risk, but it cannot guarantee that every
operating-system voice sounds natural to every listener. Mac and
Windows/Chrome listening acceptance therefore remains mandatory before merge.

The second limitation is the Web Speech cancellation API. The controller calls
the global browser `speechSynthesis.cancel()` only while it tracks an
extension-created utterance, but browsers do not expose per-utterance
cancellation. Manual acceptance must therefore verify that page or
accessibility speech started concurrently is not unexpectedly interrupted.

No existing saved data was deleted.
No existing storage key was removed.
The production extension ID was not changed.
