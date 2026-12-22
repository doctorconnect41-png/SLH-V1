import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, Upload, FileSpreadsheet, AlertTriangle, Archive, HardDriveDownload, RotateCcw, CheckCircle2, Trash2 } from 'lucide-react';
import {
  Appointment,
  Distributor,
  HospitalDocument,
  Invoice,
  LabOrder,
  Medicine,
  Patient,
  PharmacyPurchase,
  PharmacySale,
  Prescription,
  StaffMember,
} from '../../lib/types';
import { exportDocumentsZip } from '../../lib/docVault';
import {
  BACKUP_COLLECTIONS,
  ParsedBackup,
  RestoreSummary,
  downloadFullBackupJson,
  downloadFullBackupZip,
  parseBackupFile,
  restoreFromBackup,
} from '../../lib/backup';
import { todayStr } from '../../lib/firebase';
import { SectionHeader, Modal, inputCls, btnPrimaryCls, btnSecondaryCls } from '../ui/Primitives';

export interface LastBackupMeta {
  dateStr?: string;
  iso?: string;
  format?: string;
  totalRecords?: number;
  filesIncluded?: number;
  byName?: string;
  fileName?: string;
}

interface Props {
  patients: Patient[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  medicines: Medicine[];
  distributors: Distributor[];
  pharmacySales: PharmacySale[];
  pharmacyPurchases: PharmacyPurchase[];
  labOrders: LabOrder[];
  invoices: Invoice[];
  staffList: StaffMember[];
  documents: HospitalDocument[];
  lastBackup?: LastBackupMeta | null;
  isAdmin: boolean;
  currentStaffName: string;
  currentStaffEmail: string;
  consultationsCount?: number;
  admissionsCount?: number;
  expensesCount?: number;
  onImportPatients: (rows: Record<string, unknown>[]) => Promise<void>;
  onImportMedicines: (rows: Record<string, unknown>[]) => Promise<void>;
  onClearPatientAndBillingData?: (
    options: { includeExpenses: boolean },
    onProgress?: (msg: string) => void
  ) => Promise<{ deletedTotal: number; details: Record<string, number> }>;
  onBackupDone?: () => Promise<void>;
  onRestored?: () => Promise<void>;
  onNotify?: (message: string) => void;
  onError?: (message: string) => void;
  canExport: boolean;
  canImport: boolean;
}

export function ImportExportView({
  patients,
  appointments,
  prescriptions,
  medicines,
  distributors,
  pharmacySales,
  pharmacyPurchases,
  labOrders,
  invoices,
  staffList,
  documents,
  lastBackup,
  isAdmin,
  currentStaffName,
  currentStaffEmail,
  consultationsCount = 0,
  admissionsCount = 0,
  expensesCount = 0,
  onImportPatients,
  onImportMedicines,
  onClearPatientAndBillingData,
  onBackupDone,
  onRestored,
  onNotify,
  onError,
  canExport,
  canImport,
}: Props) {
  const [importType, setImportType] = useState<'patients' | 'medicines'>('patients');
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [fileName, setFileName] = useState('');
  const [duplicates, setDuplicates] = useState(0);
  const [importing, setImporting] = useState(false);
  const [zipping, setZipping] = useState(false);

  // Full backup & recovery state
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupProgress, setBackupProgress] = useState('');
  const [parsedBackup, setParsedBackup] = useState<ParsedBackup | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'overwrite'>('merge');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState('');
  const [restoreResult, setRestoreResult] = useState<RestoreSummary | null>(null);

  // Clear patient & billing data state
  const [wipeOpen, setWipeOpen] = useState(false);
  const [includeExpenses, setIncludeExpenses] = useState(false);
  const [wipeConfirmText, setWipeConfirmText] = useState('');
  const [wiping, setWiping] = useState(false);
  const [wipeProgress, setWipeProgress] = useState('');

  const backedUpToday = lastBackup?.dateStr === todayStr();

