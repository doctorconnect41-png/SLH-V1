import React, { useMemo, useState } from 'react';
import { BedDouble, Plus, LogOut, FileText } from 'lucide-react';
import { Admission, Doctor, Patient, WardBed } from '../../lib/types';
import { todayStr } from '../../lib/firebase';
import {
  Modal,
  Field,
  StatusText,
  SectionHeader,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
  formatCurrency,
} from '../ui/Primitives';
import { PatientSearchPicker } from '../ui/PatientSearchPicker';

interface Props {
  wards: WardBed[];
  admissions: Admission[];
  patients: Patient[];
  doctors: Doctor[];
  onAdmit: (data: Omit<Admission, 'id' | 'createdBy'>, ward: WardBed) => Promise<void>;
  onUpdateAdmission: (id: string, patch: Partial<Admission>) => Promise<void>;
  onDischarge: (adm: Admission, summary: string) => Promise<void>;
  onAddBed: (bed: Omit<WardBed, 'id' | 'createdBy'>) => Promise<void>;
  onOpenPatient: (id: string) => void;
  canCreate: boolean;
  canEdit: boolean;
}

export function IpdView({
  wards,
  admissions,
  patients,
  doctors,
  onAdmit,
  onUpdateAdmission,
  onDischarge,
  onAddBed,
  onOpenPatient,
  canCreate,
  canEdit,
}: Props) {
  const [admitOpen, setAdmitOpen] = useState(false);
  const [bedOpen, setBedOpen] = useState(false);
  const [noteAdm, setNoteAdm] = useState<Admission | null>(null);
  const [dischargeAdm, setDischargeAdm] = useState<Admission | null>(null);
  const [dischargeSummary, setDischargeSummary] = useState('');
  const [nursingNote, setNursingNote] = useState('');
  const [marMed, setMarMed] = useState('');
  const [marDose, setMarDose] = useState('');

  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState(doctors[0]?.id || '');
  const [wardId, setWardId] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [deposit, setDeposit] = useState(10000);

  const [newBed, setNewBed] = useState({ wardName: 'General Ward A', wardType: 'General', floor: '1st', roomNo: '', bedNo: '', dailyRate: 1800 });

  const availableBeds = useMemo(() => wards.filter((w) => w.status === 'Available'), [wards]);
  const occupiedCount = wards.filter((w) => w.status === 'Occupied').length;
  const activeAdmissions = admissions.filter((a) => a.status === 'Admitted');

  const wardGroups = useMemo(() => {
    const map: Record<string, WardBed[]> = {};
    wards.forEach((w) => {
      map[w.wardName] = map[w.wardName] || [];
      map[w.wardName].push(w);
    });
    return Object.entries(map);
  }, [wards]);

  const handleAdmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pat = patients.find((p) => p.id === patientId);
    const doc = doctors.find((d) => d.id === doctorId);
    const ward = wards.find((w) => w.id === wardId);
    if (!pat || !doc || !ward) return;
    await onAdmit(
      {
        admissionNo: `IPD-2026-${String(admissions.length + 101)}`,
        patientId: pat.id,
        patientName: pat.fullName,
        doctorId: doc.id,
        doctorName: doc.name,
        wardId: ward.id,
        wardName: ward.wardName,
        bedNo: ward.bedNo,
        admissionDate: todayStr(),
        diagnosis,
        nursingNotes: '',
        treatmentSummary: '',
        marLog: [],
        depositAmount: deposit,
        dailyCharges: ward.dailyRate,
        status: 'Admitted',
      },
      ward
    );
    setAdmitOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="IPD & Ward Management"
        subtitle={`${occupiedCount} of ${wards.length} beds occupied · ${availableBeds.length} available · ${activeAdmissions.length} active admissions`}
        actions={
          <>
            {canCreate && (
              <button onClick={() => setBedOpen(true)} className={btnSecondaryCls}>
                <Plus className="w-4 h-4" /> Add Bed
              </button>
            )}
            {canCreate && (
              <button
                onClick={() => {
                  setPatientId('');
                  setDoctorId(doctors[0]?.id || '');
                  setWardId(availableBeds[0]?.id || '');
                  setAdmitOpen(true);
                }}
                disabled={availableBeds.length === 0}
                className={btnPrimaryCls}
              >
                <BedDouble className="w-4 h-4" /> Admit Patient
              </button>
            )}
          </>
        }
      />

      {/* Ward-wise Bed Matrix */}
      <div className="space-y-4">
        {wardGroups.map(([wardName, beds]) => (
          <div key={wardName} className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-sm font-semibold text-[#0F172A]">{wardName}</h3>
              <span className="text-xs text-[#64748B] font-mono tabular-nums">
                {beds.filter((b) => b.status === 'Available').length} free / {beds.length} total · {formatCurrency(beds[0]?.dailyRate || 0)}/day
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {beds.map((b) => (
                <div
                  key={b.id}
                  className={`p-3.5 rounded-lg border text-xs ${
                    b.status === 'Occupied'
                      ? 'border-[#0F766E]/35 bg-[#0F766E]/[0.04]'
                      : b.status === 'Available'
                      ? 'border-[#E2E8F0] bg-white'
                      : 'border-[#FDE68A] bg-amber-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{b.bedNo}</span>
                    <StatusText status={b.status} />
                  </div>
                  <p className="text-[#64748B]">Room {b.roomNo} · Floor {b.floor || '-'}</p>
                  {b.patientName && (
                    <button
                      onClick={() => b.patientId && onOpenPatient(b.patientId)}
                      className="mt-1.5 font-medium text-[#0F766E] hover:underline truncate block cursor-pointer"
                    >
                      {b.patientName}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Active & Past Admissions Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-semibold text-[#0F172A]">Inpatient Admissions ({admissions.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                <th className="py-2.5 px-5 font-medium">Admission</th>
                <th className="py-2.5 px-4 font-medium">Patient</th>
                <th className="py-2.5 px-4 font-medium">Ward / Bed</th>
                <th className="py-2.5 px-4 font-medium">Doctor</th>
                <th className="py-2.5 px-4 font-medium">Deposit · Rate</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {admissions.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-xs text-[#64748B]">No inpatient admissions recorded.</td></tr>
              ) : (
                admissions.map((ad) => (
                  <tr key={ad.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                    <td className="py-3 px-5 font-mono text-xs tabular-nums">
                      <div className="font-medium text-[#0F172A]">{ad.admissionNo}</div>
                      <div className="text-[#94A3B8]">{ad.admissionDate}</div>
                    </td>
                    <td className="py-3 px-4">
                      <button onClick={() => onOpenPatient(ad.patientId)} className="text-xs font-medium text-[#0F172A] hover:text-[#0F766E] cursor-pointer">
                        {ad.patientName}
                      </button>
                      <div className="text-xs text-[#64748B] truncate max-w-[190px]">{ad.diagnosis || '-'}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569]">{ad.wardName} · {ad.bedNo}</td>
                    <td className="py-3 px-4 text-xs text-[#475569]">{ad.doctorName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#475569] tabular-nums">
                      {formatCurrency(ad.depositAmount || 0)} · {formatCurrency(ad.dailyCharges || 0)}/d
                    </td>
                    <td className="py-3 px-4"><StatusText status={ad.status} /></td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {canEdit && (
                          <button
                            onClick={() => {
                              setNoteAdm(ad);
                              setNursingNote(ad.nursingNotes || '');
                            }}
                            className={btnGhostCls}
                          >
                            <FileText className="w-3.5 h-3.5" /> Notes / MAR
                          </button>
                        )}
                        {canEdit && ad.status === 'Admitted' && (
                          <button
                            onClick={() => {
                              setDischargeAdm(ad);
                              setDischargeSummary(ad.dischargeSummary || 'Condition stable at discharge. Follow advised medications.');
                            }}
                            className={btnGhostCls}
                          >
                            <LogOut className="w-3.5 h-3.5" /> Discharge
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admit Modal */}
      <Modal open={admitOpen} onClose={() => setAdmitOpen(false)} title="Admit Inpatient" maxWidth="max-w-lg">
        <form onSubmit={handleAdmit} className="space-y-4">
          <Field label="Patient (Search by Name, Phone, or ID)" required>
            <PatientSearchPicker
              patients={patients}
              value={patientId}
              onChange={setPatientId}
              autoFocus
            />
          </Field>
          <Field label="Attending Doctor" required>
            <select required value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={inputCls}>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Available Bed" required>
            <select required value={wardId} onChange={(e) => setWardId(e.target.value)} className={inputCls}>
              {availableBeds.map((w) => <option key={w.id} value={w.id}>{w.wardName} · Bed {w.bedNo} ({formatCurrency(w.dailyRate)}/day)</option>)}
            </select>
          </Field>
          <Field label="Admission Diagnosis" required>
            <input required value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Initial Deposit (INR)">
            <input type="number" min={0} value={deposit} onChange={(e) => setDeposit(Number(e.target.value))} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdmitOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={!patientId || !doctorId || !wardId} className={btnPrimaryCls}>Confirm Admission</button>
          </div>
        </form>
      </Modal>

      {/* Nursing Notes & MAR Modal */}
      <Modal open={Boolean(noteAdm)} onClose={() => setNoteAdm(null)} title={`Nursing Notes & MAR · ${noteAdm?.admissionNo || ''}`} maxWidth="max-w-lg">
        {noteAdm && (
          <div className="space-y-4">
            <Field label="Nursing & Daily Progress Notes">
              <textarea rows={3} value={nursingNote} onChange={(e) => setNursingNote(e.target.value)} className={inputCls} />
            </Field>
            <div className="border-t border-[#E2E8F0] pt-4">
              <h4 className="text-xs font-semibold text-[#0F172A] mb-2">Log Medication Administration (MAR)</h4>
              <div className="grid grid-cols-2 gap-2">
                <input placeholder="Medicine name" value={marMed} onChange={(e) => setMarMed(e.target.value)} className={inputCls} />
                <input placeholder="Dose (e.g. 1g IV)" value={marDose} onChange={(e) => setMarDose(e.target.value)} className={inputCls} />
              </div>
              {noteAdm.marLog && noteAdm.marLog.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-[#475569]">
                  {noteAdm.marLog.map((m, i) => (
                    <li key={i} className="font-mono">{m.time} · {m.medicine} ({m.dose}) — {m.givenBy}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setNoteAdm(null)} className={btnSecondaryCls}>Cancel</button>
              <button
                onClick={async () => {
                  const marLog = [...(noteAdm.marLog || [])];
                  if (marMed.trim()) {
                    marLog.push({
                      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
                      medicine: marMed.trim(),
                      dose: marDose.trim() || '1 dose',
                      givenBy: 'Nursing Staff',
                    });
                  }
                  await onUpdateAdmission(noteAdm.id, { nursingNotes: nursingNote, marLog });
                  setMarMed('');
                  setMarDose('');
                  setNoteAdm(null);
                }}
                className={btnPrimaryCls}
              >
                Save Notes
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Discharge Modal */}
      <Modal open={Boolean(dischargeAdm)} onClose={() => setDischargeAdm(null)} title={`Discharge Patient · ${dischargeAdm?.patientName || ''}`} maxWidth="max-w-md">
        <div className="space-y-4">
          <p className="text-xs text-[#64748B]">Discharging frees Bed {dischargeAdm?.bedNo} and automatically creates a final draft invoice.</p>
          <Field label="Discharge Summary" required>
            <textarea rows={4} value={dischargeSummary} onChange={(e) => setDischargeSummary(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDischargeAdm(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              onClick={async () => {
                if (dischargeAdm) await onDischarge(dischargeAdm, dischargeSummary);
                setDischargeAdm(null);
              }}
              className={btnPrimaryCls}
            >
              Complete Discharge
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Bed Modal */}
      <Modal open={bedOpen} onClose={() => setBedOpen(false)} title="Add Ward Bed" maxWidth="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onAddBed({ ...newBed, status: 'Available' });
            setBedOpen(false);
          }}
          className="space-y-3.5"
        >
          <Field label="Ward Name" required><input required value={newBed.wardName} onChange={(e) => setNewBed({ ...newBed, wardName: e.target.value })} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ward Type"><select value={newBed.wardType} onChange={(e) => setNewBed({ ...newBed, wardType: e.target.value })} className={inputCls}><option>General</option><option>Private</option><option>ICU</option><option>Pediatric</option></select></Field>
            <Field label="Floor"><input value={newBed.floor} onChange={(e) => setNewBed({ ...newBed, floor: e.target.value })} className={inputCls} /></Field>
            <Field label="Room No" required><input required value={newBed.roomNo} onChange={(e) => setNewBed({ ...newBed, roomNo: e.target.value })} className={inputCls} /></Field>
            <Field label="Bed No" required><input required value={newBed.bedNo} onChange={(e) => setNewBed({ ...newBed, bedNo: e.target.value })} className={inputCls} /></Field>
          </div>
          <Field label="Daily Rate (INR)" required><input type="number" min={0} required value={newBed.dailyRate} onChange={(e) => setNewBed({ ...newBed, dailyRate: Number(e.target.value) })} className={inputCls} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBedOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Add Bed</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
