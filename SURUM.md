# GrandeFlow sürüm notları

- 28 Kasım 2026: eklentinin adı GrandeFlow oldu (manifest adı ve araç çubuğu başlığı). Klasör `flow-kopru/` ve komut `flowq` aynı.

## 0.4.0 (16 Aralık 2026)

Amaç: Flow'un yeni "ajan" arayüzünde (Google'ın 15-16 Aralık'ta Ultra hesapta açtığı tasarım) işler eskisi gibi kuyruktan gitsin; eski arayüz de çalışmaya devam etsin.

- **Arayüz tanıma (`is.js` `arayuz`, `saf.js` `arayuzTuru`):** Sayfada yeni tasarımın işaretlerinden biri varsa ("Agent settings" düğmesi, sol sütunda sohbet bağlantısı, doğrudan komut çipi ya da ayar hapı) yeni yol, hiçbiri yokken eski çubuğun ayar çipi varsa eski yol. Sol sütunun "Projede gezinme" adı işaret sayılmaz: eski sayfada da var (27 Kasım dökümleri). İlk sürümde yalnız ajan düğmesine ve `/chat/new` bağlantısına bakılıyordu. Canlıda ilk doğrudan üretimden sonra ikisi de kayboldu (bağlantı açılan sohbete döndü). Ayar hapı da eski düğmenin adını taşıdığı için sonraki iş eski yola girdi ve "settings panel did not open" ile kredisiz düştü. Şimdi işaretler bu yüzden geniş. O iş eski yolun ızgara ayarı adımında büyük olasılıkla yeni arayüzün "Ayarlar" penceresini de açtı (orada ajan anahtarı var). Eski yol yalnız rolü menü olan öğelerdeki anahtarlara bastığı için hiçbir anahtar değişmedi; pencere Escape ile kapandı ve yeni arayüz açık kaldı. Artık eski yol da yalnız menü açan (`aria-haspopup="menu"`) "Ayarlar"a basıyor. Yeni arayüzdeki düğmede bu öznitelik yok.
- **Doğrudan üretim (`gonderAjan`):** İş ajana hiç gitmez. Kutu temizlenir, `/video` (frames: `/animate`) seçilir, ayar hapının panelinde en-boy, model, süre, çözünürlük ve sayı ayarlanır, fiyat okunur, öğeler eklenir, istem yazılır. "Oluşturmaya başla"dan hemen önce çip ve hap (model, süre, sayı) bir daha denetlenir. `max_kredi` varken fiyat okunamazsa iş gönderilmez.
- **Veo 3.1 Lite:** Yeni panelde süre kaydırıcı değil 4/6/8 sn düğmeleri, çözünürlük satırı yok. Süre düğmeyle seçilir; `res` 720p değilse iş `ui_drift` ile durur.
- **Başka projeden karakter (`karakter_projesi`):** Seçicinin sol üstündeki proje listesinden o proje seçilir, karakter oradan eklenir. Seçici son projeyi hatırladığı için her açılışta proje yeniden seçilir (yüklemeler ve frames dahil). Eski arayüzde alan reddedilir. `flowq.py` alanı denetler ve eklentiye verir. Bu alanı taşıyan iş kurtarmada yeni projeye taşınabilir.
- **Silme tuşu koruması:** Yeni arayüzde odak ızgaradayken Backspace/Delete seçili medyayı çöp kutusuna taşıyor. Backspace, Delete ve select-all/delete/cut komutları artık yalnız odak bir yazı alanındayken gönderilir: içerik betiği denetler, servis çalışanı da onaysız geleni reddeder. "Tümünü seç" kısayolu platforma göre seçilir (macOS'ta Cmd, Linux'ta Ctrl); önceden her yerde Cmd gönderiliyordu.
- **İstem kuralı:** `@` içeren ya da `/` ile başlayan istem reddedilir (yeni kutuda biri seçiciyi, öbürü komut listesini açıyor).
- **Yeni arayüzde dokunulmayanlar:** Ayarlar penceresi (ajan anahtarı orada) hiç açılmaz. Yeni proje ana sayfanın Projeler sekmesinden açılır. Mola sırasında karoya tıklanmaz, üzerine gelinir. Tanıtım ve değişiklik günlüğü pencereleri "Atla"/"Başlayın" ile kapatılır.
- **Geliştirme adımları:** `flowq dene --adim arayuz | kesif | ajanTemizle | ajanMod | ajanAyarla | ajanProje`. Hiçbiri üretim başlatmaz.
- **Testler:** Saf yardımcılar `eklenti/saf.js` dosyasına taşındı (`test_saf.js`, node; `test_flowq` node varsa onu da çalıştırır). `python3 -m unittest test_flowq`: 21 test geçti.
- **Canlı test (Ultra hesap, yeni proje, Omni 1.2 Flash, 9:16, 360p, 4 sn, x1):**
  - Kredisiz denemeler: dört `kuru` iş geçti: metin, başka projedeki karakterle ingredients, frames, bir de "+" seçiciden işin projesine yüklenen iki referans artı başka projedeki karakter (üç çip). Var olan bir karo menüden yeniden indirildi (High, 360x640, 4,0 sn). `karakter-kur` değişmeden çalıştı: yeni karakter sayfasından test karakteri kuruldu, `--oku` var olan bir karakteri okudu.
  - Kredili işler, her biri 4 kredi: `text` 42 sn, `ingredients` (karakter başka projeden) 47 sn, `frames` 40 sn. Üçü de menüden indi: High profil, 360x640, 4,0 sn. Frames'in ilk karesi verilen resme 29,8 dB PSNR ile yakın. İlk karakter denemesi yukarıdaki tanıma hatasıyla kredisiz düştü.
  - Toplam 12 kredi.
