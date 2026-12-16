// flow-kopru service worker: the clock and the hands.
// It takes jobs from the local flowq service, asks the content script (icerik.js) to enter them in the Flow tab,
// watches the jobs in flight, downloads every finished take and reports to the service. Clicks and typing go to the
// tab as real input events through chrome.debugger's Input domain only (no Runtime/Page/Network domains): Flow's own
// page makes its requests and its reCAPTCHA tokens; this extension never calls Flow's RPCs.

const OTHERS = { lnadnaegfljibehcgclljdefggflfpkn: "VEO Automation" };   // extensions that drive the same page
const OTHER_NAMES = /flow ?kit|veo automation/i;
let AYAR = null;
let calisiyor = false;
let gonderimde = false;
let mesgul = 0;   // UI work in progress (entering a job or downloading a take)

// One UI action at a time in the Flow tab: entering a job and downloading a take both click and hover there.
let kilitZinciri = Promise.resolve();
function arayuzde(fn) {
  const p = kilitZinciri.then(async () => { mesgul++; try { return await fn(); } finally { mesgul--; } });
  kilitZinciri = p.catch(() => {});
  return p;
}

const uyu = (ms) => new Promise((r) => setTimeout(r, ms));

async function ayar() {
  if (!AYAR) AYAR = await (await fetch(chrome.runtime.getURL("ayar.json"))).json();
  return AYAR;
}

async function api(yol, govde) {
  const a = await ayar();
  const r = await fetch(`http://127.0.0.1:${a.port}${yol}`, {
    method: govde === undefined ? "GET" : "POST",
    headers: { "X-Flowq-Anahtar": a.anahtar, "Content-Type": "application/json" },
    body: govde === undefined ? undefined : JSON.stringify(govde),
  });
  const tur = r.headers.get("Content-Type") || "";
  if (!tur.includes("json")) return { ok: r.ok, blob: await r.blob(), tur };
  return await r.json();
}

async function olay(mesaj, veri = {}) {
  try { await api("/api/olay", { mesaj, ...veri }); } catch (e) { /* service down: nothing to tell */ }
}

// ------------------------------------------------------------------ other Flow extensions stay off

async function digerleriniKapat() {
  const kapatilan = [];
  for (const e of await chrome.management.getAll()) {
    if (e.id === chrome.runtime.id || !e.enabled || e.type !== "extension") continue;
    if (OTHERS[e.id] || OTHER_NAMES.test(e.name)) {
      try { await chrome.management.setEnabled(e.id, false); kapatilan.push(e.name); }
      catch (err) { await olay("could not disable " + e.name, { hata: String(err) }); }
    }
  }
  if (kapatilan.length) {
    await olay("disabled other Flow extensions", { kapatilan });
    for (const t of await chrome.tabs.query({ url: "https://flow.google.com/*" })) chrome.tabs.reload(t.id);
  }
  return kapatilan;
}

// ------------------------------------------------------------------ real input through chrome.debugger

const bagli = new Map();   // tabId -> last use (ms)

async function bagla(tabId) {
  if (!bagli.has(tabId)) {
    try { await chrome.debugger.attach({ tabId }, "1.3"); }
    catch (e) { if (!String(e).includes("already attached")) throw e; }
    await uyu(700);   // the "started debugging" bar moves the page down: let it settle before anyone measures
  }
  bagli.set(tabId, Date.now());
}

async function cdp(tabId, method, params) {
  await bagla(tabId);
  return await chrome.debugger.sendCommand({ tabId }, method, params);
}

async function tikla(tabId, x, y) {
  // a short human-like approach, press and release; coordinates are CSS pixels of the viewport
  const sx = x + (Math.random() * 40 - 20), sy = y + (Math.random() * 30 + 10);
  for (let i = 1; i <= 4; i++) {
    await cdp(tabId, "Input.dispatchMouseEvent",
      { type: "mouseMoved", x: sx + ((x - sx) * i) / 4, y: sy + ((y - sy) * i) / 4, button: "none" });
    await uyu(25 + Math.random() * 40);
  }
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await uyu(60 + Math.random() * 90);
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
}

