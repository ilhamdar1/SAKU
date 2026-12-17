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
- **Financial Insights** (di halaman Laporan): analisis pengeluaran per kategori, perbandingan bulan ini vs bulan lalu (tanpa pembagian nol), rata-rata harian (per hari kalender & per hari aktif), dan estimasi akhir bulan yang diberi label "Estimasi"
- Anggaran per kategori dengan progress bar
- Target tabungan (savings goals)
- Profil, ganti tema **Terang/Gelap**, reset data
- **Backup & Restore**: simpan semua data ke file JSON lewat Storage Access Framework (opsional dikunci kata sandi, AES-GCM + PBKDF2), pulihkan dengan validasi + ringkasan + konfirmasi (semua-atau-tidak-sama-sekali), export transaksi ke CSV, backup otomatis harian di penyimpanan privat aplikasi
- Tombol back HP kembali ke halaman sebelumnya, bukan langsung keluar app

## Screenshot

| Terang | Gelap | Tambah Transaksi |
| --- | --- | --- |
| ![Home terang](screenshots/1-home-terang.png) | ![Home gelap](screenshots/2-home-gelap.png) | ![Tambah transaksi](screenshots/3-tambah-transaksi.png) |

## Struktur Project

```
app/src/main/
├── java/com/rais/saku/MainActivity.java   # host WebView, back handler, bridge SAF backup
├── AndroidManifest.xml
└── assets/
    ├── 01-onboarding/ … 11-dark-mode-dashboard/   # 9 halaman app
    ├── saku-store.js        # state, localStorage, tema, transaksi
    ├── saku-backup.js       # backup JSON, validasi, restore atomik, CSV, enkripsi
    ├── js/core/             # engine murni (tanpa DOM/storage): analytics, forecast
    ├── js/services/         # perekat engine ke SakuStore (read-only)
    ├── js/ui/               # render Financial Insights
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
- File backup JSON berformat `{ app: "SAKU", backupVersion: 1, createdAt, data }`. Versi lama dimigrasikan di `saku-backup.js` (`MIGRATIONS`), versi lebih baru ditolak dengan pesan jelas.
- Restore bersifat atomik: semua data ditulis dulu ke memori, dibaca ulang untuk verifikasi, dan dikembalikan ke kondisi lama jika ada yang gagal. Sebelum restore, kondisi sekarang otomatis di-snapshot ke backup otomatis.
- Financial Insights dihitung murni di JavaScript lokal dari transaksi pengeluaran (pemasukan diabaikan). Engine di `js/core/` tidak menyentuh DOM/storage dan bisa diuji di Node: `node tests/phase2-insights.test.js`. Perbandingan bulanan memakai rumus `(sekarang − lalu) / lalu × 100%`; jika bulan lalu tidak punya pengeluaran, persentase tidak dihitung dan UI menampilkan "Data pembanding tidak tersedia". Estimasi akhir bulan = `rata-rata pengeluaran harian × jumlah hari` dan selalu berlabel estimasi (menjadi final saat bulan sudah berakhir).