- **Doğrulanmayan:** Eski arayüz bu sürümde canlıda denenmedi (ücretsiz hesaplar o tasarımda; kod yolu 0.3.7 ile neredeyse aynı). Veo 3.1 Lite işi gönderilmedi, yalnız paneli ayarlandı. Yeni proje açma ana sayfadaki aynı seçicilerle elle denendi, işin kendisiyle denenmedi.

## 0.3.7 (1 Aralık 2026)

Amaç: oynatıcının küçültülmüş kopyası bir daha inmesin.

- **Neden:** Yedek yola düşen indirmelerin hepsi "no Download item in the tile menu" ile düştü ve hepsinden hemen önce karonun ⋮ düğmesine tık başka bir şeye geldi ("click target covered"). Örten şey çoğunlukla yapışkan üst çubuktu (Ara, Hesap ayrıntıları, ızgara ayarı, geri oku; `scrollIntoView` "nearest" karoyu en üste bırakınca), sonra önceki denemenin "Videonuz indirildi." bildirimi ve adsız katmanlar. Menü açılmayınca eklenti karodaki `<video>` kaynağını indiriyordu: Constrained Baseline, orijinalin yarısı kadar bit hızı.
- **Düzeltme (`is.js` `secenekDugmesi`, `menudenIndir`):** karo görünümün ortasına kaydırılır, üzerine gelinir; ⋮ düğmesinin beş noktasında da üstte başka öğe varsa tıklanmaz. Bildirimse kapatma düğmesine basılır ya da gitmesi beklenir; 25 sn içinde açılmazsa deneme düşer. Menü tıkları `tikla(..., {kesin: true})` ile yapılır: örtülü hedef tıklanmaz, hata verir (`icerik.js`).
- **Yedek yol kalktı:** menüden inmeyen deneme artık `<video>` kaynağına düşmez. Karo içinde 3 kez denenir; yine olmazsa hata servis çalışanına döner, o da aynı denemeyi yeniden dener (deneme başına en çok 3). Çözünürlük tıklandıktan sonraki hatada karo içinde yeniden denenmez (ikinci dosya inmesin). Kaynak yalnız `"indir": "kaynak"` ile alınır.
- **Canlı test (yeni proje):** metinden video, Omni 1.2 Flash, 360p, 4 sn, 4 deneme. Gönderimden indirmenin bitmesine 94 sn. Dört deneme de menüden indi: High profil, 0,69-0,79 Mbps (360p), 4,03 sn, dört ayrı sha1. ⋮ düğmesi hiç örtülmedi, yedek yol ya da yeniden deneme olmadı. Bildirimi kapatma yolu bu testte hiç tetiklenmedi; canlıda henüz görülmedi.

## 0.3.6 (29 Kasım 2026)

Amaç: karakterlere Flow'un hazır sesleri yerine özel ses kurabilmek. Kredi harcayan üretim yok.

