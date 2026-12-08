# Modul AR, AP & Pengelolaan Pembayaran

## 1. Accounts Receivable (AR) & Alokasi Penerimaan
- Master pelanggan (`customers`) mencatat batas kredit, termin pembayaran, dan profil risiko (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
- Faktur (`customer_invoices`) mendukung alokasi penerimaan parsial atau penuh (`POST /api/phase2/wc/ar-receipts`) dalam transaksi atomik yang memperbarui `paid_amount_decimal`, `outstanding_decimal`, dan status (`PARTIAL` / `PAID`).
- **Aging Berbasis Tanggal Referensi**: Mengklasifikasikan saldo tersisa ke dalam 6 bucket (`Current`, `1-30`, `31-60`, `61-90`, `91-120`, `>120`) berdasarkan selisih `referenceDate - dueDate`.
- **Collection Forecast**: Memproyeksikan kas masuk pada kasus `OPTIMISTIC`, `BASE`, dan `CONSERVATIVE` dengan clamping ketat `[0, outstanding]`.

## 2. Accounts Payable (AP), Keamanan Bank Pemasok & Simulasi Jadwal Bayar
- Nomor rekening vendor disimpan terenkripsi dan hanya diekspos sebagai `bank_account_masked` (`****1234`).
- Pencatatan faktur pemasok (`POST /api/phase2/wc/ap-invoices`) menolak nomor faktur duplikat untuk vendor dan perusahaan yang sama (`HTTP 409`).
- **Simulator Pergeseran Jadwal Bayar** (`POST /api/phase2/wc/payment-simulate`): Menghitung penghematan arus kas sebelum cutoff horizon dan status likuiditas pasca-pembayaran (`SUFFICIENT`, `TIGHT`, `DEFICIT`).
