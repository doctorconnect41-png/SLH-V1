import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Search,
  MessageSquare,
  Calendar,
  Printer,
  FlaskConical,
  FileText,
  Receipt,
  Download,
  Pencil,
  X,
  Check,
  Plus,
  Trash2,
  BedDouble,
  Send,
  Users,
  CheckCircle2,
  Clock,
  CalendarCheck,
  Upload,
  Camera,
} from 'lucide-react';
import {
  Admission,
  Appointment,
  Doctor,
  HospitalDocument,
  Invoice,
  LabOrder,
  LabParameter,
  LabTest,
  Patient,
} from '../../lib/types';
import { AppointmentFilesModal } from './AppointmentFilesModal';
import { todayStr } from '../../lib/firebase';
import {
  ConsolidatedBillData,
  ConsolidatedBillLine,
  downloadConsolidatedBillPdf,
  downloadInvoicePdf,
  downloadLabReportPdf,
  printConsolidatedBillPdf,
  printInvoicePdf,
  printLabReportPdf,
  printManualPrescriptionLetterhead,
} from '../../lib/pdf';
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
import { PatientSearchPicker } from '../ui/PatientSearchPicker';
import {
  DiscountInput,
  DiscountMode,
  computeDiscountAmount,
  formatDiscountLabel,
} from '../ui/DiscountInput';
import {
  EMPTY_SPLIT,
  INITIAL_PAYMENT_STATE,
  PaymentEntryState,
  PaymentModeChoice,
  PaymentModeFields,
  resolvePaymentSummary,
} from '../ui/PaymentModeFields';

interface Props {
  appointments: Appointment[];
  patients: Patient[];
  doctors: Doctor[];
  labTests?: LabTest[];
  labOrders?: LabOrder[];
  admissions?: Admission[];
  invoices?: Invoice[];
  documents?: HospitalDocument[];
  staffName?: string;
  initialPatient?: Patient | null;
  onClearInitialPatient?: () => void;
  onCreate: (data: Omit<Appointment, 'id' | 'createdBy'>) => Promise<void>;
  onUpdateStatus: (id: string, status: Appointment['status']) => Promise<void>;
  onCreateLabOrder?: (order: Omit<LabOrder, 'id' | 'createdBy'>) => Promise<void>;
  onUpdateLabOrder?: (id: string, patch: Partial<LabOrder>) => Promise<void>;
  onCreateInvoice?: (invoice: Omit<Invoice, 'id' | 'createdBy'>) => Promise<void>;
  onUpdateAppointmentPayment?: (id: string, patch: Partial<Appointment>) => Promise<void>;
  onUpdateAppointment?: (id: string, patch: Partial<Appointment>) => Promise<void>;
  onUploadDocuments?: (
    patient: Patient,
    files: FileList | File[],
    category: string,
    description: string,
    tags: string[]
  ) => Promise<void>;
  onDeleteDocument?: (doc: HospitalDocument) => Promise<void>;
  onOpenPatient: (id: string) => void;
  canCreate: boolean;
  canEdit: boolean;
  canCreateLab?: boolean;
  canEditLab?: boolean;
  canApproveLab?: boolean;
  canCreateInvoice?: boolean;
  canUploadDocs?: boolean;
  canDeleteDocs?: boolean;
  canSeeFinance?: boolean;
}

const PROCEDURE_PRESETS = [
  'Wound Dressing',
  'Nebulization',
  'IV Fluids / Cannulation',
  'IM / IV Injection',
  'ECG',
  'Suture Removal',
];

const BED_PRESETS = [
  'Observation / Day Care Bed',
  'General Ward Bed',
  'Semi-Private Room',
  'Private Room',
  'ICU Bed',
  'Nursing Charges',
];

function paymentStateFromAppointment(a: Appointment): PaymentEntryState {
  const modeRaw = (a.paymentMode || 'Cash') as PaymentModeChoice;
  const validModes: PaymentModeChoice[] = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Split', 'Due'];
  const mode: PaymentModeChoice = validModes.includes(modeRaw) ? modeRaw : 'Cash';
  const inferredStatus =
    a.paymentStatus === 'Paid'
      ? 'Paid'
      : a.paymentStatus === 'Partial'
        ? 'Partial'
        : a.paymentStatus === 'Pending' || mode === 'Due'
          ? 'Due'
          : (a.balanceDue ?? 0) > 0 && (a.paidAmount ?? 0) > 0
            ? 'Partial'
            : (a.paidAmount ?? 0) > 0 && (a.balanceDue ?? 0) === 0
              ? 'Paid'
              : undefined;
  if (mode === 'Split' && a.splitPayments && a.splitPayments.length > 0) {
    const getAmt = (m: string) => {
      const hit = a.splitPayments!.find((s) => s.mode === m);
      return hit && hit.amount > 0 ? String(hit.amount) : '';
    };
    return {
      mode: 'Split',
      statusChoice: inferredStatus,
      received: '',
      split: {
        cash: getAmt('Cash'),
        upi: getAmt('UPI'),
        card: getAmt('Card'),
        bank: getAmt('Bank Transfer'),
      },
    };
  }
  if (mode === 'Due') {
    return { mode: 'Due', statusChoice: 'Due', received: '0', split: EMPTY_SPLIT };
  }
  return {
    mode,
    statusChoice: inferredStatus,
    received: a.paidAmount !== undefined && a.paidAmount > 0 ? String(a.paidAmount) : '',
    split: EMPTY_SPLIT,
  };
}

