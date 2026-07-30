# Audio Sharpness Runtime Evidence Template

Use with [AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md](AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md).

This tracked record now contains the macOS/Chrome evidence supplied on
2026-07-30. Fields that were not supplied remain explicitly marked
`Not recorded`; they are not inferred. Do not include cookies, tokens, account
information, article text, saved vocabulary, or personal data.

## 1. Test Metadata

| Field | Value |
| --- | --- |
| Test date | 2026-07-30 evidence supplied; exact listening time not recorded |
| Tester | Not recorded |
| Operating system | macOS; exact version not recorded |
| Windows build | Not applicable |
| Chrome version | Not recorded |
| Edge version | Not tested |
| Extension version | Not recorded in the supplied runtime evidence |
| Extension ID | Not recorded |
| Current branch or build | Not recorded; source comparison used `origin/main` |
| Output device | Mac internal speakers and one additional device |
| Browser volume | Not recorded |
| System volume | Not recorded |
| Audio enhancements state | Not recorded |
| Test word | Not recorded |
| Test sentence | Not recorded |
| Baseline speed | Manual browser-default Web Speech control: rate 1 |

## 2. Extension Identity and Safety

| Check | Result | Notes |
| --- | --- | --- |
| Existing installed extension card used | Yes | Extension was temporarily enabled/disabled for isolation |
| Extension ID recorded before testing | Not recorded | Must be recorded during candidate acceptance |
| Extension was not uninstalled or re-added | Yes | No uninstall/re-add was reported |
| Site data was not cleared | Yes | No site-data reset was requested or reported |
| Extension storage was not cleared | Yes | No storage operation was requested or reported |
| Extension ID unchanged after testing | Not recorded | Must be confirmed during candidate acceptance |

## 3. Voice Inventory

| Voice name | Language | Default | Local service | Context/browser | Notes |
| --- | --- | --- | --- | --- | --- |
| Google US English | Not recorded | Not recorded | Not recorded | macOS Chrome | Confirmed available |
| Google UK English Female | Not recorded | Not recorded | Not recorded | macOS Chrome | Confirmed available |
| Google UK English Male | Not recorded | Not recorded | Not recorded | macOS Chrome | Confirmed available |
| Samantha | Not recorded | Not recorded | Not recorded | macOS Chrome | Confirmed available |

Chrome exposed 44 English voices. The complete voice metadata was not supplied.

## 4. Actual Extension Voice

| Field | Value |
| --- | --- |
| Initiating extension control | Learning Tracker Speak; candidate authorization is limited to the popup Speak path |
| `SpeechSynthesisVoice.name` | `null — browser default requested`; actual default name not exposed |
| `SpeechSynthesisVoice.lang` | `en-US` |
| `SpeechSynthesisVoice.default` | Browser-selected; exact metadata not recorded |
| `SpeechSynthesisVoice.localService` | Not recorded |
| Utterance rate | Existing popup source: `0.92`; manual default-voice control: `1` |
| Utterance pitch | Existing popup source leaves it unset; browser default is `1` |
| Utterance volume | Existing popup source leaves it unset; browser default is `1` |
| Evidence method | Supplied listening isolation plus read-only `origin/main` source trace |

## 5. Runtime Results

| Test ID | Extension state | Initiating control | Audio source | Voice name | Language | Speed | Device | Sharp | Metallic/chorus | Concurrent source | Result | Notes |
|---|---|---|---|---|---|---:|---|---|---|---|---|---|
| MAC-WEB-WORD-ENABLED | Enabled | AIM Reader word control | Website pronunciation | Not applicable | Not recorded | Not recorded | Internal speaker | No | No | No difference attributed to extension | PASS | Website word pronunciation normal |
| MAC-WEB-SENTENCE-ENABLED | Enabled | AIM Reader sentence control | Website pronunciation | Not applicable | Not recorded | Not recorded | Internal speaker | No | No | No difference attributed to extension | PASS | Website sentence pronunciation normal |
| MAC-WEB-AUDIO-DISABLED | Disabled | AIM Reader controls | Website pronunciation | Not applicable | Not recorded | Not recorded | Internal speaker | No | No | Not observed | PASS | Disabling Learning Tracker did not change website audio |
| MAC-EXT-SPEAK-SINGLE | Enabled | Learning Tracker Speak | Browser Web Speech | Browser default | en-US | Existing popup source `0.92` | Internal speaker | Yes, extreme | No primary chorus observation | Not confirmed | FAIL | Sharp on one click |
| MAC-DEFAULT-TTS-CONTROL | Not applicable | Manual Web Speech utterance | Browser Web Speech | Browser default | en-US | 1 | Internal speaker | Yes, extreme | No | Not applicable | FAIL | pitch 1, volume 1 |
| MAC-EXT-SPEAK-RAPID | Enabled | Learning Tracker Speak | Browser Web Speech | Browser default | en-US | Existing popup source `0.92` | Internal speaker | Yes, same voice | Overlap not primary | Not confirmed | FAIL | Rapid clicking did not change the observed symptom |
| MAC-EXT-SPEAK-OTHER-DEVICE | Enabled | Learning Tracker Speak | Browser Web Speech | Browser default | en-US | Existing popup source `0.92` | Additional device | Yes, same result | Overlap not primary | Not confirmed | FAIL | Output-device difference excluded |

## 6. Interaction Detail

