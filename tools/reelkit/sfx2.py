"""Voice chain used by make_reel.py: high-pass, de-mud, presence, air, de-esser, compressor."""
import os, pathlib, subprocess, tempfile
SCR = pathlib.Path(os.environ.get("SCRATCH") or pathlib.Path(tempfile.gettempdir()) / "reelkit"); SCR.mkdir(parents=True, exist_ok=True)


def voice_chain(src, dst):
    af = ("highpass=f=85,equalizer=f=250:t=q:w=1.2:g=-2.5,equalizer=f=3200:t=q:w=1.0:g=3,"
          "treble=g=2:f=9000,deesser=i=0.35,acompressor=threshold=-20dB:ratio=3:attack=6:release=90:makeup=3")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-af", af, "-ar", "48000", "-ac", "1", dst], check=True)
