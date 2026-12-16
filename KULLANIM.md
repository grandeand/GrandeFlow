# GrandeFlow: kullanım

Google Flow için kendi tarayıcı eklentimiz ve yerel kuyruk servisi. Kod içindeki adlar (`flow-kopru`, `flowq`) ilk sürümden kaldı. İngilizce özet: `README.md`.

Google Flow'un kendi sayfasını normal Chrome'da kişi gibi süren eklenti (`eklenti/`) ve ona iş veren yerel kuyruk servisi (`flowq`). Eklenti ayarları seçer, görselleri yükler, istemi yazar ve "Oluşturmaya başla"ya basar. Biten her çıktıyı Flow'un kendi indirme menüsünden indirir. reCAPTCHA'ya, Flow'un RPC'lerine ve token'lara dokunmaz; tıklama ve yazı `chrome.debugger`'ın yalnız Input alanından gerçek girdi olarak gider. macOS'ta Chrome ile geliştirildi ve denendi.

## Bir kez: kurulum

```sh
cd GrandeFlow
./flowq kur                      # durum/, paylaşılan anahtar, eklenti/ayar.json (port 8765)
```

Chrome'u otomasyon bayrağı olmadan aç (`--remote-debugging-*` YOK):

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=$HOME/flow-profilleri/hesap1 https://flow.google.com/
```

`chrome://extensions` → Geliştirici modu → **Paketlenmemiş öğe yükle** → `GrandeFlow/eklenti`. Eklenti açılınca aynı profildeki VEO Automation ve Flow Kit gibi aynı sayfayı süren eklentileri kendisi devre dışı bırakır, Flow sekmesini yeniler. Kod değişince `./flowq yenile` eklentiyi yüklü olduğu her profilde diskten yeniden yükler.

İş alacak hesap: `./flowq kur --hesap siz@gmail.com` (birden çok hesap için virgülle ayır), ardından `./flowq yenile`. Eklenti başka bir hesapla girilmiş profilde de yüklü olsa iş almaz.

Eklenti aynı klasörden birden çok profile yüklenebilir; yalnız `--hesap` listesindeki hesapla girilmiş profil iş alır.

## Her çalıştırma

1. Chrome penceresi açık, Flow sekmesi önde ve görünür olsun. Pencere küçültülmesin, üstü tamamen örtülmesin; macOS örtülen pencereyi "gizli" sayar ve Chrome sayfanın saatlerini yavaşlatır. Eklenti gerekirse kendi penceresini öne alır.
2. Servisi başlat (ön planda; işler bitip 10 dk bir şey olmayınca kendisi kapanır):
   ```sh
   ./flowq serve                       # --eszamanli 3 --ara 15-45 --gunluk 120 --kapan 10 (0 = kapanma)
   ```
3. Başka bir terminalde iş ekle, izle, bekle:
   ```sh
   ./flowq add ornekler/isler.json
   ./flowq durum
   ./flowq bekle ornek-metin-1 ornek-metin-2 --sure 3600   # çıkış 0 hepsi bitti, 1 biri düştü, 2 süre doldu
   ```

## İş dosyası

Bir liste ya da `{"defaults": {...}, "isler": [...]}`. Göreli yollar iş dosyasının klasörüne göredir. Örnek: `ornekler/isler.json`.

