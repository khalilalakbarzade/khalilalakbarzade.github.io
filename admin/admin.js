/* =========================================================
   Portfolio admin panel
   - Reads/writes /data/content.json in the GitHub repo through the
     GitHub REST API using a fine-grained personal access token.
   - Uploads images / PDFs to /assets/uploads/ in the same repo.
   - "Publish" = one commit; GitHub Pages redeploys in ~1 minute.
   - Without a token it runs in local mode (edit, preview, export JSON).
   ========================================================= */
(function () {
  "use strict";
  const esc = MD.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

  const DEFAULT_REPO = { owner: "khalilalakbarzade", repo: "khalilalakbarzade.github.io", branch: "main" };
  const CONTENT_PATH = "data/content.json";
  const UPLOAD_DIR = "assets/uploads";

  /* ---------- state ---------- */
  const S = {
    token: localStorage.getItem("gh-token") || sessionStorage.getItem("gh-token") || "",
    repo: JSON.parse(localStorage.getItem("gh-repo") || "null") || DEFAULT_REPO,
    local: false,
    data: null, sha: null, saved: "",
    view: "dashboard", open: new Set(), user: null,
    blobs: {}, // freshly uploaded path -> object URL (Pages has not redeployed yet)
  };
  const dirty = () => S.data && JSON.stringify(S.data) !== S.saved;

  /* ---------- icons ---------- */
  const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const IC = {
    dash: svg('<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>'),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    spark: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
    brief: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
    cap: svg('<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>'),
    code: svg('<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>'),
    cert: svg('<circle cx="12" cy="8" r="6"/><path d="M15.5 13 17 22l-5-3-5 3 1.5-9"/>'),
    trophy: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
    pen: svg('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    up: svg('<path d="m18 15-6-6-6 6"/>'), down: svg('<path d="m6 9 6 6 6-6"/>'),
    copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    trash: svg('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
    chev: svg('<path d="m9 6 6 6-6 6"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'),
    eye: svg('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'),
    send: svg('<path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/>'),
    dl: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
    out: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
    ext: svg('<path d="M7 17 17 7M8 7h9v9"/>'), menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    upl: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>'),
    undo: svg('<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>'),
  };

  /* ---------- schema ---------- */
  const tt = v => (v && typeof v === "object" ? (v.en || v.az || "") : (v || ""));
  const L = (en = "", az = "") => ({ en, az });
  const LL = () => ({ en: [], az: [] });
  const today = () => new Date().toISOString().slice(0, 10);
  const slugify = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[ə]/g, "e").replace(/[ı]/g, "i").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  const mon = s => s ? s.replace(/^(\d{4})-(\d{2}).*/, "$2/$1") : "indi";

  const SECTIONS = [
    { id: "dashboard", label: "İdarə paneli", icon: IC.dash },
    {
      id: "profile", label: "Profil", icon: IC.user, desc: "Ad, giriş mətni, haqqımda, əlaqə və CV.",
      blocks: [
        { title: "Əsas məlumat", path: "profile", fields: [
          ["name", "i18n", "Ad Soyad"], ["role", "i18n", "Rol / vəzifə", "Məs.: Data Scientist"],
          ["tagline", "i18n", "Qısa başlıq", "Hero-da rolun yanında görünür (ilk “·” işarəsinə qədər)."],
          ["heroIntro", "i18nArea", "Əsas səhifənin giriş mətni"],
          ["about", "i18nArea", "Haqqımda", "Abzasları boş sətirlə ayır. İlk abzas daha parlaq göstərilir.", { rows: 8 }],
        ] },
        { title: "Status və əlaqə", path: "profile", fields: [
          ["available", "bool", "“İşə açığam” nişanını göstər"], ["status", "i18n", "Status mətni"],
          ["location", "i18n", "Məkan"], ["email", "text", "Email"],
          ["photo", "image", "Profil şəkli"], ["cv", "file", "CV (PDF)", "Yeni PDF yükləyəndə saytdakı “Download CV” düyməsi avtomatik yenilənir."],
          ["socials", "list", "Sosial linklər", "", { title: x => x.label || "Yeni link", item: () => ({ label: "", url: "" }),
            fields: [["label", "text", "Ad (məs. LinkedIn)"], ["url", "url", "Link"]] }],
        ] },
      ],
    },
    {
      id: "skills", label: "Bacarıqlar", icon: IC.spark, desc: "Bacarıq qrupları, dillər, maraq sahələri və hərəkətli zolaq.",
      blocks: [
        { title: "Bacarıq qrupları", path: "skills", list: { title: x => tt(x.group) || "Yeni qrup", sub: x => `${(x.items?.en || []).length} bacarıq`,
          item: () => ({ group: L(), items: LL() }),
          fields: [["group", "i18n", "Qrup adı"], ["items", "i18nLines", "Bacarıqlar", "Hər sətirdə bir bacarıq. AZ boşdursa EN göstərilir."]] } },
        { title: "Dillər", path: "languages", list: { title: x => tt(x.name) || "Yeni dil", sub: x => tt(x.level),
          item: () => ({ name: L(), level: L(), pct: 50 }),
          fields: [["name", "i18n", "Dil"], ["level", "i18n", "Səviyyə"], ["pct", "range", "Zolaq faizi"]] } },
        { title: "Sahələr və maraqlar", fields: [["interests", "i18nLines", "Maraq sahələri", "Hər sətirdə bir."]] },
        { title: "Hərəkətli zolaq (marquee)", fields: [["marquee", "lines", "Sözlər", "Hero-dan sonra sürüşən sözlər. Hər sətirdə bir."]] },
      ],
    },
    {
      id: "experience", label: "İş təcrübəsi", icon: IC.brief, desc: "Timeline-da yaşıl zolaqlar kimi görünür. Bitmə tarixini boş qoysan “indiyədək” sayılır.", count: "experience",
      blocks: [{ path: "experience", list: { title: x => tt(x.role) || "Yeni vəzifə", sub: x => `${tt(x.org)} · ${mon(x.start)} – ${mon(x.end)}`, addTop: true,
        item: () => ({ role: L(), org: L(), location: L(), start: today().slice(0, 7), end: "", bullets: LL(), tags: [] }),
        fields: [["role", "i18n", "Vəzifə"], ["org", "i18n", "Şirkət / təşkilat"], ["location", "i18n", "Məkan"],
          ["_dates", "dates", "Tarixlər"], ["bullets", "i18nLines", "Nə etdin? (hər sətirdə bir bənd)"], ["tags", "tags", "Teqlər / alətlər", "Vergüllə ayır: SQL, Tableau"], ["volunteer", "bool", "Könüllü fəaliyyət (iş təcrübəsi illərinə daxil edilmir)"]] } }],
    },
    {
      id: "education", label: "Təhsil", icon: IC.cap, desc: "Timeline-da boz zolaqlar kimi görünür.", count: "education",
      blocks: [{ path: "education", list: { title: x => tt(x.degree) || "Yeni təhsil", sub: x => `${tt(x.school)} · ${mon(x.start)} – ${mon(x.end)}`, addTop: true,
        item: () => ({ degree: L(), school: L(), start: today().slice(0, 7), end: "", details: LL() }),
        fields: [["degree", "i18n", "Dərəcə / proqram"], ["school", "i18n", "Universitet / məktəb"], ["_dates", "dates", "Tarixlər"],
          ["details", "i18nLines", "Detallar (istəyə bağlı)", "Məs. dissertasiya mövzusu, GPA, əsas fənlər."]] } }],
    },
    {
      id: "projects", label: "Layihələr", icon: IC.code, desc: "Sıralama saytdakı sıralamadır. “Seçilmiş” olanlar əsas səhifədə görünür.", count: "projects",
      blocks: [{ path: "projects", list: { title: x => tt(x.title) || "Yeni layihə", sub: x => x.category || "", flag: x => x.featured ? ["on", "Seçilmiş"] : null, addTop: true,
        item: () => ({ title: L(), desc: L(), tools: [], techniques: L(), category: "", github: "", demo: "", image: "", featured: false }),
        fields: [["title", "i18n", "Başlıq"], ["desc", "i18nArea", "Təsvir"], ["techniques", "i18n", "Texnikalar"],
          ["category", "category", "Kateqoriya", "Layihələr səhifəsində filtr kimi istifadə olunur."], ["tools", "tags", "Alətlər", "Vergüllə ayır: Python, pandas"],
          ["github", "url", "GitHub linki"], ["demo", "url", "Canlı demo linki (istəyə bağlı)"], ["image", "image", "Örtük şəkli (istəyə bağlı)"],
          ["featured", "bool", "Əsas səhifədə göstər (seçilmiş)"]] } }],
    },
    {
      id: "certificates", label: "Sertifikatlar", icon: IC.cert, desc: "Linki varsa kart kliklənəndə sertifikat açılır.", count: "certificates",
      blocks: [{ path: "certificates", list: { title: x => tt(x.name) || "Yeni sertifikat", sub: x => `${tt(x.issuer)} · ${mon(x.date)}`, addTop: true,
        item: () => ({ name: L(), issuer: L(), date: today().slice(0, 7), url: "", credentialId: "", image: "" }),
        fields: [["name", "i18n", "Sertifikatın adı"], ["issuer", "i18n", "Verən təşkilat (məs. IBM / Coursera)"], ["date", "month", "Tarix"],
          ["url", "url", "Yoxlama linki"], ["credentialId", "text", "Credential ID (istəyə bağlı)"], ["image", "image", "Loqo / nişan (istəyə bağlı)"]] } }],
    },
    {
      id: "awards", label: "Nailiyyətlər", icon: IC.trophy, desc: "Təqaüdlər, müsabiqələr, nəşrlər, mükafatlar.", count: "awards",
      blocks: [{ path: "awards", list: { title: x => tt(x.title) || "Yeni nailiyyət", sub: x => `${tt(x.org)} · ${mon(x.date)}`, addTop: true,
        item: () => ({ title: L(), org: L(), date: today().slice(0, 7), desc: L() }),
        fields: [["title", "i18n", "Başlıq"], ["org", "i18n", "Təşkilat"], ["date", "month", "Tarix"], ["desc", "i18nArea", "Qısa təsvir"]] } }],
    },
    {
      id: "posts", label: "Blog", icon: IC.pen, desc: "Markdown ilə yaz. “Dərc et” işarəsi yoxdursa yazı qaralama kimi gizli qalır.", count: "posts",
      blocks: [{ path: "posts", list: { title: x => tt(x.title) || "Yeni yazı", sub: x => x.date || "", flag: x => x.published ? ["on", "Dərc olunub"] : ["off", "Qaralama"], addTop: true,
        item: () => ({ title: L(), slug: "", date: today(), published: false, summary: L(), tags: [], cover: "", body: L() }),
        fields: [["title", "i18n", "Başlıq"], ["slug", "slug", "URL (slug)", "Boş qoysan başlıqdan avtomatik yaranır."], ["date", "date", "Tarix"],
          ["published", "bool", "Dərc et (saytda göstər)"], ["summary", "i18nArea", "Qısa xülasə", "Siyahıda başlığın altında görünür.", { rows: 2 }],
          ["tags", "tags", "Teqlər"], ["cover", "image", "Örtük şəkli (istəyə bağlı)"], ["body", "markdown", "Mətn"]] } }],
    },
    {
      id: "settings", label: "Parametrlər", icon: IC.gear, desc: "Rəng və bölmələrin görünməsi.",
      blocks: [
        { title: "Görünüş", path: "settings", fields: [["accent", "color", "Əsas rəng (accent)", "Düymələr, timeline və vurğular üçün."]] },
        { title: "Bölmələr", path: "settings.showSections", fields: [
          ["about", "bool", "Haqqımda"], ["journey", "bool", "Təcrübə və təhsil timeline"], ["projects", "bool", "Layihələr"],
          ["certificates", "bool", "Sertifikatlar"], ["awards", "bool", "Nailiyyətlər"], ["blog", "bool", "Blog"], ["contact", "bool", "Əlaqə"]] },
      ],
    },
  ];

  /* ---------- GitHub API ---------- */
  const api = async (path, opts = {}) => {
    const r = await fetch(`https://api.github.com${path}`, {
      ...opts,
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${S.token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) },
    });
    if (!r.ok) {
      let msg = `${r.status}`;
      try { msg += " " + (await r.json()).message; } catch (_) {}
      const e = new Error(msg); e.status = r.status; throw e;
    }
    return r.status === 204 ? null : r.json();
  };
  const repoPath = p => `/repos/${S.repo.owner}/${S.repo.repo}/contents/${p.split("/").map(encodeURIComponent).join("/")}`;
  const b64encodeBytes = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const b64decodeText = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), c => c.charCodeAt(0)));

  async function getFile(path) {
    try { return await api(`${repoPath(path)}?ref=${encodeURIComponent(S.repo.branch)}`); }
    catch (e) { if (e.status === 404) return null; throw e; }
  }
  async function putFile(path, b64, message, sha) {
    return api(repoPath(path), { method: "PUT", body: JSON.stringify({ message, content: b64, branch: S.repo.branch, ...(sha ? { sha } : {}) }) });
  }

  async function loadRemote() {
    const f = await getFile(CONTENT_PATH);
    if (!f) throw new Error(`${CONTENT_PATH} repoda tapılmadı. Əvvəlcə yeni sayt fayllarını GitHub-a yüklə.`);
    let text = f.content ? b64decodeText(f.content) : null;
    if (!text) { // >1MB: fetch via blob API
      const blob = await api(`/repos/${S.repo.owner}/${S.repo.repo}/git/blobs/${f.sha}`);
      text = b64decodeText(blob.content);
    }
    S.data = normalize(JSON.parse(text)); S.sha = f.sha; S.saved = JSON.stringify(S.data);
  }
  async function loadLocal() {
    const r = await fetch("/data/content.json?t=" + Date.now(), { cache: "no-store" });
    S.data = normalize(await r.json()); S.sha = null; S.saved = JSON.stringify(S.data);
  }
  function normalize(d) {
    d.profile = d.profile || {}; d.profile.socials = d.profile.socials || [];
    ["skills", "languages", "experience", "education", "projects", "certificates", "awards", "posts", "marquee"].forEach(k => d[k] = d[k] || []);
    d.interests = d.interests || LL();
    d.settings = d.settings || {}; d.settings.showSections = d.settings.showSections || {};
    ["about", "journey", "projects", "certificates", "awards", "blog", "contact"].forEach(k => { if (d.settings.showSections[k] === undefined) d.settings.showSections[k] = true; });
    return d;
  }

  async function publish() {
    if (!validate()) return;
    const btn = $("#publish-btn"); btn.disabled = true; btn.innerHTML = `${IC.send}<span class="lbl-long">Göndərilir…</span>`;
    try {
      const text = JSON.stringify(S.data, null, 2) + "\n";
      const res = await putFile(CONTENT_PATH, b64encodeBytes(new TextEncoder().encode(text)), `Update content via admin panel (${summaryOfChanges()})`, S.sha);
      S.sha = res.content.sha; S.saved = JSON.stringify(S.data);
      toast(`Dərc olundu ✓ Sayt ~1 dəqiqəyə yenilənəcək. <a href="https://${siteHost()}/" target="_blank">Sayta bax</a>`, "ok", 9000);
      render();
    } catch (e) {
      if (e.status === 409 || e.status === 422) {
        toast("Fayl başqa yerdə dəyişdirilib (konflikt). Səhifəni yenilə və dəyişiklikləri yenidən et, və ya JSON-u ixrac et.", "bad", 12000);
      } else toast("Dərc etmək alınmadı: " + esc(e.message), "bad", 10000);
      btn.disabled = false; btn.innerHTML = `${IC.send}<span class="lbl-long">Dərc et</span>`;
    }
  }
  const siteHost = () => (S.repo.repo.toLowerCase() === S.repo.owner.toLowerCase() + ".github.io" ? S.repo.repo.toLowerCase() : `${S.repo.owner.toLowerCase()}.github.io/${S.repo.repo}`);
  function summaryOfChanges() {
    if (!S.saved) return "content";
    const old = JSON.parse(S.saved), ch = [];
    Object.keys(S.data).forEach(k => { if (JSON.stringify(old[k]) !== JSON.stringify(S.data[k])) ch.push(k); });
    return ch.join(", ") || "content";
  }
  function validate() {
    const slugs = new Set();
    for (const p of S.data.posts) {
      if (!p.slug) p.slug = slugify(tt(p.title)) || "post-" + Date.now();
      if (slugs.has(p.slug)) { toast(`Eyni URL (slug) iki yazıda var: “${esc(p.slug)}”. Birini dəyiş.`, "bad"); go("posts"); return false; }
      slugs.add(p.slug);
    }
    return true;
  }

  async function uploadFile(file, { maxW = 1800 } = {}) {
    let blob = file, name = file.name;
    if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size > 600 * 1024) {
      blob = await downscale(file, maxW); name = name.replace(/\.\w+$/, "") + ".jpg";
    }
    if (blob.size > 20 * 1024 * 1024) throw new Error("Fayl çox böyükdür (maks. 20MB).");
    const ext = (name.match(/\.\w+$/) || [""])[0].toLowerCase();
    const base = slugify(name.replace(/\.\w+$/, "")) || "file";
    const path = `${UPLOAD_DIR}/${base}-${Date.now().toString(36)}${ext}`;
    const b64 = b64encodeBytes(new Uint8Array(await blob.arrayBuffer()));
    if (S.local) { const u = URL.createObjectURL(blob); S.blobs["/" + path] = u; toast("Lokal rejim: fayl yalnız bu brauzerdə önizləmə üçündür, GitHub-a yüklənmədi.", "", 6000); return "/" + path; }
    await putFile(path, b64, `Upload ${name} via admin panel`);
    S.blobs["/" + path] = URL.createObjectURL(blob);
    return "/" + path;
  }
  function downscale(file, maxW) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxW / img.width);
        const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(b => b ? res(b) : rej(new Error("Şəkil emal olunmadı")), "image/jpeg", 0.86);
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => rej(new Error("Şəkil oxunmadı"));
      img.src = URL.createObjectURL(file);
    });
  }
  const pickFile = accept => new Promise(res => { const i = document.createElement("input"); i.type = "file"; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });

  /* ---------- path helpers ---------- */
  const getAt = (obj, path) => !path ? obj : path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);

  /* ---------- field renderers ---------- */
  function changed() { updateTopbar(); }

  function fieldEl(obj, def) {
    const [key, type, label, hint, opt = {}] = def;
    const wrap = h(`<div class="field"></div>`);
    if (type !== "bool" && type !== "list") wrap.appendChild(h(`<label class="lbl">${esc(label)}</label>`));
    const set = v => { obj[key] = v; changed(); };
    const val = obj[key];

    const input = (v, attrs = "", onIn) => { const e = h(`<input ${attrs}>`); e.value = v ?? ""; e.addEventListener("input", () => onIn(e.value)); return e; };
    const area = (v, rows, onIn) => { const e = h(`<textarea rows="${rows || 3}"></textarea>`); e.value = v ?? ""; e.addEventListener("input", () => onIn(e.value)); return e; };
    const pair = (mk) => {
      const g = h(`<div class="i18n"></div>`);
      ["en", "az"].forEach(l => {
        const d = h(`<div class="lang" data-l="${l.toUpperCase()}"></div>`);
        const cur = obj[key] && typeof obj[key] === "object" ? obj[key] : (obj[key] = { en: typeof obj[key] === "string" ? obj[key] : "", az: "" });
        const check = () => d.classList.toggle("missing", l === "az" && !!(Array.isArray(cur.en) ? cur.en.length : cur.en) && !(Array.isArray(cur.az) ? cur.az.length : cur.az));
        d.appendChild(mk(cur, l, () => { check(); changed(); })); check();
        g.appendChild(d);
      });
      return g;
    };
    const lines = a => (a || []).join("\n");
    const unlines = s => s.split("\n").map(x => x.trim()).filter(Boolean);

    switch (type) {
      case "text": case "url": case "slug":
        wrap.appendChild(input(val, `type="${type === "url" ? "url" : "text"}" ${type === "url" ? 'placeholder="https://…"' : ""} ${type === "slug" ? 'placeholder="meselen-yazinin-adi"' : ""}`, v => set(type === "slug" ? v.trim() : v)));
        if (type === "slug") wrap.appendChild(h(`<div class="hint mono">/blog/post/?s=${esc(val || "…")}</div>`));
        break;
      case "i18n": wrap.appendChild(pair((cur, l, c) => input(cur[l], 'type="text"', v => { cur[l] = v; c(); }))); break;
      case "i18nArea": wrap.appendChild(pair((cur, l, c) => area(cur[l], opt.rows || 4, v => { cur[l] = v; c(); }))); break;
      case "i18nLines": wrap.appendChild(pair((cur, l, c) => {
        if (!Array.isArray(cur[l])) cur[l] = cur[l] ? [cur[l]] : [];
        return area(lines(cur[l]), Math.max(3, (cur[l] || []).length + 1), v => { cur[l] = unlines(v); c(); });
      })); break;
      case "lines": wrap.appendChild(area(lines(val), 5, v => set(unlines(v)))); break;
      case "tags": wrap.appendChild(input((val || []).join(", "), 'type="text"', v => set(v.split(",").map(x => x.trim()).filter(Boolean)))); break;
      case "month": wrap.appendChild(input(val, 'type="month"', set)); break;
      case "date": wrap.appendChild(input(val, 'type="date"', set)); break;
      case "range": {
        const row = h(`<div class="inline"></div>`); const out = h(`<span class="mono muted" style="width:44px;text-align:right">${val ?? 0}%</span>`);
        row.appendChild(input(val ?? 50, 'type="range" min="0" max="100" step="5" style="padding:0"', v => { out.textContent = v + "%"; set(+v); }));
        row.appendChild(out); wrap.appendChild(row); break;
      }
      case "color": {
        const row = h(`<div class="inline" style="max-width:320px"></div>`);
        const txt = input(val, 'type="text" class="mono"', v => { if (/^#[0-9a-f]{6}$/i.test(v)) { col.value = v; set(v); } });
        const col = input(val || "#c8f560", 'type="color"', v => { txt.value = v; set(v); });
        row.append(txt, col); wrap.appendChild(row);
        const pres = h(`<div class="chips" style="margin-top:10px"></div>`);
        ["#c8f560", "#5eead4", "#60a5fa", "#a78bfa", "#f472b6", "#fb923c", "#facc15", "#ff4d4d"].forEach(c => {
          const b = h(`<button type="button" title="${c}" style="width:28px;height:28px;border-radius:8px;background:${c};border:1px solid var(--line-strong)"></button>`);
          b.onclick = () => { txt.value = c; col.value = c; set(c); }; pres.appendChild(b);
        });
        wrap.appendChild(pres); break;
      }
      case "bool": {
        const l = h(`<label class="check"><input type="checkbox"> <span>${esc(label)}</span></label>`);
        const cb = $("input", l); cb.checked = !!val; cb.onchange = () => { set(cb.checked); render(true); };
        wrap.appendChild(l); break;
      }
      case "category": {
        const id = "dl-" + Math.random().toString(36).slice(2);
        const cats = [...new Set(S.data.projects.map(p => p.category).filter(Boolean))];
        wrap.appendChild(input(val, `type="text" list="${id}" placeholder="Machine Learning / Visualisation / …"`, set));
        wrap.appendChild(h(`<datalist id="${id}">${cats.map(c => `<option value="${esc(c)}">`).join("")}</datalist>`));
        break;
      }
      case "dates": {
        const g = h(`<div class="grid-2f"></div>`);
        const a = h(`<div><div class="hint" style="margin:0 0 6px">Başlama</div></div>`); a.appendChild(input(obj.start, 'type="month"', v => { obj.start = v; changed(); }));
        const b = h(`<div><div class="hint" style="margin:0 0 6px">Bitmə (boş = indiyədək)</div></div>`);
        const bi = input(obj.end, 'type="month"', v => { obj.end = v; changed(); }); b.appendChild(bi);
        const now = h(`<label class="check" style="margin-top:8px;font-size:13px"><input type="checkbox"> Hələ davam edir</label>`);
        const nc = $("input", now); nc.checked = !obj.end; bi.disabled = !obj.end && nc.checked;
        nc.onchange = () => { if (nc.checked) { obj.end = ""; bi.value = ""; } bi.disabled = nc.checked; changed(); };
        b.appendChild(now); g.append(a, b); wrap.appendChild(g); break;
      }
      case "image": case "file": wrap.appendChild(mediaEl(obj, key, type)); break;
      case "markdown": wrap.appendChild(markdownEl(obj, key)); break;
      case "list": {
        wrap.appendChild(h(`<label class="lbl">${esc(label)}</label>`));
        obj[key] = obj[key] || [];
        wrap.appendChild(listEl(obj[key], opt, `${key}`, true)); break;
      }
    }
    if (hint) wrap.appendChild(h(`<div class="hint">${esc(hint)}</div>`));
    return wrap;
  }

  const resolve = p => S.blobs[p] || p;
  function mediaEl(obj, key, type) {
    const el = h(`<div class="media"></div>`);
    const draw = () => {
      const v = obj[key] || "";
      el.innerHTML = "";
      el.appendChild(type === "image" && v ? h(`<img class="thumb" src="${esc(resolve(v))}" alt="">`) : h(`<div class="thumb doc">${type === "image" ? "IMG" : (v ? "PDF" : "—")}</div>`));
      const g = h(`<div class="grow"></div>`);
      const inp = h(`<input type="text" placeholder="/assets/uploads/… və ya https://…">`); inp.value = v;
      inp.oninput = () => { obj[key] = inp.value.trim(); changed(); };
      const btns = h(`<div class="btns"></div>`);
      const up = h(`<button type="button" class="btn xs">${IC.upl} ${type === "image" ? "Şəkil yüklə" : "Fayl yüklə"}</button>`);
      up.onclick = async () => {
        const f = await pickFile(type === "image" ? "image/*" : ".pdf,application/pdf"); if (!f) return;
        up.disabled = true; up.innerHTML = `${IC.upl} Yüklənir…`;
        try { obj[key] = await uploadFile(f); changed(); toast("Fayl yükləndi ✓ Dəyişikliyi saxlamaq üçün “Dərc et”-ə bas.", "ok"); draw(); }
        catch (e) { toast("Yükləmə alınmadı: " + esc(e.message), "bad", 9000); up.disabled = false; up.innerHTML = `${IC.upl} Yenidən cəhd et`; }
      };
      btns.appendChild(up);
      if (v) {
        const open = h(`<a class="btn xs ghost" href="${esc(resolve(v))}" target="_blank">${IC.ext} Aç</a>`);
        const clr = h(`<button type="button" class="btn xs ghost">Sil</button>`); clr.onclick = () => { obj[key] = ""; changed(); draw(); };
        btns.append(open, clr);
      }
      g.append(inp, btns); el.appendChild(g);
    };
    draw(); return el;
  }

  function markdownEl(obj, key) {
    if (!obj[key] || typeof obj[key] !== "object") obj[key] = { en: obj[key] || "", az: "" };
    const cur = obj[key];
    let l = "en", mode = "write";
    const el = h(`<div></div>`);
    const draw = () => {
      el.innerHTML = "";
      const tabs = h(`<div class="md-tabs"></div>`);
      [["en", "EN"], ["az", "AZ"]].forEach(([k, n]) => { const b = h(`<button type="button" class="${l === k ? "active" : ""}">${n}${k === "az" && cur.en && !cur.az ? " ·" : ""}</button>`); b.onclick = () => { l = k; draw(); }; tabs.appendChild(b); });
      tabs.appendChild(h(`<span class="spacer"></span>`));
      [["write", "Yaz"], ["preview", "Önizləmə"]].forEach(([k, n]) => { const b = h(`<button type="button" class="${mode === k ? "active" : ""}">${n}</button>`); b.onclick = () => { mode = k; draw(); }; tabs.appendChild(b); });
      const img = h(`<button type="button">${"＋ Şəkil"}</button>`); tabs.appendChild(img);
      el.appendChild(tabs);
      if (mode === "write") {
        const ta = h(`<textarea class="md-area" placeholder="## Başlıq&#10;&#10;Mətn… **qalın**, *kursiv*, [link](https://…), \`kod\`&#10;&#10;- siyahı&#10;- elementi"></textarea>`);
        ta.value = cur[l] || ""; ta.oninput = () => { cur[l] = ta.value; changed(); };
        el.appendChild(ta);
        img.onclick = async () => {
          const f = await pickFile("image/*"); if (!f) return;
          try {
            const p = await uploadFile(f);
            const pos = ta.selectionStart ?? ta.value.length;
            ta.value = ta.value.slice(0, pos) + `\n![](${p})\n` + ta.value.slice(pos); cur[l] = ta.value; changed();
            toast("Şəkil əlavə olundu ✓", "ok");
          } catch (e) { toast("Yükləmə alınmadı: " + esc(e.message), "bad"); }
        };
      } else {
        img.style.display = "none";
        const pv = h(`<div class="md-preview prose"></div>`);
        pv.innerHTML = MD.render(cur[l] || "") || `<p class="muted">Boşdur.</p>`;
        $$("img", pv).forEach(i => { const s = i.getAttribute("src"); if (S.blobs[s]) i.src = S.blobs[s]; });
        el.appendChild(pv);
      }
    };
    draw(); return el;
  }

  function listEl(arr, spec, scope, nested) {
    const el = h(`<div class="${nested ? "sublist" : ""}"></div>`);
    const items = h(`<div class="items"></div>`);
    const key = i => `${scope}:${i}`;
    const draw = () => {
      items.innerHTML = "";
      if (!arr.length) items.appendChild(h(`<p class="hint" style="margin:0 0 4px">Hələ heç nə yoxdur.</p>`));
      arr.forEach((it, i) => {
        const open = S.open.has(key(i));
        const flag = spec.flag && spec.flag(it);
        const row = h(`<div class="item ${open ? "open" : ""}">
          <div class="item-head">
            <span class="chev">${IC.chev.replace("<svg", '<svg width="14" height="14"')}</span>
            <span class="idx">${String(i + 1).padStart(2, "0")}</span>
            <span class="ttl">${esc(spec.title(it))}</span>
            ${flag ? `<span class="pill ${flag[0]}">${esc(flag[1])}</span>` : ""}
            ${spec.sub ? `<span class="sub">${esc(spec.sub(it) || "")}</span>` : ""}
            <span class="tools">
              <button class="tbtn" data-a="up" title="Yuxarı">${IC.up}</button>
              <button class="tbtn" data-a="down" title="Aşağı">${IC.down}</button>
              <button class="tbtn" data-a="dup" title="Kopyala">${IC.copy}</button>
              <button class="tbtn del" data-a="del" title="Sil">${IC.trash}</button>
            </span>
          </div><div class="item-body"><div class="fields"></div></div></div>`);
        $(".item-head", row).onclick = e => {
          const a = e.target.closest("[data-a]");
          if (a) {
            e.stopPropagation();
            const act = a.dataset.a;
            if (act === "up" && i > 0) { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; swapOpen(i, i - 1); }
            else if (act === "down" && i < arr.length - 1) { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; swapOpen(i, i + 1); }
            else if (act === "dup") { const c = JSON.parse(JSON.stringify(it)); if ("slug" in c) c.slug = ""; if ("published" in c) c.published = false; arr.splice(i + 1, 0, c); shiftOpen(i + 1, 1); }
            else if (act === "del") { if (!confirm(`“${spec.title(it)}” silinsin? (Dərc etməyincə saytdan silinmir.)`)) return; arr.splice(i, 1); shiftOpen(i, -1); }
            else return;
            changed(); draw(); return;
          }
          S.open.has(key(i)) ? S.open.delete(key(i)) : S.open.add(key(i));
          row.classList.toggle("open");
          if (row.classList.contains("open") && !$(".fields", row).children.length) fill();
        };
        const fill = () => {
          const f = $(".fields", row);
          spec.fields.forEach(d => f.appendChild(fieldEl(it, d)));
          // keep the header title live
          f.addEventListener("input", () => {
            $(".ttl", row).textContent = spec.title(it);
            if (spec.sub) $(".sub", row).textContent = spec.sub(it) || "";
          });
        };
        if (open) fill();
        items.appendChild(row);
      });
    };
    const swapOpen = (a, b) => { const A = S.open.has(key(a)), B = S.open.has(key(b)); S.open.delete(key(a)); S.open.delete(key(b)); if (A) S.open.add(key(b)); if (B) S.open.add(key(a)); };
    const shiftOpen = (from, d) => {
      const keep = [];
      S.open.forEach(k => { if (k.startsWith(scope + ":")) { const n = +k.slice(scope.length + 1); if (n >= from) { S.open.delete(k); if (d > 0 || n !== from) keep.push(n + d); } } });
      keep.forEach(n => S.open.add(key(n)));
    };
    const add = h(`<button type="button" class="btn small ghost" style="margin-top:12px">${IC.plus} Əlavə et</button>`);
    add.onclick = () => {
      const it = spec.item();
      if (spec.addTop) { arr.unshift(it); shiftOpen(0, 1); S.open.add(key(0)); } else { arr.push(it); S.open.add(key(arr.length - 1)); }
      changed(); draw(); updateSideCounts();
    };
    el.append(items, add); draw();
    return el;
  }

  /* ---------- views ---------- */
  function renderSection(sec) {
    const c = h(`<div></div>`);
    sec.blocks.forEach((b, bi) => {
      const blk = h(`<section class="block"><div class="block-head"><div>${b.title ? `<h3>${esc(b.title)}</h3>` : ""}${bi === 0 && sec.desc ? `<p>${esc(sec.desc)}</p>` : ""}</div></div></section>`);
      if (b.list) blk.appendChild(listEl(getAt(S.data, b.path), b.list, `${sec.id}.${b.path}`));
      else { const obj = getAt(S.data, b.path); const f = h(`<div class="fields"></div>`); b.fields.forEach(d => f.appendChild(fieldEl(obj, d))); blk.appendChild(f); }
      c.appendChild(blk);
    });
    return c;
  }

  function renderDashboard() {
    const d = S.data;
    const c = h(`<div></div>`);
    const st = h(`<div class="stats"></div>`);
    [["projects", "Layihə"], ["experience", "İş təcrübəsi"], ["education", "Təhsil"], ["certificates", "Sertifikat"], ["awards", "Nailiyyət"], ["posts", "Blog yazısı"]].forEach(([k, n]) => {
      const b = h(`<button class="stat-card"><b>${d[k].length}</b><span>${n}</span></button>`); b.onclick = () => go(k); st.appendChild(b);
    });
    c.appendChild(st);

    // suggestions
    const todo = [];
    if (!d.experience.length) todo.push(["experience", "İş təcrübəsi əlavə et — timeline-da görünəcək"]);
    if (!d.certificates.length) todo.push(["certificates", "Sertifikatlarını əlavə et (məs. IBM Data Science)"]);
    if (!d.posts.filter(p => p.published).length) todo.push(["posts", "İlk blog yazını yaz"]);
    const missingAz = [];
    d.projects.forEach(p => { if (p.title?.en && !p.title?.az) missingAz.push(p); });
    if (missingAz.length) todo.push(["projects", `${missingAz.length} layihənin AZ tərcüməsi yoxdur`]);
    if (todo.length) {
      const blk = h(`<section class="block"><div class="block-head"><div><h3>Tövsiyələr</h3><p>Saytı tamamlamaq üçün növbəti addımlar.</p></div></div><div class="todo"></div></section>`);
      todo.forEach(([k, t]) => { const b = h(`<button><i></i>${esc(t)}</button>`); b.onclick = () => go(k); $(".todo", blk).appendChild(b); });
      c.appendChild(blk);
    }

    const how = h(`<section class="block"><div class="block-head"><div><h3>Necə işləyir?</h3></div></div>
      <div class="help" style="margin:0"><ol>
        <li>Soldan bölmə seç və dəyişiklik et. Dəyişikliklər avtomatik yadda saxlanılmır — yuxarıda <b>“dəyişiklik”</b> nişanı görünür.</li>
        <li><b>Önizləmə</b> — dərc etmədən saytı yeni məzmunla yeni tabda göstərir.</li>
        <li><b>Dərc et</b> — dəyişiklikləri GitHub-a göndərir. Sayt ~1 dəqiqəyə yenilənir.</li>
        <li>Hər mətn sahəsinin EN və AZ versiyası var. AZ boş qalsa, saytda EN göstərilir (sarı nişan).</li>
      </ol></div></section>`);
    c.appendChild(how);

    if (!S.local) {
      const blk = h(`<section class="block"><div class="block-head"><div><h3>Son dəyişikliklər</h3><p>GitHub-dakı son commit-lər.</p></div>
        <a class="btn xs ghost" target="_blank" href="https://github.com/${S.repo.owner}/${S.repo.repo}/commits/${S.repo.branch}">${IC.ext} GitHub</a></div><div class="commits"><p class="hint">Yüklənir…</p></div></section>`);
      c.appendChild(blk);
      api(`/repos/${S.repo.owner}/${S.repo.repo}/commits?sha=${encodeURIComponent(S.repo.branch)}&per_page=6`).then(list => {
        $(".commits", blk).innerHTML = list.map(x => `<div class="commit"><span>${esc(x.commit.message.split("\n")[0])}</span><span>${new Date(x.commit.author.date).toLocaleString("az-AZ", { dateStyle: "medium", timeStyle: "short" })}</span></div>`).join("");
      }).catch(() => { $(".commits", blk).innerHTML = `<p class="hint">Yüklənmədi.</p>`; });
    }
    return c;
  }

  /* ---------- shell ---------- */
  function updateSideCounts() {
    $$(".side-link[data-count]").forEach(b => { const n = (S.data[b.dataset.count] || []).length; $(".count", b).textContent = n || ""; });
  }
  function updateTopbar() {
    const d = $("#dirty"); if (!d) return;
    d.classList.toggle("hidden", !dirty());
    const pb = $("#publish-btn"); if (pb) pb.disabled = !dirty();
    const rb = $("#revert-btn"); if (rb) rb.classList.toggle("hidden", !dirty());
  }
  function go(view) { S.view = view; render(); window.scrollTo(0, 0); $(".side")?.classList.remove("open"); }

  function render(keepScroll) {
    const y = window.scrollY;
    const sec = SECTIONS.find(s => s.id === S.view) || SECTIONS[0];
    const root = $("#root");
    root.innerHTML = "";
    const shell = h(`<div class="shell">
      <aside class="side">
        <a class="brand" href="/" target="_blank"><span class="brand-mark">KA</span><span>Admin</span></a>
        ${SECTIONS.map(s => `<button class="side-link ${s.id === sec.id ? "active" : ""}" data-v="${s.id}" ${s.count ? `data-count="${s.count}"` : ""}>${s.icon}<span>${s.label}</span><span class="count"></span></button>`).join("")}
        <div class="side-foot">
          <a class="side-link" href="/" target="_blank">${IC.ext}<span>Sayta bax</span></a>
          <button class="side-link" id="export-btn">${IC.dl}<span>JSON ixrac et</span></button>
          <button class="side-link" id="logout-btn">${IC.out}<span>${S.local ? "Girişə qayıt" : "Çıxış"}</span></button>
          <div class="side-user">${S.local ? "lokal rejim" : esc(S.user ? "@" + S.user : S.repo.owner) + " · " + esc(S.repo.repo)}</div>
        </div>
      </aside>
      <div class="main">
        <div class="topbar">
          <button class="icon-btn menu-toggle" id="menu-toggle">${IC.menu}</button>
          <h2>${esc(sec.label)} <span class="dirty-badge hidden" id="dirty" title="Dərc olunmamış dəyişikliklər var">dəyişiklik var</span>${S.local ? `<span class="mode-badge" title="Token olmadan dərc etmək olmur. JSON ixrac edə bilərsən.">Lokal rejim</span>` : ""}</h2>
          <button class="btn xs ghost hidden" id="revert-btn">${IC.undo}<span class="lbl-long">Geri qaytar</span></button>
          <button class="btn xs ghost" id="preview-btn">${IC.eye}<span class="lbl-long">Önizləmə</span></button>
          ${S.local ? "" : `<button class="btn xs primary" id="publish-btn" disabled>${IC.send}<span class="lbl-long">Dərc et</span></button>`}
        </div>
        <div class="content" id="content"></div>
      </div></div>`);
    root.appendChild(shell);
    $("#content").appendChild(sec.id === "dashboard" ? renderDashboard() : renderSection(sec));
    $$(".side-link[data-v]").forEach(b => b.onclick = () => go(b.dataset.v));
    $("#menu-toggle").onclick = () => $(".side").classList.toggle("open");
    $("#export-btn").onclick = exportJSON;
    $("#logout-btn").onclick = logout;
    $("#preview-btn").onclick = preview;
    if ($("#publish-btn")) $("#publish-btn").onclick = publish;
    $("#revert-btn").onclick = () => { if (confirm("Bütün dərc olunmamış dəyişikliklər ləğv olunsun?")) { S.data = JSON.parse(S.saved); S.open.clear(); render(); } };
    updateSideCounts(); updateTopbar();
    if (keepScroll) window.scrollTo(0, y);
  }

  function preview() {
    try { localStorage.setItem("admin-preview", JSON.stringify(S.data)); }
    catch (e) { toast("Önizləmə üçün yer çatmadı.", "bad"); return; }
    const page = S.view === "projects" ? "/projects/" : S.view === "posts" ? "/blog/" : "/";
    window.open(page + "?preview=1", "_blank");
  }
  function exportJSON() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S.data, null, 2) + "\n"], { type: "application/json" }));
    a.download = "content.json"; a.click();
  }
  function logout() {
    if (dirty() && !confirm("Dərc olunmamış dəyişikliklər itəcək. Davam edilsin?")) return;
    localStorage.removeItem("gh-token"); sessionStorage.removeItem("gh-token");
    S.token = ""; S.data = null; S.saved = ""; S.local = false; loginView();
  }

  function toast(html, kind = "", ms = 4500) {
    const t = h(`<div class="toast ${kind}">${html}</div>`);
    $("#toasts").appendChild(t); setTimeout(() => t.remove(), ms);
  }

  /* ---------- login ---------- */
  function loginView(err = "") {
    const r = S.repo;
    $("#root").innerHTML = "";
    const v = h(`<div class="login"><div class="login-card">
      <span class="brand"><span class="brand-mark">KA</span><span>Portfolio admin</span></span>
      <h1>Panelə giriş</h1>
      <p>Saytın bütün məzmununu buradan idarə et. Dəyişikliklər birbaşa GitHub repoya yazılır.</p>
      <div class="help"><b>Token necə alınır? (bir dəfəlik)</b><ol style="margin-top:8px">
        <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → Fine-grained token yarat</a></li>
        <li>Repository access: <b>Only select repositories</b> → <b>${esc(r.repo)}</b></li>
        <li>Permissions → Repository → <b>Contents: Read and write</b></li>
        <li>Expiration seç (məs. 1 il), yarat və tokeni aşağıya yapışdır.</li>
      </ol></div>
      <div class="row"><label class="lbl">GitHub token</label><input id="tok" type="password" autocomplete="off" placeholder="github_pat_…"></div>
      <details style="margin-bottom:14px"><summary class="hint" style="cursor:pointer">Repo parametrləri</summary>
        <div class="two" style="margin-top:12px"><div><label class="lbl">owner/repo</label><input id="rp" value="${esc(r.owner + "/" + r.repo)}"></div>
        <div><label class="lbl">branch</label><input id="br" value="${esc(r.branch)}"></div></div>
      </details>
      <label class="check"><input type="checkbox" id="rem" checked> Bu cihazda yadda saxla</label>
      <div class="hint">Yalnız şəxsi kompüterində işarələ. Token yalnız bu brauzerdə saxlanılır və yalnız api.github.com-a göndərilir.</div>
      <div class="actions">
        <button class="btn primary" id="go">Daxil ol</button>
        <button class="btn ghost" id="loc">Tokensiz bax (lokal rejim)</button>
      </div>
      <div class="err" id="err">${esc(err)}</div>
    </div></div>`);
    $("#root").appendChild(v);
    const tok = $("#tok"); tok.value = S.token || ""; tok.focus();
    const submit = async () => {
      const [owner, repo] = $("#rp").value.trim().split("/");
      if (!owner || !repo) { $("#err").textContent = "Repo formatı: owner/repo"; return; }
      S.repo = { owner, repo, branch: $("#br").value.trim() || "main" };
      S.token = tok.value.trim();
      if (!S.token) { $("#err").textContent = "Token daxil et."; return; }
      $("#go").disabled = true; $("#go").textContent = "Yoxlanılır…"; $("#err").textContent = "";
      try {
        await loadRemote();
        localStorage.setItem("gh-repo", JSON.stringify(S.repo));
        if ($("#rem").checked) { localStorage.setItem("gh-token", S.token); sessionStorage.removeItem("gh-token"); }
        else { sessionStorage.setItem("gh-token", S.token); localStorage.removeItem("gh-token"); }
        S.local = false; fetchUser(); go("dashboard");
      } catch (e) {
        $("#go").disabled = false; $("#go").textContent = "Daxil ol";
        $("#err").textContent = e.status === 401 ? "Token yanlışdır və ya vaxtı bitib." : e.status === 404 || e.status === 403 ? "Repoya giriş yoxdur. Tokenin bu repo üçün “Contents: Read and write” icazəsi olduğunu yoxla." : e.message;
      }
    };
    $("#go").onclick = submit;
    tok.onkeydown = e => { if (e.key === "Enter") submit(); };
    $("#loc").onclick = async () => { S.local = true; S.token = ""; await loadLocal(); go("dashboard"); };
  }
  function fetchUser() { api("/user").then(u => { S.user = u.login; const el = $(".side-user"); if (el) el.textContent = "@" + u.login + " · " + S.repo.repo; }).catch(() => {}); }

  window.addEventListener("beforeunload", e => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); if (!S.local && dirty()) publish(); } });

  /* ---------- boot ---------- */
  (async () => {
    document.documentElement.setAttribute("data-theme", localStorage.getItem("theme") || "dark");
    if (S.token) {
      $("#root").innerHTML = `<div class="loading">Yüklənir…</div>`;
      try { await loadRemote(); fetchUser(); render(); }
      catch (e) { loginView(e.status === 401 ? "Tokenin vaxtı bitib — yenisini daxil et." : e.message); }
    } else loginView();
  })();
})();
