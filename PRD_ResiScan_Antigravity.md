# Blueprint Pengembangan: ResiScan (Anti-Lost Scan & Monitoring Resi)

Dokumen ini dirancang khusus sebagai instruksi kerja terstruktur (*step-by-step phases*) untuk di-generate menggunakan **Antigravity** hingga siap di-deploy ke **Vercel**.

---

## 1. Tech Stack & Arsitektur (Simpel & Gratis Deploy)

* **Framework**: Next.js 14+ (App Router, TypeScript)
* **Styling**: Tailwind CSS + Lucide React Icons
* **Barcode & QR Scanner**: `html5-qrcode` (mendukung kamera belakang HP, webcam PC, 1D Code-128/39, dan 2D QR Code)
* **PDF Reader (Client-Side)**: `pdfjs-dist` (membaca teks PDF label pengiriman langsung di browser tanpa membebani server)
* **Audio Feedback**: Web Speech API (`window.speechSynthesis`) + Web Audio API (Beep fallback)
* **Database & Sync**:
  * *Opsi A (Direkomendasikan)*: **Supabase** (PostgreSQL) — agar scan di PC langsung muncul di HP secara *real-time*.
  * *Opsi B (Tanpa Setup Akun)*: **LocalStorage / IndexedDB** — langsung jalan 100% di browser.
* **Deployment**: Vercel

---

## 2. Skema Database (Jika Menggunakan Supabase)

Jalankan SQL ini di **Supabase SQL Editor** sebelum memulai Phase 1:

```sql
-- Tabel Batch Serah Terima
create table batches (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  courier_filter text not null default 'SPX',
  is_locked boolean not null default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Tabel Item Resi Ter-scan
create table scanned_items (
  id uuid default gen_random_uuid() primary key,
  batch_id uuid references batches(id) on delete cascade not null,
  resi_number text not null,
  detected_courier text not null, -- 'SPX' | 'JNT' | 'CARGO'
  scanned_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Index untuk pencarian cepat & validasi duplikat
create index idx_scanned_items_resi on scanned_items(resi_number);
create index idx_scanned_items_batch on scanned_items(batch_id);
```

---

## 3. Rencana Eksekusi Bertahap (Copy-Paste Prompt per Phase ke Antigravity)

### PHASE 1: Fondasi UI, Dashboard Batch & Pembuatan Batch Otomatis
**Target**: Aplikasi memiliki navigasi responsif (Desktop Top Bar & Mobile Bottom Nav), Dashboard statistik harian, pencarian resi lintas batch, dan modal pembuatan batch dengan judul otomatis mengikuti waktu perangkat.

> **Prompt untuk Antigravity (Phase 1):**
> "Buatkan aplikasi web Next.js (App Router + Tailwind CSS + Lucide Icons) bernama **ResiScan** yang sangat responsif untuk layar HP maupun PC.
> 1. **Navigasi**: Gunakan Top Navigation Bar di desktop dan Fixed Bottom Navigation Bar di mobile dengan 3 menu: `Dashboard`, `Workspace Scan`, dan `Pengaturan`.
> 2. **Dashboard**:
>    - Bagian paling atas terdapat **Global Search Bar** untuk mencari nomor resi di seluruh riwayat batch (menampilkan nama batch dan jam scan jika ditemukan).
>    - Kartu ringkasan hari ini: `Total Ter-scan`, `SPX (Shopee)`, `J&T (JX/JY)`, dan `JNT Cargo`.
>    - Daftar Batch diurutkan dari yang paling baru di atas, menampilkan judul batch, badge status (`Aktif` / `Selesai Pickup`), dan jumlah paket.
>    - Tombol `+ Batch Baru`.
> 3. **Modal Tambah Batch Baru**:
>    - Dropdown pilih kurir: `SPX`, `JNT`, `Lainnya`.
>    - Input teks judul yang terisi otomatis sesuai waktu perangkat dengan format: `Hari, dd/mm/yyyy, [PAGI/SIANG/SORE/MALAM], [KURIR]` (Pagi: 05-10, Siang: 11-14, Sore: 15-17, Malam: 18-04). Judul tetap bisa diedit manual dan otomatis berubah saat dropdown kurir diganti.
> 4. Hubungkan penyimpanan data menggunakan Supabase client (siapkan `.env.local` untuk `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY`, namun sertakan fallback LocalStorage otomatis jika env belum diisi agar langsung bisa dites)."

---

### PHASE 2: Workspace Camera Scanner (1D & 2D), USB Scanner & Suara Kurir
**Target**: Mengaktifkan kamera HP/PC untuk scan barcode 1D & 2D, fitur senter (*torch*), dukungan scanner USB desktop, validasi anti-duplikat, dan respon suara otomatis.

