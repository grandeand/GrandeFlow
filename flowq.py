#!/usr/bin/env python3
"""flowq: the local job queue behind the flow-kopru Chrome extension.

The extension (eklenti/) drives Google Flow's own web page like a person: it types the prompt, picks the settings and
presses Generate. It takes its jobs from this service over http://127.0.0.1:<port> (shared key in the X-Flowq-Anahtar
header) and reports what happens. Downloads land in ~/Downloads/flow-kopru/<job id>/; the service moves them to the
job's target folder and appends a JSON Lines row to the job's log.

usage:
  flowq kur [--port 8765] [--eklenti-kopya DIR] [--hesap a@gmail.com,b@gmail.com]
                                     create durum/, the shared key and the extension's ayar.json (once, before
                                     loading); with a copy folder: one extension copy per Chrome profile/account;
                                     --hesap: only these signed-in Google accounts take jobs (reload the extension)
  flowq serve [--kapan 10] [--eszamanli 3] [--ara 15-45] [--gunluk 120] [--sessiz 3-8] [--hata-bekle 900]
              [--profil ad] [--bildir 'komut']
                                     run the service in the foreground; it exits once every job is finished and
                                     nothing changed for --kapan minutes (0 = never)
  flowq add isler.json               queue jobs (a list, or {"defaults": {...}, "isler": [...]}); works offline too
  flowq durum [--json]               the queue, the jobs in flight, the pause
  flowq bekle <id..> [--sure 3600]   wait until the jobs end; exit 0 all done, 1 a job failed, 2 time ran out
  flowq rapor [<id..>] [--json]      measure a batch: most jobs in flight at once, total time, blocks, files
  flowq yeniden <id..>               put failed or cancelled jobs back in the queue
  flowq iptal <id..>                 cancel queued jobs (jobs already sent to Flow keep running there)
  flowq bekleme [--temizle]          show or clear the pause after a block
  flowq goz | dom | yenile | one     ask the extension for a screenshot / a DOM outline / to reload itself /
                                     to bring the Flow tab to the front of its window
  flowq dene --tikla 'css|ikon:<ligature>|metin:<regex>' [--tus Escape] [--adim <step>] [--kapsam css]
                                     development: one click / key / named step in the Flow tab, then an outline
  flowq karakter-kur --ad Mira --foto /abs/portre.png [--govde /abs/govde.png] [--ses Despina]
              [--kisilik "..." | --kisilik-dosya f.txt] [--proje <Flow project id>] [--kaydet karakterler.json]
                                     build a Flow character in a project from local photos (no credits): portrait,
                                     name, preset voice, personality, body picture; prints the entity id and, with
                                     --kaydet, writes {"<ad>": "<id>"} into that json. Only while no job is in flight
  flowq karakter-kur --kimlik <entity id> [--proje <id>] (--ses <voice> | --ozel-ses-ad "<name>" --taban <preset>
              --tarif "<performance>" [--ornek "<sample line, 120 chars>"] [--ornek-kaydet /abs/onizleme.wav])
                                     change only the voice of an existing character: a preset or saved voice, or a new
                                     custom voice (base preset + performance, Sync, Save New Voice); --ornek-kaydet
                                     keeps the 8-second preview Sync made. --ozel-ses-ad works on a new character too
  flowq karakter-kur --oku --kimlik <entity id> [--proje <id>]
                                     read back what an existing character holds (name, voice and its description,
                                     custom voice: performance, sample line, base from ozel-sesler.json; personality, slots)
A job: {"id", "mode": text|ingredients|frames, "prompt", "refs": [png..] (ingredients, 1-6), "frame": png (frames),
        "model": "omni-1.2-flash", "aspect": "9:16", "res": "360p"|"720p", "sec": 3-15, "count": 1-4,
        "project": <Flow project id or url, optional>, "hedef": <folder>, "log": <log.jsonl>, "clip", "take",
        "ad": <file name base>, "profile": <label for the log>, "max_kredi": <refuse if Flow shows a higher price>,
        "indir": "orijinal" | "720p" (Flow's upscaled download) | "kaynak" (the tile's video source, no menu),
        "karakterler": [Flow character names] (ingredients), "karakter_projesi": <title of the Flow project the
        characters live in, when it is not the job's project; new Flow UI only>}   -- see KULLANIM.md
The extension finds out which Flow UI the page has: the classic bottom bar, or (Dec 2026) the agent composer, where
jobs go out through its direct /video (/animate for frames) commands and never through the agent.
"""
import fcntl
import json
import os
import random
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SURUM = "0.4.0"
ROOT = os.path.dirname(os.path.realpath(__file__))
DURUM = os.path.abspath(os.environ.get("FLOWQ_DIR") or os.path.join(ROOT, "durum"))  # the browser needs absolute upload paths
EKLENTI = os.path.join(ROOT, "eklenti")
VARSAYILAN_PORT = 8765

AYAR = {
    "eszamanli": 3,             # jobs in flight at once
    "ara_min": 15, "ara_max": 45,   # random seconds between two submissions
    "mola_her": (6, 10),        # every 6-10 submissions a break: watch a finished video, scroll
    "mola_sure": (120, 300),    # seconds the break lasts
    "gunluk_ust": 120,          # takes per account per day at most
    "sessiz": None,             # optional quiet hours, e.g. (3, 8); off by default
    "yoklama_bekle": [15 * 60, 30 * 60, 60 * 60],   # "unusual activity": waits before probes 1, 2, 3; then stop
    "hizli_bekle": 5 * 60,      # pause after "requesting generations too quickly"
    "hizli_deneme": 3,          # a job refused as too quick goes back to the queue this many times
    "uzun_bekle": 12 * 60 * 60, # no credits / rights dialog / "confirm it's you": wait for a person (flowq bekleme --temizle)
    "durdur_bekle": 30 * 24 * 60 * 60,   # stopped after the last failed probe: until a person clears it
    "bildir_komut": None,       # a command run with one message argument when the queue stops (flowq serve --bildir)
    "alinma_sure": 10 * 60,     # claimed but never submitted: give up after this long
    "uretim_sure": 40 * 60,     # submitted but never finished: give up after this long
    "hata_bekle": 15 * 60,      # two jobs in a row failed before Generate (the page changed?): pause
    "profil": "flow",
}
MODLAR = {"text": "text", "t2v": "text", "metin": "text",
          "ingredients": "ingredients", "references": "ingredients", "refs": "ingredients", "r2v": "ingredients",
          "frames": "frames", "frame": "frames", "i2v": "frames", "kare": "frames"}
SON = ("done", "failed", "cancelled")
UCUS = ("claimed", "submitted", "generating")
SEBEP_KOD = {"unusual_activity": 10, "too_quickly": 12, "unsafe": 20, "price": 45, "upload": 31, "ui_drift": 30,
             "download": 32, "timeout": 124, "kredi": 41, "consent": 42, "dogrulama": 43}
INSAN = ("kredi", "consent", "dogrulama")   # nothing was sent; a person has to act before the queue goes on
YOKLAMA_ISTEMI = ("A slow push-in on a glass of water on a wooden table, soft daylight, quiet room tone. "
                  "No people, no text on screen.")


def simdi():
    return time.time()


def yol(*p):
    return os.path.join(DURUM, *p)


def oku_json(p, varsayilan):
    try:
        with open(p) as f:
            return json.load(f)
    except (OSError, ValueError):
        return varsayilan


def yaz_json(p, veri):
    tmp = f"{p}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp, "w") as f:
        json.dump(veri, f, ensure_ascii=False, indent=1)
    os.replace(tmp, p)


class Kilit:
    """One lock for the queue file, shared by the service and the CLI (fcntl, so it also holds across processes)."""
    _yerel = threading.RLock()

    def __enter__(self):
        Kilit._yerel.acquire()
        os.makedirs(DURUM, exist_ok=True)
        self.f = open(yol("kuyruk.lock"), "w")
        fcntl.flock(self.f, fcntl.LOCK_EX)
        return self

    def __exit__(self, *a):
        fcntl.flock(self.f, fcntl.LOCK_UN)
        self.f.close()
        Kilit._yerel.release()


