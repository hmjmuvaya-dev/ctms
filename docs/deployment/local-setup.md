# Panduan Menjalankan Aplikasi Secara Lokal

## 1. Prasyarat
- Node.js 20+ (dengan dukungan `node:sqlite`) atau Bun 1.2+
- Port `3000` tersedia

## 2. Langkah Setup
```bash
npm install
cp .env.example .env
```
Sesuaikan variabel lingkungan di `.env` jika diperlukan:
- `GEMINI_API_KEY`: Opsional untuk modul Analis Gemini (fitur inti kas & treasury tetap berjalan tanpa kunci ini).
- `SESSION_SECRET`: Disarankan minimal 32 karakter acak di environment non-dev untuk derivasi kunci enkripsi AES-256-GCM.
- `CTMS_ADMIN_BOOTSTRAP_PASSCODE`: Opsional untuk mengunci form bootstrap Super Admin pertama.

## 3. Menjalankan Server Development
```bash
npm run dev
```
Buka `http://localhost:3000`. Pada boot pertama:
1. Database `data/ctms.db` otomatis dibuat dan menjalankan migrasi `0001..0003`.
2. Anda dapat mendaftarkan akun Super Admin & entitas perusahaan pertama (opsional menyertakan Tenant Sandbox `[DEMO]`).
3. Endpoint diagnostik tersedia di `GET /api/health` dan `GET /api/ready`.
