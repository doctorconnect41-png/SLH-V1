import React, { useMemo, useState } from 'react';
import { FilePlus2, Download, Printer, Plus, Trash2, MessageSquare, ShieldAlert, Edit3, History } from 'lucide-react';
import { Doctor, LabTest, Medicine, Patient, Prescription, RxMedicineItem, RxRevision } from '../../lib/types';
import { nowDisplay, todayStr } from '../../lib/firebase';
import { downloadPrescriptionPdf } from '../../lib/pdf';
import { checkAllergyConflicts } from '../../lib/clinical';
import {
  Modal,
  Field,
  SectionHeader,
  EmptyState,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
} from '../ui/Primitives';
import { PatientSearchPicker } from '../ui/PatientSearchPicker';

interface Props {
  prescriptions: Prescription[];
  patients: Patient[];
  doctors: Doctor[];
  medicines: Medicine[];
  labTests: LabTest[];
  staffName: string;
  initialPatient?: Patient | null;
  onClearInitialPatient?: () => void;
  onCreate: (rx: Omit<Prescription, 'id' | 'createdBy'>) => Promise<void>;
  onUpdate: (id: string, patch: Partial<Prescription>) => Promise<void>;
  onOpenPatient: (id: string) => void;
  canCreate: boolean;
  canEdit: boolean;
}

const TEMPLATES = [
  {
    name: 'Viral Fever / URI',
    diagnosis: 'Acute Upper Respiratory Tract Infection',
    items: [
      { name: 'Paracetamol 650mg Tablet', genericName: 'Acetaminophen', dosage: '1 tab', frequency: 'TDS', duration: '5 days', quantity: 15, foodTiming: 'After food' },
    ],
  },
  {
    name: 'Hypertension Follow-up',
    diagnosis: 'Essential Hypertension',
    items: [
      { name: 'Telmisartan 40mg Tablet', genericName: 'Telmisartan', dosage: '1 tab', frequency: 'OD', duration: '30 days', quantity: 30, foodTiming: 'Before breakfast' },
      { name: 'Ecosprin 75mg Tablet', genericName: 'Aspirin', dosage: '1 tab', frequency: 'OD', duration: '30 days', quantity: 30, foodTiming: 'After lunch' },
    ],
  },
];

