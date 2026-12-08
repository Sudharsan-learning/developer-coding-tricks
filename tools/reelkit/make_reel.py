"""One-shot Reel/Short builder: scenes + pops + loudnorm; renders thumbnail.jpg for the cover.
"opener": "problem" (default) starts on the first scene, so frame 1 shows the problem; the
thumbnail is used only as the cover (connector cover_url). "opener": "thumb" restores the old voiced thumbnail head.
Usage: python3 make_reel.py <post_dir>
<post_dir>/spec.json:
 {"slug":..., "voice":{...word_tts opts...}, "thumb_vo":"line", "thumb":{"pill","h1","h2","big","chip"},
  "lines":[{"say":"...", "cap":"html", "scene":{...}, "hold":0}], "pill":"..."}"""
import sys, json, subprocess, pathlib, re
import numpy as np, soundfile as sf
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import sfx2, scenes
from playwright.sync_api import sync_playwright

SR = 48000; TTS = str(pathlib.Path(__file__).parent)
FONT = str(pathlib.Path(__file__).parent / 'fonts/node_modules/@fontsource/fira-code/files')
THUMB = '''<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:'Fira Code';font-weight:700;src:url('file://F/fira-code-latin-700-normal.woff2')}
@font-face{font-family:'Fira Code';font-weight:500;src:url('file://F/fira-code-latin-500-normal.woff2')}
*{margin:0;padding:0;box-sizing:border-box}
body{width:360px;height:640px;overflow:hidden;background:#0D1117;font-family:'Fira Code','Noto Color Emoji',monospace;color:#E6EDF3;font-variant-ligatures:none;position:relative}
.glow{position:absolute;inset:0;background:radial-gradient(90% 45% at 50% 38%,rgba(57,197,207,.28),transparent 70%)}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(57,197,207,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(57,197,207,.06) 1px,transparent 1px);background-size:24px 24px}
.wrap{position:absolute;top:120px;left:0;right:0;text-align:center;padding:0 18px}
.pill{display:inline-block;background:#1FA9B4;color:#041316;font-weight:700;font-size:12px;letter-spacing:.1em;padding:6px 12px;border-radius:5px}
.h{font-size:30px;font-weight:700;line-height:1.18;margin-top:24px}.h2{font-size:30px;font-weight:700;line-height:1.18;color:#39C5CF}
.big{font-size:56px;font-weight:700;color:#39C5CF;margin-top:22px;text-shadow:0 0 30px rgba(57,197,207,.6)}
.chip{display:inline-block;margin-top:20px;background:#161B22;border:1px solid #30363D;border-radius:10px;padding:9px 16px;font-size:15px;font-weight:700}
.foot{position:absolute;top:548px;left:0;right:0;text-align:center;font-size:12px;color:#8B949E;font-weight:500}
</style></head><body><div class="glow"></div><div class="grid"></div>
<div class="wrap"><span class="pill">PILL</span><div class="h">H1</div><div class="h2">H2</div><div class="big">BIG</div><div class="chip">CHIP</div></div>
<div class="foot">@developer_coding_tricks</div></body></html>'''


def run(cmd): subprocess.run(cmd, check=True)


def pop():
    n = int(.08 * SR); t = np.arange(n) / SR; f = 850 * np.exp(-t * 45) + 250
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 40)


