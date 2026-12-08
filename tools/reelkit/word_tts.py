"""Fast explainer voice (one Kokoro call per line) + approximate per-word timing.
Usage: python3 word_tts.py lines.json out_prefix
lines.json = {"voice":"af_heart","blend":{"af_bella":0.25},"speed":1.1,"gap":0.3,"pitch":0.5,"lines":[...],"holds":{"2":2.0}}"""
import sys, json, re
import numpy as np, soundfile as sf
from emo_tts import K, SUB, style, shift, SR


def trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    return a[max(0, idx[0] - 240): idx[-1] + 480] if len(idx) else a


def main():
    D = json.load(open(sys.argv[1], encoding="utf-8")); prefix = sys.argv[2]
    vs = style(D["voice"], D.get("blend")); t = D.get("lead", 0.12); pieces = []; out_lines = []
    for line in D["lines"]:
        spoken = line
        for a_, b_ in SUB: spoken = spoken.replace(a_, b_)
        a, sr = K.create(spoken, voice=vs, speed=D.get("speed", 1.1), lang="en-us")
        a = trim(shift(a, sr, D.get("pitch", 0))); dur = len(a) / SR; pieces.append((t, a))
        words = line.split()
        w = [len(re.sub(r"\W", "", x)) + 1.5 + (4 if re.search(r"[.?!]$", x) else 2.5 if x.endswith(",") else 0) for x in words]
        c = np.concatenate([[0], np.cumsum(w)]) / sum(w) * dur
        out_lines.append({"text": line, "start": round(t, 2), "end": round(t + dur, 2),
                          "words": [{"w": x, "s": round(t + c[i], 2), "e": round(t + c[i + 1], 2)} for i, x in enumerate(words)]})
        t += dur + D.get("gap", 0.3) + D.get("holds", {}).get(str(len(out_lines) - 1), 0)
    total = t + D.get("tail", 0.5); out = np.zeros(int(total * SR), dtype=np.float32)
    for s0, a in pieces: i = int(s0 * SR); out[i:i + len(a)] += a[: len(out) - i]
    sf.write(f"{prefix}.wav", out / np.abs(out).max() * 0.9, SR)
    json.dump({"total": round(total, 2), "lines": out_lines}, open(f"{prefix}.json", "w"), indent=1)
    print("total", round(total, 2))


if __name__ == "__main__":
    main()