const TUSLAR = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Backspace: { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 },
  a: { key: "a", code: "KeyA", windowsVirtualKeyCode: 65 },
};

async function tus(tabId, ad, modifiers = 0, commands) {
  // modifiers: 1 Alt, 2 Ctrl, 4 Meta (Cmd), 8 Shift; on macOS editing shortcuts need their command (e.g. selectAll)
  const t = TUSLAR[ad];
  if (!t) throw new Error("unknown key " + ad);
  const down = { type: t.text && !modifiers ? "keyDown" : "rawKeyDown", modifiers, ...t };
  if (modifiers) delete down.text;
  if (commands) down.commands = commands;
  await cdp(tabId, "Input.dispatchKeyEvent", down);
  await uyu(30 + Math.random() * 50);
  await cdp(tabId, "Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: t.key, code: t.code,
    windowsVirtualKeyCode: t.windowsVirtualKeyCode });
}

async function yaz(tabId, metin) {
  // word by word, 40-140 ms a word, now and then a short stop
  const bas = (metin.match(/^\s+/) || [""])[0];
  if (bas) await cdp(tabId, "Input.insertText", { text: bas });
  for (const k of metin.slice(bas.length).match(/\S+\s*/g) || []) {
    await cdp(tabId, "Input.insertText", { text: k });
    await uyu(40 + Math.random() * 100);
    if (Math.random() < 0.08) await uyu(300 + Math.random() * 700);
  }
}

async function cozulmeyiDenetle() {
  // let go of the debugger when nothing used it for a minute (the warning bar goes away)
  for (const [tabId, t] of bagli) {
    if (Date.now() - t > 60000 && !gonderimde && !mesgul) {
      try { await chrome.debugger.detach({ tabId }); } catch (e) { /* tab gone */ }
      bagli.delete(tabId);
    }
  }
}
chrome.debugger.onDetach.addListener((src) => bagli.delete(src.tabId));

// ------------------------------------------------------------------ the file chooser, answered like a person picking files
// Flow has no <input type=file> in the page: its "upload" button opens the browser's chooser. While a job uploads,
// the chooser is intercepted for that tab and given the job's files (paths on this Mac); the page then gets a normal
// change event from the browser.

const dosyaBekleyen = new Map();   // tabId -> {yollar, sonuc, bitti}

async function dosyaHazirla(tabId, yollar) {
  await bagla(tabId);
  await chrome.debugger.sendCommand({ tabId }, "Page.enable");
  await chrome.debugger.sendCommand({ tabId }, "Page.setInterceptFileChooserDialog", { enabled: true });
  const k = { yollar, sonuc: null };
  k.bitti = new Promise((r) => { k.coz = r; });
  dosyaBekleyen.set(tabId, k);
  return { ok: true };
}

async function dosyaBirak(tabId) {
  try { await chrome.debugger.sendCommand({ tabId }, "Page.setInterceptFileChooserDialog", { enabled: false }); } catch (e) { /* detached */ }
  try { await chrome.debugger.sendCommand({ tabId }, "Page.disable"); } catch (e) { /* detached */ }
}

async function dosyaSonuc(tabId, ms) {
  const k = dosyaBekleyen.get(tabId);
  if (!k) return { hata: "no upload armed" };
  const r = await Promise.race([k.bitti, uyu(ms).then(() => ({ hata: "the file chooser did not open in " + ms / 1000 + " s" }))]);
  dosyaBekleyen.delete(tabId);
  await dosyaBirak(tabId);
  return r;
}

