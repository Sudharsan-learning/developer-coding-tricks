import Image from "next/image";
import Link from "next/link";
import HeroName from "@/components/HeroName";
import { TipRows } from "@/components/TipIndex";
import { AdSlot } from "@/components/Chrome";
import CopyEmail from "@/components/CopyEmail";
import ProjectBrief from "@/components/ProjectBrief";
import WorkExplorer from "@/components/WorkExplorer";
import { diffStat, getPosts, getPublished, site, toRows } from "@/lib/posts";
import { jsonLd as toJsonLd } from "@/lib/safe";

const MARQUEE = ["React", "Next.js", "TypeScript", "Node.js", "Freshdesk", "Freshservice", "Claude", "NestJS", "PostgreSQL", "AWS Lambda", "Docker", "Core Web Vitals"];
const HEADLINE = "I build fast web apps, Freshworks integrations and AI automations.";

const FAQ: [string, string][] = [
  ["How do we start?", "Send a short message about what you need, or use the brief builder below to write the email for you. I usually reply within a day."],
  ["How do you price a project?", "After a quick chat about scope, you get a plan, a timeline and a fixed quote in writing before any work starts."],
  ["What do you build with?", "React, Next.js and TypeScript on the front end; Node.js, NestJS and REST APIs behind it; the Freshworks Developer Kit for Freshdesk and Freshservice apps; and Claude for AI automations."],
  ["Will I see progress along the way?", "Yes. You get regular demos while it’s being built, then a clean handover with documentation."],
];

const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

