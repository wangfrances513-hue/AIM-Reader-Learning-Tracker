# Changelog

## [1.3.6.3 Stable] - 2026-12-30

- Keep reading and word drafts independent while saving across navigation.
- Preserve explicit source edits, including clearing fields. Show each due card.
- Validate legacy cycle boundaries and retain the grade that ended each round.
- Preserve legacy rounds closed on C across a same-day recapture and Again.
- Verify a commit from the main store. Never run an abandoned request on startup.
- Compute progress at commit time across windows, keeping distinct URL paths separate.

## [1.3.6.3 RC4] - 2026-12-30

- Request explicit confirmation for words, links and manual reading fields. Keep separate drafts and distinguish repeated sentences from different sources.
- Carry cycle and predecessor identities through review. Check legacy chains before grading or restoring.
- Bind receipts and pending writes to a generation and request fingerprint. Reconcile delayed setting confirmations per field.

## [1.3.6.3 RC3] - 2026-12-29

- Bind automatic progress to the original article on a direct document load. Request manual progress when that binding is unavailable.
- Check review origins, stage history and scheduling constraints before backup restore. Preserve the existing scheduler and file format.

## [1.3.6.3 RC2] - 2026-12-29

- Check the displayed task and its prompt again before grading. Refresh changed cards and hide the answer.
- Verify daily-feed text, progress and selection against the article. Keep in-progress drafts during capture and resolve sentences across inline spans.
- Validate calendars, clocks, Friends rounds, task states and associations before restoring an empty store.
- Keep retired operation IDs after result summaries expire. Treat automatic retries as lookups. A delayed preference notification only refreshes the current mode.
- Keep v3 data, v4 backups, the original permissions and scheduling rules.

## [1.3.6.3 RC1] - 2026-12-29

Guard stale review actions, temporary read failures and article changes. Keep
reading submissions single while in flight. Bring learning actions into view.
Check full local backups outside the website and restore only to an empty
store. Avoid repeated normalization for each date and quadratic startup ID
checks. Preserve the existing permission list, storage keys and review stages.

## [1.3.6.2] - 2026-07-19

Initial public source baseline for V1.3.6.2 Stable.

The baseline includes local word and expression capture, Manual Add, staged
D0/D1/D3/D7/D14 reviews, reading history and progress tracking, local learning
statistics, and Friends learning-session tracking.

Publication hardening disables optional diagnostic logging and excludes
personal records, test datasets, credentials, and signing material. Runtime
record metadata now uses the same V1.3.6.2 version as the manifest.

Pre-share verification centralizes runtime version metadata, ensures in-page
word saves receive the current plugin version, restores configured review
notifications, and aligns the review workspace with the shared review-stage
configuration.

Earlier internal development history is not included in this public changelog.