chrome.debugger.onEvent.addListener(async (src, method, params) => {
  if (method !== "Page.fileChooserOpened") return;
  const k = dosyaBekleyen.get(src.tabId);
  if (!k) { await dosyaBirak(src.tabId); return; }
  try {
    const yollar = params.mode === "selectSingle" ? k.yollar.slice(0, 1) : k.yollar;
    await chrome.debugger.sendCommand(src, "DOM.setFileInputFiles", { files: yollar, backendNodeId: params.backendNodeId });
    k.coz({ ok: true, sayi: yollar.length, mod: params.mode });
  } catch (e) { k.coz({ hata: "setting the files failed: " + e }); }
});

// ------------------------------------------------------------------ Flow's own download, named for the job
// Only a download that starts within the armed window, not made by an extension, from Flow or its content hosts,
// gets our name; every other download keeps its own.

let indirBekleyen = null;   // {ad, t, id}
const FLOW_INDIRME = /^(blob:https:\/\/flow\.google\.com\/|https:\/\/(flow\.google\.com|flow-content\.google|[a-z0-9.-]*googleusercontent\.com|[a-z0-9.-]*googlevideo\.com)\/)/;

// Our own chrome.downloads.download (the video-source fallback in indir()): once any onDeterminingFilename listener
// exists, Chrome no longer applies the filename given to download() unless a listener suggests it, and an empty
// suggest() leaves the name taken from the URL ("videoplayback.mp4", Nov 28). So the listener hands that name back.
const kendiIndirme = new Map();   // url -> file name asked for

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (item.byExtensionId === chrome.runtime.id) {
    const ad = kendiIndirme.get(item.url) || kendiIndirme.get(item.finalUrl) ||
      (kendiIndirme.size === 1 ? [...kendiIndirme.values()][0] : null);
    if (ad) { suggest({ filename: ad, conflictAction: "uniquify" }); return; }
    suggest();
    return;
  }
  const b = indirBekleyen;
  const flowdan = FLOW_INDIRME.test(item.finalUrl || item.url || "") || /^https:\/\/flow\.google\.com\//.test(item.referrer || "") ||
    /^(video|audio)\//.test(item.mime || "");
  if (b && !b.id && !item.byExtensionId && Date.now() - b.t < 10 * 60000 && flowdan) {
    b.id = item.id;
    // the browser's own extension wins (a voice preview may come as .wav or .mp3); else the one asked for
    const kendi = (b.ad.match(/\.[a-z0-9]{2,4}$/i) || [".mp4"])[0];
    const uz = (item.filename.match(/\.(mp4|mov|webm|gif|wav|mp3|ogg|oga|m4a|aac|flac)$/i) || [kendi])[0];
    suggest({ filename: b.ad.replace(/\.[a-z0-9]{2,4}$/i, "") + uz.toLowerCase(), conflictAction: "uniquify" });
    return;
  }
  suggest();
});

async function indirSonuc(ms) {
  const b = indirBekleyen;
  if (!b) return { hata: "no download armed" };
  const son = Date.now() + ms;
  while (Date.now() < son) {
    if (b.id) {
      const [d] = await chrome.downloads.search({ id: b.id });
      if (d && d.state === "complete") { indirBekleyen = null; return { yol: d.filename, boyut: d.fileSize }; }
      if (d && d.state === "interrupted") { indirBekleyen = null; return { hata: d.error || "interrupted" }; }
    }
    await uyu(1000);
  }
  indirBekleyen = null;
  return { hata: b.id ? "download did not finish in time" : "Flow started no download" };
}

// ------------------------------------------------------------------ downloads and screenshots

async function indir(url, dosya) {
  kendiIndirme.set(url, dosya);   // read by onDeterminingFilename, which fires before download() resolves
  try {
    const id = await chrome.downloads.download({ url, filename: dosya, conflictAction: "uniquify", saveAs: false });
    for (let i = 0; i < 600; i++) {   // up to 10 minutes
      const [d] = await chrome.downloads.search({ id });
      if (d && d.state === "complete") return { yol: d.filename, boyut: d.fileSize };
      if (d && d.state === "interrupted") return { hata: d.error || "interrupted" };
      await uyu(1000);
    }
    return { hata: "download timeout" };
  } finally {
    kendiIndirme.delete(url);
  }
}

