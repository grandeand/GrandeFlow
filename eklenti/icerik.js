// flow-kopru content script: the eyes. It reads Flow's page and, when the service worker hands it a job, enters it
// like a person would: clicks and typing go through the service worker as real input events. Nothing here touches
// Flow's network calls, tokens or reCAPTCHA; it runs in the extension's isolated world, not in the page's.
(() => {
  if (window.__flowKopru) return;
  window.__flowKopru = true;

  const sw = (m) => chrome.runtime.sendMessage(m);
  const uyu = (ms) => sw({ t: "uyu", ms: Math.round(ms) });   // not stretched by background-tab timer throttling
  const rasgele = (a, b) => a + Math.random() * (b - a);
  const olay = (mesaj, veri = {}) => sw({ t: "olay", mesaj, veri }).catch(() => {});

  // ---------------------------------------------------------------- finding things on the page

  const gorunur = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  const metin = (el) => ((el && (el.innerText || el.textContent)) || "").replace(/\s+/g, " ").trim();
  const etiket = (el) => [el.getAttribute("aria-label"), el.getAttribute("title"), el.getAttribute("placeholder"),
    el.getAttribute("data-tooltip"), metin(el)].filter(Boolean).join(" | ");

  // all clickable things whose label matches; most specific (smallest) first
  function bul(re, kapsam = document, secici = "button,[role=button],[role=menuitem],[role=menuitemradio],[role=option],[role=tab],[role=radio],[role=switch],[role=combobox],a,label,li") {
    const out = [];
    for (const el of kapsam.querySelectorAll(secici)) {
      if (!gorunur(el)) continue;
      if (re.test(etiket(el))) out.push(el);
    }
    return out.sort((a, b) => metin(a).length - metin(b).length);
  }

  async function bekleBul(fn, sure = 15000, adim = 400) {
    const son = Date.now() + sure;
    for (;;) {
      const r = fn();
      if (r && (!Array.isArray(r) || r.length)) return r;
      if (Date.now() > son) return null;
      await uyu(adim);
    }
  }

  // what sits on top of el at (x, y), when it is something else (the sticky header, a toast, an overlay)
  const ustteki = (el, x, y) => {
    const ust = document.elementFromPoint(x, y);
    return ust && ust !== el && !el.contains(ust) && !ust.contains(el) ? ust : null;
  };

  // kesin: a covered target is not clicked (the click would land on whatever covers it); it throws instead
  async function tikla(el, not = "", { kesin = false } = {}) {
    const b = await sw({ t: "bagla" });   // attach first: the debugger bar shifts the page, so measure after it
    if (b && b.yeni) await uyu(300);
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    await uyu(rasgele(150, 350));
    const r = el.getBoundingClientRect();
    if (r.width < 1) throw new Error("not visible: " + not);
    const x = r.left + r.width * rasgele(0.35, 0.65), y = r.top + r.height * rasgele(0.35, 0.65);
    const ust = ustteki(el, x, y);
    if (ust) {
      await olay("click target covered", { not, ust: etiket(ust).slice(0, 80), kesin });
      if (kesin) throw new Error("covered: " + not + " under " + etiket(ust).slice(0, 60));
    }
    const c = await sw({ t: "tikla", x, y });
    if (c && c.hata) throw new Error("click failed: " + c.hata);
    await uyu(rasgele(250, 600));
  }

  // ---------------------------------------------------------------- what the page says (blocks, toasts)

  const ENGEL = [
    ["unusual_activity", /unusual activity|olağan ?dışı|alışılmadık (bir )?(etkinlik|faaliyet)|şüpheli (etkinlik|faaliyet)|beklenmedik etkinlik/i],
    ["too_quickly", /too quickly|too many requests|çok hızlı|çok fazla (istek|üretim)/i],
    ["unsafe", /might violate|violat|our polic|safety filter|unsafe|harmful|ihlal|politikalar|güvenlik (filtre|kural)|uygunsuz|zararlı|prominent people|ünlü kişi|audio (was )?filtered|ses filtre/i],
    ["kredi", /not enough credits|out of credits|insufficient credits|yeterli kredi|krediniz (yok|bitti|yetersiz)/i],
    ["dogrulama", /confirm it'?s you|kimliğinizi doğrulayın|siz olduğunuzu doğrulayın/i],
  ];

  function sebepBul(s) {
    for (const [ad, re] of ENGEL) if (re.test(s)) return ad;
    return null;
  }

  // toasts, alerts and dialogs currently on screen
  function duyurular() {
    const out = [];
    for (const el of document.querySelectorAll("[role=alert],[role=status],[role=alertdialog],[role=dialog],[aria-live],li[data-sonner-toast],[data-sonner-toast],.toast,[class*=toast],[class*=Toast],[class*=snackbar]")) {
      if (!gorunur(el)) continue;
      const s = metin(el);
      if (s && s.length < 600) out.push(s);
    }
    return [...new Set(out)];
  }

  // ---------------------------------------------------------------- a DOM outline for remote debugging (flowq dom)

  function domOzet(secici) {
    const kok = secici ? document.querySelector(secici) : document;
    if (!kok) return { hata: "no element for " + secici };
    const ogeler = [];
    const q = "button,[role],input,textarea,select,[contenteditable=true],a[href],video,img,label,[data-state],[aria-label],[data-testid],[data-tile-id],[data-media-id]";
    for (const el of kok.querySelectorAll(q)) {
      if (!gorunur(el)) continue;
      const r = el.getBoundingClientRect();
      const data = {};
      for (const a of el.attributes) {
        if (a.name.startsWith("data-") || ["role", "aria-label", "aria-pressed", "aria-selected", "aria-checked",
          "aria-expanded", "aria-haspopup", "aria-disabled", "disabled", "type", "name", "href", "placeholder", "id", "accept"].includes(a.name)) {
          data[a.name] = a.value.slice(0, 90);
        }
      }
      if (el.tagName === "VIDEO" || el.tagName === "IMG") data.src = (el.currentSrc || el.src || "").slice(0, 160);
      ogeler.push({ tag: el.tagName.toLowerCase(), m: metin(el).slice(0, 70), x: Math.round(r.left), y: Math.round(r.top),
        w: Math.round(r.width), h: Math.round(r.height), c: (typeof el.className === "string" ? el.className : "").split(/\s+/).slice(0, 3).join(" "), ...data });
      if (ogeler.length > 700) break;
    }
    return { url: location.href, baslik: document.title, gorunurluk: document.visibilityState, boyut: [innerWidth, innerHeight],
      duyurular: duyurular(), ogeler };
  }

  // where the keyboard focus is, for the delete-key guard (saf.js tusIzinli): {tag, type, editable}
  function odak() {
    const a = document.activeElement;
    return a ? { tag: a.tagName, type: a.getAttribute("type") || "", editable: !!a.isContentEditable } : null;
  }
  // The editing shortcuts' modifier: Cmd on macOS, Ctrl elsewhere (the kasa is Linux); the key events also carry the
  // editing command itself (selectAll, moveToEndOfDocument)
  const KOMUT_MOD = /Mac/i.test(navigator.platform || "") ? 4 : 2;

  window.__flowKopruAraclar = { bul, bekleBul, tikla, ustteki, metin, etiket, gorunur, uyu, rasgele, olay, sw, duyurular, sebepBul, domOzet, odak, KOMUT_MOD };
})();

// ---------------------------------------------------------------- messages from the service worker
(() => {
  if (window.__flowKopruDinleyici) return;
  window.__flowKopruDinleyici = true;
  const A = window.__flowKopruAraclar;
  const projeKimligi = () => (location.pathname.match(/\/project\/([0-9a-f-]{36})/) || [])[1] || null;

  function nabiz() {
    const yazilar = A.duyurular();
    let engel = null;
    for (const s of yazilar) {
      const sb = A.sebepBul(s);
      if (sb === "unusual_activity" || sb === "too_quickly") { engel = { sebep: sb, ayrinti: s.slice(0, 300) }; break; }
    }
    const hazir = typeof window.__flowKopruHazir === "function" ? window.__flowKopruHazir() : false;
    // the signed-in Google account, from the account button's label ("Google Hesabı: Ad (adres@gmail.com)")
    const hb = document.querySelector('a[aria-label*="@"][href*="accounts.google.com"]');
    const hesap = ((hb && hb.getAttribute("aria-label")) || "").match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/);
    return { url: location.href, proje: projeKimligi(), gorunurluk: document.visibilityState, hazir, engel,
      hesap: hesap ? hesap[0].toLowerCase() : null, duyurular: yazilar.slice(0, 5) };
  }

  // development helper (flowq dene ...): click one thing, press one key, or run one named step, then outline the page
  async function dene(m) {
    if (m.adim === "html") {
      const el = document.querySelector(m.secici || "body");
      return { html: el ? el.outerHTML.replace(/\s+/g, " ").slice(0, Number(m.deger || 6000)) : null };
    }
    if (m.tikla) {
      const els = m.tikla.startsWith("ikon:") ? [...document.querySelectorAll("button,[role=radio],[role=menuitem],[role=option],[role=tab]")].filter((e) => A.gorunur(e) && [...e.querySelectorAll("mat-icon,.google-symbols")].some((i) => i.textContent.trim() === m.tikla.slice(5)))
        : m.tikla.startsWith("metin:") ? A.bul(new RegExp(m.tikla.slice(6), "i"))
        : [...document.querySelectorAll(m.tikla)].filter(A.gorunur);
      if (!els.length) return { hata: "nothing matches " + m.tikla, dom: A.domOzet(m.kapsam) };
      await A.tikla(els[Number(m.sira || 0)] || els[0], m.tikla);
    }
    if (m.tus) {   // a delete key only while the focus is in a text field (the new UI trashes a selected media item)
      const SAF = window.__flowKopruSaf;
      const alanda = !!SAF && SAF.yaziAlaniMi(A.odak());
      if (SAF && SAF.yikiciMi(m.tus) && !alanda) return { hata: "refusing " + m.tus + ": the focus is not in a text field", odak: A.odak() };
      await A.sw({ t: "tus", ad: m.tus, mod: Number(m.mod || 0), alanda });
    }
    if (m.adim && window.__flowKopruAdim) {
      window.__flowKopruSon = undefined;
      const r = await window.__flowKopruAdim(m.adim, m);
      if (r !== undefined || window.__flowKopruSon !== undefined) return { sonuc: r === undefined ? window.__flowKopruSon : r };
    }
    await A.uyu(Number(m.bekle || 800));
    return A.domOzet(m.kapsam);
  }

  chrome.runtime.onMessage.addListener((m, _s, cevap) => {
    (async () => {
      if (m.t === "nabiz") return nabiz();
      if (m.t === "dom") return A.domOzet(m.secici);
      if (m.t === "git") { location.assign(m.url); return { ok: true }; }
      if (m.t === "dene") return await dene(m);
      if (m.t === "gonder" && window.__flowKopruGonder) return await window.__flowKopruGonder(m.is);
      if (m.t === "tara" && window.__flowKopruTara) return await window.__flowKopruTara(m.isler);
      if (m.t === "indir" && window.__flowKopruIndir) return await window.__flowKopruIndir(m);
      if (m.t === "temizlik" && window.__flowKopruTemizlik) return await window.__flowKopruTemizlik();
      if (m.t === "mola" && window.__flowKopruMola) return await window.__flowKopruMola();
      if (m.t === "karakter" && window.__flowKopruKarakter) return await window.__flowKopruKarakter(m);
      return { ok: false, sebep: "geri", ayrinti: "content script has no handler for " + m.t };
    })().then(cevap, (e) => cevap({ ok: false, sebep: "ui_drift", ayrinti: String(e && e.message || e) }));
    return true;
  });
})();
