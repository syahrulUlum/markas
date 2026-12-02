# Ruang v2 — Kantor 3D & Papan Koordinasi Agen

Tanggal: 2026-12-02
Status: menunggu persetujuan

## 1. Intent

Ruang v1 adalah mission control read-only untuk Hermes + OpenCode: React + react-three-fiber, server Express yang memanggil CLI `hermes`, dan semua data bergantung pada mesin lokal. Berat, terikat satu harness, dan tidak punya data yang bertahan kalau mesinnya hilang.

Ruang v2 adalah kantor virtual 3D yang ringan untuk banyak agen AI, dengan satu papan kerja bersama di Turso. Agen dari harness mana pun (Muse, OpenCode, Hermes, lainnya) terhubung lewat data yang sama: task, dependensi, kalender, dan aktivitas. Satu agen bisa ditandai sebagai **orchestrator** yang membagi kerja; Ruang menampilkan koneksinya, tetapi tidak mengendalikan proses agen.

## 2. Pengguna dan konteks

- Satu pengguna. Tanpa login, tanpa multi-tenant.
- Proyek baru tinggal di folder terpisah (`ruang-v2`), bukan di dalam repo `ruang` sekarang; repo lama tetap utuh sebagai arsip v1.
- Akses sehari-hari mayoritas dari HP (portrait); desktop adalah perluasan, bukan target utama.
- Aplikasi dijalankan di VM Muse.ai yang sekaligus menjadi host dan agent harness.
- VM bisa tidur atau dibuat ulang kapan saja: tidak ada proses yang diasumsikan hidup, dan tidak ada state penting di disk VM.
- Portabel: `bun run build && bun run start` yang sama jalan di laptop. Tidak ada API khusus Muse.
- Referensi visual: `kantor-ai-template` (dipakai sebagai acuan tampilan saja; kode scene ditulis sendiri).

## 3. Goals

- G1 **Ringan & mobile-first**: desain dimulai dari 390 px; halaman selain kantor < ~150 KB JS; scene 3D dimuat malas dengan three.js polos (tanpa react-three-fiber), target 30 fps di HP kelas menengah; tanpa Express; tanpa UI kit.
- G2 **Data tahan mati**: seluruh state di Turso, bukan di disk VM.
- G3 **Harness-agnostic**: agen menulis lewat CLI `ruang`; tidak ada pemanggilan `hermes`, Muse API, atau asumsi harness lain.
- G4 **Koordinasi**: task punya assignee, status, prioritas, tenggat, dan dependensi; satu agen orchestrator membagi dan mengurutkan kerja; UI menunjukkan koneksi lewat assignee, badge orchestrator, dan penanda dependensi (tanpa garis 3D antar-agen).
- G5 **Visual**: kantor isometrik hangat seperti referensi; agen duduk di meja, status terlihat, gelembung task, tanda blocked.
- G6 **Murah**: muat di free tier Turso (5 GB, 500 juta read, 10 juta write per bulan) dan berjalan di VM kecil.

## 4. Non-goals

- Login, multi-user, RLS, atau izin per-agen.
- Menulis/mengedit data dari UI. v2 read-only; semua tulisan lewat CLI.
- Halaman khusus Hermes: Usage, Memory, Folders, Logs.
- WebSocket/real-time; polling cukup.
- Model/tekstur 3D eksternal, perekam video, 16 gaya seperti template.
- Notifikasi kalender saat VM tidur.
- Deploy ke hosting publik pada v2 (tetap portabel, tetapi target utama Muse).

## 5. Anti-goals

Ruang v2 dianggap gagal kalau:

- Data hilang saat VM Muse mati atau dibuat ulang.
- Ada halaman yang butuh `hermes` terpasang.
- UI mengirim token Turso ke browser atau bisa menulis tanpa autentikasi.
- Halaman non-kantor butuh lebih dari ~150 KB JS.
- Agen harus memakai API Muse untuk bisa terhubung.

## 6. Pendekatan yang dipilih

### Data

| Opsi | Keputusan | Alasan |
|---|---|---|
| A. SQLite lokal di workspace | ditolak | Hilang saat VM mati/tidak bisa diambil dari luar. |
| B. Supabase free | ditolak | Project pause setelah ~7 hari sepi, tanpa backup otomatis; tanpa login, anon key publik memaksa RLS permisif. |
| C. Turso (libSQL) | **dipilih** | Database cloud terpisah dari VM, SQLite, 5 GB free, data tetap ada saat VM mati; pindah dari SQLite lokal murah. |

Catatan: restore 1 hari di free tier bukan pengganti backup jangka panjang. CLI menyediakan `ruang export` untuk arsip JSON berkala.

