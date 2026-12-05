"use client";

import { useEffect, useState } from "react";

const GLYPHS = "{}[]<>/=;$#+-*01";
const STEP = 38;    // ms between frames
const SETTLE = 3;   // frames each letter keeps scrambling after the previous one settles

/** The name "compiles" out of code symbols once on load, left to right. Server HTML is the plain name. */
export default function HeroName({ name }: { name: string }) {
  const [shown, setShown] = useState(name);
  const [done, setDone] = useState(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const chars = [...name];
    let frame = 0;
    setDone(false);
    const id = window.setInterval(() => {
      frame++;
      const settled = Math.floor(frame / SETTLE);
      setShown(chars.map((c, i) => (c === " " || i < settled ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(""));
      if (settled >= chars.length) { window.clearInterval(id); setShown(name); setDone(true); }
    }, STEP);
    return () => window.clearInterval(id);
  }, [name]);

  return (
    <h1 className={`hero-name${done ? " is-done" : ""}`} aria-label={name}>
      <span className="hn-size" aria-hidden="true">{name}</span>
      <span className="hn-live" aria-hidden="true">{shown}</span>
      <i className="caret" aria-hidden="true" />
    </h1>
  );
}
