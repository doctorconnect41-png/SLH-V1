import React, { useState } from 'react';
import { UserPlus, Stethoscope, Edit3 } from 'lucide-react';
import { Appointment, Doctor } from '../../lib/types';
import {
  Modal,
  Field,
  StatusText,
  SectionHeader,
  EmptyState,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
  formatCurrency,
} from '../ui/Primitives';

interface Props {
  doctors: Doctor[];
  appointments: Appointment[];
  onSave: (data: Partial<Doctor>, id?: string) => Promise<void>;
  canCreate: boolean;
  canEdit: boolean;
}

export function DoctorsView({ doctors, appointments, onSave, canCreate, canEdit }: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [form, setForm] = useState<Partial<Doctor>>({ status: 'Active', fee: 700 });
  const [saving, setSaving] = useState(false);

  const openNew = () => {
    setEditing(null);
    setForm({ status: 'Active', fee: 700, availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], timings: '09:30 AM - 04:30 PM' });
    setModalOpen(true);
  };

  const openEdit = (d: Doctor) => {
    setEditing(d);
    setForm({ ...d });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.specialization || !form.department) return;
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
        title="Doctor Management"
        subtitle={`${doctors.length} specialists · Schedules, consultation fees, leave tracking, and volume`}
        actions={
          canCreate ? (
            <button onClick={openNew} className={btnPrimaryCls}>
              <UserPlus className="w-4 h-4" />
              Add Doctor
            </button>
          ) : undefined
        }
      />

      {doctors.length === 0 ? (
        <EmptyState
          icon={<Stethoscope className="w-5 h-5" />}
          title="No doctors registered"
          description="Add your medical specialists with consultation fees and available schedules."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {doctors.map((d) => {
            const docApts = appointments.filter((a) => a.doctorId === d.id);
            const rev = docApts.filter((a) => a.status !== 'Cancelled').reduce((s, a) => s + a.fee, 0);
            return (
              <div key={d.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-3.5">
                    {d.photoUrl ? (
                      <img
                        src={d.photoUrl}
                        alt={d.name}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover object-top bg-[#F1F5F9] shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-semibold shrink-0">
                        {d.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#0F172A] truncate">{d.name}</h3>
                        <StatusText status={d.status} />
                      </div>
                      <p className="text-xs text-[#0F766E] font-medium mt-0.5">{d.specialization}</p>
                      <p className="text-xs text-[#64748B] mt-0.5 truncate">{d.qualifications || d.department}</p>
                      <p className="text-[11px] font-mono text-[#94A3B8] mt-1 tabular-nums">{d.doctorCode} · {d.regNumber || d.department}</p>
                    </div>
                  </div>
                  <div className="mt-4 pt-4 border-t border-[#F1F5F9] grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[#64748B]">Consultation Fee</span>
                      <div className="font-mono font-semibold text-[#0F172A] tabular-nums mt-0.5">{formatCurrency(d.fee)}</div>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Timings</span>
                      <div className="text-[#0F172A] font-medium mt-0.5">{d.timings || '-'}</div>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Appointments</span>
                      <div className="font-mono font-semibold text-[#0F172A] tabular-nums mt-0.5">{docApts.length}</div>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Est. Revenue</span>
                      <div className="font-mono font-semibold text-[#0F766E] tabular-nums mt-0.5">{formatCurrency(rev)}</div>
                    </div>
                  </div>
                  {d.availableDays && d.availableDays.length > 0 && (
                    <p className="text-[11px] text-[#64748B] mt-3">Days: {d.availableDays.join(' · ')}</p>
                  )}
                </div>
                {canEdit && (
                  <div className="mt-4 pt-3 border-t border-[#F1F5F9] flex justify-end">
                    <button onClick={() => openEdit(d)} className={btnGhostCls}>
                      <Edit3 className="w-3.5 h-3.5" /> Edit Profile & Schedule
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Doctor'} maxWidth="max-w-xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Doctor Name" required>
              <input required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Specialization" required>
              <input required value={form.specialization || ''} onChange={(e) => setForm({ ...form, specialization: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Department" required>
              <input required value={form.department || ''} onChange={(e) => setForm({ ...form, department: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Qualifications">
              <input value={form.qualifications || ''} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Registration Number">
              <input value={form.regNumber || ''} onChange={(e) => setForm({ ...form, regNumber: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Consultation Fee (INR)" required>
              <input type="number" min={0} required value={form.fee ?? 0} onChange={(e) => setForm({ ...form, fee: Number(e.target.value) })} className={inputCls} />
            </Field>
            <Field label="Phone">
              <input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Email">
              <input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Timings">
              <input value={form.timings || ''} onChange={(e) => setForm({ ...form, timings: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Status">
              <select value={form.status || 'Active'} onChange={(e) => setForm({ ...form, status: e.target.value as Doctor['status'] })} className={inputCls}>
                <option>Active</option>
                <option>On Leave</option>
                <option>Inactive</option>
              </select>
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save Doctor'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
