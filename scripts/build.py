"""
Build static, crawlable HTML from data/content.json.

The site is rendered in the browser by assets/js/site.js, but search engines and
link previews (LinkedIn, WhatsApp, Slack...) read the raw HTML. This script writes
every page with:
  * a full <head> (title, description, canonical, Open Graph, JSON-LD)
  * a static snapshot of the page content inside <main id="app">, which site.js
    replaces with the interactive version as soon as it loads
  * one real page per blog post at /blog/<slug>/
  * sitemap.xml

It runs automatically in GitHub Actions (.github/workflows/build.yml) whenever
data/content.json changes, so edits made in the admin panel are picked up.
Run locally with:  python scripts/build.py
"""
import datetime as dt
import html
import json
import os
import re
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://khalilalakbarzade.github.io"
GOOGLE_VERIFICATION = "FEbZzHh8YhZ8UCIfSkeffmV2mKZ8TBPeVruwciy36L8"  # Search Console ownership (home page)
ASSET_V = "8"  # bump when CSS/JS change so browsers fetch the new files

FONTS = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@500;600;700&display=swap"

esc = lambda s: html.escape(str(s or ""), quote=True)


def t(v, lang="en"):
    """Bilingual value -> string/list in `lang`, falling back to English."""
    if v is None:
        return ""
    if isinstance(v, (str, int, float, list)):
        return v
    x = v.get(lang)
    if isinstance(x, list):
        return x or v.get("en") or []
    return x or v.get("en") or ""


def tl(v):
    r = t(v)
    return [x for x in r if x] if isinstance(r, list) else []


MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def fmt_month(s, empty="Present"):
    if not s:
        return empty
    parts = s.split("-")
    return f"{MONTHS[int(parts[1]) - 1]} {parts[0]}" if len(parts) > 1 else parts[0]


def fmt_range(a, b):
    return f"{fmt_month(a)} – {fmt_month(b)}"


def url(s):
    s = str(s or "").strip()
    return s if re.match(r"^(https?:|mailto:|/|#)", s, re.I) else ("https://" + s if s else "")


def abs_url(s):
    s = url(s)
    return SITE + s if s.startswith("/") else s


def clip(s, n=158):
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    return s if len(s) <= n else s[: n - 1].rsplit(" ", 1)[0] + "…"


# ---------- tiny markdown (mirrors assets/js/md.js) ----------
def _inline(s):
    codes = []

    def keep(m):
        codes.append(m.group(1))
        return f"\x00{len(codes) - 1}\x00"

    s = re.sub(r"`([^`]+)`", keep, s)
    s = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)\)", lambda m: f'<img src="{m.group(2)}" alt="{m.group(1)}" loading="lazy">', s)
    s = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", lambda m: f'<a href="{m.group(2) if re.match(r"^(https?:|mailto:|/|#)", m.group(2)) else "#"}">{m.group(1)}</a>', s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(^|[^*])\*([^*\s][^*]*)\*", r"\1<em>\2</em>", s)
    return re.sub(r"\x00(\d+)\x00", lambda m: f"<code>{codes[int(m.group(1))]}</code>", s)


def md(src):
    lines = html.escape(src or "", quote=False).replace("\r\n", "\n").split("\n")
    out, i = [], 0
    block_start = re.compile(r"^(#{1,4}\s|```|&gt;|\s*[-*+]\s|\s*\d+[.)]\s|-{3,}\s*$)")
    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            buf, i = [], i + 1
            while i < len(lines) and not lines[i].startswith("```"):
                buf.append(lines[i]); i += 1
            out.append(f"<pre><code>{chr(10).join(buf)}</code></pre>"); i += 1; continue
        if not line.strip():
            i += 1; continue
        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            n = min(4, max(2, len(m.group(1))))
            out.append(f"<h{n}>{_inline(m.group(2))}</h{n}>"); i += 1; continue
        if re.match(r"^(-{3,}|\*{3,})\s*$", line):
            out.append("<hr>"); i += 1; continue
        if line.startswith("&gt;"):
            buf = []
            while i < len(lines) and lines[i].startswith("&gt;"):
                buf.append(re.sub(r"^&gt;\s?", "", lines[i])); i += 1
            out.append(f"<blockquote>{_inline(' '.join(buf))}</blockquote>"); continue
        for pat, tag in ((r"^\s*[-*+]\s+", "ul"), (r"^\s*\d+[.)]\s+", "ol")):
            if re.match(pat, line):
                buf = []
                while i < len(lines) and re.match(pat, lines[i]):
                    buf.append(f"<li>{_inline(re.sub(pat, '', lines[i]))}</li>"); i += 1
                out.append(f"<{tag}>{''.join(buf)}</{tag}>"); break
        else:
            buf = []
            while i < len(lines) and lines[i].strip() and not block_start.match(lines[i]):
                buf.append(lines[i]); i += 1
            if not buf:
                buf.append(lines[i]); i += 1
            out.append(f"<p>{_inline(' '.join(buf))}</p>")
    return "\n".join(out)