  const handleFullBackup = async (kind: 'zip' | 'json') => {
    setBackupBusy(true);
    setBackupProgress('Preparing full snapshot...');
    try {
      if (kind === 'zip') {
        const { payload, filesIncluded } = await downloadFullBackupZip(
          currentStaffName,
          currentStaffEmail,
          isAdmin,
          setBackupProgress
        );
        onNotify?.(`Daily backup saved: ${payload.totalRecords} record(s) and ${filesIncluded} document file(s).`);
      } else {
        const payload = await downloadFullBackupJson(
          currentStaffName,
          currentStaffEmail,
          isAdmin,
          setBackupProgress
        );
        onNotify?.(`Full JSON backup saved: ${payload.totalRecords} record(s) across all modules.`);
      }
      await onBackupDone?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Unable to generate backup file.');
    } finally {
      setBackupBusy(false);
      setBackupProgress('');
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreResult(null);
    setConfirmOverwrite(false);
    try {
      const parsed = await parseBackupFile(file);
      setParsedBackup(parsed);
      setRestoreMode('merge');
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Invalid backup file.');
    }
  };

  const handleRunRestore = async () => {
    if (!parsedBackup) return;
    if (restoreMode === 'overwrite' && !confirmOverwrite) return;
    setRestoring(true);
    setRestoreProgress('Starting recovery...');
    setRestoreResult(null);
    try {
      const summary = await restoreFromBackup(parsedBackup, restoreMode, setRestoreProgress);
      setRestoreResult(summary);
      setParsedBackup(null);
      setConfirmOverwrite(false);
      await onRestored?.();
      onNotify?.(`Recovery complete: ${summary.created} restored, ${summary.updated} updated, ${summary.filesRestored} file(s).`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Recovery failed.');
    } finally {
      setRestoring(false);
      setRestoreProgress('');
    }
  };

  const handleConfirmWipe = async () => {
    if (!onClearPatientAndBillingData || wipeConfirmText.trim() !== 'DELETE') return;
    setWiping(true);
    setWipeProgress('Starting deletion...');
    try {
      const result = await onClearPatientAndBillingData({ includeExpenses }, setWipeProgress);
      setWipeOpen(false);
      setWipeConfirmText('');
      setIncludeExpenses(false);
      onNotify?.(`Deleted ${result.deletedTotal} patient & billing record(s). Master data was preserved.`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Failed to delete records.');
    } finally {
      setWiping(false);
      setWipeProgress('');
    }
  };

  const exportSheet = (name: string, rows: Record<string, unknown>[], format: 'xlsx' | 'csv') => {
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ note: 'No records' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    XLSX.writeFile(wb, `ShriLakshmi_${name}.${format}`);
  };

  const downloadTemplate = (kind: 'patients' | 'medicines') => {
    const sample =
      kind === 'patients'
        ? [{ fullName: 'Sample Patient', gender: 'Male', age: 35, phone: '+91 98000 00000', email: 'sample@example.com', bloodGroup: 'O+', city: 'Bengaluru', allergies: 'None' }]
        : [{ name: 'Sample Tablet 500mg', composition: 'Generic Salt 500mg', brandName: 'Sample Brand', category: 'General', pack: '1x10', batchNo: 'B2026-01', expiryDate: '2027-12-31', stockQty: 100, freeQty: 0, looseQty: 0, minStock: 20, mrp: 60, sellingPrice: 50, purchasePrice: 30, discountPercent: 0, gstPercent: 12, hsnCode: '30049099', boxNumber: 'B-1', mfgDate: '2026-01', preferredSupplierName: 'Apex Pharma Distributors' }];
    exportSheet(`Template_${kind}`, sample, 'xlsx');
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const data = await file.arrayBuffer();
      const wb = XLSX.read(data, { cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
      setPreviewRows(rows);
      if (importType === 'patients') {
        const phones = new Set(patients.map((p) => p.phone.replace(/\D/g, '')));
        setDuplicates(rows.filter((r) => phones.has(String(r.phone ?? r.Phone ?? r.Mobile ?? '').replace(/\D/g, ''))).length);
      } else {
        const names = new Set(medicines.map((m) => m.name.trim().toLowerCase()));
        setDuplicates(
          rows.filter((r) => {
            const raw = r.name ?? r['Drug Name'] ?? r['Drug Name / Composition'] ?? r['Medicine Name'] ?? '';
            return names.has(String(raw).trim().toLowerCase());
          }).length
        );
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Unable to parse spreadsheet file.');
    }
    e.target.value = '';
  };

  const runImport = async () => {
    if (previewRows.length === 0) return;
    setImporting(true);
    try {
      if (importType === 'patients') {
        await onImportPatients(previewRows);
      } else {
        await onImportMedicines(previewRows);
      }
      setPreviewRows([]);
      setFileName('');
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  };

  const datasets = [
    { key: 'Patients', count: patients.length, rows: patients as unknown as Record<string, unknown>[] },
    { key: 'Appointments', count: appointments.length, rows: appointments as unknown as Record<string, unknown>[] },
    { key: 'Prescriptions', count: prescriptions.length, rows: prescriptions as unknown as Record<string, unknown>[] },
    { key: 'MedicineInventory', count: medicines.length, rows: medicines as unknown as Record<string, unknown>[] },
    { key: 'PharmacySales', count: pharmacySales.length, rows: pharmacySales as unknown as Record<string, unknown>[] },
    { key: 'PharmacyPurchases', count: pharmacyPurchases.length, rows: pharmacyPurchases as unknown as Record<string, unknown>[] },
    { key: 'Distributors', count: distributors.length, rows: distributors as unknown as Record<string, unknown>[] },
    { key: 'LabOrders', count: labOrders.length, rows: labOrders as unknown as Record<string, unknown>[] },
    { key: 'Invoices', count: invoices.length, rows: invoices as unknown as Record<string, unknown>[] },
    { key: 'Staff', count: staffList.length, rows: staffList as unknown as Record<string, unknown>[] },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Daily Backup, Recovery & Data Center"
        subtitle="Download a complete recovery file at day close, restore records after any error, or export/import Excel & CSV"
      />

      {/* Full Daily Close Backup & Recovery */}
      {canExport && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <HardDriveDownload className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-sm font-semibold text-[#0F172A]">Full Daily Close Backup &amp; Recovery</h3>
                <span className="text-[#CBD5E1]">·</span>
                {backedUpToday ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Backed up today
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309]">
                    <AlertTriangle className="w-3.5 h-3.5" /> No backup saved today
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B]">
                Saves every hospital record (patients, doctors, appointments, OPD/IPD, prescriptions, pharmacy, distributors, diagnostics, billing, staff, roles, stock logs, settings, and documents) into a single recovery file.
              </p>
              {lastBackup?.dateStr && (
                <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
                  Last backup: {lastBackup.iso ? lastBackup.iso.replace('T', ' ').slice(0, 16) : lastBackup.dateStr}
                  {lastBackup.format ? ` · ${lastBackup.format}` : ''}
                  {typeof lastBackup.totalRecords === 'number' ? ` · ${lastBackup.totalRecords} records` : ''}
                  {lastBackup.byName ? ` · by ${lastBackup.byName}` : ''}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                disabled={backupBusy || restoring}
                onClick={() => handleFullBackup('json')}
                className={btnSecondaryCls}
              >
                <Download className="w-4 h-4" />
                {backupBusy ? 'Preparing...' : 'Quick Backup (.json)'}
              </button>
              <button
                disabled={backupBusy || restoring}
                onClick={() => handleFullBackup('zip')}
                className={btnPrimaryCls}
              >
                <Archive className="w-4 h-4" />
                {backupBusy ? 'Building File...' : 'Download Full Backup (.zip)'}
              </button>
            </div>
          </div>

          {backupProgress && (
            <div className="px-5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-mono text-[#0F766E]">
              {backupProgress}
            </div>
          )}

          {isAdmin && (
            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-[#0F766E]" /> Restore / Recover from Backup File
                  </h4>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Upload any previously downloaded <code>.zip</code> or <code>.json</code> recovery file to preview and restore records safely.
                  </p>
                </div>
                <label className={`${btnSecondaryCls} shrink-0 ${restoring ? 'opacity-50 pointer-events-none' : ''}`}>
                  <Upload className="w-4 h-4" /> Choose Backup File
                  <input type="file" accept=".json,.zip" className="hidden" onChange={handleSelectBackupFile} />
                </label>
              </div>

              {parsedBackup && (
                <div className="border border-[#E2E8F0] rounded-lg p-4 bg-[#F8FAFC] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-[#0F172A]">{parsedBackup.fileName}</div>
                      <div className="text-[#64748B] font-mono tabular-nums mt-0.5">
                        Taken {parsedBackup.payload.createdAtIso.replace('T', ' ').slice(0, 16)} · {parsedBackup.payload.totalRecords} total record(s)
                        {parsedBackup.zipFiles ? ` · ${Object.keys(parsedBackup.zipFiles).length} embedded file(s)` : ''}
                        {parsedBackup.payload.createdByName ? ` · by ${parsedBackup.payload.createdByName}` : ''}
                      </div>
                    </div>
                    <button onClick={() => setParsedBackup(null)} className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer self-start">
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
                    {BACKUP_COLLECTIONS.map((spec) => {
                      const rows = parsedBackup.payload.collections[spec.name];
                      if (!Array.isArray(rows) || rows.length === 0) return null;
                      return (
                        <div key={spec.name} className="bg-white border border-[#E2E8F0] rounded-md px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-[#475569] truncate">{spec.label}</span>
                          <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{rows.length}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    <label className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer bg-white ${restoreMode === 'merge' ? 'border-[#0F766E]' : 'border-[#E2E8F0]'}`}>
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={restoreMode === 'merge'}
                        onChange={() => { setRestoreMode('merge'); setConfirmOverwrite(false); }}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-semibold text-[#0F172A]">Merge Missing Only (Recommended)</div>
                        <p className="text-[#64748B] mt-0.5">Adds deleted or missing records back without overwriting newer live changes.</p>
                      </div>
                    </label>
                    <label className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer bg-white ${restoreMode === 'overwrite' ? 'border-[#DC2626]' : 'border-[#E2E8F0]'}`}>
                      <input
                        type="radio"
                        name="restoreMode"
                        checked={restoreMode === 'overwrite'}
                        onChange={() => setRestoreMode('overwrite')}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-semibold text-[#B91C1C]">Full Restore (Overwrite Existing)</div>
                        <p className="text-[#64748B] mt-0.5">Replaces matching records with the snapshot. Immutable audit &amp; stock logs are preserved.</p>
                      </div>
                    </label>
                  </div>

                  {restoreMode === 'overwrite' && (
                    <label className="flex items-center gap-2 text-xs text-[#B91C1C] cursor-pointer">
                      <input type="checkbox" checked={confirmOverwrite} onChange={(e) => setConfirmOverwrite(e.target.checked)} />
                      I understand this will overwrite current matching records with data from this backup file.
                    </label>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                    <span className="text-xs font-mono text-[#0F766E]">{restoreProgress}</span>
                    <button
                      disabled={restoring || (restoreMode === 'overwrite' && !confirmOverwrite)}
                      onClick={handleRunRestore}
                      className={btnPrimaryCls}
                    >
                      <RotateCcw className="w-4 h-4" />
                      {restoring ? 'Restoring Data...' : restoreMode === 'merge' ? 'Restore Missing Records' : 'Overwrite & Restore Backup'}
                    </button>
                  </div>
                </div>
              )}

              {restoreResult && (
                <div className="p-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs space-y-1.5">
                  <div className="font-semibold text-[#15803D]">
                    Recovery completed · {restoreResult.created} created · {restoreResult.updated} updated · {restoreResult.skipped} skipped · {restoreResult.filesRestored} file(s) restored
                  </div>
                  {restoreResult.errors.length > 0 && (
                    <div className="text-[#B91C1C] space-y-0.5 font-mono text-[11px]">
                      {restoreResult.errors.map((er, i) => <div key={i}>{er}</div>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {isAdmin && onClearPatientAndBillingData && (
        <div className="bg-white border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-[#DC2626]" />
              <h3 className="text-sm font-semibold text-[#991B1B]">Clear All Patient &amp; Billing Data</h3>
            </div>
            <p className="text-xs text-[#64748B]">
              Permanently deletes patients, appointments, OPD consultations, prescriptions, IPD admissions, lab orders/reports, documents, invoices, and pharmacy sales. Doctors, Lab Test Master, Medicine Inventory, Distributors, Staff, Roles, and Hospital Profile remain untouched.
            </p>
            <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
              {patients.length} patients · {appointments.length} appointments · {consultationsCount} OPD · {prescriptions.length} Rx · {admissionsCount} IPD · {labOrders.length} lab orders · {invoices.length} invoices · {pharmacySales.length} pharmacy sales · {documents.length} docs
            </p>
          </div>
          <button
            type="button"
            disabled={wiping || backupBusy || restoring}
            onClick={() => {
              setWipeConfirmText('');
              setIncludeExpenses(false);
              setWipeOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 rounded-lg cursor-pointer shrink-0 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Patient &amp; Billing Data
          </button>
        </div>
      )}

      {canExport && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
            <h3 className="text-sm font-semibold text-[#0F172A]">Export Hospital Data</h3>
          </div>
          <div className="divide-y divide-[#F1F5F9]">
            {datasets.map((ds) => (
              <div key={ds.key} className="px-5 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F766E]" />
                  <div>
                    <div className="text-xs font-semibold text-[#0F172A]">{ds.key}</div>
                    <div className="text-[11px] font-mono text-[#64748B] tabular-nums">{ds.count} record(s)</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => exportSheet(ds.key, ds.rows, 'csv')} className={btnSecondaryCls}>
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button onClick={() => exportSheet(ds.key, ds.rows, 'xlsx')} className={btnPrimaryCls}>
                    <Download className="w-3.5 h-3.5" /> Excel (.xlsx)
                  </button>
                </div>
              </div>
            ))}
            <div className="px-5 py-3 flex items-center justify-between gap-4 bg-[#F8FAFC]">
              <div className="flex items-center gap-3">
                <Archive className="w-4 h-4 text-[#0F766E]" />
                <div>
                  <div className="text-xs font-semibold text-[#0F172A]">Uploaded Medical Documents Archive</div>
                  <div className="text-[11px] font-mono text-[#64748B] tabular-nums">{documents.length} record(s) · Local files + CSV manifest</div>
                </div>
              </div>
              <button
                disabled={zipping || documents.length === 0}
                onClick={async () => {
                  setZipping(true);
                  try {
                    const count = await exportDocumentsZip(documents);
                    onNotify?.(`Exported ZIP backup with ${count} local file(s) and CSV manifest.`);
                  } finally {
                    setZipping(false);
                  }
                }}
                className={btnPrimaryCls}
              >
                <Download className="w-3.5 h-3.5" /> {zipping ? 'Building ZIP...' : 'Download Backup ZIP'}
              </button>
            </div>
          </div>
        </div>
      )}

      {canImport && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">Bulk Import (Excel / CSV)</h3>
              <p className="text-xs text-[#64748B]">Existing records are never overwritten without explicit confirmation.</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={importType}
                onChange={(e) => {
                  setImportType(e.target.value as 'patients' | 'medicines');
                  setPreviewRows([]);
                }}
                className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
              >
                <option value="patients">Patients Bulk Import</option>
                <option value="medicines">Medicine Master & Opening Stock</option>
              </select>
              <button onClick={() => downloadTemplate(importType)} className={btnSecondaryCls}>
                Download Template
              </button>
              <label className={btnPrimaryCls}>
                <Upload className="w-4 h-4" /> Select File
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFile} />
              </label>
            </div>
          </div>

          {previewRows.length > 0 && (
            <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#0F172A]">{fileName} · {previewRows.length} rows parsed</span>
                {duplicates > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[#B45309]">
                    <AlertTriangle className="w-3.5 h-3.5" /> {duplicates} potential duplicate(s) detected (will skip existing matches)
                  </span>
                )}
              </div>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg max-h-56">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-[#64748B]">
                      {Object.keys(previewRows[0]).slice(0, 6).map((k) => (
                        <th key={k} className="py-2 px-3 font-medium">{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, 5).map((r, i) => (
                      <tr key={i} className="border-b border-[#F1F5F9] last:border-b-0">
                        {Object.keys(previewRows[0]).slice(0, 6).map((k) => (
                          <td key={k} className="py-2 px-3 text-[#334155]">{String(r[k] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setPreviewRows([])} className={btnSecondaryCls}>Cancel</button>
                <button onClick={runImport} disabled={importing} className={btnPrimaryCls}>
                  {importing ? 'Importing...' : `Confirm Import (${previewRows.length} rows)`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {wipeOpen && (
        <Modal
          open={wipeOpen}
          onClose={() => !wiping && setWipeOpen(false)}
          title="Delete All Patient & Billing Data"
          maxWidth="max-w-lg"
        >
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#991B1B] space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> This action permanently deletes live records.
              </div>
              <p>Consider downloading a Full Backup above first if you might need to recover anything later.</p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                ['Patients', patients.length],
                ['Appointments', appointments.length],
                ['OPD Consultations', consultationsCount],
                ['Prescriptions', prescriptions.length],
                ['IPD Admissions', admissionsCount],
                ['Lab Orders & Reports', labOrders.length],
                ['Patient Documents', documents.length],
                ['Billing & Invoices', invoices.length],
                ['Pharmacy Sales', pharmacySales.length],
              ].map(([label, count]) => (
                <div key={String(label)} className="border border-[#E2E8F0] rounded-md px-3 py-2 flex items-center justify-between gap-2 bg-[#F8FAFC]">
                  <span className="text-[#475569] truncate">{label}</span>
                  <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{count}</span>
                </div>
              ))}
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#E2E8F0] bg-white text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={includeExpenses}
                onChange={(e) => setIncludeExpenses(e.target.checked)}
                disabled={wiping}
                className="mt-0.5"
              />
              <div>
                <div className="font-medium text-[#0F172A]">Also delete Hospital Expenses &amp; Vouchers ({expensesCount})</div>
                <p className="text-[#64748B] mt-0.5">Leave unchecked to keep petty cash and distributor payment vouchers.</p>
              </div>
            </label>

            <div className="text-[11px] text-[#64748B] border-t border-[#E2E8F0] pt-3">
              <strong>Kept safe:</strong> Doctors, Staff &amp; Roles, Lab Test Master &amp; Packages, Medicine Inventory, Distributors, Pharmacy Purchases, Hospital Profile, and immutable Audit/Stock Logs. Occupied IPD beds will be reset to Available.
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#0F172A]">
                Type <span className="font-mono text-[#DC2626]">DELETE</span> to confirm
              </label>
              <input
                type="text"
                value={wipeConfirmText}
                onChange={(e) => setWipeConfirmText(e.target.value)}
                disabled={wiping}
                placeholder="Type DELETE"
                className={inputCls}
                autoFocus
              />
            </div>

            {wipeProgress && (
              <div className="text-xs font-mono text-[#DC2626]">{wipeProgress}</div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                disabled={wiping}
                onClick={() => setWipeOpen(false)}
                className={btnSecondaryCls}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={wiping || wipeConfirmText.trim() !== 'DELETE'}
                onClick={handleConfirmWipe}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-40 rounded-lg cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {wiping ? 'Deleting...' : 'Permanently Delete Data'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
