# Quadro quality and correction memory Implementation Plan

> Execute inline with superpowers:executing-plans. User authorized autonomous implementation.

**Goal:** Reuse human corrections within a book, surface review risks, explain setup requirements, measure real-page performance and expand quality coverage.

**Architecture:** Electron owns an atomic local correction store and passes only the current book/language entries to the Python worker. Python uses exact normalized matches before inference and emits review reasons. Diagnostics remain local and GPU support is reported before any backend changes.

**Tech Stack:** Electron, Node filesystem, Python unittest, ONNX Runtime, llama.cpp.

## Constraints and review focus
- Never reuse automatic translations as approved corrections; isolate books and languages.
- Preserve original images and missing-OCR regions for editing.
- Empty/corrupt memory must not stop translation; edits/deletions affect subsequent pages.
- Diagnose absent engine paths and selected translator binaries; do not claim byte-accurate download estimates.
- GPU detection does not establish inference compatibility or output equivalence.

## Tasks
- [x] Add correction-store tests (scope, changed-only saving, edit/delete, corrupt files); observe failure then implement and wire review-save/worker plus management UI.
- [x] Add engine translation tests proving memory avoids inference; add quality tests for missing OCR, untranslated CJK, identical text and overflow; persist reasons in review metadata and page status.
- [x] Add setup diagnostic tests for selected model readiness, partial files and missing paths. Implement free-space estimates and retained download status.
- [x] Keep real-page timing history, show aggregate bottlenecks, inspect GPU capabilities, avoid unvalidated automatic backend changes.
- [x] Expand synthetic QA for Korean, Chinese, vertical text and complex layouts; run unit tests and real model/page tests.
- [x] Review changes, build dist-teste, exercise packaged correction/retranslation and settings flows, document limits.

## Execution record
Started from clean main at 571da4b. Keep existing project path because its local models/runtime are required by the test executable; changes remain uncommitted for user review. No automatic push.

Completed all six tasks. Validation: npm test passed; Python suite 210 tests passed, two opt-in model tests skipped in standard run; both model-fidelity tests passed separately. Real QA: Korean 2/2, Chinese sentences 2/2, vertical Japanese 2/2, complex English layout 5/5, with translated outputs inspected in reports. Initial short Chinese words produced no detections: retained as documented limitation, not scored as success.

Real UI cycle passed in development and packaged 1.3.0: import, translate, edit and save a human correction, retranslate and verify exact reuse, edit/delete memory, retain two real-page timing samples. Injected memory filesystem failure still saved review output and durable library state. Independent reviewer identified that failure path; fix was reviewed with no remaining important findings. Final build also passed legacy-review smoke: old pages without source language cannot learn under an assumed language.

Ruling: AMD integrated graphics detected; keep validated CPU backends. GPU inference would need separate compatibility/quality checks. Speed improvements here are avoiding duplicate inference and reusing human corrections, not a claimed blanket throughput gain.

Remaining limits: selected-weight download estimate excludes runtimes, all-language preparation and temporary storage; existing downloader checks file presence rather than all model hashes. npm audit reports six moderate development/build-tool advisories involving minimatch; no forced dependency downgrades applied. The packaged executable is unsigned and retains the default Electron executable icon.