async function goz(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active) return { hata: "the Flow tab is not the active tab of its window" };
  const resim = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 70 });
  return { resim, url: tab.url };
}

// ------------------------------------------------------------------ the Flow tab

async function flowSekmesi() {
  const { sekme } = await chrome.storage.local.get("sekme");
  if (sekme) {
    try {
      const t = await chrome.tabs.get(sekme);
      if (t.url && t.url.startsWith("https://flow.google.com/")) return t;
    } catch (e) { /* closed */ }
  }
  const tabs = await chrome.tabs.query({ url: "https://flow.google.com/*" });
  const t = tabs.find((x) => x.url.includes("/project/")) || tabs[0];
  if (t) await chrome.storage.local.set({ sekme: t.id });
  return t || null;
}

async function icerige(tabId, mesaj, bekle = 120000) {
  return await Promise.race([
    chrome.tabs.sendMessage(tabId, mesaj),
    uyu(bekle).then(() => ({ ok: false, sebep: "ui_drift", ayrinti: `no answer to ${mesaj.t} in ${bekle / 1000} s` })),
  ]);
}

// ------------------------------------------------------------------ messages from the content script

chrome.runtime.onMessage.addListener((m, sender, cevap) => {
  const tabId = sender.tab && sender.tab.id;
  (async () => {
    switch (m.t) {
      case "bagla": { const yeni = !bagli.has(tabId); await bagla(tabId); return { ok: true, yeni }; }
      case "tikla": await tikla(tabId, m.x, m.y); return { ok: true };
      case "dosyaHazirla": return await dosyaHazirla(tabId, m.yollar);
      case "dosyaSonuc": return await dosyaSonuc(tabId, m.ms || 15000);
      case "indirBekle": indirBekleyen = { ad: m.ad, t: Date.now(), id: null }; return { ok: true };
      case "indirSonuc": return await indirSonuc(m.ms || 90000);
      case "indirUrl": return await indir(m.url, m.ad);
      case "tekerlek": await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseWheel", x: m.x, y: m.y, deltaX: 0, deltaY: m.dy }); return { ok: true };
      case "uzerine": await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseMoved", x: m.x, y: m.y, button: "none" }); return { ok: true };
      case "yaz": await yaz(tabId, m.metin); return { ok: true };
      case "tus": {
        // keys that delete go out only when the content script saw the focus in a text field: in the new Flow UI
        // Backspace/Delete with a media item selected moves it to the trash (Dec 16)
        const yikici = m.ad === "Backspace" || m.ad === "Delete" ||
          (m.komut || []).some((k) => /^(selectAll|delete|cut)/i.test(k));
        if (yikici && !m.alanda) return { hata: "refused " + m.ad + ": the focus is not in a text field" };
        await tus(tabId, m.ad, m.mod || 0, m.komut);
        return { ok: true };
      }
      case "uyu": await uyu(m.ms); return { ok: true };   // a sleep that page timer throttling cannot stretch
      case "girdi": {
        const r = await api(`/api/is/${encodeURIComponent(m.id)}/girdi/${m.k}`);
        if (!r.blob) return { hata: JSON.stringify(r) };
        const buf = new Uint8Array(await r.blob.arrayBuffer());
        let s = "";
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return { tur: r.tur, b64: btoa(s) };
      }
      case "bildir": return await api(`/api/is/${encodeURIComponent(m.id)}/durum`,
        { durum: m.durum, sebep: m.sebep, ayrinti: m.ayrinti, veri: m.veri });
      case "olay": await olay(m.mesaj, m.veri || {}); return { ok: true };
      case "yuklendi": return await api("/api/yuklendi", { proje: m.proje, kayitlar: m.kayitlar });
      case "odak": {   // bring our own window to the front (only this Chrome's window; nothing else is touched)
        const tab = await chrome.tabs.get(tabId);
        await chrome.windows.update(tab.windowId, { focused: true });
        await chrome.tabs.update(tabId, { active: true });
        return { ok: true };
      }
      default: return { hata: "unknown message " + m.t };
    }
  })().then(cevap, (e) => cevap({ hata: String(e && e.message || e) }));
  return true;
});

