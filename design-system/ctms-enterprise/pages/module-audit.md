# Page Override Spec — Module Inventory & System Audit (13 Submenus)

> Mewarisi `/design-system/ctms-enterprise/MASTER.md`. Berlaku untuk `ModuleAuditHubView` dan sub-tampilan audit (`8 Phase / 66 Modul / 998 Submodul / 34 Formula Keuangan / 13 Ekspor Laporan`).

## 1. Struktur Navigasi Internal
- **Header Ringkas**: Judul, status final sistem jujur (`Implemented, Not Fully Verified`, dll.), stempel waktu *audit run* terakhir, serta tombol `Jalankan Full Audit` (hanya untuk peran berwenang RBAC).
- **Sub-Navigasi 13 Tab**: Scroll horizontal bersih dengan `whitespace-nowrap shrink-0` agar tidak memecah label tab menjadi 2 baris pada layar laptop/mobile.
- **Matrix & Tabel Kepadatan Tinggi**: Seluruh angka progres (`%`), kode modul (`M01`, `S01.01`), durasi (`ms`), dan timestamp memakai `font-mono tabular-nums`.

## 2. 5 Dimensi Status Terpisah
Dilarang menggabungkan 5 dimensi menjadi satu status kabur. Setiap baris mempertahankan lencana terpisah (`StatusTag`):
1. `Availability` (Tersedia / Sebagian / Belum Tersedia / Belum Diverifikasi)
2. `Activation` (Aktif / Blm Dikonfigurasi / Nonaktif / Tidak Diketahui)
3. `Functionality` (Berfungsi Normal / Sebagian / Tidak Berfungsi / Error / Belum Diuji)
4. `Integration` (Integrasi Lengkap / API / DB / Frontend Only / Backend Only / Bermasalah)
5. `Testing` (Unit / Integration / E2E / Security / UAT Passed / Belum Diuji / Gagal)

## 3. Drawer Detail 20 Atribut (`AuditDetailDrawer`)
- Lebar maksimal `max-w-3xl`, latar tersinkronisasi (`bg-white dark:bg-[#111821]`, border `#DCE3EC` / `#293544`).
- Wajib mendukung `Escape` dan klik backdrop untuk menutup, serta menampilkan peringatan otomatis ketika `secretRedactor` menyensor pola token/kredensial.
