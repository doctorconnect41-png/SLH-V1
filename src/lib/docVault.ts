import JSZip from 'jszip';
import type { HospitalDocument } from './types';

// Lightweight IndexedDB vault for storing uploaded medical files locally without exceeding Firestore's 1MB limit.

const DB_NAME = 'medcore_doc_vault';
const STORE_NAME = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFileBlob(key: string, file: Blob): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(file, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Local doc vault save skipped:', err);
  }
}

export async function getFileBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteFileBlob(key: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function exportDocumentsZip(documents: HospitalDocument[]): Promise<number> {
  const zip = new JSZip();
  const lines = ['FileName,PatientName,PatientId,Category,Size,UploadedBy,UploadedDate,IncludedBinary'];
  let includedCount = 0;
  for (const d of documents) {
    const blob = await getFileBlob(d.storageRef || d.id);
    if (blob) {
      const safeFolder = d.patientName.replace(/[^a-zA-Z0-9_-]/g, '_');
      zip.file(`${safeFolder}/${d.fileName}`, blob);
      includedCount++;
    }
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    lines.push(
      [esc(d.fileName), esc(d.patientName), esc(d.patientId), esc(d.category), esc(d.fileSizeLabel || ''), esc(d.uploadedBy), esc(d.uploadedDate), blob ? 'Yes' : 'No'].join(',')
    );
  }
  zip.file('documents_manifest.csv', lines.join('\n'));
  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ShriLakshmi_Documents_Backup_${new Date().toISOString().slice(0, 10)}.zip`;
  a.click();
  URL.revokeObjectURL(url);
  return includedCount;
}
