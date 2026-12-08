# Modul Persediaan (FIFO & Weighted Average) & Modal Kerja

## 1. Valuasi Persediaan Deterministik
- Mendukung metode `FIFO` (lapisan perolehan berurutan) dan `WEIGHTED_AVERAGE` (biaya rata-rata bergerak).
- Setiap pencatatan mutasi (`POST /api/phase2/wc/inventory/movements`) mengeksekusi perhitungan ulang seluruh pergerakan stok item & lokasi secara deterministik.
- Jika kuantitas `ISSUE` melebihi stok tersedia (`unfulfilledIssueQty > 0`), transaksi otomatis dibatalkan (rollback) dan mengembalikan error.

## 2. Simulator Kebutuhan Modal Kerja (Working Capital Requirement)
- Endpoint `POST /api/phase2/wc/requirement-simulate` menghitung:
  - `projectedReceivables = (projectedSales / periodDays) * targetDsoDays`
  - `projectedInventory = (projectedCogs / periodDays) * targetDioDays`
  - `projectedPayables = (projectedCogs / periodDays) * targetDpoDays`
  - `targetWorkingCapital = projectedReceivables + projectedInventory - projectedPayables`
  - `cashConversionCycleDays = targetDioDays + targetDsoDays - targetDpoDays`
