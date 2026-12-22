import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Download,
  Printer,
  Upload,
  Eye,
  Trash2,
  CalendarPlus,
  FilePlus2,
  FlaskConical,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import {
  Admission,
  Appointment,
  Consultation,
  HospitalDocument,
  Invoice,
  LabOrder,
  Patient,
  PharmacySale,
  Prescription,
} from '../lib/types';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  downloadCombinedLabReportPdf,
  downloadInvoicePdf,
  downloadLabReportPdf,
  downloadPharmacySalePdf,
  downloadPrescriptionPdf,
  printCombinedLabReportPdf,
  printLabReportPdf,
} from '../lib/pdf';
import { getFileBlob } from '../lib/docVault';
import {
  StatusText,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
  formatCurrency,
  Modal,
} from './ui/Primitives';

type TabKey =
  | 'info'
  | 'appointments'
  | 'consultations'
  | 'prescriptions'
  | 'pharmacy'
  | 'laboratory'
  | 'billing'
  | 'documents'
  | 'admissions'
  | 'timeline';

interface Props {
  patient: Patient;
  appointments: Appointment[];
  consultations: Consultation[];
  prescriptions: Prescription[];
  pharmacySales: PharmacySale[];
  labOrders: LabOrder[];
  invoices: Invoice[];
  documents: HospitalDocument[];
  admissions: Admission[];
  onBack: () => void;
  onBookAppointment: (patient: Patient) => void;
  onNewPrescription: (patient: Patient) => void;
  onOrderLab: (patient: Patient) => void;
  onUploadDocument: (patient: Patient, files: FileList, category: string) => void;
  onDeleteDocument: (doc: HospitalDocument) => void;
  canDeleteDoc: boolean;
  canSeeFinance: boolean;
}

const TABS: { key: TabKey; label: string }[] = [
  { key: 'info', label: 'Overview' },
  { key: 'appointments', label: 'Appointments' },
  { key: 'consultations', label: 'Consultations' },
  { key: 'prescriptions', label: 'Prescriptions' },
  { key: 'pharmacy', label: 'Pharmacy' },
  { key: 'laboratory', label: 'Laboratory' },
  { key: 'billing', label: 'Billing' },
  { key: 'documents', label: 'Documents' },
  { key: 'admissions', label: 'Admissions' },
  { key: 'timeline', label: 'Timeline' },
];