# ---------- page shell ----------
def page(path, *, page_type, title, desc, canonical, body, jsonld=None, og_type="website", image=None,
         robots=None, extra_body_attr="", verify=False):
    ld = "".join(
        f'\n  <script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>' for x in (jsonld or [])
    )
    doc = f"""<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(desc)}" />{f'{chr(10)}  <meta name="google-site-verification" content="{GOOGLE_VERIFICATION}" />' if verify else ''}{f'{chr(10)}  <meta name="robots" content="{robots}" />' if robots else ''}
  <link rel="canonical" href="{esc(canonical)}" />
  <meta property="og:site_name" content="Khalil Alakbarzade" />
  <meta property="og:title" content="{esc(title)}" />
  <meta property="og:description" content="{esc(desc)}" />
  <meta property="og:url" content="{esc(canonical)}" />
  <meta property="og:type" content="{og_type}" />
  <meta property="og:image" content="{esc(image or SITE + '/assets/profile.jpg')}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="theme-color" content="#0a0b0d" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="{FONTS}" rel="stylesheet" />
  <link rel="stylesheet" href="/assets/css/site.css?v={ASSET_V}" />
  <link rel="icon" type="image/png" href="/favicon.png" />
  <script>document.documentElement.setAttribute("data-theme", localStorage.getItem("theme") || "dark");</script>{ld}
</head>
<body data-page="{page_type}"{extra_body_attr}>
  <header class="site-header" id="site-header"></header>
  <main id="app">
<div class="seo container">
{body}
</div>
  </main>
  <footer class="site-footer" id="site-footer"></footer>
  <script src="/assets/js/md.js?v={ASSET_V}"></script>
  <script src="/assets/js/site.js?v={ASSET_V}"></script>
</body>
</html>
"""
    full = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8", newline="\n") as f:
        f.write(doc)


# ---------- snapshots ----------
def project_html(p):
    links = []
    if p.get("github"):
        links.append(f'<a href="{esc(url(p["github"]))}">GitHub</a>')
    if p.get("demo"):
        links.append(f'<a href="{esc(url(p["demo"]))}">Live demo</a>')
    return (f'<article><h3>{esc(t(p.get("title")))}</h3><p>{esc(t(p.get("desc")))}</p>'
            f'<p>Tools: {esc(", ".join(p.get("tools") or []))}</p>{" · ".join(links)}</article>')


def published_posts(d):
    posts = [p for p in d.get("posts", []) if p.get("published") and p.get("slug")]
    return sorted(posts, key=lambda p: p.get("date") or "", reverse=True)