export function PrescriptionsView({
  prescriptions,
  patients,
  doctors,
  medicines,
  labTests,
  staffName,
  initialPatient,
  onClearInitialPatient,
  onCreate,
  onUpdate,
  onOpenPatient,
  canCreate,
  canEdit,
}: Props) {
  const [modalOpen, setModalOpen] = useState(Boolean(initialPatient));
  const [editingRx, setEditingRx] = useState<Prescription | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [patientId, setPatientId] = useState(initialPatient?.id || '');
  const [doctorId, setDoctorId] = useState(doctors[0]?.id || '');
  const [symptoms, setSymptoms] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [instructions, setInstructions] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [rxLabTests, setRxLabTests] = useState<string[]>([]);
  const [revisionNote, setRevisionNote] = useState('');
  const [items, setItems] = useState<RxMedicineItem[]>([
    { name: '', genericName: '', dosage: '1 tab', frequency: 'BD', duration: '5 days', quantity: 10, foodTiming: 'After food' },
  ]);
  const [saving, setSaving] = useState(false);

  const selectedPatient = useMemo(() => patients.find((p) => p.id === patientId), [patients, patientId]);
  const allergyWarnings = useMemo(
    () =>
      checkAllergyConflicts(
        selectedPatient?.allergies,
        items.flatMap((i) => [i.name, i.genericName || ''].filter(Boolean))
      ),
    [selectedPatient, items]
  );

  const openNew = () => {
    setEditingRx(null);
    setPatientId(initialPatient?.id || '');
    setDoctorId(doctors[0]?.id || '');
    setSymptoms('');
    setDiagnosis('');
    setInstructions('');
    setFollowUpDate('');
    setRxLabTests([]);
    setRevisionNote('');
    setItems([{ name: '', genericName: '', dosage: '1 tab', frequency: 'BD', duration: '5 days', quantity: 10, foodTiming: 'After food' }]);
    setModalOpen(true);
  };

  const openEdit = (rx: Prescription) => {
    setEditingRx(rx);
    setPatientId(rx.patientId);
    setDoctorId(rx.doctorId);
    setSymptoms(rx.symptoms || '');
    setDiagnosis(rx.diagnosis);
    setInstructions(rx.instructions || '');
    setFollowUpDate(rx.followUpDate || '');
    setRxLabTests(rx.labTestsRecommended || []);
    setRevisionNote('');
    setItems(rx.medicines.map((m) => ({ ...m })));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = patients.find((x) => x.id === patientId);
    const d = doctors.find((x) => x.id === doctorId);
    const validItems = items.filter((i) => i.name.trim());
    if (!p || !d || validItems.length === 0) return;
    setSaving(true);
    try {
      if (editingRx) {
        const nextVersion = (editingRx.revisionCount || 1) + 1;
        const entry: RxRevision = {
          version: nextVersion,
          date: nowDisplay(),
          editedBy: staffName,
          summary: revisionNote.trim() || `Updated diagnosis / ${validItems.length} medicine(s)`,
        };
        const revisions = [...(editingRx.revisions || []), entry].slice(-15);
        await onUpdate(editingRx.id, {
          doctorId: d.id,
          doctorName: d.name,
          doctorQualifications: d.qualifications,
          doctorRegNo: d.regNumber,
          symptoms,
          diagnosis,
          medicines: validItems,
          labTestsRecommended: rxLabTests,
          instructions,
          followUpDate,
          revisionCount: nextVersion,
          revisions,
        });
      } else {
        await onCreate({
          rxNumber: `RX-2026-${String(prescriptions.length + 1).padStart(3, '0')}`,
          patientId: p.id,
          patientName: p.fullName,
          patientCode: p.patientCode,
          doctorId: d.id,
          doctorName: d.name,
          doctorQualifications: d.qualifications,
          doctorRegNo: d.regNumber,
          date: todayStr(),
          symptoms,
          diagnosis,
          medicines: validItems,
          labTestsRecommended: rxLabTests,
          instructions,
          followUpDate,
          revisionCount: 1,
          revisions: [{ version: 1, date: nowDisplay(), editedBy: staffName, summary: 'Initial prescription created' }],
        });
      }
      setModalOpen(false);
      setEditingRx(null);
      onClearInitialPatient?.();
    } finally {
      setSaving(false);
    }
  };

  const shareWhatsApp = (rx: Prescription) => {
    const pat = patients.find((p) => p.id === rx.patientId);
    const phone = (pat?.whatsapp || pat?.phone || '').replace(/\D/g, '');
    const meds = rx.medicines.map((m) => `- ${m.name} (${m.dosage}, ${m.frequency}, ${m.duration})`).join('\n');
    const txt = encodeURIComponent(`Prescription ${rx.rxNumber}\nDoctor: ${rx.doctorName}\nDiagnosis: ${rx.diagnosis}\n\n${meds}\n\nFollow-up: ${rx.followUpDate || 'As advised'}`);
    window.open(`https://wa.me/${phone}?text=${txt}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Prescription Management"
        subtitle={`${prescriptions.length} digital prescriptions · Autocomplete builder, templates, PDF & WhatsApp sharing`}
        actions={
          canCreate ? (
            <button onClick={openNew} className={btnPrimaryCls}>
              <FilePlus2 className="w-4 h-4" />
              New Prescription
            </button>
          ) : undefined
        }
      />

      {prescriptions.length === 0 ? (
        <EmptyState
          icon={<FilePlus2 className="w-5 h-5" />}
          title="No prescriptions created"
          description="Use the prescription builder with medicine autocomplete and printable A4 PDF templates."
        />
      ) : (
        <div className="space-y-3">
          {prescriptions.map((rx) => {
            const pat = patients.find((p) => p.id === rx.patientId);
            return (
              <div key={rx.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F1F5F9]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums">{rx.rxNumber}</span>
                      <span className="text-[#CBD5E1]">·</span>
                      <button onClick={() => onOpenPatient(rx.patientId)} className="text-sm font-semibold text-[#0F172A] hover:text-[#0F766E] cursor-pointer">
                        {rx.patientName}
                      </button>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {rx.doctorName} · {rx.date} · {rx.diagnosis}
                      {(rx.revisionCount || 1) > 1 && ` · Rev v${rx.revisionCount}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {canEdit && (
                      <button onClick={() => openEdit(rx)} className={btnGhostCls}>
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                    )}
                    {rx.revisions && rx.revisions.length > 0 && (
                      <button
                        onClick={() => setExpandedHistoryId(expandedHistoryId === rx.id ? null : rx.id)}
                        className={btnGhostCls}
                      >
                        <History className="w-3.5 h-3.5" /> v{rx.revisionCount || rx.revisions.length}
                      </button>
                    )}
                    <button onClick={() => downloadPrescriptionPdf(rx, pat)} className={btnGhostCls}>
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                    <button onClick={() => { downloadPrescriptionPdf(rx, pat); window.print(); }} className={btnGhostCls}>
                      <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                    <button onClick={() => shareWhatsApp(rx)} className={btnGhostCls}>
                      <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                  </div>
                </div>
                {expandedHistoryId === rx.id && rx.revisions && (
                  <div className="mt-3 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#475569]">Revision History</div>
                    {[...rx.revisions].reverse().map((rev, idx) => (
                      <div key={idx} className="text-[11px] text-[#334155] flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#0F766E]">v{rev.version}</span>
                        <span className="font-mono text-[#64748B]">{rev.date}</span>
                        <span className="text-[#475569]">{rev.editedBy}</span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span>{rev.summary}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="overflow-x-auto mt-3">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[#64748B] border-b border-[#F1F5F9]">
                        <th className="py-1.5 font-medium">Medicine</th>
                        <th className="py-1.5 font-medium">Dosage</th>
                        <th className="py-1.5 font-medium">Frequency</th>
                        <th className="py-1.5 font-medium">Duration</th>
                        <th className="py-1.5 font-medium">Qty</th>
                        <th className="py-1.5 font-medium">Instructions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rx.medicines.map((m, i) => (
                        <tr key={i} className="border-b border-[#F8FAFC] last:border-b-0">
                          <td className="py-2 font-medium text-[#0F172A]">{m.name}</td>
                          <td className="py-2 text-[#475569]">{m.dosage}</td>
                          <td className="py-2 text-[#475569]">{m.frequency}</td>
                          <td className="py-2 text-[#475569]">{m.duration}</td>
                          <td className="py-2 font-mono tabular-nums">{m.quantity}</td>
                          <td className="py-2 text-[#64748B]">{m.foodTiming}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditingRx(null); onClearInitialPatient?.(); }}
        title={editingRx ? `Edit Prescription · ${editingRx.rxNumber}` : 'Create Digital Prescription'}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {allergyWarnings.length > 0 && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0 text-[#DC2626]" />
                Allergy Safety Warning ({allergyWarnings.length})
              </div>
              {allergyWarnings.map((w, i) => (
                <div key={i}>
                  <strong>{w.medicine}</strong> — {w.reason} (Documented: {w.allergen})
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-[#64748B]">Quick templates:</span>
            {TEMPLATES.map((t) => (
              <button
                key={t.name}
                type="button"
                onClick={() => {
                  setDiagnosis(t.diagnosis);
                  setItems(t.items);
                }}
                className="px-2.5 py-1 text-xs bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] rounded-md cursor-pointer"
              >
                {t.name}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Patient (Search by Name, Phone, or ID)" required>
              <PatientSearchPicker
                patients={patients}
                value={patientId}
                onChange={setPatientId}
              />
            </Field>
            <Field label="Prescribing Doctor" required>
              <select required value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={inputCls}>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Symptoms"><input value={symptoms} onChange={(e) => setSymptoms(e.target.value)} className={inputCls} /></Field>
            <Field label="Diagnosis" required><input required value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} className={inputCls} /></Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A]">Medicines</span>
              <button
                type="button"
                onClick={() =>
                  setItems([...items, { name: '', dosage: '1 tab', frequency: 'BD', duration: '5 days', quantity: 10, foodTiming: 'After food' }])
                }
                className={btnGhostCls}
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>
            <datalist id="med-autocomplete">
              {medicines.map((m) => <option key={m.id} value={m.name} />)}
            </datalist>
            {items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  list="med-autocomplete"
                  placeholder="Medicine name"
                  value={it.name}
                  onChange={(e) => {
                    const next = [...items];
                    const match = medicines.find((m) => m.name === e.target.value);
                    next[idx] = { ...next[idx], name: e.target.value, genericName: match?.genericName || next[idx].genericName };
                    setItems(next);
                  }}
                  className={`${inputCls} col-span-4`}
                />
                <input placeholder="Dose" value={it.dosage} onChange={(e) => { const n = [...items]; n[idx].dosage = e.target.value; setItems(n); }} className={`${inputCls} col-span-2`} />
                <input placeholder="Freq" value={it.frequency} onChange={(e) => { const n = [...items]; n[idx].frequency = e.target.value; setItems(n); }} className={`${inputCls} col-span-2`} />
                <input placeholder="Dur" value={it.duration} onChange={(e) => { const n = [...items]; n[idx].duration = e.target.value; setItems(n); }} className={`${inputCls} col-span-2`} />
                <input type="number" min={1} value={it.quantity} onChange={(e) => { const n = [...items]; n[idx].quantity = Number(e.target.value); setItems(n); }} className={`${inputCls} col-span-1`} />
                <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="col-span-1 flex justify-center text-[#DC2626] cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <Field label="Recommended Lab Tests">
            <div className="flex flex-wrap gap-2">
              {labTests.map((t) => {
                const checked = rxLabTests.includes(t.name);
                return (
                  <label key={t.id} className="inline-flex items-center gap-1.5 text-xs text-[#334155] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setRxLabTests(checked ? rxLabTests.filter((x) => x !== t.name) : [...rxLabTests, t.name])
                      }
                    />
                    {t.name}
                  </label>
                );
              })}
            </div>
          </Field>

          <div className="grid sm:grid-cols-3 gap-3.5">
            <Field label="Special Instructions" className="sm:col-span-2">
              <input value={instructions} onChange={(e) => setInstructions(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Follow-up Date">
              <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className={inputCls} />
            </Field>
          </div>

          {editingRx && (
            <Field label="Revision Note (recorded in audit trail)">
              <input value={revisionNote} onChange={(e) => setRevisionNote(e.target.value)} placeholder="e.g., Adjusted dosage after review" className={inputCls} />
            </Field>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setModalOpen(false); setEditingRx(null); }} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving || !patientId} className={btnPrimaryCls}>{saving ? 'Saving...' : editingRx ? 'Save Revision' : 'Save Prescription'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
