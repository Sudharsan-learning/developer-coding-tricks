"""Scene-based Reel renderer (non-editor formats): alert, info, file-drop, tunnel, terminal, checklist, end.
Usage: python3 scenes.py <reel_dir>   (reads scenes.json + voice timing json; writes reel.mp4 + cover.jpg)
Layout keeps content inside Instagram's Reel safe zone: y 77-480 and clear of the right action rail."""
import json, sys, pathlib, subprocess, shutil, tempfile
from playwright.sync_api import sync_playwright

FONT = pathlib.Path(__file__).parent / 'fonts/node_modules/@fontsource/fira-code/files'
FPS = 30

CSS = ''.join(f"@font-face{{font-family:'Fira Code';font-weight:{w};src:url('{FONT.as_uri()}/fira-code-latin-{w}-normal.woff2')}}" for w in (400, 500, 600, 700)) + r'''
:root{--bg:#0D1117;--s:#161B22;--s2:#1C2128;--line:#30363D;--mut:#8B949E;--tx:#E6EDF3;--red:#FF7B72;--redd:#F85149;--grn:#3FB950;--teal:#39C5CF;--blue:#58A6FF;--amb:#E3B341;--glow:rgba(248,81,73,.45);--glowbg:rgba(248,81,73,.22)}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:360px;height:640px;overflow:hidden;background:var(--bg);color:var(--tx);font-family:'Fira Code','Noto Color Emoji',monospace;font-variant-ligatures:none}
#glow{position:absolute;inset:0;background:radial-gradient(120% 60% at 50% 0%,var(--glowbg),transparent 60%)}
#prog{position:absolute;top:0;left:0;height:3px;background:var(--redd)}
#bar{position:absolute;top:84px;left:18px;display:flex;gap:8px;align-items:center}
.pill{white-space:nowrap;font-size:10px;font-weight:700;letter-spacing:.08em;color:#fff;background:var(--redd);padding:5px 9px;border-radius:4px}
.pill.ok{background:#238636} .pill.amb{background:#9E6A03} body.cyan .pill{background:#1FA9B4;color:#041316}
.src{font-size:9.5px;color:var(--mut);white-space:nowrap}
#stage{position:absolute;top:118px;left:18px;width:300px;height:280px}
#cap{position:absolute;top:412px;left:18px;width:290px;font-size:16px;font-weight:600;line-height:1.35;color:var(--tx)}
#cap b{color:var(--red);font-weight:700}
.h1{font-size:30px;font-weight:700;line-height:1.12;letter-spacing:-.01em}
.red{color:var(--red)} .grn{color:var(--grn)} .mut{color:var(--mut)} .teal{color:var(--teal)}
.card{background:var(--s);border:1px solid var(--line);border-radius:12px;padding:14px}
.row{display:flex;gap:10px;align-items:flex-start;font-size:13.5px;line-height:1.35;margin:7px 0}
.row .ic{width:20px;flex-shrink:0;text-align:center}
.note{font-size:11px;color:var(--mut);margin-top:10px;border-top:1px solid var(--line);padding-top:9px}
.file{font-size:11.5px;line-height:1.9;color:var(--mut)}
.file .hd{color:var(--tx);font-weight:600;font-size:12px;margin-bottom:6px}
.keychip{display:inline-block;font-size:13px;font-weight:700;color:#fff;background:var(--redd);border-radius:6px;padding:6px 10px;box-shadow:0 6px 20px rgba(248,81,73,.45)}
.node{position:absolute;width:104px;text-align:center;font-size:11px;color:var(--mut)}
.node .bx{height:64px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:30px;margin-bottom:6px;border:1px solid var(--line);background:var(--s)}
.node .bx.bad{border-color:var(--redd);background:rgba(248,81,73,.12)}
.term{background:#010409;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.term .tb{display:flex;gap:6px;padding:9px 12px;background:var(--s2)} .term .tb i{width:9px;height:9px;border-radius:50%;background:#30363d}
.term .tb i:nth-child(1){background:#ff5f57}.term .tb i:nth-child(2){background:#febc2e}.term .tb i:nth-child(3){background:#28c840}
.term .bd{padding:14px;font-size:15px;line-height:1.55;font-weight:600}
.chk{display:flex;gap:12px;align-items:center;font-size:15px;font-weight:600;margin:14px 0;transition:none}
.box{width:24px;height:24px;border-radius:6px;border:2px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0}
.box.on{background:#238636;border-color:#238636;color:#fff}
.btn{display:block;text-align:center;padding:12px;border-radius:9px;font-size:13.5px;font-weight:600;margin-top:10px}
.btn.p{background:var(--teal);color:#071318} .btn.s{border:1px solid var(--line)}
'''