export function PatientDashboard({
  patient,
  appointments,
  consultations,
  prescriptions,
  pharmacySales,
  labOrders,
  invoices,
  documents,
  admissions,
  onBack,
  onBookAppointment,
  onNewPrescription,
  onOrderLab,
  onUploadDocument,
  onDeleteDocument,
  canDeleteDoc,
  canSeeFinance,
}: Props) {
  const [tab, setTab] = useState<TabKey>('info');
  const [docCategory, setDocCategory] = useState('Previous Medical Reports');
  const [previewDoc, setPreviewDoc] = useState<{ name: string; url: string; type: string } | null>(null);

  const pApts = useMemo(() => appointments.filter((x) => x.patientId === patient.id), [appointments, patient.id]);
  const pCons = useMemo(() => consultations.filter((x) => x.patientId === patient.id), [consultations, patient.id]);
  const pRx = useMemo(() => prescriptions.filter((x) => x.patientId === patient.id), [prescriptions, patient.id]);
  const pSales = useMemo(() => pharmacySales.filter((x) => x.patientId === patient.id), [pharmacySales, patient.id]);
  const pLabs = useMemo(() => labOrders.filter((x) => x.patientId === patient.id), [labOrders, patient.id]);
  const pInvs = useMemo(() => invoices.filter((x) => x.patientId === patient.id), [invoices, patient.id]);
  const pDocs = useMemo(() => documents.filter((x) => x.patientId === patient.id), [documents, patient.id]);
  const pAdms = useMemo(() => admissions.filter((x) => x.patientId === patient.id), [admissions, patient.id]);

  const numericLabParams = useMemo(() => {
    const names = new Set<string>();
    pLabs.forEach((l) => {
      (l.parameters || []).forEach((p) => {
        if (p.value && !Number.isNaN(parseFloat(p.value.replace(/,/g, '')))) {
          names.add(p.name);
        }
      });
    });
    return Array.from(names);
  }, [pLabs]);
  const [selectedTrendParam, setSelectedTrendParam] = useState<string>('');
  const activeTrendParam = selectedTrendParam && numericLabParams.includes(selectedTrendParam)
    ? selectedTrendParam
    : numericLabParams[0] || '';

  const trendSeries = useMemo(() => {
    if (!activeTrendParam) return [];
    return [...pLabs]
      .sort((a, b) => (a.orderedDate || '').localeCompare(b.orderedDate || ''))
      .map((l) => {
        const hit = (l.parameters || []).find((p) => p.name === activeTrendParam);
        const num = hit?.value ? parseFloat(hit.value.replace(/,/g, '')) : NaN;
        if (Number.isNaN(num)) return null;
        return { date: l.orderedDate, value: num, unit: hit?.unit || '', orderNo: l.orderNo };
      })
      .filter((x): x is { date: string; value: number; unit: string; orderNo: string } => x !== null);
  }, [pLabs, activeTrendParam]);

  const diagnosisSummary = useMemo(() => {
    const entries: { date: string; text: string; source: string }[] = [];
    pCons.forEach((c) => {
      if (c.diagnosis?.trim()) entries.push({ date: c.date || '', text: c.diagnosis.trim(), source: c.doctorName || 'Consultation' });
    });
    pRx.forEach((r) => {
      if (r.diagnosis?.trim()) entries.push({ date: r.date || '', text: r.diagnosis.trim(), source: r.doctorName || 'Prescription' });
    });
    pAdms.forEach((ad) => {
      if (ad.diagnosis?.trim()) entries.push({ date: ad.admissionDate || '', text: ad.diagnosis.trim(), source: ad.doctorName || 'Admission' });
    });
    entries.sort((a, b) => b.date.localeCompare(a.date));
    const uniqueTexts: string[] = [];
    entries.forEach((e) => {
      if (!uniqueTexts.some((u) => u.toLowerCase() === e.text.toLowerCase())) {
        uniqueTexts.push(e.text);
      }
    });
    if (uniqueTexts.length === 0 && patient.existingConditions?.trim()) {
      uniqueTexts.push(patient.existingConditions.trim());
    }
    return {
      latest: entries[0]?.text || patient.existingConditions?.trim() || '',
      latestSource: entries[0] ? `${entries[0].source} (${entries[0].date})` : '',
      all: uniqueTexts,
    };
  }, [pCons, pRx, pAdms, patient.existingConditions]);

  const duesBreakdown = useMemo(() => {
    const invoiceDues = pInvs
      .filter((i) => i.paymentStatus !== 'Cancelled' && i.paymentStatus !== 'Refunded')
      .reduce((s, i) => s + Math.max(0, i.balanceDue || 0), 0);

    const pharmacyDues = pSales
      .filter((s) => s.status === 'Completed' && s.paymentStatus !== 'Refunded')
      .reduce((s, sale) => {
        const linkedInv = pInvs.some(
          (i) => i.paymentStatus !== 'Cancelled' && (i.notes || '').includes(sale.invoiceNo)
        );
        if (linkedInv) return s;
        const paid = sale.paidAmount ?? (sale.paymentMode === 'Credit' ? 0 : sale.totalAmount);
        return s + Math.max(0, (sale.totalAmount || 0) - paid);
      }, 0);

    const labDues = pLabs
      .filter((l) => l.reportStatus !== 'Cancelled' && l.paymentStatus === 'Pending')
      .reduce((s, l) => {
        const hasLabInv = pInvs.some(
          (i) =>
            i.paymentStatus !== 'Cancelled' &&
            i.date === l.orderedDate &&
            (i.category || '').toLowerCase().includes('lab')
        );
        return hasLabInv ? s : s + Math.max(0, l.price || 0);
      }, 0);

    const apptDues = pApts
      .filter((a) => a.status !== 'Cancelled' && a.status !== 'No Show' && (a.balanceDue ?? 0) > 0)
      .reduce((s, a) => {
        const coveredByOpOrDueInv = pInvs.some(
          (i) =>
            i.paymentStatus !== 'Cancelled' &&
            i.paymentStatus !== 'Refunded' &&
            i.date === a.date &&
            ((i.balanceDue || 0) > 0 || (i.category || '').toLowerCase().includes('consult'))
        );
        return coveredByOpOrDueInv ? s : s + Math.max(0, a.balanceDue || 0);
      }, 0);

    const total = Number((invoiceDues + pharmacyDues + labDues + apptDues).toFixed(2));
    return { total, invoiceDues, pharmacyDues, labDues, apptDues };
  }, [pInvs, pSales, pLabs, pApts]);

  const totalDues = duesBreakdown.total;

  const timeline = useMemo(() => {
    const items: { date: string; kind: string; title: string; detail: string; status?: string }[] = [];
    pApts.forEach((a) =>
      items.push({ date: a.date, kind: 'Appointment', title: `${a.appointmentNo} · ${a.doctorName}`, detail: `${a.timeSlot} · ${a.visitType || 'OPD'} · ${a.notes || ''}`, status: a.status })
    );
    pCons.forEach((c) =>
      items.push({ date: c.date, kind: 'Consultation', title: `OPD Consult · ${c.doctorName}`, detail: `Diagnosis: ${c.diagnosis}` })
    );
    pRx.forEach((r) =>
      items.push({ date: r.date, kind: 'Prescription', title: `${r.rxNumber} · ${r.doctorName}`, detail: `${r.medicines.length} medicines · ${r.diagnosis}` })
    );
    pLabs.forEach((l) =>
      items.push({ date: l.orderedDate, kind: 'Laboratory', title: `${l.orderNo} · ${l.testName}`, detail: l.remarks || `Sample: ${l.sampleStatus}`, status: l.reportStatus })
    );
    pSales.forEach((s) =>
      items.push({ date: s.saleDate, kind: 'Pharmacy', title: `${s.invoiceNo} · ${s.items.length} item(s)`, detail: `Total ${formatCurrency(s.totalAmount)} · ${s.paymentMode}`, status: s.paymentStatus })
    );
    pInvs.forEach((i) =>
      items.push({ date: i.date, kind: 'Billing', title: `${i.invoiceNo} · ${i.category}`, detail: `Total ${formatCurrency(i.totalAmount)} · Due ${formatCurrency(i.balanceDue)}`, status: i.paymentStatus })
    );
    pAdms.forEach((ad) =>
      items.push({ date: ad.admissionDate, kind: 'Admission', title: `${ad.admissionNo} · ${ad.wardName || ''} Bed ${ad.bedNo}`, detail: ad.diagnosis || '', status: ad.status })
    );
    pDocs.forEach((d) =>
      items.push({ date: d.uploadedDate, kind: 'Document', title: d.fileName, detail: `${d.category} · Uploaded by ${d.uploadedBy}` })
    );
    return items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [pApts, pCons, pRx, pLabs, pSales, pInvs, pAdms, pDocs]);

  const handlePreviewDoc = async (docItem: HospitalDocument) => {
    const blob = await getFileBlob(docItem.storageRef || docItem.id);
    if (!blob) {
      setPreviewDoc({ name: docItem.fileName, url: '', type: docItem.fileType });
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewDoc({ name: docItem.fileName, url, type: docItem.fileType });
  };

  const handleDownloadDoc = async (docItem: HospitalDocument) => {
    const blob = await getFileBlob(docItem.storageRef || docItem.id);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docItem.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer">
          <ArrowLeft className="w-4 h-4" />
          Back to Patients
        </button>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => onBookAppointment(patient)} className={btnSecondaryCls}>
            <CalendarPlus className="w-4 h-4" />
            Book Appointment
          </button>
          <button onClick={() => onOrderLab(patient)} className={btnSecondaryCls}>
            <FlaskConical className="w-4 h-4" />
            Order Lab Test
          </button>
          <button onClick={() => onNewPrescription(patient)} className={btnPrimaryCls}>
            <FilePlus2 className="w-4 h-4" />
            Write Prescription
          </button>
        </div>
      </div>

      {/* Unified Patient Header Card */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center text-lg font-semibold shrink-0">
            {patient.fullName
              .split(' ')
              .map((s) => s[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-semibold text-[#0F172A] tracking-tight">{patient.fullName}</h2>
              <StatusText status={patient.status} />
            </div>
            <p className="text-xs text-[#64748B] mt-1 font-mono tabular-nums">
              {patient.age ?? '-'} yrs · {patient.gender} · Blood {patient.bloodGroup || '-'}
            </p>
            <p className="text-xs text-[#475569] mt-1">
              {patient.phone} {patient.email ? `· ${patient.email}` : ''} {patient.city ? `· ${patient.city}` : ''}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span>
                <span className="text-[#64748B]">Diagnosis: </span>
                <span className="font-semibold text-[#0F172A]">
                  {diagnosisSummary.latest || 'Not recorded'}
                </span>
              </span>
              {canSeeFinance && (
                <span>
                  <span className="text-[#64748B]">Dues: </span>
                  <span className={`font-mono font-semibold tabular-nums ${totalDues > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                    {formatCurrency(totalDues)}
                  </span>
                </span>
              )}
            </div>
            {patient.allergies && patient.allergies.toLowerCase() !== 'none' && patient.allergies.toLowerCase() !== 'no known allergies' && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                <ShieldAlert className="w-3.5 h-3.5" />
                Allergies: {patient.allergies}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-5 shrink-0">
          <div className="text-right hidden sm:block">
            <div className="text-xs text-[#64748B]">Appointments · Rx · Labs</div>
            <div className="text-sm font-mono font-semibold text-[#0F172A] tabular-nums mt-0.5">
              {pApts.length} · {pRx.length} · {pLabs.length}
            </div>
            {canSeeFinance && (
              <div className={`text-xs font-mono mt-1 tabular-nums ${totalDues > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D]'}`}>
                Dues: {formatCurrency(totalDues)}
              </div>
            )}
          </div>
          <div className="p-2 bg-white border border-[#E2E8F0] rounded-lg">
            <QRCodeSVG value={`SLH:${patient.id}:${patient.fullName}`} size={64} />
          </div>
        </div>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#E2E8F0]">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              tab === t.key
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'info' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#0F172A] mb-3">Personal & Contact Details</h3>
            <InfoRow label="Full Name" value={patient.fullName} />
            <InfoRow label="Date of Birth / Age" value={`${patient.dob || '-'} (${patient.age ?? '-'} yrs)`} />
            <InfoRow label="Mobile / WhatsApp" value={`${patient.phone}${patient.whatsapp ? ` · WA: ${patient.whatsapp}` : ''}`} />
            <InfoRow label="Alternate Phone" value={patient.altPhone || '-'} />
            <InfoRow label="Address" value={[patient.address, patient.city, patient.state, patient.pinCode].filter(Boolean).join(', ') || '-'} />
            <InfoRow label="Emergency Contact" value={patient.emergencyContact || '-'} />
            <InfoRow label="Guardian Name" value={patient.guardianName || '-'} />
            <InfoRow label="Registration Date" value={patient.registrationDate || '-'} mono />
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#0F172A] mb-3">Clinical, Diagnosis & Dues</h3>
            <InfoRow
              label="Latest Diagnosis"
              value={diagnosisSummary.all.length > 0 ? diagnosisSummary.all.join(' · ') : 'Not recorded'}
            />
            {canSeeFinance && (
              <InfoRow
                label="Total Dues"
                value={
                  totalDues > 0
                    ? `${formatCurrency(totalDues)} (${[
                        duesBreakdown.invoiceDues > 0 ? `Bills ${formatCurrency(duesBreakdown.invoiceDues)}` : '',
                        duesBreakdown.pharmacyDues > 0 ? `Pharmacy ${formatCurrency(duesBreakdown.pharmacyDues)}` : '',
                        duesBreakdown.labDues > 0 ? `Lab ${formatCurrency(duesBreakdown.labDues)}` : '',
                        duesBreakdown.apptDues > 0 ? `Visit ${formatCurrency(duesBreakdown.apptDues)}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')})`
                    : formatCurrency(0)
                }
                mono
                danger={totalDues > 0}
              />
            )}
            <InfoRow label="Category" value={patient.category || 'General'} />
            <InfoRow label="Blood Group" value={patient.bloodGroup || '-'} />
            <InfoRow label="Known Allergies" value={patient.allergies || 'None recorded'} danger={Boolean(patient.allergies && patient.allergies.toLowerCase() !== 'none')} />
            <InfoRow label="Existing Conditions" value={patient.existingConditions || 'None recorded'} />
            <InfoRow label="Medical History" value={patient.medicalHistory || 'No prior history recorded'} />
            <InfoRow label="Insurance Provider" value={patient.insuranceProvider || 'Self-pay'} />
            <InfoRow label="Policy Number" value={patient.insurancePolicyNo || '-'} mono />
          </div>
        </div>
      )}

      {tab === 'appointments' && (
        <TableCard headers={['Appt No', 'Token', 'Doctor', 'Date & Slot', 'Type', 'Fee', 'Status']} empty={pApts.length === 0} emptyText="No appointments found for this patient.">
          {pApts.map((a) => (
            <tr key={a.id} className="border-b border-[#F1F5F9] last:border-b-0">
              <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{a.appointmentNo}</td>
              <td className="py-2.5 px-4 font-mono text-xs tabular-nums">#{a.tokenNo}</td>
              <td className="py-2.5 px-4 text-xs font-medium text-[#0F172A]">{a.doctorName}</td>
              <td className="py-2.5 px-4 font-mono text-xs text-[#475569] tabular-nums">{a.date} · {a.timeSlot}</td>
              <td className="py-2.5 px-4 text-xs text-[#475569]">{a.visitType || 'OPD'}</td>
              <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{canSeeFinance ? formatCurrency(a.fee) : '-'}</td>
              <td className="py-2.5 px-4"><StatusText status={a.status} /></td>
            </tr>
          ))}
        </TableCard>
      )}

      {tab === 'consultations' && (
        <div className="space-y-3">
          {pCons.length === 0 ? (
            <SimpleEmpty text="No OPD consultation notes recorded yet." />
          ) : (
            pCons.map((c) => (
              <div key={c.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div>
                    <h4 className="text-sm font-semibold text-[#0F172A]">{c.doctorName}</h4>
                    <p className="text-xs text-[#64748B] font-mono tabular-nums">{c.date}</p>
                  </div>
                  {c.followUpDate && <span className="text-xs text-[#0F766E] font-medium">Follow-up: {c.followUpDate}</span>}
                </div>
                {c.vitals && (
                  <p className="text-xs font-mono text-[#475569] mb-3 pb-3 border-b border-[#F1F5F9] tabular-nums">
                    BP {c.vitals.bp || '-'} · Pulse {c.vitals.pulse || '-'} · Temp {c.vitals.temp || '-'} · SpO2 {c.vitals.spo2 || '-'} · Wt {c.vitals.weight || '-'}
                  </p>
                )}
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div><span className="font-semibold text-[#475569]">Symptoms:</span> <span className="text-[#0F172A]">{c.symptoms}</span></div>
                  <div><span className="font-semibold text-[#475569]">Diagnosis:</span> <span className="text-[#0F172A]">{c.diagnosis}</span></div>
                  {c.clinicalNotes && <div><span className="font-semibold text-[#475569]">Notes:</span> <span className="text-[#0F172A]">{c.clinicalNotes}</span></div>}
                  {c.treatmentPlan && <div><span className="font-semibold text-[#475569]">Plan:</span> <span className="text-[#0F172A]">{c.treatmentPlan}</span></div>}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'prescriptions' && (
        <div className="space-y-3">
          {pRx.length === 0 ? (
            <SimpleEmpty text="No prescriptions recorded yet." />
          ) : (
            pRx.map((rx) => (
              <div key={rx.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div>
                    <h4 className="text-sm font-semibold text-[#0F172A] font-mono tabular-nums">{rx.rxNumber} · {rx.doctorName}</h4>
                    <p className="text-xs text-[#64748B]">{rx.date} · {rx.diagnosis}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => downloadPrescriptionPdf(rx, patient)} className={btnGhostCls}>
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                    <button onClick={() => { downloadPrescriptionPdf(rx, patient); window.print(); }} className={btnGhostCls}>
                      <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                  </div>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-left text-[#64748B]">
                      <th className="py-1.5 font-medium">Medicine</th>
                      <th className="py-1.5 font-medium">Dosage</th>
                      <th className="py-1.5 font-medium">Frequency</th>
                      <th className="py-1.5 font-medium">Duration</th>
                      <th className="py-1.5 font-medium">Instructions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rx.medicines.map((m, idx) => (
                      <tr key={idx} className="border-b border-[#F1F5F9] last:border-b-0">
                        <td className="py-2 font-medium text-[#0F172A]">{m.name}</td>
                        <td className="py-2 text-[#475569]">{m.dosage}</td>
                        <td className="py-2 text-[#475569]">{m.frequency}</td>
                        <td className="py-2 text-[#475569]">{m.duration}</td>
                        <td className="py-2 text-[#64748B]">{m.foodTiming}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'pharmacy' && (
        <TableCard headers={['Invoice', 'Date', 'Items', 'Mode', 'Total', 'Status', 'Action']} empty={pSales.length === 0} emptyText="No pharmacy purchases for this patient.">
          {pSales.map((s) => (
            <tr key={s.id} className="border-b border-[#F1F5F9] last:border-b-0">
              <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{s.invoiceNo}</td>
              <td className="py-2.5 px-4 font-mono text-xs text-[#475569] tabular-nums">{s.saleDate}</td>
              <td className="py-2.5 px-4 text-xs text-[#0F172A]">{s.items.map((i) => `${i.name} (×${i.qty})`).join(', ')}</td>
              <td className="py-2.5 px-4 text-xs text-[#475569]">{s.paymentMode}</td>
              <td className="py-2.5 px-4 font-mono text-xs font-medium tabular-nums">{canSeeFinance ? formatCurrency(s.totalAmount) : '-'}</td>
              <td className="py-2.5 px-4"><StatusText status={s.paymentStatus} /></td>
              <td className="py-2.5 px-4">
                <button onClick={() => downloadPharmacySalePdf(s)} className={btnGhostCls}>
                  <Download className="w-3.5 h-3.5" /> Invoice
                </button>
              </td>
            </tr>
          ))}
        </TableCard>
      )}

      {tab === 'laboratory' && (
        <div className="space-y-4">
          {pLabs.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#64748B]">{pLabs.length} laboratory order(s) linked to {patient.fullName}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => printCombinedLabReportPdf(patient, pLabs)} className={btnSecondaryCls}>
                  <Printer className="w-3.5 h-3.5" /> Print Combined Report
                </button>
                <button onClick={() => downloadCombinedLabReportPdf(patient, pLabs)} className={btnSecondaryCls}>
                  <Download className="w-3.5 h-3.5" /> Download Combined Lab PDF
                </button>
              </div>
            </div>
          )}

          {numericLabParams.length > 0 && trendSeries.length > 0 && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h4 className="text-sm font-semibold text-[#0F172A]">Lab Parameter Trend</h4>
                  <p className="text-xs text-[#64748B]">Chronological comparison across recorded lab orders</p>
                </div>
                <select
                  value={activeTrendParam}
                  onChange={(e) => setSelectedTrendParam(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                >
                  {numericLabParams.map((nm) => (
                    <option key={nm} value={nm}>{nm}</option>
                  ))}
                </select>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendSeries} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      contentStyle={{ fontSize: '12px', borderColor: '#E2E8F0', borderRadius: '8px' }}
                      formatter={(val: unknown) => [`${val} ${trendSeries[0]?.unit || ''}`.trim(), activeTrendParam]}
                    />
                    <Line type="monotone" dataKey="value" stroke="#0F766E" strokeWidth={2} dot={{ r: 4, fill: '#0F766E' }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <TableCard headers={['Order No', 'Test', 'Doctor', 'Date', 'Sample', 'Report Status', 'Action']} empty={pLabs.length === 0} emptyText="No laboratory orders for this patient.">
            {pLabs.map((l) => (
              <tr key={l.id} className="border-b border-[#F1F5F9] last:border-b-0">
                <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{l.orderNo}</td>
                <td className="py-2.5 px-4 text-xs font-medium text-[#0F172A]">
                  {l.testName}
                  {l.hasCritical && <span className="ml-2 text-[#DC2626] font-semibold">Critical</span>}
                </td>
                <td className="py-2.5 px-4 text-xs text-[#475569]">{l.doctorName || '-'}</td>
                <td className="py-2.5 px-4 font-mono text-xs text-[#475569] tabular-nums">{l.orderedDate}</td>
                <td className="py-2.5 px-4"><StatusText status={l.sampleStatus} /></td>
                <td className="py-2.5 px-4"><StatusText status={l.reportStatus} /></td>
                <td className="py-2.5 px-4">
                  <div className="inline-flex items-center gap-1">
                    <button onClick={() => printLabReportPdf(l, patient)} className={btnGhostCls} title="Print Lab Report Directly">
                      <Printer className="w-3.5 h-3.5" /> Print
                    </button>
                    <button onClick={() => downloadLabReportPdf(l, patient)} className={btnGhostCls} title="Download Lab Report PDF">
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </TableCard>
        </div>
      )}

      {tab === 'billing' && (
        canSeeFinance ? (
          <TableCard headers={['Invoice', 'Date', 'Category', 'Total', 'Paid', 'Balance', 'Status', 'PDF']} empty={pInvs.length === 0} emptyText="No hospital invoices for this patient.">
            {pInvs.map((inv) => (
              <tr key={inv.id} className="border-b border-[#F1F5F9] last:border-b-0">
                <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{inv.invoiceNo}</td>
                <td className="py-2.5 px-4 font-mono text-xs text-[#475569] tabular-nums">{inv.date}</td>
                <td className="py-2.5 px-4 text-xs text-[#0F172A]">{inv.category}</td>
                <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{formatCurrency(inv.totalAmount)}</td>
                <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{formatCurrency(inv.paidAmount)}</td>
                <td className="py-2.5 px-4 font-mono text-xs font-medium tabular-nums">{formatCurrency(inv.balanceDue)}</td>
                <td className="py-2.5 px-4"><StatusText status={inv.paymentStatus} /></td>
                <td className="py-2.5 px-4">
                  <button onClick={() => downloadInvoicePdf(inv)} className={btnGhostCls}>
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                </td>
              </tr>
            ))}
          </TableCard>
        ) : (
          <SimpleEmpty text="Billing details are restricted to authorized finance staff." />
        )
      )}

      {tab === 'documents' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value)}
                className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                <option>Previous Medical Reports</option>
                <option>Scanned Prescriptions</option>
                <option>X-ray / MRI / CT Scans</option>
                <option>Blood Test Reports</option>
                <option>Insurance Documents</option>
                <option>Discharge Summaries</option>
                <option>Referral Letters</option>
              </select>
              <label className={btnPrimaryCls}>
                <Upload className="w-4 h-4" />
                Upload Files
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onUploadDocument(patient, e.target.files, docCategory);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
            </div>
            <span className="text-xs text-[#64748B]">Supports PDF, JPG, PNG, Word documents</span>
          </div>

          <TableCard headers={['Document Name', 'Category', 'Size', 'Uploaded', 'Actions']} empty={pDocs.length === 0} emptyText="No documents uploaded for this patient yet.">
            {pDocs.map((d) => (
              <tr key={d.id} className="border-b border-[#F1F5F9] last:border-b-0">
                <td className="py-2.5 px-4 text-xs font-medium text-[#0F172A]">{d.fileName}</td>
                <td className="py-2.5 px-4 text-xs text-[#475569]">{d.category}</td>
                <td className="py-2.5 px-4 font-mono text-xs text-[#64748B] tabular-nums">{d.fileSizeLabel || '-'}</td>
                <td className="py-2.5 px-4 text-xs text-[#64748B]">{d.uploadedDate} · {d.uploadedBy}</td>
                <td className="py-2.5 px-4 flex items-center gap-1">
                  <button onClick={() => handlePreviewDoc(d)} className={btnGhostCls}><Eye className="w-3.5 h-3.5" /> Preview</button>
                  <button onClick={() => handleDownloadDoc(d)} className={btnGhostCls}><Download className="w-3.5 h-3.5" /> Download</button>
                  {canDeleteDoc && (
                    <button onClick={() => onDeleteDocument(d)} className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded-md cursor-pointer" aria-label="Delete document">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </TableCard>
        </div>
      )}

      {tab === 'admissions' && (
        <div className="space-y-3">
          {pAdms.length === 0 ? (
            <SimpleEmpty text="No inpatient admissions recorded." />
          ) : (
            pAdms.map((ad) => (
              <div key={ad.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div>
                    <h4 className="text-sm font-semibold text-[#0F172A] font-mono tabular-nums">{ad.admissionNo} · {ad.wardName} Bed {ad.bedNo}</h4>
                    <p className="text-xs text-[#64748B]">{ad.doctorName} · Admitted {ad.admissionDate}{ad.dischargeDate ? ` · Discharged ${ad.dischargeDate}` : ''}</p>
                  </div>
                  <StatusText status={ad.status} />
                </div>
                {ad.diagnosis && <p className="text-xs text-[#0F172A] mt-2"><strong>Diagnosis:</strong> {ad.diagnosis}</p>}
                {ad.dischargeSummary && <p className="text-xs text-[#475569] mt-1"><strong>Discharge Summary:</strong> {ad.dischargeSummary}</p>}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'timeline' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          {timeline.length === 0 ? (
            <p className="text-xs text-[#64748B] text-center py-6">No patient activity recorded yet.</p>
          ) : (
            <div className="space-y-4">
              {timeline.map((ev, i) => (
                <div key={i} className="flex gap-4 pb-4 border-b border-[#F1F5F9] last:border-b-0 last:pb-0">
                  <div className="w-24 shrink-0 text-xs font-mono text-[#64748B] tabular-nums flex items-start gap-1.5">
                    <Clock className="w-3.5 h-3.5 mt-0.5 text-[#94A3B8] shrink-0" />
                    <span>{ev.date}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#0F766E]">{ev.kind}</span>
                      <span className="text-xs text-[#94A3B8]">·</span>
                      <span className="text-xs font-medium text-[#0F172A]">{ev.title}</span>
                      {ev.status && <StatusText status={ev.status} className="ml-auto" />}
                    </div>
                    {ev.detail && <p className="text-xs text-[#64748B] mt-0.5">{ev.detail}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal open={Boolean(previewDoc)} onClose={() => { if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url); setPreviewDoc(null); }} title={previewDoc?.name || 'Preview Document'} maxWidth="max-w-3xl">
        {previewDoc?.url ? (
          previewDoc.type.startsWith('image/') ? (
            <img src={previewDoc.url} alt={previewDoc.name} className="max-h-[65vh] mx-auto rounded-lg" />
          ) : (
            <iframe src={previewDoc.url} title={previewDoc.name} className="w-full h-[65vh] rounded-lg border border-[#E2E8F0]" />
          )
        ) : (
          <p className="text-sm text-[#64748B] py-8 text-center">
            Binary preview is available on the device where this file was uploaded. Sample metadata record only.
          </p>
        )}
      </Modal>
    </div>
  );
}

function InfoRow({ label, value, mono, danger }: { label: string; value: string; mono?: boolean; danger?: boolean }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1 pb-2.5 border-b border-[#F1F5F9] last:border-b-0 last:pb-0 text-xs">
      <span className="text-[#64748B] shrink-0">{label}</span>
      <span className={`sm:text-right font-medium break-words ${mono ? 'font-mono tabular-nums' : ''} ${danger ? 'text-[#B91C1C]' : 'text-[#0F172A]'}`}>
        {value}
      </span>
    </div>
  );
}

function TableCard({ headers, empty, emptyText, children }: { headers: string[]; empty: boolean; emptyText: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
              {headers.map((h) => (
                <th key={h} className="py-2.5 px-4 font-medium whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {empty ? (
              <tr><td colSpan={headers.length} className="py-10 text-center text-xs text-[#64748B]">{emptyText}</td></tr>
            ) : (
              children
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SimpleEmpty({ text }: { text: string }) {
  return <div className="bg-white border border-[#E2E8F0] rounded-xl py-10 text-center text-xs text-[#64748B]">{text}</div>;
}
