<!-- Mission specification from Fabiha, received 2026-12-24 09:13 PKT. Progress is tracked at the end of this file. -->

# APNI EDITING — REMAINING FEATURES COMPLETION MISSION

You are continuing the existing Apni Editing project. The current live production version is commit `834cf72`.

Your mission is to implement and complete all six pending features below, with professional UI/UX, real functionality, continuous testing, bug fixing, and verified GitHub delivery.

## 1. Reverse Playback
- Add reverse playback for video clips.
- Support timeline preview and exported video.
- Preserve audio synchronization or clearly handle unsupported reverse audio.
- Support trimming, seeking, playback speed and frame accuracy.
- Do not implement a preview-only fake feature.

## 2. AI Background Removal
- Implement genuine subject/background segmentation.
- Provide transparent background output where supported.
- Allow background replacement with solid colours, images or video.
- Include processing progress, cancellation and error handling.
- Prefer local browser processing and WebGPU/WebAssembly where practical.
- If reliable local processing is not feasible, research a suitable free/open-source approach before implementation.
- No paid APIs, subscriptions or cloud uploads without my approval.

## 3. Subject-Tracking Smart Reframe
- Detect and track the main subject across video frames.
- Automatically adjust crop and framing to keep the subject visible.
- Support 16:9, 9:16, 1:1 and 4:5 formats.
- Include manual framing adjustment and preview.
- Handle multiple subjects, subject movement and temporary detection loss gracefully.
- Export must match the preview.

## 4. Smart Clip Suggestions
- Analyze video and suggest useful clips/highlights.
- Detect scene changes, silence, speech activity and potentially interesting segments.
- Show suggested start/end times, duration and reason for each suggestion.
- Let users preview, edit, accept or reject suggestions.
- Add accepted suggestions to the timeline without damaging the original project.
- Do not claim AI understanding if the implementation only uses basic heuristics.

## 5. Speaker Diarisation
- Implement speaker identification and separation in transcription.
- Label different speakers consistently (Speaker 1, Speaker 2, etc.).
- Allow manual speaker renaming and correction.
- Keep captions synchronized with the correct speaker.
- Support subtitle editing, split/merge and SRT export.
- Clearly communicate model downloads, storage requirements and language limitations.
- Prefer local processing. Do not upload private media.

## 6. Export Queue
- Allow multiple export jobs to be added to a queue.
- Show job status: Waiting, Processing, Completed, Failed or Cancelled.
- Show progress and estimated remaining time when reasonably available.
- Allow cancellation and retry.
- Prevent project corruption or duplicate exports.
- Preserve job state where technically reliable.
- Handle browser refresh, tab closure and insufficient storage safely.
- Ensure exported files are valid and playable.

# DEVELOPMENT RULES — STRICTLY FOLLOW

### A. Audit before coding
1. Inspect the current repository and actual implementation.
2. Read README, FEATURE_STATUS, KNOWN_LIMITATIONS, QA_REPORT and TESTING_GUIDE.
3. Check current GitHub `main` and confirm the production commit.
4. Identify reusable existing components, workers, stores and export architecture.
5. Do not create another project or rewrite working features unnecessarily.

### B. Hand-to-hand development and testing
Work on ONE feature at a time.

For every feature:
1. Inspect existing architecture.
2. Implement the complete functionality.
3. Connect it to the actual editor UI and timeline.
4. Test the actual user workflow in Chromium and Firefox.
5. Test preview AND exported output wherever applicable.
6. Run unit tests, typecheck, lint and production build.
7. Test edge cases and error handling.
8. Fix every discovered bug.
9. Run the failed test again and the relevant regression suite.
10. Only after successful verification, commit and push that milestone to GitHub.

Never leave a feature half-implemented and move to the next one.

### C. GitHub delivery
- Work in the existing repository and existing project.
- Never force-push.
- Never overwrite unrelated user changes.
- Keep each feature in a separate, understandable commit.
- Push only tested and verified work.
- Use a feature branch for development, then merge verified milestones into `main`.
- After every successful merge, push `main` to GitHub.
- Verify the actual remote commit SHA.
- Verify Vercel deployment and live functionality after each milestone.
- Do not claim a deployment succeeded without checking it.
- Save this mission specification as `docs/REMAINING_FEATURES_MISSION.md` and include it in the first verified GitHub milestone.

### D. Quality and compatibility
- Maintain the existing professional editing-software UI.
- Preserve the current responsive desktop, tablet and mobile layouts.
- Do not introduce fake buttons, placeholder tools or demo-only functionality.
- Do not break existing subtitles, timeline, effects, audio, keyframes, masks, chroma key, templates, undo/redo, backup or export.
- Avoid unnecessary dependencies and large model downloads.
- Explain model size, browser requirements and performance impact.
- Test realistic videos, not just tiny sample files.
- Test error states, cancellation, memory usage and storage limitations.

### E. Privacy and cost
- Keep media local by default.
- No paid APIs, cloud processing, subscriptions or external media uploads without explicit approval.
- Do not make purchases or enable paid services.
- If a feature requires an external service or significant architectural change, stop and explain the requirement before proceeding.

### F. Documentation
Update these documents as the work progresses:
- `docs/FEATURE_STATUS.md`
- `docs/KNOWN_LIMITATIONS.md`
- `docs/QA_REPORT.md`
- `docs/TESTING_GUIDE.md`
- `CHANGELOG.md`

Record what genuinely works, what was tested, what failed and what remains unsupported.

# FINAL ACCEPTANCE REQUIREMENTS

All six features must:
- Work in the real editor.
- Have meaningful automated tests.
- Pass relevant browser regression tests.
- Pass typecheck, lint and production build.
- Be tested in Chromium and Firefox.
- Be verified on the live Vercel deployment after merging.
- Have clear documentation and known limitations.

At the end, provide:
1. Feature-by-feature implementation report.
2. GitHub commit hashes and merged branch status.
3. Test results with actual counts.
4. Live deployment verification.
5. Remaining limitations.
6. Windows Chrome/Edge testing status.
7. Any features that could not be completed reliably and why.

Do not create the final `v1.0.0` release tag. Wait for my explicit approval.

## START NOW

Begin with the audit, then implement the six features sequentially. Keep testing continuously, fix issues immediately and push every verified milestone to GitHub `main`. Do not stop after merely preparing a plan or writing documentation. Complete the actual implementation.

---

# Progress

| # | Feature | Status | Commit |
|---|---|---|---|
| 1 | Reverse playback | Done (unit 100, e2e 173/173, live checked) | feature/remaining-features commit "Remaining feature 1: reverse playback" |
| 2 | AI background removal | In progress (code parked in the workspace, tests being fixed) | |
| 3 | Subject-tracking smart reframe | Waiting | |
| 4 | Smart clip suggestions | Waiting | |
| 5 | Speaker diarisation | Waiting | |
| 6 | Export queue | Waiting | |