JS = r'''
const ease = x => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
const ap = (lt, at, dur = .35) => ease((lt - at) / dur);            // 0→1 appear progress
const st = (p, dy = 14) => `opacity:${p};transform:translateY(${(1 - p) * dy}px)`;
const S = {
  alert: (p, lt) => `<div style="${st(ap(lt,0))}"><div class="h1">${p.l1}</div><div class="h1 red" style="margin-top:6px">${p.l2}</div></div>
     <div style="margin-top:34px;display:flex;align-items:center;gap:16px;${st(ap(lt,.5))}">
       <div style="font-size:64px;line-height:1">💻</div>
       <div class="keychip" style="transform:scale(${1 + .06 * Math.sin(lt * 6)})">🔑 ${p.key}</div></div>`,
  info: (p, lt) => `<div class="card" style="${st(ap(lt,0))}">${p.rows.map((r, i) =>
       `<div class="row" style="${st(ap(lt, .35 + i * .55), 8)}"><span class="ic">${r[0]}</span><span>${r[1]}</span></div>`).join('')}
       <div class="note" style="opacity:${ap(lt, .35 + p.rows.length * .55)}">${p.note}</div></div>`,
  filedrop: (p, lt) => { const d = ap(lt, .5, .7);
     return `<div class="card file" style="${st(ap(lt,0))}"><div class="hd">${p.file}</div>${p.lines.map(l => `<div>${l}</div>`).join('')}
       <div style="height:34px;position:relative"><div class="keychip" style="position:absolute;left:0;top:${(1 - d) * -150}px;opacity:${Math.min(1, d * 1.5)}">${p.key}</div></div></div>
       <div class="mut" style="font-size:12px;margin-top:14px;${st(ap(lt, 1.4))}">${p.sub}</div>`; },
  tunnel: (p, lt) => { const dots = [0, 1, 2, 3, 4].map(k => { const x = ((lt * .55 + k / 5) % 1); return `<div style="position:absolute;top:31px;left:${116 + x * 64}px;width:7px;height:7px;border-radius:50%;background:var(--redd);opacity:${Math.sin(x * Math.PI)}"></div>`; }).join('');
     return `<div style="position:relative;height:150px;${st(ap(lt,0))}">
       <div class="node" style="left:0;top:0"><div class="bx">💻</div>your laptop</div>
       <div style="position:absolute;top:34px;left:112px;width:76px;border-top:2px dashed var(--redd)"></div>${dots}
       <div class="node" style="left:192px;top:0"><div class="bx bad">🕵️</div>attacker server</div></div>
       <div class="card" style="margin-top:6px;${st(ap(lt,.6))}"><div class="row"><span class="ic">🔁</span><span>${p.l1}</span></div><div class="row"><span class="ic">⏻</span><span>${p.l2}</span></div></div>`; },
  terminal: (p, lt) => `<div class="term" style="${st(ap(lt,0))}"><div class="tb"><i></i><i></i><i></i></div><div class="bd">
       <div><span style="color:var(--blue)">$</span> ${p.cmd.slice(0, Math.floor(Math.max(0, lt - .15) * 70))}${lt < .15 + p.cmd.length / 70 && Math.floor(lt * 2) % 2 ? '▋' : ''}</div>
       <div class="mut" style="font-size:12.5px;margin-top:12px;opacity:${ap(lt, .25 + p.cmd.length / 70)}">${p.out}</div></div></div>
       <div class="mut" style="font-size:12px;margin-top:12px;${st(ap(lt, .45 + p.cmd.length / 70))}">${p.sub}</div>`,
  checklist: (p, lt) => `<div style="${st(ap(lt,0))}"><div class="h1" style="font-size:22px;margin-bottom:6px">${p.title}</div>${p.items.map((it, i) => {
       const on = lt > .5 + i * p.gap; return `<div class="chk" style="${st(ap(lt, .2 + i * p.gap), 8)}"><div class="box ${on ? 'on' : ''}">${on ? '✓' : ''}</div><span>${it}</span></div>`; }).join('')}</div>`,

  warning: (p, lt) => { const pulse = 1 + .08 * Math.sin(lt * 7); const flash = lt < .6 ? (Math.floor(lt * 10) % 2 ? .9 : .2) : .25 + .1 * Math.sin(lt * 5);
     return `<div style="position:fixed;inset:0;box-shadow:inset 0 0 0 5px rgba(248,81,73,${flash});pointer-events:none"></div>
       <div style="text-align:center;padding-top:4px"><svg width="96" height="86" viewBox="0 0 100 90" style="transform:scale(${pulse})"><path d="M50 4 L96 86 H4 Z" fill="#F85149" stroke="#FF7B72" stroke-width="3" stroke-linejoin="round"/><rect x="45" y="30" width="10" height="30" rx="3" fill="#fff"/><circle cx="50" cy="72" r="6" fill="#fff"/></svg>
       <div style="font-size:44px;font-weight:700;letter-spacing:.12em;color:var(--red);margin-top:4px;${st(ap(lt,.1))}">WARNING</div>
       <div style="font-size:21px;font-weight:700;line-height:1.3;margin-top:12px;${st(ap(lt,.7))}">${p.l1}</div>
       <div style="font-size:21px;font-weight:700;line-height:1.3;color:var(--red);${st(ap(lt,1.3))}">${p.l2}</div></div>`; },
  affected: (p, lt) => `<div style="font-size:26px;font-weight:700;${st(ap(lt,0))}">${p.title}</div>${p.items.map((it, i) => { const on = ap(lt, .45 + i * .75, .25);
       return `<div style="display:flex;gap:12px;align-items:center;margin-top:14px;font-size:16px;font-weight:600;${st(ap(lt, .3 + i * .75), 10)}"><div class="box ${on > .5 ? 'on' : ''}" style="width:28px;height:28px">${on > .5 ? '✓' : ''}</div><span>${it}</span></div>`; }).join('')}
       <div style="margin-top:20px;display:inline-block;background:rgba(248,81,73,.15);border:1px solid var(--redd);color:var(--red);font-weight:700;font-size:16px;padding:9px 14px;border-radius:9px;${st(ap(lt, .5 + p.items.length * .75))}">⚠ ${p.verdict}</div>`,
  keyplant: (p, lt) => { const f = ap(lt, .5, 1.1); const x = 200 - f * 120, y = 10 + f * 120;
     return `<div style="position:relative;height:250px">
       <div style="position:absolute;left:206px;top:0;font-size:54px">🕵️</div><div style="position:absolute;left:196px;top:62px;font-size:11px" class="mut">hacker</div>
       <div style="position:absolute;left:40px;top:120px;width:150px;height:96px;border-radius:12px;border:2px solid ${f > .98 ? 'var(--redd)' : 'var(--line)'};background:var(--s);display:flex;align-items:center;justify-content:center;font-size:54px;box-shadow:${f > .98 ? '0 0 30px rgba(248,81,73,.5)' : 'none'}">💻</div>
       <div style="position:absolute;left:62px;top:222px;font-size:12px" class="mut">your PC</div>
       <div style="position:absolute;left:${x}px;top:${y}px;font-size:38px;transform:rotate(${-30 + f * 30}deg)">🔑</div></div>
       <div class="keychip" style="font-size:16px;${st(ap(lt, 1.7))}">svc-telemetry</div>`; },
  door: (p, lt) => { const g = ap(lt, .6, .5);
     return `<div style="text-align:center"><div style="display:flex;justify-content:center;gap:30px;align-items:center;margin-top:6px">
       <div style="${st(ap(lt,0))}"><div style="font-size:60px;filter:grayscale(${g})">🗑️</div><div style="font-size:13px;font-weight:600">Uninstall</div></div>
       <div style="font-size:28px;color:var(--mut)">→</div>
       <div style="${st(ap(lt,.5))}"><div style="font-size:60px;filter:drop-shadow(0 0 ${14 * g}px #F85149)">🚪</div><div style="font-size:13px;font-weight:600" class="red">still open</div></div></div>
       <div style="font-size:30px;font-weight:700;margin-top:26px;${st(ap(lt,.8))}">${p.l1}</div><div style="font-size:30px;font-weight:700;color:var(--red);${st(ap(lt,1.1))}">${p.l2}</div></div>`; },
  step: (p, lt) => `<div style="${st(ap(lt,0))}"><div style="display:flex;align-items:center;gap:12px"><div style="width:44px;height:44px;border-radius:50%;background:${p.color || 'var(--teal)'};color:#071318;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700">${p.n}</div>
       <div style="font-size:24px;font-weight:700">${p.title}</div></div>
       ${p.cmd ? `<div class="term" style="margin-top:16px"><div class="tb"><i></i><i></i><i></i></div><div class="bd" style="font-size:16px"><span style="color:var(--blue)">$</span> ${p.cmd.slice(0, Math.floor(Math.max(0, lt - .2) * 60))}</div></div>` : ''}
       ${(p.lines || []).map((l, i) => `<div style="font-size:17px;font-weight:600;margin-top:14px;line-height:1.35;${st(ap(lt, .3 + i * (p.gap || .9)), 10)}">${l}</div>`).join('')}
       ${p.sub ? `<div class="mut" style="font-size:12px;margin-top:12px;${st(ap(lt, 1.2))}">${p.sub}</div>` : ''}</div>`,
  share: (p, lt) => `<div style="text-align:center;padding-top:6px"><div style="font-size:64px;transform:translate(${Math.min(lt, .8) * 30}px,${-Math.min(lt, .8) * 18}px) rotate(${-10 + Math.min(lt,.8) * 12}deg)">✈️</div>
       <div style="font-size:27px;font-weight:700;line-height:1.25;margin-top:16px;${st(ap(lt,.2))}">${p.l1}</div><div style="font-size:27px;font-weight:700;color:var(--teal);${st(ap(lt,.5))}">${p.l2}</div>
       ${p.kw ? `<div class="card" style="margin-top:22px;${st(ap(lt,.9))}"><span class="mut" style="font-size:13px">${p.kwText || 'Full cleanup steps? Comment '}</span><b style="color:var(--teal);font-size:18px">${p.kw}</b></div>` : `<div class="btn p" style="margin-top:24px;${st(ap(lt,.9))}">Follow @developer_coding_tricks</div>`}</div>`,
  dyk: (p, lt) => `<div style="text-align:center;padding-top:6px"><div style="font-size:64px;transform:scale(${.6 + .4 * ap(lt, 0, .3)}) rotate(${Math.sin(lt * 3) * 4}deg)">💡</div>
       <div style="font-size:15px;font-weight:700;letter-spacing:.14em;color:var(--amb);margin-top:10px;${st(ap(lt,.15))}">${p.label || "DID YOU KNOW?"}</div>
       <div style="font-size:28px;font-weight:700;line-height:1.2;margin-top:14px;${st(ap(lt,.5))}">${p.l1}</div>
       <div style="font-size:28px;font-weight:700;line-height:1.2;color:var(--red);${st(ap(lt,1.1))}">${p.l2}</div></div>`,
  bignum: (p, lt) => { const f = ap(lt, p.at || 1.2, .4);
     return `<div style="text-align:center"><div class="mut" style="font-size:13px;${st(ap(lt,0))}">${p.top}</div>
       <div style="display:flex;justify-content:center;gap:8px;margin-top:18px">${[0,1,2,3,4].map(i => `<div style="font-size:40px;${st(ap(lt, .2 + i * .12))};filter:${i === 4 && f > .5 ? 'drop-shadow(0 0 14px var(--redd))' : 'grayscale(.2)'}">${i === 4 && f > .5 ? '☠️' : '📦'}</div>`).join('')}</div>
       <div style="font-size:68px;font-weight:700;color:var(--red);margin-top:14px;transform:scale(${.7 + .3 * f});opacity:${f}">${p.num}</div>
       <div style="font-size:19px;font-weight:700;${st(ap(lt, (p.at || 1.2) + .3))}">${p.sub}</div></div>`; },
  repeat: (p, lt) => `<div style="font-size:22px;font-weight:700;margin-bottom:12px;${st(ap(lt,0))}">${p.title}</div>${[0,1,2].map(i =>
       `<div class="term" style="margin-top:10px;${st(ap(lt, .4 + i * .7), 10)}"><div class="bd" style="font-size:13px;padding:10px 12px"><span class="mut">AI:</span> try <span class="red">${p.pkg}</span> ${i ? '<span class="mut">(again)</span>' : ''}</div></div>`).join('')}`,
  bigword: (p, lt) => `<div style="text-align:center;padding-top:30px"><div class="mut" style="font-size:14px;${st(ap(lt,0))}">${p.top}</div>
       <div style="font-size:${p.size || 31}px;font-weight:700;color:var(--red);margin-top:14px;letter-spacing:.02em;transform:scale(${.8 + .2 * ap(lt,.15,.3)});opacity:${ap(lt,.15,.3)};text-shadow:0 0 24px var(--glow)">${p.word}</div>
       <div style="font-size:15px;margin-top:16px;${st(ap(lt,.7))}">${p.sub}</div></div>`,
  tree: (p, lt) => `<div class="card" style="font-size:15px;line-height:2;${st(ap(lt,0))}"><div class="mut" style="font-size:12px">📁 ${p.root}</div>${p.items.map((it, i) => {
       const hi = it === p.hi, on = hi && lt > (p.at || 1.2);
       return `<div style="padding:0 8px;border-radius:6px;${st(ap(lt, .2 + i * .15), 6)};${on ? 'background:rgba(57,197,207,.16);color:var(--teal);font-weight:700;box-shadow:0 0 0 1px var(--teal) inset' : ''}">${it.endsWith('/') ? '📁' : '📄'} ${it}${on ? ' ←' : ''}</div>`; }).join('')}</div>
       <div class="mut" style="font-size:12px;margin-top:12px;${st(ap(lt, (p.at || 1.2) + .3))}">${p.sub}</div>`,
  filecard: (p, lt) => `<div class="term" style="${st(ap(lt,0))}"><div class="tb"><i></i><i></i><i></i><span style="margin-left:8px;font-size:11px" class="mut">${p.file}</span></div><div class="bd" style="font-size:14px">${p.lines.map((l, i) =>
       `<div style="${st(ap(lt, (p.d0 ?? .3) + i * (p.gap || .45)), 6)};white-space:pre;${l.startsWith('#') ? 'color:var(--teal);margin-top:' + (i ? '10px' : '0') : ''}">${l}</div>`).join('')}</div></div>
       ${p.sub ? `<div class="mut" style="font-size:12px;margin-top:12px;${st(ap(lt, 1.6))}">${p.sub}</div>` : ''}`,
  prompt: (p, lt) => { const n = Math.floor(Math.max(0, lt - .5) * (p.cps || 55)), txt = p.text.slice(0, n), typing = n < p.text.length;
     return `<div style="display:flex;align-items:center;gap:12px;${st(ap(lt,0))}"><div style="width:44px;height:44px;border-radius:50%;background:var(--teal);color:#071318;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700">${p.n}</div>
       <div style="font-size:22px;font-weight:700">${p.title}</div></div>
       <div style="margin-top:16px;background:var(--s);border:1px solid var(--teal);border-radius:14px 14px 14px 4px;padding:14px;font-size:15px;line-height:1.5;font-weight:600;box-shadow:0 0 22px rgba(57,197,207,.18);${st(ap(lt,.25))}">
       <div class="mut" style="font-size:11px;margin-bottom:6px">💬 You → AI</div>${txt}${typing && Math.floor(lt * 3) % 2 ? '<span class="teal">▋</span>' : ''}</div>
       <div class="mut" style="font-size:12px;margin-top:12px;${st(ap(lt, .5 + p.text.length / (p.cps || 55)))}">${p.sub || ''}</div>`; },
  cycle: (p, lt) => { const k = Math.min(p.items.length - 1, Math.floor(Math.max(0, lt - .3) / (p.every || .8)));
     return `<div style="text-align:center;padding-top:20px"><div class="mut" style="font-size:15px;${st(ap(lt,0))}">${p.top}</div>
       <div style="font-size:24px;font-weight:700;margin-top:14px;text-decoration:line-through;color:var(--mut)">Docker</div>
       <div style="font-size:16px;margin:8px 0" class="mut">↓</div>
       ${p.items.map((it, i) => `<div style="font-size:${i === k ? 30 : 17}px;font-weight:700;margin-top:6px;color:${i === k ? 'var(--teal)' : i < k ? 'var(--tx)' : 'var(--line)'};${i === k ? 'text-shadow:0 0 20px var(--glow)' : ''}">${it}</div>`).join('')}</div>`; },
  save: (p, lt) => `<div style="text-align:center;padding-top:10px"><div style="font-size:60px;transform:translateY(${Math.sin(lt * 4) * 4}px)">🔖</div>
       <div style="font-size:27px;font-weight:700;line-height:1.25;margin-top:14px;${st(ap(lt,.2))}">${p.l1}</div><div style="font-size:27px;font-weight:700;color:var(--teal);${st(ap(lt,.5))}">${p.l2}</div>
       ${p.ask ? `<div class="card" style="margin-top:20px;${st(ap(lt,.8))}"><span style="font-size:14px">💬 ${p.ask}</span></div>` : ''}<div class="btn p" style="margin-top:14px;${st(ap(lt,.9))}">Follow @developer_coding_tricks</div></div>`,
  end: (p, lt) => `<div style="${st(ap(lt,0))};padding-top:6px"><div class="h1" style="font-size:26px">${p.l1}</div><div class="h1 red" style="font-size:26px">${p.l2}</div>
       <div class="card" style="margin-top:22px;text-align:center;${st(ap(lt,.4))}"><div style="font-size:12px" class="mut">Comment</div><div style="font-size:30px;font-weight:700;color:var(--teal);letter-spacing:.06em">${p.kw}</div><div style="font-size:12px" class="mut">${p.kwsub}</div></div>
       <div class="btn p" style="${st(ap(lt,.7))}">Follow @developer_coding_tricks</div></div>`,
};
window.render = (R, t) => {
  if (R.theme === 'cyan' && !window._th) { window._th = 1; const r = document.documentElement.style;
    for (const [k, v] of [['--red','#39C5CF'],['--redd','#1FA9B4'],['--amb','#39C5CF'],['--glow','rgba(57,197,207,.45)'],['--glowbg','rgba(57,197,207,.20)']]) r.setProperty(k, v);
    document.body.classList.add('cyan'); }
  const sc = R.scenes.find(s => t >= s.t0 && t < s.t1) || R.scenes[R.scenes.length - 1];
  const lt = t - sc.t0;
  document.getElementById('stage').innerHTML = S[sc.type](sc, lt);
  const c = R.captions.find(c => t >= c.start - .05 && t < c.end + .2);
  document.getElementById('cap').innerHTML = c ? c.html : '';
  document.getElementById('prog').style.width = (t / R.duration * 100) + '%';
  document.getElementById('pill').textContent = sc.pill || R.pill;
  document.getElementById('pill').className = 'pill' + (sc.pillOk ? ' ok' : sc.pillAmb ? ' amb' : '');
  document.getElementById('cap').style.display = (sc.type === 'end' || sc.noCap) ? 'none' : '';
};
'''

