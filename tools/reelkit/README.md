# reelkit — Reel/Short builder for @developer_coding_tricks
Setup (fresh env): `bash setup.sh`  (Kokoro TTS model, Fira Code font, ffmpeg)
Build: write `<post_dir>/spec.json`, then `python3 make_reel.py <post_dir>` → `reel_<slug>.mp4` + `thumbnail.jpg`.
Spec format: see make_reel.py docstring. Scene types: see scenes.py (dyk, bigword, prompt, step, cycle, share, save, terminal, checklist, filecard, tree…).
Look: dark #0D1117 + brand cyan #39C5CF, Fira Code, female voice af_heart (+0.25 af_bella), speed 1.1. Video opens on the voiced thumbnail.