// ------------------------------------------------------------------ the loop

async function ucusOku() { return (await chrome.storage.local.get("ucus")).ucus || {}; }
// every change to the in-flight list goes through one queue and patches a fresh copy (the loop and a submission
// running beside it both write it)
let ucusZinciri = Promise.resolve();
function ucusGuncelle(fn) {
  const p = ucusZinciri.then(async () => { const u = await ucusOku(); const r = await fn(u); await chrome.storage.local.set({ ucus: u }); return r; });
  ucusZinciri = p.catch(() => {});
  return p;
}

async function istemciKimligi() {   // one id per loaded copy (per Chrome profile), for commands every copy takes
  let { istemci } = await chrome.storage.local.get("istemci");
  if (!istemci) { istemci = Math.random().toString(36).slice(2, 12); await chrome.storage.local.set({ istemci }); }
  return istemci;
}

// `flowq karakter-kur`: build a Flow character in a project from local photos (portrait, optional body), with a name,
// a preset voice and a personality; or, with `oku`, read back what an existing character holds. Runs only in a profile
// whose account may take jobs, and only while no job is in flight (the loop waits for it: commands run first).
async function sayfaya(tab, url, yolRe) {
  try { await icerige(tab.id, { t: "git", url }, 5000); } catch (e) { await chrome.tabs.update(tab.id, { url }); }
  for (let i = 0; i < 45; i++) {
    await uyu(1000);
    let n = null;
    try { n = await icerige(tab.id, { t: "nabiz" }, 4000); } catch (e) { n = null; }
    if (n && n.url && yolRe.test(new URL(n.url).pathname)) { await uyu(2500); return n; }
  }
  return null;
}

async function karakterKomutu(tab, a) {
  let n;
  try { n = await icerige(tab.id, { t: "nabiz" }, 10000); } catch (e) { return { hata: "the Flow tab does not answer" }; }
  const izinli = (await ayar()).hesaplar;
  const hesap = (n && n.hesap) || (await chrome.storage.local.get("sonHesap")).sonHesap;
  if (izinli && izinli.length && !izinli.includes(hesap)) return { hata: "this profile's account takes no work: " + hesap };
  if (gonderimde || Object.keys(await ucusOku()).length) return { hata: "jobs are in flight in this tab; try again when they are done" };
  const proje = a.proje || (n && n.proje);
  if (!proje || !/^[0-9a-f-]{36}$/.test(proje)) return { hata: "no project: open one or give --proje" };
  const kok = `https://flow.google.com/project/${proje}`;
  try {
    if (a.oku) {
      if (!/^[0-9a-f-]{36}$/.test(a.kimlik || "")) return { hata: "--oku needs --kimlik <entity id>" };
      if (!(await sayfaya(tab, `${kok}/character/${a.kimlik}`, new RegExp(`/character/${a.kimlik}`)))) return { hata: "the character editor did not open" };
      return await arayuzde(() => icerige(tab.id, { t: "karakter", oku: true }, 60000));
    }
    if (a.kimlik) {   // an existing character: only its voice changes (a preset, a saved or a new custom voice)
      if (!/^[0-9a-f-]{36}$/.test(a.kimlik)) return { hata: "--kimlik <entity id>" };
      if (!(await sayfaya(tab, `${kok}/character/${a.kimlik}`, new RegExp(`/character/${a.kimlik}`)))) return { hata: "the character editor did not open" };
      await olay("character voice", { kimlik: a.kimlik, proje, ses: a.ses || (a.ozelSes && a.ozelSes.ad), hesap });
      return await arayuzde(() => icerige(tab.id, { t: "karakter", ...a }, 280000));
    }
    if (!(await sayfaya(tab, `${kok}/character`, new RegExp(`^/project/${proje}/character/?$`)))) return { hata: "the new-character page did not open" };
    await olay("character setup", { ad: a.ad, proje, hesap });
    return await arayuzde(() => icerige(tab.id, { t: "karakter", ...a }, 280000));
  } finally {
    // back to the project's own page, where jobs are entered
    let s = null;
    try { s = await icerige(tab.id, { t: "nabiz" }, 4000); } catch (e) { s = null; }
    if (!s || !s.url || new URL(s.url).pathname !== `/project/${proje}`) await sayfaya(tab, kok, new RegExp(`^/project/${proje}/?$`));
  }
}

