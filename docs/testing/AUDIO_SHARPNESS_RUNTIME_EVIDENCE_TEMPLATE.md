# Audio Sharpness Runtime Evidence Template

Use with [AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md](AUDIO_SHARPNESS_WINDOWS_CHROME_RUNTIME_PROTOCOL.md).

Leave all result, classification, and authorization fields blank until the Windows/Chrome protocol is executed. Do not include cookies, tokens, account information, article text, saved vocabulary, or personal data.

## 1. Test Metadata

| Field | Value |
| --- | --- |
| Test date |  |
| Tester |  |
| Operating system |  |
| Windows build |  |
| Chrome version |  |
| Edge version |  |
| Extension version |  |
| Extension ID |  |
| Current branch or build |  |
| Output device |  |
| Browser volume |  |
| System volume |  |
| Audio enhancements state |  |
| Test word |  |
| Test sentence |  |
| Baseline speed |  |

## 2. Extension Identity and Safety

| Check | Result | Notes |
| --- | --- | --- |
| Existing installed extension card used |  |  |
| Extension ID recorded before testing |  |  |
| Extension was not uninstalled or re-added |  |  |
| Site data was not cleared |  |  |
| Extension storage was not cleared |  |  |
| Extension ID unchanged after testing |  |  |

## 3. Voice Inventory

| Voice name | Language | Default | Local service | Context/browser | Notes |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |

## 4. Actual Extension Voice

| Field | Value |
| --- | --- |
| Initiating extension control |  |
| `SpeechSynthesisVoice.name` |  |
| `SpeechSynthesisVoice.lang` |  |
| `SpeechSynthesisVoice.default` |  |
| `SpeechSynthesisVoice.localService` |  |
| Utterance rate |  |
| Utterance pitch |  |
| Utterance volume |  |
| Evidence method |  |

## 5. Runtime Results

| Test ID | Extension state | Initiating control | Audio source | Voice name | Language | Speed | Device | Sharp | Metallic/chorus | Concurrent source | Result | Notes |
|---|---|---|---|---|---|---:|---|---|---|---|---|---|
|  |  |  |  |  |  |  |  |  |  |  |  |  |

## 6. Interaction Detail

| Test | Start behavior | Stop/cancel behavior | Late or stale playback | Number of audible sources | Result | Notes |
| --- | --- | --- | --- | ---: | --- | --- |
| Single click |  |  |  |  |  |  |
| Rapid double click |  |  |  |  |  |  |
| Repeated click |  |  |  |  |  |  |
| Sentence A then B |  |  |  |  |  |  |
| Replay |  |  |  |  |  |  |
| Close panel during speech |  |  |  |  |  |  |
| Navigate during speech |  |  |  |  |  |  |

## 7. Online/Fallback Concurrency

| Condition | Online start | Fallback start | Overlap duration | Late online playback | Late fallback | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Online success |  |  |  |  |  |  |  |
| Online delay |  |  |  |  |  |  |  |
| Online failure/fallback |  |  |  |  |  |  |  |
| Late online after fallback |  |  |  |  |  |  |  |

## 8. Extension Enabled/Disabled Comparison

| Website test | Enabled result | Temporarily disabled result | Difference | Notes |
| --- | --- | --- | --- | --- |
| AIM Reader word pronunciation |  |  |  |  |
| AIM Reader sentence pronunciation |  |  |  |  |
| Website online audio |  |  |  |  |
| Website native fallback |  |  |  |  |

## 9. Output-Device Comparison

| Device | Fixed test | Voice/source | Sharp | Metallic/chorus | Concurrent source | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Internal speaker |  |  |  |  |  |  |  |
| Wired headphones |  |  |  |  |  |  |  |
| Bluetooth headphones |  |  |  |  |  |  |  |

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
- [ ] E. BROWSER SPEECH ENGINE / PLAYBACK-RATE ISSUE
- [ ] F. OPERATING-SYSTEM OR OUTPUT-DEVICE ISSUE
- [ ] G. MULTIPLE CONTRIBUTING FACTORS
- [ ] H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED

Classification rationale:

```text

```

## 13. Authorization

Select exactly one only after completing the protocol and classification:

- [ ] AUTHORIZED FOR MINIMAL PATCH
- [ ] NOT AUTHORIZED — EXTENSION IS NOT THE ROOT CAUSE
- [ ] BLOCKED — MORE RUNTIME EVIDENCE REQUIRED

Authorized target files/functions, if applicable:

```text

```

Authorized ownership boundary, if applicable:

```text

```

## 14. Sign-Off

| Role | Name | Date | Decision/notes |
| --- | --- | --- | --- |
| Tester |  |  |  |
| Independent reviewer |  |  |  |

| Final confirmation | Result |
| --- | --- |
| No existing saved data was deleted |  |
| No existing storage key was removed |  |
| The production extension ID was not changed |  |
| Candidate `eae49ab` was not merged, reverted, or extended |  |
