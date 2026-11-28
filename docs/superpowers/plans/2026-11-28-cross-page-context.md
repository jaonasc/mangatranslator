# Cross-page context Implementation Plan

**Goal:** Use bounded preceding dialogue to help pronoun, gender and tone consistency without translating previous pages again.

**Architecture:** Electron builds context fresh for each job from saved metadata of at most two immediately preceding pages in the same chapter. Only completed/reviewed pages with the same known source language contribute; suspect/empty/overflow regions are omitted. Python validates/bounds the supplied pairs again and passes reference-only JSON to Gemma/Qwen. There is no global story buffer, so changing book/chapter, retrying, restarting or reordering cannot leak stale history. Human exact-match corrections retain priority. NLLB remains independent of context.

**Constraints:** Context defaults on for Gemma/Qwen, user can disable in Settings. Never read later pages. At most 8 pairs / 1600 UTF-8 bytes after JSON serialization and before prompt encoding. History contains OCR originals and translations, not generated summaries. Record actual prior-context use in review metadata and diagnostics; never claim perfect semantic accuracy.

## Tasks
- [x] Add JS tests for scope, preceding-only selection, language, skipped failures, corrupt metadata, bounds, reading order and opt-out. Implement chapter-context.js and wire queue/Settings.
- [x] Add Python tests for invalid history, bounded prompts, current-dialogue-only output validation, no-context backwards compatibility, correction priority and NLLB isolation. Implement prompt construction and optional context parameters.
- [x] Run real Gemma/Qwen probes for pronouns and context-copying; add regression cases with explicit expected invariants. Test a real two-page chapter and restart/opt-out paths in the packaged app.
- [x] Update README/version, run complete unit suites, review changes, build and validate executable. Publish validated feature and updated documentation after the pre-feature backup already pushed at c9d74f1.

User previously authorized autonomous execution without further supervision. Ruling: use two preceding pages within a chapter (not cross-chapter history), because author/speaker identity is not available and broad history risks mixing dialogue. Keep trusted human memory exact, not automatically context-sensitive.

## Validation record

- Published pre-feature checkpoint c9d74f1 with all version-1.3.0 changes and rewritten README before context implementation.
- npm test: five Node tests and queue recovery passed. Python suite: 220 tests, OK with two opt-in model tests skipped.
- Real model probes: Gemma 17.42s and Qwen 12.49s for two short utterances each; both preserved the feminine question and imperative without copying the reference's name/facts. This is a small smoke evaluation, not proof of broad translation improvement.
- Initial Gemma probe translated the reference when it appeared after the final translation instruction. Moved the reference before the current-text instruction, added obvious-copy/expansion detection and a history-free retry. Observed regressions red then green for context echo and Qwen extra-array-item recovery.
- Independent review found missing history-free retry for malformed Qwen JSON/cardinality. Fixed both server and CLI paths; reviewer independently checked both, no remaining important findings.
- Real two-page UI passed in development and packaged 1.4.0: first page context=0, second context=4; current-page output only, reading order persisted, opt-out persisted after restart. Final packaged artifacts: temporary quadro-cross-page-b0dMg0 profile.
- The first two-page fixture (one short line on a 1000x600 page) had no detections, so no history could be formed. Replaced it with the established multi-bubble geometry for this integration test; detector limitations remain documented rather than hidden as context success.
- Final executable built at dist-teste/win-unpacked/Quadro.exe. Context may increase latency; reference counts mean submitted, not proven useful, and a rejected response can be retried without reference.
