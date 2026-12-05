# Desain Markas: Rebrand, Kantor 3D Hidup, dan Divisi Dinamis

## Ringkasan Tujuan

1. **Rebrand ke Markas** - Mengganti nama "Kantor AI" menjadi **Markas** beserta ikon logo topbar dan `/favicon.svg` baru yang tegas, minimalis, dan konsisten dengan palet `#211f33` dan aksen `#e4572e`.
2. **Kantor 3D Hidup & Organik (Ringan)** - Menghidupkan suasana kantor dengan agen yang dapat berjalan antar titik ruangan sesuai statusnya, micro-animation ringan (layar monitor, uap kopi, tanaman), serta tata letak eksterior/interior yang lebih kaya dan natural menggunakan sebaran acak deterministik.
3. **Ekspansi Divisi Dinamis (Pendekatan A)** - Menghilangkan hardcode 3 ruangan (`bizdev`, `keuangan`, `studio`) agar daftar divisi bersumber dari satu definisi terpusat, lebar gedung dan batas kamera otomatis menyesuaikan jumlah divisi, sekaligus menambah divisi demo ke-4 (`riset`) dan script seed demo.

---

## 1. Rebrand: Markas, Logo & Favicon

### File Terdampak
- `index.html`
- `public/favicon.svg`
- `src/App.svelte`
- `src/pages/Office.svelte` (teks screen-reader)

### Rancangan Visual
- **Nama Brand**: `Markas` (menggantikan `Kantor AI` pada `<title>` dan header `.brand-copy`). Jam WIB tetap tampil di bawah judul.
- **Konsep Ikon**: Kubus ruang isometrik / bingkai markas geometris dengan sudut tegas (selaras dengan tampilan kantor isometrik) dan satu titik beacon aktif `#e4572e` di kanan atas (menandakan status operasional agen).
- **Favicon (`public/favicon.svg`)**: `viewBox="0 0 64 64"`, latar squircle `#211f33`, garis/bidang kubus isometrik `#fffaf3` dengan proporsi tebal agar terbaca tajam pada ukuran `16x16` tab browser, serta lingkaran aksen `#e4572e`.
- **Logo Topbar (`src/App.svelte`)**: SVG inline `20x20` dengan siluet yang sama agar brand mark dan favicon seragam.

---

## 2. Kantor 3D Hidup, Ringan & Organik (`src/scene/office.ts`)

### Prinsip Performa
- Seluruh elemen tambahan memakai **shared geometries** dan material ringan (`MeshLambertMaterial` / `MeshBasicMaterial`), tanpa shadow map real-time dan tanpa particle emitter berat.
- Animasi berjalan pada loop yang sudah di-throttle (30fps mobile, 60fps desktop) dan otomatis berhenti saat tab `hidden` atau `prefers-reduced-motion: reduce`.

### Aktivitas Agen Berbasis Status (Opsi 2 Ringan)
Setiap `AgentVisual` menyimpan posisi kursi asal (`chairPos`), posisi saat ini (`currentPos`), fase acak deterministik (`phase`), dan waypoint sederhana berbasis koordinat lokal ruangannya:

- **Jalur Aman Anti-Tabrak**:
  Kursi dan meja berada di `SEAT_LAYOUT`. Gerak berjalan melewati koridor tengah ruangan (`z ≈ -0.05`) atau jalur bebas meja di area depan/belakang (`z ≈ 3.15` untuk lounge/espresso), sehingga agen tidak menembus meja.
- **Perilaku per Status**:
  - `working`: Duduk di kursi menghadap monitor; tangan mengetik dinamis; kepala sesekali menoleh ke catatan/layar; layar monitor berdenyut lembut; lampu meja menyala hangat; uap kopi kecil naik perlahan di atas cangkir meja.
  - `reviewing`: Secara berkala berjalan pelan membawa dokumen (`paper.visible = true`) menuju area papan tulis/tengah ruangan atau menghampiri sisi meja rekan terdekat di ruangan yang sama, berhenti mengamati sejenak, lalu kembali ke kursi.
  - `idle`: Berjalan santai menuju area lounge/espresso/jendela di ruangannya sambil membawa cangkir (`mug.visible = true`), menikmati jeda singkat, lalu kembali duduk.
  - `blocked`: Berdiri dan mondar-mandir pendek di sekitar belakang/koridor kursinya sambil menggerakkan kepala/tangan resah; permukaan meja tetap memberi pulse peringatan `#e4572e`.
  - `offline`: Tetap duduk tenang dengan warna teredam, layar dan lampu padam.
- **Orkestrator Visual**:
  Agen dengan `isOrchestrator = true` mendapat aksen visual halus (pin kerah/lencana kecil di dada + tanda di label pill) dan saat `reviewing` dapat berjalan ke area depan Mission Board.
- **Sinkronisasi Label Overlay**:
  `updateLabels()` memproyeksikan `state.group.position` aktual setiap frame sehingga label nama selalu mengikuti agen yang sedang berjalan.

