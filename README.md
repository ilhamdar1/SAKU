# SAKU — Catatan Keuangan

Aplikasi catatan keuangan pribadi untuk Android. **100% offline**: tidak ada internet, iklan, CDN, atau data demo. Semua data (transaksi, anggaran, target tabungan, profil) tersimpan lokal di perangkat.

Antarmuka dibangun dengan HTML + CSS + JavaScript yang dibundel di dalam APK dan ditampilkan lewat satu `WebView`, jadi ukuran APK kecil (~1,5 MB) dan tidak butuh update server.

## Download

APK siap install (debug build, Android 7.0+):

**[⬇ Download SAKU.apk](https://github.com/ilhamdar1/SAKU/raw/main/SAKU.apk)** — 1,5 MB

Cara install:
1. Download `SAKU.apk` ke HP.
2. Buka file-nya, izinkan "Install unknown apps" untuk browser/file manager kalau diminta.
3. Selesai — tidak perlu akun, langsung bisa dipakai.

## Fitur

- Onboarding singkat, lalu dashboard saldo, pemasukan/pengeluaran bulan ini, dan transaksi terakhir
- Tambah transaksi dengan keypad nominal (atau ketik langsung) + kategori + catatan + foto struk
- Riwayat transaksi, filter, pencarian, dan detail transaksi (edit/hapus)
- Laporan keuangan: ringkasan pemasukan/pengeluaran dan grafik per kategori
- Anggaran per kategori dengan progress bar
- Target tabungan (savings goals)
- Profil, ganti tema **Terang/Gelap**, reset data
- Tombol back HP kembali ke halaman sebelumnya, bukan langsung keluar app

## Screenshot

| Terang | Gelap | Tambah Transaksi |
| --- | --- | --- |
| ![Home terang](screenshots/1-home-terang.png) | ![Home gelap](screenshots/2-home-gelap.png) | ![Tambah transaksi](screenshots/3-tambah-transaksi.png) |

## Struktur Project

```
app/src/main/
├── java/com/rais/saku/MainActivity.java   # host WebView + back handler
├── AndroidManifest.xml
└── assets/
    ├── 01-onboarding/ … 11-dark-mode-dashboard/   # 9 halaman app
    ├── saku-store.js        # state, localStorage, tema, transaksi
    ├── saku-ui.css          # komponen + palet terang & gelap
    ├── saku-tailwind.css    # Tailwind yang sudah dikompilasi lokal
    ├── saku-fonts.css + fonts/   # font lokal (tanpa CDN)
    └── logo.png
```

## Build dari Source

Butuh Android Studio (atau JDK 17+) dan Android SDK.

```bash
git clone https://github.com/ilhamdar1/SAKU.git
cd SAKU
./gradlew assembleDebug
# hasil: app/build/outputs/apk/debug/app-debug.apk
```

Buka juga bisa langsung lewat Android Studio: **File → Open** → pilih folder project → Run.

## Catatan Teknis

- Data disimpan di `localStorage` WebView, jadi otomatis hilang kalau app di-uninstall atau data app dibersihkan.
- Back button ditangani di `MainActivity` (`web.canGoBack()` → `web.goBack()`), dengan `android:enableOnBackInvokedCallback="false"` agar tetap jalan di Android versi baru.
- Mode gelap dibuat dengan remap token warna di `saku-ui.css` (bukan halaman terpisah), ikut palet desain Material 3.
- Request file (foto struk) memakai file chooser bawaan Android lewat `WebChromeClient`.
