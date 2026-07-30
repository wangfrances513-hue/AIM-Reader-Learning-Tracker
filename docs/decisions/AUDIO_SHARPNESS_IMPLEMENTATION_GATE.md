# Audio Sharpness Implementation Gate

## Current Gate

The historical blocked gate below was superseded on 2026-07-30 for one narrow
implementation boundary after macOS/Chrome runtime evidence was supplied.

```text
Implementation status: AUTHORIZED FOR MINIMAL POPUP PATCH
Root cause: E. BROWSER DEFAULT SPEECH VOICE ISSUE
Runtime evidence: AVAILABLE FOR THE AUTHORIZED POPUP PATH
Existing candidate eae49ab: NOT VALIDATED
Candidate implementation merge authorization: DENIED UNTIL MANUAL LISTENING ACCEPTANCE
```

The authorization permits a fresh branch from `origin/main` to select a
natural English voice for Learning Tracker popup Speak. It does not validate
or authorize merge of `eae49ab`.

## Historical Gate

Before the supplied macOS/Chrome evidence, the status was:

```text
BLOCKED — MORE RUNTIME EVIDENCE REQUIRED
H. INCONCLUSIVE — MORE RUNTIME EVIDENCE REQUIRED
```

That conclusion remains an accurate description of the earlier audit and must
not be rewritten as if runtime evidence existed at that time.

## Candidate Restrictions

Candidate `eae49ab` must not be:

- merged;
- released;
- deployed to production;
- labeled fixed;
- used as the baseline for additional speech work.

It must remain quarantined. This documentation branch is based on `origin/main` and does not contain the candidate.

## Authorization Evidence

The supplied evidence records:

1. AIM Reader website word and sentence pronunciation were normal.
2. Temporarily disabling Learning Tracker did not change website audio.
3. Learning Tracker Speak was extremely sharp on one click.
4. A manual browser-default Web Speech utterance at rate/pitch/volume `1/1/1`
   was also extremely sharp.
5. Rapid interaction produced the same sharp voice; overlap was not the
   primary observed symptom.
6. Mac internal speakers and another output device produced the same result.
7. Chrome exposed 44 English voices, including Google US English, Samantha,
   and Google UK English Female.

The completed fields are tracked in the
[runtime evidence record](../testing/AUDIO_SHARPNESS_RUNTIME_EVIDENCE_TEMPLATE.md).

## Authorization Conditions

A source patch may begin only when:

The authorized patch must:

1. start from `origin/main`, excluding `eae49ab`;
2. prefer Google US English, then Samantha, then Google UK English Female;
3. use deterministic non-novelty English fallbacks;
4. keep rate, pitch, and volume at `1`;
5. use bounded voice loading and stale-request rejection;
6. cancel only a tracked popup-owned active utterance;
7. modify no more than two runtime files;
8. preserve storage, extension identity, version, and protected features;
9. remain a candidate until manual listening acceptance.

If the implementation exceeds that boundary, the gate returns to:

```text
BLOCKED — MORE RUNTIME EVIDENCE REQUIRED
```

## Allowed Future Patch Scope

For the authorized popup path, prefer:

- extension-owned utterance tracking;
- scoped cancellation;
- stale-request invalidation;
- safe voice fallback;
- minimal additive helpers.

The authorized targets are a new `speech.js` helper and the existing
`popup.js` Speak integration. Tests and a candidate report may be added.

No content-page, review-page, website-audio, storage, UI, manifest, or version
change is authorized by this document.

## Current Next Action

Implement the isolated candidate, run static checks, then complete manual
macOS Chrome listening acceptance. Do not merge before that acceptance.
