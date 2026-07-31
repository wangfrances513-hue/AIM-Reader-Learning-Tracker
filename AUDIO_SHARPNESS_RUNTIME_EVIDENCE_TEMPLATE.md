# Audio Sharpness Runtime Evidence Template

Copy this template for one Windows/Chrome diagnostic session. Do not overwrite
previous sessions. Suggested filename:

```text
AUDIO_SHARPNESS_RUNTIME_EVIDENCE_YYYY-MM-DD_SESSION-N.md
```

Do not include private article text, cookies, tokens, signed media URLs,
account identifiers, browser-profile exports, or saved Learning Tracker data.

## 1. Session Identity

| Field | Recorded value |
| --- | --- |
| Tester | |
| Local date/time and timezone | |
| Windows version/build | |
| Chrome version | |
| Edge version, if tested | |
| Profile type: production/fresh diagnostic | |
| Output device | |
| Windows volume | |
| Chrome/site volume | |
| Repository path, with Windows username redacted | |
| Git commit SHA | |
| Git status clean: yes/no | |
| Extension ID | |
| Extension version | |
| Extension enabled: yes/no | |
| AIM Reader voice/accent preference | |
| AIM Reader starting speed | 1.0× |
| AIM Reader page type, no private title | |

## 2. Safety Confirmation

Mark each item `YES`, `NO`, or `NOT APPLICABLE`.

| Control | Result | Notes |
| --- | --- | --- |
| Production extension was not deleted or re-added | | |
| Extension ID remained unchanged | | |
| No browser or extension storage was cleared | | |
| No storage key or saved data was changed intentionally | | |
| No source or manifest file was edited during primary isolation | | |
| No dependency or unrelated extension was installed | | |
| Draft PR #1 remained unmerged | | |
| Evidence contains no private content or credentials | | |

Stop the session and explain any `NO`.

## 3. Fixed Stimuli

| Stimulus | Non-sensitive test value |
| --- | --- |
| Fixed English word | |
| Fixed English sentence | |
| AIM Reader test sentence label, not full private text | |
| Ordinary-media sample description | |

## 4. Voice Inventory

### English voices

| Index | Voice name | Language | Default | Local service |
| --- | --- | --- | --- | --- |
| | | | | |

### Chinese voices

| Index | Voice name | Language | Default | Local service |
| --- | --- | --- | --- | --- |
| | | | | |

### Voice used or selected

| Surface | `utterance.voice` or helper-selected name | Language | Rate | Pitch | Evidence quality |
| --- | --- | --- | --- | --- | --- |
| Public baseline content | | en-US | 0.92 | browser default | |
| Public baseline popup | | en-US | 0.92 | browser default | |
| Public baseline review | | | browser default | browser default | |
| Draft PR candidate content | | en-US | 0.86 | 0.95 | |
| Draft PR candidate popup | | en-US | 0.86 | 0.95 | |
| Draft PR candidate review | | | 0.86 | 0.95 | |
| AIM Reader device fallback | | | | | |

If `utterance.voice` is `null`, record exactly
`null — browser default requested`. Do not invent the actual voice name.

## 5. Primary Isolation Matrix

Use:

- `PASS`: expected normal audio, no reported symptom;
- `FAIL`: symptom reproduced;
- `NOT AVAILABLE`: path or device could not be isolated;
- `INCONCLUSIVE`: result varied or ownership could not be separated.

| Test ID | Extension state | Audio source | Voice name | Language | Speed | Output device | Sharpness | Metallic/chorus | Concurrent tracks | Result | Notes/evidence file |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EXT-CONTENT-WORD | enabled | extension | | | N/A | | | | | | |
| EXT-CONTENT-SENTENCE | enabled | extension | | | N/A | | | | | | |
| EXT-POPUP-WORD | enabled | extension | | | N/A | | | | | | |
| EXT-REVIEW-WORD | enabled | extension | | | N/A | | | | | | |
| WEB-WORD | enabled | website | | | N/A | | | | | | |
| WEB-SENTENCE-ONLINE | enabled | website | | | 1.0× | | | | | | |
| WEB-SENTENCE-FALLBACK | enabled | website/device | | | 1.0× | | | | | | |
| WEB-WORD | disabled | website | | | N/A | | | | | | |
| WEB-SENTENCE-ONLINE | disabled | website | | | 1.0× | | | | | | |
| WEB-SENTENCE-FALLBACK | disabled | website/device | | | 1.0× | | | | | | |
| SYSTEM-SPEECH | N/A | Chrome/Windows | | | N/A | | | | | | |
| ORDINARY-MEDIA | N/A | OS/media player | N/A | N/A | 1.0× | | | | | | |

## 6. Speed Matrix

