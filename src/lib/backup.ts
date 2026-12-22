import JSZip from 'jszip';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, serverTimestamp, todayStr } from './firebase';
import { fetchCollection, saveSetting } from './dataService';
import { getFileBlob, saveFileBlob } from './docVault';
import type { HospitalDocument } from './types';

export const BACKUP_APP_ID = 'ShriLakshmiHMS';
export const BACKUP_VERSION = 1;

export interface CollectionSpec {
  name: string;
  label: string;
  mode: 'standard' | 'noCreatedAt' | 'noUpdatedAt' | 'immutable' | 'audit' | 'setting';
  allowedKeys: string[];
  adminOnly?: boolean;
}

// Mirrors firestore.rules validation blueprints so restore writes never fail on unknown fields.
export const BACKUP_COLLECTIONS: CollectionSpec[] = [
  {
    name: 'patients',
    label: 'Patients',
    mode: 'standard',
    allowedKeys: [
      'patientCode', 'uhid', 'fullName', 'age', 'dob', 'gender', 'phone', 'altPhone',
      'whatsapp', 'email', 'address', 'city', 'state', 'pinCode', 'bloodGroup',
      'emergencyContact', 'guardianName', 'category', 'insuranceProvider',
      'insurancePolicyNo', 'medicalHistory', 'allergies', 'existingConditions',
      'registrationDate', 'status', 'mergedIntoId', 'createdByName',
    ],
  },
  {
    name: 'doctors',
    label: 'Doctors',
    mode: 'standard',
    allowedKeys: [
      'doctorCode', 'name', 'photoUrl', 'specialization', 'qualifications',
      'regNumber', 'department', 'phone', 'email', 'fee', 'availableDays',
      'timings', 'leaveStatus', 'status',
    ],
  },
  {
    name: 'appointments',
    label: 'Appointments',
    mode: 'standard',
    allowedKeys: [
      'appointmentNo', 'tokenNo', 'patientId', 'patientName', 'patientCode',
      'doctorId', 'doctorName', 'department', 'date', 'timeSlot', 'visitType',
      'status', 'fee', 'notes',
    ],
  },
  {
    name: 'consultations',
    label: 'OPD Consultations',
    mode: 'standard',
    allowedKeys: [
      'patientId', 'patientName', 'doctorId', 'doctorName', 'appointmentId',
      'date', 'vitals', 'symptoms', 'diagnosis', 'clinicalNotes',
      'treatmentPlan', 'followUpDate',
    ],
  },
  {
    name: 'prescriptions',
    label: 'Prescriptions',
    mode: 'standard',
    allowedKeys: [
      'rxNumber', 'patientId', 'patientName', 'patientCode', 'doctorId',
      'doctorName', 'doctorQualifications', 'doctorRegNo', 'consultationId',
      'date', 'symptoms', 'diagnosis', 'medicines', 'labTestsRecommended',
      'instructions', 'followUpDate', 'revisionCount', 'revisions',
    ],
  },
  {
    name: 'wards',
    label: 'Wards & Beds',
    mode: 'noCreatedAt',
    allowedKeys: [
      'wardName', 'wardType', 'floor', 'roomNo', 'bedNo', 'dailyRate',
      'status', 'patientId', 'patientName', 'admissionId',
    ],
  },
  {
    name: 'admissions',
    label: 'IPD Admissions',
    mode: 'standard',
    allowedKeys: [
      'admissionNo', 'patientId', 'patientName', 'doctorId', 'doctorName',
      'wardId', 'wardName', 'bedNo', 'admissionDate', 'dischargeDate',
      'diagnosis', 'nursingNotes', 'treatmentSummary', 'dischargeSummary',
      'marLog', 'depositAmount', 'dailyCharges', 'status',
    ],
  },
  {
    name: 'medicines',
    label: 'Pharmacy Inventory',
    mode: 'standard',
    allowedKeys: [
      'medicineCode', 'name', 'genericName', 'brandName', 'composition',
      'category', 'manufacturer', 'mfgDate', 'strength', 'dosageForm', 'pack', 'unit', 'hsnCode',
      'gstPercent', 'barcode', 'rackNo', 'boxNumber', 'minStock', 'reorderQty', 'batchNo',
      'expiryDate', 'purchasePrice', 'discountPercent', 'adjustedRate', 'marginPercent',
      'mrp', 'sellingPrice', 'stockQty', 'freeQty', 'looseQty',
      'preferredSupplierId', 'preferredSupplierName',
    ],
  },
  {
    name: 'distributors',
    label: 'Distributors',
    mode: 'standard',
    allowedKeys: [
      'distributorCode', 'companyName', 'contactPerson', 'phone', 'email',
      'address', 'gstin', 'drugLicenseNo', 'state', 'pinCode', 'paymentTerms',
      'openingBalance', 'currentBalance', 'status',
    ],
  },
  {
    name: 'pharmacyPurchases',
    label: 'Pharmacy Purchases',
    mode: 'standard',
    allowedKeys: [
      'poNumber', 'invoiceNo', 'invoiceDate', 'supplierId', 'supplierName',
      'items', 'subtotal', 'discount', 'gstAmount', 'totalAmount', 'paidAmount',
      'paymentStatus', 'status',
    ],
  },
  {
    name: 'pharmacySales',
    label: 'Pharmacy Sales',
    mode: 'standard',
    allowedKeys: [
      'invoiceNo', 'patientId', 'patientName', 'prescriptionId', 'items',
      'subtotal', 'discount', 'gstAmount', 'totalAmount', 'paidAmount',
      'paymentMode', 'splitPayments', 'paymentStatus', 'billingStaff',
      'saleDate', 'returnReason', 'status',
    ],
  },
  {
    name: 'labTests',
    label: 'Lab Test Master',
    mode: 'standard',
    allowedKeys: [
      'testCode', 'name', 'category', 'sampleType', 'specimenReq',
      'department', 'price', 'processingTime', 'parameters', 'instructions',
      'status',
    ],
  },
  {
    name: 'labOrders',
    label: 'Lab Orders & Reports',
    mode: 'standard',
    allowedKeys: [
      'orderNo', 'patientId', 'patientName', 'doctorId', 'doctorName',
      'appointmentId', 'testId', 'testName', 'category', 'sampleType',
      'sampleBarcode', 'collectionDate', 'collectedBy', 'priority',
      'clinicalNotes', 'sampleStatus', 'rejectionReason', 'reportStatus',
      'parameters', 'hasCritical', 'remarks', 'technicianName', 'verifiedBy',
      'price', 'paymentStatus', 'orderedDate',
    ],
  },
  {
    name: 'invoices',
    label: 'Billing & Invoices',
    mode: 'standard',
    allowedKeys: [
      'invoiceNo', 'patientId', 'patientName', 'category', 'items', 'subtotal',
      'discount', 'gstAmount', 'depositApplied', 'totalAmount', 'paidAmount',
      'balanceDue', 'paymentMode', 'paymentStatus', 'paymentHistory', 'cashierName', 'notes', 'date',
    ],
  },
  {
    name: 'expenses',
    label: 'Hospital Expenses',
    mode: 'standard',
    allowedKeys: [
      'voucherNo', 'date', 'category', 'description', 'vendor', 'amount',
      'paymentMode', 'referenceNo', 'paidBy', 'notes',
    ],
  },
  {
    name: 'documents',
    label: 'Document Metadata',
    mode: 'noUpdatedAt',
    allowedKeys: [
      'patientId', 'patientName', 'fileName', 'category', 'tags',
      'description', 'fileType', 'fileSizeLabel', 'storageRef',
      'uploadedBy', 'uploadedDate', 'archived',
    ],
  },
  {
    name: 'staff',
    label: 'Staff Accounts',
    mode: 'standard',
    allowedKeys: [
      'uid', 'name', 'email', 'role', 'department', 'phone', 'active',
      'twoFactorEnabled', 'permissions', 'lastLoginAt',
    ],
  },
  {
    name: 'roles',
    label: 'Role Templates',
    mode: 'noCreatedAt',
    allowedKeys: ['roleName', 'description', 'permissions', 'isSystem'],
  },
  {
    name: 'staffInvites',
    label: 'Staff Email Invites',
    mode: 'standard',
    allowedKeys: [
      'email', 'name', 'role', 'department', 'phone', 'twoFactorEnabled',
      'permissions', 'status',
    ],
    adminOnly: true,
  },
  {
    name: 'stockLogs',
    label: 'Pharmacy Stock Logs',
    mode: 'immutable',
    allowedKeys: [
      'medicineId', 'medicineName', 'batchNo', 'actionType', 'previousQty',
      'changeQty', 'newQty', 'reason', 'actorName', 'dateStr',
    ],
  },
  {
    name: 'notifications',
    label: 'Notifications',
    mode: 'noUpdatedAt',
    allowedKeys: [
      'type', 'title', 'message', 'severity', 'targetModule', 'read', 'dateStr',
    ],
  },
  {
    name: 'auditLogs',
    label: 'Audit Logs',
    mode: 'audit',
    allowedKeys: [
      'actorUid', 'actorName', 'actorEmail', 'actorRole', 'action',
      'module', 'recordId', 'summary', 'timestampStr',
    ],
    adminOnly: true,
  },
  {
    name: 'settings',
    label: 'System Settings',
    mode: 'setting',
    allowedKeys: ['key', 'data'],
  },
];

