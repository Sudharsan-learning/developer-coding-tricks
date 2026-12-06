#!/usr/bin/env bash
# Build a Reel on Windows (Git Bash), after setup-windows.sh: bash build-windows.sh <post_dir>
set -e
here="$(cd "$(dirname "$0")" && pwd)"
ff="$(ls -d "$LOCALAPPDATA"/Microsoft/WinGet/Packages/Gyan.FFmpeg*/ffmpeg-*/bin 2>/dev/null | head -1)"
[ -n "$ff" ] && export PATH="$(cygpath -u "$ff"):$PATH"   # Git Bash PATH needs /c/... paths
command -v ffmpeg >/dev/null || { echo "ffmpeg not found: run bash setup-windows.sh first"; exit 1; }
export PYTHONUTF8=1
"$here/.venv/Scripts/python.exe" "$here/make_reel.py" "$@"
