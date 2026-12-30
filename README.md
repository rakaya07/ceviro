# Cevirio

Resimleri çeviren, videoları indiren ve sıkıştıran bir Windows uygulaması. Dosyaların bilgisayarından çıkmaz, işlemler kendi bilgisayarında yapılır.

![Cevirio arayüzü](docs/arayuz.png)

## Ne işe yarar?

| Araç | Ne yapar |
|---|---|
| **Resim** | PNG, JPG ve WebP arasında toplu çevirir. Kaliteyi ve en büyük boyutu sen seçersin, öncesini ve sonrasını kaydırmalı çizgiyle karşılaştırırsın. Squoosh'un açık kaynaklı motorlarını kullanır. |
| **İndir** | YouTube, Instagram, TikTok gibi sitelerden MP4 veya MP3 indirir. Videonun sadece bir bölümünü alabilir, birden fazla bağlantıyı ve oynatma listesini sırayla indirebilir. |
| **Sıkıştır** | Videoları toplu küçültür. Kaliteye göre ya da "en fazla 10 MB" gibi hedef boyuta göre çalışır. |
| **Kareler** | Videodan tek kareyi, belirli aralıklarla kareleri ya da bütün kareleri PNG, JPG veya WebP olarak kaydeder. |
| **Eklenti** | Chrome'da YouTube videolarının altına "İndir" düğmesi ekler ve seçimini Cevirio'ya gönderir. |

**Sağ tık menüsü:** Resimlere, videolara ve klasörlere sağ tıklayarak da çevirebilir, sıkıştırabilir veya kare alabilirsin. Windows 11'de seçenekler "Daha fazla seçenek göster" altındadır.

Orijinal dosyalar silinmez, var olan dosyaların üzerine yazılmaz.

## Kurulum

1. [Releases](../../releases) sayfasından `Cevirio-Kurulum.exe` dosyasını indir ve çalıştır.
2. "Windows kişisel bilgisayarınızı korudu" uyarısı çıkarsa **Ek bilgi → Yine de çalıştır** de. Uygulama dijital olarak imzalı olmadığı için çıkar.
3. Video araçları (yt-dlp, FFmpeg, Deno) ilk kullanımda bir kez indirilir, yaklaşık 165 MB.

Windows 10 veya 11 (64 bit) gerekir.

### Chrome eklentisi

Uygulamada **Eklenti** sayfasını aç ve oradaki dört adımı izle. Eklentinin kodu [`extension`](extension) klasöründedir.

## Geliştirme

Node.js 22 gerekir.

```bash
npm install
npm start          # uygulamayı aç
npm run dist       # dist/Cevirio-Kurulum.exe oluştur (MinGW-w64 gcc gerekir)
npm run smoke      # derlenmiş uygulamayla bir PNG'yi WebP'ye çevirip dener
```

Releases sayfasından `v1.3.0` gibi yeni bir sürüm yayınlandığında ya da böyle bir etiket gönderildiğinde GitHub Actions kurulum dosyasını Windows'ta derler, dener ve Releases sayfasına ekler.

```
src/            Ana süreç: pencere, dosya işlemleri, video araçları
src/ui/         Arayüz ve resim kodlayıcıları
extension/      Chrome eklentisi
native/         Sağ tık seçimlerini toplayan küçük Windows programı
build/          Kurulum betiği ve ikon
test/           Derlenmiş uygulama denemesi
```

## Kullanılan projeler

[Electron](https://www.electronjs.org), [jSquash](https://github.com/jamsinclair/jSquash) (libwebp, MozJPEG, OxiPNG), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [FFmpeg](https://ffmpeg.org), [Deno](https://deno.com), [Lucide](https://lucide.dev).

## Uyarı

Yalnızca kendi içeriğini ya da indirme iznin olan videoları indir. YouTube, Instagram ve benzeri siteler izinsiz indirmeyi yasaklar.