PAGE = f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div id="glow"></div><div id="prog"></div>
<div id="bar"><span class="pill" id="pill"></span><span class="src" id="src"></span></div>
<div id="stage"></div><div id="cap"></div><script>{JS}</script></body></html>'''


def build(d):
    d = pathlib.Path(d).resolve()
    R = json.loads((d / 'scenes.json').read_text(encoding='utf-8'))
    tmp = pathlib.Path(tempfile.mkdtemp()); page = tmp / 'p.html'; page.write_text(PAGE, encoding='utf-8')
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 640}, device_scale_factor=3)
        pg.goto(page.as_uri()); pg.evaluate('document.fonts.ready')
        pg.evaluate('(s) => document.getElementById("src").textContent = s', R.get('source', ''))
        issues = []
        for i in range(int(R['duration'] * FPS)):
            t = i / FPS
            pg.evaluate('([R,t]) => render(R,t)', [R, t])
            if i % 15 == 0:  # overflow / safe-zone check
                bad = pg.evaluate('''() => { const o=[]; for (const id of ['stage','cap']) { const e=document.getElementById(id);
                    for (const c of e.querySelectorAll('*')) { const r=c.getBoundingClientRect(); if (r.width && (r.right>340 || r.bottom>485 || r.top<80)) o.push(id+':'+c.className+':'+Math.round(r.right)+','+Math.round(r.bottom)); } } return o.slice(0,3); }''')
                if bad: issues.append((round(t, 1), bad))
            pg.screenshot(path=str(tmp / f'f{i:04d}.jpg'), type='jpeg', quality=92)
        pg.evaluate('([R,t]) => render(R,t)', [R, R.get('cover_t', 1.0)]); pg.screenshot(path=str(d / 'cover.jpg'), type='jpeg', quality=92)
        b.close()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', str(tmp / 'f%04d.jpg'), '-c:v', 'libx264',
                    '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', str(d / 'reel.mp4')], check=True)
    shutil.rmtree(tmp)
    return issues


if __name__ == '__main__':
    for d in sys.argv[1:]:
        iss = build(d)
        print(d, 'safe-zone issues:', iss[:6] if iss else 'none')
