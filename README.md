# My Budget

Şəxsi büdcə tətbiqi. İnterfeys Azərbaycan dilindədir; server, istifadəçi hesabı və ödəniş inteqrasiyası yoxdur. GitHub Pages üzərindən statik sayt kimi işləyir.

## Vacib: əvvəl mövcud qeydlərini qoru

1. Köhnə tətbiqdə **Bölmələr → Yaddaş, məxfilik və yedək** hissəsini aç.
2. Mümkündürsə şifrəli yedək endir və faylın həqiqətən saxlandığını yoxla. Şifrə bərpa edilmir.
3. Yeni GitHub Pages ünvanında **Yedəyi aç** vasitəsilə həmin faylı bərpa et. Şifrəli fayl üçün əvvəl yedək şifrəsini daxil et.

**Köhnə önizləmənin qeydləri yeni ünvana avtomatik köçmür.** localStorage və IndexedDB məlumatları brauzerin origin-i ilə bağlıdır. Başqa brauzer, cihaz, inkognito rejimi və ya fərqli domen ayrı yaddaş deməkdir. “Saxlanmadı” xəbərdarlığı görünərsə səhifəni bağlamazdan əvvəl yedək endir. Brauzer məlumatlarını silmək qeydləri silə bilər.

Yedəyi bərpa etmək cari məlumatları əvəz edir; əvvəl yeni saytda da mövcud yedəyini endir. Əvvəlki açıq JSON və şifrəli yedək formatları qorunub. Köhnə yaddaş açarları bilərəkdən dəyişdirilməyib.

## GitHub-a yükləmək və saytı açmaq

Tövsiyə olunan repozitoriya adı: `my-budget`. Tətbiqin ekrandakı adı: **My Budget**.

1. GitHub-da yeni repozitoriya yarat. Public repo açsan, tətbiqdə yazılmış **Revan Quliyev** adı və RQ loqosu hamıya görünəcək. İstəsən yayımdan əvvəl `index.html` daxilində adı dəyiş. Repozitoriyanın məxfiliyi Pages saytına avtomatik giriş məhdudiyyəti vermir; Pages imkanları GitHub planından da asılıdır.
2. ZIP-i kompüterdə aç. `my-budget` qovluğunun **içindəkiləri** repo kökünə yüklə: `index.html`, `assets/`, `tests/`, `tools/`, `package.json`, `README.md`, `.github/`, `.gitignore`, `.nojekyll`. GitHub ZIP faylını özü açmır. `.github/workflows/pages.yml` faylının da yükləndiyini yoxla; bəzi fayl seçiciləri nöqtə ilə başlayan qovluqları gizlədir.
3. Əsas branch `main` olsun. Başqa branch istifadə etsən, `.github/workflows/pages.yml` daxilində branch adını dəyiş.
4. Repo daxilində **Settings → Pages → Build and deployment → Source → GitHub Actions** seç.
5. **Actions → Check and deploy My Budget → Run workflow** seç. İlk push vaxtı Pages hələ aktiv deyildisə, bu addım yenidən yoxlama və yerləşdirmə başladır.
6. Yoxlamalar və deployment uğurla bitəndən sonra **Settings → Pages** və ya workflow-un `github-pages` mühitində sayt linkini aç.

Hazırda heç bir repo yaradılmayıb və heç nə GitHub-a göndərilməyib. Bu paket yükləmək üçün hazırlanıb; saytda deployment nəticəsi ayrıca yoxlanmalıdır.

### Alternativ: branch-dan yayımlamaq

Actions istifadə etmək istəmirsənsə, `index.html`, `assets/`, `.nojekyll` fayllarını repo kökündə saxla və **Settings → Pages → Deploy from a branch → main → /(root)** seç. Bu variantda `.github/workflows/pages.yml` faylını repoya əlavə etmə. Bütün aktiv ünvanlar nisbidir; sayt repo alt yolunda da işləmək üçün hazırlanıb.

## Lokal işə salmaq

Python 3 quraşdırılmış kompüterdə layihə qovluğunda:

```sh
python3 -m http.server 8000
```