def build(d):
    prof = d["profile"]
    name = t(prof.get("name"))
    role = t(prof.get("role"))
    show = lambda k: (d.get("settings", {}).get("showSections", {}).get(k, True)) is not False
    socials = [url(s.get("url")) for s in prof.get("socials", []) if s.get("url")]
    posts = published_posts(d)
    today = dt.date.today().isoformat()

    # ---------- home ----------
    home_desc = clip(f"{name} ({t(prof.get('name'), 'az')}) – {role} based in {t(prof.get('location'))}. {t(prof.get('heroIntro'))}")
    b = [f"<h1>{esc(name)}</h1>",
         f"<p><strong>{esc(role)}</strong> · {esc(t(prof.get('tagline')))} · {esc(t(prof.get('location')))}</p>",
         f"<p>{esc(t(prof.get('heroIntro')))}</p>"]
    if show("about"):
        b.append("<h2>About</h2>")
        b += [f"<p>{esc(x)}</p>" for x in re.split(r"\n\s*\n", t(prof.get("about"))) if x.strip()]
    if show("journey") and d.get("experience"):
        b.append("<h2>Experience</h2>")
        for e in d["experience"]:
            b.append(f"<article><h3>{esc(t(e.get('role')))} — {esc(t(e.get('org')))}</h3>"
                     f"<p>{esc(fmt_range(e.get('start'), e.get('end')))} · {esc(t(e.get('location')))}</p>"
                     f"<ul>{''.join(f'<li>{esc(x)}</li>' for x in tl(e.get('bullets')))}</ul></article>")
    if show("journey") and d.get("education"):
        b.append("<h2>Education</h2>")
        for e in d["education"]:
            b.append(f"<article><h3>{esc(t(e.get('degree')))} — {esc(t(e.get('school')))}</h3>"
                     f"<p>{esc(fmt_range(e.get('start'), e.get('end')))}</p>"
                     f"<ul>{''.join(f'<li>{esc(x)}</li>' for x in tl(e.get('details')))}</ul></article>")
    if d.get("skills"):
        b.append("<h2>Skills</h2>")
        for g in d["skills"]:
            b.append(f"<h3>{esc(t(g.get('group')))}</h3><ul>{''.join(f'<li>{esc(x)}</li>' for x in tl(g.get('items')))}</ul>")
        if d.get("languages"):
            b.append("<h3>Languages</h3><ul>" + "".join(
                f"<li>{esc(t(l.get('name')))} ({esc(t(l.get('level')))})</li>" for l in d["languages"]) + "</ul>")
    if show("projects") and d.get("projects"):
        feat = [p for p in d["projects"] if p.get("featured")] or d["projects"][:3]
        b.append('<h2>Selected projects</h2>' + "".join(project_html(p) for p in feat[:5]) +
                 f'<p><a href="/projects/">All {len(d["projects"])} projects</a></p>')
    if show("certificates") and d.get("certificates"):
        b.append("<h2>Certificates</h2><ul>" + "".join(
            f"<li>{esc(t(c.get('name')))} — {esc(t(c.get('issuer')))}{(' (' + esc(fmt_month(c.get('date'), '')) + ')') if c.get('date') else ''}</li>"
            for c in d["certificates"]) + "</ul>")
    if show("awards") and d.get("awards"):
        b.append("<h2>Awards &amp; achievements</h2><ul>" + "".join(
            f"<li><strong>{esc(t(a.get('title')))}</strong> — {esc(t(a.get('org')))}. {esc(t(a.get('desc')))}</li>"
            for a in d["awards"]) + "</ul>")
    if show("blog") and posts:
        b.append("<h2>Writing</h2><ul>" + "".join(
            f'<li><a href="/blog/{esc(p["slug"])}/">{esc(t(p.get("title")))}</a></li>' for p in posts[:5]) + "</ul>")
    if show("contact"):
        b.append("<h2>Contact</h2>")
        if prof.get("email"):
            b.append(f'<p><a href="mailto:{esc(prof["email"])}">{esc(prof["email"])}</a></p>')
        b.append("<p>" + " · ".join(f'<a href="{esc(url(s.get("url")))}">{esc(s.get("label"))}</a>'
                                    for s in prof.get("socials", [])) + "</p>")
        if prof.get("cv"):
            b.append(f'<p><a href="{esc(prof["cv"])}">Download CV (PDF)</a></p>')

    schools = []
    for e in d.get("education", []):
        s = t(e.get("school"))
        if s and not any(x["name"] == re.sub(r",\s*(UK|Baku)$", "", s) for x in schools):
            schools.append({"@type": "CollegeOrUniversity", "name": re.sub(r",\s*(UK|Baku)$", "", s)})
    person = {
        "@context": "https://schema.org", "@type": "Person", "@id": SITE + "/#person",
        "name": name,
        "alternateName": [x for x in dict.fromkeys([t(prof.get("name"), "az"), "Xəlil Ələkbərzadə", "Khalil Alakbarzada",
                                                      "Xalil Elekberzade", "Khalil Alak"]) if x and x != name],
        "url": SITE + "/", "image": abs_url(prof.get("photo") or "/assets/profile.jpg"),
        "jobTitle": role, "description": t(prof.get("heroIntro")),
        "address": {"@type": "PostalAddress", "addressLocality": t(prof.get("location")).split(",")[0].strip()},
        "alumniOf": schools, "knowsAbout": d.get("marquee", []), "sameAs": socials,
    }
    website = {"@context": "https://schema.org", "@type": "WebSite", "name": name, "url": SITE + "/",
               "author": {"@id": SITE + "/#person"}}
    page("index.html", page_type="home", title=f"{name} | {role}", desc=home_desc, canonical=SITE + "/",
         body="\n".join(b), jsonld=[person, website], og_type="profile", image=abs_url(prof.get("photo")), verify=True)

    # ---------- projects ----------
    projects = d.get("projects", [])
    page("projects/index.html", page_type="projects", title=f"Projects | {name}",
         desc=clip(f"{len(projects)} data science, machine learning and analytics projects by {name}: " +
                   ", ".join(t(p.get("title")) for p in projects[:4]) + "."),
         canonical=SITE + "/projects/",
         body="<h1>Projects</h1>" + "".join(project_html(p) for p in projects),
         jsonld=[{"@context": "https://schema.org", "@type": "CollectionPage", "name": f"Projects by {name}",
                  "url": SITE + "/projects/", "author": {"@type": "Person", "name": name, "url": SITE + "/"},
                  "hasPart": [{"@type": "SoftwareSourceCode", "name": t(p.get("title")), "description": t(p.get("desc")),
                               "codeRepository": url(p.get("github"))} for p in projects if p.get("github")]}])

    # ---------- blog ----------
    page("blog/index.html", page_type="blog", title=f"Blog | {name}",
         desc=f"Notes on data science, analytics and machine learning by {name}.", canonical=SITE + "/blog/",
         body="<h1>Writing</h1>" + ("<ul>" + "".join(
             f'<li><a href="/blog/{esc(p["slug"])}/">{esc(t(p.get("title")))}</a> — {esc(p.get("date"))}<br>{esc(t(p.get("summary")))}</li>'
             for p in posts) + "</ul>" if posts else "<p>No posts yet.</p>"))

    # legacy/preview route (/blog/post/?s=slug): kept working, not indexed
    page("blog/post/index.html", page_type="post", title=f"Blog | {name}", desc=f"A blog post by {name}.",
         canonical=SITE + "/blog/", robots="noindex, follow", body='<p><a href="/blog/">Blog</a></p>')

    # one real page per post
    blog_dir = os.path.join(ROOT, "blog")
    keep = {"post", "index.html"} | {p["slug"] for p in posts}
    for entry in os.listdir(blog_dir):  # remove pages of deleted/unpublished posts
        full = os.path.join(blog_dir, entry)
        if entry not in keep and os.path.isdir(full) and os.path.exists(os.path.join(full, "index.html")):
            shutil.rmtree(full)
    for p in posts:
        title = t(p.get("title"))
        canon = f"{SITE}/blog/{p['slug']}/"
        cover = abs_url(p.get("cover")) if p.get("cover") else None
        page(f"blog/{p['slug']}/index.html", page_type="post", title=f"{title} | {name}",
             desc=clip(t(p.get("summary")) or re.sub(r"[#*_`>\[\]()!-]", "", t(p.get("body")))),
             canonical=canon, og_type="article", image=cover, extra_body_attr=f' data-slug="{esc(p["slug"])}"',
             body=f"<article><h1>{esc(title)}</h1><p>{esc(p.get('date'))}</p>{md(t(p.get('body')))}</article>",
             jsonld=[{"@context": "https://schema.org", "@type": "BlogPosting", "headline": title,
                      "datePublished": p.get("date"), "url": canon, "keywords": p.get("tags") or [],
                      **({"image": cover} if cover else {}),
                      "author": {"@type": "Person", "name": name, "url": SITE + "/"}}])

    # ---------- sitemap ----------
    urls = [(SITE + "/", today, "1.0"), (SITE + "/projects/", today, "0.8")]
    if posts:
        urls.append((SITE + "/blog/", posts[0].get("date") or today, "0.6"))
        urls += [(f"{SITE}/blog/{p['slug']}/", p.get("date") or today, "0.6") for p in posts]
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sm += [f"  <url><loc>{esc(u)}</loc><lastmod>{m}</lastmod><priority>{pr}</priority></url>" for u, m, pr in urls]
    sm.append("</urlset>\n")
    with open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(sm))
    print(f"built: home, projects, blog, {len(posts)} post page(s), sitemap ({len(urls)} urls)")


if __name__ == "__main__":
    with open(os.path.join(ROOT, "data", "content.json"), encoding="utf-8") as f:
        build(json.load(f))