export default function Home() {
  const posts = getPosts();
  const published = getPublished();
  const deleted = published.reduce((sum, p) => sum + diffStat(p).removed, 0);
  const first = site.name.split(" ")[0];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${site.url}/#website`, name: site.brand, url: site.url, inLanguage: "en-IN", publisher: { "@id": `${site.url}/#person` } },
      { "@type": "ProfilePage", url: site.url, mainEntity: { "@id": `${site.url}/#person` } },
      {
        "@type": "Person", "@id": `${site.url}/#person`, name: site.name, url: site.url, email: site.email, jobTitle: site.role,
        ...(site.location && { address: { "@type": "PostalAddress", addressLocality: site.location.split(",")[0], addressCountry: "IN" } }),
        knowsAbout: site.skills.flatMap((g) => g.items),
        ...(site.experience[0] && { worksFor: { "@type": "Organization", name: site.experience[0].company } }),
        ...(site.education && { alumniOf: { "@type": "CollegeOrUniversity", name: site.education.school } }),
        sameAs: [site.instagram, site.linkedin, site.github].filter(Boolean),
      },
    ],
  };
  const channels = [
    site.linkedin && { label: "LinkedIn", value: bare(site.linkedin), href: site.linkedin },
    site.github && { label: "GitHub", value: bare(site.github), href: site.github },
    site.instagram && { label: "Instagram", value: site.handle, href: site.instagram },
    site.whatsapp && { label: "WhatsApp", value: `+${site.whatsapp}`, href: `https://wa.me/${site.whatsapp}` },
  ].filter((c): c is { label: string; value: string; href: string } => Boolean(c));

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: toJsonLd(jsonLd) }} />
      <section className="hero">
        <div className="wrap">
          <div className="hero-top">
            <p className="kicker">{site.roleShort}{site.location ? ` · ${site.location}` : ""}</p>
            {site.available && <p className="status"><span className="dot" aria-hidden="true" />Taking on freelance projects</p>}
          </div>
          <HeroName name={site.name} />
          <div className="hero-grid">
          <div className="hero-copy">
            <p className="hero-tag">{HEADLINE}</p>
            <p className="lede">
              I’m {first}, a senior software engineer with 5+ years of React and full-stack work. Teams hire me to ship
              websites that load fast, Freshdesk and Freshservice apps, and Claude-powered automations that take repetitive work off their plate.
            </p>
            <div className="actions">
              <Link href="/#hire" className="btn btn-primary">Hire me</Link>
              <Link href="/#projects" className="btn">See my work</Link>
              {site.resume && <a href={site.resume} className="btn" download>Download résumé</a>}
            </div>
          </div>
          <Image className="hero-portrait" src="/portrait.webp" alt={`Portrait of ${site.name}`} width={915} height={881} priority sizes="(max-width: 920px) 80vw, 520px" />
          </div>
        </div>
        <div className="marquee" aria-label="Tools I work with">
          {[0, 1].map((k) => (
            <ul key={k} className="marquee-track" aria-hidden={k === 1 || undefined}>
              {MARQUEE.map((m) => <li key={m}>{m}</li>)}
            </ul>
          ))}
        </div>
      </section>

      <div className="wrap">

        <section className="section about" id="about" aria-labelledby="about-h">
          <div className="about-copy">
            <h2 id="about-h">About <em>me</em></h2>
            {site.bio.map((b) => <p key={b}>{b}</p>)}
          </div>
          <dl className="stats">
            {site.stats.map((s) => <div key={s.label}><dd>{s.value}</dd><dt>{s.label}</dt></div>)}
            {deleted > 0
              ? <div><dd className="del">−{deleted}</dd><dt>Lines deleted in the tips</dt></div>
              : <div><dd>{published.reduce((sum, p) => sum + p.tricks.length, 0)}</dd><dt>Tricks shared on Instagram</dt></div>}
          </dl>
        </section>

        {site.projects.length > 0 && (
          <section className="section" id="projects" aria-labelledby="proj-h">
            <h2 id="proj-h">Selected <em>work</em></h2>
            <p className="section-lede">Projects I’ve shipped, with client names left out. Pick a skill to see where I used it.</p>
            <WorkExplorer skills={site.skills} projects={site.projects} />
          </section>
        )}

        {site.experience.length > 0 && (
          <section className="section" id="experience" aria-labelledby="exp-h">
            <div className="section-head">
            <h2 id="exp-h">Where I’ve <em>worked</em></h2>
              {site.resume && <a href={site.resume} download>Download résumé (PDF)</a>}
            </div>
            <ol className="jobs">
              {site.experience.map((j) => (
                <li key={j.company + j.start} className="job">
                  <p className="job-when">{j.start} – {j.end}</p>
                  <div>
                    <h3>{j.role}</h3>
                    <p className="job-at">{j.company}, {j.location}</p>
                    <ul>{j.points.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                </li>
              ))}
            </ol>
            <dl className="facts">
              {site.education && (
                <div><dt>Education</dt><dd>{site.education.degree}<span>{site.education.school}, {site.education.years}</span></dd></div>
              )}
              {site.achievements.map((a) => <div key={a.title}><dt>Recognition</dt><dd>{a.title}<span>{a.detail}</span></dd></div>)}
              {site.languages.length > 0 && <div><dt>Languages</dt><dd>{site.languages.join(", ")}</dd></div>}
            </dl>
          </section>
        )}

        <AdSlot />

        <section className="section" id="hire" aria-labelledby="hire-h">
            <h2 id="hire-h">How I can <em>help</em></h2>
          <p className="section-lede">
            Four kinds of work, each scoped up front. Tell me what you need and I’ll reply with a plan, a timeline and a fixed quote.
          </p>
          <div className="services">
            {site.services.map((s) => (
              <article key={s.title} className="service">
                <h3>{s.title}</h3>
                <p>{s.body}</p>
                <ul>{s.includes.map((x) => <li key={x}>{x}</li>)}</ul>
              </article>
            ))}
          </div>
          <ol className="steps" aria-label="How a project works">
            <li><strong>Tell me the problem</strong><span>A short message is enough to start.</span></li>
            <li><strong>Get a plan and quote</strong><span>Scope, timeline and price in writing before any work.</span></li>
            <li><strong>Review as it’s built</strong><span>Regular demos, then a clean handover with docs.</span></li>
          </ol>
        </section>

        <section className="section" id="tips" aria-labelledby="latest">
          <div className="section-head">
            <h2 id="latest">Latest <em>tips</em></h2>
            <Link href="/tips">See all {posts.length}</Link>
          </div>
          <p className="section-lede section-lede-tight">
            One tested, copyable tip a day, also on <a href={site.instagram} rel="noopener noreferrer" target="_blank">{site.handle}</a>.
          </p>
          <TipRows rows={toRows(published.slice(0, 5))} />
        </section>

        <section className="section" id="faq" aria-labelledby="faq-h">
            <h2 id="faq-h">Common <em>questions</em></h2>
          <div className="faq">
            {FAQ.map(([q, a], i) => (
              <details key={q} open={i === 0}>
                <summary><span className="faq-n">{String(i + 1).padStart(2, "0")}</span>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="section" id="contact" aria-labelledby="contact-h">
          <div className="contact">
            <div className="contact-top">
            <div>
            <h2 id="contact-h">Let’s <em>talk</em></h2>
              <p>Pick what you need below to get a ready-made email, or copy my address. I usually reply within a day.</p>
              {site.email && <CopyEmail email={site.email} />}
            </div>
            {channels.length > 0 && (
              <ul className="channels" aria-label="Other ways to reach me">
                {channels.map((c) => (
                  <li key={c.label}>
                    <a href={c.href} rel="noopener noreferrer" target="_blank">
                      <span className="ch-label">{c.label}</span>
                      <span className="ch-value">{c.value}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            </div>
            {site.email && <ProjectBrief email={site.email} firstName={first} />}
          </div>
        </section>
      </div>
    </>
  );
}
