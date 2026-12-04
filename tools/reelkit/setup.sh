#!/usr/bin/env bash
# One-time setup in a fresh environment (~2 min). Run from this folder.
set -e
pip install -q --break-system-packages kokoro-onnx soundfile scipy playwright 2>/dev/null || pip install -q kokoro-onnx soundfile scipy playwright
mkdir -p models fonts
[ -f models/kokoro-v1.0.onnx ] || curl -fsSL -o models/kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
[ -f models/voices-v1.0.bin ] || curl -fsSL -o models/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
[ -d fonts/node_modules/@fontsource/fira-code ] || (cd fonts && npm i --silent @fontsource/fira-code@5)
which ffmpeg >/dev/null || (sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg rubberband-cli)
echo "reelkit ready"
