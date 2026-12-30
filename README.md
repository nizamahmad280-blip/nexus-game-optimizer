# NEXUS GAME OPTIMIZER

Plugin optimasi gaming untuk Android yang berjalan lewat AxManager — **tanpa root**.
Membantu HP tetap mulus saat main game: kurangi gangguan aplikasi background,
atur animasi sistem, dan aktifkan mode gaming khusus per game.

## Fitur

**Gratis:**
- Pantau CPU, RAM, baterai, dan aplikasi yang sedang berjalan di depan
- Mode gaming per game + restore otomatis
- Buka game langsung dari WebUI, tanpa bolak-balik ke home screen
- **FPS Meter** — ukur FPS aplikasi/game yang sedang berjalan di depan
- Toggle **Refresh Rate Maksimum** & **Jangan Ganggu (DND)** manual

**PRO (butuh license key):**
- **Boost** — bersihkan proses background dengan sekali tekan, lengkap dengan laporan RAM sebelum dan sesudah
- **Preset Ultra** — Boost + trim cache + animasi rendah + refresh maksimum + Jangan Ganggu dalam sekali tekan
- **Trim Cache** — bersihkan cache aplikasi yang menumpuk
- **Refresh Rate Maksimum & Jangan Ganggu (DND)** — paksa layar ke refresh rate tertinggi dan senyapkan notifikasi selama bermain (toggle manual gratis, penerapan otomatisnya lewat profil)
- **Profil per-game** — refresh rate & DND tersimpan terpisah untuk tiap judul game dan diterapkan otomatis oleh Gaming Mode/Auto-Apply
- **FPS Overlay Melayang** — angka FPS mengambang di layar saat bermain
- **Governor Performance** (mode root) — kunci performa CPU selama gaming, otomatis kembali setelah selesai

## Syarat

- HP Android dengan aplikasi **AxManager** terinstall dan sudah diaktifkan
  (lewat Wireless Debugging/ADB, atau root bila HP kamu sudah root)
- Agar Auto-Apply dan FPS overlay tetap berjalan di background, setel baterai AxManager ke **"Tanpa batasan"** (Settings → Aplikasi → AxManager → Baterai → Tanpa batasan). Tanpa itu, sistem HP bisa menghentikan plugin di background.
- File plugin: `NEXUS-GAME-OPTIMIZER-v1.0.0.zip`

## Cara install

1. Download file zip plugin di atas
2. Buka AxManager → tab **Plugin** → tombol **+** → **Install from Storage**
3. Pilih file zip-nya, tunggu sampai selesai
4. Aktifkan / re-ignite plugin-nya, lalu buka WebUI-nya dari daftar plugin

## Cara aktifkan PRO

1. Di WebUI, scroll ke bagian paling bawah **License PRO**
2. Tekan **Salin** pada kode device HP-mu, lalu kirim kode itu ke penjual
3. Penjual akan mengirimkan key khusus HP-mu (format `NEXUS-xxxxxxxx-xxxxxxxx`)
4. Tempel key tersebut di kolom yang tersedia → tekan **Aktifkan PRO**
5. Fitur PRO (Boost, Ultra, Trim Cache, refresh/DND, profil per-game, FPS overlay) langsung bisa dipakai

## Pembelian NEXUS PRO

Lisensi PRO (1 key untuk 1 perangkat) tersedia di halaman resmi berikut:

**https://lynk.id/nexxus**

Setelah pembayaran, ikuti panduan aktivasi yang diberikan untuk menerima key
khusus perangkat kamu.

## Tanya jawab

**Key saya tidak bisa dipakai di HP lain?**
Normal. Satu key hanya berlaku untuk satu HP — itu memang sistemnya.

**Saya ganti HP / reset HP, key-nya tidak jalan lagi?**
Kode device HP berubah setelah ganti HP atau reset pabrik, jadi key lama tidak
berlaku lagi. Hubungi penjual dengan screenshot WebUI yang menunjukkan kode
device baru kamu. Key pengganti pertama diberikan gratis; penggantian
berikutnya berbayar sesuai ketentuan di bawah.

**Pengaturan yang diubah bisa dikembalikan?**
Bisa. Di WebUI tersedia pilihan restore untuk mengembalikan pengaturan animasi seperti semula.

**Bagaimana cara update ke versi terbaru?**
Download zip versi terbaru dari penjual, lalu install seperti cara install di atas
(plugin lama akan tertimpa dengan yang baru).

**Apakah fitur tetap jalan kalau AxManager ditutup?**
Ya, selama AxManager tidak di-Force Stop. Auto-Apply tetap menerapkan dan
memulihkan pengaturan saat game dibuka/ditutup, dan FPS overlay tetap melayang.
Setelan yang sudah diterapkan (animasi, refresh rate, DND) tetap berlaku sampai
Gaming Mode dimatikan. Force Stop akan menghentikan layanan background plugin —
buka AxManager lagi untuk mengaktifkannya kembali.

**Cara menghapus plugin?**
Di daftar Plugin AxManager, hapus/uninstall plugin ini. Pengaturan yang pernah
diubah plugin akan dikembalikan oleh proses uninstall.


## Aturan license & penggantian key

1. Satu key berlaku untuk **satu HP saja** dan tidak boleh dipindahkan atau dibagikan ke HP lain.
2. HP baru atau HP yang di-reset pabrik menghasilkan kode device baru, sehingga membutuhkan key baru.
3. **Key pengganti pertama gratis**, dengan syarat mengirim screenshot WebUI yang menunjukkan kode device baru kamu.
4. Key pengganti berikutnya berbayar **Rp10.000**.
5. Penjual mencatat kode device dari setiap key yang diterbitkan. Permintaan penggantian yang berulang dengan kode device berbeda-beda dapat ditolak.
6. Key yang diperoleh dengan cara tidak wajar (mis. disebarluaskan) dapat dicabut pada versi berikutnya.

## Catatan

- Hasil di tiap HP bisa berbeda; tidak ada klaim bebas lag 100%.
- Plugin ini adalah produk independen dan tidak terafiliasi dengan AxManager.

Belum punya key PRO? Hubungi penjual tempat kamu mendapatkan file ini.
