# Testing guide

## Automated (developer machine)

```bash
npm ci
npx playwright install chromium firefox      # first time only
npm run typecheck && npm run lint && npm test && npm run build
npx playwright test --grep-invert "large 1080p"   # full suite without the 60 MB perf file
npx playwright test perf                           # perf test (needs tests/fixtures/large, see README)
```

- Playwright starts its own `vite preview` on port 4173; close other previews first.
- `ffmpeg`/`ffprobe` on the PATH enable the output checks (dimensions, fps, colours, audio levels). Without them those checks are skipped, not passed.
- Subtitles tests use a local copy of the speech model: `node scripts/fetch-speech-model.mjs` (downloads once into `tests/fixtures/models`, git-ignored).
- Projects: `desktop-chromium` (1440×900), `mobile-chromium` (Pixel 7 emulation, responsive suite), `desktop-firefox`.
- Live site: the same specs run against https://apni-editing.vercel.app with `BASE_URL` and `PW_NO_SERVER=1`.

What the suites check (examples): saved project JSON after each edit and undo; preview canvas pixels (colour, brightness, masks, captions); exported MP4 with ffprobe/ffmpeg (size, frame rate, audio bitrate, A/V duration, colour of frames, tone levels, karaoke pixels); no console errors; no network requests during import/edit/export (security.spec).

## Manual checklist on Windows (Chrome and Edge) — please run, these are NOT TESTED here

1. Open https://apni-editing.vercel.app → **Start editing** → New project → choose a template → Create.
2. Drag a phone video (MP4) into the editor. It plays in the preview with sound.
3. Press `S` to split, `Ctrl+Z` / `Ctrl+Shift+Z` to undo/redo. Reload the page: Undo still works.
4. Effects tool → search "glow" → Add. Color tab → move a colour wheel. Preview ◫ shows before/after.
5. Audio tab → EQ "Voice boost"; Smart tool → Normalize loudness.
6. Subtitles tool → Generate (accept the one-time model download) → pick **Karaoke** style.
7. Export → 1080p → Advanced: check that **AAC** is offered → Export MP4 → play the file in Windows Media Player / VLC. Check picture, sound and captions.
8. Projects page → Back up (.apni) → delete the project → Restore the backup.
9. Reverse: select a video clip → Edit → Speed → **Reverse clip**. Wait for the progress bar. Play the clip: picture and sound run backwards. Export and check the file plays backwards too. Then press **Play forward**.
10. Background removal: select a video clip with a person → Inspector → **Remove background (AI)** → agree to the one-time download → wait for the progress. Add a colour background. Export MP4 (colour behind the person) and also Export → Advanced → **Transparent background** (WebM; open it in Chrome).
12. Clip suggestions: select a clip with speech → Smart tab → **Suggest clips**. Check the list shows times and reasons, edit a start time, press Preview, Accept one and Reject another. The accepted part appears at the end of the timeline; the original clip is unchanged. Export and check it plays.
11. Smart reframe: select a video clip with a moving person or object → Inspector → **Smart reframe** → choose 9:16 → **Track subject and reframe**. Play it: the frame follows the subject. Try Zoom and Move frame, then Export and check the file frames the subject the same way. Also try 1:1 and 4:5.

13. Speakers: Subtitles tool → import or generate subtitles for a clip with two different voices → **Detect speakers**. Check the labels follow who talks, rename Speaker 1, fix one subtitle by hand, Export .srt and open it. Export the video and check the names show.
14. Export queue: Export → set 720p → **Add to queue**, then change to 1080p, a new file name → **Add to queue** → open the **Queue** tab. Check one is Processing and the other Waiting, progress moves, both end Completed and both Download buttons give playable files. Add a third, Cancel it while waiting; start another and Cancel while Processing, then Retry. Start an export and refresh the page: it must show Failed (Interrupted) with Retry, and your project must be unchanged.

Write down any step that fails (with a screenshot) and send it back.
