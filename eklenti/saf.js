// GrandeFlow: small pure helpers with no page access, shared by the content script (is.js) and the node tests
// (test_saf.js). Everything here takes plain strings or plain objects and returns plain values.
(() => {
  const duz = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();

  // Which Flow UI a page outline shows. The redesigned one (Dec 2026) has an agent composer ("Agent settings, ..."
  // button), a chat link in its rail, and in direct mode a command chip and a settings pill that reuses the classic
  // "settings trigger" button. So the settings trigger alone means classic only when no mark of the new design is on
  // the page (live, Dec 16: after a direct /video the agent button is gone, the chat link points at that chat
  // instead of /chat/new, and the trigger is there). The rail itself ("Projede gezinme") is no mark: the classic
  // page has it too (Nov 27 outlines). null: neither (loading, home page).
  function arayuzTuru(i) {
    if (!i) return null;
    if (i.ajanAyar || i.sohbetLink || i.dogrudan) return "ajan";
    if (i.ayarTetik) return "klasik";
    return null;
  }

  // The credit quote: "Üretme işlemi için 4 kredi kullanılır", "4 kredi", "This generation uses 4 credits".
  // One number next to the word for credits; anything else is not a quote (null).
  function fiyatMetni(s) {
    const t = duz(s);
    const m = [...t.matchAll(/(?<![\d.,])(\d{1,5})\s*(kredi|credits?)\b/gi)];
    if (m.length === 1) return Number(m[0][1]);
    if (!m.length) {   // a bare label that holds the number only ("4")
      const n = t.match(/^\D*?(\d{1,5})\D*$/);
      return n && /^(\d{1,5}|\d{1,5}\s*(kredi|credits?))$/i.test(t) ? Number(n[1]) : null;
    }
    const sayilar = new Set(m.map((x) => x[1]));
    return sayilar.size === 1 ? Number(m[0][1]) : null;   // the same number twice (link inside the sentence)
  }

  const MODEL = { "omni-1.2-flash": /omni\s*1\.2\s*flash/i, "omni-1.1-flash": /omni\s*1\.1\s*flash/i,
    "veo-3.1-lite": /veo\s*3\.1\s*-?\s*lite/i, "veo-3.1-fast": /veo\s*3\.1\s*-?\s*fast/i, "veo-3.1-quality": /veo\s*3\.1\s*-?\s*quality/i };
  const modelRe = (ad) => MODEL[ad] || new RegExp(String(ad).replace(/[-.]/g, "[ .-]?"), "i");

  // The direct-generation pill of the new composer: "Omni 1.2 Flash crop_9_16 4 sn. x1" (the icon ligature is in the
  // text). Returns what it can read; a field it cannot read stays undefined.
  function pilOku(s) {
    const t = duz(s);
    const out = {};
    for (const [ad, re] of Object.entries(MODEL)) if (re.test(t)) { out.model = ad; break; }
    const sn = t.match(/(?<![\d.])(\d{1,2})\s?(sn|s|sec|saniye)\b\.?/i);
    if (sn) out.sec = Number(sn[1]);
    const x = t.match(/(?:^|\s)x([1-4])(?:\s|$)/i);
    if (x) out.count = Number(x[1]);
    if (/\b9:16\b|crop_9_16|crop_portrait|stay_current_portrait/i.test(t)) out.aspect = "9:16";
    else if (/\b16:9\b|crop_16_9|crop_landscape|stay_current_landscape/i.test(t)) out.aspect = "16:9";
    const r = t.match(/\b(360p|480p|720p|1080p)\b/i);
    if (r) out.res = r[1].toLowerCase();
    return out;
  }

  // What the pill says against the job: a list of mismatches ("" items never), empty when it agrees. A field the
  // pill does not show is not held against it, except the ones a job must never go out without (sec, count, model).
  function pilFarki(s, is) {
    const p = pilOku(s);
    const fark = [];
    for (const a of ["model", "sec", "count"]) {
      if (p[a] === undefined) fark.push(a + " not shown");
      else if (String(p[a]) !== String(is[a])) fark.push(`${a} ${p[a]} (wanted ${is[a]})`);
    }
    for (const a of ["aspect", "res"]) if (p[a] !== undefined && String(p[a]) !== String(is[a])) fark.push(`${a} ${p[a]} (wanted ${is[a]})`);
    return fark;
  }

  // Keys that delete: allowed only while the focus is in a text field (the new UI moves a selected media item to
  // the trash on Backspace/Delete when the focus is on the grid). odak: {tag, type, editable}
  const YIKICI_TUS = new Set(["Backspace", "Delete"]);
  const YIKICI_KOMUT = /^(selectAll|delete|deleteBackward|deleteForward|deleteWord|cut)/i;
  function yikiciMi(ad, komutlar) {
    return YIKICI_TUS.has(ad) || (komutlar || []).some((k) => YIKICI_KOMUT.test(k));
  }
  function yaziAlaniMi(odak) {
    if (!odak) return false;
    if (odak.editable) return true;
    const tag = String(odak.tag || "").toUpperCase();
    if (tag === "TEXTAREA") return true;
    return tag === "INPUT" && !/^(button|checkbox|radio|submit|reset|range|file|image|color|hidden)$/i.test(odak.type || "text");
  }
  const tusIzinli = (ad, komutlar, odak) => !yikiciMi(ad, komutlar) || yaziAlaniMi(odak);

  // A prompt the new composer would turn into something else: "@" opens the asset picker, a leading "/" the
  // direct-generation commands. (The classic composer had @-mentions too.)
  function istemSorunu(p) {
    const t = String(p || "");
    if (t.includes("@")) return "the prompt holds '@' (Flow opens its asset picker on it); write 'at' instead";
    if (/^\s*\//.test(t)) return "the prompt starts with '/' (Flow opens its command list on it)";
    return null;
  }

  // A project in the picker's project list, by its title (as Flow shows it) or by an id in the option's link
  function projeSecenegi(secenekler, aranan) {
    const a = duz(aranan).toLowerCase();
    if (!a) return -1;
    let i = secenekler.findIndex((s) => duz(s.metin).toLowerCase() === a);
    if (i < 0) i = secenekler.findIndex((s) => s.kimlik && s.kimlik === aranan);
    return i;
  }

  const saf = { duz, arayuzTuru, fiyatMetni, MODEL, modelRe, pilOku, pilFarki, yikiciMi, yaziAlaniMi, tusIzinli, istemSorunu, projeSecenegi };
  if (typeof module !== "undefined" && module.exports) module.exports = saf;
  if (typeof window !== "undefined") window.__flowKopruSaf = saf;
})();