| alan | değer |
|---|---|
| `id` | benzersiz, `A-Z a-z 0-9 . _ -` |
| `mode` | `text` · `ingredients` (+ `refs`: 1-6 görsel) · `frames` (+ `frame`: başlangıç karesi) |
| `prompt` | istem; `@` içeremez ve `/` ile başlayamaz (Flow'un yazı kutusu bunlarda öğe seçiciyi ya da komut listesini açar), `flowq add` reddeder |
| `karakterler` | yalnız `ingredients`: Flow karakterlerinin adları (ör. `["Leo"]`), seçicinin Karakterler bölümünden adla seçilir, fotoğrafı ayrıca yüklenmez; `refs` ile birlikte en çok 6. Frames ve metin işinde reddedilir |
| `karakter_projesi` | karakterler işin kendi projesinde değilse, kuruldukları projenin Flow'daki adı (ör. `"Oyuncular"`). Yalnız yeni arayüzde: seçicinin sol üstündeki proje listesinden o proje seçilir. Bu alanı taşıyan iş "unusual activity" kurtarmasında yeni projeye taşınabilir |
| `kuru` | `true`: deneme; her şey yapılır (mod, ayarlar, fiyat, öğeler, istem) ama "Oluşturmaya başla"ya basılmaz, yazı kutusu yeniden boşaltılır. İş `failed` / `kuru` olur, `ayrinti`'de ne gördüğü yazar. Kredi gitmez |
| `model` | `omni-1.2-flash` (varsayılan), `veo-3.1-lite` |
| `aspect` · `res` · `sec` · `count` | `9:16` · `360p`/`720p` · 3-15 · 1-4 |
| `indir` | `orijinal` (üretilen çözünürlük), `720p` (Flow'un yükseltmesi; VEO Automation'ın yaptığı) ya da `kaynak` (menüye girmeden karodaki videonun kaynağı; oynatıcının küçültülmüş kopyası, yalnız deneme için) |
| `project` | Flow proje kimliği ya da adresi; yoksa açık proje, o da yoksa yeni proje |
| `hedef` · `log` | dosyaların taşınacağı klasör · her iş için bir JSON satırı yazılan `log.jsonl` |
| `clip` · `take` · `ad` | dosya adı: `<clip>-<take>.mp4` (çok çıktıda `<clip>-<take>1.mp4`…), yoksa `<ad>` ya da `<id>` |
| `max_kredi` | Flow'un panelde gösterdiği fiyat bunu aşarsa gönderilmez (`price`) |

İndirilen her dosya önce `~/Downloads/flow-kopru/<id>/` altına iner. Servis onu `hedef`e taşır ve `log`a bir satır yazar: `{"kind": "gen", "id", "take", "count", "profile", "sec", "exit", "sebep", "files", "sent_at", "prompt", "refs", "frame", "price", "source": "flow-kopru"}`. `exit` 0 başarı demek. Diğer kodlar: 10 unusual_activity, 12 too_quickly, 20 unsafe, 30 ui_drift, 31 upload, 32 download, 41 kredi, 42 consent, 43 dogrulama, 45 price, 124 timeout.

## Yeni Flow arayüzü (Aralık 2026)

Google 15-16 Aralık'ta Ultra hesabı yeni arayüze geçirdi (Ayarlar > Genel > "Yeni Flow ajanını kullan"; bu anahtar Grande'nindir, eklenti ona hiç dokunmaz). Alttaki eski üretim çubuğu yok; proje sayfasında Flow ajanının tek bir yazı kutusu var. Eklenti 0.4.0'dan beri sayfaya bakıp hangi arayüzün açık olduğunu kendisi anlar. Yeni arayüzün işaretleri: "Agent settings" düğmesi, sol sütunda bir sohbet bağlantısı, doğrudan modda komut çipi ve ayar hapı (sol sütunun kendisi işaret değil; eski arayüzde de var). Bunların hiçbiri yokken eski çubuğun ayar çipi varsa eski arayüz sayılır. Yalnız ayar düğmesine bakmak yetmez: yeni arayüzde `/video` sonrası ajan düğmesi kayboluyor, ayar hapı da eski "Ayarlar tetikleyicisi" adını taşıyor (canlı, 16 Aralık). Hiçbiri yoksa iş `ui_drift` ile düşer. Ücretsiz hesaplar eski arayüzdeyse eski yol aynen çalışır.

Yeni arayüzde iş hiçbir zaman ajana gitmez; Flow'un "Direct generation · skips agent" yolu kullanılır:

1. Yazı kutusu boşaltılır ("İstemi temizle" düğmesi; kalan yazı yalnız odak kutudayken seçilip silinir).
2. Kutuya `/` yazılır, açılan listeden `/video` (`frames` işinde `/animate`, başlangıç ve bitiş kareleri) seçilir. Kutuda "Video" (ya da "Animasyon ekle") çipi belirir. Flow'un "İstemi temizle" düğmesi bu çipi de kaldırır; bu yüzden çip temizlikten sonra seçilir.
3. Çipin yanındaki ayar hapına ("Omni 1.2 Flash ▯ 4 sn. x1") basılır; açılan panelde en-boy, model, çözünürlük, süre ve çıktı sayısı işe göre seçilir, panelin altındaki fiyat ("Üretme işlemi için 4 kredi kullanılır") okunur. `max_kredi` verilmişse fiyat okunamadığında da iş gönderilmez (eski arayüzde okunamayan fiyat engel değildi). Panel eski panelin mod satırları çıkarılmış hâli. Omni'de süre kaydırıcıdır. Veo 3.1 Lite'ta süre 4/6/8 sn düğmeleridir ve çözünürlük satırı yoktur; Veo işinde `res` 720p olmalı. Canlı fiyatlar: Omni 1.2 Flash 360p 4 sn x1 = 4 kredi, 720p 6 sn x2 = 36, Veo 3.1 Lite 4 sn x1 = 5.
4. Öğeler: "+" seçiciyi açar. Referanslar işin kendi projesine yüklenir ve oradan seçilir; karakterler `karakter_projesi` verilmişse o projenin Karakterler bölümünden seçilir. Seçicinin sol üstünde proje listesi var ("Proje seçin"); son bakılan projeyi hatırladığı için proje her açılışta yeniden seçilir. `frames` işinde `/animate` kutunun üstüne eski Başlat/Bitir yuvalarını koyar ("+" gizlenir); başlangıç karesi Başlat yuvasının seçicisinden ("Çerçeve resmi seçin") işin projesine yüklenip seçilir.
5. İstem yazılır. "Oluşturmaya başla"dan hemen önce bir kez daha bakılır: çip yerinde mi, hap işin süresini, sayısını ve modelini mi gösteriyor. Değilse basılmaz (çipsiz istem ajana giderdi).