def kuyruk_oku():
    return oku_json(yol("kuyruk.json"), {"isler": {}, "sira": [], "degisti": 0, "sonraki_gonderim": 0})


def kuyruk_yaz(k):
    k["degisti"] = simdi()
    yaz_json(yol("kuyruk.json"), k)


def olay(tur, **veri):
    veri.update({"t": round(simdi(), 3), "zaman": time.strftime("%H:%M:%S"), "tur": tur})
    os.makedirs(DURUM, exist_ok=True)
    with open(yol("olaylar.jsonl"), "a") as f:
        f.write(json.dumps(veri, ensure_ascii=False) + "\n")


def bekleme_oku():
    b = oku_json(yol("bekleme.json"), None)
    if b and b.get("bitis", 0) > simdi():
        return b
    return None


def bekleme_koy(sebep, saniye, ayrinti=""):
    """Persist a pause so a restart of the service or the browser does not end it early."""
    eski = bekleme_oku()
    bitis = simdi() + saniye
    if eski and (eski["bitis"] >= bitis or eski["sebep"] == sebep):
        return eski   # the same block seen again (a text that stays on screen) does not stretch the pause
    b = {"sebep": sebep, "bitis": bitis, "basladi": simdi(), "ayrinti": ayrinti[:300],
         "bitis_saat": time.strftime("%H:%M:%S", time.localtime(bitis))}
    yaz_json(yol("bekleme.json"), b)
    olay("bekleme", sebep=sebep, saniye=saniye, ayrinti=ayrinti[:300])
    return b


def engel_kaydi(k, ayrinti=""):
    """An "unusual activity": no new submission; the jobs in flight finish and download; then
    Flow's page storage is cleared and a new project opened; then a wait of 15 min and one small probe job. A probe
    that is blocked again waits 30 min, then 60 min; a fourth block stops the queue until a person clears it."""
    b = bekleme_oku()
    if b and b["sebep"] in ("unusual_activity", "durduruldu"):
        return   # the same episode (another job of the same moment, or the text still on screen)
    n = k.get("engel_sayisi", 0) + 1
    k["engel_sayisi"] = n
    for q in k["isler"].values():   # the recovery moves the queue to a fresh project, except jobs that pick
        # Flow characters from their own project (a job with karakter_projesi picks them from any project: it moves)
        if q["durum"] == "queued" and q.get("project") and (not q.get("karakterler") or q.get("karakter_projesi")):
            q["project_eski"], q["project"] = q["project"], None
    if n > len(AYAR["yoklama_bekle"]):
        k["kurtarma"] = None
        bekleme_koy("durduruldu", AYAR["durdur_bekle"], f"unusual activity {n} times in a row: {ayrinti}")
        kisiye_bildir(f"flow-kopru stopped: Flow said 'unusual activity' {n} times in a row (profile "
                      f"{AYAR['profil']}). Nothing more is sent until `flowq bekleme --temizle`.")
        return
    k["kurtarma"] = {"temizlik": True, "adim": n, "basladi": simdi()}
    bekleme_koy("unusual_activity", AYAR["yoklama_bekle"][n - 1], ayrinti)


def takvim_siniri(k, an=None):
    """Quiet hours and the daily cap: (reason, seconds to wait) or None."""
    an = an or time.localtime()
    if AYAR.get("sessiz"):
        bas, son = AYAR["sessiz"]
        if bas <= an.tm_hour < son:
            uyan = time.mktime((an.tm_year, an.tm_mon, an.tm_mday, son, 0, 0, 0, 0, -1))
            return ("gece", max(60, round(uyan - time.mktime(an))))
    gun = time.strftime("%Y-%m-%d", an)
    if k.get("gunluk", {}).get(gun, 0) >= AYAR["gunluk_ust"]:
        yarin = time.mktime((an.tm_year, an.tm_mon, an.tm_mday + 1, 0, 0, 0, 0, 0, -1))
        return ("gunluk_sinir", max(60, round(yarin - time.mktime(an))))
    return None


def gonderim_say(k, j):
    """Count a submission: the day's takes (daily cap) and the run of submissions until the next break."""
    gun = time.strftime("%Y-%m-%d")
    k["gunluk"] = {gun: k.get("gunluk", {}).get(gun, 0) + j["count"]}
    k["mola_sayac"] = k.get("mola_sayac", 0) + 1
    k.setdefault("sonraki_mola", random.randint(*AYAR["mola_her"]))
    if k["mola_sayac"] >= k["sonraki_mola"]:
        k["mola_sayac"], k["sonraki_mola"] = 0, random.randint(*AYAR["mola_her"])
        k["mola_bekliyor"] = True
        bekleme_koy("mola", random.randint(*AYAR["mola_sure"]), "a break to look at the results")


def yoklama_ekle(k):
    """The small probe job after a block's wait: text to video, 360p, 4 s, one take, kept apart from the outputs."""
    j, _ = is_normalle({"id": f"yoklama-{int(simdi())}", "mode": "text", "prompt": YOKLAMA_ISTEMI, "res": "360p",
                        "sec": 4, "count": 1, "hedef": yol("yoklama")}, {}, DURUM)
    j.update({"durum": "queued", "eklendi": simdi(), "deneme": 0, "gecmis": [["queued", simdi(), "probe"]],
              "dosyalar": [], "sebep": None})
    k["isler"][j["id"]] = j
    k["sira"].insert(0, j["id"])
    k["yoklama"] = j["id"]
    olay("kurtarma", sonuc="yoklama eklendi", id=j["id"], adim=(k.get("kurtarma") or {}).get("adim"))


def temizlik_bitti(proje):
    with Kilit():
        k = kuyruk_oku()
        if k.get("kurtarma"):
            k["kurtarma"]["temizlik"] = False
            k["kurtarma"]["proje"] = proje
            kuyruk_yaz(k)
    olay("kurtarma", sonuc="temizlik ve yeni proje", proje=proje)


def kisiye_bildir(metin):
    olay("bildir", metin=metin)
    print(metin, flush=True)
    if AYAR.get("bildir_komut"):
        import shlex
        import subprocess
        try:
            subprocess.run(shlex.split(AYAR["bildir_komut"]) + [metin], timeout=60, capture_output=True)
        except (OSError, subprocess.SubprocessError) as e:
            olay("bildir_hata", hata=str(e))


