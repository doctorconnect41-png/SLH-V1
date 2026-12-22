import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  UserPlus,
  Search,
  QrCode,
  Merge,
  Eye,
  Users,
  Edit3,
  Trash2,
} from 'lucide-react';
import { Appointment, Patient, Prescription } from '../../lib/types';
import { todayStr } from '../../lib/firebase';
import {
  Modal,
  Field,
  StatusText,
  SectionHeader,
  EmptyState,
  ConfirmDialog,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
} from '../ui/Primitives';
import { PatientSearchPicker } from '../ui/PatientSearchPicker';

interface Props {
  patients: Patient[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  onSave: (patient: Partial<Patient>, existingId?: string) => Promise<void>;
  onMerge: (sourceId: string, targetId: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenPatient: (id: string) => void;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

const BLANK: Partial<Patient> = {
  fullName: '',
  age: undefined,
  dob: '',
  gender: 'Male',
  phone: '',
  altPhone: '',
  whatsapp: '',
  email: '',
  address: '',
  city: '',
  state: '',
  pinCode: '',
  bloodGroup: 'O+',
  emergencyContact: '',
  guardianName: '',
  category: 'General',
  insuranceProvider: '',
  insurancePolicyNo: '',
  medicalHistory: '',
  allergies: '',
  existingConditions: '',
};

export function PatientsView({
  patients,
  appointments,
  prescriptions,
  onSave,
  onMerge,
  onDelete,
  onOpenPatient,
  canCreate,
  canEdit,
  canDelete,
}: Props) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [form, setForm] = useState<Partial<Patient>>(BLANK);
  const [saving, setSaving] = useState(false);
  const [qrPatient, setQrPatient] = useState<Patient | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<Patient | null>(null);

  const activePatients = useMemo(() => patients.filter((p) => p.status !== 'Merged'), [patients]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activePatients;
    const aptPatientIds = new Set(
      appointments.filter((a) => a.appointmentNo.toLowerCase().includes(q)).map((a) => a.patientId)
    );
    const rxPatientIds = new Set(
      prescriptions.filter((r) => r.rxNumber.toLowerCase().includes(q)).map((r) => r.patientId)
    );
    return activePatients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.uhid.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        aptPatientIds.has(p.id) ||
        rxPatientIds.has(p.id)
    );
  }, [activePatients, appointments, prescriptions, search]);

  const duplicateWarning = useMemo(() => {
    if (!form.phone && !form.fullName) return null;
    return activePatients.find(
      (p) =>
        p.id !== editing?.id &&
        ((form.phone && form.phone.length >= 6 && p.phone.replace(/\D/g, '') === form.phone.replace(/\D/g, '')) ||
          (form.fullName && form.fullName.trim().length > 4 && p.fullName.toLowerCase() === form.fullName.trim().toLowerCase()))
    );
  }, [activePatients, form.phone, form.fullName, editing]);

  const openNew = () => {
    setEditing(null);
    setForm({ ...BLANK, registrationDate: todayStr() });
    setModalOpen(true);
  };

