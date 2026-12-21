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

- Onboarding singkat, lalu dashboard dengan **Total Saldo = seluruh pemasukan − seluruh pengeluaran**, pemasukan/pengeluaran bulan ini, dan transaksi terakhir
- **Mode Pengguna** saat pertama buka: Pelajar (tanpa anggaran dan dompet/bank) atau Orang Dewasa (fitur lengkap). Bisa diubah kapan saja di Profil.
- Tambah transaksi dengan keypad nominal (atau ketik langsung) + kategori + catatan + foto struk
- Riwayat transaksi, filter, pencarian, dan detail transaksi (edit/hapus)
- **Multi Dompet**: kelola banyak dompet (Tunai, Bank, E-wallet, Tabungan, Lainnya) dengan saldo awal, arsipkan/hapus, transfer antar dompet (tidak mengubah total kekayaan), distribusi saldo, dompet teraktif, dan riwayat transfer. Saldo selalu dihitung dari transaksi + transfer, bukan disimpan.
- **Transaksi Berulang**: aturan pemasukan/pengeluaran harian, mingguan, bulanan, atau tahunan (tanggal 31 otomatis menyesuaikan akhir bulan), konfirmasi manual (default) atau posting otomatis, lewati/jeda aturan, pengingat lokal H-1, hari jatuh tempo, dan saat belum dikonfirmasi. Tidak ada transaksi ganda untuk jadwal yang sama.
- Laporan keuangan: ringkasan pemasukan/pengeluaran dan grafik per kategori
- **Financial Insights** (di halaman Laporan): analisis pengeluaran per kategori, perbandingan bulan ini vs bulan lalu (tanpa pembagian nol), rata-rata harian (per hari kalender & per hari aktif), dan estimasi akhir bulan yang diberi label "Estimasi"
- **Anggaran Pintar (Smart Budget)**: anggaran bulanan/tahunan per kategori dengan ambang peringatan yang bisa diatur (default 50/80/100/110%), rollover sisa bulan lalu (dihitung saat dibaca, tidak pernah ditulis balik), perbandingan anggaran vs aktual 6 bulan, kategori paling sering overrun, tren, dan rekomendasi rata-rata 3 bulan terakhir (hanya saran)
- **Target Tabungan Lanjutan**: banyak target dengan prioritas (Tinggi/Sedang/Rendah), tenggat, dan status selesai; setoran dicatat sebagai ledger `{ id, goalId, amount, date, walletId }` yang mengurangi saldo dompet sumber (uang tidak dihitung dua kali), riwayat setoran bisa dibatalkan, target selesai tetap tersimpan sebagai riwayat dengan opsi buat target baru, proyeksi waktu selesai dari rencana bulanan atau rata-rata 3 bulan terakhir, serta Simulasi What If (hanya saran) yang mengisi prioritas tertinggi lebih dulu lalu melimpah ke target berikutnya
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
    ├── 01-onboarding/ … 12-wallets/   # 10 halaman app
    ├── saku-store.js        # state, localStorage, tema, transaksi
    ├── saku-backup.js       # backup JSON, validasi, restore atomik, CSV, enkripsi
    ├── js/core/             # engine murni (tanpa DOM/storage): analytics, forecast, wallet, recurring, budget, savings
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
- File backup JSON berformat `{ app: "SAKU", backupVersion: 5, createdAt, data }`. Versi lama dimigrasikan di `saku-backup.js` (`MIGRATIONS`), versi lebih baru ditolak dengan pesan jelas. Backup v1 otomatis mendapat dompet default "Dompet Utama" dan transaksi lama dipetakan ke dompet itu; backup juga membawa data dompet, transfer, aturan berulang, anggaran, target tabungan, dan setoran tabungan (v2 -> v3 menambah daftar berulang kosong; v3 -> v4 mengubah anggaran lama `{category, limit, month}` ke bentuk baru; v4 -> v5 menambah ledger setoran kosong); CSV menambah kolom Dompet. Backup juga menyimpan mode pengguna (`usageType`); backup lama tanpa field itu dianggap Orang Dewasa.
- Restore bersifat atomik: semua data ditulis dulu ke memori, dibaca ulang untuk verifikasi, dan dikembalikan ke kondisi lama jika ada yang gagal. Sebelum restore, kondisi sekarang otomatis di-snapshot ke backup otomatis.
- Financial Insights dihitung murni di JavaScript lokal dari transaksi pengeluaran (pemasukan diabaikan). Engine di `js/core/` tidak menyentuh DOM/storage dan bisa diuji di Node: `node tests/phase2-insights.test.js`, `node tests/phase3-wallet.test.js`, `node tests/phase3-recurring.test.js`, `node tests/phase3-budget.test.js`, dan `node tests/phase4-savings.test.js`. Perbandingan bulanan memakai rumus `(sekarang − lalu) / lalu × 100%`; jika bulan lalu tidak punya pengeluaran, persentase tidak dihitung dan UI menampilkan "Data pembanding tidak tersedia". Estimasi akhir bulan = `rata-rata pengeluaran harian × jumlah hari` dan selalu berlabel estimasi (menjadi final saat bulan sudah berakhir).
- Saldo dompet = saldo awal + pemasukan − pengeluaran + transfer masuk − transfer keluar (dihitung ulang dari ledger). Dompet yang punya transaksi tidak bisa dihapus, hanya diarsipkan; dompet yang diarsipkan tetap muncul di riwayat lama tapi tidak bisa dipakai transaksi/transfer baru. Minimal satu dompet aktif harus ada.
- Transaksi berulang disimpan sebagai aturan; transaksi baru dibuat saat dikonfirmasi atau saat jatuh tempo untuk aturan bertanda otomatis. Kunci dedupe `recurringRuleId + occurrenceDate` mencegah pencatatan ganda. Pengingat dijadwalkan lewat AlarmManager lokal (tanpa internet) dan dijadwalkan ulang setelah reboot.
- Anggaran disimpan dengan bentuk `{ id, categoryId, amount, period, startDate, endDate, rollover, thresholds, notified, createdAt }`. Engine `js/core/budget-engine.js` menghitung pemakaian hanya dari transaksi pengeluaran kategori yang sama dalam rentang tanggal anggaran, rollover berantai khusus anggaran bulanan (maksimal 240 bulan), peringatan ambang dicatat per bulan di `notified` agar tidak muncul dua kali, dan rekomendasi 3 bulan hanya saran yang bisa dipakai untuk mengisi formulir. Data anggaran lama tanpa `id` tetap bisa dibaca, diedit, dan dihapus.
- Target tabungan disimpan dengan bentuk `{ id, name, targetAmount, savedAmount, targetDate, priority, monthlyPlan, status, completedAt, createdAt, icon }`; `savedAmount` hanya saldo awal data lama, uang baru dicatat di ledger `saku_contributions`. Engine `js/core/savings-engine.js` menghitung progres, proyeksi (rencana bulanan, atau rata-rata setoran 3 bulan terakhir bila rencana 0), kebutuhan per bulan terhadap tenggat, urutan prioritas, dan simulasi What If tanpa menulis data apa pun. Saldo dompet = saldo awal + pemasukan - pengeluaran + transfer - setoran tabungan. Target otomatis berstatus selesai saat terkumpul >= target (dengan tanggal selesai); membatalkan setoran mengembalikan status ke aktif dan saldo dompet.