İş projenin medya sayfasından (`/project/<id>`) gönderilir; sohbet sayfasındaysa önce oraya dönülür. İlk doğrudan üretim projede bir sohbet açar (Sohbetler altında istemden adlanan bir kayıt, kutunun üstünde "Sohbeti değiştir"); sonraki işler aynı sohbete düşer. Karo ızgarası, karonun ⋮ menüsü ve İndir alt menüsü ("360p Orijinal boyut", "720p Yükseltilmiş") eski arayüzle aynı; indirme ve sahiplik takibi değişmedi.

Canlı test (16 Aralık, Ultra hesap, yeni proje, Omni 1.2 Flash 360p 4 sn x1, her biri 4 kredi): metinden video, başka bir projedeki karakterle ingredients (`karakter_projesi`) ve başlangıç kareli frames gönderildi, indi, üçü de High profil 360x640 4,0 sn. Önce dört `kuru` deneme kredisiz geçti (biri iki yüklenen referans artı başka projedeki karakterle). `karakter-kur` yeni arayüzde değişmeden çalışıyor (yeni karakter sayfası ve `--oku` denendi).

Ek korumalar:

- **Silme tuşu:** Yeni arayüzde ızgarada bir medya seçiliyken Backspace/Delete onu çöp kutusuna taşıyor (16 Aralık'ta bir öğe böyle gitti, "Geri al" ile döndü). Eklenti Backspace, Delete ve "tümünü seç"i yalnız odak bir yazı alanındayken gönderir; servis çalışanı da bu onay olmadan gelen silme tuşunu reddeder. `flowq dene --tus Backspace` de aynı kurala uyar.
- **Ayarlar penceresi açılmaz:** Eski arayüzdeki "Ayarlar" karo ızgarası menüsüydü (`aria-haspopup="menu"`); yeni arayüzde aynı adlı ve aynı simgeli düğme ajan anahtarının bulunduğu pencereyi açıyor. Eklenti yeni arayüzde o düğmeye hiç basmaz ("Kart ayrıntılarını göster" ve "Gönderirken istemi temizle" zaten açık). Eski yol da yalnız menü açan "Ayarlar"a basar; arayüz yanlış tanınsa bile pencere açılmaz.
- **Tanıtım pencereleri:** "Flow'daki yenilikler" adımları "Atla"yla, değişiklik günlüğü "Başlayın"la kapatılır.
- **Yeni proje:** Ana sayfada Projeler sekmesi, sonra "Yeni proje" kartı (ana sayfanın "+ Yükle" düğmesine asla basılmaz).
- **Mola:** Yeni arayüzde biten bir karoya tıklanmaz (tık medyayı seçer), üzerine gelinip önizlemesi izlenir.

Uzaktan bakmak için: `flowq dene --adim arayuz` (hangi arayüz, açık mod, proje adı), `--adim kesif [--secici css] [--deger satır]` (yazı kutusunun, açık panellerin ve ilk karoların iç içe dökümü), `--adim ajanTemizle`, `--adim ajanMod --deger video|animate`, `--adim ajanAyarla --deger '{"aspect":"9:16","model":"omni-1.2-flash","sec":4,"res":"360p","count":1}'`, `--adim ajanProje --deger "<proje adı>"`. Hiçbiri üretim başlatmaz.

## Durumlar ve engeller

`queued → claimed → submitted → generating → done | failed`. Aynı anda en çok 3 iş uçuşta olur. İki gönderim arasında rastgele 15-45 sn beklenir ve gönderimler tek tek yapılır. Generate'ten önce 3-6 sn ve her 100 karakter için 0,6-1 sn okuma molası verilir. Yazı kelime kelime girilir. 6-10 gönderimde bir 2-5 dk mola olur: biten bir video izlenir, sayfa kaydırılır. Hesap başına günde en çok 120 üretim gönderilir. Bekleme süresi `durum/bekleme.json` dosyasında tutulur; servis ya da Chrome yeniden başlasa da sürer. Sürüm notları: `SURUM.md`.

- **unusual activity** (kademeli): Yeni gönderim durur, uçuştaki işler indirilir. Ardından Flow sayfasının depo temizliği yapılır ve yeni proje açılır. 15 dk sonra küçük bir yoklama gider: 360p, 4 sn, metinden video. Yoklama geçerse normal tempoya dönülür. Geçmezse aynı adımlar 30 dk, sonra 60 dk beklemeyle tekrarlanır. Dördüncü engelde kuyruk durur ve `--bildir` komutu çağrılır. Devam etmek için bir kişinin `./flowq bekleme --temizle` demesi gerekir.
- **too quickly:** 5 dk bekleme, iş kuyruğun başına döner (en çok 3 kez).
- **unsafe / politika:** iş `failed` olur ve tekrar denenmez. Aynı istemin diğer çıktıları indirilir.
- **kredi yok, ilk yüklemede "görsel hakları" onayı, "Confirm it's you":** hiçbir şey gönderilmez. İş kuyruğa döner ve servis 12 saat bekler. Bir kişi durumu düzeltince `./flowq bekleme --temizle` ile devam edilir.
- **ui_drift:** Flow arayüzü değişmiş ya da bir adım tutmamış demektir. Ayrıntı `durum/olaylar.jsonl` dosyasında olur.

`./flowq yeniden <id>` düşen işi kuyruğa geri koyar. `./flowq iptal <id>` sıradaki işi iptal eder.

## Flow karakteri kurmak

Flow karakterleri bir projeye bağlıdır: işler o projede kalır (`project` alanı). Karakter, kişinin yerel fotoğraflarından kredisiz kurulur; uçuşta iş yokken:

```sh
FLOWQ_DIR=durum-hesap2 ./flowq karakter-kur --ad Mira --foto /mutlak/mira-portre.png --govde /mutlak/mira-govde.png \
    --ses Despina --kisilik-dosya mira.txt --proje <Flow proje kimliği> --kaydet karakterler.json
FLOWQ_DIR=durum-hesap2 ./flowq karakter-kur --oku --kimlik <karakter kimliği> --proje <id>   # geri oku
```

Ad, işlerin `karakterler` alanında bu adla seçilir (harf, rakam, boşluk, `. _ -`). Yeni Flow arayüzünde seçici başka projelerin öğelerini de gösteriyor: karakter başka bir projedeyse işe `"karakter_projesi": "<o projenin başlığı>"` yazılır, eklenti seçicinin proje listesinden o projeyi seçip karakteri oradan ekler. Klasik arayüzde bu alan reddedilir (karakter işin projesinde olmalı). Sesler Flow'un hazır listesindendir (Achernar, Despina, Enceladus, Fenrir, Gacrux…). Bir karakter 1-2 dk sürer; komut en çok 330 sn bekler. Aynı adı iki kez kurma: Flow ikinci bir karakter açar.

### Ses: hazır, kayıtlı ya da özel

Var olan bir karakterin yalnız sesi değişir; ad, portre, gövde ve kişilik olduğu gibi kalır. Komut önce ve sonra bunları karşılaştırır, biri değişirse hata verir:

```sh
# hazır ses ya da daha önce kaydedilmiş özel ses, adıyla
FLOWQ_DIR=durum-hesap2 ./flowq karakter-kur --kimlik <karakter kimliği> --proje <id> --ses Sulafat
# yeni özel ses: taban hazır ses + performans tarifi (+ örnek cümle, en çok 120 karakter); 8 sn'lik önizlemeyi de sakla
FLOWQ_DIR=durum-hesap2 ./flowq karakter-kur --kimlik <karakter kimliği> --proje <id> \
    --ozel-ses-ad "Mira Ses" --taban Leda --tarif "Calm, warm, mid-pitched, clear diction" \
    --ornek "Good morning, the coffee is ready." --ornek-kaydet /mutlak/mira-onizleme.wav
FLOWQ_DIR=durum-hesap2 ./flowq karakter-kur --oku --kimlik <karakter kimliği> --proje <id>
```

- Eklenti Flow'un ses penceresinde şunları yapar: taban sesi listeden seçer (listeyi kaydırarak; arama kutusu kullanılmaz, çünkü aramadan sonra tıklamak ya da Tab sesi hemen karaktere ekliyor), "Performansı özelleştirin"e tarifi, "Örnek diyalog"a cümleyi, "Ses adı"na adı yazar, önizleme kartıyla Sync yapar, "Yeni ses kaydet"e basar, sesi karaktere ekler ve "Bitti" der. Kredi gitmez.
- `--ornek-kaydet`: Sync'in yaptığı önizleme sayfada bir blob olarak durur. İndirme düğmesi yok; eklenti onu tarayıcının indirmesiyle `~/Downloads/flow-kopru/ses/` altına alır, servis istenen yola taşır. Flow WAV veriyor (PCM, 24 kHz, mono). Süre örnek cümleye göre değişir. Başka bir uzantı istenirse ffmpeg çevirir.
- Özel ses hesabın listesinde kalır ve başka karakterlere `--ses "<ad>"` ile verilir. Aynı adla ikinci bir özel ses kurulmaz; komut reddeder.
- Flow bir özel sesin tabanını göstermiyor. Komut kurduğu her özel sesi `<durum>/ozel-sesler.json` içine (ses kimliği → ad, taban, tarif, örnek) yazar. `--oku` tabanı oradan verir (`sesTaban`); başka yerde kurulmuş seste `null` döner. `--oku` ses adını, açıklamasını ve özel seste tarifi, örnek cümleyi ve kimliği de döndürür. Bunun için ses penceresini yalnız okumak için açıp kapatır.
- `--ozel-ses-ad` yeni karakter kurarken de kullanılabilir (`--ad`/`--foto` ile).
- Hazır sesler kartta küçük harfle görünür ("despina"); bu, ayrıntı panelinden eklenen hazır seslerin olağan görünümüdür.
- Özel sesi silmek: ses penceresinde satırın yanındaki "Özel sesi sil" (onay sormaz).

## Birden çok hesap

Her Google hesabı ayrı Chrome profilinde (`--user-data-dir`), ayrı servis ve ayrı eklenti kopyasıyla çalışır. Aynı hesabın iki profili aynı anda kullanılmaz.

```sh
FLOWQ_DIR=durum-hesap2 ./flowq kur --port 8766 --eklenti-kopya ~/flow-profilleri/eklenti-hesap2
FLOWQ_DIR=durum-hesap2 ./flowq serve
FLOWQ_DIR=durum-hesap2 ./flowq add isler-hesap2.json
```

O profilin Chrome'unda `~/flow-profilleri/eklenti-hesap2` yüklenir.

Her hesabın kendi portu ve durum klasörü olur (örneğin 8765 `durum`, 8766 `durum-hesap2`, 8767 `durum-hesap3`). Yeni bir hesap için profil boş bir `--user-data-dir` ile açılır. Var olan bir profil kopyalanmaz. Girişi ve eklentinin yüklenmesini (`chrome://extensions` → Geliştirici modu → Paketlenmemiş öğe yükle → kopya klasörü) bir kişi yapar. Hesabın aboneliği düşerse Flow ücretsiz kademeye geçer ve hesap menüsü aylık kredi yerine günlük krediyi gösterir. Aynı menüdeki "Görünür filigran" bir anahtardır, kapalı olmalıdır. Üretime başlamadan önce menüye bakın. Başka bir Chrome'un pencereleri bu profilin penceresini tamamen örterse macOS sayfayı gizli sayar (`flowq dom` → `"gorunurluk": "hidden"`): menüler ve dosya seçici açılmaz, iş `the file chooser did not open` ya da `settings panel did not open` ile düşer. Profili örtülmeye karşı şöyle aç:

```sh
open -na "Google Chrome" --args --user-data-dir=$HOME/flow-profilleri/hesap2 --no-first-run --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling https://flow.google.com/
```

## Arıza ararken

- `./flowq goz` Flow sekmesinin ekran görüntüsünü alır, `./flowq dom [--secici css]` sayfanın düğme ve etiket dökümünü çıkarır. İkisi de `durum/goz/` altına yazar.
- `./flowq dene --tikla 'ikon:videocam' | --tus Escape | --adim fiyat` tek adım çalıştırır ve dökümü döner. Yeni arayüzün adımları yukarıda.
- `durum/olaylar.jsonl` servis, eklenti ve iş olaylarının zaman sıralı kaydıdır.
- Testler: `python3 -m unittest test_flowq`. Eklentinin saf yardımcıları (`eklenti/saf.js`) `node test_saf.js` ile sınanır; `test_flowq` node kuruluysa onu da çalıştırır (Mac mini'de node yok, orada atlanır).

## Kabul testi

4 iş, Omni 1.2 Flash, 9:16, 360p, 5 sn, x1, boş proje. Panelde iş başına fiyat 5 kredi göründü.

| iş | mod | süre (indirme dahil) | dosya |
|---|---|---|---|
| kabul-t2v-1 | metin | 86 sn | 720x1280 (720p yükseltilmiş) |
| kabul-t2v-2 | metin | 130 sn | 720x1280 |
| kabul-ogeler | öğeler (2 referans yükleme) | 134 sn | 720x1280 |
| kabul-kareler | kareler (başlangıç karesi yükleme) | 61 sn | 360x640 (orijinal) |

- Toplam süre 5 dk 12 sn, klip başına yaklaşık 78 sn.
- Aynı anda en çok 2 iş uçtu. Bir sonraki gönderimi belirleyen şeyler: iki gönderim arasındaki 10-30 sn ara, yüklemeli işlerde seçicinin hazır olması (30-60 sn) ve indirme. İndirme sürerken yeni gönderim yapılmaz, çünkü ikisi de aynı sekmeye tıklıyor.
- Engel gelmedi (unusual activity ya da too quickly yok).
- Dört dosya da kendi istemiyle eşleşti; her videodan bir kareye bakılarak doğrulandı. İki iş aynı dosyayı almadı; sha1 denetimi temiz geçti.

## Bilinen kırılganlıklar

- Seçiciler 27 Kasım 2026'daki Türkçe arayüzden alındı. Canlıda doğrulananlar: ayar paneli, model, süre, fiyat, istem ve gönder düğmesi, referans ve kare yükleme (seçici, "İsteme ekle"), karo menüsünden indirme ("İndir > 360p Orijinal boyut / 720p Yükseltilmiş"). Engel ve hata karolarının Türkçe metinleri henüz hiç görülmedi; eşleşme İngilizce ve tahmini Türkçe kalıplarla yapılıyor. Flow arayüzü değişirse iş `ui_drift`, `upload` ya da `download` ile düşer. Üst üste iki iş Generate'ten önce düşerse kuyruk 15 dk durur.
- Yükleme: açık seçici yeni yüklemenin satırını tazelemiyor. Eklenti satır hazır olana kadar seçiciyi kapatıp açıyor. Yükleme başına 30-60 sn gidiyor. Flow her yüklemeyi projeye bir görsel olarak da ekliyor.
- Karo eşleme: Gönderim anında üstte beliren karolar o işe bağlanır. Karoda görünen her kimlik (medya UUID'si, /asb/ jetonu) o işin sahipliğine yazılır. İndirmeden önce karonun video kaynağındaki kimlik okunur: başka bir işe ait ya da daha önce indirilmiş kimlik atlanır. Servis ayrıca her dosyanın sha1'ini tutar; aynı içerik ikinci bir işe gelirse o iş "duplicate" ile düşer. Flow karo bitince öğeyi yeniden çizdiği için kabul testinde üç iş "sırayla bulundu" yedeğine düştü: en yeni karo en üstte, eklentinin kendi gönderim kaydına göre. Aynı projede aynı anda elle ya da başka bir araçla üretim yapılırsa bu yedek kayabilir. O durumda sahiplik ve sha1 denetimi yanlış indirmeyi durdurur ama iş düşer. Bu yüzden her iş grubu için ayrı ya da boş bir proje kullan.
- Karo ızgarası sanal kaydırmalıdır ve yalnız ekrandaki karolar DOM'da bulunur. Uçuştaki iş sayısı × çıktı sayısı ekrana sığmalı (3 × 4 = 12 sığıyor).
- `chrome.debugger` bağlıyken Chrome üstte "hata ayıklama" çubuğunu gösterir. Çubuktaki "İptal"e basılırsa o tıklama düşer; eklenti bir sonraki adımda yeniden bağlanır.
- Sekme gizliyken (başka sekme önde, pencere küçük ya da örtülü) Flow'un kendi yoklaması yavaşlar ve iş geç biter.