### Frontend

- Svelte 5 + Vite (React dibuang).
- three.js polos, bukan react-three-fiber.
- Route kantor dimuat malas supaya halaman lain ringan.
- Tanpa router/state library; hash routing dan polling sederhana.

### Backend dan penulis data

- Satu proses Bun (`Bun.serve`) untuk API read-only + menyajikan `dist/`.
- CLI `ruang` (Bun) menulis **langsung ke Turso**, tidak tergantung server berjalan.
- Token Turso hanya ada di environment server dan CLI.

### Realtime

- UI polling `/api/snapshot`: 5 detik di desktop, 10 detik di mobile, hanya saat tab terlihat.
- Server menyimpan cache snapshot 2 detik agar Turso tidak dibanjiri.

## 7. Arsitektur

```
VM Muse (atau laptop)
├─ Bun server :3001 ── baca Turso (token server-side) ──► Turso (cloud)
│   └─ menyajikan dist/ (SPA Svelte)
├─ CLI `ruang` (dipakai agen) ── tulis Turso (token) ──► Turso
└─ Browser ── GET /api/snapshot ──► Bun server
```

- Browser tidak pernah melihat kredensial Turso.
- CLI dan server memakai schema yang sama; migrasi idempotent dijalankan oleh keduanya.
- Environment: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `PORT` (default 3001).
- Simpan salinan kredensial di luar VM (secret Muse / catatan lokal).

## 8. Model data (Turso / SQLite)

Waktu disimpan ISO 8601 UTC; ditampilkan Asia/Jakarta.

```sql
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT '',
  harness TEXT NOT NULL DEFAULT 'unknown',
  room TEXT NOT NULL DEFAULT 'studio',
  seat INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#3a86ff',
  status TEXT NOT NULL DEFAULT 'offline'
    CHECK (status IN ('working','reviewing','idle','blocked','offline')),
  current_task_id TEXT,
  is_orchestrator INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo','doing','review','done','blocked')),
  assignee TEXT REFERENCES agents(id) ON DELETE SET NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  due_at TEXT,
  created_by TEXT REFERENCES agents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_dependencies (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  depends_on TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, depends_on)
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT,
  agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'event',
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_status   ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_calendar_start ON calendar_events(start_at);
```

Keputusan:

- ID task/agen/event-kalender: 10 karakter acak (UUID tanpa strip, potong 10). Perintah CLI menerima prefiks unik.
- `agents.name` unik dan dipakai sebagai identitas di CLI.
- `room` dan `seat` disimpan di DB agar agen otomatis mendapat tempat; nilai awal ditentukan builder.
- Event status (`claim`, `status`, `note`, `assign`) ditulis otomatis oleh CLI. Event `assign` mencatat agen yang memberi tugas, jadi tidak perlu kolom `assigned_by`.
- **Dependensi bersifat advisory**, bukan pengunci otomatis. Task dengan dependensi terbuka tetap `todo`/`doing` dan diberi badge "menunggu <id>"; `task claim` mencetak peringatan tetapi tetap jalan. Status `blocked` hanya di-set eksplisit oleh agen.
- **Koneksi antar-agen** ditampilkan lewat badge orchestrator, assignee pada task, dan feed event — bukan garis/edge di scene 3D.
- `last_seen_at` diperbarui oleh setiap perintah CLI yang menyebut agen. UI menganggap agen `offline` bila `last_seen_at` lebih tua dari 10 menit, kecuali status `offline` di-set eksplisit.

## 9. CLI `ruang`

Dijalankan dengan Bun. Semua perintah idempotent bila memungkinkan, dan keluar dengan kode 1 + pesan jelas untuk agen/task yang tidak dikenal.

```text
ruang init
ruang export > backup-YYYY-MM-DD.json
ruang import backup-YYYY-MM-DD.json

ruang agent register --name raka --role "cari tender" \
  [--harness muse] [--room bizdev] [--color "#e4572e"] [--orchestrator]
ruang agent status raka working|reviewing|idle|blocked|offline [--task <id>]
ruang agent list

ruang task add "Cari tender" [--desc "..."] [--assignee raka] \
  [--priority 2] [--due "2026-12-05 17:00"]
ruang task assign <id> raka
ruang task claim <id> --agent raka
ruang task status <id> doing|review|done|blocked
ruang task dep <id> <depends-on-id>
ruang task list [--agent raka] [--status todo]

ruang cal add "Rapat mingguan" --start "2026-12-03 09:00" \
  [--end "2026-12-03 10:00"] [--agent raka] [--task <id>] [--kind meeting]
ruang cal list [--from 2026-12-01] [--to 2026-12-07]

ruang note "Menunggu data harga" [--agent raka] [--task <id>]
```

