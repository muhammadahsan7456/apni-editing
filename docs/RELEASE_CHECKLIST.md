# Release checklist — v1.0.0

v1.0.0-rc.1 passed every automated check (see QA_REPORT). Before tagging v1.0.0, run this once on Windows in Chrome **and** Edge:

1. `git pull`, `npm ci`, `npm run build`, `npm run preview` → open http://localhost:4173
2. Dashboard → drop a phone video (MP4) → editor opens with the clip.
3. Add music (MP3), a PNG/sticker, a text, a transition, a colour change; Ctrl+Z / Ctrl+Y.
4. Subtitles tab → English → Generate → accept download → subtitles appear; edit one; Export .srt.
5. Reload the page → everything is still there.
6. Export 1080p (project frame) and 9:16 Fill → both play in the Windows Films & TV app / VLC with sound.
7. Start an export and press Cancel → it stops and you can export again.
8. Projects → Back up → delete the project → Import backup → it opens and plays.
9. Settings shows v1.0.0-rc.1; no red errors in the browser console (F12).

If all pass: bump the version to 1.0.0, commit "Release 1.0.0", `git tag v1.0.0`, `git push origin main --tags`. Do not deploy publicly without the owner's approval.