- **Var olan karakterin sesi değişir:** `flowq karakter-kur --kimlik <id> [--proje <id>] (--ses <ad> | --ozel-ses-ad "<ad>" --taban <hazır ses> --tarif "<performans>" [--ornek "<cümle>"] [--ornek-kaydet /mutlak/yol.wav])`. Ad, portre, gövde ve kişilik değişmez; komut önce ve sonra karşılaştırır. `--ses` hazır sesi ya da kayıtlı bir özel sesi adıyla seçer.
- **Özel ses** Flow'un karakter ses penceresinde kurulur: taban ses → "Performansı özelleştirin" → "Örnek diyalog" (en çok 120 karakter) → "Ses adı" → önizleme kartı (Sync) → "Yeni ses kaydet" → "Karaktere ekle" → "Bitti".
- **Önizleme kaydı:** Sync'in 8 sn'ye kadar süren örneği sayfada bir blob. Eklenti onu tarayıcının indirmesiyle alır (adını servis çalışanı verir; ses uzantıları da artık tanınıyor), servis `--ornek-kaydet` yoluna taşır. Flow WAV veriyor: PCM 16 bit, 24 kHz, mono.
- **`--oku`** ses adını ve açıklamasını döndürür. Özel seste tarifi, örnek cümleyi ve ses kimliğini de döndürür; tabanı `ozel-sesler.json` kaydından verir, çünkü Flow tabanı göstermiyor.
- **Canlıda öğrenilenler:** Ses penceresinin arama kutusuna yazıp Tab'a basmak ya da süzülmüş listede bir satıra tıklamak, o sesi hemen karaktere ekleyip pencereyi kapatıyor. Tam listede tıklamak yalnız seçiyor; vurgulu satıra tıklamak da sesi ekleyip kapatıyor. Bu yüzden liste kaydırılarak gezilir, vurgulu satıra tıklanmaz. Vurgulu satır karakterin sesi değil, son seçilen satır.
- **Canlı test:** Test karakteri "SesTesti" (eski bir portreyle) kuruldu. Leda tabanlı "SesTesti Ozel2" özel sesi örnek cümleyle kuruldu, karaktere eklendi; önizleme WAV olarak kaydedildi (4,3 sn). `--oku` tarifi, örnek cümleyi, kimliği ve tabanı geri verdi. `--ses "SesTesti Ozel"` (kayıtlı özel ses) ve `--ses Sulafat` (listenin aşağısındaki hazır ses) çalıştı. Ad, kişilik ve portre hiçbir adımda değişmedi. Test sesleri sonra silindi, karakter Flow'un çöp kutusuna taşındı.
- **Örtülen pencere:** Bir Chrome profili başka Chrome pencerelerinin altında açılınca sayfa `hidden` oldu ve dosya seçici ile ayar paneli açılmadı. Profil `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding` ile açılınca düzeldi (KULLANIM.md).

## 0.3.5 (29 Kasım 2026)

Yedek yoldan inmiş küçültülmüş kopyaların orijinallerini kredisiz yeniden indirmek için `flowq dene --adim` geliştirme adımları eklendi:

- **`karoTara`:** Projenin ızgarasını baştan sona gezer. Izgara `div.cdk-virtual-scrollable` içinde sanal kaydırmalı; sayfada yalnız görünüme yakın karolar bulunuyor. Her karo için kaydırıcıdaki yerini (`y:x`), durumunu ve küçük resminin 8x8 gri imzasını döndürür. Küçük resim klibin ilk karesi; eldeki bir dosyanın ilk karesiyle eşlenebilir.
- **`karoBul`:** `{"slot":"y:x"}` ile o yerdeki karoyu bulur. `{"is","kimlik","sira"}` ile anahtar, video kaynağı ya da sahiplik haritası üzerinden arar. Karoyu `karoIndir` için tutar.
- **`karoIndir`:** `{"cozunurluk","ad"}`. Tutulan karoyu yalnız Flow'un İndir menüsünden indirir; video kaynağına (küçültülmüş kopya) asla düşmez.
- **`karoListe`:** Izgaranın o anki hâli (teşhis).
- **Bulgu:** Karoların `asb:` medya anahtarları sayfa yüklendikçe değişiyor. Saatler önce kaydedilen kimlikle ve sahiplik haritasıyla eski bir karo bulunamıyor. Eşleme konum ve görsel imzayla yapıldı. Frames işlerinin iki denemesi aynı ilk kareyle başladığı için bu karolarda indirilen dosya eldeki kopyayla kare kare karşılaştırıldı: doğru deneme 40-46 dB PSNR verdi, öbür deneme 14,7 dB.
- Canlıda dokuz çıktı yeniden indirildi; hepsi High profil, 360 kare. Orijinalin sesi küçültülmüş kopyadakinden 36 ms önde; görüntü aynı hizada.

## 0.3.4 (29 Kasım 2026)