### Desain Lingkungan Lebih Kaya & Sebaran Natural (Deterministik)
Menggunakan PRNG ber-seed tetap (`mulberry32`) agar posisi/variasi terasa organik tanpa berubah-ubah acak tiap reload:

- **Eksterior & Taman**:
  - Pohon (*multi-crown*) ditempatkan lebih organik di sekeliling plinth halaman dengan variasi skala, rotasi, tinggi batang, dan 4 palet hijau daun.
  - Tambahan semak rendah (*shrub clusters*), batu taman kecil, batu pijakan jalur masuk, bangku halaman, dan lampu taman di sisi depan.
- **Interior Ruangan**:
  - Tanaman indoor dengan goyangan daun sangat halus.
  - Tambahan detail per ruangan sesuai tema: bantal warna di sofa lounge, papan kanban/whiteboard kecil di dinding samping atau belakang, dan variasi buku berwarna di lemari.

---

## 3. Ekspansi Divisi Dinamis (Pendekatan A + Demo Divisi Baru)

### Sumber Kebenaran Tunggal (`lib/rooms.ts`)
- Mengganti `export type Room = 'bizdev' | 'keuangan' | 'studio'` di `lib/types.ts` menjadi `export type Room = string` dengan validasi format slug (`^[a-z0-9_-]{1,24}$`) saat registrasi agen.
- Membuat `lib/rooms.ts` berisi konfigurasi divisi (dapat diimpor oleh UI, scene 3D, CLI, dan validasi):
  - `bizdev` ("Bizdev", aksen `#e4572e`, tema `'lounge'`)
  - `keuangan` ("Keuangan", aksen `#f2b134`, tema `'board'`)
  - `studio` ("Studio", aksen `#2a9d8f`, tema `'espresso'`)
  - `riset` ("Riset", aksen `#3a86ff`, tema `'lab'`) — **divisi demo ke-4** untuk membuktikan dukungan multi-divisi bekerja end-to-end.
- Posisi `x` tiap ruangan dihitung otomatis secara simetris:
  `x = (index - (ROOMS.length - 1) / 2) * ROOM_WIDTH` (`ROOM_WIDTH = 8`).

### Penyesuaian Scene 3D & Kamera (`src/scene/layout.ts`, `src/scene/camera.ts`, `src/scene/office.ts`)
- **Geometri Adaptif**:
  - Lebar lantai kayu, bangunan dasar, dinding belakang, plinth hijau, dan garis pembatas depan otomatis dihitung dari `totalWidth = ROOMS.length * ROOM_WIDTH`.
  - Sekat antar ruangan (`room dividers`) otomatis dibuat di setiap perbatasan `x` antara ruangan bersebelahan.
  - Jendela belakang dipasang di setiap ruangan kecuali ruangan yang menampung Mission Board utama (ruangan tengah).
  - Furnitur per ruangan dipilih berdasarkan `room.theme` (`lounge`, `board`, `espresso`, `lab`), bukan `if (room.id === ...)`.
- **Kamera Adaptif (`src/scene/camera.ts`)**:
  - `PAN_LIMITS.minX` / `maxX` dan `roomPreset('all').width` otomatis dihitung dari `ROOMS.length * ROOM_WIDTH` sehingga seluruh divisi muat dalam tampilan `Semua` dan tetap bisa di-pan hingga ujung ruangan terluar.
- **CLI & UI (`cli/index.ts`, `src/pages/Office.svelte`, `src/pages/Agents.svelte`)**:
  - CLI `--room` menerima daftar `ROOM_IDS` dari `lib/rooms.ts`.
  - `Office.svelte` (room switcher & mobile default room) serta `Agents.svelte` (filter divisi) membaca `ROOMS` secara dinamis.

### Data Demo (`scripts/seed.ts`)
- Menambahkan script `bun run seed` (`scripts/seed.ts`) yang bersifat idempoten untuk mengisi contoh agen demo (1 orkestrator + agen aktif di `bizdev`, `keuangan`, `studio`, dan `riset` dengan status bervariasi: `working`, `reviewing`, `idle`, `blocked`), tugas + dependensi, jadwal kalender, dan catatan aktivitas agar tampilan kantor langsung hidup saat demo.

---

## Catatan Arsitektur Shared Brain & Orchestrator (Existing)

- Sistem sudah memiliki **shared brain** lewat database Turso/libSQL bersama (`agents`, `tasks`, `task_dependencies`, `calendar_events`, `events`/notes) yang diekspos ke seluruh agen melalui `bun run ruang` dan dipantau UI via `/api/snapshot`.
- **Orkestrator** (`--orchestrator` / `is_orchestrator`) sudah didukung untuk memberi tugas (`task assign`), mengatur dependensi (`task dep`), dan mencatat keputusan (`note`).
- Batas desain tetap dipertahankan: Markas mencatat dan memvisualisasikan koordinasi state secara read-only di UI; penjadwalan eksekusi proses agen tetap berada di luar board.