async function komutIsle(tab) {
  const { komut } = await api("/api/komut?istemci=" + (await istemciKimligi()));
  if (!komut) return;
  let sonuc;
  try {
    if (komut.tur === "goz") sonuc = tab ? await goz(tab.id) : { hata: "no Flow tab" };
    else if (komut.tur === "dom") sonuc = tab ? await icerige(tab.id, { t: "dom", secici: komut.arg.secici }, 20000) : { hata: "no Flow tab" };
    else if (komut.tur === "sekme") sonuc = { sekmeler: (await chrome.tabs.query({})).map((t) => ({ id: t.id, url: t.url, active: t.active, windowId: t.windowId })) };
    else if (komut.tur === "yenile") { await olay("reloading the extension"); chrome.runtime.reload(); return; }
    else if (komut.tur === "one") {   // bring the Flow tab to the front of its own window (this Chrome only)
      if (!tab) sonuc = { hata: "no Flow tab" };
      else { await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }); sonuc = { ok: true }; }
    }
    else if (komut.tur === "sekmekapat") {   // close the chrome://extensions tabs opened while setting up
      const t = (await chrome.tabs.query({})).filter((x) => /^chrome:\/\/extensions/.test(x.url || ""));
      for (const x of t) await chrome.tabs.remove(x.id);
      sonuc = { kapatilan: t.length };
    }
    else if (komut.tur === "dene") sonuc = tab ? await icerige(tab.id, { t: "dene", ...komut.arg }, 60000) : { hata: "no Flow tab" };
    else if (komut.tur === "karakter") sonuc = tab ? await karakterKomutu(tab, komut.arg) : { hata: "no Flow tab" };
    else sonuc = { hata: "unknown command" };
  } catch (e) { sonuc = { hata: String(e) }; }
  await api(`/api/komut/${komut.n}/sonuc`, sonuc || {});
}

