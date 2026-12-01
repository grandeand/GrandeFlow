// flow-kopru: entering one job in Flow's page (settings, references, prompt, Generate), watching its tiles and
// downloading its takes through Flow's own tile menu. Every click and key goes through the service worker as a real
// input event (chrome.debugger Input domain); the page itself makes every request.
// Selectors were checked on the live Turkish UI on 2026-11-27 (marked "live"); the others come from VEO Automation
// 2.0.1 and gflow-cli 0.105.1 notes and are marked "unverified" until a real run confirms them.
(() => {
  if (window.__flowKopruIs) return;
  window.__flowKopruIs = true;
  const A = window.__flowKopruAraclar;
  const { bul, bekleBul, tikla, metin, gorunur, uyu, rasgele, olay, sw } = A;

  // Flow is Angular Material. Icon ligatures (mat-icon text) and element names do not change with the UI language;
  // aria-labels and words do, so icons and names come first and both languages are listed where words are needed.
  const S = {
    ikon: "mat-icon, i.google-symbols, .google-symbols",
    editor: "div.ProseMirror[role=textbox], flow-rich-text-editor div.ProseMirror",                         // live
    uret: 'button[type=submit][aria-label="Oluşturmaya başla"], button[aria-label="Start generation"], button.generate-icon-button[type=submit]', // live (tr)
    ayar: "button.settings-trigger-button, button[aria-label='Ayarlar tetikleyicisi'], button[aria-label='Settings trigger']", // live
    model: "button[aria-label='Model ailesi seçin'], button[aria-label='Select model family']",               // live (tr)
    panel: ".cdk-overlay-pane",
    menuOge: "[role=menu] [role=menuitem]",
    sure: "flow-duration-slider input[type=range]",                                                          // live: min 0 max 12, value = s - 3
    sureYazi: "flow-duration-slider .duration-slider-value",                                                 // live: "5 sn."
    sureTopuz: "flow-duration-slider mat-slider-visual-thumb, flow-duration-slider .mdc-slider__thumb",
    fiyat: "flow-credit-cost-label, a.credit-cost-link",                                                     // live: "5 kredi"
    ekle: "button[aria-label='İçerik öğelerini istem kutusuna ekle'], button[aria-label='Add ingredients to the prompt box'], button.add-menu-trigger", // live
    ogeListesi: "button.asset-item[role=option]",                                                            // live
    ogeAra: "input.search-input",                                                                            // live (inside the picker)
    istemeEkle: "button.detail-add-to-prompt-btn",                                                           // live text "İsteme ekle"
    bosCip: "button.empty-chip",                                                                             // live: "Başlat" / "Bitir"
    // live: image chips are flow-image-ingredient-chip > button.chip-container in flow-ingredient-bar (the custom
    // element itself has no box); character chips: same bar (unverified), or @-mention chips in the editor
    cip: "flow-ingredient-bar button.chip-container, flow-image-ingredient-chip button.chip-container, flow-character-ingredient-chip button, .mention-chip",
    temizle: "button.clear-button, button[aria-label='İstemi temizle'], button[aria-label='Clear prompt']",  // live: clears text and chips
    kareYeri: "flow-ingredient-bar .frame-trigger",                                                          // live: [0] start, [1] end
    ajanAcik: "flow-agent-mode-switch button.switch[aria-pressed=true], button.agent-mode-chip[aria-pressed=true]", // live (off state seen)
    karo: "flow-grid-tile-container",                                                                        // live
    bekleyen: "flow-pending-tile",
    hataKaro: "flow-error-tile",
    kredi: "flow-prompt-warning-button, button.prompt-warning-button",
    cerez: "button.glue-cookie-notification-bar__reject, button.glue-cookie-notification-bar__accept",
  };
  const IKON = { video: "videocam", kareler: "crop_free", ogeler: "chrome_extension", "9:16": "crop_9_16",
    "16:9": "crop_16_9", uret: "arrow_forward", izgara: "settings_2", yukle: "upload", secenek: "more_vert", indir: "download" };
  const MODEL = { "omni-1.2-flash": /omni\s*1\.2\s*flash/i, "omni-1.1-flash": /omni\s*1\.1\s*flash/i,
    "veo-3.1-lite": /veo\s*3\.1\s*-?\s*lite/i, "veo-3.1-fast": /veo\s*3\.1\s*-?\s*fast/i, "veo-3.1-quality": /veo\s*3\.1\s*-?\s*quality/i };

  const ikonlar = (el) => [...el.querySelectorAll(S.ikon)].map((i) => (i.textContent || "").trim());
  const ikonlu = (ad, kapsam = document, secici = "button,[role=radio],[role=menuitem],[role=option],[role=tab]") =>
    [...kapsam.querySelectorAll(secici)].filter((el) => gorunur(el) && ikonlar(el).includes(ad));
  const secili = (el) => !!el && (el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-pressed") === "true");
  const ilk = (secici, kapsam = document) => [...kapsam.querySelectorAll(secici)].find(gorunur) || null;
  const tus = (ad, mod = 0, komut) => sw({ t: "tus", ad, mod, komut });
  const duz = (s) => (s || "").replace(/\s+/g, " ").trim();
  const panelde = (els) => els.filter((e) => e.closest(S.panel));
  const editor = () => ilk(S.editor);
  const uretDugmesi = () => ilk(S.uret) || ikonlu(IKON.uret, document, "button").find((b) => b.type === "submit") || null;
  const kapali = (b) => !b || b.disabled || b.getAttribute("aria-disabled") === "true";
  const projeKimligi = () => (location.pathname.match(/\/project\/([0-9a-f-]{36})/) || [])[1] || null;
  class Hata extends Error { constructor(sebep, ayrinti) { super(sebep + ": " + ayrinti); this.sebep = sebep; this.ayrinti = ayrinti; } }

  // an open settings pane, menu or picker (a stacked model menu needs two Escapes)
  const kaplamaAcik = () => [...document.querySelectorAll(S.panel + " [role=radiogroup], " + S.panel + " [role=menuitem], [role=menu], " + S.panel + " " + S.ogeListesi)].some(gorunur);
  async function kaplamalariKapat() {
    for (let i = 0; i < 4 && kaplamaAcik(); i++) {
      await tus("Escape");
      await uyu(350);
    }
    if (kaplamaAcik()) throw new Hata("ui_drift", "an overlay stays open");
  }

  // things that sit on the composer: a first-visit dialog, the cookie bar, agent mode
  async function engelleriKaldir() {
    const d = [...document.querySelectorAll("[role=dialog]")].find(gorunur);
    if (d) {
      if (/rights to use|necessary rights|kullanma hak|gerekli haklar/i.test(metin(d)))
        throw new Hata("consent", "Flow asks to confirm the rights to the uploaded image (once per account): " + metin(d).slice(0, 160));
      const kapat = ikonlu("close", d, "button")[0];
      if (kapat) await tikla(kapat, "dialog close"); else await tus("Escape");
      await uyu(600);
    }
    const c = ilk(S.cerez);
    if (c) { await tikla(c, "cookie bar"); await uyu(500); }
    const ajan = ilk(S.ajanAcik);
    if (ajan) {
      await tikla(ajan, "agent mode off");
      if (!(await bekleBul(() => !ilk(S.ajanAcik) && ilk(S.ayar), 20000))) throw new Hata("ui_drift", "agent mode stays on");
    }
  }

  // ---------------------------------------------------------------- settings (all live-checked)

  async function ayarPaneli() {
    const acik = () => panelde(ikonlu(IKON.video, document, "[role=radio]")).length > 0;
    for (let deneme = 0; deneme < 2; deneme++) {
      if (acik()) return true;
      const t = ilk(S.ayar);
      if (!t) throw new Hata("ui_drift", "no settings trigger");
      await tikla(t, "settings trigger");
      if (await bekleBul(acik, 3000, 200)) return true;
      await kaplamalariKapat();
    }
    return false;
  }

  async function radyo(bulucu, not) {
    let el = bulucu();
    if (!el) throw new Hata("ui_drift", "no control for " + not);
    if (secili(el)) return;
    for (let i = 0; i < 2; i++) {
      await tikla(el, not);
      if (await bekleBul(() => secili(bulucu()), 2000, 200)) return;
      el = bulucu();
    }
    throw new Hata("ui_drift", not + " did not take");
  }

  const grupRadyosu = (ikon, re) => () =>
    panelde(ikon ? ikonlu(ikon, document, "[role=radio]") : [...document.querySelectorAll("[role=radio]")].filter(gorunur))
      .find((e) => !re || re.test(duz(metin(e))));

  async function ayarla(is) {
    if (!(await ayarPaneli())) throw new Hata("ui_drift", "settings panel did not open");
    await radyo(grupRadyosu(IKON.video), "Video");
    // Text to video has no switch of its own in this Flow: one sub-mode is always pressed. A text job goes out under
    // Ingredients with no reference in the prompt (what VEO Automation 2.0.1 does; it worked on 2026-11-27).
    if (is.mode === "frames") await radyo(grupRadyosu(IKON.kareler), "Frames");
    else await radyo(grupRadyosu(IKON.ogeler), "Ingredients");
    // model before length: the length row depends on the model (gflow's order)
    const re = MODEL[is.model] || new RegExp(is.model.replace(/[-.]/g, "[ .-]?"), "i");
    const mt = () => ilk(S.model) || panelde(bul(/omni|veo/i, document, "button[aria-haspopup=menu]"))[0];
    if (!mt()) throw new Hata("ui_drift", "no model picker");
    if (!re.test(metin(mt()))) {
      await tikla(mt(), "model picker");
      const satir = await bekleBul(() => [...document.querySelectorAll(S.menuOge)].filter((e) => gorunur(e) && re.test(metin(e)) && !/lower priority|düşük öncelik/i.test(metin(e))), 3000);
      if (!satir) throw new Hata("ui_drift", "model " + is.model + " is not in the list");
      await tikla(satir[0], "model " + is.model);
      if (!(await bekleBul(() => mt() && re.test(metin(mt())), 3000))) throw new Hata("ui_drift", "model did not change");
    }
    await radyo(grupRadyosu(IKON[is.aspect]), is.aspect);
    await sureAyarla(is.sec);
    await radyo(grupRadyosu(null, new RegExp("^" + is.res + "\\b")), is.res);
    await radyo(grupRadyosu(null, new RegExp("^x" + is.count + "$")), "x" + is.count);
    await uyu(500);
    const fiyat = fiyatOku();
    await kaplamalariKapat();
    return fiyat;
  }

  function fiyatOku() {
    const el = ilk(S.fiyat);
    const sayi = el ? (metin(el).match(/(?<!\d)\d+(?!\d)/g) || []) : [];
    return sayi.length === 1 ? Number(sayi[0]) : null;
  }

  async function sureAyarla(sn) {
    const s = document.querySelector(S.sure);   // the real input is transparent: do not ask for visibility
    if (!s) throw new Hata("ui_drift", "no length slider");
    const min = Number(s.min || 0), max = Number(s.max || 12);
    const hedef = Math.max(min, Math.min(max, sn - 3 + min));
    const deger = () => Number(document.querySelector(S.sure).value);
    if (deger() !== hedef) {
      const topuz = ilk(S.sureTopuz) || s.closest("mat-slider");
      await tikla(topuz, "length slider");   // a real click on the knob focuses it; the arrow keys walk the value
      for (let i = 0; i < 20 && deger() !== hedef; i++) {
        await tus(deger() < hedef ? "ArrowRight" : "ArrowLeft");
        await uyu(rasgele(90, 200));
      }
    }
    if (deger() !== hedef) throw new Hata("ui_drift", `length is ${deger()}, wanted ${hedef}`);
    const y = document.querySelector(S.sureYazi);
    if (y && !new RegExp("^\\s*" + sn + "\\b").test(metin(y))) throw new Hata("ui_drift", "length label says " + metin(y));
  }

  // ---------------------------------------------------------------- reference images (picker live, upload unverified)

  const dosyaAdi = (yol) => yol.split("/").pop();
  const kokAd = (yol) => dosyaAdi(yol).replace(/\.[a-z0-9]+$/i, "");
  const yukleDugmesi = () => panelde(ikonlu(IKON.yukle, document, "button"))[0];
  const seciciAcik = () => !!(ilk(S.ogeListesi) || yukleDugmesi());

  async function secicidenYukle(yollar, acici) {
    // "Medya yükle" opens the browser's file chooser; the service worker answers it with the files through
    // chrome.debugger (Page.setInterceptFileChooserDialog + DOM.setFileInputFiles), the way a person picks them
    await acici();
    await kategori("dashboard");   // live: the picker reopens on the tab used last, and Karakterler has no upload button
    const yukle = await bekleBul(yukleDugmesi, 8000);
    if (!yukle) throw new Hata("upload", "no upload button in the picker");
    const h = await sw({ t: "dosyaHazirla", yollar });
    if (h && h.hata) throw new Hata("upload", h.hata);
    await tikla(yukle, "upload media");
    const r = await sw({ t: "dosyaSonuc", ms: 15000 });
    if (!r || !r.ok) throw new Hata("upload", (r && r.hata) || "the file chooser never opened");
    await uyu(1500);
    await engelleriKaldir();   // the one-time rights dialog would show up here
    return r.sayi || yollar.length;   // a single-file chooser takes one at a time
  }

  // a row of the picker by its unique file name, once its upload has finished (live: a new upload sits on top of
  // the list with a plain icon until Flow has processed it; then its thumbnail <img> loads)
  function ogeSatiri(isim, tam = false) {
    return [...document.querySelectorAll(S.ogeListesi)].find((b) => {
      const t = duz(metin(b));
      const baslik = b.querySelector(".asset-title");
      if (tam && baslik && duz(metin(baslik)) !== isim) return false;   // a character: its exact name only
      const img = b.querySelector("img");
      return gorunur(b) && t.includes(isim) && !/uploading|yükleniyor/i.test(t) && !b.disabled &&
        img && /^https:/.test(img.currentSrc || img.src || "") && !b.querySelector("mat-progress-bar, mat-spinner, mat-progress-spinner");
    });
  }

  function bagliCipler() {
    const kutu = document.querySelector("flow-prompt-box") || document;
    return [...new Set(kutu.querySelectorAll(S.cip))].filter(gorunur);
  }
  // what each chip is: an uploaded image, or a character (an entity mention carries its id)
  const cipOzeti = () => bagliCipler().map((c) => ({ tur: c.getAttribute("data-reference-type") || c.getAttribute("aria-label") || c.className.split(" ")[0],
    kimlik: c.getAttribute("data-entity-id") || undefined, ad: duz(metin(c)).slice(0, 40) || undefined }));
  // a chip is ready when its upload is over: not busy, and its picture comes from the server, not from memory
  const cipHazir = (c) => c.getAttribute("aria-busy") !== "true" && !c.querySelector('[aria-busy="true"]') &&
    !/^(blob|data):/.test((c.querySelector("img") || {}).src || "");

  // any row with the name, ready or not
  const adliSatir = (isim) => [...document.querySelectorAll(S.ogeListesi)].find((b) => gorunur(b) && duz(metin(b)).includes(isim));

  // a category of the picker by its icon. Live, Nov 27 (one account): tabs, dashboard Tümü, image Resimler,
  // accessibility_new Karakterler. Live, Nov 28 (another account): a side list with no Tümü; uploads sit under
  // drive_folder_upload Yüklemeler, so "dashboard" falls back to it.
  async function kategori(ikon) {
    const bul = (ad) => ikonlu(ad, document, "[role=tab],button.mat-mdc-list-item,[role=listitem],[role=option]")
      .find((e) => e.closest(S.panel));
    let t = bul(ikon);
    if (!t && ikon === "dashboard") t = bul("drive_folder_upload");
    const acik = (e) => e.getAttribute("aria-selected") === "true" || e.getAttribute("aria-current") === "true" ||
      e.classList.contains("mdc-list-item--activated") || e.classList.contains("mdc-list-item--selected");
    if (t && !acik(t)) { await tikla(t, "picker category " + ikon); await uyu(rasgele(600, 1100)); }
  }


  // the picker's own search box: brings a row from far down the (virtualized) list (the page header has another one)
  async function aramaYaz(isim) {
    const ara = panelde([...document.querySelectorAll(S.ogeAra)].filter(gorunur))[0];
    if (!ara) return false;
    await tikla(ara, "asset search");
    await tus("a", 4, ["selectAll"]);
    await tus("Backspace", 0, ["deleteBackward"]);
    await sw({ t: "yaz", metin: isim });
    await uyu(rasgele(1200, 2000));
    return true;
  }

  // pick a row of the picker by name, then "İsteme ekle". A new upload: wait for its thumbnail (live: an open picker
  // never refreshes it, so the picker is closed and opened again). An earlier upload or a character: search for it.
  async function satiriSec(isim, acici, { yeni = true, ikon = "dashboard", tam = false } = {}) {
    let satir = null;
    for (const son = Date.now() + (yeni ? 120000 : 45000); Date.now() < son && !satir;) {
      await acici();
      await kategori(ikon);
      satir = await bekleBul(() => ogeSatiri(isim, tam), yeni ? 6000 : 2500, 500);
      if (!satir && (await aramaYaz(isim))) satir = await bekleBul(() => ogeSatiri(isim, tam), 8000, 500);
      if (!satir) {
        await olay("picker row not found yet: reopening the picker", { isim, var: !!adliSatir(isim), yeni });
        await kaplamalariKapat();
        await uyu(rasgele(2000, 3500));
      }
    }
    if (!satir) throw new Hata("upload", (yeni ? "uploaded image " : "") + isim + " is not ready in the picker");
    const once = bagliCipler().length;
    await tikla(satir, "asset " + isim);
    if (await bekleBul(() => bagliCipler().length > once, 1500, 250)) return;   // some pickers attach on click
    const ekle = await bekleBul(() => ilk(S.istemeEkle) || bul(/^(İsteme ekle|Add to prompt)$/i, document, "button")[0], 4000, 300);
    if (!ekle) throw new Hata("upload", "no Add to prompt button for " + isim);
    await tikla(ekle, "add to prompt");
    if (!(await bekleBul(() => bagliCipler().length > once, 8000, 300))) throw new Hata("upload", isim + " did not attach");
  }

  // In Frames mode an upload made from the Start chip may attach by itself; anything not attached is picked by name
  async function ciplerGelsin(yollar, beklenen, acici, kendiliginden) {
    const tamam = () => { const c = bagliCipler(); return c.length >= beklenen && c.every(cipHazir); };
    if (kendiliginden && (await bekleBul(tamam, 8000, 1000))) return;   // live: Frames did not attach by itself either
    for (const y of yollar) {
      if (bagliCipler().length >= beklenen) break;
      await satiriSec(kokAd(y), acici);
      await uyu(rasgele(700, 1400));
    }
    if (!(await bekleBul(tamam, 60000, 1000))) throw new Hata("upload", `${bagliCipler().length} reference chip(s) ready, wanted ${beklenen}`);
  }

  // Ingredients: references and characters. A reference is uploaded into a project once (the service knows which
  // pictures a project holds, by content); after that it is picked from the picker by name. A character is picked
  // from the picker's Characters tab by name; its photo is not uploaded.
  async function ogeleriEkle(is) {
    const plan = is.ref_plan && is.ref_plan.length ? is.ref_plan
      : (is.yukle_refs && is.yukle_refs.length ? is.yukle_refs : is.refs).map((y) => ({ kok: kokAd(y), yol: y, var: false }));
    const acici = async () => {
      if (seciciAcik()) return;
      const b = ilk(S.ekle);
      if (!b) throw new Hata("ui_drift", "no add-ingredients button in the prompt box");
      await tikla(b, "add ingredients");
      if (!(await bekleBul(seciciAcik, 8000))) throw new Hata("ui_drift", "the ingredients picker did not open");
    };
    const kaydet = (xs) => sw({ t: "yuklendi", proje: projeKimligi(), kayitlar: xs.filter((x) => x.sha1).map((x) => ({ sha1: x.sha1, kok: x.kok })) });
    const once = bagliCipler().length;
    const yeni = plan.filter((x) => !x.var);
    if (yeni.length) {
      for (let kalan = yeni.map((x) => x.yol); kalan.length;) {
        const alinan = await secicidenYukle(kalan, acici);
        kalan = kalan.slice(alinan);
      }
      await kaydet(yeni);
    }
    let n = 0;
    const ekle = async (isim, secenek) => {
      await satiriSec(isim, acici, secenek);
      n++;
      if (!(await bekleBul(() => bagliCipler().length >= once + n, 8000, 300))) throw new Hata("upload", isim + " did not attach");
      await kaplamalariKapat();
      await uyu(rasgele(700, 1400));
    };
    for (const x of plan) {
      try { await ekle(x.kok, { yeni: !x.var, ikon: "dashboard" }); }
      catch (e) {
        if (!x.var || e.sebep !== "upload") throw e;
        // the project was said to hold it but the picker does not show it (deleted in Flow?): upload it again once
        await olay("an earlier upload is not in the picker: uploading it again", { kok: x.kok });
        await kaplamalariKapat();
        await secicidenYukle([x.yol], acici);
        await kaydet([x]);
        await ekle(x.kok, { yeni: true, ikon: "dashboard" });
      }
    }
    for (const ad of is.karakterler || []) await ekle(ad, { yeni: false, ikon: "accessibility_new", tam: true });
    if ((is.karakterler || []).length) await olay("characters attached", { id: is.id, cipler: cipOzeti() });
    if (!(await bekleBul(() => bagliCipler().every(cipHazir), 60000, 1000))) throw new Hata("upload", "a reference is still uploading");
    if (bagliCipler().length !== once + n) throw new Hata("upload", `${bagliCipler().length} chips, wanted ${once + n}`);
  }

  async function kareEkle(is) {
    const yol = is.yukle_frame || is.frame;
    if (bagliCipler().length) throw new Hata("ui_drift", "an old frame stays in the prompt box");
    const bos = () => [...document.querySelectorAll(S.kareYeri + " " + S.bosCip)].filter(gorunur);
    if (!bos().length) throw new Hata("ui_drift", "no empty Start chip in Frames mode");
    const acici = async () => {   // only ever through the Start chip, and only while Start is empty
      if (seciciAcik()) return;
      const bas = document.querySelectorAll(S.kareYeri)[0];
      const c = bas && bas.querySelector(S.bosCip);
      if (!c) throw new Hata("upload", "the Start slot is no longer empty");
      await tikla(c, "start frame chip");
      if (!(await bekleBul(seciciAcik, 8000))) throw new Hata("ui_drift", "the frame picker did not open");
    };
    await secicidenYukle([yol], acici);
    await ciplerGelsin([yol], 1, acici, true);
    const baslangic = document.querySelectorAll(S.kareYeri)[0];
    if (bagliCipler().length !== 1 || !baslangic || !baslangic.querySelector(S.cip))
      throw new Hata("upload", "the picture is not in the Start slot");
    await kaplamalariKapat();
  }

  // ---------------------------------------------------------------- prompt (live)

  async function istemYaz(prompt) {
    const e = await bekleBul(editor, 8000);
    if (!e) throw new Hata("ui_drift", "no prompt box");
    await tikla(e, "prompt box");
    await tus("ArrowDown", 4, ["moveToEndOfDocument"]);   // after reference chips, never over them
    const metinKismi = () => duz([...editor().childNodes].map((n) => n.textContent).join(" "));
    const oncesi = metinKismi();
    await sw({ t: "yaz", metin: (oncesi ? " " : "") + prompt });
    await uyu(400);
    if (!metinKismi().endsWith(duz(prompt))) throw new Hata("ui_drift", `prompt box holds "${metinKismi().slice(-60)}"`);
  }

  async function istemiTemizle() {   // text and reference chips (Flow's own "clear prompt" button when it shows)
    const e = await bekleBul(editor, 8000);
    if (!e) throw new Hata("ui_drift", "no prompt box");
    const t = ilk(S.temizle);
    if (t && (duz(e.innerText) || bagliCipler().length)) {
      await tikla(t, "clear prompt");
      await bekleBul(() => !duz(editor().innerText) && !bagliCipler().length, 3000, 200);
    }
    if (bagliCipler().length) throw new Hata("ui_drift", "reference chips stay after clearing");
    if (!duz(editor().innerText)) return;
    await tikla(e, "prompt box");
    await tus("a", 4, ["selectAll"]);
    await uyu(150);
    await tus("Backspace", 0, ["deleteBackward"]);
    await uyu(300);
    if (duz(editor().innerText)) throw new Hata("ui_drift", "could not clear the prompt box");
  }

  // ---------------------------------------------------------------- tiles and who owns them
  // A job's tiles are bound to it when Generate is pressed: the tiles that appear on top right after the click.
  // Every key a tile shows (a media UUID in a source or attribute, an /asb/ token) is written down as that job's;
  // a key owned by one job is never given to another, and a media id is downloaded once only. The per-project
  // record of submissions (newest tiles first) is the fallback after a page reload, checked against the owners too.
  // (Image tiles from uploads are left out.)

  const videoKarolari = () => [...document.querySelectorAll(S.karo)].filter((k) =>
    k.querySelector("flow-video-tile, " + S.hataKaro) || (k.querySelector(S.bekleyen) && !k.querySelector("flow-image-tile")));

  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
  const ASB = /\/asb\/([A-Za-z0-9_-]{20,90})/g;
  function anahtarlar(k) {
    const p = projeKimligi();
    const html = k.outerHTML;
    const out = new Set();
    for (const m of html.matchAll(UUID)) if (m[0] !== p) out.add(m[0]);
    for (const m of html.matchAll(ASB)) out.add("asb:" + m[1]);
    return [...out];
  }

  const izlenen = new Map();   // job id -> tile elements bound at submit (lost on reload)
  let depoZinciri = Promise.resolve();
  function depoda(fn) {   // one read-modify-write of extension storage at a time
    const p = depoZinciri.then(fn);
    depoZinciri = p.catch(() => {});
    return p;
  }
  const depoOku = async (ad) => (await chrome.storage.local.get(ad))[ad] || (ad.startsWith("gecmis:") ? [] : {});
  const sahiplen = (id, keys) => depoda(async () => {
    const s = await depoOku("sahip");
    let degisti = false;
    for (const a of keys) if (!s[a]) { s[a] = id; degisti = true; }
    if (degisti) {
      const girdiler = Object.entries(s);
      await chrome.storage.local.set({ sahip: Object.fromEntries(girdiler.slice(-3000)) });
    }
    return s;
  });
  const gecmisEkle = (p, kayit) => depoda(async () => {
    const g = await depoOku("gecmis:" + p);
    g.push(kayit);
    await chrome.storage.local.set({ ["gecmis:" + p]: g.slice(-40) });
  });

  async function konum(p, id) {
    const g = await depoOku("gecmis:" + p);
    let off = 0;
    for (let i = g.length - 1; i >= 0; i--) {   // newest first; the newest record of an id wins
      if (g[i].id === id) return [off, g[i].n];
      off += g[i].n;
    }
    return null;
  }

  function karoDurumu(k) {
    const hata = k.querySelector(S.hataKaro);
    if (hata) {
      const s = duz(metin(hata));
      const sb = A.sebepBul(s);
      return { durum: "failed", sebep: ["unusual_activity", "too_quickly", "unsafe"].includes(sb) ? sb : "other", ayrinti: s.slice(0, 200) };
    }
    if (k.querySelector(S.bekleyen)) {
      const y = k.querySelector(".loading-percentage");
      const m = (y ? metin(y) : duz(metin(k))).match(/(\d{1,3})\s?%/);
      return { durum: "generating", ilerleme: m ? Number(m[1]) : 0 };
    }
    if (k.querySelector("flow-video-tile")) return { durum: "done" };
    return { durum: "generating", ilerleme: null };
  }

  // the tiles of one job: bound elements, then tiles showing its keys, then (after a reload) its position
  async function isKarolari(id, n) {
    const s = await depoOku("sahip");
    const baskasinin = (k) => anahtarlar(k).some((a) => s[a] && s[a] !== id);
    const hepsi = videoKarolari();
    let benim = (izlenen.get(id) || []).filter((k) => k.isConnected);
    for (const k of hepsi) if (!benim.includes(k) && anahtarlar(k).some((a) => s[a] === id)) benim.push(k);
    benim = benim.filter((k) => !baskasinin(k));
    let konumsal = false;
    if (benim.length < n) {
      const p = projeKimligi();
      const y = p && (await konum(p, id));
      if (!y) return null;
      const ks = hepsi.slice(y[0], y[0] + y[1]);
      if (ks.length < y[1] || ks.some(baskasinin)) return null;   // not on screen, or a tile that is someone else's
      benim = ks;
      konumsal = true;
    }
    benim.sort((a, b) => hepsi.indexOf(a) - hepsi.indexOf(b));
    izlenen.set(id, benim);
    const keys = benim.flatMap(anahtarlar);
    if (keys.length) await sahiplen(id, keys);   // keys that show up later (thumbnails) are this job's too
    return { karolar: benim.slice(0, n), konumsal };
  }

  let gonderiliyor = false;

  async function tara(isler) {
    const out = {};
    if (gonderiliyor) return out;   // a submission is binding its tiles right now
    for (const [id, u] of Object.entries(isler)) {
      const b = await isKarolari(id, u.n || u.count || 1);
      if (!b) { out[id] = { durum: "generating", ilerleme: null, not: "tiles not on screen" }; continue; }
      const d = b.karolar.map(karoDurumu);
      if (d.some((x) => x.durum === "generating")) {
        const y = d.map((x) => x.ilerleme).filter((x) => x != null);
        out[id] = { durum: "generating", ilerleme: y.length ? Math.min(...y) : null };
        continue;
      }
      const iyi = d.filter((x) => x.durum === "done").length;
      const kotu = d.filter((x) => x.durum === "failed");
      if (iyi) out[id] = { durum: "done", tamam: iyi, konumsal: b.konumsal, not: kotu.length ? `${kotu.length} take(s) failed: ${kotu.map((x) => x.sebep).join(",")}` : "" };
      else out[id] = { durum: "failed", sebep: (kotu.find((x) => x.sebep !== "other") || kotu[0]).sebep, ayrinti: kotu[0].ayrinti };
    }
    return out;
  }

  // ---------------------------------------------------------------- Generate (button live, tile signals unverified)

  async function uret(is, sonTarih) {
    const b = await bekleBul(() => { const x = uretDugmesi(); return x && !kapali(x) ? x : null; }, 8000);
    if (!b) {
      if (ilk(S.kredi)) return { ok: false, sebep: "kredi", ayrinti: "Flow shows the not-enough-credits warning" };
      throw new Hata("ui_drift", "Generate stays disabled");
    }
    if (sonTarih && Date.now() > sonTarih - 3000) return { ok: false, sebep: "geri", ayrinti: "ran out of time before Generate" };
    const onceEl = new WeakSet(videoKarolari());
    const onceKey = new Set(videoKarolari().flatMap(anahtarlar));
    const yeniler = () => {
      const vk = videoKarolari();
      const out = [];
      for (const k of vk) {   // new tiles land on top: take the leading run of tiles never seen before
        if (onceEl.has(k) || anahtarlar(k).some((a) => onceKey.has(a))) break;
        out.push(k);
      }
      return out.slice(0, is.count);
    };
    gonderiliyor = true;
    try {
      await tikla(b, "Generate");
      await sw({ t: "bildir", id: is.id, durum: "submitted" });
      let bosaldi = false, yeni = [], engel = null;
      const son = Date.now() + 45000;
      while (Date.now() < son) {
        await uyu(800);
        for (const s of A.duyurular()) {
          const sb = A.sebepBul(s);
          if (["unusual_activity", "too_quickly", "unsafe"].includes(sb)) engel = { sebep: sb, ayrinti: s.slice(0, 300) };
        }
        yeni = yeniler();
        if (!duz((editor() || {}).innerText)) bosaldi = true;   // "clear prompt on submit" is on
        if (yeni.length >= is.count || (engel && Date.now() > son - 35000)) break;
      }
      // bind what really appeared, on every way out
      const n = yeni.length || (bosaldi && !engel ? is.count : 0);
      if (n) {
        izlenen.set(is.id, yeni);
        await gecmisEkle(projeKimligi(), { id: is.id, n, t: Date.now() });
        const keys = yeni.flatMap(anahtarlar);
        if (keys.length) await sahiplen(is.id, keys);
      }
      if (engel) return { ok: false, ...engel, gonderildi: true };
      if (!n) return { ok: false, sebep: "ui_drift", ayrinti: "no sign that Generate took" };
      await uyu(1500);
      const d = yeni.map(karoDurumu);
      if (d.length && d.every((x) => x.durum === "failed")) return { ok: false, sebep: d[0].sebep, ayrinti: d[0].ayrinti, gonderildi: true };
      return { ok: true, n };
    } finally {
      gonderiliyor = false;
    }
  }

  // ---------------------------------------------------------------- download through the tile menu (unverified)
  // Flow's own "Download > 360p / 720p" item: the page fetches the file and saves it; the service worker gives that
  // one download its name (Downloads/flow-kopru/<job>/<job>-<n>.mp4). Before anything, the tile is hovered and its
  // media id read from the <video> that mounts; an id owned by another job, or already downloaded, is skipped.

  async function medyaKimligi(k) {
    const v = await bekleBul(() => { const x = k.querySelector("video"); const src = x && (x.currentSrc || x.src); return src && /^https:/.test(src) ? src : null; }, 5000, 250);
    if (v) {
      const u = v.match(/\/video\/([0-9a-f-]{36})/) || v.match(UUID);
      if (u) return { kimlik: u[1] || u[0], src: v };
      const a = v.match(/\/asb\/([A-Za-z0-9_-]{20,90})/);
      if (a) return { kimlik: "asb:" + a[1], src: v };
    }
    const keys = anahtarlar(k);
    return keys.length ? { kimlik: keys[0], src: v } : null;
  }

  async function karoIndir(id, n, cozunurluk, ad) {
    const b = await isKarolari(id, n);
    if (!b) return { hata: "tiles not on screen" };
    const indirildi = await depoOku("indirildi");
    for (const k of b.karolar) {
      if (karoDurumu(k).durum !== "done") continue;
      await sw({ t: "bagla" });
      k.scrollIntoView({ block: "nearest", behavior: "instant" });
      await uyu(300);
      const r = k.getBoundingClientRect();
      await sw({ t: "uzerine", x: r.left + r.width * rasgele(0.4, 0.6), y: r.top + r.height * rasgele(0.3, 0.5) });
      await uyu(rasgele(500, 900));
      const m = await medyaKimligi(k);
      if (!m) return { hata: "no media id on a finished tile" };
      if (indirildi[m.kimlik]) continue;   // this take is already down (for this job or, by mistake, another)
      const s = await sahiplen(id, [m.kimlik]);
      if (s[m.kimlik] !== id) {
        await olay("a tile of this job shows another job's media: skipped", { id, kimlik: m.kimlik, sahibi: s[m.kimlik] });
        continue;
      }
      const sonuc = await menudenIndir(k, cozunurluk, ad, m);
      if (sonuc.yol) {
        await depoda(async () => { const x = await depoOku("indirildi"); x[m.kimlik] = id; await chrome.storage.local.set({ indirildi: Object.fromEntries(Object.entries(x).slice(-3000)) }); });
        return { ...sonuc, kimlik: m.kimlik, konumsal: b.konumsal };
      }
      return sonuc;
    }
    return { bitti: true };   // nothing of this job is left to download
  }

  // Toasts ("Videonuz indirildi." after each download) and the like
  const BILDIRIM = "mat-snack-bar-container, .mat-mdc-snack-bar-container, [data-sonner-toast], [role=status], [role=alert], [aria-live], [class*=snack], [class*=toast], [class*=Toast]";

  // what covers the button anywhere in the middle band tikla() picks its point from (null: free to click)
  function dugmeUstu(b) {
    const r = b.getBoundingClientRect();
    if (r.width < 1) return null;
    for (const [fx, fy] of [[0.5, 0.5], [0.35, 0.35], [0.65, 0.35], [0.35, 0.65], [0.65, 0.65]]) {
      const ust = A.ustteki(b, r.left + r.width * fx, r.top + r.height * fy);
      if (ust) return ust;
    }
    return null;
  }

  // The tile's "more_vert" button, hovered into view and free to click. Live (Nov 28-29): every take that fell back
  // to the <video> source had its options click land on something else: the sticky header (search, account, grid
  // settings, back arrow) when "nearest" scrolling left the tile at the top, or the "Videonuz indirildi." toast of the
  // previous take at the bottom. So the tile goes to the middle of the view, and a toast is closed or waited out.
  async function secenekDugmesi(k) {
    const son = Date.now() + 25000;
    let kapatildi = false, ust = null;
    for (;;) {
      await sw({ t: "bagla" });
      k.scrollIntoView({ block: "center", behavior: "instant" });
      await uyu(rasgele(300, 500));
      const r = k.getBoundingClientRect();
      await sw({ t: "uzerine", x: r.left + r.width * rasgele(0.4, 0.6), y: r.top + r.height * rasgele(0.3, 0.5) });
      await uyu(rasgele(400, 700));
      const b = ikonlu(IKON.secenek, k, "button")[0];
      ust = b ? dugmeUstu(b) : null;
      if (b && !ust) return b;
      if (Date.now() > son) {
        throw new Hata("download", b ? "the tile options stay covered by " + A.etiket(ust).slice(0, 60) : "no options button on the tile");
      }
      if (ust) {
        let kutu = ust.closest(BILDIRIM);
        if (kutu) { const kr = kutu.getBoundingClientRect(); if (kr.height > 200 || kr.width > innerWidth * 0.8) kutu = null; }   // a live region around the page is no toast
        const kapat = kutu && !kapatildi && ikonlu("close", kutu, "button")[0];
        await olay("tile options covered: waiting", { ust: A.etiket(ust).slice(0, 80), bildirim: !!kutu });
        if (kapat) { kapatildi = true; try { await tikla(kapat, "toast close"); } catch (e) { /* it may go by itself */ } }
      }
      await uyu(rasgele(1200, 2200));
    }
  }

  // Only through Flow's own Download menu: the <video> source on the tile is the player's smaller transcode
  // (Constrained Baseline, about half the bit rate), so it is never taken in its place. A failure goes back to the
  // service worker, which tries this take again (up to three times a take); "indir": "kaynak" is the one way to it.
  async function menudenIndir(k, cozunurluk, ad, m) {
    if (cozunurluk === "kaynak") {
      if (!m.src) return { hata: "no video source on the tile" };
      return await sw({ t: "indirUrl", url: m.src, ad });
    }
    const re = new RegExp("(?<![0-9a-z])" + cozunurluk + "(?![0-9a-z])", "i");
    let son = "";
    for (let deneme = 1; deneme <= 3; deneme++) {
      let istendi = false;   // past the resolution click a retry here could bring a second file down
      try {
        const secenek = await secenekDugmesi(k);
        await tikla(secenek, "tile options", { kesin: true });
        const ind = await bekleBul(() => [...document.querySelectorAll(S.menuOge)].find((e) => gorunur(e) &&
          (ikonlar(e).includes(IKON.indir) || /^(indir|download)\b/i.test(duz(metin(e))))), 4000, 200);
        if (!ind) throw new Hata("download", "no Download item in the tile menu");
        await tikla(ind, "download", { kesin: true });
        const oge = await bekleBul(() => [...document.querySelectorAll(S.menuOge)].find((e) => gorunur(e) && re.test(metin(e)) && !kapali(e)), 5000, 200);
        if (!oge) throw new Hata("download", "no " + cozunurluk + " item in the download menu");
        const h = await sw({ t: "indirBekle", ad });
        if (h && h.hata) throw new Hata("download", h.hata);
        istendi = true;
        await tikla(oge, "download " + cozunurluk);
        const s = await sw({ t: "indirSonuc", ms: cozunurluk === "720p" || cozunurluk === "1080p" ? 300000 : 90000 });
        await kaplamalariKapat();
        if (s && s.yol) return s;
        throw new Hata("download", (s && s.hata) || "no download arrived");
      } catch (e) {
        son = String(e.ayrinti || e.message || e).slice(0, 200);
        try { await kaplamalariKapat(); } catch (x) { /* reported below */ }
        await olay("tile menu download failed", { kimlik: m.kimlik, deneme, hata: son });
        if (istendi) break;
        await uyu(rasgele(1500, 3000));
      }
    }
    return { hata: "download through the tile menu failed: " + son };
  }

  // ---------------------------------------------------------------- one job

  async function izgaraAyari() {
    // once per page load: tile details on (progress on the tile), prompt box cleared on submit (live: both switches)
    if (window.__flowKopruIzgara) return;
    const t = ilk("button[aria-label='Ayarlar'], button[aria-label='Tile grid settings']") ||
      ikonlu(IKON.izgara, document, "button").find((b) => !b.closest("flow-prompt-box, form"));
    if (!t) { await olay("no tile grid settings button"); window.__flowKopruIzgara = true; return; }
    await tikla(t, "tile grid settings");
    const menu = await bekleBul(() => ilk("[role=menu]"), 3000);
    if (menu) {
      for (const ad of ["show-tile-details", "clear-prompt-on-submit"]) {
        const s = menu.querySelector(`button[role=switch][name="${ad}"]`);
        if (s && s.getAttribute("aria-checked") !== "true") { await tikla(s, ad); await uyu(300); }
      }
    }
    await kaplamalariKapat();
    window.__flowKopruIzgara = true;
  }

  async function yeniProje() {
    const kok = document.querySelector("flow-projects-page") || document;
    const b = bul(/new project|yeni proje/i, kok, "button")[0] || ikonlu("add", kok, "button")[0];
    if (!b) throw new Hata("ui_drift", "no New project button");
    await tikla(b, "new project");   // once only: a second press makes a second project
    if (!(await bekleBul(projeKimligi, 20000))) throw new Hata("ui_drift", "the new project did not open");
    await uyu(rasgele(2500, 4500));
  }

  async function gonder(is) {
    if (/\/about\b|\/404\b/.test(location.pathname) || location.hostname !== "flow.google.com")
      return { ok: false, sebep: "dogrulama", ayrinti: "Flow is not signed in or asks to confirm the account: " + location.pathname };
    if (document.visibilityState === "hidden") { await sw({ t: "odak" }); await uyu(800); }
    if (is.kurtarma) {
      // after an "unusual activity" pause: clear Flow's page storage (as VEO Automation's "clear cache" does) and
      // start over in a new project; the same job comes back as the single probe
      try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* storage blocked: go on */ }
      await olay("recovery: Flow page storage cleared, opening a new project", { id: is.id });
      setTimeout(() => location.assign("https://flow.google.com/"), 400);
      return { ok: false, sebep: "geri", ayrinti: "recovery done", veri: { kurtarma_bitti: true } };
    }
    if (is.project && projeKimligi() !== is.project) {
      setTimeout(() => location.assign("https://flow.google.com/project/" + is.project), 300);
      return { ok: false, sebep: "geri", ayrinti: "opening project " + is.project };
    }
    if (!projeKimligi()) await yeniProje();
    await kaplamalariKapat();
    await engelleriKaldir();
    await izgaraAyari();
    if (ilk(S.kredi)) return { ok: false, sebep: "kredi", ayrinti: "Flow shows the not-enough-credits warning" };
    const fiyat = await ayarla(is);
    if (is.max_kredi != null && fiyat != null && fiyat > Number(is.max_kredi))
      return { ok: false, sebep: "price", ayrinti: `Flow asks ${fiyat} credits, the cap is ${is.max_kredi}` };
    await istemiTemizle();
    if (is.mode === "ingredients") await ogeleriEkle(is);
    else if (is.mode === "frames") await kareEkle(is);
    else if (bagliCipler().length) throw new Hata("ui_drift", "a reference is still attached to a text job");
    await uyu(rasgele(2000, 5000));
    await istemYaz(is.prompt);
    await uyu(rasgele(3000, 6000) + (is.prompt.length / 100) * rasgele(600, 1000));   // read it over once
    const cip = duz(metin(ilk(S.ayar)));   // "Video · 360p · 5 sn. crop_9_16 x1"
    if (cip && !(cip.includes(is.res) && new RegExp("\\b" + is.sec + "\\s?(sn|s|sec)", "i").test(cip) &&
        cip.includes("x" + is.count) && cip.includes(IKON[is.aspect])))
      throw new Hata("ui_drift", "settings chip says " + cip);
    await engelleriKaldir();
    if (is.kuru) {   // dry run: everything but Generate, then the prompt box is emptied again
      const ozet = { cip, fiyat, cipler: bagliCipler().length, ciptur: cipOzeti(), istem: duz(editor().innerText).slice(-80) };
      await istemiTemizle();
      return { ok: false, sebep: "kuru", ayrinti: JSON.stringify(ozet) };
    }
    const r = await uret(is, is.sonTarih);
    return Object.assign(r, { fiyat, proje: projeKimligi() });
  }

  window.__flowKopruGonder = async (is) => {
    try { return await gonder(is); }
    catch (e) {
      const sebep = e.sebep || "ui_drift";
      await olay("job failed while entering it", { id: is.id, sebep, hata: String(e.message || e).slice(0, 300) });
      try { await kaplamalariKapat(); } catch (x) { /* nothing more to do */ }
      return { ok: false, sebep, ayrinti: String(e.ayrinti || e.message || e).slice(0, 300) };
    }
  };
  window.__flowKopruTara = tara;

  // after "unusual activity": clear Flow's page storage (what VEO Automation's "Önbelleği Temizle" does) and start a
  // new project from the home page
  window.__flowKopruTemizlik = async () => {
    try {
      try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* storage blocked: go on */ }
      if (!document.querySelector("flow-projects-page")) {
        const ev = ilk("button[aria-label='Ana Sayfa'], button[aria-label='Home']") || ikonlu("home", document, "button")[0];
        if (ev) { await tikla(ev, "home"); await bekleBul(() => document.querySelector("flow-projects-page"), 10000); }
      }
      if (!document.querySelector("flow-projects-page")) {
        setTimeout(() => location.assign("https://flow.google.com/"), 400);
        return { asama: "ana sayfa yukleniyor" };
      }
      await uyu(rasgele(1500, 3000));
      await engelleriKaldir();
      await yeniProje();
      return { bitti: true, proje: projeKimligi() };
    } catch (e) { return { hata: String(e.ayrinti || e.message || e).slice(0, 300) }; }
  };

  // a person's break between submissions: open a finished video, watch it a few seconds, scroll the page a little
  window.__flowKopruMola = async () => {
    const out = {};
    try {
      const p = projeKimligi();
      const bitenler = videoKarolari().filter((k) => karoDurumu(k).durum === "done");
      if (bitenler.length) {
        const k = bitenler[Math.floor(Math.random() * Math.min(bitenler.length, 6))];
        const img = k.querySelector("img") || k;
        await tikla(img, "open a finished video");
        await uyu(rasgele(4000, 9000));
        await tus("Escape");
        await uyu(rasgele(600, 1200));
        if (/\/edit\//.test(location.pathname)) { history.back(); await bekleBul(() => !/\/edit\//.test(location.pathname), 6000, 300); }
        if (p && projeKimligi() !== p || /\/edit\//.test(location.pathname)) {
          setTimeout(() => location.assign("https://flow.google.com/project/" + p), 300);
          return { izlendi: true, geri: "sayfa" };
        }
        out.izlendi = true;
      }
      const g = (document.querySelector(S.karo) || document.body).getBoundingClientRect();
      const x = g.left + 40 + Math.random() * 200, y = Math.min(innerHeight - 200, g.top + 150);
      await sw({ t: "bagla" });
      const adim = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < adim; i++) { await sw({ t: "tekerlek", x, y, dy: rasgele(200, 450) }); await uyu(rasgele(700, 1600)); }
      for (let i = 0; i < adim + 1; i++) { await sw({ t: "tekerlek", x, y, dy: -rasgele(250, 500) }); await uyu(rasgele(400, 900)); }
      out.kaydirildi = adim;
      return out;
    } catch (e) { return { ...out, hata: String(e.ayrinti || e.message || e).slice(0, 300) }; }
  };
  window.__flowKopruIndir = async (m) => {
    try { return await karoIndir(m.id, m.n, m.cozunurluk, m.ad); }
    catch (e) { return { hata: String(e.ayrinti || e.message || e).slice(0, 300) }; }
  };
  // ---------------------------------------------------------------- a Flow character from local photos (live, Nov 28)
  // The project's new-character page (/project/<id>/character) has "Yükle": the portrait goes in through the
  // browser's file chooser and Flow opens the editor at /project/<id>/character/<entity id>. There: the name field,
  // "Ses seçin" (a list of preset voices, then "Karaktere ekle"), the personality box, and a "Gövde oluştur" chip whose
  // panel has its own "Yükle" for the body picture. "Bitti" closes the editor. Nothing is generated: no credits.

  const K = {
    ad: "input.name-input",
    kisilik: "textarea.personality-textarea",
    sesKarti: "button.voice-card-start-btn",
    sesSatiri: "button.asset-item[role=option], [role=listbox] button.asset-item",
    cip: "button.chip-button",
    sesPencere: "mat-dialog-container",
    sesAra: "input.search-input",
    ozelRozet: ".custom-voice-badge",
    kartAd: ".voice-card-name",
    kartAciklama: ".voice-card-description",
    performans: "textarea.performance-input",
    ornek: "textarea.sample-dialogue-input",
    sesAdi: "input.voice-name-input",
    onizleme: "button.voice-audio-card",
  };
  const karakterKimligi = () => (location.pathname.match(/\/character\/([0-9a-f-]{36})/) || [])[1] || null;
  const yukleBtn = () => ikonlu(IKON.yukle, document, "button").filter((b) => !b.closest("flow-prompt-box"));
  const bittiBtn = () => bul(/^(Bitti|Done)$/i, document, "button")[0];

  async function alanaYaz(secici, deger, not) {
    const el = await bekleBul(() => ilk(secici), 8000);
    if (!el) throw new Hata("ui_drift", "no " + not + " field");
    await tikla(el, not);
    await tus("a", 4, ["selectAll"]);
    await tus("Backspace", 0, ["deleteBackward"]);
    await uyu(rasgele(250, 500));
    await sw({ t: "yaz", metin: deger });
    await uyu(rasgele(400, 800));
    await tus("Tab");
    await uyu(rasgele(800, 1300));
    const v = duz(ilk(secici) && ilk(secici).value);
    if (v !== duz(deger)) throw new Hata("ui_drift", `${not} holds "${v.slice(0, 60)}"`);
  }

  async function karakterYukle(dugme, yol, not) {
    const h = await sw({ t: "dosyaHazirla", yollar: [yol] });
    if (h && h.hata) throw new Hata("upload", h.hata);
    await tikla(dugme, not);
    const r = await sw({ t: "dosyaSonuc", ms: 15000 });
    if (!r || !r.ok) throw new Hata("upload", (r && r.hata) || "the file chooser never opened for " + not);
    await uyu(1500);
    await engelleriKaldir();   // the one-time rights dialog would show up here
  }

  // ---- voices. The "Ses seçin" dialog lists Flow's preset voices and the account's custom voices (a settings_2
  // badge, the description is the performance text). Selecting a preset shows "Önizleme", "Örnek diyalog" (120
  // characters) and "Performansı özelleştirin"; once a performance is typed the pane turns into a new custom voice:
  // "Ses adı", the preview card becomes Sync (autorenew), "Sıfırla" and "Yeni ses kaydet". The saved voice comes up
  // at the top of the list, selected, and "Karaktere ekle" puts it on the character (live, Nov 29).
  const sesPenceresi = () => [...document.querySelectorAll(K.sesPencere)].find(gorunur) || null;
  const sesSatirlari = () => [...document.querySelectorAll(K.sesSatiri)].filter(gorunur);
  const satirAdi = (b) => duz(metin(b.querySelector(".asset-title") || b)).replace(/^voice_selection\s+(settings_2\s+)?/, "");
  const satirOzel = (b) => !!b.querySelector(K.ozelRozet);
  const kartAdi = () => { const k = ilk(K.sesKarti); return k ? duz(metin(k.querySelector(K.kartAd) || k)).replace(/^voice_selection\s*/, "") : ""; };
  const kartAciklama = () => { const k = ilk(K.sesKarti); const a = k && k.querySelector(K.kartAciklama); return a ? duz(metin(a)) : ""; };

  async function sesPenceresiAc() {
    if (sesPenceresi()) return sesPenceresi();
    const ac = ilk(K.sesKarti) || bul(/Ses seçin|Select (a )?voice|Choose (a )?voice/i, document, "button")[0];
    if (!ac) throw new Hata("ui_drift", "no voice button");
    await tikla(ac, "voice list");
    const p = await bekleBul(() => sesPenceresi() && sesSatirlari().length && sesPenceresi(), 8000, 300);
    if (!p) throw new Hata("ui_drift", "the voice dialog did not open");
    await uyu(rasgele(500, 900));
    return p;
  }

  async function sesPenceresiKapat() {
    const p = sesPenceresi();
    if (!p) return;
    const k = p.querySelector('button[aria-label="Kapat"], button[aria-label="Close"]');
    if (k) await tikla(k, "close voices"); else await tus("Escape");
    await bekleBul(() => !sesPenceresi(), 5000, 250);
  }

  // a row by its title; ozel true/false: only custom / only preset voices. The (virtual) list is scrolled, never
  // searched: typing in its search box and pressing Tab, or clicking a row of the filtered list, puts that voice on the
  // character at once and closes the dialog (live, Nov 29); a row clicked in the full list is only selected
  async function sesSatiriBul(ad, ozel) {
    const uy = (b) => satirAdi(b).toLowerCase() === ad.toLowerCase() && (ozel === undefined || satirOzel(b) === ozel);
    const vp = (sesPenceresi() || document).querySelector("cdk-virtual-scroll-viewport");
    let s = sesSatirlari().find(uy);
    if (s || !vp) return s || null;
    vp.scrollTop = 0;
    await uyu(400);
    for (let i = 0; i < 40 && !s; i++) {
      s = sesSatirlari().find(uy);
      if (s || vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 2) break;
      vp.scrollTop += Math.max(100, vp.clientHeight * 0.7);
      await uyu(350);
    }
    s = s || sesSatirlari().find(uy);
    if (s) { s.scrollIntoView({ block: "center", behavior: "instant" }); await uyu(300); }
    return s || null;
  }

  async function karaktereEkle(ad) {
    if (!sesPenceresi() && kartAdi().toLowerCase() === ad.toLowerCase()) return;   // the click on the row already put it on
    const ekle = await bekleBul(() => bul(/^(Karaktere ekle|Add to character)$/i, document, "button")[0], 8000, 300);
    if (!ekle) throw new Hata("ui_drift", "no Add to character button");
    await tikla(ekle, "add voice");
    if (!(await bekleBul(() => !sesPenceresi() && kartAdi().toLowerCase() === ad.toLowerCase(), 10000, 300)))
      throw new Hata("ui_drift", "the voice card does not show " + ad + " (it shows \"" + kartAdi() + "\")");
  }

  // a preset or an already saved custom voice, by name
  async function sesSec(ses) {
    if (kartAdi().toLowerCase() === ses.toLowerCase()) return { ses };
    await sesPenceresiAc();
    const s = await sesSatiriBul(ses);
    if (!s) throw new Hata("ui_drift", "voice " + ses + " is not in the list");
    // a click on the highlighted row closes the dialog with that voice on the character; any other row is only selected
    if (!s.classList.contains("asset-item-active")) { await tikla(s, "voice " + ses); await uyu(rasgele(700, 1200)); }
    await karaktereEkle(ses);
    return { ses };
  }

  // the preview the Sync button made (a blob in the page), saved through the browser's download: named by the
  // service worker (Downloads/flow-kopru/ses/...)
  async function onizlemeIndir(ad) {
    const au = (sesPenceresi() || document).querySelector("audio[src]");
    if (!au || !/^blob:/.test(au.src)) return { onizlemeHata: "no preview audio in the voice pane" };
    let tur = "";
    try { tur = (await (await fetch(au.src)).blob()).type || ""; } catch (e) { tur = ""; }
    const uz = /wav/i.test(tur) ? ".wav" : /mpeg|mp3/i.test(tur) ? ".mp3" : /ogg|opus/i.test(tur) ? ".ogg"
      : /mp4|aac|m4a/i.test(tur) ? ".m4a" : /webm/i.test(tur) ? ".webm" : ".wav";
    const h = await sw({ t: "indirBekle", ad: ad + uz });
    if (h && h.hata) return { onizlemeHata: h.hata, onizlemeTur: tur };
    const a = document.createElement("a");
    a.href = au.src; a.download = "onizleme" + uz; a.style.display = "none";
    document.body.appendChild(a); a.click(); a.remove();
    const s = await sw({ t: "indirSonuc", ms: 30000 });
    return s && s.yol ? { onizleme: s.yol, onizlemeTur: tur } : { onizlemeHata: (s && s.hata) || "the preview did not download", onizlemeTur: tur };
  }

  // a new custom voice: base preset, performance, optional sample line, name, Sync, save, put on the character
  async function ozelSesKur(o) {
    await sesPenceresiAc();
    if (await sesSatiriBul(o.ad, true)) throw new Hata("ui_drift", `a custom voice named "${o.ad}" already exists: give it with --ses "${o.ad}" or pick another name`);
    const taban = await sesSatiriBul(o.taban, false);
    if (!taban) throw new Hata("ui_drift", "base voice " + o.taban + " is not in the list");
    await tikla(taban, "base voice " + o.taban);
    if (!(await bekleBul(() => { const a = sesSatirlari().find((b) => b.classList.contains("asset-item-active")); return a && satirAdi(a).toLowerCase() === o.taban.toLowerCase(); }, 5000, 250)))
      throw new Hata("ui_drift", "the base voice did not get selected");
    await uyu(rasgele(600, 1100));
    await alanaYaz(K.performans, o.tarif, "voice performance");
    if (o.ornek) { await uyu(rasgele(400, 800)); await alanaYaz(K.ornek, o.ornek, "sample dialogue"); }
    const adAlani = await bekleBul(() => ilk(K.sesAdi), 6000, 300);
    if (!adAlani) throw new Hata("ui_drift", "no voice name field after the performance");
    await uyu(rasgele(400, 800));
    await alanaYaz(K.sesAdi, o.ad, "voice name");
    // Sync: the preview card (autorenew) makes an 8-second sample of the new voice
    const kart = () => (sesPenceresi() || document).querySelector(K.onizleme);
    const sesKaynagi = () => { const au = (sesPenceresi() || document).querySelector("audio[src]"); return au ? au.src : ""; };
    const once = sesKaynagi();
    if (!kart()) throw new Hata("ui_drift", "no preview card");
    await tikla(kart(), "sync preview");
    const hazir = await bekleBul(() => { const s = sesKaynagi(); return s && s !== once && kart() && ikonlar(kart()).includes("play_arrow") ? s : null; }, 90000, 1000);
    if (!hazir) throw new Hata("ui_drift", "the preview did not come back from Sync in 90 s");
    const out = {};
    if (o.onizleme) Object.assign(out, await onizlemeIndir(o.onizleme));
    await uyu(rasgele(800, 1400));
    const kaydet = bul(/(Yeni ses kaydet|Save new voice)$/i, sesPenceresi() || document, "button")[0];
    if (!kaydet) throw new Hata("ui_drift", "no Save new voice button");
    await tikla(kaydet, "save new voice");
    const yeni = await bekleBul(() => sesSatirlari().find((b) => satirOzel(b) && satirAdi(b).toLowerCase() === o.ad.toLowerCase()), 20000, 500);
    if (!yeni) throw new Hata("ui_drift", "the new voice did not show up in the list");
    if (!yeni.classList.contains("asset-item-active")) { await tikla(yeni, "voice " + o.ad); await uyu(800); }
    const alan = (sesPenceresi() || document).querySelector(K.performans);
    out.sesKimlik = ((alan && alan.id) || "").replace(/-performance$/, "") || null;
    await uyu(rasgele(500, 900));
    await karaktereEkle(o.ad);
    return { ses: o.ad, ...out };
  }

  const sesAyarla = async (m) => (m.ozelSes ? await ozelSesKur(m.ozelSes) : m.ses ? await sesSec(m.ses) : {});

  // what the open character editor holds; with ayrinti, the voice's details from the dialog (read only, then closed)
  const karakterOku = () => ({ kimlik: karakterKimligi(), proje: projeKimligi(), ad: (ilk(K.ad) || {}).value || "",
    ses: kartAdi(), sesAciklama: kartAciklama(), kisilik: duz((ilk(K.kisilik) || {}).value || ""),
    slotlar: [...document.querySelectorAll(K.cip)].filter(gorunur).map((c) => duz(metin(c)) + (c.querySelector("img") ? " [img]" : "")) });

  async function sesAyrintisi() {
    const ad = kartAdi();
    if (!ad || /^(Ses seçin|Select (a )?voice)$/i.test(ad)) return { sesOzel: false };
    await sesPenceresiAc();
    try {   // the row of the character's voice (the dialog's highlighted row is only the last one picked)
      const a = await sesSatiriBul(ad);
      if (!a) return { sesOzel: null };
      if (!satirOzel(a)) return { sesOzel: false };
      const aciklama = duz(metin(a.querySelector(".asset-description") || document.createElement("i")));
      // a row other than the highlighted one is only selected (the character keeps its voice until "Karaktere ekle");
      // a click on the highlighted row would close the dialog, so that one is read as it is
      if (!a.classList.contains("asset-item-active")) await tikla(a, "voice " + ad);
      await bekleBul(() => a.classList.contains("asset-item-active") && (sesPenceresi() || document).querySelector(K.performans), 5000, 250);
      await uyu(500);
      const p = sesPenceresi() || document;
      const deger = (sec) => duz((p.querySelector(sec) || {}).value || "");
      const alan = p.querySelector(K.performans);
      return { sesOzel: true, sesKimlik: ((alan && alan.id) || "").replace(/-performance$/, "") || null,
        sesTarif: deger(K.performans) || aciklama, sesOrnek: deger(K.ornek) };
    } finally { await sesPenceresiKapat(); }
  }

  async function karakterKur(m) {
    if (m.oku) return { ok: true, ...karakterOku(), ...(await sesAyrintisi()) };
    if (m.kimlik) {   // an existing character: only its voice changes
      if (!location.pathname.includes("/character/" + m.kimlik)) throw new Hata("ui_drift", "not in the character's editor: " + location.pathname);
      await kaplamalariKapat();
      await engelleriKaldir();
      if (!(await bekleBul(() => ilk(K.ad) && ilk(K.sesKarti), 15000, 400))) throw new Hata("ui_drift", "the character editor did not load");
      await uyu(rasgele(1200, 2200));
      const once = karakterOku();
      const r = await sesAyarla(m);
      await uyu(rasgele(1200, 2000));
      const sonra = karakterOku();
      for (const a of ["ad", "kisilik"]) if (once[a] !== sonra[a]) throw new Hata("ui_drift", `the ${a} changed: "${once[a]}" -> "${sonra[a]}"`);
      if (JSON.stringify(once.slotlar) !== JSON.stringify(sonra.slotlar)) throw new Hata("ui_drift", "the picture slots changed");
      const b = await bekleBul(bittiBtn, 5000, 300);
      if (!b) throw new Hata("ui_drift", "no Done button");
      await tikla(b, "done");
      await bekleBul(() => !karakterKimligi(), 15000, 500);
      return { ok: true, ...sonra, kimlik: m.kimlik, onceki: { ses: once.ses, sesAciklama: once.sesAciklama }, ...r };
    }
    if (!/\/project\/[0-9a-f-]{36}\/character\/?$/.test(location.pathname))
      throw new Hata("ui_drift", "not on the new-character page: " + location.pathname);
    await kaplamalariKapat();
    await engelleriKaldir();
    // 1. the portrait, which creates the entity
    const yukle = await bekleBul(() => yukleBtn()[0], 15000, 400);
    if (!yukle) throw new Hata("ui_drift", "no Upload button on the new-character page");
    await uyu(rasgele(1500, 3000));
    await karakterYukle(yukle, m.foto, "upload portrait");
    if (!(await bekleBul(() => karakterKimligi() && ilk(K.ad), 60000, 500)))
      throw new Hata("upload", "the character editor did not open after the portrait upload");
    const kimlik = karakterKimligi();
    await olay("character created from the portrait", { kimlik, ad: m.ad });
    await uyu(rasgele(1500, 2500));
    // 2. name, voice, personality
    await alanaYaz(K.ad, m.ad, "name");
    let sr = {};
    if (m.ses || m.ozelSes) { await uyu(rasgele(800, 1500)); sr = await sesAyarla(m); }
    if (m.kisilik) { await uyu(rasgele(800, 1500)); await alanaYaz(K.kisilik, m.kisilik, "personality"); }
    // 3. the body picture through the body chip's own Upload
    if (m.govde) {
      const govdeCip = () => [...document.querySelectorAll(K.cip)].find((c) => gorunur(c) && (ikonlar(c).includes("accessibility_new") || /Gövde|Body/i.test(metin(c))));
      const c = await bekleBul(govdeCip, 6000, 300);
      if (!c) throw new Hata("ui_drift", "no body chip");
      await tikla(c, "body chip");
      const y = await bekleBul(() => yukleBtn()[0], 8000, 300);
      if (!y) throw new Hata("ui_drift", "no Upload button for the body");
      await uyu(rasgele(800, 1500));
      await karakterYukle(y, m.govde, "upload body");
      const ikiResim = () => [...document.querySelectorAll(K.cip)].filter((x) => gorunur(x) && x.querySelector("img.slot-thumbnail, img")).length >= 2;
      if (!(await bekleBul(ikiResim, 60000, 1000))) throw new Hata("upload", "the body picture did not land on the character");
    }
    await uyu(rasgele(1500, 2500));
    const once = karakterOku();
    if (once.ad !== m.ad) throw new Hata("ui_drift", `the name field says "${once.ad}"`);
    // 4. close the editor; Flow keeps the entity in the project
    const b = await bekleBul(bittiBtn, 5000, 300);
    if (!b) throw new Hata("ui_drift", "no Done button");
    await tikla(b, "done");
    await bekleBul(() => !karakterKimligi(), 15000, 500);
    return { ok: true, ...once, kimlik, ...sr };
  }

  window.__flowKopruKarakter = async (m) => {
    try { return await karakterKur(m); }
    catch (e) {
      await olay("character setup failed", { ad: m.ad, sebep: e.sebep || "ui_drift", hata: String(e.message || e).slice(0, 300) });
      return { ok: false, sebep: e.sebep || "ui_drift", ayrinti: String(e.ayrinti || e.message || e).slice(0, 300),
        kimlik: karakterKimligi(), url: location.pathname };
    }
  };

  window.__flowKopruHazir = () => document.readyState === "complete" && (!!editor() || !projeKimligi());
  // the project grid's scroller (a cdk virtual scroller; else the tallest overflowing ancestor of a tile)
  const izgaraKaydirici = () => {
    const v = document.querySelector("div.cdk-virtual-scrollable");
    if (v) return v;
    let best = document.scrollingElement;
    for (let el = videoKarolari()[0]; el; el = el.parentElement)
      if (el.scrollHeight > el.clientHeight + 4 && el.scrollHeight > best.scrollHeight) best = el;
    return best;
  };
  window.__flowKopruAdim = async (ad, m) => {   // development steps for `flowq dene --adim`
    if (ad === "uzerine") {
      const el = [...document.querySelectorAll(m.secici)].filter(gorunur)[Number(m.sira || 0)];
      const r = el.getBoundingClientRect();
      await sw({ t: "bagla" });
      await sw({ t: "uzerine", x: r.left + r.width / 2, y: r.top + r.height / 2 });
    } else if (ad === "yaz") await istemYaz(m.deger || "test");
    else if (ad === "temizle") await istemiTemizle();
    else if (ad === "ayarla") return await ayarla(JSON.parse(m.deger));
    else if (ad === "fiyat") return fiyatOku();
    else if (ad === "git") { setTimeout(() => location.assign(m.deger), 300); return { gidiyor: m.deger }; }
    else if (ad === "dosya") {   // give a file to the chooser that a real click on m.secici (or ikon:<ligature>) opens
      const el = (m.secici.startsWith("ikon:") ? ikonlu(m.secici.slice(5), document, "button") : [...document.querySelectorAll(m.secici)].filter(gorunur))[Number(m.sira || 0)];
      if (!el) return { hata: "nothing matches " + m.secici };
      const h = await sw({ t: "dosyaHazirla", yollar: [m.deger] });
      if (h && h.hata) return h;
      await tikla(el, "upload");
      return await sw({ t: "dosyaSonuc", ms: 15000 });
    }
    else if (ad === "alan") {   // a form field: click it, replace its text, Tab to commit
      const el = [...document.querySelectorAll(m.secici)].filter(gorunur)[Number(m.sira || 0)];
      if (!el) return { hata: "nothing matches " + m.secici };
      await tikla(el, "field");
      await tus("a", 4, ["selectAll"]);
      await tus("Backspace", 0, ["deleteBackward"]);
      await sw({ t: "yaz", metin: m.deger });
      await uyu(400);
      await tus("Tab");
      await uyu(800);
      return { deger: (el.value !== undefined ? el.value : metin(el)).slice(0, 200), url: location.href };
    }
    else if (ad === "ogeyukle") {   // development: Ingredients settings, clear, open the picker, upload one file
      await ayarla({ mode: "ingredients", aspect: "9:16", model: "omni-1.2-flash", res: "360p", sec: 5, count: 1 });
      await istemiTemizle();
      const b = ilk(S.ekle);
      await tikla(b, "add ingredients");
      await bekleBul(seciciAcik, 8000);
      const n = await secicidenYukle([m.deger], async () => {});
      return { alinan: n, cip: bagliCipler().length, seciciAcik: seciciAcik() };
    }
    else if (ad === "satir") {
      const rows = [...document.querySelectorAll(S.ogeListesi)];
      return { sayi: rows.length, ilk: rows.slice(0, 3).map((b) => ({ m: duz(metin(b)), g: gorunur(b), img: !!b.querySelector("img"), d: b.disabled })),
        bulunan: !!ogeSatiri(m.deger), dialog: [...document.querySelectorAll("[role=dialog]")].filter(gorunur).map((d) => d.className.slice(0, 60)) };
    }
    else if (ad === "cipler") return { kutular: document.querySelectorAll("flow-prompt-box").length,
      hepsi: document.querySelectorAll(S.cip).length, bagli: bagliCipler().length, hazir: bagliCipler().map(cipHazir),
      bos: document.querySelectorAll(S.kareYeri + " " + S.bosCip).length, temizle: !!ilk(S.temizle), seciciAcik: seciciAcik() };
    else if (ad === "karoBul") {   // development: find a finished take of an earlier job in the project grid
      // deger {is, kimlik, sira, basa}: the tile whose keys hold the media id, or whose <video> source does on hover,
      // or else the sira-th tile (grid order, the order takes were downloaded in) of the tiles owned by the job.
      // Scrolls down for up to ~40 s; call again to go on. The tile is kept for karoIndir.
      const h = JSON.parse(m.deger);
      const s = await depoOku("sahip");
      await sw({ t: "bagla" });
      // the grid sits in a virtual scroller (div.cdk-virtual-scrollable): only the tiles near the view are in the page
      const kap = izgaraKaydirici();
      if (h.basa) { kap.scrollTop = 0; await uyu(1200); }
      if (h.slot) {   // a slot from karoTara: scroll there and keep the tile at that place
        const [sy, sx] = h.slot.split(":").map(Number);
        kap.scrollTop = Math.max(0, sy - 200);
        await uyu(1500);
        const k = videoKarolari().find((x) => { const r = x.getBoundingClientRect();
          return Math.abs(Math.round(r.top + kap.scrollTop) - sy) <= 3 && Math.abs(Math.round(r.left) - sx) <= 3; });
        if (!k) return { bulundu: false, slot: h.slot, top: kap.scrollTop };
        window.__flowKopruBulunan = k;
        return { bulundu: true, yol: "slot", durum: karoDurumu(k).durum, anahtarlar: anahtarlar(k).slice(0, 2) };
      }
      const son = Date.now() + 40000;
      let tur = 0;
      while (Date.now() < son) {
        tur++;
        const hepsi = videoKarolari();
        const benim = hepsi.filter((x) => { const a = anahtarlar(x); return a.includes(h.kimlik) || a.some((y) => s[y] === h.is); });
        if (benim.length) {
          let k = benim.find((x) => anahtarlar(x).includes(h.kimlik)), yol = "anahtar";
          if (!k) for (const x of benim) {
            if (karoDurumu(x).durum !== "done") continue;
            x.scrollIntoView({ block: "center", behavior: "instant" });
            await uyu(400);
            const r = x.getBoundingClientRect();
            await sw({ t: "uzerine", x: r.left + r.width / 2, y: r.top + r.height / 2 });
            await uyu(800);
            const mk = await medyaKimligi(x);
            if (mk && mk.kimlik === h.kimlik) { k = x; yol = "kaynak"; break; }
          }
          if (!k && benim.length > (h.sira || 0)) { k = benim[h.sira || 0]; yol = "sira"; }
          if (k) {
            window.__flowKopruBulunan = k;
            k.scrollIntoView({ block: "center", behavior: "instant" });
            return { bulundu: true, yol, adaylar: benim.length, tur, sira: hepsi.indexOf(k), anahtarlar: anahtarlar(k).slice(0, 4) };
          }
        }
        if (kap.scrollTop + kap.clientHeight >= kap.scrollHeight - 4) return { bulundu: false, son: true, tur, karo: hepsi.length, top: kap.scrollTop };
        // the wheel over the middle of the grid (the bottom of the page is Flow's prompt box, which does not scroll it)
        const once = kap.scrollTop;
        await sw({ t: "tekerlek", x: innerWidth / 2, y: innerHeight * 0.45, dy: 600 });
        await uyu(900);
        if (kap.scrollTop === once) { kap.scrollTop = once + kap.clientHeight * 0.6; await uyu(900); }
      }
      return { bulundu: false, son: false, tur, karo: videoKarolari().length, top: kap.scrollTop };
    }
    else if (ad === "karoTara") {   // development: walk the whole grid; per tile its slot (y:x in the scroller), state
      // and an 8x8 grey signature of its picture, to match takes whose media keys have changed since (they do)
      const kap = izgaraKaydirici();
      kap.scrollTop = 0;
      await uyu(1500);
      const gor = new Map();
      const cv = document.createElement("canvas"); cv.width = 8; cv.height = 8;
      const cx = cv.getContext("2d", { willReadFrequently: true });
      const imzaAl = (k) => {
        const img = k.querySelector("img");
        if (!img || !img.complete || !img.naturalWidth) return null;
        try {
          cx.drawImage(img, 0, 0, 8, 8);
          const d = cx.getImageData(0, 0, 8, 8).data, out = [];
          for (let i = 0; i < d.length; i += 4) out.push(Math.round((d[i] + d[i + 1] + d[i + 2]) / 3));
          return out;
        } catch (e) { return "taint"; }
      };
      for (let tur = 0; tur < 120; tur++) {
        for (const k of videoKarolari()) {
          const r = k.getBoundingClientRect();
          const y = Math.round(r.top + kap.scrollTop), x = Math.round(r.left), slot = y + ":" + x;
          const eski = gor.get(slot);
          if (eski && eski.imza) continue;
          gor.set(slot, { slot, d: karoDurumu(k).durum, imza: imzaAl(k) });
        }
        if (kap.scrollTop + kap.clientHeight >= kap.scrollHeight - 4) break;
        kap.scrollTop += kap.clientHeight * 0.5;
        await uyu(1100);
      }
      window.__flowKopruTara = [...gor.values()];
      return { sayi: gor.size, karolar: [...gor.values()].sort((a, b) => parseInt(a.slot) - parseInt(b.slot) || parseInt(a.slot.split(":")[1]) - parseInt(b.slot.split(":")[1])) };
    }
    else if (ad === "karoListe") {   // development: the grid as the page has it now (owners from the sahip map)
      const s = await depoOku("sahip");
      const hepsi = videoKarolari();
      const kaydir = [];
      for (let el = hepsi[0]; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 4)
        kaydir.push({ tag: el.tagName, c: String(el.className).slice(0, 40), top: el.scrollTop, h: el.scrollHeight, ch: el.clientHeight });
      const is = m.deger || "";
      return { karo: hepsi.length, kaydir, pencere: [scrollY, document.documentElement.scrollHeight, innerHeight],
        hedefAnahtar: Object.entries(s).filter(([, v]) => v === is).map(([k]) => k.slice(0, 30)).slice(0, 8),
        sahipSayisi: Object.keys(s).length,
        karolar: hepsi.map((k, i) => ({ i, d: karoDurumu(k).durum, y: Math.round(k.getBoundingClientRect().top),
          sahip: [...new Set(anahtarlar(k).map((a) => s[a]).filter(Boolean))].join(","), a: anahtarlar(k).length,
          ilk: (anahtarlar(k)[0] || "").slice(0, 24) })) };
    }
    else if (ad === "karoIndir") {   // development: the tile karoBul kept, through Flow's Download menu only
      const h = JSON.parse(m.deger);   // {kimlik, cozunurluk, ad}; never the <video> source (a smaller transcode)
      const k = window.__flowKopruBulunan;
      if (!k || !k.isConnected) return { hata: "no tile kept (karoBul first)" };
      await sw({ t: "bagla" });
      k.scrollIntoView({ block: "center", behavior: "instant" });
      await uyu(500);
      const r = k.getBoundingClientRect();
      await sw({ t: "uzerine", x: r.left + r.width / 2, y: r.top + r.height / 2 });
      await uyu(900);
      const mk = await medyaKimligi(k);
      const sonuc = await menudenIndir(k, h.cozunurluk || "720p", h.ad, { kimlik: mk && mk.kimlik, src: null });
      return { ...sonuc, kimlik: mk && mk.kimlik };
    }
    else if (ad === "menu") {   // open a finished tile's menu and its Download submenu, read them, close (no click)
      const k = videoKarolari().find((x) => karoDurumu(x).durum === "done");
      const r = k.getBoundingClientRect();
      await sw({ t: "bagla" });
      await sw({ t: "uzerine", x: r.left + r.width / 2, y: r.top + r.height / 2 });
      await uyu(900);
      const m = await medyaKimligi(k);
      const secenek = ikonlu(IKON.secenek, k, "button")[0];
      const out = { kimlik: m, anahtarlar: anahtarlar(k), secenek: !!secenek };
      if (secenek) {
        await tikla(secenek, "tile options");
        await uyu(700);
        out.menu = [...document.querySelectorAll(S.menuOge)].filter(gorunur).map((e) => duz(metin(e)));
        const ind = [...document.querySelectorAll(S.menuOge)].find((e) => gorunur(e) && (ikonlar(e).includes(IKON.indir) || /^(indir|download)\b/i.test(duz(metin(e)))));
        if (ind) { await tikla(ind, "download"); await uyu(900); out.alt = [...document.querySelectorAll(S.menuOge)].filter(gorunur).map((e) => duz(metin(e)) + (kapali(e) ? " [disabled]" : "")); }
        await kaplamalariKapat();
      }
      window.__flowKopruSon = out;
    }
  };
})();