def main(d):
    d = pathlib.Path(d).resolve(); Sp = json.loads((d / 'spec.json').read_text(encoding='utf-8')); scr = sfx2.SCR
    # 1) voices
    v = dict(Sp['voice']); v['lines'] = [l['say'] for l in Sp['lines']]
    v['holds'] = {str(i): l['hold'] for i, l in enumerate(Sp['lines']) if l.get('hold')}
    (d / 'voice.json').write_text(json.dumps(v, indent=1))
    tv = dict(Sp['voice']); tv.update(lines=[Sp['thumb_vo']], lead=0.1, tail=0.25, speed=Sp['voice'].get('speed', 1.1) - .05)
    (d / 'thumb_voice.json').write_text(json.dumps(tv))
    run([sys.executable, f'{TTS}/word_tts.py', str(d / 'voice.json'), str(d / 'vo')])
    thumb_head = Sp.get('opener', 'problem') == 'thumb'
    if thumb_head: run([sys.executable, f'{TTS}/word_tts.py', str(d / 'thumb_voice.json'), str(d / 'thumb_vo')])
    T = json.loads((d / 'vo.json').read_text()); L = T['lines']
    # 2) scenes
    sc = []
    for i, l in enumerate(Sp['lines']):
        s = dict(l['scene']); s['t0'] = 0 if i == 0 else L[i]['start'] - .1
        s['t1'] = L[i + 1]['start'] - .1 if i + 1 < len(L) else T['total'] + 1; sc.append(s)
    R = {"duration": T['total'], "theme": "cyan", "pill": Sp.get('pill', ''), "source": Sp.get('source', ''), "cover_t": 1.0,
         "captions": [{"start": x['start'], "end": x['end'], "html": l['cap']} for x, l in zip(L, Sp['lines'])], "scenes": sc}
    (d / 'scenes.json').write_text(json.dumps(R, indent=1, ensure_ascii=False), encoding='utf-8')
    # 3) thumbnail
    th = Sp['thumb']; h = THUMB.replace('file://F', pathlib.Path(FONT).as_uri())
    for k in ('PILL', 'H1', 'H2', 'BIG', 'CHIP'): h = h.replace(k, th[k.lower()], 1)
    (scr / f"thumb_{Sp['slug']}.html").write_text(h, encoding='utf-8')
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 640}, device_scale_factor=3)
        pg.goto((scr / f"thumb_{Sp['slug']}.html").as_uri()); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(300)
        pg.screenshot(path=str(d / 'thumbnail.jpg'), type='jpeg', quality=95); b.close()
    # 4) render scenes
    print(d, 'safe-zone:', scenes.build(d)[:3] or 'none')
    # 5) audio: thumb vo + voice, pops at scene starts
    a_v, _ = sf.read(d / 'vo.wav')
    if thumb_head: a_t, _ = sf.read(d / 'thumb_vo.wav'); td = len(a_t) / SR; raw = np.concatenate([a_t, a_v])
    else: td = 0.0; raw = a_v
    sf.write(scr / 'mk_raw.wav', raw, SR)
    sfx2.voice_chain(str(scr / 'mk_raw.wav'), str(scr / 'mk_v.wav')); x, _ = sf.read(scr / 'mk_v.wav')
    fx = np.zeros(len(x))
    for s in sc[1:]:
        i = int((td + s['t0'] + .05) * SR); pp = pop(); fx[i:i + len(pp)] += pp[:max(0, len(fx) - i)] * 10 ** (-16 / 20)
    m = x + fx; sf.write(scr / 'mk_pre.wav', m / np.abs(m).max() * .95, SR)
    run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(scr / 'mk_pre.wav'), '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9', '-ar', '48000', str(d / 'audio.wav')])
    # 6) video: scenes (optionally after a thumbnail head)
    if thumb_head:
        run(['ffmpeg', '-loglevel', 'error', '-y', '-loop', '1', '-t', f'{td:.3f}', '-framerate', '30', '-i', str(d / 'thumbnail.jpg'),
             '-vf', 'scale=1080:1920,format=yuv420p', '-c:v', 'libx264', '-crf', '18', str(scr / 'mk_head.mp4')])
        run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(scr / 'mk_head.mp4'), '-i', str(d / 'reel.mp4'), '-filter_complex',
             '[0:v][1:v]concat=n=2:v=1[v]', '-map', '[v]', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', str(scr / 'mk_full.mp4')])
    else:
        run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(d / 'reel.mp4'), '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', str(scr / 'mk_full.mp4')])
    out = d / f"reel_{Sp['slug']}.mp4"
    run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(scr / 'mk_full.mp4'), '-i', str(d / 'audio.wav'), '-map', '0:v', '-map', '1:a',
         '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', str(out)])
    print('DONE', out)


if __name__ == '__main__':
    for x in sys.argv[1:]: main(x)
