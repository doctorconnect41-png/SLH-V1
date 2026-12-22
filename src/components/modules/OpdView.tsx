import React, { useState } from 'react';
import { ClipboardPlus, FilePlus2, FlaskConical, Eye } from 'lucide-react';
import { Appointment, Consultation, Doctor, Patient } from '../../lib/types';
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
} from '../ui/Primitives';
import { PatientSearchPicker } from '../ui/PatientSearchPicker';

interface Props {
  appointments: Appointment[];
  consultations: Consultation[];
  patients: Patient[];
  doctors: Doctor[];
  onSaveConsultation: (c: Omit<Consultation, 'id' | 'createdBy'>) => Promise<void>;
  onOpenPatient: (id: string) => void;
  onWriteRx: (patient: Patient) => void;
  onOrderLab: (patient: Patient) => void;
  canCreate: boolean;
}

export function OpdView({
  appointments,
  consultations,
  patients,
  doctors,
  onSaveConsultation,
  onOpenPatient,
  onWriteRx,
  onOrderLab,
  canCreate,
}: Props) {
  const today = todayStr();
  const queue = appointments.filter((a) => a.date === today && a.status !== 'Cancelled');
  const [modalOpen, setModalOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState(doctors[0]?.id || '');
  const [bp, setBp] = useState('');
  const [pulse, setPulse] = useState('');
  const [temp, setTemp] = useState('');
  const [spo2, setSpo2] = useState('');
  const [weight, setWeight] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [saving, setSaving] = useState(false);

  const startConsult = (apt?: Appointment) => {
    setPatientId(apt?.patientId || '');
    setDoctorId(apt?.doctorId || doctors[0]?.id || '');
    setSymptoms(apt?.notes || '');
    setDiagnosis('');
    setClinicalNotes('');
    setTreatmentPlan('');
    setBp('');
    setPulse('');
    setTemp('');
    setSpo2('');
    setWeight('');
    setFollowUpDate('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = patients.find((x) => x.id === patientId);
    const d = doctors.find((x) => x.id === doctorId);
    if (!p || !d) return;
    setSaving(true);
    try {
      await onSaveConsultation({
        patientId: p.id,
        patientName: p.fullName,
        doctorId: d.id,
        doctorName: d.name,
        date: today,
        vitals: { bp, pulse, temp, spo2, weight },
        symptoms,
        diagnosis,
        clinicalNotes,
        treatmentPlan,
        followUpDate,
      });
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="OPD & Consultations"
        subtitle={`${queue.length} patient(s) in today's queue · Capture vitals, diagnosis, prescriptions, and lab orders`}
        actions={
          canCreate ? (
            <button onClick={() => startConsult()} className={btnPrimaryCls}>
              <ClipboardPlus className="w-4 h-4" />
              New Consultation
            </button>
          ) : undefined
        }
      />

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-semibold text-[#0F172A]">Today&apos;s OPD Queue ({today})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                <th className="py-2.5 px-5 font-medium">Token</th>
                <th className="py-2.5 px-4 font-medium">Patient</th>
                <th className="py-2.5 px-4 font-medium">Doctor</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-5 font-medium text-right">Quick Actions</th>
              </tr>
            </thead>
            <tbody>
              {queue.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-xs text-[#64748B]">No OPD patients queued for today.</td></tr>
              ) : (
                queue.map((a) => {
                  const pat = patients.find((p) => p.id === a.patientId);
                  return (
                    <tr key={a.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                      <td className="py-3 px-5 font-mono text-sm font-semibold text-[#0F766E] tabular-nums">#{a.tokenNo}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{a.patientName}</div>
                        <div className="text-xs text-[#64748B]">{a.timeSlot} · {a.notes || a.visitType}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#475569]">{a.doctorName}</td>
                      <td className="py-3 px-4"><StatusText status={a.status} /></td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canCreate && (
                            <button onClick={() => startConsult(a)} className={btnGhostCls}>
                              <ClipboardPlus className="w-3.5 h-3.5" /> Consult
                            </button>
                          )}
                          {pat && (
                            <>
                              <button onClick={() => onWriteRx(pat)} className={btnGhostCls}>
                                <FilePlus2 className="w-3.5 h-3.5" /> Rx
                              </button>
                              <button onClick={() => onOrderLab(pat)} className={btnGhostCls}>
                                <FlaskConical className="w-3.5 h-3.5" /> Lab
                              </button>
                              <button onClick={() => onOpenPatient(pat.id)} className={btnGhostCls}>
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-semibold text-[#0F172A]">Recent Consultations ({consultations.length})</h3>
        </div>
        <div className="divide-y divide-[#F1F5F9]">
          {consultations.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">No consultation notes recorded yet.</p>
          ) : (
            consultations.slice(0, 10).map((c) => (
              <div key={c.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div>
                    <button onClick={() => onOpenPatient(c.patientId)} className="text-sm font-semibold text-[#0F172A] hover:text-[#0F766E] cursor-pointer">
                      {c.patientName}
                    </button>
                    <span className="text-xs text-[#64748B] ml-2">· {c.doctorName}</span>
                  </div>
                  <span className="text-xs font-mono text-[#64748B] tabular-nums">{c.date}</span>
                </div>
                {c.vitals && (
                  <p className="text-xs font-mono text-[#64748B] mb-2 tabular-nums">
                    BP {c.vitals.bp || '-'} · Pulse {c.vitals.pulse || '-'} · Temp {c.vitals.temp || '-'} · SpO2 {c.vitals.spo2 || '-'} · Wt {c.vitals.weight || '-'}
                  </p>
                )}
                <p className="text-xs text-[#334155]"><strong>Symptoms:</strong> {c.symptoms} &nbsp;·&nbsp; <strong>Diagnosis:</strong> {c.diagnosis}</p>
                {c.treatmentPlan && <p className="text-xs text-[#64748B] mt-1"><strong>Plan:</strong> {c.treatmentPlan}</p>}
              </div>
            ))
          )}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record OPD Consultation" maxWidth="max-w-2xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Patient (Search by Name, Phone, or ID)" required>
              <PatientSearchPicker
                patients={patients}
                value={patientId}
                onChange={setPatientId}
              />
            </Field>
            <Field label="Doctor" required>
              <select required value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={inputCls}>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <Field label="BP"><input value={bp} onChange={(e) => setBp(e.target.value)} placeholder="120/80" className={inputCls} /></Field>
            <Field label="Pulse"><input value={pulse} onChange={(e) => setPulse(e.target.value)} placeholder="72" className={inputCls} /></Field>
            <Field label="Temp °F"><input value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="98.6" className={inputCls} /></Field>
            <Field label="SpO2"><input value={spo2} onChange={(e) => setSpo2(e.target.value)} placeholder="98%" className={inputCls} /></Field>
            <Field label="Weight"><input value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="70 kg" className={inputCls} /></Field>
          </div>
          <Field label="Chief Complaints / Symptoms" required>
            <textarea rows={2} required value={symptoms} onChange={(e) => setSymptoms(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Provisional / Final Diagnosis" required>
            <input required value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Clinical Notes">
            <textarea rows={2} value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} className={inputCls} />
          </Field>
          <div className="grid sm:grid-cols-3 gap-3.5">
            <Field label="Treatment Plan" className="sm:col-span-2">
              <input value={treatmentPlan} onChange={(e) => setTreatmentPlan(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Follow-up Date">
              <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving || !patientId} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Consultation'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