export interface BackupPayload {
  app: string;
  version: number;
  hospitalName: string;
  createdAtIso: string;
  dateStr: string;
  createdByName: string;
  createdByEmail: string;
  totalRecords: number;
  collections: Record<string, Record<string, unknown>[]>;
}

export interface ParsedBackup {
  payload: BackupPayload;
  zipFiles?: Record<string, Blob>;
  fileName: string;
}

export interface RestoreSummary {
  created: number;
  updated: number;
  skipped: number;
  filesRestored: number;
  errors: string[];
}

function stripFirestoreValues(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(stripFirestoreValues);
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.toDate === 'function') {
      try {
        return (obj.toDate() as Date).toISOString();
      } catch {
        return '';
      }
    }
    if ('seconds' in obj && 'nanoseconds' in obj && Object.keys(obj).length === 2) {
      const ms = Number(obj.seconds) * 1000;
      return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) out[k] = stripFirestoreValues(v);
    }
    return out;
  }
  return value;
}

export async function buildBackupPayload(
  createdByName: string,
  createdByEmail: string,
  isAdmin: boolean,
  onProgress?: (msg: string) => void
): Promise<BackupPayload> {
  const collections: Record<string, Record<string, unknown>[]> = {};
  let totalRecords = 0;

  for (const spec of BACKUP_COLLECTIONS) {
    if (spec.adminOnly && !isAdmin) continue;
    onProgress?.(`Backing up ${spec.label}...`);
    const rows = await fetchCollection<Record<string, unknown> & { id: string }>(spec.name, 1000);
    const cleaned = rows.map((row) => stripFirestoreValues(row) as Record<string, unknown>);
    collections[spec.name] = cleaned;
    totalRecords += cleaned.length;
  }

  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    hospitalName: 'Shri Lakshmi Hospital & Diabetes Specialty Center',
    createdAtIso: new Date().toISOString(),
    dateStr: todayStr(),
    createdByName,
    createdByEmail,
    totalRecords,
    collections,
  };
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

