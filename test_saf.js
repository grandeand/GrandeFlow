// Tests for eklenti/saf.js (the extension's pure helpers): `node test_saf.js`; test_flowq.py runs it when node is there.
const assert = require("node:assert/strict");
const saf = require("./eklenti/saf.js");

const testler = {
  arayuz() {
    assert.equal(saf.arayuzTuru({ ajanAyar: true }), "ajan");
    assert.equal(saf.arayuzTuru({ sohbetLink: true, ayarTetik: true }), "ajan");
    // live, Dec 16: after a direct /video the agent button is gone and the pill is the classic settings trigger
    assert.equal(saf.arayuzTuru({ dogrudan: true, ayarTetik: true }), "ajan");
    assert.equal(saf.arayuzTuru({ ajanRay: true, ayarTetik: true }), "ajan");
    assert.equal(saf.arayuzTuru({ ayarTetik: true }), "klasik");
    assert.equal(saf.arayuzTuru({}), null);
    assert.equal(saf.arayuzTuru(null), null);
  },
  fiyat() {
    assert.equal(saf.fiyatMetni("Üretme işlemi için 4 kredi kullanılır"), 4);
    assert.equal(saf.fiyatMetni("4 kredi"), 4);
    assert.equal(saf.fiyatMetni("  12 kredi "), 12);
    assert.equal(saf.fiyatMetni("This generation uses 20 credits"), 20);
    assert.equal(saf.fiyatMetni("1 credit"), 1);
    assert.equal(saf.fiyatMetni("5"), 5);
    assert.equal(saf.fiyatMetni("Üretme işlemi için 4 kredi kullanılır 4 kredi"), 4);   // the link inside the sentence
    assert.equal(saf.fiyatMetni("4 kredi ya da 8 kredi"), null);
    assert.equal(saf.fiyatMetni("23.869 Google Flow kredisi"), null);   // the account's balance is not a quote
    assert.equal(saf.fiyatMetni("Omni 1.2 Flash"), null);
    assert.equal(saf.fiyatMetni(""), null);
  },
  pil() {
    assert.deepEqual(saf.pilOku("Omni 1.2 Flash crop_9_16 4 sn. x1"), { model: "omni-1.2-flash", sec: 4, count: 1, aspect: "9:16" });
    assert.deepEqual(saf.pilOku("Veo 3.1 - Lite crop_16_9 8s x4"), { model: "veo-3.1-lite", sec: 8, count: 4, aspect: "16:9" });
    assert.deepEqual(saf.pilOku("Omni 1.2 Flash 15 sn. x2"), { model: "omni-1.2-flash", sec: 15, count: 2 });
    assert.deepEqual(saf.pilFarki("Omni 1.2 Flash crop_9_16 4 sn. x1", { model: "omni-1.2-flash", sec: 4, count: 1, aspect: "9:16", res: "360p" }), []);
    assert.deepEqual(saf.pilFarki("Omni 1.2 Flash crop_9_16 4 sn. x1", { model: "omni-1.2-flash", sec: 6, count: 1, aspect: "9:16" }), ["sec 4 (wanted 6)"]);
    assert.deepEqual(saf.pilFarki("Omni 1.2 Flash crop_16_9 4 sn. x1", { model: "omni-1.2-flash", sec: 4, count: 1, aspect: "9:16" }), ["aspect 16:9 (wanted 9:16)"]);
    assert.deepEqual(saf.pilFarki("", { model: "omni-1.2-flash", sec: 4, count: 1 }), ["model not shown", "sec not shown", "count not shown"]);
    assert.ok(saf.modelRe("veo-3.1-lite").test("Veo 3.1 - Lite"));
    assert.ok(saf.modelRe("yeni-model-2").test("Yeni Model 2"));
  },
  tuslar() {
    const editor = { tag: "DIV", editable: true }, girdi = { tag: "INPUT", type: "text" }, alan = { tag: "TEXTAREA" };
    const izgara = { tag: "FLOW-GRID-TILE-CONTAINER" }, dugme = { tag: "BUTTON" }, govde = { tag: "BODY" }, onay = { tag: "INPUT", type: "checkbox" };
    for (const o of [editor, girdi, alan]) {
      assert.ok(saf.tusIzinli("Backspace", ["deleteBackward"], o));
      assert.ok(saf.tusIzinli("a", ["selectAll"], o));
    }
    for (const o of [izgara, dugme, govde, onay, null]) {
      assert.ok(!saf.tusIzinli("Backspace", [], o));
      assert.ok(!saf.tusIzinli("Delete", undefined, o));
      assert.ok(!saf.tusIzinli("a", ["selectAll"], o));
      assert.ok(saf.tusIzinli("Escape", undefined, o));
      assert.ok(saf.tusIzinli("ArrowRight", undefined, o));
      assert.ok(saf.tusIzinli("Tab", undefined, o));
    }
  },
  istem() {
    assert.equal(saf.istemSorunu("A slow push-in on a glass of water"), null);
    assert.match(saf.istemSorunu("Meet me @ the bar"), /'@'/);
    assert.match(saf.istemSorunu("  /video a cat"), /starts with '\/'/);
    assert.equal(saf.istemSorunu("24/7 open diner"), null);
  },
  proje() {
    const s = [{ metin: "Dec 11 - 04:19" }, { metin: "Cast Room v4 " }, { metin: "x", kimlik: "11111111-2222-4333-8444-555555555555" }];
    assert.equal(saf.projeSecenegi(s, "cast room v4"), 1);
    assert.equal(saf.projeSecenegi(s, "11111111-2222-4333-8444-555555555555"), 2);
    assert.equal(saf.projeSecenegi(s, "Cast Room"), -1);
    assert.equal(saf.projeSecenegi(s, ""), -1);
  },
};

let hata = 0;
for (const [ad, fn] of Object.entries(testler)) {
  try { fn(); console.log("ok  " + ad); } catch (e) { hata++; console.log("FAIL " + ad + ": " + e.message); }
}
process.exit(hata ? 1 : 0);
