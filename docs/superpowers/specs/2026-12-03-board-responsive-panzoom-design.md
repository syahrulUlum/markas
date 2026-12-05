# Ruang v2 — Perbaikan Board, Responsivitas, dan Kontrol Kamera Kantor

Tanggal: 2026-12-03
Status: Disetujui

## 1. Intent & Why

- Latar belakang aplikasi dan papan tugas (`Tasks.svelte`) saat ini terasa kusam/kurang kontras (krem pudar dengan kolom transparan tipis di atas latar yang sama), sehingga kartu kurang menonjol.
- Beberapa tampilan belum responsif penuh: topbar di lebar tablet (`768px-1023px`) padat, grid `Tasks` dan `Calendar` loncat ke 5-7 kolom yang sempit, beberapa tombol filter/ruangan di bawah `44px`, serta teks panjang di detail sheet berpotensi sempit di ponsel.
- Tampilan kantor 3D (`Office.svelte`, `office.ts`) mengunci kamera ortografik sehingga pengguna tidak bisa menggeser (pan) maupun memperbesar/memperkecil (zoom in/out) ruangan.

## 2. Goals, Non-goals, Anti-goals

- **Goals**:
  - Memperbarui palet papan tugas dan latar utama ke gaya daylight studio netral (`#f2f3f5`) dengan kolom Kanban solid (`#e6e8ec`) agar kartu putih (`#ffffff`) kontras dan nyaman dibaca.
  - Membuat seluruh tampilan (`App`, `Office`, `Tasks`, `Calendar`, `Agents`, `Activity`, `BottomSheet`) responsif mulus dari ponsel sempit (`360px`) hingga tablet (`768px-1199px`) dan desktop (`>= 1200px`), bebas horizontal leak, dengan target sentuh minimal `44px`.
  - Menambahkan pan (geser), zoom in/out (scroll, cubit/pinch, dan tombol `+`/`-`/`Reset`), serta rotasi sudut terbatas pada kantor 3D tanpa merusak klik agen dan proyeksi label.
- **Non-goals**: Tidak menambah fitur edit/tulis data dari UI (tetap read-only sesuai spec v2), tidak mengubah model 3D bangunan/karakter, dan tidak mengizinkan kamera berputar 360 derajat ke belakang tembok.
- **Anti-goals**: Horizontal overflow di body/page pada ukuran layar mana pun, kontrol kamera yang menelan event tap agen, atau zoom tanpa batas hingga diorama hilang dari layar.

## 3. Constraints

- Tetap memakai stack yang ada (`Svelte 5`, `three`, `Bun test`, `Vite`). Tidak menambah dependency baru.
- Mematuhi aturan `antislop` mode DURING: tanpa em dash (`—`) pada UI, target sentuh minimal `44px`, kontras teks >= 4.5:1, cursor pointer pada elemen interaktif, dan mendukung `prefers-reduced-motion`.
- Dial desain: **ENERGY 1 / RHYTHM 2 / MOTION 1** (tenang, fungsional, fokus ke keterbacaan papan kerja dan kontrol kantor).

## 4. Approaches

- **Pendekatan A (Dipilih): `OrbitControls` dari `three/addons/controls/OrbitControls.js`** dengan `screenSpacePanning: false`, rotasi sudut azimuth/polar dikunci di kisaran isometrik depan, zoom dibatasi (`minZoom`..`maxZoom`), pan target dijaga dalam batas diorama, serta tombol aksesibel `+`, `-`, dan `Reset` (`44x44px`).
  - *Trade-off*: Memakai modul resmi bawaan `three` sehingga gesture mouse, trackpad, dan touch pinch/drag langsung konsisten di mobile dan desktop.
- **Pendekatan B (Ditolak): Handler `PointerEvent` & pinch manual**.
  - *Trade-off*: Lebih rapuh untuk multi-touch pinch dan normalisasi wheel di berbagai browser.

## 5. Decisions Made

- **Latar & Papan Tugas**: `body` memakai `#f2f3f5`; kolom Kanban memakai `#e6e8ec` dengan border tegas; frame belakang 3D kantor memakai `#e8edf3` ke `#f4f6f9`.
- **Responsivitas 3 Tingkat**:
  - `Tasks`: `< 768px` daftar kartu + filter chip `44px`; `768px-1199px` jalur Kanban scroll horizontal (`scroll-snap`); `>= 1200px` grid 5 kolom penuh.
  - `Calendar`: `< 640px` strip mingguan + agenda harian; `640px-1199px` grid adaptif; `>= 1200px` grid 7 hari penuh.
- **Teks**: Mengganti em dash (`—`) di `Tasks.svelte` dan `Calendar.svelte` dengan `-`.

## 6. Left to Builder

- Detail angka padding/gap per breakpoint dan batas pasti pan/zoom agar nyaman di `375px`, `820px`, dan `1280px`.