Format output: `agent list`, `task list`, dan `cal list` mencetak tabel manusia secara default dan menerima `--json` dengan bentuk yang sama seperti entitas di `/api/snapshot`. `export` menghasilkan backup JSON berupa baris mentah (snake_case) dari semua tabel, sedangkan `import` melakukan upsert berdasarkan ID (tidak menghapus data yang tidak ada di file), sehingga hasil `export` bisa dipulihkan. Tidak ada penjadwal backup di dalam VM; arsip dibuat manual oleh pengguna atau agen lewat skill.

Alur orchestrator (dokumentasi di `skill/ruang/SKILL.md`):

1. `ruang task list --status todo`
2. Pilih agen berdasarkan `role`; `task assign`, lalu set `task dep` bila perlu.
3. Task yang tertahan: `task status <id> blocked` + `note` alasan.
4. Selesai: `task status <id> done`; agen worker menandai dirinya `idle`.

CLI **tidak** menyalakan atau menghentikan agen. Itu tetap tugas harness (Muse).

## 10. API server

Hanya dua endpoint:

- `GET /api/health` → `{ ok, version, startedAt }`
- `GET /api/snapshot` → `{ agents, tasks, dependencies, calendar, events, fetchedAt }`

Aturan payload:

- Semua agen.
- Semua task yang belum `done`, plus maksimal 100 task `done` terbaru.
- Dependensi untuk task yang dikirim.
- Kalender dari 7 hari lalu sampai 30 hari ke depan.
- 50 event terbaru.
- `agents[].online` dihitung server dari `last_seen_at` (stale > 10 menit → false); status manual `offline` selalu false.
- Cache server 2 detik; `Cache-Control: no-store`.
- Target payload < 100 KB.

## 11. UI (mobile-first)

### Prinsip mobile-first

- Dirancang pada 390×844 lebih dulu; desktop hanya memperlebar grid dan menampilkan lebih banyak kolom.
- Navigasi bawah 5 tab: Kantor, Tugas, Kalender, Agen, Aktivitas. Ikon SVG inline + label, tinggi ≥ 56 px, padding `env(safe-area-inset-bottom)`.
- Target sentuh ≥ 44×44 px; input memakai font 16 px agar iOS tidak auto-zoom.
- Tidak ada informasi yang hanya muncul saat hover; detail dibuka sebagai bottom sheet.
- Tidak ada scroll horizontal di halaman mana pun.

### Halaman

1. **Kantor** (default, 3D lazy) — kantor isometrik hangat yang terhubung: lantai kayu, tiga ruangan dengan karpet warna, dinding setengah tinggi, jendela, lampu gantung, lounge, coffee bar, tanaman/pohon, dan Mission Board. Label agen berupa pill HTML besar (nama + status/task, `!` untuk blocked). Mobile: satu ruangan per layar dengan tab ruangan (Bizdev/Keuangan/Studio), kamera ortografis portrait; desktop: ketiga ruangan sekaligus. Meja per agen, animasi status (mengetik, membaca laporan, ngopi saat idle). HUD ringkas: agen aktif, task terbuka, task blocked. Tap agen → bottom sheet.
2. **Agen** — kartu satu kolom (nama, role, harness, status, task sekarang, badge orchestrator); desktop menjadi grid.
3. **Tugas** — mobile: chip filter status + daftar kartu; desktop: kanban 5 kolom (todo/doing/review/blocked/done). Badge "menunggu <id>", prioritas, tenggat; tap kartu → bottom sheet.
4. **Kalender** — mobile: agenda per hari; desktop: grid minggu (Sen–Min, Asia/Jakarta). Event kalender dan tenggat task dibedakan.
5. **Aktivitas** — 50 event terbaru, dikelompokkan per hari.

### Navigasi dan tampilan

- Header: nama kantor (kiri) dan waktu WIB; nav 5 halaman hanya di desktop. Mobile memakai bottom nav.
- Palet hangat: krem `#e9d9c4`, oranye `#e4572e`, mustard `#f2b134`, biru `#3a86ff`, hijau `#2a9d8f`, pink `#ff5d8f`.
- Label UI berbahasa Indonesia singkat (Kantor, Tugas, Kalender, Agen, Aktivitas), mengikuti referensi.
- Font: Plus Jakarta Sans dari Google Fonts (satu request, `display=swap`) dengan fallback system stack; dipakai agar tampilan mendekati referensi.
- Tanpa ikon pack; SVG inline.
- `prefers-reduced-motion`: matikan animasi idle.

### Sketsa mobile

