# Known limitations

Honest list of what Apni Editing does not do (yet), and why. Updated as the mission progresses.

## Playback and speed
- **Reverse** makes a reversed copy of the clip's range on the device (Edit → Speed → Reverse clip). It works on up to 3 minutes of source per clip (split longer clips first). The copy is limited to 1920 px on its long side (4K sources are reversed at 1080p) and uses the source's average frame rate (12–60 fps). It adds a new file to browser storage (roughly 1 MB per second of 1080p); reversing the same range again reuses it. Sound is reversed too; it is resampled to 48 kHz stereo.
- **Background removal** uses the MODNet model (~6.6 MB, downloaded once from huggingface.co, then cached). It is trained for people/portraits and can be rough on hair, motion blur or non-person subjects. It processes up to 2 minutes of a clip per run, at reduced matte resolution (Fast 320 px / Best 512 px long side, up to 15/30 fps; the matte is smoothed to the clip). Transparent output is WebM (VP9 alpha) only: MP4 cannot hold transparency, and some players show WebM alpha as black. It runs on the CPU (WASM), so it is slow on long clips (expect a minute or more for a few seconds of video on a slow machine).
- **Speed ramps are stepped**, not continuous: a ramp is 3–10 segments, each with its own constant speed. With 6–10 steps the change looks smooth for most footage.
- Speed is limited to 0.25×–4×.

## Effects
- The effects stack renders in a fixed order (light and colour adjustments, blur, glow, then GPU grading such as temperature, curves and LUTs); effects cannot be dragged into a custom order.
- Blur radius is in project pixels, so a small preview shows the same relative softness as the export only approximately.

## Audio
- "Reduce rumble and hiss" is a fixed high-pass/low-pass filter, not AI noise removal; it cannot remove noise that overlaps the voice band.
- Ducking reacts to where other clips are on the timeline, not to actual speech, so it also ducks during silent parts of those clips.
- The preview's EQ is played by the browser's audio engine; the export applies the same formulas itself. Automated tests measure the exported audio; the preview sound is not measured automatically.

## Smart tools
- **Clip suggestions** are heuristics only (loudness pauses and picture changes), not AI: they do not understand speech or what is on screen, can miss quiet speech, and suggest at most 12 stretches of 1.5–30 s. Accepted suggestions are added at the end of the timeline as new clips.
- **Smart reframe** tracks the most active, eye-catching part of the picture with a motion + contrast heuristic. It is not face/person recognition and not a trained model: with several movers it follows the strongest one, a still subject on a plain background can be missed (the frame then stays centred, and you can move it by hand), and busy backgrounds or camera shake can pull the frame away. Tracking runs 5 times per second; rotated clips must be set to rotation 0 first; changing the project shape later needs **Update framing**.
- **Background removal and subject segmentation are not available.** They need an on-device segmentation model (tens of MB) run on every frame, which is too slow for export on ordinary laptops in this architecture. Chroma key (green screen) is the practical alternative (Phase 10).
- Loudness normalisation uses a simplified gated RMS measurement, not a certified EBU R128/LUFS meter.

## Text and graphics
- Shapes are images: to change a shape's colour, add it again in the new colour.
- Layer order is the track order (move overlay tracks up/down); clips on one track do not overlap.

## Masks and keying
- Masks are static shapes (not keyframed yet) and follow the clip's own picture, including flips.
- Chroma key works best on evenly lit green or blue screens; it is not AI background removal.

## Export
- **Export queue** runs jobs strictly one after another (the browser has one video encoder budget). A refresh or closed tab stops the running export; after reload it shows as Failed (Interrupted) with Retry, because a browser cannot keep rendering after its page is gone. Finished files are only available while the page stays open (they are not kept across a reload). Retry after a reload renders the project as it is saved now. The storage check is an estimate; the browser can still run out of space later and then the job fails with an error. Finished files stay in the browser's private storage until you Remove them (leftovers older than 10 minutes are cleaned up at the next export).
- 4K and 1440p depend on the browser and graphics hardware; sizes the browser cannot encode are shown disabled.

## Performance
- Each video clip on the timeline uses its own browser video element for preview. Projects with many video clips (more than about 100) use more memory, and undo or redo can take close to a second.
- Preview grading and effects run at preview size; export renders at full size, so export is slower than real time on most laptops.

## Browsers
- Export needs WebCodecs (Chrome/Edge 94+, Firefox 130+ desktop). Safari is not tested.
- Linux Chromium/Firefox encode audio as Opus; AAC is used only where the browser provides an AAC encoder (Windows/macOS Chrome/Edge usually do). Not yet verified on Windows.
- In the test environment Firefox has no WebGL2, so colour grading runs on the CPU path there (slower, same result).

## Data
- Projects and media live in this browser's storage (IndexedDB). Clearing site data deletes them; use **Back up (.apni)** to keep a copy.
- Undo history after a reload is limited to the last 30 steps (and about 1.5 MB) per project and lives in this browser only; it is not part of .apni backups.

## Subtitles
- Speech recognition runs on the device with Whisper Base (~77 MB, downloaded once after consent). Accuracy for Urdu and noisy audio is limited.
- Word highlighting (karaoke) uses estimated word timing (each word gets time in proportion to its length), not real word timestamps from the model.
- **Speaker detection** is a heuristic, not a trained diarisation model: it groups subtitles by average voice colour and pitch (up to 4 speakers). Similar voices, overlapping speech, music, noise or subtitles shorter than about 0.4 s of speech can be labelled wrongly (short ones copy the neighbouring label), so check and correct labels by hand. It needs subtitles first and labels whole subtitles, not words. Speaker names are text at the start of a caption ("Name: "), so they also appear in the video unless removed.
