"""Shared TTS helpers (Kokoro, local). MODEL_DIR env var -> folder with kokoro-v1.0.onnx + voices-v1.0.bin."""
import os, subprocess, tempfile, pathlib
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

MD = os.environ.get("MODEL_DIR", str(pathlib.Path(__file__).parent / "models"))
K = Kokoro(f"{MD}/kokoro-v1.0.onnx", f"{MD}/voices-v1.0.bin")
SR = 48000
# spoken substitutions (display text stays unchanged)
SUB = [("576,000", "five hundred seventy-six thousand"), ("49,000", "forty-nine thousand"), ("84%", "eighty-four percent"),
       ("66%", "sixty-six percent"), ("45%", "forty-five percent"), ("1 in 5", "one in five"), ("npm", "N P M"),
       ("svc-telemetry", "S V C telemetry"), ("PC", "P C"), ("SSH", "S S H")]


def style(base, blend=None):
    v = K.get_voice_style(base).copy()
    if blend:
        w = 1 - sum(blend.values()); v = v * w
        for name, amt in blend.items(): v = v + K.get_voice_style(name) * amt
    return v.astype(np.float32)


def shift(a, sr, semis):
    """Pitch-shift keeping duration (rubberband), resample to 48 kHz mono."""
    tmp = pathlib.Path(tempfile.mkdtemp()); i, o = tmp / "i.wav", tmp / "o.wav"; sf.write(i, a, sr)
    f = f"rubberband=pitch={2 ** (semis / 12):.5f}:formant=preserved," if abs(semis) > 0.01 else ""
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(i), "-af", f"{f}aresample={SR}", "-ac", "1", str(o)], check=True)
    out, _ = sf.read(o, dtype="float32"); return out