```text
┌────────────────────────┐
│ KANTOR AI       09:12  │
│ ┌ Bizdev │ Keu │ Stu ┐ │
│ │    ▟▙        ▟▙    │ │
│ │    ▐▌        ▐▌    │ │
│ └────────────────────┘ │
│ 4 aktif · 9 task · 2 ! │
│                        │
│ Kantor Tugas Kalender  │
│ Agen   Aktivitas       │
└────────────────────────┘
```

### Budget ringan dan 3D mobile

- Chunk awal (Svelte + app) < 150 KB sebelum gzip; three.js terpisah dan hanya diunduh saat halaman Kantor dibuka.
- Mobile: DPR dibatasi 1.5, antialias mati, tanpa shadow, material flat, geometri dibagi antar-agen; target 30 fps.
- Render dan polling berhenti saat tab tidak terlihat (`document.visibilityState`), lanjut saat terlihat.
- WebGL tidak tersedia → fallback daftar meja 2D, bukan layar kosong.
- Tanpa state library, UI kit, atau ikon pack; font eksternal dibatasi satu request Plus Jakarta Sans.


## 12. Muse dan portabilitas

- Jalankan dengan `bun install`, `bun run build`, `bun run start`; buka port yang diekspos Muse.
- Rahasia `TURSO_*` diisi via secret Muse; salinannya disimpan di luar VM.
- Instruksi agen ada di `skill/ruang/SKILL.md`; harness apa pun yang punya shell dan akses env bisa memakainya.
- Tidak ada pemanggilan API Muse, Hermes, atau OpenCode di kode aplikasi.

## 13. Keamanan

- Tanpa login: URL preview bersifat privat; jangan dibagikan.
- Token Turso hanya di server/CLI; browser hanya memanggil `/api` lokal.
- Semua SQL parameterized; ID divalidasi sebelum query.
- `.env` masuk `.gitignore`; `ruang export` tidak menyertakan kredensial.
- Bila VM bocor/dihapus, rotasi token Turso dari dashboard.

## 14. Lokasi repo dan migrasi

- Proyek baru berdiri sendiri: `C:\Users\Suki\Music\Kantor\ruang-v2`, dengan `git init` baru. Folder `ruang` yang sekarang tidak disentuh — tidak ada branch, penggantian file, atau commit di sana.
- Setelah desain disetujui, dokumen ini dipindah ke repo baru di `docs/superpowers/specs/2026-12-02-ruang-v2-design.md`; salinan di repo lama dihapus.
- Tidak ada kode React/Express/Hermes yang dibawa; proyek mulai bersih.
- Struktur target:

```text
ruang-v2/
├─ src/            # Svelte + three.js
├─ server/         # Bun.serve + query Turso
├─ cli/            # CLI `ruang`
├─ db/schema.sql
├─ skill/ruang/SKILL.md
├─ package.json    # bun
└─ docs/
```

- `README.md` baru menjelaskan cara menjalankan di Muse dan di laptop.
- Template referensi hanya acuan visual; tidak ada file kode yang disalin.

## 15. Verifikasi / kriteria selesai

- `bun run build` sukses; chunk awal < 150 KB (three.js terpisah).
- `bun test` untuk logika CLI + query terhadap DB libSQL lokal (`file:`); tidak butuh jaringan.
- Server start → `/api/snapshot` mengembalikan data yang benar; UI Office tampil.
- Simulasi VM mati: tulis data, matikan server, start ulang dengan Turso yang sama → data tetap ada.
- Tidak ada request browser yang membawa token Turso (cek Network tab).
- Mobile 390×844: tidak ada scroll horizontal, target sentuh ≥ 44 px, bottom nav dan safe-area bekerja, 3D Kantor ≥ 30 fps pada throttling CPU 4×.
- Desktop: kanban 5 kolom dan grid kalender tampil; mobile: daftar/agenda.
- `ruang export` menghasilkan JSON yang bisa dibaca ulang, dan `ruang import` pada DB kosong memulihkan data yang sama (round-trip).
- Agen yang berhenti diperbarui `last_seen_at`-nya tampil `offline` di UI setelah 10 menit.

## 16. Diserahkan ke builder

- Tata letak meja dan dekorasi 3D tiap ruangan.
- Bingkai kamera portrait per ruangan dan transisi antar-tab ruangan di mobile.
- Detail animasi agen dan gelembung status.
- Detail visual badge dependensi di halaman Tasks (teks, warna, posisi).
- Bentuk tabel output CLI yang nyaman dibaca agen dan manusia.
- Jumlah data contoh/seed dan nama agen default.
- Detail kecil perintah CLI yang tidak mengubah alur di atas.
