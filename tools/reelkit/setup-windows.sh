#!/usr/bin/env bash
# One-time Windows setup (Git Bash), the Windows twin of setup.sh. Run from this folder: bash setup-windows.sh
# Needs Python 3.13 (py launcher), Node/npm and winget. Everything except ffmpeg stays in this folder (git-ignored).
set -e
cd "$(dirname "$0")"
echo "== ffmpeg (full build: has the rubberband filter the pitch shift uses)"
command -v ffmpeg >/dev/null || [ -x "$LOCALAPPDATA/Microsoft/WinGet/Links/ffmpeg.exe" ] ||
  winget install --id Gyan.FFmpeg -e --accept-package-agreements --accept-source-agreements --disable-interactivity
echo "== Python venv"
[ -x .venv/Scripts/python.exe ] || py -3.13 -m venv .venv
.venv/Scripts/python.exe -m pip install -q --upgrade pip
.venv/Scripts/python.exe -m pip install -q kokoro-onnx soundfile scipy numpy playwright
.venv/Scripts/python.exe -m playwright install chromium
echo "== Kokoro model"
mkdir -p models fonts
[ -f models/kokoro-v1.0.onnx ] || curl -fsSL -o models/kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
[ -f models/voices-v1.0.bin ] || curl -fsSL -o models/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
echo "== Fira Code"
# Its own package.json, or npm walks up and edits the website's package.json instead.
[ -f fonts/package.json ] || echo '{"private":true}' > fonts/package.json
[ -d fonts/node_modules/@fontsource/fira-code ] || (cd fonts && npm i --silent --no-audit --no-fund @fontsource/fira-code@5)
echo "reelkit ready. Build: bash build-windows.sh <post_dir>"