  const openEdit = (p: Patient) => {
    setEditing(p);
    setForm({ ...p });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName?.trim() || !form.phone?.trim()) return;
    setSaving(true);
    try {
      await onSave(form, editing?.id);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Patient Management"
        subtitle={`${activePatients.length} active registered patients · Search by ID, UHID, name, mobile, appointment, or Rx number`}
        actions={
          <>
            {canEdit && activePatients.length >= 2 && (
              <button onClick={() => setMergeOpen(true)} className={btnSecondaryCls}>
                <Merge className="w-4 h-4" />
                Merge Duplicates
              </button>
            )}
            {canCreate && (
              <button onClick={openNew} className={btnPrimaryCls}>
                <UserPlus className="w-4 h-4" />
                Register Patient
              </button>
            )}
          </>
        }
      />

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search Patient ID, UHID, name, mobile, APT, RX..."
          className={`${inputCls} pl-9`}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title="No patients found"
          description="Register a new patient or adjust your search filter to locate existing records."
          action={
            canCreate ? (
              <button onClick={openNew} className={btnPrimaryCls}>
                <UserPlus className="w-4 h-4" /> Register First Patient
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="py-2.5 px-5 font-medium">Patient</th>
                  <th className="py-2.5 px-4 font-medium">Patient ID / UHID</th>
                  <th className="py-2.5 px-4 font-medium">Contact</th>
                  <th className="py-2.5 px-4 font-medium">Blood / Category</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3 px-5">
                      <button
                        onClick={() => onOpenPatient(p.id)}
                        className="text-left font-medium text-[#0F172A] hover:text-[#0F766E] cursor-pointer"
                      >
                        {p.fullName}
                      </button>
                      <div className="text-xs text-[#64748B]">
                        {p.age ?? '-'}y · {p.gender}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#475569] tabular-nums">
                      <div>{p.patientCode}</div>
                      <div className="text-[#94A3B8]">{p.uhid}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569]">
                      <div className="tabular-nums">{p.phone}</div>
                      {p.email && <div className="text-[#94A3B8] truncate max-w-[160px]">{p.email}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569]">
                      {p.bloodGroup || '-'} · {p.category || 'General'}
                    </td>
                    <td className="py-3 px-4"><StatusText status={p.status} /></td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button onClick={() => onOpenPatient(p.id)} className={btnGhostCls} title="Open Patient Dashboard">
                          <Eye className="w-3.5 h-3.5" /> Profile
                        </button>
                        <button onClick={() => setQrPatient(p)} className={btnGhostCls} title="View QR Code">
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                        {canEdit && (
                          <button onClick={() => openEdit(p)} className={btnGhostCls} title="Edit Patient">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button onClick={() => setConfirmDelete(p)} className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded-md cursor-pointer" title="Delete Patient">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Registration / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Patient · ${editing.patientCode}` : 'Register New Patient'}
        subtitle="Patient ID, UHID, and QR code are generated automatically."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {duplicateWarning && (
            <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Possible duplicate detected: <strong>{duplicateWarning.fullName}</strong> ({duplicateWarning.patientCode} · {duplicateWarning.phone}). Review before saving.
            </div>
          )}
          <div className="grid sm:grid-cols-3 gap-3.5">
            <Field label="Full Name" required className="sm:col-span-2">
              <input required value={form.fullName || ''} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Gender" required>
              <select value={form.gender || 'Male'} onChange={(e) => setForm({ ...form, gender: e.target.value as Patient['gender'] })} className={inputCls}>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </Field>
            <Field label="Date of Birth">
              <input type="date" value={form.dob || ''} onChange={(e) => setForm({ ...form, dob: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Age">
              <input type="number" min={0} max={130} value={form.age ?? ''} onChange={(e) => setForm({ ...form, age: e.target.value ? Number(e.target.value) : undefined })} className={inputCls} />
            </Field>
            <Field label="Blood Group">
              <select value={form.bloodGroup || ''} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className={inputCls}>
                <option value="">Select</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b}>{b}</option>)}
              </select>
            </Field>
            <Field label="Mobile Number" required>
              <input required value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            </Field>
            <Field label="WhatsApp Number">
              <input value={form.whatsapp || ''} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Alternate Phone">
              <input value={form.altPhone || ''} onChange={(e) => setForm({ ...form, altPhone: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Email" className="sm:col-span-2">
              <input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Patient Category">
              <select value={form.category || 'General'} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                <option>General</option>
                <option>Insurance</option>
                <option>Corporate</option>
                <option>Senior Citizen</option>
                <option>Pediatric</option>
              </select>
            </Field>
            <Field label="Address" className="sm:col-span-3">
              <input value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
            </Field>
            <Field label="City">
              <input value={form.city || ''} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputCls} />
            </Field>
            <Field label="State">
              <input value={form.state || ''} onChange={(e) => setForm({ ...form, state: e.target.value })} className={inputCls} />
            </Field>
            <Field label="PIN Code">
              <input value={form.pinCode || ''} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Emergency Contact">
              <input value={form.emergencyContact || ''} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Guardian Name">
              <input value={form.guardianName || ''} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Insurance Provider">
              <input value={form.insuranceProvider || ''} onChange={(e) => setForm({ ...form, insuranceProvider: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Policy Number">
              <input value={form.insurancePolicyNo || ''} onChange={(e) => setForm({ ...form, insurancePolicyNo: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Known Allergies" className="sm:col-span-2">
              <input value={form.allergies || ''} onChange={(e) => setForm({ ...form, allergies: e.target.value })} className={inputCls} placeholder="e.g., Penicillin, Sulfa drugs" />
            </Field>
            <Field label="Existing Conditions" className="sm:col-span-3">
              <input value={form.existingConditions || ''} onChange={(e) => setForm({ ...form, existingConditions: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Medical History" className="sm:col-span-3">
              <textarea rows={2} value={form.medicalHistory || ''} onChange={(e) => setForm({ ...form, medicalHistory: e.target.value })} className={inputCls} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : editing ? 'Update Patient' : 'Register Patient'}</button>
          </div>
        </form>
      </Modal>

      {/* QR Code Modal */}
      <Modal open={Boolean(qrPatient)} onClose={() => setQrPatient(null)} title="Patient Identity QR Card" maxWidth="max-w-sm">
        {qrPatient && (
          <div className="flex flex-col items-center text-center py-2">
            <div className="p-4 border border-[#E2E8F0] rounded-xl bg-white mb-4">
              <QRCodeSVG value={`SLH:${qrPatient.patientCode}:${qrPatient.uhid}:${qrPatient.fullName}`} size={160} />
            </div>
            <h4 className="text-base font-semibold text-[#0F172A]">{qrPatient.fullName}</h4>
            <p className="text-xs font-mono text-[#475569] mt-1 tabular-nums">{qrPatient.patientCode} · {qrPatient.uhid}</p>
            <p className="text-xs text-[#64748B] mt-0.5">{qrPatient.phone} · Blood {qrPatient.bloodGroup || '-'}</p>
            <button onClick={() => window.print()} className={`${btnSecondaryCls} mt-5`}>Print Card</button>
          </div>
        )}
      </Modal>

      {/* Merge Duplicates Modal */}
      <Modal open={mergeOpen} onClose={() => setMergeOpen(false)} title="Merge Duplicate Patient Records" maxWidth="max-w-md">
        <div className="space-y-4">
          <p className="text-xs text-[#64748B] leading-relaxed">
            Select the duplicate record to archive and the primary record to retain. History will be linked to the primary patient record.
          </p>
          <Field label="Duplicate Record (Will be Marked Merged)">
            <PatientSearchPicker
              patients={patients}
              value={mergeSource}
              onChange={setMergeSource}
              excludeIds={mergeTarget ? [mergeTarget] : []}
              placeholder="Search duplicate patient by name, phone, or ID..."
            />
          </Field>
          <Field label="Primary Record (Keep Active)">
            <PatientSearchPicker
              patients={patients}
              value={mergeTarget}
              onChange={setMergeTarget}
              excludeIds={mergeSource ? [mergeSource] : []}
              placeholder="Search primary patient by name, phone, or ID..."
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setMergeOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button
              disabled={!mergeSource || !mergeTarget || mergeSource === mergeTarget}
              onClick={async () => {
                await onMerge(mergeSource, mergeTarget);
                setMergeOpen(false);
                setMergeSource('');
                setMergeTarget('');
              }}
              className={btnPrimaryCls}
            >
              Merge Records
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Patient Record"
        message={`Permanently delete ${confirmDelete?.fullName} (${confirmDelete?.patientCode})? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (confirmDelete) await onDelete(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
