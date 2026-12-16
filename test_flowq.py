"""Queue rules of flowq without a browser: python3 -m unittest test_flowq (from the repo folder)."""
import importlib
import json
import os
import sys
import tempfile
import time
import unittest
import urllib.request
import threading


class Kuyruk(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        os.environ["FLOWQ_DIR"] = os.path.join(self.tmp, "durum")
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import flowq
        self.q = importlib.reload(flowq)
        self.q.AYAR.update(sessiz=None, mola_her=(1000, 1000))   # the clock and breaks are tested on their own
        self.png = os.path.join(self.tmp, "a.png")
        with open(self.png, "wb") as f:
            f.write(b"\x89PNG fake")
        self.log = os.path.join(self.tmp, "out", "log.jsonl")

    def isler(self, isler, defaults=None):
        p = os.path.join(self.tmp, f"isler{time.time_ns()}.json")
        with open(p, "w") as f:
            json.dump({"defaults": defaults or {}, "isler": isler}, f)
        return self.q.ekle(p)

    def test_validation(self):
        with self.assertRaises(SystemExit) as e:
            self.isler([{"id": "a b", "prompt": ""}, {"id": "x", "mode": "ingredients", "prompt": "p"},
                        {"id": "y", "prompt": "p", "sec": 20, "res": "1080p"},
                        {"id": "z", "prompt": "p", "karakterler": ["E1"]}])
        msg = str(e.exception)
        for part in ("letters", "empty prompt", "1-6 refs", "sec 20", "res 1080p", "z: characters work in ingredients"):
            self.assertIn(part, msg)
        self.assertEqual(self.q.kuyruk_oku()["isler"], {})

    def test_prompt_and_character_project_rules(self):
        with self.assertRaises(SystemExit) as e:
            self.isler([{"id": "a", "prompt": "meet me @ the bar"}, {"id": "b", "prompt": " /video a cat"},
                        {"id": "c", "mode": "ingredients", "refs": [self.png], "prompt": "p", "karakter_projesi": "Cast Room"}])
        msg = str(e.exception)
        for part in ("a: the prompt holds '@'", "b: the prompt starts with '/'", "c: karakter_projesi without karakterler"):
            self.assertIn(part, msg)
        self.isler([{"id": "d", "mode": "ingredients", "prompt": "open 24/7", "karakterler": ["Nadya"],
                     "karakter_projesi": "  Cast   Room v4 "}, {"id": "e", "prompt": "p"}])
        k = self.q.kuyruk_oku()["isler"]
        self.assertEqual(k["d"]["karakter_projesi"], "Cast Room v4")
        self.assertIsNone(k["e"]["karakter_projesi"])
        self.assertEqual(self.q.al()["is"]["karakter_projesi"], "Cast Room v4")   # handed to the extension

    def test_extension_pure_helpers(self):
        """eklenti/saf.js through node (skipped where node is missing, e.g. the Mac mini)."""
        import shutil
        import subprocess
        node = shutil.which("node") or shutil.which("nodejs")
        if not node:
            self.skipTest("node is not installed")
        d = os.path.dirname(os.path.abspath(__file__))
        r = subprocess.run([node, os.path.join(d, "test_saf.js")], cwd=d, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_character_setup_command(self):
        kayit = os.path.join(self.tmp, "karakter.json")
        argv = sys.argv
        try:
            sys.argv = ["flowq", "karakter-kur", "--ad", "Mira", "--foto", os.path.join(self.tmp, "yok.png")]
            with self.assertRaises(SystemExit) as e:
                self.q.karakter_kur(sys.argv[2:])
            self.assertIn("no such file", str(e.exception))
            sys.argv = ["flowq", "karakter-kur", "--ad", "Mira", "--foto", self.png, "--ses", "Despina",
                        "--proje", "11111111-1111-4111-8111-111111111111", "--kaydet", kayit]

            def eklenti():   # the extension takes the command and answers it
                for _ in range(50):
                    time.sleep(0.1)
                    c = self.q.komut_al("t")
                    if c:
                        self.assertEqual(c["tur"], "karakter")
                        self.assertEqual(c["arg"]["foto"], self.png)
                        self.assertEqual(c["arg"]["ses"], "Despina")
                        self.q.komut_sonuc(c["n"], {"ok": True, "kimlik": "44444444-4444-4444-8444-444444444444", "ad": "Mira"})
                        return
            t = threading.Thread(target=eklenti)
            t.start()
            self.assertEqual(self.q.karakter_kur(sys.argv[2:]), 0)
            t.join()
            self.assertEqual(json.load(open(kayit)), {"Mira": "44444444-4444-4444-8444-444444444444"})
            # never while a job is in flight
            self.isler([{"id": "j1", "prompt": "p"}], {"log": self.log})
            self.q.al()
            with self.assertRaises(SystemExit) as e:
                self.q.karakter_kur(sys.argv[2:])
            self.assertIn("in flight", str(e.exception))
        finally:
            sys.argv = argv

    def test_character_voice_command(self):
        import contextlib
        import io
        kim = "55555555-5555-4555-8555-555555555555"
        argv = sys.argv
        try:
            for bad, msg in ((["--kimlik", kim, "--ses", "Despina", "--ad", "X"], "only the voice changes"),
                             (["--kimlik", kim, "--ozel-ses-ad", "Ses A", "--tarif", "low"], "needs --taban"),
                             (["--kimlik", kim, "--ozel-ses-ad", "Ses A", "--taban", "Despina", "--tarif", "low",
                               "--ornek", "x" * 121], "at most 120"),
                             (["--kimlik", kim, "--ses", "Despina", "--ozel-ses-ad", "Ses A"], "not both"),
                             (["--kimlik", kim, "--taban", "Despina"], "go with --ozel-ses-ad"),
                             (["--kimlik", kim], "usage"),
                             (["--kimlik", kim, "--ozel-ses-ad", "Ses/A", "--taban", "Despina", "--tarif", "low"], "letters")):
                sys.argv = ["flowq", "karakter-kur"] + bad
                with self.assertRaises(SystemExit) as e:
                    self.q.karakter_kur(sys.argv[2:])
                self.assertIn(msg, str(e.exception), bad)
            indirilen = os.path.join(self.tmp, "indirilen.wav")
            with open(indirilen, "wb") as f:
                f.write(b"RIFF fake")
            hedef = os.path.join(self.tmp, "ses", "onizleme.wav")
            os.makedirs(os.path.dirname(hedef))
            sys.argv = ["flowq", "karakter-kur", "--kimlik", kim, "--proje", "11111111-1111-4111-8111-111111111111",
                        "--ozel-ses-ad", "Ses A", "--taban", "Despina", "--tarif", "low and warm", "--ornek", "Hello there.",
                        "--ornek-kaydet", hedef]
            ses_id = "22222222-2222-4222-8222-222222222222"

            def eklenti(cevap, denet):
                for _ in range(50):
                    time.sleep(0.1)
                    c = self.q.komut_al("t")
                    if c:
                        denet(c["arg"])
                        self.q.komut_sonuc(c["n"], cevap)
                        return

            def denet(a):
                self.assertEqual(a["kimlik"], kim)
                self.assertNotIn("ad", a)
                self.assertEqual(a["ozelSes"]["taban"], "Despina")
                self.assertEqual(a["ozelSes"]["ornek"], "Hello there.")
                self.assertEqual(a["ozelSes"]["onizleme"], "flow-kopru/ses/Ses-A-onizleme")
            t = threading.Thread(target=eklenti, args=({"ok": True, "kimlik": kim, "ses": "Ses A", "sesKimlik": ses_id,
                                                        "onizleme": indirilen}, denet))
            t.start()
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(self.q.karakter_kur(sys.argv[2:]), 0)
            t.join()
            self.assertTrue(os.path.exists(hedef))
            self.assertFalse(os.path.exists(indirilen))
            self.assertEqual(self.q.ozel_sesler()[ses_id]["taban"], "Despina")
            # --oku names the base voice from what was recorded (Flow itself does not show it)
            sys.argv = ["flowq", "karakter-kur", "--oku", "--kimlik", kim]
            t = threading.Thread(target=eklenti, args=({"ok": True, "kimlik": kim, "ses": "Ses A", "sesOzel": True,
                                                        "sesKimlik": ses_id, "sesTarif": "low and warm"}, lambda a: None))
            t.start()
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(self.q.karakter_kur(sys.argv[2:]), 0)
            t.join()
            r = json.loads(out.getvalue().split("\n", 1)[1])
            self.assertEqual(r["sesTaban"], "Despina")
        finally:
            sys.argv = argv

    def test_concurrency_pacing_and_pause(self):
        self.q.AYAR.update(eszamanli=2, ara_min=0, ara_max=0)
        self.isler([{"id": f"j{i}", "prompt": "p"} for i in range(4)])
        a = self.q.al()
        self.assertEqual(a["is"]["id"], "j0")
        self.assertEqual(self.q.al()["neden"], "gonderim_suruyor")   # one submission at a time
        self.q.bildir("j0", "submitted")
        self.assertEqual(self.q.al()["is"]["id"], "j1")
        self.q.bildir("j1", "submitted")
        self.assertEqual(self.q.al()["neden"], "dolu")                # N in flight
        self.q.bildir("j0", "failed", "unusual_activity", "Flow said unusual activity")
        r = self.q.al()
        self.assertEqual(r["neden"], "bekleme")
        self.assertGreater(r["bekle"], 800)   # 15 min after a first block
        self.assertTrue(os.path.isfile(os.path.join(os.environ["FLOWQ_DIR"], "bekleme.json")))

    def test_gap_between_submissions(self):
        self.q.AYAR.update(ara_min=10, ara_max=30)
        self.isler([{"id": "a", "prompt": "p"}, {"id": "b", "prompt": "p"}])
        self.q.al()
        self.q.bildir("a", "submitted")
        r = self.q.al()
        self.assertEqual(r["neden"], "ara")
        self.assertTrue(10 <= r["bekle"] <= 30)

    def test_too_quickly_requeues_then_fails(self):
        self.q.AYAR.update(ara_min=0, ara_max=0, hizli_deneme=2)
        self.isler([{"id": "a", "prompt": "p"}])
        self.q.al(); self.q.bildir("a", "failed", "too_quickly")
        self.assertEqual(self.q.kuyruk_oku()["isler"]["a"]["durum"], "queued")
        os.remove(os.path.join(os.environ["FLOWQ_DIR"], "bekleme.json"))
        self.q.al(); self.q.bildir("a", "failed", "too_quickly")
        self.assertEqual(self.q.kuyruk_oku()["isler"]["a"]["durum"], "failed")

    def test_done_moves_files_and_logs(self):
        self.q.AYAR.update(ara_min=0, ara_max=0)
        hedef = os.path.join(self.tmp, "out", "klip")
        self.isler([{"id": "k1-a", "clip": "k1", "take": "a", "mode": "ingredients", "refs": [self.png],
                     "prompt": "p", "count": 2, "hedef": hedef, "log": self.log, "res": "360p", "sec": 5}])
        self.q.al()
        self.q.bildir("k1-a", "submitted")
        indir = os.path.join(self.tmp, "Downloads", "flow-kopru", "k1-a")
        os.makedirs(indir)
        files = []
        for n in (1, 2):
            f = os.path.join(indir, f"k1-a-{n}.mp4")
            with open(f, "w") as fh:
                fh.write("x")
            files.append(f)
        r = self.q.bildir("k1-a", "done", veri={"dosyalar": files})
        self.assertEqual(r["is"]["durum"], "done")
        self.assertEqual(sorted(os.listdir(hedef)), ["k1-a1.mp4", "k1-a2.mp4"])
        self.assertFalse(os.path.exists(indir))
        row = json.loads(open(self.log).read().splitlines()[-1])
        self.assertEqual((row["kind"], row["id"], row["take"], row["exit"], row["count"]), ("gen", "k1", "a", 0, 2))
        self.assertEqual(len(row["files"]), 2)

    def test_failed_row_has_reason(self):
        self.isler([{"id": "x", "prompt": "p", "log": self.log}])
        self.q.al(); self.q.bildir("x", "submitted"); self.q.bildir("x", "failed", "unsafe", "filter")
        row = json.loads(open(self.log).read().splitlines()[-1])
        self.assertEqual((row["exit"], row["sebep"]), (20, "unsafe"))

    def bekleme_bitir(self):
        os.remove(os.path.join(os.environ["FLOWQ_DIR"], "bekleme.json"))

    def test_unusual_activity_graduated_recovery(self):
        self.q.AYAR.update(eszamanli=3, ara_min=0, ara_max=0)
        pid = "33333333-3333-4333-8333-333333333333"
        self.isler([{"id": f"j{i}", "prompt": "p", "project": pid} for i in range(4)])
        self.isler([{"id": "c1", "mode": "ingredients", "prompt": "p", "project": pid, "karakterler": ["E1"]},
                    {"id": "c2", "mode": "ingredients", "prompt": "p", "project": pid, "karakterler": ["E1"],
                     "karakter_projesi": "Cast"}])
        self.q.al(); self.q.bildir("j0", "submitted")
        self.q.al(); self.q.bildir("j1", "failed", "unusual_activity", "refused")
        k = self.q.kuyruk_oku()
        self.assertEqual(k["kurtarma"]["adim"], 1)
        self.assertIsNone(k["isler"]["j2"]["project"])                 # the queue moves to a fresh project
        self.assertEqual(k["isler"]["c1"]["project"], pid)             # a job with characters stays with them
        self.assertIsNone(k["isler"]["c2"]["project"])                 # unless it picks them from a named project
        b = self.q.bekleme_oku()
        self.assertTrue(14 * 60 < b["bitis"] - time.time() <= 15 * 60)  # 15 min first
        self.assertEqual(self.q.al()["neden"], "bekleme")              # j0 still in flight: no cleanup yet
        self.q.bildir("j0", "done", veri={"dosyalar": []})             # (no file: closes as failed download)
        self.assertEqual(self.q.al()["is"]["tur"], "temizlik")          # cleanup even during the wait
        self.q.temizlik_bitti("new-project")
        self.assertEqual(self.q.al()["neden"], "bekleme")
        self.bekleme_bitir()
        r = self.q.al()
        self.assertTrue(r["is"]["id"].startswith("yoklama-"))           # a small probe of its own
        self.assertEqual((r["is"]["res"], r["is"]["sec"], r["is"]["count"]), ("360p", 4, 1))
        probe = r["is"]["id"]
        self.q.bildir(probe, "submitted")
        self.assertEqual(self.q.al()["neden"], "yoklama")               # nothing else while it flies
        self.q.bildir(probe, "failed", "unusual_activity", "again")      # blocked again: 30 min
        b = self.q.bekleme_oku()
        self.assertTrue(29 * 60 < b["bitis"] - time.time() <= 30 * 60)
        self.assertEqual(self.q.kuyruk_oku()["kurtarma"]["adim"], 2)
        self.q.al(); self.q.temizlik_bitti("p2"); self.bekleme_bitir()
        r = self.q.al(); self.q.bildir(r["is"]["id"], "submitted")
        f = os.path.join(self.tmp, "ok.mp4")
        with open(f, "w") as fh:
            fh.write("probe video")
        self.q.bildir(r["is"]["id"], "done", veri={"dosyalar": [f]})    # the probe passes
        r = self.q.al()
        self.assertEqual(r["is"]["id"], "j2")                           # back to the normal queue
        self.assertIsNone(self.q.kuyruk_oku()["kurtarma"])

    def test_fourth_block_stops_and_tells_a_person(self):
        self.q.AYAR.update(ara_min=0, ara_max=0)
        self.isler([{"id": "j0", "prompt": "p"}])
        k = self.q.kuyruk_oku()
        for _ in range(4):
            self.q.engel_kaydi(k, "blocked")
            if self.q.bekleme_oku() and self.q.bekleme_oku()["sebep"] == "durduruldu":
                break
            self.bekleme_bitir()
        self.assertEqual(self.q.bekleme_oku()["sebep"], "durduruldu")
        self.assertTrue(any('"tur": "bildir"' in l for l in open(os.path.join(os.environ["FLOWQ_DIR"], "olaylar.jsonl"))))

    def test_no_credits_requeues_and_waits_for_a_person(self):
        self.isler([{"id": "a", "prompt": "p"}])
        self.q.al(); self.q.bildir("a", "failed", "kredi", "warning shown")
        j = self.q.kuyruk_oku()["isler"]["a"]
        self.assertEqual(j["durum"], "queued")
        self.assertEqual(self.q.bekleme_oku()["sebep"], "kredi")

    def test_a_reference_is_uploaded_once_per_project(self):
        self.q.AYAR.update(ara_min=0, ara_max=0)
        pid = "33333333-3333-4333-8333-333333333333"
        diger = os.path.join(self.tmp, "b.png")
        with open(diger, "wb") as f:
            f.write(b"\x89PNG other")
        self.isler([{"id": f"r{i}", "mode": "ingredients", "refs": [self.png, diger], "prompt": "p", "project": pid}
                    for i in range(2)] + [{"id": "f1", "mode": "frames", "frame": self.png, "prompt": "p"}])
        j = self.q.al(pid)["is"]
        plan = j["ref_plan"]
        self.assertEqual([x["var"] for x in plan], [False, False])
        self.assertTrue(plan[0]["kok"].startswith("a-") and len(plan[0]["kok"]) == 12)
        self.assertTrue(os.path.basename(plan[0]["yol"]).startswith(plan[0]["kok"]))
        self.q.yuklendi(pid, [{"sha1": x["sha1"], "kok": x["kok"]} for x in plan])
        self.q.bildir("r0", "submitted")
        j2 = self.q.al(pid)["is"]
        self.assertEqual([x["var"] for x in j2["ref_plan"]], [True, True])      # picked, not uploaded again
        self.assertEqual([x["kok"] for x in j2["ref_plan"]], [x["kok"] for x in plan])   # the same names
        self.q.bildir("r1", "failed", "other"); self.q.bildir("r0", "failed", "other")
        j3 = self.q.al("another-project")["is"]
        self.assertTrue(j3["yukle_frame"].endswith("-f.png") and j3["id"] == "f1")   # frames: always a fresh upload

    def test_report_counts_jobs_in_flight(self):
        self.q.AYAR.update(eszamanli=3, ara_min=0, ara_max=0)
        self.isler([{"id": f"j{i}", "prompt": "p"} for i in range(3)])
        for i in range(3):
            self.q.al(); self.q.bildir(f"j{i}", "submitted")
        for i in range(3):
            self.q.bildir(f"j{i}", "failed", "other")
        import io, contextlib
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.q.rapor(None, True)
        r = json.loads(out.getvalue())
        self.assertEqual((r["jobs"], r["max_in_flight"]), (3, 3))

    def test_same_video_for_two_jobs_is_refused(self):
        self.q.AYAR.update(ara_min=0, ara_max=0)
        hedef = os.path.join(self.tmp, "out")
        self.isler([{"id": "a", "prompt": "p", "hedef": hedef}, {"id": "b", "prompt": "p", "hedef": hedef}])
        indir = os.path.join(self.tmp, "dl")
        os.makedirs(indir)
        for jid in ("a", "b"):
            self.q.al(); self.q.bildir(jid, "submitted")
            f = os.path.join(indir, jid + ".mp4")
            with open(f, "w") as fh:
                fh.write("same bytes")
            self.q.bildir(jid, "done", veri={"dosyalar": [f]})
        k = self.q.kuyruk_oku()["isler"]
        self.assertEqual(k["a"]["durum"], "done")
        self.assertEqual((k["b"]["durum"], k["b"]["sebep"]), ("failed", "download"))
        self.assertEqual(os.listdir(hedef), ["a.mp4"])

    def test_job_given_back_too_often_fails(self):
        self.isler([{"id": "a", "prompt": "p"}])
        for _ in range(5):
            self.q.al(); self.q.bildir("a", "queued", ayrinti="opening project")
        self.assertEqual(self.q.kuyruk_oku()["isler"]["a"]["durum"], "failed")

    def test_two_failures_before_generate_pause_the_queue(self):
        self.q.AYAR.update(ara_min=0, ara_max=0)
        self.isler([{"id": f"j{i}", "prompt": "p"} for i in range(3)])
        self.q.al(); self.q.bildir("j0", "failed", "ui_drift", "no settings trigger")
        self.assertIsNone(self.q.bekleme_oku())
        self.q.al(); self.q.bildir("j1", "failed", "upload", "picker")
        self.assertEqual(self.q.bekleme_oku()["sebep"], "ardisik_hata")

    def test_quiet_hours_and_daily_cap(self):
        self.q.AYAR.update(sessiz=(3, 8), gunluk_ust=2, ara_min=0, ara_max=0)
        k = {"gunluk": {}}
        gece = time.strptime("2026-11-28 05:30", "%Y-%m-%d %H:%M")
        r = self.q.takvim_siniri(k, gece)
        self.assertEqual(r[0], "gece")
        self.assertTrue(2.4 * 3600 < r[1] <= 2.5 * 3600)
        gunduz = time.strptime("2026-11-28 10:00", "%Y-%m-%d %H:%M")
        self.assertIsNone(self.q.takvim_siniri(k, gunduz))
        self.assertEqual(self.q.takvim_siniri({"gunluk": {"2026-11-28": 2}}, gunduz)[0], "gunluk_sinir")

    def test_break_after_some_submissions(self):
        self.q.AYAR.update(mola_her=(2, 2), mola_sure=(120, 120), ara_min=0, ara_max=0, eszamanli=5)
        self.isler([{"id": f"j{i}", "prompt": "p"} for i in range(3)])
        for i in range(2):
            self.q.al(); self.q.bildir(f"j{i}", "submitted")
        self.assertEqual(self.q.al()["is"]["tur"], "mola")      # the break's look-around comes first
        self.assertEqual(self.q.al()["neden"], "bekleme")       # then the queue waits out the break
        self.assertEqual(self.q.bekleme_oku()["sebep"], "mola")

    def test_http_needs_key_and_serves_inputs(self):
        self.q.kur.__globals__["EKLENTI"] = os.path.join(self.tmp, "eklenti")
        os.makedirs(self.q.EKLENTI, exist_ok=True)
        self.q.kur(0)
        self.isler([{"id": "f", "mode": "frames", "frame": self.png, "prompt": "p"}])
        self.q.Isleyici.anahtar = open(os.path.join(os.environ["FLOWQ_DIR"], "anahtar")).read().strip()
        httpd = self.q.ThreadingHTTPServer(("127.0.0.1", 0), self.q.Isleyici)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{httpd.server_address[1]}"
        try:
            with self.assertRaises(urllib.error.HTTPError) as e:
                urllib.request.urlopen(base + "/api/durum", timeout=5)
            self.assertEqual(e.exception.code, 403)
            h = {"X-Flowq-Anahtar": self.q.Isleyici.anahtar, "Content-Type": "application/json"}
            req = urllib.request.Request(base + "/api/al", data=b"{}", headers=h, method="POST")
            j = json.loads(urllib.request.urlopen(req, timeout=5).read())
            self.assertEqual(j["is"]["id"], "f")
            img = urllib.request.urlopen(urllib.request.Request(base + "/api/is/f/girdi/0", headers=h), timeout=5)
            self.assertEqual(img.read(), b"\x89PNG fake")
            bad = urllib.request.Request(base + "/api/durum", headers=dict(h, Origin="https://evil.example"))
            with self.assertRaises(urllib.error.HTTPError):
                urllib.request.urlopen(bad, timeout=5)
        finally:
            httpd.shutdown()


if __name__ == "__main__":
    unittest.main()