function nextInvoiceNo(existing: Invoice[]): string {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  let maxSeq = 0;
  existing.forEach((inv) => {
    if (inv.invoiceNo && inv.invoiceNo.startsWith(prefix)) {
      const num = parseInt(inv.invoiceNo.slice(prefix.length), 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

interface ChargeLineDraft {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
}

const isPackageItem = (t: LabTest) => t.department === 'Package' || t.category === 'Health Package';

function classifyInvoiceSection(category: string): 'OP' | 'IP' | 'Lab' {
  const c = (category || '').toLowerCase();
  if (c.includes('ip') || c.includes('ward') || c.includes('admission') || c.includes('bed')) return 'IP';
  if (c.includes('lab') || c.includes('diag') || c.includes('blood') || c.includes('test')) return 'Lab';
  return 'OP';
}

function calcStayDays(admissionDate: string, dischargeDate?: string): number {
  const start = new Date(admissionDate);
  const end = new Date(dischargeDate || todayStr());
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diff = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diff + 1);
}

function addDaysIso(baseDate: string, days: number): string {
  const parts = (baseDate || todayStr()).split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildFollowUpMessage(a: Appointment, followUpDate: string, remarks: string): string {
  const parts = [
    `Hello ${a.patientName},`,
    `Greetings from Shri Lakshmi Hospital & Diabetes Specialty Center.`,
    `Thank you for visiting ${a.doctorName} on ${a.date} (${a.appointmentNo}).`,
    followUpDate
      ? `Your follow-up visit is scheduled for ${followUpDate}.`
      : `Please schedule your follow-up visit as advised by the doctor.`,
  ];
  if (remarks.trim()) {
    parts.push(`Remarks: ${remarks.trim()}.`);
  }
  parts.push(`Please contact reception to confirm your time slot.`);
  return parts.join(' ');
}

function buildReminderMessage(a: Appointment): string {
  return `Reminder from Shri Lakshmi Hospital & Diabetes Specialty Center: Your appointment ${a.appointmentNo} (Token #${a.tokenNo}) with ${a.doctorName} is scheduled on ${a.date} at ${a.timeSlot}.`;
}

interface BillCandidate extends ConsolidatedBillLine {
  key: string;
  defaultChecked: boolean;
  note?: string;
}

export function AppointmentsView({
  appointments,
  patients,
  doctors,
  labTests = [],
  labOrders = [],
  admissions = [],
  invoices = [],
  documents = [],
  staffName = 'Staff',
  initialPatient,
  onClearInitialPatient,
  onCreate,
  onUpdateStatus,
  onCreateLabOrder,
  onUpdateLabOrder,
  onCreateInvoice,
  onUpdateAppointmentPayment,
  onUpdateAppointment,
  onUploadDocuments,
  onDeleteDocument,
  onOpenPatient,
  canCreate,
  canEdit,
  canCreateLab = false,
  canEditLab = false,
  canApproveLab = false,
  canCreateInvoice = false,
  canUploadDocs = false,
  canDeleteDocs = false,
  canSeeFinance = true,
}: Props) {
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [filterDate, setFilterDate] = useState(todayStr());
  const [filterDoc, setFilterDoc] = useState('all');
  const [statusTileFilter, setStatusTileFilter] = useState<'all' | 'completed' | 'pending' | 'followup'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(Boolean(initialPatient));

  const [patientId, setPatientId] = useState(initialPatient?.id || '');
  const [doctorId, setDoctorId] = useState(doctors[0]?.id || '');
  const [date, setDate] = useState(todayStr());
  const [timeSlot, setTimeSlot] = useState('10:00 AM');
  const [visitType, setVisitType] = useState<Appointment['visitType']>('OPD');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Blood test ordering modal
  const [orderAppt, setOrderAppt] = useState<Appointment | null>(null);
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'tests' | 'packages'>('all');
  const [priority, setPriority] = useState<LabOrder['priority']>('Routine');
  const [orderPaymentStatus, setOrderPaymentStatus] = useState<'Paid' | 'Pending'>('Pending');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [orderingLab, setOrderingLab] = useState(false);

  // Linked lab reports modal + inline report editor modal
  const [reportsAppt, setReportsAppt] = useState<Appointment | null>(null);
  const [editReportOrder, setEditReportOrder] = useState<LabOrder | null>(null);
  const [paramDraft, setParamDraft] = useState<LabParameter[]>([]);
  const [editRemarks, setEditRemarks] = useState('');
  const [editSampleStatus, setEditSampleStatus] = useState<LabOrder['sampleStatus']>('Collected');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'Paid' | 'Pending'>('Pending');
  const [savingReport, setSavingReport] = useState(false);

  // Consolidated OP/IP/Lab bill modal
  const [billAppt, setBillAppt] = useState<Appointment | null>(null);
  const [billScope, setBillScope] = useState<'visit' | 'all'>('all');
  const [billSelection, setBillSelection] = useState<Record<string, boolean>>({});
  const [billDiscountMode, setBillDiscountMode] = useState<DiscountMode>('amount');
  const [billDiscountValue, setBillDiscountValue] = useState(0);
  const [billPaymentState, setBillPaymentState] = useState<PaymentEntryState>(INITIAL_PAYMENT_STATE);
  const [savingBillPayment, setSavingBillPayment] = useState(false);

  // Procedure / Bed Charges invoice modal
  const [chargeAppt, setChargeAppt] = useState<Appointment | null>(null);
  const [chargeCategory, setChargeCategory] = useState<'Procedure Charges' | 'Admission & Bed Charges'>('Procedure Charges');
  const [chargeDate, setChargeDate] = useState(todayStr());
  const [chargeItems, setChargeItems] = useState<ChargeLineDraft[]>([{ id: '1', name: '', qty: 1, unitPrice: 0 }]);
  const [chargeDiscountMode, setChargeDiscountMode] = useState<DiscountMode>('amount');
  const [chargeDiscountValue, setChargeDiscountValue] = useState(0);
  const [chargeGstPct, setChargeGstPct] = useState(0);
  const [chargePaymentState, setChargePaymentState] = useState<PaymentEntryState>(INITIAL_PAYMENT_STATE);
  const [chargeNotes, setChargeNotes] = useState('');
  const [savingCharge, setSavingCharge] = useState(false);
  const [savedChargeInvoice, setSavedChargeInvoice] = useState<Invoice | null>(null);

  // Follow-up Date & Remarks modal
  const [followUpAppt, setFollowUpAppt] = useState<Appointment | null>(null);
  const [fuDate, setFuDate] = useState('');
  const [fuRemarks, setFuRemarks] = useState('');
  const [fuMarkDone, setFuMarkDone] = useState(false);
  const [savingFu, setSavingFu] = useState(false);

  // WhatsApp Message modal (Follow-up Msg + Reminder)
  const [msgAppt, setMsgAppt] = useState<Appointment | null>(null);
  const [msgKind, setMsgKind] = useState<'followup' | 'reminder'>('followup');
  const [msgFollowUpDate, setMsgFollowUpDate] = useState('');
  const [msgRemarks, setMsgRemarks] = useState('');
  const [msgText, setMsgText] = useState('');
  const [msgSaveDetails, setMsgSaveDetails] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);

  // Files & Camera Photo Capture modal
  const [filesAppt, setFilesAppt] = useState<Appointment | null>(null);
  const [filesInitialMode, setFilesInitialMode] = useState<'upload' | 'camera'>('upload');

  const openChargeModal = (a: Appointment, defaultCat: 'Procedure Charges' | 'Admission & Bed Charges' = 'Procedure Charges') => {
    setChargeAppt(a);
    setChargeCategory(defaultCat);
    setChargeDate(todayStr());
    setChargeItems([{ id: String(Date.now()), name: '', qty: 1, unitPrice: 0 }]);
    setChargeDiscountMode('amount');
    setChargeDiscountValue(0);
    setChargeGstPct(0);
    setChargePaymentState(INITIAL_PAYMENT_STATE);
    setChargeNotes(`Visit ${a.appointmentNo} · ${a.doctorName}`);
    setSavedChargeInvoice(null);
  };

  const chargeSubtotal = useMemo(
    () => chargeItems.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0),
    [chargeItems]
  );
  const chargeDiscount = computeDiscountAmount(chargeSubtotal, chargeDiscountMode, chargeDiscountValue);
  const chargeTaxable = Math.max(0, chargeSubtotal - chargeDiscount);
  const chargeGstAmount = Number(((chargeTaxable * (Number(chargeGstPct) || 0)) / 100).toFixed(2));
  const chargeTotal = Math.round(chargeTaxable + chargeGstAmount);
  const chargeResolved = useMemo(
    () => resolvePaymentSummary(chargeTotal, chargePaymentState),
    [chargeTotal, chargePaymentState]
  );

  const addChargePreset = (label: string) => {
    setChargeItems((prev) => {
      if (prev.length === 1 && !prev[0].name.trim()) {
        return [{ ...prev[0], name: label }];
      }
      return [...prev, { id: `${Date.now()}_${prev.length}`, name: label, qty: 1, unitPrice: 0 }];
    });
  };

  const handleSaveChargeBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chargeAppt || !onCreateInvoice) return;
    const validItems = chargeItems
      .filter((it) => it.name.trim() && Number(it.qty) > 0 && Number(it.unitPrice) >= 0)
      .map((it) => {
        const qty = Number(it.qty) || 1;
        const unitPrice = Number(it.unitPrice) || 0;
        return {
          name: it.name.trim(),
          qty,
          unitPrice,
          gstPercent: Number(chargeGstPct) || 0,
          amount: Number((qty * unitPrice).toFixed(2)),
        };
      });
    if (validItems.length === 0) return;

    const invoiceNo = nextInvoiceNo(invoices);
    const payload: Omit<Invoice, 'id' | 'createdBy'> = {
      invoiceNo,
      patientId: chargeAppt.patientId,
      patientName: chargeAppt.patientName,
      category: chargeCategory,
      items: validItems,
      subtotal: Number(chargeSubtotal.toFixed(2)),
      discount: chargeDiscount,
      ...(chargeDiscount > 0 ? { discountType: chargeDiscountMode, discountValue: chargeDiscountValue } : {}),
      gstAmount: chargeGstAmount,
      depositApplied: 0,
      totalAmount: chargeTotal,
      paidAmount: chargeResolved.paidNow,
      balanceDue: chargeResolved.dueAfter,
      paymentMode: chargeResolved.paymentModeLabel,
      ...(chargeResolved.splitPayments.length > 0 ? { splitPayments: chargeResolved.splitPayments } : {}),
      paymentStatus: chargeResolved.paymentStatus,
      paymentHistory: chargeResolved.buildHistory(chargeDate, staffName, 'Initial'),
      cashierName: staffName,
      notes: chargeNotes.trim() || undefined,
      date: chargeDate,
    };

    setSavingCharge(true);
    try {
      await onCreateInvoice(payload);
      setSavedChargeInvoice({ ...payload, id: invoiceNo, createdBy: staffName });
    } finally {
      setSavingCharge(false);
    }
  };

  useEffect(() => {
    if (initialPatient) {
      setPatientId(initialPatient.id);
      setDoctorId((prev) => prev || doctors[0]?.id || '');
      setModalOpen(true);
    }
  }, [initialPatient, doctors]);

  const patientById = useMemo(() => {
    const map = new Map<string, Patient>();
    patients.forEach((p) => map.set(p.id, p));
    return map;
  }, [patients]);

  const activeCatalog = useMemo(() => labTests.filter((t) => t.status === 'Active'), [labTests]);

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return activeCatalog
      .filter((t) => {
        const isPkg = isPackageItem(t);
        if (catalogFilter === 'tests' && isPkg) return false;
        if (catalogFilter === 'packages' && !isPkg) return false;
        if (q) {
          const hay = `${t.testCode || ''} ${t.name || ''} ${t.category || ''} ${t.sampleType || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [activeCatalog, catalogQuery, catalogFilter]);

  const selectedCatalogItems = useMemo(
    () => selectedTestIds.map((id) => labTests.find((t) => t.id === id)).filter((t): t is LabTest => Boolean(t)),
    [selectedTestIds, labTests]
  );

  const selectedOrderTotal = useMemo(
    () => selectedCatalogItems.reduce((sum, t) => sum + (Number(t.price) || 0), 0),
    [selectedCatalogItems]
  );

  const ordersForAppointment = (a: Appointment) =>
    labOrders.filter(
      (o) =>
        o.reportStatus !== 'Cancelled' &&
        (o.appointmentId === a.id || (o.patientId === a.patientId && o.orderedDate === a.date))
    );

  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const base = new Date(filterDate);
    return appointments
      .filter((a) => {
        if (filterDoc !== 'all' && a.doctorId !== filterDoc) return false;
        if (q) {
          const pat = patientById.get(a.patientId);
          const phoneMatch =
            (pat?.phone && pat.phone.toLowerCase().includes(q)) ||
            (qDigits.length >= 3 && pat?.phone && pat.phone.replace(/\D/g, '').includes(qDigits)) ||
            (qDigits.length >= 3 && pat?.whatsapp && pat.whatsapp.replace(/\D/g, '').includes(qDigits));
          if (
            !a.patientName.toLowerCase().includes(q) &&
            !a.appointmentNo.toLowerCase().includes(q) &&
            !a.doctorName.toLowerCase().includes(q) &&
            !phoneMatch
          ) {
            return false;
          }
        }
        if (viewMode === 'daily') return a.date === filterDate;
        const ad = new Date(a.date);
        const diffDays = (ad.getTime() - base.getTime()) / (1000 * 60 * 60 * 24);
        if (viewMode === 'weekly') return diffDays >= -1 && diffDays <= 7;
        return ad.getMonth() === base.getMonth() && ad.getFullYear() === base.getFullYear();
      })
      .sort((a, b) => (a.date === b.date ? a.tokenNo - b.tokenNo : a.date.localeCompare(b.date)));
  }, [appointments, filterDate, filterDoc, search, viewMode, patientById]);

  const tileCounts = useMemo(() => {
    let completed = 0;
    let pending = 0;
    let followUp = 0;
    for (const a of baseFiltered) {
      if (a.status === 'Completed') completed += 1;
      else pending += 1;
      if (a.followUpDate) followUp += 1;
    }
    return {
      total: baseFiltered.length,
      completed,
      pending,
      followUp,
    };
  }, [baseFiltered]);

  const filtered = useMemo(() => {
    if (statusTileFilter === 'all') return baseFiltered;
    if (statusTileFilter === 'completed') return baseFiltered.filter((a) => a.status === 'Completed');
    if (statusTileFilter === 'pending') return baseFiltered.filter((a) => a.status !== 'Completed');
    return baseFiltered.filter((a) => Boolean(a.followUpDate));
  }, [baseFiltered, statusTileFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const pat = patients.find((p) => p.id === patientId);
    const doc = doctors.find((d) => d.id === doctorId);
    if (!pat || !doc) return;
    setSaving(true);
    try {
      const sameDayCount = appointments.filter((a) => a.date === date).length;
      await onCreate({
        appointmentNo: `APT-${String(appointments.length + 1).padStart(3, '0')}`,
        tokenNo: sameDayCount + 1,
        patientId: pat.id,
        patientName: pat.fullName,
        patientCode: pat.patientCode,
        doctorId: doc.id,
        doctorName: doc.name,
        department: doc.department,
        date,
        timeSlot,
        visitType,
        status: visitType === 'Walk-in' ? 'Waiting' : 'Booked',
        fee: doc.fee,
        notes,
      });
      setModalOpen(false);
      setPatientId('');
      setNotes('');
      onClearInitialPatient?.();
    } finally {
      setSaving(false);
    }
  };

  const openOrderLabModal = (a: Appointment) => {
    setOrderAppt(a);
    setSelectedTestIds([]);
    setCatalogQuery('');
    setCatalogFilter('all');
    setPriority('Routine');
    setOrderPaymentStatus('Pending');
    setClinicalNotes('');
  };

  const toggleTestSelection = (id: string) => {
    setSelectedTestIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleOrderBloodTests = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderAppt || !onCreateLabOrder || selectedCatalogItems.length === 0) return;
    setOrderingLab(true);
    try {
      const year = new Date().getFullYear();
      const maxSeq = labOrders.reduce((max, o) => {
        const parts = (o.orderNo || '').split('-');
        const n = Number(parts[parts.length - 1]);
        return Number.isFinite(n) && n > max ? n : max;
      }, labOrders.length);
      const orderNo = `LO-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
      const sampleBarcode = `SB-${Date.now().toString().slice(-6)}`;
      const combinedTestName = selectedCatalogItems
        .map((t) => t.name)
        .join(' + ')
        .slice(0, 395);
      const uniqCategories = Array.from(new Set(selectedCatalogItems.map((t) => t.category).filter(Boolean)));
      const uniqSamples = Array.from(new Set(selectedCatalogItems.map((t) => t.sampleType).filter(Boolean)));
      const combinedParams: LabParameter[] = [];
      for (const t of selectedCatalogItems) {
        const tParams = t.parameters && t.parameters.length > 0
          ? t.parameters
          : [{ name: 'Result', unit: '', refRange: '-', inputType: 'text' as const }];
        for (const p of tParams) {
          if (combinedParams.length >= 120) break;
          combinedParams.push({
            name: p.name,
            unit: p.unit || '',
            refRange: p.refRange || '',
            value: '',
            flag: 'Normal',
            ...(p.inputType ? { inputType: p.inputType } : {}),
            ...(selectedCatalogItems.length > 1 ? { section: t.name } : {}),
          });
        }
      }

      await onCreateLabOrder({
        orderNo,
        patientId: orderAppt.patientId,
        patientName: orderAppt.patientName,
        doctorId: orderAppt.doctorId,
        doctorName: orderAppt.doctorName,
        appointmentId: orderAppt.id,
        testId: selectedCatalogItems.length === 1 ? selectedCatalogItems[0].id : '',
        testName: combinedTestName,
        category: (uniqCategories.join(', ') || 'Diagnostics').slice(0, 118),
        sampleType: (uniqSamples.join(', ') || 'Serum').slice(0, 118),
        sampleBarcode,
        priority,
        clinicalNotes: clinicalNotes.trim() || undefined,
        sampleStatus: 'Pending Collection',
        reportStatus: 'Pending',
        parameters: combinedParams,
        hasCritical: false,
        price: selectedOrderTotal,
        paymentStatus: orderPaymentStatus,
        orderedDate: orderAppt.date || todayStr(),
      });
      setOrderAppt(null);
      setSelectedTestIds([]);
    } finally {
      setOrderingLab(false);
    }
  };

  const openReportEditor = (order: LabOrder) => {
    const master = labTests.find((t) => t.id === order.testId);
    const params =
      order.parameters && order.parameters.length > 0
        ? order.parameters.map((p) => ({ ...p }))
        : (master?.parameters || [{ name: 'Result', unit: '', refRange: '', value: '' }]).map((p) => ({ ...p }));
    setParamDraft(params);
    setEditRemarks(order.remarks || '');
    setEditSampleStatus(order.sampleStatus);
    setEditPaymentStatus(order.paymentStatus || 'Pending');
    setEditReportOrder(order);
  };

  const handleSaveReport = async (status: LabOrder['reportStatus']) => {
    if (!editReportOrder || !onUpdateLabOrder) return;
    setSavingReport(true);
    try {
      const cleanParams = paramDraft
        .filter((p) => p.name.trim())
        .slice(0, 120)
        .map((p) => ({
          name: p.name.trim(),
          unit: (p.unit || '').trim(),
          refRange: (p.refRange || '').trim(),
          value: (p.value || '').trim(),
          flag: p.flag || 'Normal',
          ...(p.inputType ? { inputType: p.inputType } : {}),
          ...(p.section ? { section: p.section } : {}),
        }));
      await onUpdateLabOrder(editReportOrder.id, {
        parameters: cleanParams,
        hasCritical: cleanParams.some((p) => p.flag === 'Critical'),
        remarks: editRemarks.trim(),
        sampleStatus: editSampleStatus,
        paymentStatus: editPaymentStatus,
        ...(editSampleStatus !== 'Pending Collection'
          ? { collectionDate: editReportOrder.collectionDate || todayStr(), collectedBy: editReportOrder.collectedBy || staffName }
          : {}),
        technicianName: staffName,
        reportStatus: status,
        ...(status === 'Verified' || status === 'Approved' || status === 'Released'
          ? { verifiedBy: staffName }
          : {}),
      });
      setEditReportOrder(null);
    } finally {
      setSavingReport(false);
    }
  };

  const buildBillCandidates = (appt: Appointment, scope: 'visit' | 'all'): BillCandidate[] => {
    const out: BillCandidate[] = [];
    const patInvs = invoices.filter(
      (inv) =>
        inv.patientId === appt.patientId &&
        inv.paymentStatus !== 'Cancelled' &&
        inv.paymentStatus !== 'Refunded' &&
        (scope === 'all' || inv.date === appt.date)
    );
    const hasOpInvoiceOnDate = (dt: string) =>
      invoices.some(
        (inv) =>
          inv.patientId === appt.patientId &&
          inv.date === dt &&
          inv.paymentStatus !== 'Cancelled' &&
          classifyInvoiceSection(inv.category) === 'OP'
      );

    // 1. Existing invoices (OP / IP / Lab)
    patInvs.forEach((inv) => {
      const sec = classifyInvoiceSection(inv.category);
      out.push({
        key: `inv:${inv.id}`,
        section: sec,
        date: inv.date,
        refNo: inv.invoiceNo,
        description: `${inv.category} Invoice (${inv.paymentStatus})`,
        amount: Number(inv.totalAmount) || 0,
        paid: Number(inv.paidAmount) || 0,
        defaultChecked: true,
      });
    });

    // 2. OP Consultation Fees (default unchecked if an OP invoice already exists on the same date)
    const patAppts = appointments.filter(
      (a) =>
        a.patientId === appt.patientId &&
        a.status !== 'Cancelled' &&
        a.status !== 'No Show' &&
        (scope === 'all' || a.id === appt.id || a.date === appt.date)
    );
    patAppts.forEach((a) => {
      const covered = hasOpInvoiceOnDate(a.date);
      out.push({
        key: `op:${a.id}`,
        section: 'OP',
        date: a.date,
        refNo: a.appointmentNo,
        description: `OP Consultation · ${a.doctorName} (${a.visitType || 'OPD'})`,
        amount: Number(a.fee) || 0,
        paid: 0,
        defaultChecked: !covered,
        note: covered ? 'OP invoice exists on this date (unchecked to avoid double billing)' : undefined,
      });
    });

    // 3. IP Admissions & Ward Charges
    const patAdms = admissions.filter(
      (adm) =>
        adm.patientId === appt.patientId &&
        (scope === 'all' || adm.admissionDate === appt.date || adm.status === 'Admitted')
    );
    patAdms.forEach((adm) => {
      const days = calcStayDays(adm.admissionDate, adm.dischargeDate);
      const daily = Number(adm.dailyCharges) || 0;
      const deposit = Number(adm.depositAmount) || 0;
      const amount = daily * days;
      const covered = patInvs.some((inv) => classifyInvoiceSection(inv.category) === 'IP' && inv.date >= adm.admissionDate);
      out.push({
        key: `ip:${adm.id}`,
        section: 'IP',
        date: adm.admissionDate,
        refNo: adm.admissionNo,
        description: `IP Stay · ${adm.wardName || 'Ward'} Bed ${adm.bedNo} (${days} day${days > 1 ? 's' : ''} × ${formatCurrency(daily)})`,
        amount,
        paid: deposit,
        defaultChecked: !covered,
        note: covered ? 'IP invoice exists (unchecked to avoid double billing)' : deposit > 0 ? `Includes deposit ${formatCurrency(deposit)}` : undefined,
      });
    });

    // 4. Lab Orders (Blood Tests / Packages)
    const patLabs = labOrders.filter(
      (o) =>
        o.patientId === appt.patientId &&
        o.reportStatus !== 'Cancelled' &&
        (scope === 'all' || o.appointmentId === appt.id || o.orderedDate === appt.date)
    );
    patLabs.forEach((o) => {
      const labAmt = Number(o.price) || 0;
      const covered = patInvs.some((inv) => classifyInvoiceSection(inv.category) === 'Lab' && inv.date === o.orderedDate);
      out.push({
        key: `lab:${o.id}`,
        section: 'Lab',
        date: o.orderedDate,
        refNo: o.orderNo,
        description: `Lab: ${o.testName}`,
        amount: labAmt,
        paid: o.paymentStatus === 'Paid' ? labAmt : 0,
        defaultChecked: !covered,
        note: covered ? 'Lab invoice exists on this date (unchecked to avoid double billing)' : undefined,
      });
    });

    return out;
  };

  const billCandidates = useMemo(() => {
    if (!billAppt) return [];
    return buildBillCandidates(billAppt, billScope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billAppt, billScope, appointments, admissions, labOrders, invoices]);

  const openConsolidatedBillModal = (a: Appointment, scope: 'visit' | 'all' = 'all') => {
    setBillAppt(a);
    setBillScope(scope);
    const items = buildBillCandidates(a, scope);
    const nextSel: Record<string, boolean> = {};
    items.forEach((it) => {
      nextSel[it.key] = it.defaultChecked;
    });
    setBillSelection(nextSel);
    setBillDiscountMode(a.discountType || 'amount');
    setBillDiscountValue(a.discountValue ?? a.discount ?? 0);
    setBillPaymentState(paymentStateFromAppointment(a));
  };

  const switchBillScope = (scope: 'visit' | 'all') => {
    setBillScope(scope);
    if (!billAppt) return;
    const items = buildBillCandidates(billAppt, scope);
    const nextSel: Record<string, boolean> = {};
    items.forEach((it) => {
      nextSel[it.key] = it.defaultChecked;
    });
    setBillSelection(nextSel);
  };

  const billSubtotal = useMemo(
    () => billCandidates.filter((c) => billSelection[c.key]).reduce((s, c) => s + c.amount, 0),
    [billCandidates, billSelection]
  );
  const billDiscountAmt = computeDiscountAmount(billSubtotal, billDiscountMode, billDiscountValue);
  const billNetTotal = Math.max(0, Number((billSubtotal - billDiscountAmt).toFixed(2)));
  const billAlreadyPaid = useMemo(
    () => billCandidates.filter((c) => billSelection[c.key]).reduce((s, c) => s + c.paid, 0),
    [billCandidates, billSelection]
  );
  const billPayableNow = Math.max(0, Number((billNetTotal - billAlreadyPaid).toFixed(2)));
  const billResolved = useMemo(
    () => resolvePaymentSummary(billPayableNow, billPaymentState),
    [billPayableNow, billPaymentState]
  );

  const consolidatedBillData: ConsolidatedBillData | null = useMemo(() => {
    if (!billAppt) return null;
    const pat = patientById.get(billAppt.patientId);
    const chosen = billCandidates.filter((c) => billSelection[c.key]);
    return {
      patientName: billAppt.patientName,
      patientCode: pat?.patientCode || billAppt.patientCode,
      uhid: pat?.uhid,
      phone: pat?.phone,
      doctorName: billAppt.doctorName,
      scopeLabel: billScope === 'visit' ? `Visit Date: ${billAppt.date}` : 'All OP / IP / Lab Records',
      billDate: todayStr(),
      lines: chosen.map(({ section, date: dt, refNo, description, amount, paid }) => ({
        section,
        date: dt,
        refNo,
        description,
        amount,
        paid,
      })),
      subtotal: billSubtotal,
      discount: billDiscountAmt,
      discountLabel: formatDiscountLabel(billDiscountMode, billDiscountValue) || undefined,
      totalAmount: billNetTotal,
      totalPaid: billAlreadyPaid,
      amountReceived: billResolved.paidNow,
      paymentMode: billResolved.paymentModeLabel,
      splitPayments: billResolved.splitPayments.length > 0 ? billResolved.splitPayments : undefined,
      balanceDue: billResolved.dueAfter,
    };
  }, [
    billAppt,
    billCandidates,
    billSelection,
    billScope,
    patientById,
    billSubtotal,
    billDiscountAmt,
    billDiscountMode,
    billDiscountValue,
    billNetTotal,
    billAlreadyPaid,
    billResolved,
  ]);

  const handleSaveBillPayment = async () => {
    if (!billAppt || !onUpdateAppointmentPayment) return;
    setSavingBillPayment(true);
    try {
      await onUpdateAppointmentPayment(billAppt.id, {
        discount: billDiscountAmt,
        discountType: billDiscountMode,
        discountValue: billDiscountValue,
        paidAmount: billResolved.paidNow,
        balanceDue: billResolved.dueAfter,
        paymentMode: billResolved.paymentModeLabel,
        paymentStatus: billResolved.paymentStatus,
        splitPayments: billResolved.splitPayments,
      });
    } finally {
      setSavingBillPayment(false);
    }
  };

  const persistAppointmentPatch = async (id: string, patch: Partial<Appointment>) => {
    if (onUpdateAppointment) {
      await onUpdateAppointment(id, patch);
    } else if (onUpdateAppointmentPayment) {
      await onUpdateAppointmentPayment(id, patch);
    }
  };

  const openFollowUpModal = (a: Appointment) => {
    setFollowUpAppt(a);
    setFuDate(a.followUpDate || '');
    setFuRemarks(a.remarks || '');
    setFuMarkDone(a.status === 'Completed');
  };

  const openMessageModal = (a: Appointment, forcedKind?: 'followup' | 'reminder', overrideDate?: string, overrideRemarks?: string) => {
    const fuD = overrideDate !== undefined ? overrideDate : a.followUpDate || '';
    const rem = overrideRemarks !== undefined ? overrideRemarks : a.remarks || '';
    const defaultKind: 'followup' | 'reminder' =
      forcedKind || (fuD || rem || a.status === 'Completed' ? 'followup' : 'reminder');
    setMsgAppt(a);
    setMsgKind(defaultKind);
    setMsgFollowUpDate(fuD);
    setMsgRemarks(rem);
    setMsgSaveDetails(false);
    setMsgText(
      defaultKind === 'followup'
        ? buildFollowUpMessage(a, fuD, rem)
        : buildReminderMessage(a)
    );
  };

  const handleSaveFollowUp = async (alsoOpenMessage: boolean) => {
    if (!followUpAppt) return;
    setSavingFu(true);
    try {
      const cleanedRemarks = fuRemarks.trim();
      const patch: Partial<Appointment> = {
        followUpDate: fuDate || '',
        remarks: cleanedRemarks,
      };
      if (fuMarkDone && followUpAppt.status !== 'Completed') {
        patch.status = 'Completed';
      }
      await persistAppointmentPatch(followUpAppt.id, patch);
      const updatedAppt: Appointment = {
        ...followUpAppt,
        ...patch,
      };
      setFollowUpAppt(null);
      if (alsoOpenMessage) {
        openMessageModal(updatedAppt, 'followup', fuDate || '', cleanedRemarks);
      }
    } finally {
      setSavingFu(false);
    }
  };

  const handleSwitchMsgKind = (nextKind: 'followup' | 'reminder') => {
    if (!msgAppt) return;
    setMsgKind(nextKind);
    setMsgText(
      nextKind === 'followup'
        ? buildFollowUpMessage(msgAppt, msgFollowUpDate, msgRemarks)
        : buildReminderMessage(msgAppt)
    );
  };

  const handleSendWhatsAppMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgAppt || !msgText.trim()) return;
    setSendingMsg(true);
    try {
      if (msgKind === 'followup' && msgSaveDetails && canEdit) {
        await persistAppointmentPatch(msgAppt.id, {
          followUpDate: msgFollowUpDate || '',
          remarks: msgRemarks.trim(),
        });
      }
      const pat = patients.find((p) => p.id === msgAppt.patientId);
      const phone = (pat?.whatsapp || pat?.phone || '').replace(/\D/g, '');
      const encoded = encodeURIComponent(msgText.trim());
      window.open(`https://wa.me/${phone}?text=${encoded}`, '_blank', 'noopener,noreferrer');
      setMsgAppt(null);
    } finally {
      setSendingMsg(false);
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    onClearInitialPatient?.();
  };

  const activeReportOrders = useMemo(
    () => (reportsAppt ? ordersForAppointment(reportsAppt) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reportsAppt, labOrders]
  );

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Appointment Management"
        subtitle="Scheduling, token queue, blood test orders, report entry & printing, and consolidated OP/IP/Lab billing"
        actions={
          canCreate ? (
            <button
              onClick={() => {
                setPatientId(initialPatient?.id || '');
                setDoctorId(doctors[0]?.id || '');
                setModalOpen(true);
              }}
              className={btnPrimaryCls}
            >
              <CalendarPlus className="w-4 h-4" />
              Book Appointment
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusTileFilter('all')}
          className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border text-left transition-colors cursor-pointer bg-[#F0FDFA] border-[#99F6E4] hover:bg-[#CCFBF1]/70 ${
            statusTileFilter === 'all' ? 'ring-2 ring-[#0F766E]/35' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#0F766E] whitespace-nowrap">Total Appointments</div>
            <div className="text-2xl font-semibold text-[#0F172A] font-mono tabular-nums mt-0.5">{tileCounts.total}</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#0F766E] text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusTileFilter((prev) => (prev === 'completed' ? 'all' : 'completed'))}
          className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border text-left transition-colors cursor-pointer bg-[#ECFDF5] border-[#A7F3D0] hover:bg-[#D1FAE5]/70 ${
            statusTileFilter === 'completed' ? 'ring-2 ring-[#15803D]/35' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#15803D] whitespace-nowrap">Completed</div>
            <div className="text-2xl font-semibold text-[#0F172A] font-mono tabular-nums mt-0.5">{tileCounts.completed}</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#15803D] text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusTileFilter((prev) => (prev === 'pending' ? 'all' : 'pending'))}
          className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border text-left transition-colors cursor-pointer bg-[#FFFBEB] border-[#FDE68A] hover:bg-[#FEF3C7]/70 ${
            statusTileFilter === 'pending' ? 'ring-2 ring-[#D97706]/35' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#B45309] whitespace-nowrap">Pending / Active</div>
            <div className="text-2xl font-semibold text-[#0F172A] font-mono tabular-nums mt-0.5">{tileCounts.pending}</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#D97706] text-white flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusTileFilter((prev) => (prev === 'followup' ? 'all' : 'followup'))}
          className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border text-left transition-colors cursor-pointer bg-[#EFF6FF] border-[#BFDBFE] hover:bg-[#DBEAFE]/70 ${
            statusTileFilter === 'followup' ? 'ring-2 ring-[#1D4ED8]/35' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#1D4ED8] whitespace-nowrap">Follow-ups Set</div>
            <div className="text-2xl font-semibold text-[#0F172A] font-mono tabular-nums mt-0.5">{tileCounts.followUp}</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#1D4ED8] text-white flex items-center justify-center shrink-0">
            <CalendarCheck className="w-5 h-5" />
          </div>
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {(['daily', 'weekly', 'monthly'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === m ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-lg font-mono"
          />
          <select
            value={filterDoc}
            onChange={(e) => setFilterDoc(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-lg"
          >
            <option value="all">All Doctors</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          {statusTileFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusTileFilter('all')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" /> Clear filter
            </button>
          )}
        </div>
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, or APT no..." className={`${inputCls} pl-9`} />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Calendar className="w-5 h-5" />}
          title="No appointments in this view"
          description={
            statusTileFilter !== 'all'
              ? 'No appointments match the selected status filter. Clear the filter or switch date range.'
              : 'Switch date range to Weekly/Monthly or book a new OPD or walk-in appointment.'
          }
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs text-[#64748B]">
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Token</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Patient</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Doctor / Dept</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Schedule</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Type · Fee</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Status &amp; Follow-up</th>
                  <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a) => {
                  const linkedOrders = ordersForAppointment(a);
                  const docCount = onUploadDocuments
                    ? documents.filter(
                        (d) =>
                          d.patientId === a.patientId &&
                          ((d.tags || []).includes(a.appointmentNo) ||
                            (d.description || '').includes(a.appointmentNo))
                      ).length
                    : 0;
                  const actionBtnCount =
                    (canCreateLab && onCreateLabOrder ? 1 : 0) +
                    1 + // Reports
                    (canCreateInvoice && onCreateInvoice ? 1 : 0) +
                    (canSeeFinance ? 1 : 0) +
                    1 + // Letterhead
                    1 + // Msg
                    (onUploadDocuments ? 2 : 0); // Files + Photo
                  const useFourCols = actionBtnCount > 6;
                  const actionBtnBaseCls =
                    'h-7 w-full px-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors';

                  return (
                    <tr key={a.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]/80">
                      <td className="py-3 px-3 align-middle">
                        <div className="inline-flex items-center justify-center min-w-[40px] px-2 py-1 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                          #{a.tokenNo}
                        </div>
                        <div className="font-mono text-[11px] text-[#94A3B8] tabular-nums mt-1">{a.appointmentNo}</div>
                      </td>
                      <td className="py-3 px-3 align-middle">
                        <button onClick={() => onOpenPatient(a.patientId)} className="text-left font-medium text-[#0F172A] hover:text-[#0F766E] cursor-pointer">
                          {a.patientName}
                        </button>
                        <div className="text-xs text-[#64748B] truncate max-w-[145px]">{a.notes || a.patientCode || '-'}</div>
                      </td>
                      <td className="py-3 px-3 align-middle">
                        <div className="text-xs font-medium text-[#0F172A]">{a.doctorName}</div>
                        <div className="text-xs text-[#64748B]">{a.department}</div>
                      </td>
                      <td className="py-3 px-3 align-middle font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">
                        <div>{a.date}</div>
                        <div className="text-[#94A3B8]">{a.timeSlot}</div>
                      </td>
                      <td className="py-3 px-3 align-middle text-xs text-[#475569] tabular-nums whitespace-nowrap">
                        <div className="font-medium text-[#0F172A]">{a.visitType || 'OPD'} · {formatCurrency(a.fee)}</div>
                        {(a.paymentStatus || a.paymentMode || a.balanceDue !== undefined || a.paidAmount !== undefined) && (
                          <div className={`text-[11px] font-mono mt-0.5 ${
                            a.paymentStatus === 'Paid' || ((a.paidAmount ?? 0) > 0 && (a.balanceDue ?? 0) === 0)
                              ? 'text-[#15803D]'
                              : a.paymentStatus === 'Partial' || ((a.paidAmount ?? 0) > 0 && (a.balanceDue ?? 0) > 0)
                                ? 'text-[#B45309]'
                                : 'text-[#B91C1C]'
                          }`}>
                            {a.paymentStatus === 'Paid' || ((a.paidAmount ?? 0) > 0 && (a.balanceDue ?? 0) === 0)
                              ? `Paid (${a.paymentMode || 'Cash'})`
                              : a.paymentStatus === 'Partial' || ((a.paidAmount ?? 0) > 0 && (a.balanceDue ?? 0) > 0)
                                ? `Partial · Due ${formatCurrency(a.balanceDue ?? 0)}`
                                : `Due ${formatCurrency(a.balanceDue ?? a.fee)}`}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 align-middle">
                        <div className="flex flex-col items-start gap-1.5 w-[142px]">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateStatus(a.id, a.status === 'Completed' ? 'Booked' : 'Completed')
                              }
                              className={`h-7 w-full inline-flex items-center justify-start gap-1.5 px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                                a.status === 'Completed'
                                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#15803D] hover:bg-[#D1FAE5]'
                                  : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#0F766E] hover:text-[#0F766E]'
                              }`}
                              title={a.status === 'Completed' ? 'Completed (click to undo)' : 'Mark as Completed'}
                            >
                              <span
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                  a.status === 'Completed'
                                    ? 'bg-[#15803D] border-[#15803D] text-white'
                                    : 'bg-white border-[#CBD5E1]'
                                }`}
                              >
                                {a.status === 'Completed' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              {a.status === 'Completed' ? 'Completed' : 'Mark Done'}
                            </button>
                          ) : (
                            <span
                              className={`h-7 w-full inline-flex items-center justify-start gap-1.5 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                                a.status === 'Completed'
                                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#15803D]'
                                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]'
                              }`}
                            >
                              <span
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                                  a.status === 'Completed'
                                    ? 'bg-[#15803D] border-[#15803D] text-white'
                                    : 'bg-white border-[#CBD5E1]'
                                }`}
                              >
                                {a.status === 'Completed' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              {a.status === 'Completed' ? 'Completed' : 'Pending'}
                            </span>
                          )}

                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => openFollowUpModal(a)}
                              className={`h-7 w-full inline-flex items-center justify-start gap-1.5 text-[11px] font-medium px-2.5 rounded-lg border cursor-pointer transition-colors whitespace-nowrap ${
                                a.followUpDate || a.remarks
                                  ? 'bg-[#F0F9FF] border-[#BAE6FD] text-[#0369A1] hover:bg-[#E0F2FE]'
                                  : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#0284C7] hover:text-[#0369A1]'
                              }`}
                              title={
                                a.followUpDate || a.remarks
                                  ? `Follow-up: ${a.followUpDate || 'Not set'}${a.remarks ? ` · ${a.remarks}` : ''}`
                                  : 'Enter Follow-up Date & Remarks'
                              }
                            >
                              <Calendar className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{a.followUpDate ? `F/U: ${a.followUpDate}` : a.remarks ? 'Remarks' : '+ Follow-up'}</span>
                            </button>
                          ) : (a.followUpDate || a.remarks) ? (
                            <span className="h-7 w-full inline-flex items-center justify-start gap-1.5 text-[11px] font-medium px-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] text-[#0369A1] whitespace-nowrap">
                              <Calendar className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{a.followUpDate ? `F/U: ${a.followUpDate}` : 'Remarks'}</span>
                            </span>
                          ) : null}

                          {a.remarks && (
                            <div className="text-[11px] text-[#64748B] w-full truncate" title={a.remarks}>
                              {a.remarks}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-middle text-right">
                        <div className={`grid gap-1.5 ml-auto ${useFourCols ? 'grid-cols-4 w-[364px]' : 'grid-cols-3 w-[272px]'}`}>
                          {canCreateLab && onCreateLabOrder && (
                            <button
                              type="button"
                              onClick={() => openOrderLabModal(a)}
                              className={`${actionBtnBaseCls} border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9] hover:bg-[#EDE9FE]`}
                              title="Order Blood Tests / Packages"
                            >
                              <FlaskConical className="w-3 h-3 shrink-0" />
                              <span>Tests</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReportsAppt(a)}
                            className={`${actionBtnBaseCls} border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]`}
                            title="Enter & Print Lab Reports"
                          >
                            <FileText className="w-3 h-3 shrink-0" />
                            <span>Reports{linkedOrders.length > 0 ? ` (${linkedOrders.length})` : ''}</span>
                          </button>
                          {canCreateInvoice && onCreateInvoice && (
                            <button
                              type="button"
                              onClick={() => openChargeModal(a, 'Procedure Charges')}
                              className={`${actionBtnBaseCls} border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]`}
                              title="Generate Bill for Procedure or Bed Charges"
                            >
                              <BedDouble className="w-3 h-3 shrink-0" />
                              <span>Proc/Bed</span>
                            </button>
                          )}
                          {canSeeFinance && (
                            <button
                              type="button"
                              onClick={() => openConsolidatedBillModal(a, 'all')}
                              className={`${actionBtnBaseCls} border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]`}
                              title="Consolidated Bill (OP + IP + Lab)"
                            >
                              <Receipt className="w-3 h-3 shrink-0" />
                              <span>Bill</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              printManualPrescriptionLetterhead(
                                a,
                                patients.find((p) => p.id === a.patientId),
                                doctors.find((d) => d.id === a.doctorId)
                              )
                            }
                            className={`${actionBtnBaseCls} border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E] hover:bg-[#CCFBF1]`}
                            title="Print A4 Letterhead for Manual Prescription"
                          >
                            <Printer className="w-3 h-3 shrink-0" />
                            <span>Letterhead</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openMessageModal(a)}
                            className={`${actionBtnBaseCls} border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]`}
                            title="Send Follow-up or Reminder Message"
                          >
                            <MessageSquare className="w-3 h-3 shrink-0" />
                            <span>{a.followUpDate || a.status === 'Completed' ? 'F/U Msg' : 'Msg'}</span>
                          </button>
                          {onUploadDocuments && (
                            <button
                              type="button"
                              onClick={() => {
                                setFilesInitialMode('upload');
                                setFilesAppt(a);
                              }}
                              className={`${actionBtnBaseCls} border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA] hover:bg-[#E0E7FF]`}
                              title="Upload or View Files for this Appointment"
                            >
                              <Upload className="w-3 h-3 shrink-0" />
                              <span>Files{docCount > 0 ? ` (${docCount})` : ''}</span>
                            </button>
                          )}
                          {onUploadDocuments && (
                            <button
                              type="button"
                              onClick={() => {
                                setFilesInitialMode('camera');
                                setFilesAppt(a);
                              }}
                              className={`${actionBtnBaseCls} border-[#FBCFE8] bg-[#FDF2F8] text-[#BE185D] hover:bg-[#FCE7F3]`}
                              title="Capture Photo using Camera"
                            >
                              <Camera className="w-3 h-3 shrink-0" />
                              <span>Photo</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BOOK APPOINTMENT MODAL */}
      <Modal open={modalOpen} onClose={closeModal} title="Book Appointment" maxWidth="max-w-lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Patient (Search by Name or Phone Number)" required>
            <PatientSearchPicker
              patients={patients}
              value={patientId}
              onChange={setPatientId}
              autoFocus
            />
          </Field>
          <Field label="Doctor" required>
            <select required value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={inputCls}>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.department} ({formatCurrency(d.fee)})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3.5">
            <Field label="Date" required>
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Time Slot" required>
              <select value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)} className={inputCls}>
                {['09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM', '12:00 PM', '02:00 PM', '02:30 PM', '03:00 PM', '04:00 PM', '05:00 PM'].map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Visit Type">
            <select value={visitType} onChange={(e) => setVisitType(e.target.value as Appointment['visitType'])} className={inputCls}>
              <option>OPD</option>
              <option>Walk-in</option>
              <option>Follow-up</option>
              <option>Online</option>
            </select>
          </Field>
          <Field label="Appointment Notes">
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} placeholder="Reason for visit..." />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={closeModal} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={saving || !patientId || !doctorId} className={btnPrimaryCls}>{saving ? 'Booking...' : 'Confirm & Generate Token'}</button>
          </div>
        </form>
      </Modal>

      {/* ORDER BLOOD TESTS MODAL */}
      <Modal
        open={Boolean(orderAppt)}
        onClose={() => !orderingLab && setOrderAppt(null)}
        title="Order Blood Tests / Packages"
        subtitle={orderAppt ? `${orderAppt.patientName} · ${orderAppt.appointmentNo} · ${orderAppt.doctorName}` : ''}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleOrderBloodTests} className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder="Search CBP, LFT, Lipid, HbA1c, package..."
                className={`${inputCls} pl-8 py-1.5 text-xs`}
                autoFocus
              />
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-[#F1F5F9] rounded-lg text-xs">
              {(['all', 'tests', 'packages'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCatalogFilter(k)}
                  className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                    catalogFilter === k ? 'bg-white text-[#0F172A] shadow-sm font-medium' : 'text-[#64748B]'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>

          {selectedCatalogItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 p-2.5 bg-[#F0FDFA] border border-[#CCFBF1] rounded-lg">
              {selectedCatalogItems.map((t) => (
                <span key={t.id} className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-[#99F6E4] rounded text-[11px] font-medium text-[#0F766E]">
                  {t.name}
                  <button type="button" onClick={() => toggleTestSelection(t.id)} className="text-[#0F766E]/70 hover:text-[#DC2626] cursor-pointer">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <span className="ml-auto font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                Total: {formatCurrency(selectedOrderTotal)}
              </span>
            </div>
          )}

          <div className="max-h-56 overflow-y-auto border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
            {filteredCatalog.length === 0 ? (
              <div className="p-4 text-xs text-center text-[#64748B]">No active tests or packages found.</div>
            ) : (
              filteredCatalog.map((t) => {
                const checked = selectedTestIds.includes(t.id);
                return (
                  <label
                    key={t.id}
                    className={`flex items-center gap-3 px-3.5 py-2.5 cursor-pointer text-xs ${
                      checked ? 'bg-[#F0FDFA]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTestSelection(t.id)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[#0F172A] truncate">{t.name}</div>
                      <div className="text-[11px] text-[#64748B] font-mono">
                        {t.testCode} · {t.sampleType} · {(t.parameters || []).length} param(s)
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-[#0F766E] tabular-nums shrink-0">
                      {formatCurrency(t.price)}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Priority">
              <select value={priority} onChange={(e) => setPriority(e.target.value as LabOrder['priority'])} className={inputCls}>
                <option value="Routine">Routine</option>
                <option value="Urgent">Urgent</option>
                <option value="STAT">STAT</option>
              </select>
            </Field>
            <Field label="Payment Status">
              <select value={orderPaymentStatus} onChange={(e) => setOrderPaymentStatus(e.target.value as 'Paid' | 'Pending')} className={inputCls}>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
              </select>
            </Field>
          </div>
          <Field label="Clinical Notes">
            <input value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} className={inputCls} placeholder="Fasting / clinical indication..." />
          </Field>

          <div className="flex justify-between items-center pt-2 border-t border-[#E2E8F0]">
            <span className="text-xs text-[#64748B] font-mono tabular-nums">
              {selectedCatalogItems.length} selected · Combined order: {formatCurrency(selectedOrderTotal)}
            </span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setOrderAppt(null)} className={btnSecondaryCls}>Cancel</button>
              <button type="submit" disabled={orderingLab || selectedCatalogItems.length === 0} className={btnPrimaryCls}>
                {orderingLab ? 'Ordering...' : 'Create Combined Lab Order'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* LINKED LAB REPORTS LIST MODAL */}
      <Modal
        open={Boolean(reportsAppt)}
        onClose={() => setReportsAppt(null)}
        title="Blood Test Reports"
        subtitle={reportsAppt ? `${reportsAppt.patientName} · ${reportsAppt.appointmentNo} · ${reportsAppt.date}` : ''}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#64748B]">
              {activeReportOrders.length} linked blood test order(s) for this appointment
            </span>
            {canCreateLab && onCreateLabOrder && reportsAppt && (
              <button
                type="button"
                onClick={() => {
                  const target = reportsAppt;
                  setReportsAppt(null);
                  openOrderLabModal(target);
                }}
                className={btnSecondaryCls}
              >
                <FlaskConical className="w-3.5 h-3.5" /> Order Tests
              </button>
            )}
          </div>

          {activeReportOrders.length === 0 ? (
            <EmptyState
              icon={<FlaskConical className="w-5 h-5" />}
              title="No blood tests ordered yet"
              description="Use Order Tests to add blood tests or packages for this appointment."
            />
          ) : (
            <div className="border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
              {activeReportOrders.map((o) => {
                const pat = patientById.get(o.patientId);
                return (
                  <div key={o.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#0F172A]">{o.testName}</span>
                        <StatusText status={o.reportStatus} />
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] tabular-nums mt-0.5">
                        {o.orderNo} · {o.sampleBarcode || '-'} · {o.sampleStatus} · {formatCurrency(o.price)} ({o.paymentStatus || 'Pending'})
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canEditLab && onUpdateLabOrder && (!['Released', 'Cancelled'].includes(o.reportStatus) || canApproveLab) && (
                        <button onClick={() => openReportEditor(o)} className={btnSecondaryCls}>
                          <Pencil className="w-3.5 h-3.5" /> {o.reportStatus === 'Pending' ? 'Enter Report' : 'Edit Report'}
                        </button>
                      )}
                      <button onClick={() => printLabReportPdf(o, pat)} className={btnGhostCls} title="Print Report">
                        <Printer className="w-3.5 h-3.5" /> Print
                      </button>
                      <button onClick={() => downloadLabReportPdf(o, pat)} className={btnGhostCls} title="Download PDF">
                        <Download className="w-3.5 h-3.5" /> PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* ENTER / EDIT REPORT MODAL */}
      <Modal
        open={Boolean(editReportOrder)}
        onClose={() => !savingReport && setEditReportOrder(null)}
        title={`Enter Lab Report · ${editReportOrder?.orderNo || ''}`}
        subtitle={editReportOrder ? `${editReportOrder.patientName} · ${editReportOrder.testName}` : ''}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
            <Field label="Sample Status">
              <select value={editSampleStatus} onChange={(e) => setEditSampleStatus(e.target.value as LabOrder['sampleStatus'])} className={`${inputCls} py-1.5 text-xs`}>
                <option>Pending Collection</option>
                <option>Collected</option>
                <option>Accepted</option>
                <option>Rejected</option>
              </select>
            </Field>
            <Field label="Payment Status">
              <select value={editPaymentStatus} onChange={(e) => setEditPaymentStatus(e.target.value as 'Paid' | 'Pending')} className={`${inputCls} py-1.5 text-xs`}>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
              </select>
            </Field>
          </div>

          <div className="max-h-72 overflow-y-auto border border-[#E2E8F0] rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-[#64748B] sticky top-0">
                  <th className="py-2 px-3 font-medium">Parameter</th>
                  <th className="py-2 px-3 font-medium">Result</th>
                  <th className="py-2 px-3 font-medium">Unit</th>
                  <th className="py-2 px-3 font-medium">Reference Range</th>
                </tr>
              </thead>
              <tbody>
                {paramDraft.map((p, idx) => {
                  const showSection = p.section && (idx === 0 || paramDraft[idx - 1]?.section !== p.section);
                  return (
                    <React.Fragment key={idx}>
                      {showSection && (
                        <tr className="bg-[#F0FDFA] border-b border-[#CCFBF1]">
                          <td colSpan={4} className="py-1.5 px-3 font-semibold text-[#0F766E]">{p.section}</td>
                        </tr>
                      )}
                      <tr className="border-b border-[#F1F5F9] last:border-b-0">
                        <td className="py-2 px-3 font-medium text-[#0F172A]">{p.name}</td>
                        <td className="py-1.5 px-3">
                          <input
                            value={p.value || ''}
                            onChange={(e) => {
                              const next = [...paramDraft];
                              next[idx] = { ...next[idx], value: e.target.value };
                              setParamDraft(next);
                            }}
                            placeholder="Enter value"
                            className={`${inputCls} py-1 text-xs font-mono`}
                          />
                        </td>
                        <td className="py-2 px-3 font-mono text-[#64748B]">{p.unit || '-'}</td>
                        <td className="py-2 px-3 font-mono text-[#64748B]">{p.refRange || '-'}</td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Field label="Clinical Remarks">
            <textarea rows={2} value={editRemarks} onChange={(e) => setEditRemarks(e.target.value)} className={inputCls} placeholder="Interpretation or pathologist remarks..." />
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => editReportOrder && printLabReportPdf({ ...editReportOrder, parameters: paramDraft, remarks: editRemarks }, patientById.get(editReportOrder.patientId))}
              className={btnGhostCls}
            >
              <Printer className="w-3.5 h-3.5" /> Print Preview
            </button>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={savingReport} onClick={() => handleSaveReport('Draft')} className={btnSecondaryCls}>
                Save Draft
              </button>
              <button type="button" disabled={savingReport} onClick={() => handleSaveReport('Entered')} className={btnSecondaryCls}>
                Save Report
              </button>
              {canApproveLab && (
                <button type="button" disabled={savingReport} onClick={() => handleSaveReport('Released')} className={btnPrimaryCls}>
                  Verify &amp; Release
                </button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* CONSOLIDATED OP / IP / LAB BILL MODAL */}
      <Modal
        open={Boolean(billAppt)}
        onClose={() => setBillAppt(null)}
        title="Consolidated Bill (OP / IP / Lab)"
        subtitle={billAppt ? `${billAppt.patientName} · ${billAppt.patientCode || ''}` : ''}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-[#F1F5F9] rounded-lg text-xs">
              <button
                type="button"
                onClick={() => switchBillScope('all')}
                className={`px-3 py-1 rounded-md cursor-pointer ${billScope === 'all' ? 'bg-white text-[#0F172A] shadow-sm font-medium' : 'text-[#64748B]'}`}
              >
                All OP / IP / Lab
              </button>
              <button
                type="button"
                onClick={() => switchBillScope('visit')}
                className={`px-3 py-1 rounded-md cursor-pointer ${billScope === 'visit' ? 'bg-white text-[#0F172A] shadow-sm font-medium' : 'text-[#64748B]'}`}
              >
                This Visit Date ({billAppt?.date})
              </button>
            </div>
            <div className="flex items-center gap-2">
              {canCreateInvoice && onCreateInvoice && billAppt && (
                <button
                  type="button"
                  onClick={() => {
                    const target = billAppt;
                    setBillAppt(null);
                    openChargeModal(target, 'Procedure Charges');
                  }}
                  className={btnSecondaryCls}
                >
                  <Plus className="w-3.5 h-3.5" /> Procedure / Bed Bill
                </button>
              )}
              <span className="text-[11px] text-[#64748B]">Uncheck any item to exclude from the bill</span>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
            {billCandidates.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">No OP, IP, or Lab charges found for this selection.</div>
            ) : (
              billCandidates.map((c) => {
                const checked = Boolean(billSelection[c.key]);
                return (
                  <label
                    key={c.key}
                    className={`flex items-start gap-3 px-3.5 py-2.5 text-xs cursor-pointer ${checked ? 'bg-white' : 'bg-[#F8FAFC] opacity-70'}`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={checked}
                      onChange={(e) => setBillSelection((prev) => ({ ...prev, [c.key]: e.target.checked }))}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[10px] font-semibold uppercase text-[#0F766E]">{c.section}</span>
                        <span className="font-medium text-[#0F172A]">{c.description}</span>
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                        {c.date} · {c.refNo}
                        {c.note ? ` · ${c.note}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-semibold text-[#0F172A]">{formatCurrency(c.amount)}</div>
                      {c.paid > 0 && <div className="text-[10px] text-[#15803D]">Paid: {formatCurrency(c.paid)}</div>}
                    </div>
                  </label>
                );
              })
            )}
          </div>

          {consolidatedBillData && (
            <div className="space-y-3 pt-3 border-t border-[#E2E8F0]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <DiscountInput
                  label="Bill Discount"
                  subtotal={billSubtotal}
                  mode={billDiscountMode}
                  value={billDiscountValue}
                  onModeChange={setBillDiscountMode}
                  onValueChange={setBillDiscountValue}
                  compact
                />
                <div className="sm:col-span-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs font-mono tabular-nums space-y-1">
                  <div className="flex justify-between text-[#64748B]">
                    <span>Subtotal</span>
                    <span>{formatCurrency(billSubtotal)}</span>
                  </div>
                  {billDiscountAmt > 0 && (
                    <div className="flex justify-between text-[#0F766E]">
                      <span>Discount{consolidatedBillData.discountLabel ? ` (${consolidatedBillData.discountLabel})` : ''}</span>
                      <span>-{formatCurrency(billDiscountAmt)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#0F172A] font-semibold">
                    <span>Net Payable</span>
                    <span>{formatCurrency(billNetTotal)}</span>
                  </div>
                  {billAlreadyPaid > 0 && (
                    <div className="flex justify-between text-[#15803D]">
                      <span>Already Paid / Deposits</span>
                      <span>-{formatCurrency(billAlreadyPaid)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#0F766E] font-semibold pt-1 border-t border-[#E2E8F0]">
                    <span>Payable Now</span>
                    <span>{formatCurrency(billPayableNow)}</span>
                  </div>
                </div>
              </div>

              <PaymentModeFields
                totalDue={billPayableNow}
                state={billPaymentState}
                onChange={setBillPaymentState}
                amountLabel="Amount Received Now (INR)"
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9]">
                <div className="text-xs font-mono tabular-nums">
                  Received Now: <strong className="text-[#15803D]">{formatCurrency(billResolved.paidNow)}</strong>
                  {' · '}
                  <span className={billResolved.dueAfter > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#0F766E] font-semibold'}>
                    Balance Due: {formatCurrency(billResolved.dueAfter)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onUpdateAppointmentPayment && (
                    <button
                      type="button"
                      disabled={savingBillPayment || consolidatedBillData.lines.length === 0}
                      onClick={handleSaveBillPayment}
                      className={btnSecondaryCls}
                    >
                      <Check className="w-3.5 h-3.5" /> {savingBillPayment ? 'Saving...' : 'Save Payment'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={consolidatedBillData.lines.length === 0}
                    onClick={() => printConsolidatedBillPdf(consolidatedBillData)}
                    className={btnPrimaryCls}
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Bill
                  </button>
                  <button
                    type="button"
                    disabled={consolidatedBillData.lines.length === 0}
                    onClick={() => downloadConsolidatedBillPdf(consolidatedBillData)}
                    className={btnSecondaryCls}
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* GENERATE PROCEDURE / BED CHARGES BILL MODAL */}
      <Modal
        open={Boolean(chargeAppt)}
        onClose={() => setChargeAppt(null)}
        title="Generate Procedure / Bed Charges Bill"
        subtitle={chargeAppt ? `${chargeAppt.patientName} · ${chargeAppt.appointmentNo} · ${chargeAppt.doctorName}` : ''}
        maxWidth="max-w-2xl"
      >
        {savedChargeInvoice ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-4 space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#15803D]">
                <Check className="w-4 h-4" /> Bill Generated: <span className="font-mono">{savedChargeInvoice.invoiceNo}</span>
              </div>
              <div className="text-xs text-[#166534] font-mono tabular-nums">
                {savedChargeInvoice.category} · Total: {formatCurrency(savedChargeInvoice.totalAmount)} · Paid: {formatCurrency(savedChargeInvoice.paidAmount)} · Balance: {formatCurrency(savedChargeInvoice.balanceDue)} ({savedChargeInvoice.paymentStatus})
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => printInvoicePdf(savedChargeInvoice)}
                className={btnPrimaryCls}
              >
                <Printer className="w-3.5 h-3.5" /> Print Bill
              </button>
              <button
                type="button"
                onClick={() => downloadInvoicePdf(savedChargeInvoice)}
                className={btnSecondaryCls}
              >
                <Download className="w-3.5 h-3.5" /> Download PDF
              </button>
              {chargeAppt && (
                <button
                  type="button"
                  onClick={() => {
                    const target = chargeAppt;
                    setChargeAppt(null);
                    setSavedChargeInvoice(null);
                    openConsolidatedBillModal(target, 'all');
                  }}
                  className={btnSecondaryCls}
                >
                  <Receipt className="w-3.5 h-3.5" /> Consolidated Bill
                </button>
              )}
              <button
                type="button"
                onClick={() => setChargeAppt(null)}
                className={btnGhostCls}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveChargeBill} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-[#F1F5F9] rounded-lg text-xs">
                {(['Procedure Charges', 'Admission & Bed Charges'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setChargeCategory(cat)}
                    className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                      chargeCategory === cat ? 'bg-white text-[#0F172A] shadow-sm font-medium' : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {cat === 'Procedure Charges' ? 'Procedure Charges' : 'Bed / Room Charges'}
                  </button>
                ))}
              </div>
              <input
                type="date"
                value={chargeDate}
                onChange={(e) => setChargeDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg font-mono"
              />
            </div>

            <div>
              <div className="text-[11px] text-[#64748B] mb-1.5">Quick add</div>
              <div className="flex flex-wrap gap-1.5">
                {(chargeCategory === 'Procedure Charges' ? PROCEDURE_PRESETS : BED_PRESETS).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => addChargePreset(preset)}
                    className="px-2 py-1 text-[11px] rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#0F766E] hover:text-[#0F766E] cursor-pointer"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="border border-[#E2E8F0] rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="py-2 px-3 text-left font-medium">Description</th>
                    <th className="py-2 px-2 text-right font-medium w-20">{chargeCategory === 'Admission & Bed Charges' ? 'Days' : 'Qty'}</th>
                    <th className="py-2 px-2 text-right font-medium w-28">Rate (INR)</th>
                    <th className="py-2 px-2 text-right font-medium w-24">Amount</th>
                    <th className="py-2 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {chargeItems.map((it) => {
                    const amt = (Number(it.qty) || 0) * (Number(it.unitPrice) || 0);
                    return (
                      <tr key={it.id}>
                        <td className="p-2">
                          <input
                            required
                            value={it.name}
                            onChange={(e) =>
                              setChargeItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, name: e.target.value } : x)))
                            }
                            placeholder={chargeCategory === 'Procedure Charges' ? 'e.g. Wound Dressing' : 'e.g. General Ward Bed'}
                            className={inputCls}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={1}
                            step="1"
                            required
                            value={it.qty}
                            onChange={(e) =>
                              setChargeItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))
                            }
                            className={`${inputCls} text-right font-mono`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            required
                            value={it.unitPrice}
                            onChange={(e) =>
                              setChargeItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, unitPrice: Math.max(0, Number(e.target.value) || 0) } : x)))
                            }
                            className={`${inputCls} text-right font-mono`}
                          />
                        </td>
                        <td className="p-2 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                          {formatCurrency(amt)}
                        </td>
                        <td className="p-2 text-center">
                          {chargeItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setChargeItems((prev) => prev.filter((x) => x.id !== it.id))}
                              className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="px-3 py-2 bg-[#F8FAFC] border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() =>
                    setChargeItems((prev) => [...prev, { id: `${Date.now()}_${prev.length}`, name: '', qty: 1, unitPrice: 0 }])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Line Item
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
              <DiscountInput
                label="Discount"
                subtotal={chargeSubtotal}
                mode={chargeDiscountMode}
                value={chargeDiscountValue}
                onModeChange={setChargeDiscountMode}
                onValueChange={setChargeDiscountValue}
              />
              <Field label="GST %">
                <input
                  type="number"
                  min={0}
                  max={28}
                  step="any"
                  value={chargeGstPct}
                  onChange={(e) => setChargeGstPct(Math.max(0, Number(e.target.value) || 0))}
                  className={`${inputCls} font-mono`}
                />
              </Field>
            </div>

            <PaymentModeFields
              totalDue={chargeTotal}
              state={chargePaymentState}
              onChange={setChargePaymentState}
            />

            <Field label="Notes (optional)">
              <input value={chargeNotes} onChange={(e) => setChargeNotes(e.target.value)} className={inputCls} />
            </Field>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E2E8F0]">
              <div className="text-xs font-mono tabular-nums space-y-0.5">
                <div>
                  Subtotal: {formatCurrency(chargeSubtotal)}
                  {chargeGstAmount > 0 ? ` · GST: ${formatCurrency(chargeGstAmount)}` : ''}
                  {chargeDiscount > 0 ? ` · Disc: -${formatCurrency(chargeDiscount)}` : ''}
                </div>
                <div className="text-sm font-semibold text-[#0F766E]">
                  Total: {formatCurrency(chargeTotal)} · Balance Due: {formatCurrency(chargeResolved.dueAfter)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setChargeAppt(null)} className={btnSecondaryCls}>
                  Cancel
                </button>
                <button type="submit" disabled={savingCharge || chargeItems.every((i) => !i.name.trim())} className={btnPrimaryCls}>
                  {savingCharge ? 'Generating...' : 'Generate Bill'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* FOLLOW-UP DATE & REMARKS MODAL */}
      <Modal
        open={Boolean(followUpAppt)}
        onClose={() => setFollowUpAppt(null)}
        title={followUpAppt ? `Follow-up & Remarks · ${followUpAppt.patientName}` : 'Follow-up & Remarks'}
        maxWidth="max-w-lg"
      >
        {followUpAppt && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveFollowUp(false);
            }}
            className="space-y-4"
          >
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
              <div>
                <span className="font-mono font-semibold text-[#0F766E]">{followUpAppt.appointmentNo}</span>
                {' · '}
                {followUpAppt.doctorName}
              </div>
              <div className="font-mono text-[#64748B]">Visit: {followUpAppt.date}</div>
            </div>

            <div className="space-y-2">
              <Field label="Follow-up Date">
                <input
                  type="date"
                  value={fuDate}
                  onChange={(e) => setFuDate(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-1.5">
                {[3, 7, 15, 30].map((days) => {
                  const base = followUpAppt.date >= todayStr() ? followUpAppt.date : todayStr();
                  const target = addDaysIso(base, days);
                  const active = fuDate === target;
                  return (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setFuDate(target)}
                      className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#0F766E]'
                      }`}
                    >
                      +{days} Days
                    </button>
                  );
                })}
                {fuDate && (
                  <button
                    type="button"
                    onClick={() => setFuDate('')}
                    className="px-2.5 py-1 text-xs rounded-md border border-[#E2E8F0] text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                  >
                    Clear Date
                  </button>
                )}
              </div>
            </div>

            <Field label="Remarks / Doctor Advice">
              <textarea
                rows={3}
                value={fuRemarks}
                onChange={(e) => setFuRemarks(e.target.value)}
                placeholder="Enter follow-up remarks, tests to bring, dietary/medication advice..."
                className={inputCls}
              />
            </Field>

            {followUpAppt.status !== 'Completed' && (
              <label className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={fuMarkDone}
                  onChange={(e) => setFuMarkDone(e.target.checked)}
                  className="rounded border-[#CBD5E1] text-[#0F766E]"
                />
                Also mark this appointment as Completed
              </label>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
              <button type="button" onClick={() => setFollowUpAppt(null)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" disabled={savingFu} className={btnSecondaryCls}>
                {savingFu ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                disabled={savingFu}
                onClick={() => handleSaveFollowUp(true)}
                className={btnPrimaryCls}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                {savingFu ? 'Saving...' : 'Save & Send Follow-up Msg'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* WHATSAPP MESSAGE MODAL (FOLLOW-UP / REMINDER) */}
      <Modal
        open={Boolean(msgAppt)}
        onClose={() => setMsgAppt(null)}
        title={msgAppt ? `Send Message · ${msgAppt.patientName}` : 'Send Message'}
        maxWidth="max-w-lg"
      >
        {msgAppt && (() => {
          const pat = patients.find((p) => p.id === msgAppt.patientId);
          const phone = pat?.whatsapp || pat?.phone || '';
          return (
            <form onSubmit={handleSendWhatsAppMsg} className="space-y-4">
              <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-[#475569]">
                  <span className="font-mono font-semibold text-[#0F766E]">{msgAppt.appointmentNo}</span>
                  {' · '}
                  {msgAppt.doctorName}
                </div>
                <div className="font-mono text-[#0F172A]">
                  {phone ? `WhatsApp: ${phone}` : <span className="text-[#B91C1C]">No phone number on file</span>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 bg-[#F1F5F9] rounded-lg">
                <button
                  type="button"
                  onClick={() => handleSwitchMsgKind('followup')}
                  className={`py-2 px-3 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    msgKind === 'followup'
                      ? 'bg-white text-[#0F766E] shadow-sm'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Follow-up Message
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMsgKind('reminder')}
                  className={`py-2 px-3 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    msgKind === 'reminder'
                      ? 'bg-white text-[#0F766E] shadow-sm'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Appointment Reminder
                </button>
              </div>

              {msgKind === 'followup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <Field label="Follow-up Date">
                    <input
                      type="date"
                      value={msgFollowUpDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setMsgFollowUpDate(nextDate);
                        setMsgSaveDetails(true);
                        setMsgText(buildFollowUpMessage(msgAppt, nextDate, msgRemarks));
                      }}
                      className={`${inputCls} font-mono`}
                    />
                  </Field>
                  <Field label="Remarks">
                    <input
                      value={msgRemarks}
                      onChange={(e) => {
                        const nextRem = e.target.value;
                        setMsgRemarks(nextRem);
                        setMsgSaveDetails(true);
                        setMsgText(buildFollowUpMessage(msgAppt, msgFollowUpDate, nextRem));
                      }}
                      placeholder="Follow-up remarks..."
                      className={inputCls}
                    />
                  </Field>
                  {canEdit && (
                    <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#475569] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={msgSaveDetails}
                        onChange={(e) => setMsgSaveDetails(e.target.checked)}
                        className="rounded border-[#CBD5E1] text-[#0F766E]"
                      />
                      Save follow-up date & remarks to this appointment
                    </label>
                  )}
                </div>
              )}

              <Field label="Message Text">
                <textarea
                  rows={4}
                  required
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  className={inputCls}
                />
              </Field>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setMsgAppt(null)} className={btnSecondaryCls}>
                  Cancel
                </button>
                <button type="submit" disabled={sendingMsg || !msgText.trim()} className={btnPrimaryCls}>
                  <Send className="w-3.5 h-3.5" />
                  {sendingMsg ? 'Opening...' : 'Send on WhatsApp'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {onUploadDocuments && (
        <AppointmentFilesModal
          appointment={filesAppt}
          patient={filesAppt ? patientById.get(filesAppt.patientId) : undefined}
          initialMode={filesInitialMode}
          documents={documents}
          onClose={() => setFilesAppt(null)}
          onUpload={onUploadDocuments}
          onDelete={onDeleteDocument}
          canUpload={canUploadDocs}
          canDelete={canDeleteDocs}
        />
      )}
    </div>
  );
}