| Speed | UI value | Observed `playbackRate` | `preservesPitch` | Restart on change | Second source observed | Result/classification |
| --- | --- | --- | --- | --- | --- | --- |
| 0.75× | | | | | | |
| 1.0× | | | | | | |
| 1.25× | | | | | | |
| 1.5× | | | | | | |
| 2.0× | | | | | | |
| Optional 0.25×/0.5× | | | | | | |

## 7. Rapid-Input and Transition Matrix

| Case | Expected playback count | Observed starts | Overlap | Result/classification |
| --- | --- | --- | --- | --- |
| One click | 1 | | | |
| Rapid double-click | One current owned path | | | |
| Repeated click while active | One current owned path | | | |
| Sentence A then B | One current owned path | | | |
| Replay after completion | One new path | | | |
| Change speed while playing | Website-defined restart, no overlap | | | |
| Close panel during playback | Extension-defined cleanup, no stale restart | | | |
| Delayed online audio | No online/fallback overlap | | | |

## 8. Concurrent-Source Snapshot

Capture this section while the symptom is audible.

| Timestamp | User action | `speaking` | `pending` | Active media players | Player rates | Source ownership | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

Objective duplicate evidence:

- [ ] Two media players active for one action.
- [ ] Media player and speech synthesis active together for one action.
- [ ] Two speech starts recorded for one action.
- [ ] No objective duplicate source was recorded.

Explain:

>

## 9. Extension Enable/Disable Comparison

| Controlled variable | Enabled result | Disabled result | Same setting confirmed |
| --- | --- | --- | --- |
| AIM Reader page/sentence | | | |
| Website voice/accent | | | |
| Speed | | | |
| Output device | | | |
| Windows/Chrome volume | | | |
| Audible symptom | | | |
| Media/speech concurrency | | | |

Ownership interpretation:

>

Counter-evidence:

>

## 10. Output-Device Matrix

| Device | Same source/voice/speed confirmed | Result/classification | Device-only difference |
| --- | --- | --- | --- |
| Internal speakers | | | |
| Wired headphones | | | |
| Bluetooth headphones | | | |
| Other already-installed browser | | | |

## 11. Baseline Versus Draft PR Candidate

Use only a fresh diagnostic profile without real user data.

| Build | Commit | Diagnostic extension ID | Selected/default voice | Word result | Sentence result | Protected smoke result |
| --- | --- | --- | --- | --- | --- | --- |
| Public baseline | | | | | | |
| Draft PR candidate | | | | | | |

Did the candidate change the reported symptom?

>

Does the comparison establish root cause, or only correlation?

>

## 12. Protected-Feature Smoke Check

| Protected feature | PASS/FAIL/NOT RUN | Notes |
| --- | --- | --- |
| Word capture | | |
| Manual Add | | |
| D0 / D1 / D3 / D7 / D14 Review Queue | | |
| Existing Reading History | | |
| Friends records | | |
| Keyboard isolation | | |
| Ordinary website media not interrupted | | |
| Refresh preserves existing records | | |
| Production extension ID unchanged | | |

## 13. Evidence Attachments

List only sanitized evidence. Use SHA-256 so later reviewers can verify that
the files did not change.

| File | Purpose | SHA-256 | Private-data review complete |
| --- | --- | --- | --- |
| | | | |

Windows PowerShell hash command:

```powershell
Get-FileHash -Algorithm SHA256 "<sanitized-evidence-file>"
```

## 14. Evidence-Based Classification

Choose exactly one:

- [ ] A. CONFIRMED EXTENSION BUG
- [ ] B. LIKELY EXTENSION BUG
- [ ] C. CONFIRMED AIM READER / WEBSITE AUDIO ISSUE
- [ ] D. LIKELY AIM READER / WEBSITE AUDIO ISSUE
- [ ] E. BROWSER SPEECH ENGINE / PLAYBACK-RATE ISSUE
- [ ] F. OPERATING-SYSTEM OR OUTPUT-DEVICE ISSUE
- [ ] G. MULTIPLE CONTRIBUTING FACTORS
- [ ] H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED

Evidence supporting the classification:

>

Evidence against the classification:

>

Unresolved gaps:

>

## 15. Authorization Recommendation

Choose exactly one:

- [ ] AUTHORIZED FOR MINIMAL PATCH
- [ ] NOT AUTHORIZED — EXTENSION IS NOT THE ROOT CAUSE
- [ ] BLOCKED — MORE RUNTIME EVIDENCE REQUIRED

Smallest ownership boundary supported by evidence:

>

Exact source files that would require review:

>

## 16. Independent Review

| Field | Value |
| --- | --- |
| Independent reviewer | |
| Review date/time and timezone | |
| Evidence integrity verified | |
| Classification accepted | |
| Authorization accepted | |
| Draft PR #1 merge decision | |

Until this section is completed:

```text
AUDIT VERDICT: H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED
IMPLEMENTATION AUTHORIZATION: BLOCKED — MORE RUNTIME EVIDENCE REQUIRED
PR MERGE STATUS: DO NOT MERGE DRAFT PR #1
```