async function ucustakileriIzle(tab, gonderiliyor) {
  // the service is the judge of what is still in flight (it times jobs out): forget what it no longer lists
  const servis = await api("/api/ucus");
  if (!servis || !Array.isArray(servis.isler)) return;
  const canli = new Set(servis.isler.map((j) => j.id));
  const ucus = await ucusGuncelle((u) => { for (const id of Object.keys(u)) if (!canli.has(id)) delete u[id]; return { ...u }; });
  const ids = Object.keys(ucus);
  if (!ids.length || gonderiliyor) return;   // while a job is being entered its tiles are not recorded yet
  const tara = await icerige(tab.id, { t: "tara", isler: ucus }, 30000);
  if (!tara || tara.ok === false) return;
  for (const id of ids) {
    const s = tara[id];
    const u = ucus[id];
    if (!s) continue;
    const yol = `/api/is/${encodeURIComponent(id)}/durum`;
    if (s.durum === "generating") {
      if (s.ilerleme !== u.ilerleme) {
        await ucusGuncelle((x) => { if (x[id]) x[id].ilerleme = s.ilerleme; });
        await api(yol, { durum: "generating", veri: { ilerleme: s.ilerleme } });
      }
    } else if (s.durum === "done") {
      // every finished take, one after another, through Flow's own download menu; the content script picks a take
      // of this job whose media id was never downloaded, and says which id it took
      const indirilen = { ...(u.indirilen || {}) };
      let hata = u.indirmeHata || 0;
      while (Object.keys(indirilen).length < s.tamam && hata < 3 * s.tamam) {
        const n = Object.keys(indirilen).length + 1;
        const r = await arayuzde(() => icerige(tab.id, { t: "indir", id, n: u.n || u.count || 1, cozunurluk: u.cozunurluk,
          ad: `flow-kopru/${id}/${id}-${n}.mp4` }, 700000));
        if (r && r.yol && r.kimlik) indirilen[r.kimlik] = r.yol;
        else if (r && r.bitti) break;
        else { hata++; await olay("download failed", { id, hata: r && (r.hata || r.ayrinti) }); }
        await ucusGuncelle((x) => { if (x[id]) { x[id].indirilen = indirilen; x[id].indirmeHata = hata; } });
        await uyu(800 + Math.random() * 1200);
      }
      // all takes down, or nothing more to take, or too many failures: the service closes the job (no file = failed)
      await api(yol, { durum: "done", ayrinti: (s.not || "") + (s.konumsal ? " (tiles found by position)" : ""),
        veri: { dosyalar: Object.values(indirilen), kimlikler: Object.keys(indirilen) } });
      await ucusGuncelle((x) => { delete x[id]; });
    } else if (s.durum === "failed") {
      await api(yol, { durum: "failed", sebep: s.sebep || "other", ayrinti: s.ayrinti || "" });
      await ucusGuncelle((x) => { delete x[id]; });
    }
  }
}

async function gonder(tab, is) {
  gonderimde = true;
  if (is.tur === "temizlik" || is.tur === "mola") {   // the service's own steps: not a job, nothing to report on it
    try {
      const r = await arayuzde(() => icerige(tab.id, { t: is.tur }, 240000));
      if (is.tur === "temizlik" && r && r.bitti) await api("/api/temizlik", { proje: r.proje });
      await olay(is.tur + " step", { sonuc: r });
    } catch (e) { await olay(is.tur + " step failed", { hata: String(e) }); }
    finally { gonderimde = false; }
    return;
  }
  const yol = `/api/is/${encodeURIComponent(is.id)}/durum`;
  try {
    // the content script gets a deadline: past it, it gives the job back instead of pressing Generate late
    // a long prompt is typed word by word (live: a 3,300-character prompt with several ingredients ran past
    // 270 s): the deadline grows with the prompt, 70 ms a character, up to 5 more minutes
    const ek = Math.min(300000, (is.prompt || "").length * 70);
    const r = await arayuzde(() => icerige(tab.id, { t: "gonder", is, sonTarih: Date.now() + 270000 + ek }, 300000 + ek));
    if (r && r.ok) {
      await ucusGuncelle((u) => { u[is.id] = { id: is.id, count: is.count, n: r.n, proje: r.proje, gonderildi: Date.now(),
        cozunurluk: is.indir === "720p" || is.indir === "kaynak" ? is.indir : is.res }; });
      await api(yol, { durum: "generating", veri: { proje_gercek: r.proje, fiyat: r.fiyat } });
    } else if (r && r.sebep === "geri") {
      await api(yol, { durum: "queued", ayrinti: r.ayrinti || "", veri: r.veri || {} });
    } else {
      await api(yol, { durum: "failed", sebep: (r && r.sebep) || "ui_drift", ayrinti: (r && r.ayrinti) || "",
        veri: { fiyat: r && r.fiyat, gonderildi: !!(r && r.gonderildi) } });
    }
  } catch (e) {
    await api(yol, { durum: "failed", sebep: "ui_drift", ayrinti: String(e) });
  } finally {
    gonderimde = false;
  }
}