Sonra brauzerdə `http://localhost:8000` aç. `file://` ilə iki dəfə klikləmək əvəzinə localhost və ya GitHub Pages HTTPS ünvanından istifadə et; yaddaş və Web Crypto imkanları brauzerə görə dəyişə bilər.

## Qovluqlar

```text
my-budget/
├── index.html
├── assets/
│   ├── css/styles.css
│   ├── js/app.js
│   ├── fonts/inter-400.woff
│   ├── fonts/inter-500.woff
│   ├── fonts/inter-600.woff
│   ├── fonts/OFL.txt
│   └── favicon.svg
├── tests/
│   ├── budget.test.cjs
│   └── validate_project.py
├── tools/build_site.py
├── .github/workflows/pages.yml
├── .gitignore
├── .nojekyll
└── package.json
```

`tools/build_site.py` yalnız sayt fayllarını `_site/` qovluğuna kopyalayır. Şəxsi yedəklər, testlər və inkişaf faylları Actions ilə sayt paketinə daxil edilmir.

## Yoxlamalar

Node.js 20+ və Python 3 ilə, əlavə paket quraşdırmadan:

```sh
python3 tests/validate_project.py
node --check assets/js/app.js
node --test tests/budget.test.cjs
python3 tools/build_site.py
```

Node testləri maliyyə məntiqini, saxlama axınını, formanın altındakı siyahını və şifrəli yedəyin açılmasını test edir. DOM sınaqları imitasiya mühitindədir: real Android/iPhone, brauzer renderi və GitHub deployment yoxlaması deyil.

## Qorunmuş imkanlar

- Gəlir/xərc, aylıq və maaş dövrü hesabatları, kreditin ümumi xərcə daxil edilməsi.
- Gündəlik büdcə, alış simulyatoru, limitlər, planlı ödənişlər, şablonlar və virtual yığım hədəfləri.
- Xərc/gəlir formasının altında dövrə uyğun yenilənən qeydlər, tarixçə, redaktə, silmə və geri alma.
- localStorage + IndexedDB; JSON yedəyi və PBKDF2/AES-GCM ilə şifrəli yedək.
- Yığcam mobil kart, Revan Quliyev adı, RQ “Möhür” loqosu, gil panellər, LED kənarlar və axıcı xərc/gəlir seçimi.
- Əlavə kredit xülasəsi İcmalda göstərilmir; Kredit sürətli düyməsi və hesablamalar qalır.
- Məlumat bölməsində **PDF / Çap**; reduced-motion dəstəyi; lokal Inter şriftləri.

## Məxfilik və təhlükəsizlik

Maliyyə qeydləri tətbiq kodu tərəfindən serverə və ya GitHub-a göndərilmir. Tətbiqdə hesab, bulud sinxronizasiyası və analitika yoxdur. Statik faylların açılması isə hostinqə adi veb sorğuları yaradır.

Brauzerin yerli yaddaşı bu tətbiq tərəfindən şifrələnmir. “Məbləğləri gizlət” düyməsi yalnız görüntünü gizlədir, qeydləri şifrələmir. Şifrəli yedək ayrıca fayldır; onun şifrəsini güclü və etibarlı yerdə saxla. Şifrəsiz JSON həssas məlumat saxlayır.

**Şəxsi yedəkləri, gəlir/xərc məlumatlarını və şifrələri repoya yükləmə.** `.gitignore` yalnız bəzi tipik fayl adlarını saxlayır; bütün həssas faylları avtomatik tanımır. Paylaşılan cihazda və ya ortaq brauzer profilində şəxsi məlumat saxlama riskini nəzərə al.

Bu layihə bank hesabı və ödəniş xidməti deyil. Kart şəkli vizual təqdimatdır. Bu paket APK və ya quraşdırıla bilən offline PWA deyil; Android paketləməsi ayrıca mərhələdir.

## Şrift lisenziyası

Inter şriftləri: Copyright 2016 The Inter Project Authors. SIL Open Font License 1.1 — `assets/fonts/OFL.txt`. Proqram kodu üçün ayrıca açıq-mənbə lisenziyası bu paketdə seçilməyib.