- **Yedek yoldan inen dosya iş adını almıyordu.** Karo menüsünde "İndir" bulunamayınca eklenti karodaki videonun kaynağını kendisi indiriyor (`chrome.downloads.download`, ad `flow-kopru/<iş>/<iş>-<n>.mp4`). Bu dosyalar `~/Downloads/videoplayback.mp4`, `videoplayback (1).mp4` adıyla iniyordu. Neden: bir eklentinin `onDeterminingFilename` dinleyicisi varsa Chrome `download()`'a verilen adı kendiliğinden uygulamıyor. Bizim dinleyici eklentinin kendi indirmelerinde boş `suggest()` çağırıyordu, ad da URL'den kalıyordu (googlevideo `/videoplayback`). Menüden inen indirmeler (`blob:`, eklentisiz) bundan etkilenmedi; hepsi iş adıyla indi. Artık dinleyici kendi indirmesinde istenen adı öneriyor. İçerik zaten karışmıyordu, çünkü eşleme download id ile, taşıma sha1 ile yapılıyor.
- **Yedek yolun dosyası orijinal değil.** Karodaki video oynatıcının küçültülmüş kopyası: Constrained Baseline, ~0,6-1,0 Mbps. Menüden inen orijinal High profil, ~1,5 Mbps. Yedek yolun kullanılma sebebi her seferinde `download: no Download item in the tile menu`.
- **`indir: "kaynak"`:** İş menüye girmeden doğrudan karodaki videonun kaynağını indirir. Yedek yolu sınamak için var.
- Canlıda doğrulandı: metinden video, 360p, 4 sn, 1 deneme, `indir: "kaynak"`; dosya `~/Downloads/flow-kopru/<iş>/<iş>-1.mp4` adıyla indi.

## 0.3.3 (28 Kasım 2026)

- **Uzun istem süreye sığmıyordu.** Gönderimin süresi 270 sn'ydi (servis çalışanı 300 sn bekliyordu). Çok uzun bir istem (3.000+ karakter) kelime kelime yazılırken süre doldu: iş Generate'ten önce `no answer to gonder in 300 s` ile düştü, kredi gitmedi. Artık süre istemin her karakteri için 70 ms uzuyor (en çok 5 dk daha). Servisin `alinma_sure` sınırı (10 dk) bunun üstünde kalıyor.

## 0.3.2 (28 Kasım 2026)

- **Karakter kurulumu:** `flowq karakter-kur --ad Mira --foto /mutlak/portre.png [--govde /mutlak/govde.png] [--ses Despina] [--kisilik "…" | --kisilik-dosya f.txt] [--proje <id>] [--kaydet karakterler.json]`. Eklenti projenin yeni karakter sayfasını (`/project/<id>/character`) açar, "Yükle" ile portreyi dosya seçiciden verir (Flow karakteri bu anda oluşturur, kimliği adreste: `/character/<kimlik>`), adı yazar, "Ses seçin" listesinden sesi seçip "Karaktere ekle"ye basar, kişiliği yazar, "Gövde oluştur" çipinin kendi "Yükle"siyle gövde görselini verir ve "Bitti"ye basar. Hiçbir şey üretilmez, kredi gitmez. Kimlik ekrana basılır, `--kaydet` ile json'a `{"ad": "kimlik"}` yazılır.
- `flowq karakter-kur --oku --kimlik <id>` bir karakterin adını, sesini, kişiliğini ve dolu yuvalarını (portre, gövde) geri okur.
- Komut yalnız iş alabilen hesabın profilinde ve uçuşta iş yokken çalışır (servis de eklenti de reddeder); bitince sekme projenin kendi sayfasına döner.
- Canlıda doğrulandı: test karakterleri kuruldu ve `--oku` ile geri okundu.

## 0.3.1 (28 Kasım 2026)

- **Yükleme düğmesi bulunamıyordu.** Flowun seçicisi en son kullanılan sekmede açılıyor. Karakter seçilen bir işten sonra Karakterler sekmesinde açıldığı için Medya yükle düğmesi görünmüyordu ve sonraki iki iş Generateten önce `upload: no upload button in the picker` ile düştü (kuyruk 15 dk durdu). Artık yüklemeden önce Tümü sekmesine geçiliyor. Canlıda doğrulandı: Karakterler sekmesinde düğme yok, Tümü sekmesinde var.
- **Engel kurtarması karakterli işleri taşımaz.** "Unusual activity" sonrası kuyruk yeni projeye geçiyordu; Flow karakterleri ise yalnız kuruldukları projede var. Artık `karakterler` alanı dolu işler kendi projesinde kalıyor, ötekiler yeni projeye geçiyor.
- **Karakterler yalnız ingredients modunda.** Frames ve metin işlerinde `karakterler` alanı sessizce yok sayılıyordu; `flowq add` artık böyle bir işi reddediyor.

## 0.3.0 (28 Kasım 2026)