let sonSekmeAcma = 0, sonYenileme = 0, olu = 0, hesapUyarisi = false;
const sonEngelYazisi = new Map();

async function tur() {
  let tab = await flowSekmesi();
  await komutIsle(tab);
  if (!tab) {   // jobs waiting and no Flow tab: open one (at most every 5 minutes; not in a profile left out by account)
    const d = await api("/api/durum");
    if ((d.sayi || {}).queued && !hesapUyarisi && Date.now() - sonSekmeAcma > 300000) {
      sonSekmeAcma = Date.now();
      const t = await chrome.tabs.create({ url: "https://flow.google.com/", active: true });
      await chrome.storage.local.set({ sekme: t.id });
      await olay("opened a Flow tab for the queue");
    }
    return;
  }
  if (tab.autoDiscardable) await chrome.tabs.update(tab.id, { autoDiscardable: false });
  let nabiz;
  try { nabiz = await icerige(tab.id, { t: "nabiz" }, 10000); }
  catch (e) { nabiz = null; }
  if (!nabiz || nabiz.ok === false || tab.discarded || tab.frozen) {
    olu++;
    if ((olu >= 5 || tab.discarded) && Date.now() - sonYenileme > 300000 && !mesgul) {   // a dead or frozen tab
      sonYenileme = Date.now();
      await olay("the Flow tab does not answer: reloading it", { discarded: !!tab.discarded, frozen: !!tab.frozen });
      await chrome.tabs.reload(tab.id);
    }
    return;
  }
  olu = 0;
  if (nabiz.engel && sonEngelYazisi.get(nabiz.engel.ayrinti) === undefined) {   // report a block text once
    sonEngelYazisi.set(nabiz.engel.ayrinti, Date.now());
    await api("/api/engel", nabiz.engel);
  }
  for (const [y, t] of sonEngelYazisi) if (Date.now() - t > 3 * 3600000) sonEngelYazisi.delete(y);
  // only the Google account(s) named in ayar.json take jobs (one extension folder can be loaded in several profiles)
  const izinli = (await ayar()).hesaplar;
  if (nabiz.hesap) await chrome.storage.local.set({ sonHesap: nabiz.hesap });
  const hesap = nabiz.hesap || (await chrome.storage.local.get("sonHesap")).sonHesap;   // a page without the button
  if (izinli && izinli.length && !izinli.includes(hesap)) {
    if (!hesapUyarisi) { hesapUyarisi = true; await olay("this profile's account takes no jobs", { hesap: nabiz.hesap, izinli }); }
    return;
  }
  await ucustakileriIzle(tab, gonderimde);
  if (!gonderimde && nabiz.hazir) {
    const r = await api("/api/al", { proje: nabiz.proje || null });
    if (r.is) gonder(tab, r.is);   // runs beside the loop; the loop keeps watching the jobs in flight
  }
  await cozulmeyiDenetle();
}

async function dongu() {
  if (calisiyor) return;
  calisiyor = true;
  try {
    for (let hata = 0; ;) {
      try { await tur(); hata = 0; }
      catch (e) { hata++; try { await cozulmeyiDenetle(); } catch (x) { /* tab gone */ } }   // service down or tab busy: slower while it keeps failing
      await uyu(hata >= 3 ? 30000 : 4000);
    }
  } finally { calisiyor = false; }
}

chrome.alarms.create("nabiz", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(() => dongu());
chrome.runtime.onStartup.addListener(() => { digerleriniKapat(); dongu(); });
chrome.runtime.onInstalled.addListener(async () => {
  await digerleriniKapat();
  for (const t of await chrome.tabs.query({ url: "https://flow.google.com/*" })) chrome.tabs.reload(t.id);
  await olay("extension installed or reloaded", { surum: chrome.runtime.getManifest().version });
  dongu();
});
dongu();