> **Prompt untuk Antigravity (Phase 2):**
> "Bangun halaman **Workspace Scan** ketika salah satu batch diklik:
> 1. **Kamera 1D & 2D**: Gunakan library `html5-qrcode` untuk memindai barcode 1D dan QR 2D menggunakan kamera belakang HP atau webcam PC. Tambahkan tombol toggle **Senter / Flashlight** (`torch` constraint) untuk area redup.
> 2. **Dukungan Scanner USB / Manual**: Tambahkan input teks yang mendukung tembakan scanner barcode USB (otomatis submit saat menerima karakter `Enter`).
> 3. **Logika Validasi & Deteksi Kurir (Wajib Akurat)**:
>    - Saat barcode terbaca, cek dulu apakah nomor resi sudah pernah di-scan (berdasarkan pengaturan: *Lintas Semua Batch* atau *Hanya Batch Aktif*). Jika sudah ada, tampilkan banner merah besar **`DECLINED • RESI SUDAH DI-SCAN`** (info batch & jam scan sebelumnya) dan bunyikan suara TTS: `'Declined, sudah discan'`.
>    - Jika resi valid & baru, deteksi kurirnya:
>      - Diawali `'SPX'` -> Simpan sebagai `SPX`, bunyikan suara TTS: `'Shopee'`.
>      - Full angka saja (`^\d+$`) -> Simpan sebagai `CARGO`, bunyikan suara TTS: `'JNT Cargo'`.
>      - Selain pola di atas (menangkap prefix J&T seperti `JX`, `JY`, `JP`, dll.) -> Simpan sebagai `JNT`, bunyikan suara TTS: `'JNT'`.
>    - Panggil `window.speechSynthesis.cancel()` setiap sebelum suara baru diputar agar antrean suara tidak menumpuk saat scan cepat.
> 4. Tambahkan tombol **`Selesai Pickup`** untuk mengunci batch (`is_locked = true`) agar data aman dari perubahan tidak sengaja, serta tombol **`Export CSV`** untuk mengunduh laporan serah terima."

---

### PHASE 3: Fitur "Cek Resi & Audit Lost Scan" (3 Mode Lengkap)
**Target**: Menambahkan tombol `Cek Resi / Lost Scan` di dalam batch dengan 3 tab fungsi audit sebelum paket dibawa kurir.

> **Prompt untuk Antigravity (Phase 3):**
> "Di dalam halaman Workspace Scan, tambahkan tombol **`Cek Resi / Lost Scan`** yang membuka modal berisi 3 tab:
> 1. **Tab 1: Cek Resi Cepat (Tanpa Simpan Data)**:
>    - Menggunakan kamera/input untuk memindai 1 resi tanpa menyimpannya ke database.
>    - Jika resi sudah ada di sistem, tampilkan kartu hijau **`SUDAH DI-SCAN`** beserta nama batch dan jam scan.
>    - Jika belum ada, tampilkan kartu kuning **`BELUM DI-SCAN`** beserta tombol pintasan `+ Masukkan ke Batch Ini`.
> 2. **Tab 2: Audit Fisik (Temporary Scan & Bandingkan)**:
>    - Membuka scanner/input yang menyimpan hasil scan ke state sementara (`temporary array`, tidak masuk database).
>    - Tombol **`Proses & Bandingkan`** akan mencocokkan daftar temporary dengan data resi di batch aktif, lalu menampilkan 2 kolom selisih:
>      - Kolom 1: **Ada di sistem, fisik tidak ada** (potensi paket tertinggal/tercecer).
>      - Kolom 2: **Ada di fisik, belum di-scan** (paket terlewat scan).
> 3. **Tab 3: Import PDF Resi (Auto-Extract Lost Scan)**:
>    - Gunakan `pdfjs-dist` untuk membaca file PDF label pengiriman langsung di browser.
>    - Ekstrak semua teks nomor resi dari halaman PDF (pola `SPX[A-Z0-9]+`, `J[A-Z]\d+`, dan deretan angka resi cargo 10-16 digit).
>    - Bandingkan otomatis dengan data batch aktif dan tampilkan daftar resi yang **Belum Di-scan (Lost Scan)** beserta tombol `Salin Semua Resi`."

---

### PHASE 4: Halaman Pengaturan & Finalisasi Deploy ke Vercel
**Target**: Menyempurnakan pengaturan suara/validasi dan memastikan *build* produksi bebas error saat di-deploy.

> **Prompt untuk Antigravity (Phase 4):**
> "Lengkapi halaman **Pengaturan** dengan opsi yang tersimpan di LocalStorage:
> 1. **Mode Suara**: Pilihan `Suara Kurir (TTS)` atau `Beep Cepat` (menggunakan Web Audio API oscillator tanpa file audio eksternal).
> 2. **Cakupan Cek Duplikat**: Pilihan `Lintas Semua Batch` (default) atau `Hanya Batch Aktif`.
> 3. **Audio Unlock Helper**: Tambahkan tombol/banner kecil jika browser mobile memblokir autoplay audio sebelum ada interaksi sentuhan pertama.
> 4. Lakukan pengecekan `npm run build` untuk memastikan tidak ada error TypeScript atau SSR pada library `html5-qrcode` dan `pdfjs-dist` (gunakan dynamic import `ssr: false` jika diperlukan) agar siap di-deploy langsung ke Vercel."

---

## 4. Checklist Sebelum Deploy ke Vercel

1. **HTTPS Wajib**: Fitur kamera browser (`html5-qrcode`) hanya diizinkan berjalan pada koneksi **HTTPS** (Vercel otomatis menyediakan SSL/HTTPS gratis saat deploy).
2. **Environment Variables di Vercel**: Jika menggunakan Supabase, masukkan `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` pada menu *Settings > Environment Variables* di dashboard Vercel.
3. **Tes di HP**: Buka URL Vercel di Chrome/Safari HP, izinkan akses kamera, dan naikkan volume media perangkat untuk memastikan suara *Shopee / JNT / JNT Cargo / Declined* terdengar jelas.