def is_normalle(j, varsayilan, taban):
    """Check one job and fill in the defaults; paths become absolute (relative ones are relative to the jobs file)."""
    j = dict(varsayilan, **j)
    hata = []
    jid = str(j.get("id", ""))
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", jid):
        hata.append(f"id {jid!r}: letters, digits, . _ - only")
    mod = MODLAR.get(str(j.get("mode", "text")).lower())
    if not mod:
        hata.append(f"{jid}: mode {j.get('mode')!r} (text | ingredients | frames)")
    prompt = " ".join(str(j.get("prompt", "")).split())
    if not prompt:
        hata.append(f"{jid}: empty prompt")
    elif istem_sorunu(prompt):
        hata.append(f"{jid}: {istem_sorunu(prompt)}")

    def mutlak(p):
        p = os.path.expanduser(str(p))
        return p if os.path.isabs(p) else os.path.normpath(os.path.join(taban, p))

    refs = [mutlak(r) for r in j.get("refs", [])]
    frame = mutlak(j["frame"]) if j.get("frame") else None
    if mod == "ingredients" and not 1 <= len(refs) + len(j.get("karakterler", [])) <= 6:
        hata.append(f"{jid}: ingredients needs 1-6 refs/characters")
    if mod == "frames" and not frame:
        hata.append(f"{jid}: frames needs a frame (start image)")
    if mod != "ingredients" and j.get("karakterler"):
        hata.append(f"{jid}: characters work in ingredients mode only (the extension picks them nowhere else)")
    kproje = " ".join(str(j.get("karakter_projesi") or "").split())
    if kproje and not j.get("karakterler"):
        hata.append(f"{jid}: karakter_projesi without karakterler")
    if len(kproje) > 120:
        hata.append(f"{jid}: karakter_projesi is too long (the project's title as Flow shows it)")
    for p in refs + ([frame] if frame else []):
        if not os.path.isfile(p):
            hata.append(f"{jid}: no such file {p}")
        elif not p.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
            hata.append(f"{jid}: {p} is not png/jpg/webp")
    res = str(j.get("res", "720p")).lower()
    if res not in ("360p", "720p"):
        hata.append(f"{jid}: res {res} (360p | 720p)")
    try:
        sec, count = int(j.get("sec", 8)), int(j.get("count", 1))
    except (TypeError, ValueError):
        sec, count = 0, 0
    if not 3 <= sec <= 15:
        hata.append(f"{jid}: sec {j.get('sec')} (3-15)")
    if not 1 <= count <= 4:
        hata.append(f"{jid}: count {j.get('count')} (1-4)")
    aspect = str(j.get("aspect", "9:16"))
    if aspect not in ("9:16", "16:9"):
        hata.append(f"{jid}: aspect {aspect} (9:16 | 16:9)")
    proje = str(j.get("project") or "")
    m = re.search(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", proje)
    proje = m.group(0) if m else proje
    hedef = mutlak(j.get("hedef") or yol("cikti", jid))
    log = mutlak(j["log"]) if j.get("log") else None
    indir = str(j.get("indir", "orijinal")).lower()
    if indir not in ("orijinal", "720p", "kaynak"):
        hata.append(f"{jid}: indir {indir} (orijinal | 720p | kaynak)")
    out = {"id": jid, "mode": mod, "prompt": prompt, "refs": refs, "frame": frame,
           "model": str(j.get("model", "omni-1.2-flash")), "aspect": aspect, "res": res, "sec": sec, "count": count,
           "project": proje or None, "hedef": hedef, "log": log, "clip": j.get("clip"), "take": j.get("take"),
           "ad": j.get("ad"), "profile": j.get("profile") or AYAR["profil"], "max_kredi": j.get("max_kredi"),
           "indir": indir, "kuru": bool(j.get("kuru")),
           "karakterler": [str(x) for x in j.get("karakterler", [])], "karakter_projesi": kproje or None}
    return out, hata


def istem_sorunu(prompt):
    """A prompt Flow's composer would turn into something else (same rule as eklenti/saf.js istemSorunu)."""
    if "@" in prompt:
        return "the prompt holds '@' (Flow opens its asset picker on it); write 'at' instead"
    if prompt.lstrip().startswith("/"):
        return "the prompt starts with '/' (Flow opens its command list on it)"
    return None


# ---------------------------------------------------------------- queue operations (all under Kilit)

def ekle(dosya):
    """Queue the jobs of a jobs file. A job id already queued or in flight is refused; a finished one is replaced."""
    veri = oku_json(dosya, None)
    if veri is None:
        raise SystemExit(f"cannot read {dosya} as JSON")
    varsayilan, isler = ({}, veri) if isinstance(veri, list) else (veri.get("defaults", {}), veri.get("isler", []))
    taban = os.path.dirname(os.path.abspath(dosya))
    temiz, hatalar = [], []
    for j in isler:
        n, h = is_normalle(j, varsayilan, taban)
        temiz.append(n)
        hatalar += h
    if len({j["id"] for j in temiz}) != len(temiz):
        hatalar.append("the same id twice in the file")
    with Kilit():
        k = kuyruk_oku()
        for j in temiz:
            eski = k["isler"].get(j["id"])
            if eski and eski["durum"] not in SON:
                hatalar.append(f"{j['id']}: already {eski['durum']}")
        if hatalar:
            raise SystemExit("not queued:\n  " + "\n  ".join(hatalar))
        for j in temiz:
            j.update({"durum": "queued", "eklendi": simdi(), "deneme": 0, "gecmis": [["queued", simdi(), ""]],
                      "dosyalar": [], "sebep": None})
            k["isler"][j["id"]] = j
            if j["id"] in k["sira"]:
                k["sira"].remove(j["id"])
            k["sira"].append(j["id"])
        kuyruk_yaz(k)
    olay("ekle", isler=[j["id"] for j in temiz])
    return [j["id"] for j in temiz]


def durum_degistir(j, yeni, sebep=None, ayrinti=""):
    j["durum"] = yeni
    if sebep is not None:
        j["sebep"] = sebep
    j["gecmis"].append([yeni, round(simdi(), 3), (sebep or "") + (": " + ayrinti[:200] if ayrinti else "")])
    olay("durum", id=j["id"], durum=yeni, sebep=sebep, ayrinti=ayrinti[:300])


def al(proje=None):
    """Hand the next job to the extension, or say why not and how long to wait."""
    with Kilit():
        k = kuyruk_oku()
        b = bekleme_oku()
        ucusta = [j for j in k["isler"].values() if j["durum"] in UCUS]
        yj = k["isler"].get(k.get("yoklama") or "")
        if yj and yj["durum"] in SON:   # the probe has ended
            k["yoklama"] = None
            if not (yj["durum"] == "failed" and yj.get("sebep") == "unusual_activity"):
                k["kurtarma"] = None   # passed (or failed for another reason): back to the normal pace
                k["engel_sayisi"] = 0
                olay("kurtarma", sonuc="yoklama gecti" if yj["durum"] == "done" else "yoklama baska sebeple dustu",
                     id=yj["id"])
                kuyruk_yaz(k)
            yj = None
        kur = k.get("kurtarma") or {}
        if kur.get("temizlik") and not ucusta:
            # after "unusual activity", once the jobs in flight are down: Flow's page storage cleared + new project
            return {"is": {"id": "__temizlik__", "tur": "temizlik"}, "neden": "", "bekle": 0}
        if k.get("mola_bekliyor"):   # a person's break: look at a finished video, scroll the page
            k["mola_bekliyor"] = False
            kuyruk_yaz(k)
            return {"is": {"id": "__mola__", "tur": "mola"}, "neden": "", "bekle": 0}
        if b:
            return {"is": None, "neden": "bekleme", "bekle": round(b["bitis"] - simdi()), "bekleme": b}
        sinir = takvim_siniri(k)
        if sinir:
            return {"is": None, "neden": sinir[0], "bekle": sinir[1]}
        if kur and not kur.get("temizlik") and not k.get("yoklama") and not ucusta:
            yoklama_ekle(k)   # the wait is over: one small probe job before anything else
        if len(ucusta) >= AYAR["eszamanli"]:
            return {"is": None, "neden": "dolu", "bekle": 5}
        if any(j["durum"] == "claimed" for j in ucusta):   # one submission at a time
            return {"is": None, "neden": "gonderim_suruyor", "bekle": 3}
        kalan = k.get("sonraki_gonderim", 0) - simdi()
        if kalan > 0:
            return {"is": None, "neden": "ara", "bekle": round(kalan)}
        sirada = [k["isler"][i] for i in k["sira"] if k["isler"].get(i, {}).get("durum") == "queued"]
        yj = k["isler"].get(k.get("yoklama") or "")
        if yj:   # one probe job alone until it ends
            if yj["durum"] != "queued":
                return {"is": None, "neden": "yoklama", "bekle": 10}
            sirada = [yj]
        elif kur:
            kuyruk_yaz(k)
            return {"is": None, "neden": "kurtarma", "bekle": 10}
        if not sirada:
            return {"is": None, "neden": "bos", "bekle": 10}
        # while jobs are in flight stay in their project (the extension watches that page)
        aktif = {j.get("proje_gercek") or j.get("project") for j in ucusta}
        if ucusta:
            sirada = [j for j in sirada if not j.get("project") or j["project"] in aktif]
            if not sirada:
                return {"is": None, "neden": "baska_proje", "bekle": 10}
        j = sirada[0]
        if ucusta and not j.get("project"):   # stay in the project the jobs in flight are watched in
            j["project"] = next(iter(aktif - {None}), None)
        j["deneme"] += 1
        j["alindi"] = simdi()
        try:
            yukleme_kopyalari(j, k, proje)
        except OSError as e:   # an input file went away after the job was queued
            durum_degistir(j, "failed", "upload", f"cannot read an input image: {e}")
            j["bitti"] = simdi()
            guvenli_gunluk(j)
            kuyruk_yaz(k)
            return {"is": None, "neden": "girdi_yok", "bekle": 2}
        durum_degistir(j, "claimed", None, "probe after a block" if j["id"] == k.get("yoklama") else "")
        kuyruk_yaz(k)
        return {"is": dict(j), "neden": "", "bekle": 0}


def ref_adi(dosya):
    """A reference's name in Flow: its file name plus the start of its content's sha1. The same picture gets the same
    name in every job, so one upload per project is enough (re-uploading once left 20+ copies of one reference)."""
    h = sha1(dosya)
    kok = re.sub(r"[^A-Za-z0-9._-]+", "-", os.path.splitext(os.path.basename(dosya))[0])[:60]
    return h, f"{kok}-{h[:10]}"


def yukleme_kopyalari(j, k=None, proje=None):
    """The job's pictures for the extension. References: a copy under the stable name, and whether this project
    already holds it ("var": pick it from Flow's picker by name, no upload). The start frame differs in every clip:
    it is always uploaded, under a name of its own (<job>-<4 hex>-f)."""
    d = yol("yukle", j["id"])
    shutil.rmtree(d, ignore_errors=True)
    os.makedirs(d, exist_ok=True)
    p = proje or j.get("project") or ""
    bilinen = (k or {}).get("yuklenen", {}).get(p, {}) if p else {}
    j["ref_plan"] = []
    for r in j["refs"]:
        h, kok = ref_adi(r)
        hedef = os.path.join(d, kok + os.path.splitext(r)[1].lower())
        shutil.copyfile(r, hedef)
        j["ref_plan"].append({"sha1": h, "kok": kok, "yol": hedef, "var": h in bilinen})
    j["yukle_refs"] = [x["yol"] for x in j["ref_plan"]]
    j["plan_proje"] = p or None
    j["yukle_frame"] = None
    if j["frame"]:
        j["yukle_frame"] = os.path.join(d, f"{j['id']}-{secrets.token_hex(2)}-f{os.path.splitext(j['frame'])[1].lower()}")
        shutil.copyfile(j["frame"], j["yukle_frame"])


def yuklendi(proje, kayitlar):
    """The extension uploaded these references into this project: later jobs pick them by name."""
    if not proje or not kayitlar:
        return
    with Kilit():
        k = kuyruk_oku()
        y = k.setdefault("yuklenen", {}).setdefault(proje, {})
        for x in kayitlar:
            if x.get("sha1") and x.get("kok"):
                y[x["sha1"]] = {"kok": x["kok"], "t": round(simdi())}
        kuyruk_yaz(k)
    olay("yuklendi", proje=proje, kokler=[x.get("kok") for x in kayitlar])


def bildir(jid, yeni, sebep=None, ayrinti="", veri=None):
    """A status report from the extension. Returns the job as stored afterwards."""
    with Kilit():
        k = kuyruk_oku()
        j = k["isler"].get(jid)
        if not j:
            return {"hata": f"no job {jid}"}
        if j["durum"] in SON and yeni != "done":
            return {"hata": f"{jid} already {j['durum']}", "is": j}
        veri = veri or {}
        for a in ("proje_gercek", "fiyat"):
            if veri.get(a) is not None:
                j[a] = veri[a]
        if yeni == "submitted":
            j["gonderildi"] = simdi()
            k["ardisik_hata"] = 0
            gonderim_say(k, j)
            k["sonraki_gonderim"] = simdi() + random.uniform(AYAR["ara_min"], AYAR["ara_max"])
            durum_degistir(j, yeni, None, ayrinti)
        elif yeni == "generating":
            j.setdefault("gonderildi", None)
            j["gonderildi"] = j["gonderildi"] or simdi()   # the "submitted" report may have been lost
            if j["durum"] != "generating":
                durum_degistir(j, yeni, None, ayrinti)
            j["ilerleme"] = veri.get("ilerleme")
        elif yeni == "failed" and sebep in INSAN:
            bekleme_koy(sebep, AYAR["uzun_bekle"], ayrinti)
            durum_degistir(j, "queued", sebep, "nothing sent; waiting for a person: " + ayrinti)
            k["sira"].remove(jid)
            k["sira"].insert(0, jid)
        elif yeni == "failed" and sebep == "too_quickly" and j["deneme"] < AYAR["hizli_deneme"]:
            bekleme_koy("too_quickly", AYAR["hizli_bekle"], ayrinti)
            durum_degistir(j, "queued", sebep, "refused as too quick, back in the queue")
            k["sira"].remove(jid)
            k["sira"].insert(0, jid)
        elif yeni == "failed":
            if sebep == "unusual_activity":
                engel_kaydi(k, ayrinti)
            elif sebep == "too_quickly":
                bekleme_koy("too_quickly", AYAR["hizli_bekle"], ayrinti)
            durum_degistir(j, "failed", sebep or "other", ayrinti)
            j["bitti"] = simdi()
            if sebep in ("ui_drift", "upload") and not veri.get("gonderildi") and j["durum"] == "failed":
                k["ardisik_hata"] = k.get("ardisik_hata", 0) + 1   # failed before Generate
                if k["ardisik_hata"] >= 2:
                    bekleme_koy("ardisik_hata", AYAR["hata_bekle"], f"two jobs in a row failed before Generate: {ayrinti}")
                    k["ardisik_hata"] = 0
            guvenli_gunluk(j)
        elif yeni == "done":
            j["kimlikler"] = veri.get("kimlikler") or []
            try:
                bitir(j, veri.get("dosyalar") or [], ayrinti, k)
            except OSError as e:
                durum_degistir(j, "failed", "download", f"could not move the files: {e}")
                j["bitti"] = simdi()
        elif yeni == "queued":   # the extension gives a claimed job back untouched (project opened, recovery done)
            j["geri"] = j.get("geri", 0) + 1
            if j["geri"] > 4:   # the project never opens, or the page keeps sending it back
                durum_degistir(j, "failed", "ui_drift", "given back too often: " + ayrinti)
                j["bitti"] = simdi()
                guvenli_gunluk(j)
            else:
                durum_degistir(j, "queued", sebep, ayrinti)
                j["deneme"] = max(0, j["deneme"] - 1)
        else:
            return {"hata": f"unknown status {yeni}"}
        kuyruk_yaz(k)
        return {"is": j}


def dosya_adi(j, n):
    base = j.get("ad") or (f"{j['clip']}-{j['take']}" if j.get("clip") and j.get("take") else j["id"])
    if j["count"] == 1 and n == 1:
        return base + ".mp4"
    return f"{base}{n}.mp4" if j.get("take") else f"{base}-{n}.mp4"


def sha1(f):
    import hashlib
    h = hashlib.sha1()
    with open(f, "rb") as fh:
        for parca in iter(lambda: fh.read(1 << 20), b""):
            h.update(parca)
    return h.hexdigest()


def bitir(j, dosyalar, ayrinti="", k=None):
    """Move the downloaded takes to the job's folder (under its final names) and close the job. A file whose content
    another job already got is not taken (a download matched to the wrong job)."""
    os.makedirs(j["hedef"], exist_ok=True)
    ozet = k.setdefault("ozetler", {}) if k is not None else {}
    tasindi, eksik, kopya = [], [], []
    for n, kaynak in enumerate(dosyalar, 1):
        if not kaynak or not os.path.isfile(kaynak):
            eksik.append(kaynak)
            continue
        h = sha1(kaynak)
        if ozet.get(h) and ozet[h] != j["id"]:
            kopya.append(f"{os.path.basename(kaynak)} = {ozet[h]}")
            os.makedirs(yol("kopya"), exist_ok=True)
            shutil.move(kaynak, yol("kopya", f"{j['id']}-{n}-{h[:8]}.mp4"))
            continue
        ozet[h] = j["id"]
        hedef = os.path.join(j["hedef"], dosya_adi(j, n))
        if os.path.exists(hedef):
            kok, uz = os.path.splitext(hedef)
            hedef = f"{kok}-{int(simdi())}{uz}"
        shutil.move(kaynak, hedef)
        tasindi.append(hedef)
    j["dosyalar"] = tasindi
    j["bitti"] = simdi()
    if kopya:
        olay("kopya", id=j["id"], dosyalar=kopya)
    if tasindi and not kopya:
        durum_degistir(j, "done", None, ayrinti + (f" missing: {eksik}" if eksik else ""))
    elif kopya:
        durum_degistir(j, "failed", "download", f"another job's video came down for this job: {kopya}")
    else:
        durum_degistir(j, "failed", "download", f"no file arrived {eksik}")
    try:
        klasor = os.path.dirname(dosyalar[0]) if dosyalar else ""
        if klasor and os.path.basename(klasor) == j["id"] and not os.listdir(klasor):
            os.rmdir(klasor)
    except OSError:
        pass
    guvenli_gunluk(j)


def guvenli_gunluk(j):
    """The log row must never stop the queue (a log folder that cannot be written is reported, not raised)."""
    try:
        gunluge_yaz(j)
    except OSError as e:
        olay("gunluk_hata", id=j["id"], hata=str(e))


def kopyalari_sil(j):
    shutil.rmtree(yol("yukle", j["id"]), ignore_errors=True)


def gunluge_yaz(j):
    """One row per finished job, as a JSON Lines row (kind gen, exit 0 = done)."""
    kopyalari_sil(j)
    if not j.get("log"):
        return
    sebep = None if j["durum"] == "done" else (j.get("sebep") or "other")
    satir = {"kind": "gen", "id": j.get("clip") or j["id"], "take": j.get("take") or "", "count": j["count"],
             "try": j["deneme"], "profile": j["profile"], "mode": j["mode"], "dur": j["sec"], "res": j["res"],
             "exit": 0 if sebep is None else SEBEP_KOD.get(sebep, 1), "sebep": sebep, "why": [sebep] if sebep else [],
             "sec": round(j["bitti"] - j["gonderildi"]) if j.get("gonderildi") else None,
             "sent_at": j.get("gonderildi", 0), "files": j.get("dosyalar", []), "refs": j["refs"], "frame": j["frame"],
             "prompt": j["prompt"], "project": j.get("proje_gercek") or j.get("project"), "price": j.get("fiyat"),
             "source": "flow-kopru", "job": j["id"], "time": time.strftime("%Y-%m-%d %H:%M:%S")}
    os.makedirs(os.path.dirname(j["log"]), exist_ok=True)
    with open(j["log"], "a") as f:
        f.write(json.dumps(satir, ensure_ascii=False) + "\n")


def sure_denetle():
    """Jobs that hang: claimed but never submitted (back to the queue a few times), or sent but never finished."""
    with Kilit():
        k = kuyruk_oku()
        degisti = False
        for j in k["isler"].values():
            try:
                if j["durum"] == "claimed" and simdi() - (j.get("alindi") or 0) > AYAR["alinma_sure"]:
                    if j["deneme"] < 3:
                        durum_degistir(j, "queued", None, "claimed but never submitted: back in the queue")
                    else:
                        durum_degistir(j, "failed", "ui_drift", "claimed but never submitted")
                        j["bitti"] = simdi(); guvenli_gunluk(j)
                    degisti = True
                elif j["durum"] in ("submitted", "generating") and \
                        simdi() - (j.get("gonderildi") or j.get("alindi") or 0) > AYAR["uretim_sure"]:
                    durum_degistir(j, "failed", "timeout", "no result in time")
                    j["bitti"] = simdi(); guvenli_gunluk(j); degisti = True
            except Exception as e:   # one broken job must not stop the others
                olay("bekci_hata", id=j.get("id"), hata=repr(e)[:300])
        if degisti:
            kuyruk_yaz(k)


# ---------------------------------------------------------------- debug commands for the extension

def komut_ekle(tur, **arg):
    with Kilit():
        ks = oku_json(yol("komutlar.json"), [])
        n = max([c["n"] for c in ks] or [0]) + 1
        ks.append({"n": n, "tur": tur, "arg": arg, "t": simdi(), "durum": "bekliyor"})
        yaz_json(yol("komutlar.json"), ks[-50:])
    return n


YAYIN = ("yenile",)   # commands every loaded copy of the extension takes (one per Chrome profile)


def komut_al(istemci=None):
    with Kilit():
        ks = oku_json(yol("komutlar.json"), [])
        for c in ks:
            if c["tur"] in YAYIN:
                alan = c.setdefault("alanlar", [])
                if simdi() - c["t"] > 120 or (istemci or "anon") in alan:
                    continue
                alan.append(istemci or "anon")
                c["durum"] = "verildi"
                yaz_json(yol("komutlar.json"), ks)
                return c
            if c["durum"] == "bekliyor" and simdi() - c["t"] < 600:
                c["durum"] = "verildi"
                yaz_json(yol("komutlar.json"), ks)
                return c
    return None


def komut_sonuc(n, veri):
    """Keep a command's answer: a screenshot (data url) becomes a jpg/png, anything else a json file."""
    import base64
    os.makedirs(yol("goz"), exist_ok=True)
    ad = time.strftime("%H%M%S") + f"-{n}"
    dosya = None
    if isinstance(veri.get("resim"), str) and veri["resim"].startswith("data:image/"):
        uz = "jpg" if "jpeg" in veri["resim"][:30] else "png"
        dosya = yol("goz", f"{ad}.{uz}")
        with open(dosya, "wb") as f:
            f.write(base64.b64decode(veri["resim"].split(",", 1)[1]))
        veri = {k: v for k, v in veri.items() if k != "resim"}
    j = yol("goz", f"{ad}.json")
    yaz_json(j, veri)
    with Kilit():
        ks = oku_json(yol("komutlar.json"), [])
        for c in ks:
            if c["n"] == n:
                c.update({"durum": "bitti", "dosya": dosya or j, "json": j})
        yaz_json(yol("komutlar.json"), ks)
    return dosya or j


# ---------------------------------------------------------------- HTTP service (127.0.0.1 only)

class Isleyici(BaseHTTPRequestHandler):
    server_version = "flowq/" + SURUM
    anahtar = ""

    def log_message(self, *a):
        pass

    def cevap(self, kod, veri, tur="application/json"):
        govde = veri if isinstance(veri, bytes) else json.dumps(veri, ensure_ascii=False).encode()
        self.send_response(kod)
        self.send_header("Content-Type", tur)
        self.send_header("Content-Length", str(len(govde)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(govde)

    def yetkili(self):
        verilen = self.headers.get("X-Flowq-Anahtar", "")
        koken = self.headers.get("Origin", "")
        if koken and not koken.startswith("chrome-extension://"):
            return False
        return bool(Isleyici.anahtar) and secrets.compare_digest(verilen, Isleyici.anahtar)

    def govde(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 40 * 1024 * 1024:
            raise ValueError("body too large")
        return json.loads(self.rfile.read(n) or b"{}") if n else {}

    def do_GET(self):
        if not self.yetkili():
            return self.cevap(403, {"hata": "key"})
        Sunucu.son_istek = simdi()
        p = self.path.split("?")[0]
        if p == "/api/durum":
            k = kuyruk_oku()
            sayi = {}
            for j in k["isler"].values():
                sayi[j["durum"]] = sayi.get(j["durum"], 0) + 1
            return self.cevap(200, {"surum": SURUM, "bekleme": bekleme_oku(), "sayi": sayi, "ayar": AYAR,
                                    "sonraki_gonderim": k.get("sonraki_gonderim", 0), "simdi": simdi()})
        if p == "/api/ucus":
            k = kuyruk_oku()
            return self.cevap(200, {"isler": [j for j in k["isler"].values() if j["durum"] in UCUS]})
        if p == "/api/komut":
            q = re.search(r"[?&]istemci=([A-Za-z0-9_-]{1,40})", self.path)
            return self.cevap(200, {"komut": komut_al(q.group(1) if q else None)})
        m = re.fullmatch(r"/api/is/([A-Za-z0-9._-]+)/girdi/(\d+)", p)
        if m:
            j = kuyruk_oku()["isler"].get(m.group(1))
            if not j:
                return self.cevap(404, {"hata": "job"})
            girdiler = j["refs"] + ([j["frame"]] if j["frame"] else [])
            i = int(m.group(2))
            if i >= len(girdiler) or not os.path.isfile(girdiler[i]):
                return self.cevap(404, {"hata": "input"})
            uz = girdiler[i].lower().rsplit(".", 1)[-1]
            tur = {"png": "image/png", "webp": "image/webp"}.get(uz, "image/jpeg")
            with open(girdiler[i], "rb") as f:
                return self.cevap(200, f.read(), tur)
        return self.cevap(404, {"hata": "path"})

    def do_POST(self):
        if not self.yetkili():
            return self.cevap(403, {"hata": "key"})
        Sunucu.son_istek = simdi()
        p = self.path.split("?")[0]
        try:
            g = self.govde()
        except ValueError as e:
            return self.cevap(400, {"hata": str(e)})
        if p == "/api/al":
            return self.cevap(200, al(g.get("proje")))
        m = re.fullmatch(r"/api/is/([A-Za-z0-9._-]+)/durum", p)
        if m:
            r = bildir(m.group(1), g.get("durum"), g.get("sebep"), str(g.get("ayrinti") or ""), g.get("veri"))
            return self.cevap(200 if "hata" not in r else 409, r)
        if p == "/api/engel":   # a block seen on the page outside a job's own submission
            s = g.get("sebep")
            with Kilit():
                if s == "unusual_activity":
                    k = kuyruk_oku()
                    engel_kaydi(k, str(g.get("ayrinti") or ""))
                    kuyruk_yaz(k)
                else:
                    bekleme_koy(s or "unknown", AYAR["hizli_bekle"], str(g.get("ayrinti") or ""))
            return self.cevap(200, {"bekleme": bekleme_oku()})
        if p == "/api/yuklendi":
            yuklendi(g.get("proje"), g.get("kayitlar") or [])
            return self.cevap(200, {"ok": True})
        if p == "/api/temizlik":   # the extension cleared Flow's page storage and opened a new project
            temizlik_bitti(g.get("proje"))
            return self.cevap(200, {"ok": True})
        if p == "/api/olay":
            olay("eklenti", **{k: v for k, v in g.items() if k not in ("t", "tur")})
            return self.cevap(200, {"ok": True})
        m = re.fullmatch(r"/api/komut/(\d+)/sonuc", p)
        if m:
            return self.cevap(200, {"dosya": komut_sonuc(int(m.group(1)), g)})
        return self.cevap(404, {"hata": "path"})


class Sunucu:
    son_istek = 0


def serve(port, kapan_dk):
    anahtar_yolu = yol("anahtar")
    if not os.path.isfile(anahtar_yolu):
        raise SystemExit("no key yet: run `flowq kur` first")
    Isleyici.anahtar = open(anahtar_yolu).read().strip()
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Isleyici)
    httpd.daemon_threads = True
    olay("servis", durum="basladi", port=port, pid=os.getpid())
    basladi = simdi()
    print(f"flowq {SURUM} on http://127.0.0.1:{port} (pid {os.getpid()}), state {DURUM}", flush=True)

    def bekci():
        while True:
            time.sleep(15)
            try:
                sure_denetle()
                k = kuyruk_oku()
                acik = [j for j in k["isler"].values() if j["durum"] not in SON]
                if kapan_dk and not acik and simdi() - max(k.get("degisti", 0), basladi) > kapan_dk * 60:
                    print("every job finished: closing", flush=True)
                    olay("servis", durum="kapandi", neden="bos")
                    httpd.shutdown()
                    return
            except Exception as e:   # keep the watchdog alive whatever one round hits
                olay("servis", durum="bekci_hata", hata=repr(e)[:300])

    threading.Thread(target=bekci, daemon=True).start()
    try:
        httpd.serve_forever(poll_interval=1)
    except KeyboardInterrupt:
        olay("servis", durum="kapandi", neden="ctrl-c")
    httpd.server_close()


# ---------------------------------------------------------------- CLI

def kur(port, kopya=None, hesaplar=None):
    """Create the state folder and the shared key, and write the extension's config. With a copy folder the
    extension files are copied there first (one copy per Chrome profile / Google account, each with its own port)."""
    os.makedirs(DURUM, exist_ok=True)
    p = yol("anahtar")
    if not os.path.isfile(p):
        with open(p, "w") as f:
            f.write(secrets.token_urlsafe(24))
        os.chmod(p, 0o600)
    anahtar = open(p).read().strip()
    hedef = EKLENTI
    if kopya:
        hedef = os.path.abspath(os.path.expanduser(kopya))
        os.makedirs(hedef, exist_ok=True)
        for f in os.listdir(EKLENTI):
            if f != "ayar.json" and os.path.isfile(os.path.join(EKLENTI, f)):
                shutil.copyfile(os.path.join(EKLENTI, f), os.path.join(hedef, f))
    ayar = {"port": port, "anahtar": anahtar}
    eski = oku_json(os.path.join(hedef, "ayar.json"), {})
    if hesaplar is None and eski.get("hesaplar"):
        hesaplar = eski["hesaplar"]
    if hesaplar:   # only these Google accounts take jobs (the extension reads the signed-in account from Flow's page)
        ayar["hesaplar"] = [h.strip().lower() for h in hesaplar if h.strip()]
    yaz_json(os.path.join(hedef, "ayar.json"), ayar)
    yaz_json(yol("port.json"), {"port": port, "eklenti": hedef})
    print(f"key in {p}; extension config {os.path.join(hedef, 'ayar.json')} (port {port})")
    print(f"load the extension folder once: {hedef}")


def saat(t):
    return time.strftime("%H:%M:%S", time.localtime(t)) if t else "-"


def durum_yaz(as_json=False):
    k = kuyruk_oku()
    b = bekleme_oku()
    if as_json:
        print(json.dumps({"bekleme": b, "isler": [k["isler"][i] for i in k["sira"] if i in k["isler"]]},
                         ensure_ascii=False, indent=1))
        return
    if b and b["sebep"] == "durduruldu":
        print(f"STOPPED: {b['ayrinti']} -> a person decides; then `flowq bekleme --temizle`")
    elif b:
        print(f"PAUSED until {b['bitis_saat']} ({b['sebep']}, {round((b['bitis'] - simdi()) / 60)} min left)")
    if k.get("kurtarma"):
        print(f"recovery after a block: step {k['kurtarma'].get('adim')}, "
              f"{'cleanup and new project pending' if k['kurtarma'].get('temizlik') else 'probe next'}")
    kalan = k.get("sonraki_gonderim", 0) - simdi()
    if kalan > 0:
        print(f"next submission no earlier than in {round(kalan)} s")
    print(f"{'id':24} {'state':10} {'mode':11} {'res':5} {'sec':>3} {'n':>1} {'sent':8} {'took':>5}  reason/files")
    for i in k["sira"]:
        j = k["isler"].get(i)
        if not j:
            continue
        sure = round((j.get("bitti") or simdi()) - j["gonderildi"]) if j.get("gonderildi") else None
        son = j["sebep"] or ""
        if j["durum"] == "done":
            son = ", ".join(os.path.basename(f) for f in j["dosyalar"])
        elif j["durum"] == "generating" and j.get("ilerleme") is not None:
            son = f"{j['ilerleme']}%"
        print(f"{j['id'][:24]:24} {j['durum']:10} {j['mode']:11} {j['res']:5} {j['sec']:>3} {j['count']:>1} "
              f"{saat(j.get('gonderildi')):8} {sure if sure is not None else '-':>5}  {son}")


def bekle(ids, sure):
    bitis = simdi() + sure
    gorulen = {}
    while True:
        k = kuyruk_oku()
        eksik = [i for i in ids if i not in k["isler"]]
        if eksik:
            print(f"unknown job(s): {' '.join(eksik)}")
            return 1
        for i in ids:
            j = k["isler"][i]
            if gorulen.get(i) != j["durum"]:
                gorulen[i] = j["durum"]
                print(f"{saat(simdi())} {i}: {j['durum']} {j.get('sebep') or ''}".rstrip(), flush=True)
        if all(k["isler"][i]["durum"] in SON for i in ids):
            kotu = [i for i in ids if k["isler"][i]["durum"] != "done"]
            for i in ids:
                j = k["isler"][i]
                print(f"  {i}: {j['durum']} {' '.join(j['dosyalar']) if j['durum'] == 'done' else j.get('sebep') or ''}")
            return 1 if kotu else 0
        if simdi() > bitis:
            print("time is up; still open: " + " ".join(i for i in ids if k["isler"][i]["durum"] not in SON))
            return 2
        time.sleep(5)


def rapor(ids=None, as_json=False):
    """Measure a batch: how many jobs flew at once, how long it took, the blocks, the files (with their size)."""
    k = kuyruk_oku()
    isler = [k["isler"][i] for i in (ids or k["sira"]) if i in k["isler"]]
    if not isler:
        print("no jobs"); return 1
    satir, araliklar = [], []
    for j in isler:
        g = {d: t for d, t, _ in j["gecmis"]}
        bas, son = j.get("gonderildi"), j.get("bitti")
        if bas:
            araliklar.append((bas, son or simdi()))
        boy = []
        for f in j.get("dosyalar", []):
            boy.append(boyut(f))
        satir.append({"id": j["id"], "mode": j["mode"], "state": j["durum"], "reason": j.get("sebep"),
                      "claimed": saat(j.get("alindi")), "sent": saat(bas), "ended": saat(son),
                      "took_s": round(son - bas) if bas and son else None, "price": j.get("fiyat"),
                      "files": [os.path.basename(f) for f in j.get("dosyalar", [])], "size": boy, "tries": j["deneme"]})
    noktalar = sorted([(a, 1) for a, _ in araliklar] + [(b, -1) for _, b in araliklar])
    en_cok = n = 0
    for _, d in noktalar:
        n += d
        en_cok = max(en_cok, n)
    ilk = min(j["eklendi"] for j in isler)
    son = max((j.get("bitti") or simdi()) for j in isler)
    engel = [json.loads(l) for l in open(yol("olaylar.jsonl"))] if os.path.exists(yol("olaylar.jsonl")) else []
    engel = [e for e in engel if e.get("tur") == "bekleme" and ilk <= e["t"] <= son]
    ozet = {"jobs": len(isler), "done": sum(j["durum"] == "done" for j in isler), "max_in_flight": en_cok,
            "total_s": round(son - ilk), "from": saat(ilk), "to": saat(son),
            "blocks": [{"t": e["zaman"], "reason": e.get("sebep")} for e in engel], "rows": satir}
    if as_json:
        print(json.dumps(ozet, ensure_ascii=False, indent=1)); return 0
    print(f"{ozet['jobs']} jobs, {ozet['done']} done, at most {en_cok} in flight, {ozet['total_s']} s "
          f"({ozet['from']} -> {ozet['to']}), blocks: {ozet['blocks'] or 'none'}")
    for r in satir:
        print(f"  {r['id']:22} {r['state']:9} sent {r['sent']} ended {r['ended']} took {r['took_s']} s "
              f"price {r['price']} tries {r['tries']} {r['reason'] or ''} {' '.join(r['files'])} {' '.join(r['size'])}")
    return 0


def boyut(f):
    """WxH and seconds of a video with ffprobe (when it is installed)."""
    import subprocess
    for ff in ("/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"):
        if os.path.exists(ff) and os.path.exists(f):
            try:
                o = subprocess.run([ff, "-v", "error", "-select_streams", "v:0", "-show_entries",
                                    "stream=width,height:format=duration", "-of", "csv=p=0:s=x", f],
                                   capture_output=True, text=True, timeout=30).stdout.split()
                return "/".join(o)
            except (OSError, subprocess.SubprocessError):
                return "?"
    return "?"


def yeniden(ids):
    with Kilit():
        k = kuyruk_oku()
        for i in ids:
            j = k["isler"].get(i)
            if not j or j["durum"] not in ("failed", "cancelled"):
                print(f"{i}: not failed/cancelled, left alone")
                continue
            j.update({"deneme": 0, "dosyalar": [], "sebep": None, "gonderildi": None, "bitti": None, "geri": 0})
            durum_degistir(j, "queued", None, "requeued by hand")
            k["sira"].remove(i)
            k["sira"].append(i)
        kuyruk_yaz(k)


def iptal(ids):
    with Kilit():
        k = kuyruk_oku()
        for i in ids:
            j = k["isler"].get(i)
            if j and j["durum"] == "queued":
                durum_degistir(j, "cancelled", "by_hand")
            else:
                print(f"{i}: {'unknown' if not j else j['durum']}; only queued jobs can be cancelled")
        kuyruk_yaz(k)


SES_AD = r"[A-Za-z0-9 ._-]{1,40}"
KULLANIM_KARAKTER = (
    "usage: flowq karakter-kur --ad <name> --foto /abs/portre.png [--govde ..] [--ses <voice> | --ozel-ses-ad .. --taban .. "
    "--tarif ..] [--kisilik .. | --kisilik-dosya ..] [--proje <id>] [--kaydet f.json]\n"
    "       flowq karakter-kur --kimlik <id> [--proje <id>] (--ses <voice> | --ozel-ses-ad \"<name>\" --taban <preset> "
    "--tarif \"<performance>\" [--ornek \"<line, 120 chars>\"] [--ornek-kaydet /abs/onizleme.wav])\n"
    "       flowq karakter-kur --oku --kimlik <id> [--proje <id>]")


def ozel_sesler():
    """Custom voices made here: {voice id: {ad, taban, tarif, ornek, proje, t}} (Flow does not show a voice's base)."""
    return oku_json(yol("ozel-sesler.json"), {})


def onizleme_tasi(kaynak, hedef):
    """Move the downloaded preview to the path asked for; another extension than the file's is converted by ffmpeg."""
    os.makedirs(os.path.dirname(hedef), exist_ok=True)
    if os.path.splitext(kaynak)[1].lower() == os.path.splitext(hedef)[1].lower():
        shutil.move(kaynak, hedef)
        return hedef
    ff = shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.exists(p)), None)
    if not ff:
        yeni = os.path.splitext(hedef)[0] + os.path.splitext(kaynak)[1]
        shutil.move(kaynak, yeni)
        return yeni
    r = subprocess.run([ff, "-v", "error", "-y", "-i", kaynak, "-t", "60", hedef], capture_output=True, text=True, timeout=120)
    if r.returncode:
        raise SystemExit(f"ffmpeg could not convert the preview: {r.stderr[-300:]}")
    os.remove(kaynak)
    return hedef


def karakter_kur(args):
    """Queue a `karakter` command for the extension and wait for its answer (a character takes 1-3 minutes)."""
    oku = "--oku" in args
    kimlik = secenek("--kimlik")
    arg = {"proje": secenek("--proje")}
    ses, ozel = secenek("--ses"), secenek("--ozel-ses-ad")
    kaydet_onizleme = secenek("--ornek-kaydet")
    if ses and ozel:
        raise SystemExit("--ses (a preset or an already saved voice) or --ozel-ses-ad (a new custom voice), not both")
    if ozel:
        taban, tarif, ornek = secenek("--taban"), secenek("--tarif"), secenek("--ornek")
        if not taban or not tarif:
            raise SystemExit("--ozel-ses-ad needs --taban <preset voice> and --tarif \"<how it should sound>\"")
        if not re.fullmatch(SES_AD, ozel):
            raise SystemExit("--ozel-ses-ad: letters, digits, space . _ - (up to 40; --ses picks it by this name later)")
        if ornek and len(ornek) > 120:
            raise SystemExit(f"--ornek: at most 120 characters (Flow's limit), this one has {len(ornek)}")
        o = {"ad": ozel, "taban": taban, "tarif": tarif, "ornek": ornek}
        if kaydet_onizleme:
            kaydet_onizleme = os.path.abspath(os.path.expanduser(kaydet_onizleme))
            if not os.path.isdir(os.path.dirname(kaydet_onizleme)):
                raise SystemExit(f"--ornek-kaydet: no such folder: {os.path.dirname(kaydet_onizleme)}")
            o["onizleme"] = "flow-kopru/ses/" + re.sub(r"[^A-Za-z0-9._-]+", "-", ozel) + "-onizleme"
        arg["ozelSes"] = o
    elif any(secenek(x) for x in ("--taban", "--tarif", "--ornek")) or kaydet_onizleme:
        raise SystemExit("--taban, --tarif, --ornek and --ornek-kaydet go with --ozel-ses-ad")
    if oku:
        if not kimlik:
            raise SystemExit("usage: flowq karakter-kur --oku --kimlik <entity id> [--proje <id>]")
        arg.update({"oku": True, "kimlik": kimlik})
    elif kimlik:   # an existing character: only its voice changes
        if not re.fullmatch(r"[0-9a-f-]{36}", kimlik):
            raise SystemExit("--kimlik: the character's entity id (36 characters)")
        if not ses and not ozel:
            raise SystemExit(KULLANIM_KARAKTER)
        if any(secenek(x) for x in ("--ad", "--foto", "--govde", "--kisilik", "--kisilik-dosya", "--kaydet")):
            raise SystemExit("with --kimlik only the voice changes; --ad, --foto, --govde, --kisilik and --kaydet are for a new character")
        arg.update({"kimlik": kimlik, "ses": ses})
    else:
        ad, foto = secenek("--ad"), secenek("--foto")
        if not ad or not foto:
            raise SystemExit(KULLANIM_KARAKTER)
        if not re.fullmatch(r"[A-Za-z0-9 ._-]{1,40}", ad):
            raise SystemExit("--ad: letters, digits, space . _ - (the jobs' karakterler field picks it by this name)")
        kisilik = secenek("--kisilik")
        if secenek("--kisilik-dosya"):
            with open(os.path.expanduser(secenek("--kisilik-dosya")), encoding="utf-8") as f:
                kisilik = f.read().strip()
        arg.update({"ad": ad, "ses": ses, "kisilik": kisilik})
        for alan, deger in (("foto", foto), ("govde", secenek("--govde"))):
            if deger:
                yol_ = os.path.abspath(os.path.expanduser(deger))
                if not os.path.isfile(yol_):
                    raise SystemExit(f"--{alan}: no such file: {yol_}")
                arg[alan] = yol_
    ucusta = [j["id"] for j in kuyruk_oku()["isler"].values() if j["durum"] in UCUS]
    if ucusta:
        raise SystemExit("jobs are in flight (" + ", ".join(ucusta) + "); set the character up when they are done")
    n = komut_ekle("karakter", **{k: v for k, v in arg.items() if v is not None})
    print(f"command {n} (karakter) queued; waiting up to 330 s for the extension", flush=True)
    for _ in range(330):
        time.sleep(1)
        c = next((c for c in oku_json(yol("komutlar.json"), []) if c["n"] == n), None)
        if c and c["durum"] == "bitti":
            r = oku_json(c["json"], {})
            if r.get("ok") and ozel:
                if r.get("sesKimlik"):   # Flow shows no base voice for a custom one: keep what it was made from
                    with Kilit():
                        d = ozel_sesler()
                        d[r["sesKimlik"]] = {"ad": ozel, "taban": arg["ozelSes"]["taban"], "tarif": arg["ozelSes"]["tarif"],
                                             "ornek": arg["ozelSes"]["ornek"], "proje": r.get("proje") or arg["proje"], "t": simdi()}
                        yaz_json(yol("ozel-sesler.json"), d)
                if kaydet_onizleme and r.get("onizleme"):
                    r["onizleme"] = onizleme_tasi(r["onizleme"], kaydet_onizleme)
            if r.get("ok") and oku and r.get("sesOzel"):
                d = ozel_sesler()
                k = d.get(r.get("sesKimlik") or "") or next((v for v in d.values() if v["ad"].lower() == (r.get("ses") or "").lower()), None)
                r["sesTaban"] = k["taban"] if k else None   # None: made elsewhere, Flow does not say
            print(json.dumps(r, ensure_ascii=False, indent=1))
            if not r.get("ok"):
                return 1
            if not oku and not kimlik and secenek("--kaydet"):
                f = os.path.abspath(os.path.expanduser(secenek("--kaydet")))
                d = oku_json(f, {})
                d[arg["ad"]] = r["kimlik"]
                yaz_json(f, d)
                print(f"{arg['ad']} = {r['kimlik']} -> {f}")
            olay("karakter", ad=arg.get("ad") or r.get("ad"), kimlik=r.get("kimlik"), proje=r.get("proje"), oku=oku,
                 ses=r.get("ses"), ozel_ses=bool(ozel))
            return 0
    print("no answer (is the service running, the extension loaded and a Flow tab open?)")
    return 2


def secenek(ad, varsayilan=None, tip=str):
    return tip(sys.argv[sys.argv.index(ad) + 1]) if ad in sys.argv else varsayilan


def main():
    if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help", "help"):
        print(__doc__)
        return 0
    cmd, args = sys.argv[1], [a for a in sys.argv[2:]]
    port = secenek("--port", oku_json(yol("port.json"), {}).get("port", VARSAYILAN_PORT), int)
    if cmd == "kur":
        h = secenek("--hesap")
        kur(port, secenek("--eklenti-kopya"), h.split(",") if h else None)
    elif cmd in ("serve", "baslat"):
        if "--eszamanli" in args:
            AYAR["eszamanli"] = max(1, min(5, secenek("--eszamanli", 3, int)))
        if "--bildir" in args:   # e.g. --bildir "/path/to/notify.sh"
            AYAR["bildir_komut"] = secenek("--bildir")
        if "--profil" in args:
            AYAR["profil"] = secenek("--profil")
        if "--gunluk" in args:   # takes per account per day
            AYAR["gunluk_ust"] = secenek("--gunluk", 120, int)
        if "--sessiz" in args:   # e.g. --sessiz 3-8, or --sessiz yok
            v = secenek("--sessiz")
            AYAR["sessiz"] = None if v in ("yok", "0", "none") else tuple(int(x) for x in v.split("-"))
        if "--hata-bekle" in args:   # seconds of pause after two jobs in a row failed before Generate
            AYAR["hata_bekle"] = secenek("--hata-bekle", 900, int)
        if "--ara" in args:   # e.g. --ara 10-30 (seconds between two submissions)
            a, b = (int(x) for x in secenek("--ara").split("-"))
            AYAR["ara_min"], AYAR["ara_max"] = min(a, b), max(a, b)
        serve(port, secenek("--kapan", 10, float))
    elif cmd in ("add", "ekle"):
        if not args:
            raise SystemExit("usage: flowq add isler.json")
        print("queued: " + " ".join(ekle(args[0])))
    elif cmd == "durum":
        durum_yaz("--json" in args)
    elif cmd == "bekle":
        ids = [a for a in args if not a.startswith("--") and a != secenek("--sure")]
        return bekle(ids, secenek("--sure", 3600, float))
    elif cmd == "rapor":
        return rapor([a for a in args if not a.startswith("--")] or None, "--json" in args)
    elif cmd == "yeniden":
        yeniden(args)
    elif cmd == "iptal":
        iptal(args)
    elif cmd == "bekleme":
        if "--temizle" in args:
            try:
                os.remove(yol("bekleme.json"))
                olay("bekleme", sebep="temizlendi")
            except OSError:
                pass
            with Kilit():   # a person cleared it: the block episode is over too
                k = kuyruk_oku()
                k["kurtarma"], k["engel_sayisi"], k["yoklama"] = None, 0, None
                kuyruk_yaz(k)
        print(json.dumps(bekleme_oku(), ensure_ascii=False) if bekleme_oku() else "no pause")
    elif cmd in ("karakter-kur", "karakter"):
        return karakter_kur(args)
    elif cmd in ("goz", "dom", "yenile", "sekme", "one", "dene", "sekmekapat"):
        arg = {"secici": secenek("--secici"), "kapsam": secenek("--kapsam") or secenek("--secici")}
        for a in ("tikla", "tus", "mod", "sira", "adim", "bekle", "deger"):
            if "--" + a in args:
                arg[a] = secenek("--" + a)
        n = komut_ekle(cmd, **arg)
        print(f"command {n} ({cmd}) queued; waiting up to 60 s for the extension")
        for _ in range(60):
            time.sleep(1)
            c = next((c for c in oku_json(yol("komutlar.json"), []) if c["n"] == n), None)
            if c and c["durum"] == "bitti":
                print(c["dosya"])
                return 0
            if cmd == "yenile" and c and c["durum"] == "verildi":
                print("the extension took it and reloads")
                return 0
        print("no answer (is the extension loaded and a Flow tab open?)")
        return 2
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