| Test | Start behavior | Stop/cancel behavior | Late or stale playback | Number of audible sources | Result | Notes |
| --- | --- | --- | --- | ---: | --- | --- |
| Single click | Extremely sharp browser-default voice | Not recorded | Not recorded | One primary voice perceived; objective count not recorded | FAIL | Root symptom reproduced |
| Rapid double click | Same extremely sharp voice | Not recorded | Not recorded | Overlap was not the primary observation | FAIL | Exact source count not recorded |
| Repeated click | Same extremely sharp voice | Not recorded | Not recorded | Overlap was not the primary observation | FAIL | Exact source count not recorded |
| Sentence A then B | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | Candidate acceptance required |
| Replay | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | Candidate acceptance required |
| Close panel during speech | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | Candidate acceptance required |
| Navigate during speech | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | Candidate acceptance required |

## 7. Online/Fallback Concurrency

| Condition | Online start | Fallback start | Overlap duration | Late online playback | Late fallback | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Online success | Website sentence audio normal | Not isolated | Not observed | Not observed | Not observed | PASS | Website source was normal |
| Online delay | Not recorded | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | |
| Online failure/fallback | Not recorded | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | |
| Late online after fallback | Not recorded | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | |

## 8. Extension Enabled/Disabled Comparison

| Website test | Enabled result | Temporarily disabled result | Difference | Notes |
| --- | --- | --- | --- | --- |
| AIM Reader word pronunciation | Normal | Normal | None | Extension not causal for this path |
| AIM Reader sentence pronunciation | Normal | Normal | None | Extension not causal for this path |
| Website online audio | Normal sentence audio observed | Normal after disabling extension | None | Online/fallback subpath not instrumented |
| Website native fallback | Not isolated | Not isolated | Unknown | No conclusion |

## 9. Output-Device Comparison

| Device | Fixed test | Voice/source | Sharp | Metallic/chorus | Concurrent source | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Internal speaker | Learning Tracker Speak | Browser default Web Speech | Yes, extreme | Overlap not primary | Not confirmed | FAIL | |
| Additional device, type not recorded | Learning Tracker Speak | Browser default Web Speech | Yes, same result | Overlap not primary | Not confirmed | FAIL | Output-device difference excluded |
| Wired headphones | Not recorded | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | |
| Bluetooth headphones | Not recorded | Not recorded | Not recorded | Not recorded | Not recorded | NOT RUN | |

## 10. Protected-Feature Results

| Feature | Result | Notes |
| --- | --- | --- |
| Word capture |  |  |
| Manual Add |  |  |
| D0/D1/D3/D7/D14 Review Queue |  |  |
| Reading History |  |  |
| Friends data |  |  |
| Keyboard isolation |  |  |
| Left/right arrow handling |  |  |
| Page scrolling |  |  |
| Ordinary video playback |  |  |
| Refresh data retention |  |  |

## 11. Evidence Attachments

| Evidence ID | Type | Redacted filename or reference | Supports test ID | Notes |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## 12. Final Classification

Select exactly one only after completing the protocol:

- [ ] A. CONFIRMED EXTENSION BUG
- [ ] B. LIKELY EXTENSION BUG
- [ ] C. CONFIRMED AIM READER / WEBSITE AUDIO ISSUE
- [ ] D. LIKELY AIM READER / WEBSITE AUDIO ISSUE
- [x] E. BROWSER SPEECH ENGINE / PLAYBACK-RATE ISSUE
- [ ] F. OPERATING-SYSTEM OR OUTPUT-DEVICE ISSUE
- [ ] G. MULTIPLE CONTRIBUTING FACTORS
- [ ] H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED

Classification rationale:

```text
Website pronunciation remained normal with the extension enabled and disabled.
Learning Tracker Speak and a manual browser-default Web Speech utterance were
both extremely sharp. The result persisted across two output devices. Rate,
pitch, and volume at 1/1/1 did not remove the symptom in the manual control.
The evidence therefore supports the browser-selected default speech voice,
not AIM Reader website audio or output-device ownership.
```

## 13. Authorization

Select exactly one only after completing the protocol and classification:

- [x] AUTHORIZED FOR MINIMAL PATCH
- [ ] NOT AUTHORIZED — EXTENSION IS NOT THE ROOT CAUSE
- [ ] BLOCKED — MORE RUNTIME EVIDENCE REQUIRED

Authorized target files/functions, if applicable:

```text
speech.js: deterministic natural-English resolver, bounded voice loading,
stale-request rejection, and extension-owned utterance tracking
popup.js: integrate only the evidenced popup Speak path and popup cleanup
```

Authorized ownership boundary, if applicable:

```text
Learning Tracker popup-owned Web Speech only. Do not alter AIM Reader website
audio, content-page or review-page speech, ordinary media, accessibility
speech, storage, or saved data.
```

## 14. Sign-Off

| Role | Name | Date | Decision/notes |
| --- | --- | --- | --- |
| Tester | Not recorded | 2026-07-30 evidence supplied | Runtime observations accepted as user-provided evidence |
| Independent reviewer | Not recorded | 2026-07-30 | Narrow popup patch explicitly authorized by the task |

| Final confirmation | Result |
| --- | --- |
| No existing saved data was deleted | Confirmed by task boundary |
| No existing storage key was removed | Confirmed by source-diff boundary |
| The production extension ID was not changed | No manifest or installation change performed |
| Candidate `eae49ab` was not merged, reverted, or extended | Confirmed |
