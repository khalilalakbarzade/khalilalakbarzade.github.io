/* =========================================================
   Site renderer. Every page loads /data/content.json and
   renders from it, so the admin panel controls all content.
   Page type comes from <body data-page="home|projects|blog|post">.
   ========================================================= */
(function () {
  "use strict";
  const esc = MD.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------- state ---------- */
  const root = document.documentElement;
  let lang = localStorage.getItem("lang") || ((navigator.language || "").startsWith("az") ? "az" : "en");
  let theme = localStorage.getItem("theme") || "dark";
  let C = null; // content
  root.setAttribute("data-theme", theme);

  /* ---------- static UI strings ---------- */
  const UI = {
    en: {
      home: "Home", about: "About", journey: "Journey", projects: "Projects", certificates: "Certificates",
      awards: "Awards", blog: "Blog", contact: "Contact", skills: "Skills",
      viewProjects: "View projects", getInTouch: "Get in touch", downloadCV: "Download CV", scroll: "Scroll",
      aboutTitle: "Turning messy data into clear decisions.",
      location: "Location", education: "Education", focus: "Focus", languages: "Languages",
      skillsTitle: "What I work with", interests: "Domains & interests",
      journeyTitle: "Experience & education", journeySub: "Work and education on one timeline. Pick any row to see the details.",
      work: "Work", edu: "Education", roles: "roles", programmes: "programmes", yrs: "yrs experience", projectsN: "projects", certsN: "certificates",
      present: "Present", now: "NOW",
      projectsTitle: "Selected work", allProjects: "All projects", github: "GitHub", demo: "Live demo",
      projectsPageTitle: "Projects", projectsPageSub: "Data science, analytics and visualisation work — from MSc modules, certifications and personal learning.",
      all: "All", search: "Search projects…", noResults: "No projects match.",
      certsTitle: "Certificates", certsSub: "Courses and credentials I've completed.", verify: "Verify",
      awardsTitle: "Awards & achievements",
      blogTitle: "Writing", blogSub: "Notes on data, models and what I'm learning.", allPosts: "All posts", readMore: "Read",
      blogPageSub: "Notes on data science, analytics and the things I'm learning along the way.", noPosts: "No posts yet — check back soon.",
      back: "Back to blog", minRead: "min read", notFound: "Post not found.",
      contactTitle: "Let's work together.", contactSub: "Open to data science roles, research opportunities and collaborations.",
      rights: "All rights reserved.", toTop: "Back to top", menu: "Menu",
    },
    az: {
      home: "Ana səhifə", about: "Haqqımda", journey: "Yol xəritəsi", projects: "Layihələr", certificates: "Sertifikatlar",
      awards: "Nailiyyətlər", blog: "Blog", contact: "Əlaqə", skills: "Bacarıqlar",
      viewProjects: "Layihələrə bax", getInTouch: "Əlaqə saxla", downloadCV: "CV-ni yüklə", scroll: "Aşağı",
      aboutTitle: "Qarışıq datadan aydın qərarlara.",
      location: "Məkan", education: "Təhsil", focus: "Fokus", languages: "Dillər",
      skillsTitle: "İstifadə etdiklərim", interests: "Sahələr və maraqlar",
      journeyTitle: "Təcrübə və təhsil", journeySub: "İş və təhsil bir timeline-da. Detallar üçün istənilən sətri seç.",
      work: "İş", edu: "Təhsil", roles: "vəzifə", programmes: "proqram", yrs: "il təcrübə", projectsN: "layihə", certsN: "sertifikat",
      present: "İndiyədək", now: "İNDİ",
      projectsTitle: "Seçilmiş işlər", allProjects: "Bütün layihələr", github: "GitHub", demo: "Canlı demo",
      projectsPageTitle: "Layihələr", projectsPageSub: "Data elmi, analitika və vizuallaşdırma işləri — magistr modulları, sertifikatlar və şəxsi öyrənmədən.",
      all: "Hamısı", search: "Layihə axtar…", noResults: "Uyğun layihə yoxdur.",
      certsTitle: "Sertifikatlar", certsSub: "Bitirdiyim kurslar və sertifikatlar.", verify: "Yoxla",
      awardsTitle: "Nailiyyətlər və mükafatlar",
      blogTitle: "Yazılar", blogSub: "Data, modellər və öyrəndiklərim haqqında qeydlər.", allPosts: "Bütün yazılar", readMore: "Oxu",
      blogPageSub: "Data elmi, analitika və öyrəndiklərim haqqında qeydlər.", noPosts: "Hələ yazı yoxdur — tezliklə.",
      back: "Bloga qayıt", minRead: "dəq oxu", notFound: "Yazı tapılmadı.",
      contactTitle: "Gəlin birlikdə işləyək.", contactSub: "Data science rolları, tədqiqat imkanları və əməkdaşlıqlara açığam.",
      rights: "Bütün hüquqlar qorunur.", toTop: "Yuxarı", menu: "Menyu",
    },
  };
  const u = k => (UI[lang] && UI[lang][k]) || UI.en[k] || k;

  /* ---------- helpers ---------- */
  // Bilingual value → string for the current language (falls back to English).
  function t(v) {
    if (v == null) return "";
    if (typeof v === "string" || typeof v === "number") return String(v);
    if (Array.isArray(v)) return v;
    const x = v[lang];
    if (Array.isArray(x)) return x.length ? x : (v.en || []);
    return x || v.en || "";
  }
  const tl = v => { const r = t(v); return Array.isArray(r) ? r.filter(Boolean) : []; };
  const MONTHS = {
    en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    az: ["Yan", "Fev", "Mar", "Apr", "May", "İyn", "İyl", "Avq", "Sen", "Okt", "Noy", "Dek"],
  };
  function fmtMonth(s) {
    if (!s) return u("present");
    const [y, m] = s.split("-");
    return m ? `${MONTHS[lang][+m - 1]} ${y}` : y;
  }
  function fmtDate(s) {
    if (!s) return "";
    const [y, m, d] = s.split("-");
    if (!m) return y;
    return d ? `${+d} ${MONTHS[lang][+m - 1]} ${y}` : `${MONTHS[lang][+m - 1]} ${y}`;
  }
  const range = (a, b) => `${fmtMonth(a)} — ${b ? fmtMonth(b) : u("present")}`;
  const toNum = s => { if (!s) { const d = new Date(); return d.getFullYear() + d.getMonth() / 12; } const [y, m] = s.split("-"); return +y + ((+m || 1) - 1) / 12; };
  const url = s => { s = String(s || "").trim(); return /^(https?:|mailto:|\/|#)/i.test(s) ? s : (s ? "https://" + s : "#"); };
  const pad = n => String(n).padStart(2, "0");
  const show = k => !C.settings || !C.settings.showSections || C.settings.showSections[k] !== false;
  const publishedPosts = () => (C.posts || []).filter(p => p.published !== false && p.slug).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const I = {
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    award: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.5 13 17 22l-5-3-5 3 1.5-9"/></svg>',
    gh: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.2-3.1-.1-.4-.5-1.6.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.6.2 2.8.1 3.2.8.8 1.2 1.9 1.2 3.1 0 4.6-2.8 5.6-5.5 6 .4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z"/></svg>',
  };

  function setAccent(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return;
    root.style.setProperty("--accent", hex);
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    root.style.setProperty("--on-accent", L > 0.35 ? "#0a0b0d" : "#ffffff");
  }

  /* ---------- chrome: header / footer ---------- */
  function navItems() {
    const items = [{ k: "about", href: "/#about" }];
    if (show("journey") && ((C.experience || []).length || (C.education || []).length)) items.push({ k: "journey", href: "/#journey" });
    if (show("projects")) items.push({ k: "projects", href: "/projects/" });
    if (show("certificates") && (C.certificates || []).length) items.push({ k: "certificates", href: "/#certificates" });
    if (show("blog") && publishedPosts().length) items.push({ k: "blog", href: "/blog/" });
    items.push({ k: "contact", href: "/#contact" });
    return items;
  }
  function renderChrome() {
    const page = document.body.dataset.page;
    const p = C.profile;
    const initials = t(p.name).split(/\s+/).map(w => w[0]).join("").slice(0, 2);
    $("#site-header").innerHTML = `
      <div class="container header-inner">
        <a href="/" class="brand"><span class="brand-mark">${esc(initials)}</span><span>${esc(t(p.name))}</span></a>
        <nav class="nav" id="nav">
          ${navItems().map(n => `<a href="${n.href}" data-k="${n.k}" class="${(page === n.k) ? "active" : ""}">${u(n.k)}</a>`).join("")}
        </nav>
        <div class="header-actions">
          <button class="icon-btn" id="lang-btn" aria-label="Language">${I.globe}<span>${lang.toUpperCase()}</span></button>
          <button class="icon-btn" id="theme-btn" aria-label="Toggle theme">${theme === "dark" ? I.sun : I.moon}</button>
          <button class="icon-btn menu-btn" id="menu-btn" aria-label="${u("menu")}">${I.menu}</button>
        </div>
      </div>`;
    $("#site-footer").innerHTML = `
      <div class="container footer-inner">
        <span>© ${new Date().getFullYear()} ${esc(t(p.name))}. ${u("rights")}</span>
        <nav>${(p.socials || []).map(s => `<a href="${esc(url(s.url))}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join("")}</nav>
      </div>`;
    if (!$(".to-top")) {
      const b = document.createElement("button");
      b.className = "to-top"; b.setAttribute("aria-label", u("toTop")); b.innerHTML = I.up;
      b.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
      document.body.appendChild(b);
    }
    $("#lang-btn").onclick = () => { lang = lang === "en" ? "az" : "en"; localStorage.setItem("lang", lang); renderAll(); };
    $("#theme-btn").onclick = () => {
      theme = theme === "dark" ? "light" : "dark"; localStorage.setItem("theme", theme);
      root.setAttribute("data-theme", theme); $("#theme-btn").innerHTML = theme === "dark" ? I.sun : I.moon;
    };
    $("#menu-btn").onclick = () => $("#nav").classList.toggle("open");
    $$("#nav a").forEach(a => a.addEventListener("click", () => $("#nav").classList.remove("open")));
  }

  /* ---------- reusable blocks ---------- */
  const head = (n, key, title, sub, extra = "") => `
    <div class="section-head reveal">
      <div><div class="eyebrow"><span class="num">${pad(n)}</span><span>${u(key)}</span></div>
      <h2 class="section-title">${title}</h2>${sub ? `<p class="section-sub">${sub}</p>` : ""}</div>${extra}
    </div>`;

  function projectCard(p, i, feature) {
    const tools = (p.tools || []).slice(0, 6);
    return `
      <article class="project reveal ${feature && i === 0 ? "feature-1" : ""}" style="transition-delay:${(i % 3) * 70}ms">
        ${p.image ? `<img class="project-cover" src="${esc(p.image)}" alt="" loading="lazy">` : ""}
        <div class="project-top"><span>${pad(i + 1)}</span><span>${esc(p.category || "")}</span></div>
        <h3>${esc(t(p.title))}</h3>
        <p>${esc(t(p.desc))}</p>
        ${t(p.techniques) ? `<p class="techniques">${esc(t(p.techniques))}</p>` : ""}
        <div class="chips">${tools.map(x => `<span class="chip">${esc(x)}</span>`).join("")}</div>
        <div class="project-links">
          ${p.github ? `<a class="link-arrow" href="${esc(url(p.github))}" target="_blank" rel="noopener">${u("github")} ${I.ext}</a>` : ""}
          ${p.demo ? `<a class="link-arrow" href="${esc(url(p.demo))}" target="_blank" rel="noopener">${u("demo")} ${I.ext}</a>` : ""}
        </div>
      </article>`;
  }
  function postItem(p) {
    return `
      <a class="post-item reveal" href="${PREVIEW ? `/blog/post/?s=${encodeURIComponent(p.slug)}` : `/blog/${encodeURIComponent(p.slug)}/`}">
        <span class="date">${esc(fmtDate(p.date))}</span>
        <div><h3>${esc(t(p.title))}</h3>${t(p.summary) ? `<p>${esc(t(p.summary))}</p>` : ""}</div>
        <span class="arrow">${I.arrow.replace("<svg", '<svg width="20" height="20"')}</span>
      </a>`;
  }

  /* ---------- HOME ---------- */
  function renderHome() {
    const p = C.profile;
    const name = t(p.name).trim().split(/\s+/);
    const first = name.shift() || "", last = name.join(" ");
    let n = 0;
    const parts = [];

    parts.push(`
      <section class="hero" id="top">
        <canvas id="hero-canvas" aria-hidden="true"></canvas>
        <div class="container">
          <div class="hero-meta">
            ${p.available ? `<span class="status-pill"><span class="pulse"></span>${esc(t(p.status))}</span>` : ""}
            <span>${esc(t(p.location))}</span>
          </div>
          <h1 class="hero-title"><span class="line"><span>${esc(first)}</span></span><span class="line"><span>${esc(last)}<span class="accent-dot">.</span></span></span></h1>
          <div class="hero-bottom">
            <div>
              <div class="hero-role">${esc(t(p.role))} <em>/</em> ${esc(t(p.tagline).split("·")[0] || "")}</div>
              <p class="hero-intro">${esc(t(p.heroIntro))}</p>
            </div>
            <div class="hero-cta">
              ${show("projects") ? `<a class="btn primary" href="/projects/">${u("viewProjects")} ${I.arrow}</a>` : ""}
              ${p.cv ? `<a class="btn" href="${esc(p.cv)}" download>${u("downloadCV")} ${I.down}</a>` : ""}
            </div>
          </div>
        </div>
        <span class="scroll-hint">${u("scroll")} ↓</span>
      </section>`);

    if (show("about")) {
      const paras = t(p.about).split(/\n\s*\n/).filter(Boolean);
      const edu = (C.education || [])[0];
      const langs = (C.languages || []).map(l => t(l.name).replace(/ dili$/, "")).join(" · ");
      parts.push(`
        <section class="section" id="about"><div class="container">
          ${head(++n, "about", esc(u("aboutTitle")))}
          <div class="about-grid">
            <div class="about-text reveal">${paras.map(x => `<p>${esc(x)}</p>`).join("")}</div>
            <aside class="profile-card reveal">
              ${p.photo ? `<img class="photo" src="${esc(p.photo)}" alt="${esc(t(p.name))}">` : ""}
              <dl class="facts">
                ${t(p.location) ? `<div class="fact"><dt>${u("location")}</dt><dd>${esc(t(p.location))}</dd></div>` : ""}
                ${edu ? `<div class="fact"><dt>${u("education")}</dt><dd>${esc(t(edu.degree))}</dd></div>` : ""}
                ${langs ? `<div class="fact"><dt>${u("languages")}</dt><dd>${esc(langs)}</dd></div>` : ""}
              </dl>
            </aside>
          </div>
        </div></section>`);
    }

    const mq = (C.marquee || []).filter(Boolean);
    if (mq.length) {
      const row = mq.map(x => `<span class="marquee-item">${esc(x)}</span>`).join("");
      parts.push(`<div class="marquee" aria-hidden="true"><div class="marquee-track">${row}${row}</div></div>`);
    }

    // Skills
    const skills = C.skills || [], langs = C.languages || [], interests = tl(C.interests);
    if (skills.length || langs.length) {
      parts.push(`
        <section class="section" id="skills"><div class="container">
          ${head(++n, "skills", esc(u("skillsTitle")))}
          <div class="skills-grid">
            ${skills.map((g, i) => `
              <div class="panel reveal" style="transition-delay:${i * 80}ms"><h3>${esc(t(g.group))}</h3>
                <ul class="list-dash">${tl(g.items).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}
            ${langs.length ? `
              <div class="panel reveal" style="transition-delay:${skills.length * 80}ms"><h3>${u("languages")}</h3>
                ${langs.map(l => `<div class="lang-row"><div class="lang-top"><span>${esc(t(l.name))}</span><span>${esc(t(l.level))}</span></div>
                  <div class="bar"><i style="--w:${Math.max(0, Math.min(100, +l.pct || 0))}%"></i></div></div>`).join("")}
              </div>` : ""}
          </div>
          ${interests.length ? `<div class="interests reveal"><div class="panel"><h3>${u("interests")}</h3>
            <div class="chips">${interests.map(x => `<span class="chip accent">${esc(x)}</span>`).join("")}</div></div></div>` : ""}
        </div></section>`);
    }

    // Journey
    const exp = C.experience || [], edu = C.education || [];
    if (show("journey") && (exp.length || edu.length)) {
      // total years worked = union of all work intervals (overlaps counted once)
      const iv = exp.filter(e => e.start && !e.volunteer).map(e => [toNum(e.start), toNum(e.end)]).sort((a, b) => a[0] - b[0]);
      let years = 0, cs = null, ce = null;
      iv.forEach(([a, b]) => { if (cs === null || a > ce) { if (cs !== null) years += ce - cs; cs = a; ce = b; } else ce = Math.max(ce, b); });
      if (cs !== null) years += ce - cs;
      parts.push(`
        <section class="section" id="journey"><div class="container">
          ${head(++n, "journey", esc(u("journeyTitle")), esc(u("journeySub")))}
          <div class="journey-stats reveal">
            ${exp.length ? `<div class="stat"><b>${exp.length}</b><span>${u("roles")}</span></div>` : ""}
            ${years >= 1 ? `<div class="stat"><b>${Math.floor(years)}+</b><span>${u("yrs")}</span></div>` : ""}
            <div class="stat"><b>${edu.length}</b><span>${u("programmes")}</span></div>
            ${(C.projects || []).length ? `<div class="stat"><b>${C.projects.length}</b><span>${u("projectsN")}</span></div>` : ""}
            ${(C.certificates || []).length ? `<div class="stat"><b>${C.certificates.length}</b><span>${u("certsN")}</span></div>` : ""}
            <div class="legend">${exp.length ? `<span><i class="w"></i>${u("work")}</span>` : ""}<span><i class="e"></i>${u("edu")}</span></div>
          </div>
          <div class="gantt reveal" id="gantt"></div>
          <div class="gantt-detail reveal" id="gantt-detail"></div>
        </div></section>`);
    }

    // Projects
    const projects = C.projects || [];
    if (show("projects") && projects.length) {
      let featured = projects.filter(x => x.featured);
      if (!featured.length) featured = projects.slice(0, 3);
      parts.push(`
        <section class="section" id="projects"><div class="container">
          ${head(++n, "projects", esc(u("projectsTitle")), "", `<a class="link-arrow reveal" href="/projects/">${u("allProjects")} (${projects.length}) ${I.arrow}</a>`)}
          <div class="projects-grid">${featured.slice(0, 5).map((x, i) => projectCard(x, i, true)).join("")}</div>
        </div></section>`);
    }

    // Certificates
    const certs = C.certificates || [];
    if (show("certificates") && certs.length) {
      parts.push(`
        <section class="section" id="certificates"><div class="container">
          ${head(++n, "certificates", esc(u("certsTitle")), esc(u("certsSub")))}
          <div class="cert-grid">
            ${certs.map((c, i) => {
              const tag = c.url ? "a" : "div";
              const attrs = c.url ? ` href="${esc(url(c.url))}" target="_blank" rel="noopener"` : "";
              return `<${tag} class="cert reveal" style="transition-delay:${(i % 4) * 60}ms"${attrs}>
                <span class="cert-badge">${c.image ? `<img src="${esc(c.image)}" alt="">` : I.award}</span>
                <h3>${esc(t(c.name))}</h3><span class="issuer">${esc(t(c.issuer))}</span>
                <span class="date"><span>${esc(fmtMonth(c.date) === u("present") ? "" : fmtMonth(c.date))}</span>${c.url ? `<span>${u("verify")} ↗</span>` : ""}</span>
              </${tag}>`;
            }).join("")}
          </div>
        </div></section>`);
    }

    // Awards
    const awards = C.awards || [];
    if (show("awards") && awards.length) {
      parts.push(`
        <section class="section" id="awards"><div class="container">
          ${head(++n, "awards", esc(u("awardsTitle")))}
          <div class="awards-list">
            ${awards.map(a => `<div class="award reveal"><span class="date">${esc(a.date ? fmtMonth(a.date) : "")}</span>
              <div><h3>${esc(t(a.title))}</h3>${t(a.desc) ? `<p>${esc(t(a.desc))}</p>` : ""}</div>
              <span class="org">${esc(t(a.org))}</span></div>`).join("")}
          </div>
        </div></section>`);
    }

    // Blog
    const posts = publishedPosts();
    if (show("blog") && posts.length) {
      parts.push(`
        <section class="section" id="blog"><div class="container">
          ${head(++n, "blog", esc(u("blogTitle")), esc(u("blogSub")), `<a class="link-arrow reveal" href="/blog/">${u("allPosts")} ${I.arrow}</a>`)}
          <div class="posts">${posts.slice(0, 3).map(postItem).join("")}</div>
        </div></section>`);
    }

    // Contact
    if (show("contact")) {
      parts.push(`
        <section class="section contact" id="contact"><div class="container">
          <div class="eyebrow reveal"><span class="num">${pad(++n)}</span><span>${u("contact")}</span></div>
          <h2 class="contact-big reveal">${esc(u("contactTitle"))}</h2>
          <p class="section-sub reveal">${esc(u("contactSub"))}</p>
          ${p.email ? `<a class="contact-mail reveal" href="mailto:${esc(p.email)}">${esc(p.email)} ${I.ext.replace("<svg", '<svg width="28" height="28"')}</a>` : ""}
          <div class="contact-row reveal">
            ${(p.socials || []).map(s => `<a class="btn" href="${esc(url(s.url))}" target="_blank" rel="noopener">${esc(s.label)} ${I.ext}</a>`).join("")}
            ${p.cv ? `<a class="btn primary" href="${esc(p.cv)}" download>${u("downloadCV")} ${I.down}</a>` : ""}
          </div>
        </div></section>`);
    }

    $("#app").innerHTML = parts.join("");
    if ($("#gantt")) renderGantt();
    heroCanvas();
  }

  function renderGantt() {
    const rows = [];
    const exp = (C.experience || []).slice().sort((a, b) => (b.start || "").localeCompare(a.start || ""));
    const edu = (C.education || []).slice().sort((a, b) => (b.start || "").localeCompare(a.start || ""));
    if (exp.length) { rows.push({ group: u("work") }); exp.forEach(e => rows.push({ kind: "w", title: t(e.role), org: t(e.org), start: e.start, end: e.end, loc: t(e.location), bullets: tl(e.bullets), tags: e.tags || [] })); }
    if (edu.length) { rows.push({ group: u("edu") }); edu.forEach(e => rows.push({ kind: "e", title: t(e.degree), org: t(e.school), start: e.start, end: e.end, bullets: tl(e.details), tags: [] })); }
    const items = rows.filter(r => !r.group);
    const min = Math.floor(Math.min(...items.map(r => toNum(r.start))));
    const nowN = toNum("");
    const max = Math.max(Math.ceil(nowN + 0.35), ...items.map(r => Math.ceil(toNum(r.end))));
    const span = max - min;
    const pos = v => ((v - min) / span) * 100;
    let axis = "";
    for (let y = min; y < max; y++) axis += `<div class="tick" style="left:${pos(y)}%"><span>${Math.abs(pos(y) - pos(nowN)) < 5 ? "" : y}</span></div>`;
    axis += `<div class="now" style="left:${pos(nowN)}%"><span>${u("now")}</span></div>`;

    $("#gantt").innerHTML = rows.map((r, i) => r.group
      ? `<div class="gantt-row group"><div class="gantt-label">${esc(r.group)}</div><div class="gantt-track"><div class="gantt-axis">${axis}</div></div></div>`
      : `<div class="gantt-row" data-i="${i}" tabindex="0">
          <div class="gantt-label"><b>${esc(r.title)}</b><span>${esc(r.org)} · ${esc(range(r.start, r.end))}</span></div>
          <div class="gantt-track"><div class="gantt-axis">${axis}</div>
            <div class="gantt-bar ${r.kind === "e" ? "edu" : ""} ${r.end ? "" : "ongoing"}" style="left:${pos(toNum(r.start))}%;width:${Math.max(1.2, pos(toNum(r.end)) - pos(toNum(r.start)))}%;transition-delay:${i * 60}ms"></div>
          </div></div>`).join("");

    const select = i => {
      const r = rows[i];
      $$("#gantt .gantt-row").forEach(el => el.classList.toggle("active", el.dataset.i == i));
      $("#gantt-detail").innerHTML = `
        <div><h3>${esc(r.title)}</h3><div class="org">${esc(r.org)}${r.loc ? " · " + esc(r.loc) : ""}</div><span class="when">${esc(range(r.start, r.end))}</span></div>
        <div>${r.bullets.length ? `<ul class="list-dash">${r.bullets.map(b => `<li>${esc(b)}</li>`).join("")}</ul>` : `<p class="muted">${esc(r.org)}</p>`}
        ${r.tags.length ? `<div class="chips">${r.tags.map(x => `<span class="chip accent">${esc(x)}</span>`).join("")}</div>` : ""}</div>`;
    };
    $$("#gantt .gantt-row[data-i]").forEach(el => {
      el.addEventListener("click", () => select(+el.dataset.i));
      el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(+el.dataset.i); } });
    });
    select(rows.findIndex(r => !r.group));
  }

  /* Hero background: drifting scatter points with a live kernel-smoothed trend line.
     Points near the pointer get nudged and light up. */
  let heroRAF = 0;
  function heroCanvas() {
    cancelAnimationFrame(heroRAF);
    const cv = $("#hero-canvas"); if (!cv) return;
    const ctx = cv.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W, H, DPR, pts = [], mouse = { x: -1e4, y: -1e4 }, visible = true, tm = 0;
    const N = () => Math.round(Math.min(170, Math.max(70, (W * H) / 9000)));
    const f = (x, ph) => 0.58 - 0.22 * x + 0.09 * Math.sin(x * 6.2 + ph) + 0.05 * Math.sin(x * 13 + ph * 1.7);
    function resize() {
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      pts = Array.from({ length: N() }, () => {
        const x = Math.random();
        return { x, n: (Math.random() - 0.5) * 0.22 * (0.4 + Math.random()), s: 0.6 + Math.random() * 1.8, v: 0.00004 + Math.random() * 0.00012, ox: 0, oy: 0, glow: 0 };
      });
    }
    const css = n => getComputedStyle(root).getPropertyValue(n).trim();
    const ink = () => {
      const a = css("--accent");
      if (root.getAttribute("data-theme") !== "light" || !/^#[0-9a-f]{6}$/i.test(a)) return a;
      return "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * 0.5).toString(16).padStart(2, "0")).join("");
    };
    function frame() {
      tm += reduce ? 0 : 1;
      const ph = tm * 0.004;
      const accent = ink(), dot = css("--text");
      ctx.clearRect(0, 0, W, H);
      // grid
      ctx.strokeStyle = css("--line"); ctx.lineWidth = 1;
      const g = Math.max(60, W / 16);
      ctx.beginPath();
      for (let x = (W % g) / 2; x < W; x += g) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); }
      for (let y = (H % g) / 2; y < H; y += g) { ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); }
      ctx.stroke();
      // points
      const P = pts.map(p => {
        p.x += p.v; if (p.x > 1.02) p.x = -0.02;
        const bx = p.x * W, by = (f(p.x, ph) + p.n) * H;
        const dx = bx - mouse.x, dy = by - mouse.y, d = Math.hypot(dx, dy), R = 140;
        const k = d < R ? (1 - d / R) : 0;
        p.ox += ((k ? dx / d * k * 28 : 0) - p.ox) * 0.08;
        p.oy += ((k ? dy / d * k * 28 : 0) - p.oy) * 0.08;
        p.glow += (k - p.glow) * 0.1;
        return { x: bx + p.ox, y: by + p.oy, p };
      });
      for (const q of P) {
        ctx.globalAlpha = 0.28 + q.p.glow * 0.7;
        ctx.fillStyle = q.p.glow > 0.05 ? accent : dot;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.p.s + q.p.glow * 2.5, 0, 6.283); ctx.fill();
      }
      // kernel-smoothed trend (Nadaraya–Watson)
      ctx.globalAlpha = 0.9; ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.beginPath();
      const bw = W * 0.06;
      for (let i = 0; i <= 80; i++) {
        const X = (i / 80) * W; let sw = 0, sy = 0;
        for (const q of P) { const w = Math.exp(-((q.x - X) ** 2) / (2 * bw * bw)); sw += w; sy += w * q.y; }
        const Y = sw ? sy / sw : H / 2;
        i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
      }
      ctx.stroke(); ctx.globalAlpha = 1;
      if (visible && !reduce) heroRAF = requestAnimationFrame(frame);
    }
    resize(); frame();
    window.addEventListener("resize", () => { resize(); if (reduce) frame(); });
    cv.parentElement.addEventListener("pointermove", e => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; });
    cv.parentElement.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1e4; });
    new IntersectionObserver(([en]) => {
      const was = visible; visible = en.isIntersecting;
      if (visible && !was && !reduce) heroRAF = requestAnimationFrame(frame);
    }).observe(cv);
  }

  /* ---------- PROJECTS page ---------- */
  let filter = "all", query = "";
  function renderProjects() {
    const all = C.projects || [];
    const cats = [...new Set(all.map(p => p.category).filter(Boolean))];
    $("#app").innerHTML = `
      <header class="page-head"><div class="container">
        <div class="eyebrow"><span class="num">${pad(all.length)}</span><span>${u("projects")}</span></div>
        <h1>${u("projectsPageTitle")}<span style="color:var(--accent-ink)">.</span></h1>
        <p>${esc(u("projectsPageSub"))}</p>
      </div></header>
      <section class="section tight"><div class="container">
        <div class="toolbar">
          <button class="filter-btn ${filter === "all" ? "active" : ""}" data-f="all">${u("all")}<small>${all.length}</small></button>
          ${cats.map(c => `<button class="filter-btn ${filter === c ? "active" : ""}" data-f="${esc(c)}">${esc(c)}<small>${all.filter(p => p.category === c).length}</small></button>`).join("")}
          <input class="search" type="search" placeholder="${esc(u("search"))}" value="${esc(query)}" id="q">
        </div>
        <div class="projects-grid" id="plist"></div>
      </div></section>`;
    const draw = () => {
      const q = query.toLowerCase();
      const list = all.filter(p => (filter === "all" || p.category === filter) &&
        (!q || [t(p.title), t(p.desc), (p.tools || []).join(" "), t(p.techniques)].join(" ").toLowerCase().includes(q)));
      $("#plist").innerHTML = list.length ? list.map((p, i) => projectCard(p, i, false)).join("") : `<p class="empty">${u("noResults")}</p>`;
      observe(); glow();
    };
    $$(".filter-btn").forEach(b => b.onclick = () => { filter = b.dataset.f; $$(".filter-btn").forEach(x => x.classList.toggle("active", x === b)); draw(); });
    $("#q").oninput = e => { query = e.target.value; draw(); };
    draw();
  }

  /* ---------- BLOG ---------- */
  function renderBlog() {
    const posts = publishedPosts();
    $("#app").innerHTML = `
      <header class="page-head"><div class="container">
        <div class="eyebrow"><span class="num">${pad(posts.length)}</span><span>${u("blog")}</span></div>
        <h1>${u("blogTitle")}<span style="color:var(--accent-ink)">.</span></h1>
        <p>${esc(u("blogPageSub"))}</p>
      </div></header>
      <section class="section tight"><div class="container">
        ${posts.length ? `<div class="posts">${posts.map(postItem).join("")}</div>` : `<p class="empty">${u("noPosts")}</p>`}
      </div></section>`;
  }
  function renderPost() {
    const slug = document.body.dataset.slug || new URLSearchParams(location.search).get("s");
    const p = publishedPosts().find(x => x.slug === slug);
    if (!p) { $("#app").innerHTML = `<div class="loading">${u("notFound")} <a class="link-arrow" href="/blog/">${u("back")}</a></div>`; return; }
    const body = t(p.body);
    const mins = Math.max(1, Math.round(body.split(/\s+/).length / 220));
    document.title = `${t(p.title)} | ${t(C.profile.name)}`;
    $("#app").innerHTML = `
      <article class="container"><div class="article">
        <header class="article-head">
          <a class="link-arrow" href="/blog/" style="margin-bottom:28px">← ${u("back")}</a>
          <h1>${esc(t(p.title))}</h1>
          <div class="meta"><span>${esc(fmtDate(p.date))}</span><span>·</span><span>${mins} ${u("minRead")}</span>
            ${(p.tags || []).map(x => `<span class="chip">${esc(x)}</span>`).join("")}</div>
        </header>
        ${p.cover ? `<img class="article-cover" src="${esc(p.cover)}" alt="">` : ""}
        <div class="prose">${MD.render(body)}</div>
      </div></article>`;
  }

  /* ---------- behaviour ---------- */
  let io;
  function observe() {
    io = io || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    $$(".reveal:not(.in)").forEach(el => io.observe(el));
  }
  function glow() {
    $$(".project").forEach(el => el.onpointermove = e => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  }
  function onScroll() {
    const y = window.scrollY;
    $("#site-header").classList.toggle("scrolled", y > 20);
    const tt = $(".to-top"); if (tt) tt.classList.toggle("show", y > 800);
    if (document.body.dataset.page === "home") {
      let cur = "";
      ["about", "skills", "journey", "projects", "certificates", "awards", "blog", "contact"].forEach(id => { const s = document.getElementById(id); if (s && s.getBoundingClientRect().top < 160) cur = id; });
      $$("#nav a").forEach(a => a.classList.toggle("active", a.dataset.k === cur));
    }
  }

  function renderAll() {
    root.lang = lang;
    renderChrome();
    const page = document.body.dataset.page;
    ({ home: renderHome, projects: renderProjects, blog: renderBlog, post: renderPost }[page] || renderHome)();
    observe(); glow(); onScroll();
    if (PREVIEW) {
      $$('a[href^="/"]').forEach(a => {
        const h = a.getAttribute("href");
        if (/[?&]preview=/.test(h) || /\.(pdf|jpe?g|png|webp)$/i.test(h)) return;
        const [path, hash = ""] = h.split("#");
        a.setAttribute("href", path + (path.includes("?") ? "&" : "?") + "preview=1" + (hash ? "#" + hash : ""));
      });
      if (!$("#preview-bar")) document.body.insertAdjacentHTML("beforeend", `<div id="preview-bar" style="position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:60;background:#ffb450;color:#1a1000;font:500 13px var(--font-body);padding:8px 16px;border-radius:999px;box-shadow:var(--shadow)">Önizləmə — dərc olunmamış dəyişikliklər</div>`);
    }
    if (page === "home" && location.hash && !renderAll.didHash) {
      renderAll.didHash = true;
      const el = document.getElementById(location.hash.slice(1));
      if (el) setTimeout(() => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: "instant" }), 80);
    }
  }

  // Preview mode: the admin panel stores unsaved drafts in localStorage so you can preview before publishing.
  const PREVIEW = new URLSearchParams(location.search).has("preview") && !!localStorage.getItem("admin-preview");
  async function boot() {
    try {
      const draft = PREVIEW && localStorage.getItem("admin-preview");
      C = draft ? JSON.parse(draft) : await (await fetch("/data/content.json?t=" + Date.now(), { cache: "no-store" })).json();
    } catch (e) {
      $("#app").innerHTML = `<div class="loading">Could not load content.</div>`; console.error(e); return;
    }
    setAccent(C.settings && C.settings.accent);
    renderAll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }
  boot();
})();
