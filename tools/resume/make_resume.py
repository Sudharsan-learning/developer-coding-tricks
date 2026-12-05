"""Build public/resume.pdf from content/site.json, so the résumé always matches the website.

Usage (needs reportlab: pip install reportlab):
    python tools/resume/make_resume.py
"""
import json
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parents[2]
site = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf8"))
OUT = ROOT / "public" / "resume.pdf"

INK, MUTED, ACCENT, RULE = HexColor("#111827"), HexColor("#4b5563"), HexColor("#0e7c86"), HexColor("#d1d5db")
SUMMARY = ("Senior software engineer with 5+ years of React, Next.js and Node.js work. Builds Freshworks apps and "
           "integrations for Freshdesk and Freshservice, including an enterprise migration of 80,000+ records into "
           "Freshservice, and led a 12-month headless e-commerce build. Adds AI automation with Claude and the OpenAI API.")
GROUPS = {"ai": "AI", "frontend": "Front end", "websites": "Websites", "backend": "Back end",
          "freshworks": "Freshworks", "cloud": "Cloud and DevOps", "tools": "Tools"}

def style(name, **kw):
    base = dict(fontName="Helvetica", fontSize=9, leading=12, textColor=INK)
    base.update(kw)
    return ParagraphStyle(name, **base)

S = {
    "name": style("name", fontName="Helvetica-Bold", fontSize=22, leading=26),
    "role": style("role", fontSize=11, leading=15, textColor=ACCENT),
    "contact": style("contact", fontSize=9, textColor=MUTED),
    "h": style("h", fontName="Helvetica-Bold", fontSize=10.5, leading=14, textColor=ACCENT, spaceBefore=8, spaceAfter=3),
    "body": style("body"),
    "job": style("job", fontName="Helvetica-Bold", fontSize=10, leading=13.5),
    "meta": style("meta", fontSize=9, textColor=MUTED),
    "bullet": style("bullet", leftIndent=10, bulletIndent=0, spaceAfter=1.5),
}

def P(text, s="body", **kw):
    return Paragraph(text, S[s], **kw)

def rule():
    t = Table([[""]], colWidths=["100%"], rowHeights=[1])
    t.setStyle(TableStyle([("LINEBELOW", (0, 0), (-1, -1), 0.6, RULE)]))
    return t

story = []
story += [P(escape(site["name"]), "name"), P(escape(site["role"]), "role")]
contact = [site["email"], site["location"]]
if site.get("linkedin"):
    contact.append(site["linkedin"].replace("https://www.", "").rstrip("/"))
contact.append(site["url"].replace("https://", ""))
story += [Spacer(1, 3), P(" &nbsp;|&nbsp; ".join(escape(c) for c in contact), "contact"), Spacer(1, 8), rule()]

story += [P("Summary", "h"), P(escape(SUMMARY))]

story.append(P("Experience", "h"))
for j in site["experience"]:
    head = Table(
        [[P(f"{escape(j['role'])}, {escape(j['company'])}", "job"), P(f"{escape(j['start'])} – {escape(j['end'])}", "meta")]],
        colWidths=["78%", "22%"],
    )
    head.setStyle(TableStyle([("ALIGN", (1, 0), (1, 0), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                              ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    block = [head, P(escape(j["location"]), "meta"), Spacer(1, 3)]
    block += [Paragraph(escape(x), S["bullet"], bulletText="•") for x in j["points"]]
    story += [KeepTogether(block), Spacer(1, 4)]

story.append(P("Selected projects", "h"))
for p in [p for p in site["projects"] if p.get("result")][:3]:
    line = f"<b>{escape(p['title'])}</b> — {escape(p['body'])}"
    if p.get("result"):
        line += f" <font color='#0e7c86'>{escape(p['result'])}.</font>"
    story.append(Paragraph(line, S["bullet"], bulletText="•"))

story.append(P("Skills", "h"))
for g in site["skills"]:
    story.append(P(f"<b>{escape(GROUPS.get(g['group'], g['group'].title()))}:</b> {escape(', '.join(g['items']))}"))

story.append(P("Education", "h"))
e = site["education"]
story.append(P(f"<b>{escape(e['degree'])}</b>, {escape(e['school'])} ({escape(e['years'])})"))
if site.get("achievements"):
    story.append(P("Recognition", "h"))
    for a in site["achievements"]:
        story.append(P(f"<b>{escape(a['title'])}</b>, {escape(a['detail'])}"))
if site.get("languages"):
    story += [P("Languages", "h"), P(escape(", ".join(site["languages"])))]

doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=14 * mm, bottomMargin=14 * mm,
                        title=f"{site['name']} — Résumé", author=site["name"], subject=site["role"])
doc.build(story)
print(f"wrote {OUT.relative_to(ROOT)}")