function backupTimestampSlug() {
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const time = now.toTimeString().slice(0, 5).replace(':', '');
  return `${date}_${time}`;
}

export async function downloadFullBackupJson(
  createdByName: string,
  createdByEmail: string,
  isAdmin: boolean,
  onProgress?: (msg: string) => void
): Promise<BackupPayload> {
  const payload = await buildBackupPayload(createdByName, createdByEmail, isAdmin, onProgress);
  const fileName = `ShriLakshmi_FullBackup_${backupTimestampSlug()}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, fileName);
  if (isAdmin) {
    await saveSetting('last-backup', {
      dateStr: payload.dateStr,
      iso: payload.createdAtIso,
      format: 'JSON',
      totalRecords: payload.totalRecords,
      byName: createdByName,
      fileName,
    });
  }
  return payload;
}

export async function downloadFullBackupZip(
  createdByName: string,
  createdByEmail: string,
  isAdmin: boolean,
  onProgress?: (msg: string) => void
): Promise<{ payload: BackupPayload; filesIncluded: number }> {
  const payload = await buildBackupPayload(createdByName, createdByEmail, isAdmin, onProgress);
  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify(payload, null, 2));

  const docs = (payload.collections.documents || []) as unknown as HospitalDocument[];
  const lines = ['Id,FileName,PatientName,PatientId,Category,Size,UploadedBy,UploadedDate,IncludedBinary'];
  let filesIncluded = 0;

  onProgress?.('Packaging uploaded medical files...');
  for (const d of docs) {
    const storageKey = d.storageRef || d.id;
    const blob = await getFileBlob(storageKey);
    if (blob) {
      zip.file(`documents/${storageKey}__${d.fileName}`, blob);
      filesIncluded++;
    }
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    lines.push(
      [
        esc(d.id),
        esc(d.fileName),
        esc(d.patientName),
        esc(d.patientId),
        esc(d.category),
        esc(d.fileSizeLabel || ''),
        esc(d.uploadedBy),
        esc(d.uploadedDate),
        blob ? 'Yes' : 'No',
      ].join(',')
    );
  }
  zip.file('documents_manifest.csv', lines.join('\n'));
  zip.file(
    'README_RECOVERY.txt',
    [
      'Shri Lakshmi Hospital & Diabetes Specialty Center — Full Backup Archive',
      `Created: ${payload.createdAtIso}`,
      `Created By: ${createdByName} (${createdByEmail})`,
      `Total Database Records: ${payload.totalRecords}`,
      `Local Document Files Included: ${filesIncluded}`,
      '',
      'To recover: Sign in as Hospital Admin -> Import / Export -> Full Daily Backup & Recovery -> Select this .zip file -> Choose Merge or Full Restore.',
    ].join('\n')
  );

  onProgress?.('Compressing backup archive...');
  const content = await zip.generateAsync({ type: 'blob' });
  const fileName = `ShriLakshmi_FullBackup_${backupTimestampSlug()}.zip`;
  triggerDownload(content, fileName);

  if (isAdmin) {
    await saveSetting('last-backup', {
      dateStr: payload.dateStr,
      iso: payload.createdAtIso,
      format: 'ZIP',
      totalRecords: payload.totalRecords,
      filesIncluded,
      byName: createdByName,
      fileName,
    });
  }
  return { payload, filesIncluded };
}

export async function parseBackupFile(file: File): Promise<ParsedBackup> {
  let rawJson = '';
  let zipFiles: Record<string, Blob> | undefined;

  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file);
    const jsonEntry = zip.file('backup.json');
    if (!jsonEntry) {
      throw new Error('This ZIP file does not contain backup.json.');
    }
    rawJson = await jsonEntry.async('text');
    zipFiles = {};
    const docEntries = Object.values(zip.files).filter((f) => !f.dir && f.name.startsWith('documents/'));
    for (const entry of docEntries) {
      const base = entry.name.slice('documents/'.length);
      const sep = base.indexOf('__');
      const key = sep > 0 ? base.slice(0, sep) : base;
      zipFiles[key] = await entry.async('blob');
    }
  } else {
    rawJson = await file.text();
  }

  let parsed: BackupPayload;
  try {
    parsed = JSON.parse(rawJson) as BackupPayload;
  } catch {
    throw new Error('Invalid JSON format. Please choose a valid hospital backup file.');
  }

  if (!parsed || parsed.app !== BACKUP_APP_ID || typeof parsed.collections !== 'object') {
    throw new Error('Unrecognized backup file. Please select a backup exported from Shri Lakshmi Hospital.');
  }

  return { payload: parsed, zipFiles, fileName: file.name };
}

function sanitizeFields(raw: Record<string, unknown>, allowedKeys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (key in raw && raw[key] !== undefined) {
      out[key] = stripFirestoreValues(raw[key]);
    }
  }
  return out;
}

export async function restoreFromBackup(
  parsed: ParsedBackup,
  mode: 'merge' | 'overwrite',
  onProgress?: (msg: string) => void
): Promise<RestoreSummary> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in as an Admin to restore a backup.');

  const summary: RestoreSummary = {
    created: 0,
    updated: 0,
    skipped: 0,
    filesRestored: 0,
    errors: [],
  };

  for (const spec of BACKUP_COLLECTIONS) {
    const records = parsed.payload.collections[spec.name];
    if (!Array.isArray(records) || records.length === 0) continue;

    onProgress?.(`Restoring ${spec.label} (${records.length})...`);
    for (const row of records) {
      const id = typeof row.id === 'string' ? row.id.trim() : '';
      if (!id) {
        summary.skipped++;
        continue;
      }

      // Skip restoring the last-backup pointer so live backup history stays accurate.
      if (spec.name === 'settings' && id === 'last-backup') {
        summary.skipped++;
        continue;
      }

      const data = sanitizeFields(row, spec.allowedKeys);
      const ref = doc(db, spec.name, id);

      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          if (mode === 'merge' || spec.mode === 'immutable' || spec.mode === 'audit' || spec.mode === 'noUpdatedAt') {
            summary.skipped++;
            continue;
          }
          if (spec.mode === 'setting') {
            await setDoc(ref, {
              key: String(data.key || id),
              data: (data.data && typeof data.data === 'object' ? data.data : {}) as Record<string, unknown>,
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(ref, {
              ...data,
              updatedAt: serverTimestamp(),
            });
          }
          summary.updated++;
        } else {
          if (spec.mode === 'setting') {
            await setDoc(ref, {
              key: String(data.key || id),
              data: (data.data && typeof data.data === 'object' ? data.data : {}) as Record<string, unknown>,
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            });
          } else if (spec.mode === 'audit') {
            await setDoc(ref, {
              ...data,
              createdAt: serverTimestamp(),
            });
          } else if (spec.mode === 'immutable' || spec.mode === 'noUpdatedAt') {
            await setDoc(ref, {
              ...data,
              createdBy: uid,
              createdAt: serverTimestamp(),
            });
          } else if (spec.mode === 'noCreatedAt') {
            await setDoc(ref, {
              ...data,
              createdBy: uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(ref, {
              ...data,
              createdBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          summary.created++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Write failed';
        if (summary.errors.length < 8) {
          summary.errors.push(`${spec.name}/${id}: ${msg}`);
        }
        summary.skipped++;
      }
    }
  }

  // Restore embedded document binaries back into IndexedDB if present in a ZIP backup.
  if (parsed.zipFiles) {
    onProgress?.('Restoring uploaded document files...');
    for (const [key, blob] of Object.entries(parsed.zipFiles)) {
      await saveFileBlob(key, blob);
      summary.filesRestored++;
    }
  }

  return summary;
}