- **Bir referans projeye bir kez yüklenir.** Her referans görseli Flow'a içeriğinin sha1'inden türeyen sabit bir adla gider: `<dosya adı>-<sha1'in ilk 10 hanesi>`. Servis hangi projede hangi görselin bulunduğunu `durum/kuyruk.json` dosyasında `yuklenen[proje][sha1]` olarak tutar. Sonraki işlerde "Medya yükle" yerine seçicide o ad aranır ve seçilir. Seçicide bulunmazsa (Flow'da silinmiş olabilir) aynı adla bir kez daha yüklenir. Başlangıç kareleri her klipte farklı olduğu için her seferinde yüklenir. Önceki sürümlerin bıraktığı kopyalara dokunulmaz.
- **Karakterler:** İşe `"karakterler": ["Mira", ...]` yazılırsa bu Flow karakterleri seçicinin Karakterler sekmesinden adıyla seçilir. Karakterin fotoğrafı ayrıca yüklenmez. Ingredients işinde referans ve karakter toplamı 1-6 olmalı.
- **03:00-08:00 sessiz saat kuralı kaldırıldı.** Yerine bir şey konmadı. Günlük 120 üretim sınırı ve öteki tempo ayarları duruyor. İstenirse `--sessiz 3-8` ile yeniden açılabilir; varsayılanı kapalı.

## 0.2.0 (27 Kasım 2026): üretim

- **Kademeli engel kurtarma.** "unusual activity" görülünce sırayla şunlar olur:
  1. Yeni gönderim durur; uçuştaki işler izlenip indirilir.
  2. Uçuşta iş kalmayınca Flow sayfasının localStorage ve sessionStorage'ı temizlenir ve ana sayfadan yeni bir proje açılır. VEO Automation'ın "Önbelleği Temizle"si (`CLEAR_CACHE_REQUEST`) yalnız depoyu temizliyor; yeni proje onun ayrı kurtarma adımından alındı. Kuyruktaki işler yeni projeye taşınır.
  3. 15 dk beklenir, sonra servisin kendi küçük yoklaması gider: metinden video, 360p, 4 sn, x1. Dosyası `durum/yoklama/` altına iner.
  4. Yoklama geçerse normal tempoya dönülür. Yoklama da engellenirse aynı adımlar 30 dk, sonra 60 dk beklemeyle tekrarlanır. Dördüncü engelde kuyruk durur. `flowq serve --bildir 'komut'` verildiyse o komut mesajla çağrılır. Durum bir kişi `flowq bekleme --temizle` yapana kadar sürer.
  - "requesting generations too quickly" için değişiklik yok: 5 dk beklenir, iş kuyruğun başına döner.
- **Gerçek kullanım hissi** (hepsi rastgele):
  - Generate'ten önce okuma molası: 3-6 sn, üstüne istemin her 100 karakteri için 0,6-1 sn.
  - Gönderimler arası 15-45 sn (önce 10-30 sn).
  - 6-10 gönderimde bir 2-5 dk mola. Bu sırada biten bir video açılıp 4-9 sn izlenir, ızgara aşağı kaydırılıp geri çıkılır.
  - Yazma kelime kelime: kelime başı 40-140 ms, ara ara 0,3-1 sn duraklama (önce 24 karakterlik parçalardı).
  - Günlük üst sınır hesap başına 120 üretimdir (`--gunluk`; çıktı sayısı kadar sayılır). 03:00-08:00 arası gönderim yapılmıyordu; bu kural 0.3.0'da kaldırıldı.
- **Hesap koruması:** `flowq kur --hesap adres@gmail.com` ile yalnız o Google hesabıyla girilmiş profildeki eklenti iş alır. Aynı eklenti klasörü birden çok profilde yüklü olabilir; kredisi biten ya da başka bir hesap iş kapmaz.
- `flowq yenile` artık eklentinin yüklü olduğu her profile gider.
- Kopya koruması: Karolar işe medya kimliğiyle bağlanır. Aynı kimlik iki kez indirilmez. Servis her dosyanın sha1'ini tutar; aynı içerik ikinci bir işe gelirse o iş düşer.

## 0.1.0 (27 Kasım 2026): ilk sürüm ve kabul testi

- Eklenti ve `flowq` servisi kuruldu. Eklenti ayarları, referans ve kare yüklemeyi, istemi, Generate'i, karo takibini ve Flow'un kendi menüsünden indirmeyi yapıyor. Hepsi gerçek girdi olayıyla; Flow'un RPC'lerine ve reCAPTCHA'ya dokunulmuyor.
- Kabul testi: 4 iş 5 dk 12 sn sürdü, engel gelmedi, dosyalar doğru eşleşti. Ayrıntı `KULLANIM.md` içinde.
