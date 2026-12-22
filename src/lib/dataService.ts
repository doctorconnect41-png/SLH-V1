import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  newId,
  nowDisplay,
  OperationType,
  serverTimestamp,
  clip,
} from './firebase';
import {
  StaffMember,
  HmsModule,
  PermissionAction,
  defaultPermissionsForRole,
} from './types';

export function hasPermission(
  staff: StaffMember | null,
  module: HmsModule,
  action: PermissionAction
): boolean {
  if (!staff || !staff.active) return false;
  if (staff.role === 'Super Admin' || staff.role === 'Hospital Admin') return true;
  const perms = staff.permissions || defaultPermissionsForRole(staff.role);
  return Boolean(perms[module]?.[action]);
}

export async function fetchCollection<T extends { id: string }>(
  colName: string,
  maxItems = 200
): Promise<T[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(collection(db, colName), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

export async function fetchDocById<T extends { id: string }>(
  colName: string,
  id: string
): Promise<T | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, colName, id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<T, 'id'>) } as T;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${colName}/${id}`);
  }
}

export async function createRecord(
  colName: string,
  id: string,
  payload: Record<string, unknown>,
  includeCreatedAt = true
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  const clean: Record<string, unknown> = { ...payload };
  Object.keys(clean).forEach((k) => {
    if (clean[k] === undefined) delete clean[k];
  });
  clean.createdBy = uid;
  if (includeCreatedAt) {
    clean.createdAt = serverTimestamp();
  }
  clean.updatedAt = serverTimestamp();
  try {
    await setDoc(doc(db, colName, id), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${colName}/${id}`);
  }
}

export async function createImmutableRecord(
  colName: string,
  id: string,
  payload: Record<string, unknown>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Not authenticated');
  const clean: Record<string, unknown> = { ...payload };
  Object.keys(clean).forEach((k) => {
    if (clean[k] === undefined) delete clean[k];
  });
  clean.createdBy = uid;
  clean.createdAt = serverTimestamp();
  try {
    await setDoc(doc(db, colName, id), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${colName}/${id}`);
  }
}

export async function updateRecord(
  colName: string,
  id: string,
  payload: Record<string, unknown>,
  includeUpdatedAt = true
): Promise<void> {
  const clean: Record<string, unknown> = { ...payload };
  Object.keys(clean).forEach((k) => {
    if (clean[k] === undefined) delete clean[k];
  });
  if (includeUpdatedAt) {
    clean.updatedAt = serverTimestamp();
  }
  try {
    await updateDoc(doc(db, colName, id), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${colName}/${id}`);
  }
}

export async function removeRecord(colName: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, colName, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${colName}/${id}`);
  }
}

export async function logAudit(
  staff: StaffMember | null,
  action: string,
  module: string,
  summary: string,
  recordId?: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    const id = newId('log');
    await setDoc(doc(db, 'auditLogs', id), {
      actorUid: uid,
      actorName: clip(staff?.name || auth.currentUser?.displayName || 'Staff', 120),
      actorEmail: clip(staff?.email || auth.currentUser?.email || '', 160),
      actorRole: clip(staff?.role || 'Staff', 60),
      action: clip(action, 80),
      module: clip(module, 60),
      recordId: clip(recordId || '', 128),
      summary: clip(summary, 500),
      timestampStr: nowDisplay(),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging
  }
}

export async function saveSetting(key: string, data: Record<string, unknown>): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await setDoc(doc(db, 'settings', key), {
      key: clip(key, 80),
      data,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `settings/${key}`);
  }
}

export async function readSetting(key: string): Promise<Record<string, unknown> | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, 'settings', key));
    if (!snap.exists()) return null;
    return (snap.data()?.data as Record<string, unknown>) || null;
  } catch {
    return null;
  }
}
