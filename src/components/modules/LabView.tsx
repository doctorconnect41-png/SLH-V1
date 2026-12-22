import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FlaskConical,
  Plus,
  Download,
  CheckCircle2,
  TestTube2,
  Tag,
  Pencil,
  Trash2,
  Eye,
  Package,
  Search,
  Copy,
  ArrowUp,
  ArrowDown,
  Table2,
  X,
  Truck,
  Wallet,
  Printer,
  Upload,
  FileJson,
} from 'lucide-react';
import { Distributor, Doctor, Expense, LabOrder, LabParameter, LabTest, Patient, PharmacyPurchase } from '../../lib/types';
import {
  DistributorCard,
  DistributorBillModal,
  DistributorPaymentModal,
  DistributorHistoryModal,
  DistributorBillPayload,
  DistributorPaymentPayload,
} from './DistributorCardPanel';
import { todayStr } from '../../lib/firebase';
import { downloadLabReportPdf, downloadSampleLabelPdf, printLabReportPdf } from '../../lib/pdf';
import { evaluateLabFlag } from '../../lib/clinical';
import { PatientSearchPicker } from '../ui/PatientSearchPicker';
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
  labTests: LabTest[];
  labOrders: LabOrder[];
  patients: Patient[];
  doctors: Doctor[];
  distributors?: Distributor[];
  purchases?: PharmacyPurchase[];
  expenses?: Expense[];
  staffName: string;
  initialPatient?: Patient | null;
  onClearInitialPatient?: () => void;
  onSaveTest: (t: Partial<LabTest>, id?: string) => Promise<void>;
  onImportTests?: (items: { data: Partial<LabTest>; existingId?: string }[]) => Promise<{ added: number; updated: number }>;
  onDeleteTest: (id: string) => Promise<void>;
  onCreateOrder: (o: Omit<LabOrder, 'id' | 'createdBy'>) => Promise<void>;
  onCreateOrders?: (orders: Omit<LabOrder, 'id' | 'createdBy'>[]) => Promise<void>;
  onUpdateOrder: (id: string, patch: Partial<LabOrder>) => Promise<void>;
  onDeleteOrder: (id: string) => Promise<void>;
  onSaveDistributor?: (d: Partial<Distributor>, id?: string) => Promise<void>;
  onDeleteDistributor?: (id: string) => Promise<void>;
  onAddDistributorBill?: (payload: DistributorBillPayload) => Promise<void>;
  onAddDistributorPayment?: (payload: DistributorPaymentPayload) => Promise<void>;
  onOpenPatient: (id: string) => void;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
}

const LAB_CATEGORIES = [
  'Biochemistry',
  'Diabetes Panel',
  'Hematology',
  'Lipid Profile',
  'Thyroid',
  'Liver Function',
  'Kidney Function',
  'Urine & Stool',
  'Microbiology',
  'Serology',
  'Immunology',
  'Cardiology',
  'Health Package',
  'Other',
];

const SAMPLE_TYPES = ['Serum', 'Whole Blood (EDTA)', 'Plasma (Fluoride)', 'Urine', 'Stool', 'Swab', 'Multiple Samples', 'Other'];

const isPackageItem = (t: LabTest) => t.department === 'Package' || t.category === 'Health Package';

export function LabView({
  labTests,
  labOrders,
  patients,
  doctors,
  distributors = [],
  purchases = [],
  expenses = [],
  staffName,
  initialPatient,
  onClearInitialPatient,
  onSaveTest,
  onImportTests,
  onDeleteTest,
  onCreateOrder,
  onCreateOrders,
  onUpdateOrder,
  onDeleteOrder,
  onSaveDistributor,
  onDeleteDistributor,
  onAddDistributorBill,
  onAddDistributorPayment,
  onOpenPatient,
  canCreate,
  canEdit,
  canApprove,
  canDelete,
}: Props) {
  const [tab, setTab] = useState<'orders' | 'master' | 'packages' | 'register' | 'distributors'>('orders');

  const labDistributors = useMemo(
    () => distributors.filter((d) => d.distributorType === 'Laboratory' || d.distributorType === 'Both'),
    [distributors]
  );

  // Lab Distributor modal
  const [labDistModal, setLabDistModal] = useState(false);
  const [editingLabDist, setEditingLabDist] = useState<Distributor | null>(null);
  const [labDistForm, setLabDistForm] = useState<Partial<Distributor>>({
    status: 'Active',
    paymentTerms: 'Net 30',
    openingBalance: 0,
    distributorType: 'Laboratory',
  });
  const [billLabDist, setBillLabDist] = useState<Distributor | null>(null);
  const [payLabDist, setPayLabDist] = useState<Distributor | null>(null);
  const [labHistoryState, setLabHistoryState] = useState<{ dist: Distributor; tab: 'items' | 'bills' | 'payments' } | null>(null);

  // Search & filters
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [masterQuery, setMasterQuery] = useState('');
  const [masterCatFilter, setMasterCatFilter] = useState('All');

  // Order creation modal
  const [orderModal, setOrderModal] = useState(Boolean(initialPatient));
  const [patientId, setPatientId] = useState(initialPatient?.id || '');
  const [doctorId, setDoctorId] = useState(doctors[0]?.id || '');
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'tests' | 'packages'>('all');
  const [ordering, setOrdering] = useState(false);
  const [priority, setPriority] = useState<LabOrder['priority']>('Routine');
  const [orderPaymentStatus, setOrderPaymentStatus] = useState<'Paid' | 'Pending'>('Pending');
  const [clinicalNotes, setClinicalNotes] = useState('');

  // Result entry & edit modal
  const [resultOrder, setResultOrder] = useState<LabOrder | null>(null);
  const [paramDraft, setParamDraft] = useState<LabParameter[]>([]);
  const [remarks, setRemarks] = useState('');
  const [editSampleStatus, setEditSampleStatus] = useState<LabOrder['sampleStatus']>('Pending Collection');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'Paid' | 'Pending'>('Pending');
  const [editPriority, setEditPriority] = useState<LabOrder['priority']>('Routine');
  const [editOrderPrice, setEditOrderPrice] = useState(0);
  const [editOrderDoctorId, setEditOrderDoctorId] = useState('');
  const [editCollectionDate, setEditCollectionDate] = useState('');

  // On-screen report viewer modal
  const [viewOrder, setViewOrder] = useState<LabOrder | null>(null);

  // Test Master Create / Edit modal
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testForm, setTestForm] = useState({
    testCode: '',
    name: '',
    category: 'Biochemistry',
    sampleType: 'Serum',
    specimenReq: '',
    price: 500,
    processingTime: '4 hours',
    instructions: '',
    status: 'Active' as LabTest['status'],
    parameters: [{ name: 'Result', unit: 'mg/dL', refRange: '70 - 100', inputType: 'number' as const }] as LabParameter[],
  });

  // Package Create / Edit modal
  const [pkgModalOpen, setPkgModalOpen] = useState(false);
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgForm, setPkgForm] = useState({
    testCode: '',
    name: '',
    sampleType: 'Multiple Samples',
    specimenReq: '',
    processingTime: 'Same day',
    instructions: '',
    price: 1200,
    status: 'Active' as LabTest['status'],
    selectedTestIds: [] as string[],
    customParams: [] as LabParameter[],
  });

  // Test Master Export / Import modal state
  const [importMasterOpen, setImportMasterOpen] = useState(false);
  const [importMasterFileName, setImportMasterFileName] = useState('');
  const [importMasterTests, setImportMasterTests] = useState<Partial<LabTest>[]>([]);
  const [importMasterMode, setImportMasterMode] = useState<'skip' | 'update'>('skip');
  const [importMasterError, setImportMasterError] = useState<string | null>(null);
  const [importingMaster, setImportingMaster] = useState(false);

  const singleTests = useMemo(() => labTests.filter((t) => !isPackageItem(t)), [labTests]);
  const packages = useMemo(() => labTests.filter((t) => isPackageItem(t)), [labTests]);

  const activeCatalog = useMemo(() => labTests.filter((t) => t.status === 'Active'), [labTests]);

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return activeCatalog.filter((t) => {
      const isPkg = isPackageItem(t);
      if (catalogFilter === 'tests' && isPkg) return false;
      if (catalogFilter === 'packages' && !isPkg) return false;
      if (q) {
        const hay = `${t.testCode} ${t.name} ${t.category} ${t.sampleType} ${t.parameters.map((p) => p.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeCatalog, catalogQuery, catalogFilter]);

  const selectedCatalogItems = useMemo(
    () =>
      selectedTestIds
        .map((id) => labTests.find((t) => t.id === id))
        .filter((t): t is LabTest => Boolean(t)),
    [selectedTestIds, labTests]
  );

  const selectedOrderTotal = useMemo(
    () => selectedCatalogItems.reduce((sum, t) => sum + (Number(t.price) || 0), 0),
    [selectedCatalogItems]
  );

  const toggleTestSelection = (id: string) => {
    setSelectedTestIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openOrderModalWith = (preselectIds: string[] = []) => {
    setPatientId(initialPatient?.id || '');
    setSelectedTestIds(preselectIds);
    setCatalogQuery('');
    setCatalogFilter('all');
    setOrderPaymentStatus('Pending');
    setClinicalNotes('');
    setOrderModal(true);
  };

  const stats = useMemo(() => {
    const today = todayStr();
    return {
      todayCount: labOrders.filter((o) => o.orderedDate === today).length,
      pendingSample: labOrders.filter((o) => o.sampleStatus === 'Pending Collection').length,
      pendingReport: labOrders.filter((o) => !['Verified', 'Approved', 'Released', 'Cancelled'].includes(o.reportStatus)).length,
      completed: labOrders.filter((o) => ['Verified', 'Approved', 'Released'].includes(o.reportStatus)).length,
      critical: labOrders.filter((o) => o.hasCritical).length,
      revenue: labOrders.filter((o) => o.reportStatus !== 'Cancelled').reduce((s, o) => s + o.price, 0),
    };
  }, [labOrders]);

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return labOrders.filter((o) => {
      if (orderStatusFilter !== 'All' && o.reportStatus !== orderStatusFilter) return false;
      if (q) {
        const pat = patients.find((p) => p.id === o.patientId);
        const hay = `${o.orderNo} ${o.sampleBarcode || ''} ${o.patientName} ${o.testName} ${o.doctorName || ''} ${o.category || ''} ${pat?.patientCode || ''} ${pat?.uhid || ''} ${pat?.phone || ''} ${pat?.altPhone || ''} ${pat?.whatsapp || ''}`.toLowerCase();
        const phoneMatch = digits.length >= 2 && [pat?.phone, pat?.altPhone, pat?.whatsapp].some((ph) => (ph || '').replace(/\D/g, '').includes(digits));
        if (!hay.includes(q) && !phoneMatch) return false;
      }
      return true;
    });
  }, [labOrders, orderQuery, orderStatusFilter, patients]);

  const filteredTests = useMemo(() => {
    const q = masterQuery.trim().toLowerCase();
    return singleTests
      .filter((t) => {
        const nm = (t.name || '').toLowerCase();
        if (masterCatFilter !== 'All' && t.category !== masterCatFilter) {
          const isLipidMatch = masterCatFilter === 'Lipid Profile' && nm.includes('lipid');
          const isLftMatch =
            masterCatFilter === 'Liver Function' &&
            (nm.includes('liver function') || nm.includes('lft'));
          if (!isLipidMatch && !isLftMatch) return false;
        }
        if (q) {
          const paramsText = (t.parameters || []).map((p) => p.name).join(' ');
          const hay = `${t.testCode || ''} ${t.name || ''} ${t.category || ''} ${t.sampleType || ''} ${paramsText}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [singleTests, masterQuery, masterCatFilter]);

  const filteredPackages = useMemo(() => {
    const q = masterQuery.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter((t) => {
      const hay = `${t.testCode} ${t.name} ${t.instructions || ''} ${t.parameters.map((p) => p.name).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [packages, masterQuery]);

  // --- Handlers ---
  const openNewTestModal = () => {
    setEditingTestId(null);
    setTestForm({
      testCode: `LAB-${String(singleTests.length + 1).padStart(3, '0')}`,
      name: '',
      category: 'Biochemistry',
      sampleType: 'Serum',
      specimenReq: '',
      price: 500,
      processingTime: '4 hours',
      instructions: '',
      status: 'Active',
      parameters: [{ name: '', unit: '', refRange: '', inputType: 'number' }],
    });
    setTestModalOpen(true);
  };

  const openEditTestModal = (t: LabTest) => {
    setEditingTestId(t.id);
    setTestForm({
      testCode: t.testCode,
      name: t.name,
      category: t.category,
      sampleType: t.sampleType,
      specimenReq: t.specimenReq || '',
      price: t.price,
      processingTime: t.processingTime || 'Same day',
      instructions: t.instructions || '',
      status: t.status,
      parameters: t.parameters.length > 0 ? t.parameters.map((p) => ({ ...p })) : [{ name: '', unit: '', refRange: '', inputType: 'number' }],
    });
    setTestModalOpen(true);
  };

  const openDuplicateTest = (t: LabTest) => {
    setEditingTestId(null);
    setTestForm({
      testCode: `LAB-${String(singleTests.length + 1).padStart(3, '0')}`,
      name: `${t.name} (Copy)`,
      category: t.category,
      sampleType: t.sampleType,
      specimenReq: t.specimenReq || '',
      price: t.price,
      processingTime: t.processingTime || 'Same day',
      instructions: t.instructions || '',
      status: 'Active',
      parameters: t.parameters.map((p) => ({ ...p })),
    });
    setTestModalOpen(true);
  };

  const openNewPackageModal = () => {
    setEditingPkgId(null);
    setPkgForm({
      testCode: `PKG-${String(packages.length + 1).padStart(3, '0')}`,
      name: '',
      sampleType: 'Multiple Samples',
      specimenReq: 'Fasting 10–12 hrs recommended',
      processingTime: 'Same day',
      instructions: '',
      price: 1200,
      status: 'Active',
      selectedTestIds: [],
      customParams: [],
    });
    setPkgModalOpen(true);
  };

  const openEditPackageModal = (pkg: LabTest) => {
    setEditingPkgId(pkg.id);
    setPkgForm({
      testCode: pkg.testCode,
      name: pkg.name,
      sampleType: pkg.sampleType,
      specimenReq: pkg.specimenReq || '',
      processingTime: pkg.processingTime || 'Same day',
      instructions: pkg.instructions || '',
      price: pkg.price,
      status: pkg.status,
      selectedTestIds: [],
      customParams: pkg.parameters.map((p) => ({ ...p })),
    });
    setPkgModalOpen(true);
  };

  const pkgSelectedMrp = useMemo(
    () => pkgForm.selectedTestIds.reduce((s, id) => s + (singleTests.find((t) => t.id === id)?.price || 0), 0),
    [pkgForm.selectedTestIds, singleTests]
  );

  const mergedPackageParams = useMemo(() => {
    const out: LabParameter[] = [...pkgForm.customParams];
    const seen = new Set(out.map((p) => p.name.trim().toLowerCase()));
    for (const id of pkgForm.selectedTestIds) {
      const t = singleTests.find((x) => x.id === id);
      if (!t) continue;
      for (const p of t.parameters) {
        const key = p.name.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({ ...p });
        if (out.length >= 25) return out;
      }
    }
    return out;
  }, [pkgForm.customParams, pkgForm.selectedTestIds, singleTests]);

  const openResultEntry = (order: LabOrder) => {
    const master = labTests.find((t) => t.id === order.testId);
    setParamDraft(
      order.parameters && order.parameters.length > 0
        ? order.parameters.map((p) => ({ ...p }))
        : (master?.parameters || [{ name: 'Result', unit: '', refRange: '', value: '' }]).map((p) => ({ ...p }))
    );
    setRemarks(order.remarks || '');
    setEditSampleStatus(order.sampleStatus);
    setEditPaymentStatus(order.paymentStatus || 'Pending');
    setEditPriority(order.priority || 'Routine');
    setEditOrderPrice(order.price);
    setEditOrderDoctorId(order.doctorId || '');
    setEditCollectionDate(order.collectionDate || todayStr());
    setResultOrder(order);
  };

  const handleSaveResults = async (status: LabOrder['reportStatus']) => {
    if (!resultOrder) return;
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
    const hasCritical = cleanParams.some((p) => p.flag === 'Critical');
    const doc = doctors.find((d) => d.id === editOrderDoctorId);
    await onUpdateOrder(resultOrder.id, {
      parameters: cleanParams,
      hasCritical,
      remarks: remarks.trim(),
      sampleStatus: editSampleStatus,
      paymentStatus: editPaymentStatus,
      priority: editPriority,
      price: Math.max(0, Number(editOrderPrice) || 0),
      ...(doc ? { doctorId: doc.id, doctorName: doc.name } : {}),
      ...(editSampleStatus !== 'Pending Collection' ? { collectionDate: editCollectionDate || todayStr(), collectedBy: resultOrder.collectedBy || staffName } : {}),
      technicianName: staffName,
      reportStatus: status,
      ...(status === 'Approved' || status === 'Released' || status === 'Verified' ? { verifiedBy: staffName } : {}),
    });
    setResultOrder(null);
  };

  const exportRegisterExcel = () => {
    const rows = filteredOrders.map((o) => ({
      'Order No': o.orderNo,
      Barcode: o.sampleBarcode || '',
      Date: o.orderedDate,
      Patient: o.patientName,
      Doctor: o.doctorName || 'Self',
      'Test / Package': o.testName,
      Category: o.category || '',
      Priority: o.priority || 'Routine',
      'Sample Status': o.sampleStatus,
      'Report Status': o.reportStatus,
      Parameters: (o.parameters || [])
        .map((p) => `${p.name}: ${p.value || '-'} ${p.unit || ''}`.trim())
        .join(' | '),
      Remarks: o.remarks || '',
      Technician: o.technicianName || '',
      'Verified By': o.verifiedBy || '',
      Price: o.price,
      Payment: o.paymentStatus || 'Pending',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Lab Register');
    XLSX.writeFile(wb, `ShriLakshmi_LabRegister_${todayStr()}.xlsx`);
  };

  const exportTestMasterJson = () => {
    const payload = {
      app: 'Shri Lakshmi Diagnostics',
      type: 'LabTestMaster',
      version: 1,
      exportedAt: new Date().toISOString(),
      tests: singleTests.map((t) => ({
        testCode: t.testCode || '',
        name: t.name,
        category: t.category || 'Biochemistry',
        sampleType: t.sampleType || 'Serum',
        specimenReq: t.specimenReq || '',
        department: t.department || 'Laboratory',
        price: Number(t.price) || 0,
        processingTime: t.processingTime || '',
        instructions: t.instructions || '',
        status: t.status || 'Active',
        parameters: (t.parameters || []).map((p) => ({
          name: p.name,
          unit: p.unit || '',
          refRange: p.refRange || '',
          inputType: p.inputType || 'number',
          ...(p.options && p.options.length > 0 ? { options: p.options } : {}),
          ...(p.section ? { section: p.section } : {}),
        })),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ShriLakshmi_TestMaster_${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportTestMasterExcel = () => {
    const testRows = singleTests.map((t) => ({
      testCode: t.testCode || '',
      name: t.name,
      category: t.category || 'Biochemistry',
      sampleType: t.sampleType || 'Serum',
      specimenReq: t.specimenReq || '',
      department: t.department || 'Laboratory',
      price: Number(t.price) || 0,
      processingTime: t.processingTime || '',
      instructions: t.instructions || '',
      status: t.status || 'Active',
    }));
    const paramRows: Record<string, unknown>[] = [];
    singleTests.forEach((t) => {
      (t.parameters || []).forEach((p, idx) => {
        paramRows.push({
          testCode: t.testCode || '',
          testName: t.name,
          paramOrder: idx + 1,
          name: p.name,
          unit: p.unit || '',
          refRange: p.refRange || '',
          inputType: p.inputType || 'number',
          options: p.options && p.options.length > 0 ? p.options.join(' | ') : '',
          section: p.section || '',
        });
      });
    });
    const wb = XLSX.utils.book_new();
    const wsTests = XLSX.utils.json_to_sheet(testRows.length > 0 ? testRows : [{ testCode: 'LAB-001', name: 'Sample Test', category: 'Biochemistry', sampleType: 'Serum', price: 300, status: 'Active' }]);
    const wsParams = XLSX.utils.json_to_sheet(paramRows.length > 0 ? paramRows : [{ testCode: 'LAB-001', testName: 'Sample Test', paramOrder: 1, name: 'Result', unit: 'mg/dL', refRange: '70 - 100', inputType: 'number', options: '', section: '' }]);
    XLSX.utils.book_append_sheet(wb, wsTests, 'Tests');
    XLSX.utils.book_append_sheet(wb, wsParams, 'Parameters');
    XLSX.writeFile(wb, `ShriLakshmi_TestMaster_${todayStr()}.xlsx`);
  };

  const normalizeImportedParams = (rawParams: unknown[]): LabParameter[] =>
    rawParams
      .map((p): LabParameter | null => {
        if (!p || typeof p !== 'object') return null;
        const r = p as Record<string, unknown>;
        const nm = String(r.name || r.parameter || r.paramName || '').trim();
        if (!nm) return null;
        const rawInputType = String(r.inputType || 'number').trim();
        const inputType: LabParameter['inputType'] =
          rawInputType === 'text' || rawInputType === 'select' ? rawInputType : 'number';
        const rawOptions = Array.isArray(r.options)
          ? r.options.map((o) => String(o).trim()).filter(Boolean)
          : String(r.options || '')
              .split('|')
              .map((o) => o.trim())
              .filter(Boolean);
        const section = String(r.section || '').trim();
        return {
          name: nm,
          unit: String(r.unit || '').trim(),
          refRange: String(r.refRange || '').trim(),
          inputType,
          ...(inputType === 'select' && rawOptions.length > 0 ? { options: rawOptions } : {}),
          ...(section ? { section } : {}),
        };
      })
      .filter((p): p is LabParameter => p !== null);

  const findExistingTestMatch = (t: Partial<LabTest>) => {
    const code = (t.testCode || '').trim().toLowerCase();
    const nm = (t.name || '').trim().toLowerCase();
    return singleTests.find(
      (ex) =>
        (code && (ex.testCode || '').trim().toLowerCase() === code) ||
        (nm && (ex.name || '').trim().toLowerCase() === nm)
    );
  };

  const handleImportMasterFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportMasterFileName(file.name);
    setImportMasterError(null);
    setImportMasterTests([]);
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.json')) {
        const txt = await file.text();
        const parsed = JSON.parse(txt) as unknown;
        const arr: unknown[] = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { tests?: unknown[] }).tests)
            ? (parsed as { tests: unknown[] }).tests
            : parsed && typeof parsed === 'object' && Array.isArray((parsed as { labTests?: unknown[] }).labTests)
              ? (parsed as { labTests: unknown[] }).labTests
              : [];
        const normalized: Partial<LabTest>[] = arr
          .map((item): Partial<LabTest> | null => {
            if (!item || typeof item !== 'object') return null;
            const r = item as Record<string, unknown>;
            const name = String(r.name || '').trim();
            if (!name) return null;
            const params = Array.isArray(r.parameters) ? normalizeImportedParams(r.parameters) : [];
            return {
              testCode: String(r.testCode || '').trim(),
              name,
              category: String(r.category || 'Biochemistry').trim() || 'Biochemistry',
              sampleType: String(r.sampleType || 'Serum').trim() || 'Serum',
              specimenReq: String(r.specimenReq || '').trim(),
              department: String(r.department || 'Laboratory').trim() || 'Laboratory',
              price: Math.max(0, Number(r.price) || 0),
              processingTime: String(r.processingTime || '').trim(),
              instructions: String(r.instructions || '').trim(),
              status: r.status === 'Inactive' ? 'Inactive' : 'Active',
              parameters: params,
            };
          })
          .filter((x): x is Partial<LabTest> => x !== null && x.department !== 'Package');
        if (normalized.length === 0) {
          setImportMasterError('No valid lab tests found in this JSON file.');
          return;
        }
        setImportMasterTests(normalized);
        return;
      }

      const data = await file.arrayBuffer();
      const wb = XLSX.read(data);
      const testsSheetName =
        wb.SheetNames.find((s) => s.toLowerCase() === 'tests') || wb.SheetNames[0];
      const paramsSheetName = wb.SheetNames.find((s) => s.toLowerCase() === 'parameters');
      const testRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[testsSheetName]);
      const paramRows = paramsSheetName
        ? XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[paramsSheetName])
        : [];

      if (paramsSheetName) {
        const normalized: Partial<LabTest>[] = testRows
          .map((r): Partial<LabTest> | null => {
            const name = String(r.name || r.testName || '').trim();
            if (!name) return null;
            const code = String(r.testCode || '').trim();
            const matchingParams = paramRows
              .filter((pr) => {
                const pCode = String(pr.testCode || '').trim().toLowerCase();
                const pTestName = String(pr.testName || '').trim().toLowerCase();
                return (code && pCode === code.toLowerCase()) || pTestName === name.toLowerCase();
              })
              .sort((a, b) => (Number(a.paramOrder) || 0) - (Number(b.paramOrder) || 0));
            return {
              testCode: code,
              name,
              category: String(r.category || 'Biochemistry').trim() || 'Biochemistry',
              sampleType: String(r.sampleType || 'Serum').trim() || 'Serum',
              specimenReq: String(r.specimenReq || '').trim(),
              department: String(r.department || 'Laboratory').trim() || 'Laboratory',
              price: Math.max(0, Number(r.price) || 0),
              processingTime: String(r.processingTime || '').trim(),
              instructions: String(r.instructions || '').trim(),
              status: r.status === 'Inactive' ? 'Inactive' : 'Active',
              parameters: normalizeImportedParams(matchingParams),
            };
          })
          .filter((x): x is Partial<LabTest> => x !== null && x.department !== 'Package');
        if (normalized.length === 0) {
          setImportMasterError('No valid lab tests found in the Tests sheet.');
          return;
        }
        setImportMasterTests(normalized);
        return;
      }

      // Single-sheet flat Excel / CSV: group rows by testCode or name
      const grouped = new Map<string, Partial<LabTest>>();
      testRows.forEach((r) => {
        const name = String(r.name || r.testName || '').trim();
        if (!name) return;
        const code = String(r.testCode || '').trim();
        const key = (code || name).toLowerCase();
        if (!grouped.has(key)) {
          grouped.set(key, {
            testCode: code,
            name,
            category: String(r.category || 'Biochemistry').trim() || 'Biochemistry',
            sampleType: String(r.sampleType || 'Serum').trim() || 'Serum',
            specimenReq: String(r.specimenReq || '').trim(),
            department: String(r.department || 'Laboratory').trim() || 'Laboratory',
            price: Math.max(0, Number(r.price) || 0),
            processingTime: String(r.processingTime || '').trim(),
            instructions: String(r.instructions || '').trim(),
            status: r.status === 'Inactive' ? 'Inactive' : 'Active',
            parameters: [],
          });
        }
        const paramName = String(r.paramName || r.parameter || '').trim();
        if (paramName) {
          const entry = grouped.get(key)!;
          const extra = normalizeImportedParams([{ ...r, name: paramName }]);
          entry.parameters = [...(entry.parameters || []), ...extra];
        }
      });
      const list = Array.from(grouped.values()).filter((x) => x.department !== 'Package');
      if (list.length === 0) {
        setImportMasterError('No valid lab tests found in this file.');
        return;
      }
      setImportMasterTests(list);
    } catch (err) {
      setImportMasterError(err instanceof Error ? err.message : 'Could not parse file.');
    }
  };

  const runImportMaster = async () => {
    if (importMasterTests.length === 0) return;
    setImportingMaster(true);
    setImportMasterError(null);
    try {
      const batch: { data: Partial<LabTest>; existingId?: string }[] = [];
      let codeOffset = singleTests.length;
      importMasterTests.forEach((t) => {
        const match = findExistingTestMatch(t);
        if (match && importMasterMode === 'skip') return;
        codeOffset += 1;
        const prepared: Partial<LabTest> = {
          ...t,
          testCode: t.testCode?.trim() || match?.testCode || `LAB-${String(codeOffset).padStart(3, '0')}`,
          department: t.department || 'Laboratory',
          parameters: t.parameters || [],
          status: t.status || 'Active',
        };
        batch.push({ data: prepared, existingId: match?.id });
      });

      if (batch.length === 0) {
        setImportMasterOpen(false);
        setImportMasterTests([]);
        setImportMasterFileName('');
        return;
      }

      if (onImportTests) {
        await onImportTests(batch);
      } else {
        for (const item of batch) {
          await onSaveTest(item.data, item.existingId);
        }
      }
      setImportMasterOpen(false);
      setImportMasterTests([]);
      setImportMasterFileName('');
    } catch (err) {
      setImportMasterError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImportingMaster(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Shri Lakshmi Diagnostics"
        subtitle="Manage lab tests, health packages, sample tracking, report entry, result viewing, and register export"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canCreate && (
              <button onClick={openNewPackageModal} className={btnSecondaryCls}>
                <Package className="w-4 h-4" /> New Package
              </button>
            )}
            {canCreate && (
              <button onClick={openNewTestModal} className={btnSecondaryCls}>
                <Plus className="w-4 h-4" /> New Test
              </button>
            )}
            {canCreate && (
              <button
                onClick={() => openOrderModalWith([])}
                className={btnPrimaryCls}
              >
                <FlaskConical className="w-4 h-4" /> Order Tests / Packages
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <MiniStat label="Today's Orders" value={stats.todayCount} tone="sky" />
        <MiniStat label="Pending Sample" value={stats.pendingSample} tone="amber" />
        <MiniStat label="Pending Reports" value={stats.pendingReport} tone="indigo" />
        <MiniStat label="Completed" value={stats.completed} tone="emerald" />
        <MiniStat label="Critical Flags" value={stats.critical} danger={stats.critical > 0} tone="rose" />
        <MiniStat label="Lab Revenue" value={formatCurrency(stats.revenue)} tone="teal" />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#DCE6EE]">
        {(
          [
            ['orders', `Orders & Reports (${labOrders.length})`],
            ['master', `Test Master (${singleTests.length})`],
            ['packages', `Packages (${packages.length})`],
            ['register', `All Report Data (${labOrders.length})`],
            ['distributors', `Lab Distributors (${labDistributors.length})`],
          ] as [typeof tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 text-xs font-medium border-b-2 cursor-pointer transition-colors whitespace-nowrap ${
              tab === id ? 'border-[#0284C7] text-[#0369A1]' : 'border-transparent text-[#5B6B7F] hover:text-[#0F172A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: ORDERS & REPORTS */}
      {tab === 'orders' && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={orderQuery}
                onChange={(e) => setOrderQuery(e.target.value)}
                placeholder="Search order no, barcode, patient, test, doctor..."
                className={`${inputCls} pl-8 py-1.5`}
              />
            </div>
            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className={`${inputCls} w-auto py-1.5`}
            >
              <option value="All">All Report Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Draft">Draft</option>
              <option value="Entered">Entered</option>
              <option value="Pending Verification">Pending Verification</option>
              <option value="Verified">Verified</option>
              <option value="Released">Released</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            {orderQuery && (
              <button onClick={() => setOrderQuery('')} className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {(() => {
            if (!canCreate || !canDelete) return null;
            const groups = new Map<string, LabOrder[]>();
            for (const o of filteredOrders) {
              if (o.reportStatus === 'Cancelled' || o.reportStatus === 'Released') continue;
              const key = `${o.patientId}|${o.orderedDate}`;
              const arr = groups.get(key) || [];
              arr.push(o);
              groups.set(key, arr);
            }
            const mergeable = Array.from(groups.values()).filter((arr) => arr.length >= 2);
            if (mergeable.length === 0) return null;
            const combineGroup = async (ordersToMerge: LabOrder[]) => {
              const first = ordersToMerge[0];
              const year = new Date().getFullYear();
              const maxSeq = labOrders.reduce((max, o) => {
                const parts = (o.orderNo || '').split('-');
                const n = Number(parts[parts.length - 1]);
                return Number.isFinite(n) && n > max ? n : max;
              }, labOrders.length);
              const combinedTestName = ordersToMerge
                .map((o) => o.testName)
                .filter(Boolean)
                .join(' + ')
                .slice(0, 395);
              const uniqCategories = Array.from(new Set(ordersToMerge.map((o) => o.category).filter(Boolean)));
              const uniqSamples = Array.from(new Set(ordersToMerge.map((o) => o.sampleType).filter(Boolean)));
              const combinedParams: LabParameter[] = ordersToMerge
                .flatMap((o) =>
                  (o.parameters || []).map((p) => ({
                    ...p,
                    section: p.section || o.testName,
                  }))
                )
                .slice(0, 120);
              const allCollected = ordersToMerge.every((o) => o.sampleStatus !== 'Pending Collection');
              const allPaid = ordersToMerge.every((o) => o.paymentStatus === 'Paid');
              const hasCrit = combinedParams.some((p) => p.flag === 'Critical');
              const anyEntered = combinedParams.some((p) => (p.value || '').trim().length > 0);
              const combinedPrice = ordersToMerge.reduce((s, o) => s + (Number(o.price) || 0), 0);
              const combinedNotes = ordersToMerge
                .map((o) => o.clinicalNotes)
                .filter(Boolean)
                .join(' | ')
                .slice(0, 595);
              await onCreateOrder({
                orderNo: `LO-${year}-${String(maxSeq + 1).padStart(3, '0')}`,
                patientId: first.patientId,
                patientName: first.patientName,
                doctorId: first.doctorId || '',
                doctorName: first.doctorName || 'Self',
                testId: first.testId || '',
                testName: combinedTestName,
                category: (uniqCategories.length === 1 ? uniqCategories[0] : 'Combined Tests')?.slice(0, 115),
                sampleType: (uniqSamples.join(' / ') || 'Multiple Samples').slice(0, 115),
                sampleBarcode: first.sampleBarcode || `SB-${Math.floor(100000 + Math.random() * 899999)}`,
                priority: ordersToMerge.some((o) => o.priority === 'STAT')
                  ? 'STAT'
                  : ordersToMerge.some((o) => o.priority === 'Urgent')
                  ? 'Urgent'
                  : 'Routine',
                clinicalNotes: combinedNotes,
                sampleStatus: allCollected ? first.sampleStatus : 'Pending Collection',
                reportStatus: anyEntered ? 'Entered' : 'Pending',
                parameters: combinedParams,
                hasCritical: hasCrit,
                price: combinedPrice,
                paymentStatus: allPaid ? 'Paid' : 'Pending',
                orderedDate: first.orderedDate,
              });
              for (const old of ordersToMerge) {
                await onDeleteOrder(old.id);
              }
            };
            return (
              <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-xl p-3 space-y-2">
                <div className="text-xs font-semibold text-[#0F766E]">
                  Multiple separate orders found for the same patient on the same date — combine for one collect, one report entry, and one print:
                </div>
                <div className="flex flex-wrap gap-2">
                  {mergeable.map((grp) => (
                    <button
                      key={`${grp[0].patientId}|${grp[0].orderedDate}`}
                      type="button"
                      onClick={() => combineGroup(grp)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-white border border-[#99F6E4] hover:bg-[#CCFBF1] text-[#0F172A] rounded-lg cursor-pointer transition-colors"
                    >
                      <span>
                        {grp[0].patientName} ({grp.length} orders · {grp[0].orderedDate})
                      </span>
                      <span className="text-[#0F766E] font-semibold">Combine into 1</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                    <th className="py-2.5 px-5 font-medium">Order / Barcode</th>
                    <th className="py-2.5 px-4 font-medium">Patient</th>
                    <th className="py-2.5 px-4 font-medium">Test · Priority</th>
                    <th className="py-2.5 px-4 font-medium">Sample</th>
                    <th className="py-2.5 px-4 font-medium">Report Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.length === 0 ? (
                    <tr><td colSpan={7} className="py-8 text-center text-xs text-[#64748B]">No matching laboratory orders found.</td></tr>
                  ) : (
                    filteredOrders.map((o) => {
                      const pat = patients.find((p) => p.id === o.patientId);
                      const filledCount = (o.parameters || []).filter((p) => (p.value || '').trim().length > 0).length;
                      const totalParams = (o.parameters || []).length;
                      return (
                        <tr key={o.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                          <td className="py-3 px-5 font-mono text-xs tabular-nums">
                            <div className="font-semibold text-[#0F172A]">{o.orderNo}</div>
                            <div className="text-[#94A3B8]">{o.sampleBarcode || '-'}</div>
                          </td>
                          <td className="py-3 px-4">
                            <button onClick={() => onOpenPatient(o.patientId)} className="text-xs font-medium text-[#0F172A] hover:text-[#0F766E] cursor-pointer">
                              {o.patientName}
                            </button>
                            <div className="text-xs text-[#64748B]">{o.doctorName || 'OPD'} · {o.orderedDate}</div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-medium text-[#0F172A]">
                              {o.testName}
                              {o.hasCritical && <span className="ml-1.5 text-[#DC2626] font-semibold">Critical</span>}
                            </div>
                            <div className="text-[#64748B]">
                              {o.priority || 'Routine'} · {o.sampleType || '-'}
                              {totalParams > 0 && (
                                <span className="ml-1.5 font-mono text-[#94A3B8]">({filledCount}/{totalParams} entered)</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {canEdit && o.sampleStatus === 'Pending Collection' ? (
                              <button
                                onClick={() =>
                                  onUpdateOrder(o.id, {
                                    sampleStatus: 'Collected',
                                    collectionDate: todayStr(),
                                    collectedBy: staffName,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                              >
                                <TestTube2 className="w-3.5 h-3.5" /> Collect
                              </button>
                            ) : (
                              <StatusText status={o.sampleStatus} />
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText status={o.reportStatus} />
                            <div className={`text-[10px] font-mono mt-0.5 ${o.paymentStatus === 'Paid' ? 'text-[#15803D]' : 'text-[#D97706]'}`}>
                              {o.paymentStatus || 'Pending'}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-right tabular-nums text-[#0F172A]">
                            {formatCurrency(o.price)}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button onClick={() => setViewOrder(o)} className={btnGhostCls} title="View Entered Report Data">
                                <Eye className="w-3.5 h-3.5" /> View
                              </button>
                              {canEdit && (!['Released', 'Cancelled'].includes(o.reportStatus) || canApprove) && (
                                <button onClick={() => openResultEntry(o)} className={btnGhostCls} title="Enter or Edit Report">
                                  <Pencil className="w-3.5 h-3.5" /> {o.reportStatus === 'Released' ? 'Edit' : 'Enter'}
                                </button>
                              )}
                              {canApprove && o.reportStatus === 'Verified' && (
                                <button onClick={() => onUpdateOrder(o.id, { reportStatus: 'Released', verifiedBy: staffName })} className={btnGhostCls}>
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Release
                                </button>
                              )}
                              <button onClick={() => downloadSampleLabelPdf(o)} className={btnGhostCls} title="Print Sample Barcode Label">
                                <Tag className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => printLabReportPdf(o, pat)} className={btnGhostCls} title="Print Lab Report Directly">
                                <Printer className="w-3.5 h-3.5" /> Print
                              </button>
                              <button onClick={() => downloadLabReportPdf(o, pat)} className={btnGhostCls} title="Download Lab Report PDF">
                                <Download className="w-3.5 h-3.5" /> PDF
                              </button>
                              {canDelete && (
                                <button onClick={() => onDeleteOrder(o.id)} className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] rounded cursor-pointer" title="Delete order">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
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
        </div>
      )}

      {/* TAB 2: TEST MASTER */}
      {tab === 'master' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={masterQuery}
                onChange={(e) => setMasterQuery(e.target.value)}
                placeholder="Search test name, code, parameter..."
                className={`${inputCls} pl-8 py-1.5`}
              />
            </div>
            <select
              value={masterCatFilter}
              onChange={(e) => setMasterCatFilter(e.target.value)}
              className={`${inputCls} w-auto py-1.5`}
            >
              <option value="All">All Categories</option>
              {LAB_CATEGORIES.filter((c) => c !== 'Health Package').map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-2">
              {singleTests.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={exportTestMasterExcel}
                    className={btnSecondaryCls}
                    title="Export Test Master & Parameters to Excel (.xlsx) for backup or future import"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Excel
                  </button>
                  <button
                    type="button"
                    onClick={exportTestMasterJson}
                    className={btnSecondaryCls}
                    title="Export Test Master as portable JSON file for future import"
                  >
                    <FileJson className="w-3.5 h-3.5" /> Export JSON
                  </button>
                </>
              )}
              {canCreate && (
                <button
                  type="button"
                  onClick={() => {
                    setImportMasterFileName('');
                    setImportMasterTests([]);
                    setImportMasterError(null);
                    setImportMasterMode('skip');
                    setImportMasterOpen(true);
                  }}
                  className={btnSecondaryCls}
                  title="Import tests from an exported JSON, Excel, or CSV file"
                >
                  <Upload className="w-3.5 h-3.5" /> Import Tests
                </button>
              )}
              {canCreate && (
                <button onClick={openNewTestModal} className={btnPrimaryCls}>
                  <Plus className="w-4 h-4" /> Add Test
                </button>
              )}
            </div>
          </div>

          {filteredTests.length === 0 ? (
            <EmptyState
              icon={<FlaskConical className="w-5 h-5" />}
              title="No lab tests found"
              description="Add laboratory tests with custom parameters, units, reference ranges, and pricing."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredTests.map((t) => (
                <div key={t.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-[#0F172A] truncate">{t.name}</h3>
                        <span className={`text-[10px] font-medium ${t.status === 'Active' ? 'text-[#15803D]' : 'text-[#94A3B8]'}`}>
                          {t.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] font-mono">{t.testCode} · {t.category} · {t.sampleType}</p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-[#0F766E] tabular-nums shrink-0">{formatCurrency(t.price)}</span>
                  </div>
                  <p className="text-xs text-[#475569] mb-2">
                    Turnaround: {t.processingTime || 'Same day'} · {(t.parameters || []).length} parameter(s)
                    {t.specimenReq ? ` · ${t.specimenReq}` : ''}
                  </p>
                  <div className="text-[11px] text-[#64748B] space-y-0.5 border-t border-[#F1F5F9] pt-2 flex-1">
                    {(t.parameters || []).slice(0, 6).map((p, i) => (
                      <div key={i} className="flex justify-between gap-2">
                        <span className="truncate">{p.name}</span>
                        <span className="font-mono shrink-0">{p.refRange} {p.unit}</span>
                      </div>
                    ))}
                    {(t.parameters || []).length > 6 && (
                      <div className="text-[10px] text-[#94A3B8]">+ {(t.parameters || []).length - 6} more parameter(s)</div>
                    )}
                  </div>
                  {(canEdit || canCreate || canDelete) && (
                    <div className="flex items-center justify-end gap-1.5 border-t border-[#F1F5F9] pt-3 mt-3">
                      {canCreate && t.status === 'Active' && (
                        <button
                          onClick={() => openOrderModalWith([t.id])}
                          className="px-2.5 py-1 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] rounded cursor-pointer mr-auto"
                        >
                          Order
                        </button>
                      )}
                      {canEdit && (
                        <button
                          onClick={() => openEditTestModal(t)}
                          className={btnGhostCls}
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                      )}
                      {canCreate && (
                        <button
                          onClick={() => openDuplicateTest(t)}
                          className={btnGhostCls}
                          title="Duplicate test"
                        >
                          <Copy className="w-3.5 h-3.5" /> Clone
                        </button>
                      )}
                      {canEdit && (
                        <button
                          onClick={() => onSaveTest({ ...t, status: t.status === 'Active' ? 'Inactive' : 'Active' }, t.id)}
                          className="px-2 py-1 text-xs text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] rounded cursor-pointer"
                        >
                          {t.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                      {canDelete && (
                        <button
                          onClick={() => onDeleteTest(t.id)}
                          className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] hover:bg-red-50 rounded cursor-pointer"
                          title="Delete test"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LAB PACKAGES */}
      {tab === 'packages' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={masterQuery}
                onChange={(e) => setMasterQuery(e.target.value)}
                placeholder="Search package name, code, included test..."
                className={`${inputCls} pl-8 py-1.5`}
              />
            </div>
            {canCreate && (
              <button onClick={openNewPackageModal} className={btnPrimaryCls}>
                <Package className="w-4 h-4" /> Create Health Package
              </button>
            )}
          </div>

          {filteredPackages.length === 0 ? (
            <EmptyState
              icon={<Package className="w-5 h-5" />}
              title="No lab packages created yet"
              description="Bundle multiple lab tests (like HbA1c + Lipid + Thyroid + CBC) into one discounted package that can be ordered in a single click."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPackages.map((pkg) => (
                <div key={pkg.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-[#0F766E] shrink-0" />
                        <h3 className="text-sm font-semibold text-[#0F172A] truncate">{pkg.name}</h3>
                        <span className={`text-[10px] font-medium ${pkg.status === 'Active' ? 'text-[#15803D]' : 'text-[#94A3B8]'}`}>
                          {pkg.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] font-mono mt-0.5">{pkg.testCode} · {pkg.sampleType} · {pkg.processingTime || 'Same day'}</p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-[#0F766E] tabular-nums shrink-0">{formatCurrency(pkg.price)}</span>
                  </div>
                  {pkg.instructions && (
                    <p className="text-xs text-[#475569] mb-2">{pkg.instructions}</p>
                  )}
                  <div className="text-[11px] text-[#64748B] space-y-0.5 border-t border-[#F1F5F9] pt-2 flex-1">
                    {pkg.parameters.slice(0, 8).map((p, i) => (
                      <div key={i} className="flex justify-between gap-2">
                        <span className="truncate">{p.name}</span>
                        <span className="font-mono shrink-0">{p.refRange} {p.unit}</span>
                      </div>
                    ))}
                    {pkg.parameters.length > 8 && (
                      <div className="text-[10px] text-[#94A3B8]">+ {pkg.parameters.length - 8} more parameter(s)</div>
                    )}
                  </div>
                  <div className="flex items-center justify-end gap-1.5 border-t border-[#F1F5F9] pt-3 mt-3">
                    {canCreate && pkg.status === 'Active' && (
                      <button
                        onClick={() => openOrderModalWith([pkg.id])}
                        className="px-2.5 py-1 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] rounded cursor-pointer"
                      >
                        Order Package
                      </button>
                    )}
                    {canEdit && (
                      <button onClick={() => openEditPackageModal(pkg)} className={btnGhostCls}>
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                    )}
                    {canDelete && (
                      <button onClick={() => onDeleteTest(pkg.id)} className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] hover:bg-red-50 rounded cursor-pointer" title="Delete package">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ALL REPORT DATA / REGISTER */}
      {tab === 'register' && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#475569]">
              <Table2 className="w-4 h-4 text-[#0F766E]" />
              <span>Displaying complete entered lab results & parameters ({filteredOrders.length} orders)</span>
            </div>
            <button onClick={exportRegisterExcel} className={btnSecondaryCls}>
              <Download className="w-4 h-4" /> Export Lab Data (.xlsx)
            </button>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-[#64748B] bg-[#F8FAFC]">
                    <th className="py-2.5 px-4 font-medium">Order / Date</th>
                    <th className="py-2.5 px-3 font-medium">Patient / Doctor</th>
                    <th className="py-2.5 px-3 font-medium">Test / Package</th>
                    <th className="py-2.5 px-3 font-medium">Entered Result Data</th>
                    <th className="py-2.5 px-3 font-medium">Status / Pay</th>
                    <th className="py-2.5 px-3 font-medium text-right">Fee</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.length === 0 ? (
                    <tr><td colSpan={7} className="py-8 text-center text-[#64748B]">No laboratory data recorded yet.</td></tr>
                  ) : (
                    filteredOrders.map((o) => {
                      const params = o.parameters || [];
                      return (
                        <tr key={o.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] align-top">
                          <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-[#0F172A]">{o.orderNo}</div>
                            <div className="text-[#94A3B8]">{o.orderedDate}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#0F172A]">{o.patientName}</div>
                            <div className="text-[#64748B]">{o.doctorName || 'Self'}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#0F172A]">{o.testName}</div>
                            <div className="text-[#94A3B8]">{o.sampleStatus} · {o.sampleBarcode || '-'}</div>
                          </td>
                          <td className="py-3 px-3 max-w-md">
                            {params.length === 0 ? (
                              <span className="text-[#94A3B8]">No parameters</span>
                            ) : (
                              <div className="space-y-0.5">
                                {params.map((p, i) => (
                                  <div key={i} className="flex items-center justify-between gap-3">
                                    <span className="text-[#475569] truncate">{p.name}</span>
                                    <span className="font-mono tabular-nums shrink-0 text-[#0F172A]">
                                      {p.value || '—'} {p.unit}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {o.remarks && <div className="text-[11px] text-[#64748B] italic mt-1">Note: {o.remarks}</div>}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <StatusText status={o.reportStatus} />
                            <div className={`text-[10px] font-mono mt-0.5 ${o.paymentStatus === 'Paid' ? 'text-[#15803D]' : 'text-[#D97706]'}`}>
                              {o.paymentStatus || 'Pending'}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-right tabular-nums whitespace-nowrap">{formatCurrency(o.price)}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button onClick={() => setViewOrder(o)} className={btnGhostCls}><Eye className="w-3.5 h-3.5" /></button>
                              {canEdit && (!['Released', 'Cancelled'].includes(o.reportStatus) || canApprove) && (
                                <button onClick={() => openResultEntry(o)} className={btnGhostCls}><Pencil className="w-3.5 h-3.5" /></button>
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
        </div>
      )}

      {/* TAB 5: LAB DISTRIBUTORS */}
      {tab === 'distributors' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F0F9FF] border border-[#BAE6FD] rounded-2xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0284C7] text-white flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#0C4A6E]">Laboratory Distributors &amp; Reagent Suppliers</h3>
                <p className="text-xs text-[#0369A1]">Manage diagnostic kit vendors, reagent stockists, consumables, and reference-lab partners</p>
              </div>
            </div>
            {canCreate && onSaveDistributor && (
              <button
                onClick={() => {
                  setEditingLabDist(null);
                  setLabDistForm({
                    status: 'Active',
                    paymentTerms: 'Net 30',
                    openingBalance: 0,
                    distributorType: 'Laboratory',
                  });
                  setLabDistModal(true);
                }}
                className={btnPrimaryCls}
              >
                <Plus className="w-4 h-4" /> Add Lab Distributor
              </button>
            )}
          </div>

          {labDistributors.length === 0 ? (
            <EmptyState
              icon={<Truck className="w-5 h-5" />}
              title="No laboratory distributors yet"
              description="Add reagent suppliers, diagnostic kit vendors, or reference lab partners to manage contacts, GSTIN, and payments here."
              action={
                canCreate && onSaveDistributor ? (
                  <button
                    onClick={() => {
                      setEditingLabDist(null);
                      setLabDistForm({ status: 'Active', paymentTerms: 'Net 30', openingBalance: 0, distributorType: 'Laboratory' });
                      setLabDistModal(true);
                    }}
                    className={btnPrimaryCls}
                  >
                    <Plus className="w-4 h-4" /> Add First Lab Distributor
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {labDistributors.map((d) => (
                <DistributorCard
                  key={d.id}
                  distributor={d}
                  purchases={purchases}
                  expenses={expenses}
                  context="lab"
                  canCreate={canCreate}
                  canEdit={canEdit}
                  onAddBill={onAddDistributorBill ? (dist) => setBillLabDist(dist) : undefined}
                  onAddPayment={onAddDistributorPayment ? (dist) => setPayLabDist(dist) : undefined}
                  onViewHistory={(dist, t) => setLabHistoryState({ dist, tab: t })}
                  onEdit={
                    onSaveDistributor
                      ? (dist) => {
                          setEditingLabDist(dist);
                          setLabDistForm({ ...dist, distributorType: dist.distributorType || 'Laboratory' });
                          setLabDistModal(true);
                        }
                      : undefined
                  }
                  onDelete={
                    onDeleteDistributor
                      ? async (dist) => {
                          try {
                            await onDeleteDistributor(dist.id);
                          } catch (err) {
                            alert(err instanceof Error ? err.message : 'Failed to delete lab distributor.');
                          }
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ORDER LAB TESTS / PACKAGES MODAL */}
      <Modal
        open={orderModal}
        onClose={() => {
          setOrderModal(false);
          onClearInitialPatient?.();
        }}
        title="Order Laboratory Tests or Packages"
        subtitle="Select one or more tests and health packages to order together for a patient"
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const pat = patients.find((p) => p.id === patientId);
            const doc = doctors.find((d) => d.id === doctorId);
            if (!pat || selectedCatalogItems.length === 0 || ordering) return;
            setOrdering(true);
            try {
              const year = new Date().getFullYear();
              const maxSeq = labOrders.reduce((max, o) => {
                const parts = (o.orderNo || '').split('-');
                const n = Number(parts[parts.length - 1]);
                return Number.isFinite(n) && n > max ? n : max;
              }, labOrders.length);
              const date = todayStr();
              const isCombined = selectedCatalogItems.length > 1;
              const combinedTestName = selectedCatalogItems
                .map((t) => t.name)
                .join(' + ')
                .slice(0, 395);
              const uniqCategories = Array.from(
                new Set(selectedCatalogItems.map((t) => t.category).filter(Boolean))
              );
              const uniqSamples = Array.from(
                new Set(selectedCatalogItems.map((t) => t.sampleType).filter(Boolean))
              );
              const combinedParams: LabParameter[] = selectedCatalogItems
                .flatMap((t) =>
                  t.parameters.map((p) => ({
                    ...p,
                    value: '',
                    flag: 'Normal' as const,
                    ...(isCombined ? { section: t.name } : {}),
                  }))
                )
                .slice(0, 120);
              const combinedTotal = selectedCatalogItems.reduce((sum, t) => sum + (Number(t.price) || 0), 0);
              const singleOrder: Omit<LabOrder, 'id' | 'createdBy'> = {
                orderNo: `LO-${year}-${String(maxSeq + 1).padStart(3, '0')}`,
                patientId: pat.id,
                patientName: pat.fullName,
                doctorId: doc?.id || '',
                doctorName: doc?.name || 'Self',
                testId: selectedCatalogItems[0].id,
                testName: combinedTestName,
                category: (uniqCategories.length === 1 ? uniqCategories[0] : 'Combined Tests').slice(0, 115),
                sampleType: (uniqSamples.join(' / ') || 'Multiple Samples').slice(0, 115),
                sampleBarcode: `SB-${Math.floor(100000 + Math.random() * 899999)}`,
                priority,
                clinicalNotes,
                sampleStatus: 'Pending Collection',
                reportStatus: 'Pending',
                parameters: combinedParams,
                hasCritical: false,
                price: combinedTotal,
                paymentStatus: orderPaymentStatus,
                orderedDate: date,
              };
              await onCreateOrder(singleOrder);
              setOrderModal(false);
              setSelectedTestIds([]);
              setCatalogQuery('');
              onClearInitialPatient?.();
            } finally {
              setOrdering(false);
            }
          }}
          className="space-y-4"
        >
          <Field label="Patient (Search by Name, Phone, or ID)" required>
            <PatientSearchPicker
              patients={patients}
              value={patientId}
              onChange={setPatientId}
              autoFocus
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Referring Doctor">
              <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={inputCls}>
                <option value="">Self / Walk-in</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Priority">
              <select value={priority} onChange={(e) => setPriority(e.target.value as LabOrder['priority'])} className={inputCls}>
                <option>Routine</option><option>Urgent</option><option>STAT</option>
              </select>
            </Field>
            <Field label="Payment Status">
              <select value={orderPaymentStatus} onChange={(e) => setOrderPaymentStatus(e.target.value as 'Paid' | 'Pending')} className={inputCls}>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
              </select>
            </Field>
          </div>

          <Field label="Select Tests & Health Packages (Multiple Allowed)" required>
            <div className="space-y-2.5">
              {/* Search & Type Filter */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                    placeholder="Search test, package, code, or category..."
                    className={`${inputCls} pl-9 pr-8`}
                  />
                  {catalogQuery && (
                    <button
                      type="button"
                      onClick={() => setCatalogQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569] cursor-pointer"
                      aria-label="Clear test search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg shrink-0">
                  {([
                    { id: 'all', label: `All (${activeCatalog.length})` },
                    { id: 'tests', label: `Tests (${singleTests.filter((t) => t.status === 'Active').length})` },
                    { id: 'packages', label: `Packages (${packages.filter((t) => t.status === 'Active').length})` },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCatalogFilter(opt.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        catalogFilter === opt.id
                          ? 'bg-white text-[#0F172A] shadow-sm'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected Summary Chips */}
              {selectedCatalogItems.length > 0 && (
                <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-lg p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0F766E]">
                      {selectedCatalogItems.length} item{selectedCatalogItems.length === 1 ? '' : 's'} selected
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        Total: {formatCurrency(selectedOrderTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedTestIds([])}
                        className="text-[11px] font-medium text-[#DC2626] hover:underline cursor-pointer"
                      >
                        Clear all
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCatalogItems.map((t) => (
                      <span
                        key={t.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white border border-[#99F6E4] rounded-md text-[#0F172A]"
                      >
                        {isPackageItem(t) && (
                          <span className="font-mono text-[10px] font-semibold text-[#7C3AED]">PKG</span>
                        )}
                        <span className="truncate max-w-[180px]">{t.name}</span>
                        <span className="font-mono text-[11px] text-[#0F766E] tabular-nums">{formatCurrency(t.price)}</span>
                        <button
                          type="button"
                          onClick={() => toggleTestSelection(t.id)}
                          className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                          aria-label={`Remove ${t.name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Scrollable Checkbox Catalog */}
              <div className="border border-[#E2E8F0] rounded-lg bg-white max-h-60 overflow-y-auto divide-y divide-[#F1F5F9]">
                {filteredCatalog.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[#64748B]">
                    No active tests or packages found{catalogQuery ? ` matching "${catalogQuery}"` : ''}.
                  </div>
                ) : (
                  filteredCatalog.map((t) => {
                    const checked = selectedTestIds.includes(t.id);
                    const isPkg = isPackageItem(t);
                    return (
                      <label
                        key={t.id}
                        className={`flex items-center gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                          checked ? 'bg-[#F0FDFA]' : 'hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTestSelection(t.id)}
                          className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            {isPkg && (
                              <span className="font-mono text-[10px] font-semibold text-[#7C3AED] shrink-0">
                                PKG
                              </span>
                            )}
                            <span className="text-sm font-medium text-[#0F172A] truncate">
                              {t.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                            <span className="font-mono">{t.testCode}</span> · {t.category} · {t.sampleType} · {t.parameters.length} param{t.parameters.length === 1 ? '' : 's'}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums shrink-0">
                          {formatCurrency(t.price)}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </Field>

          <Field label="Clinical Notes (applies to selected orders)">
            <textarea rows={2} value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} className={inputCls} placeholder="Fasting status, clinical indication, special instructions..." />
          </Field>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9]">
            <div className="text-xs text-[#64748B]">
              {selectedCatalogItems.length > 0 ? (
                <>
                  Ordering <strong className="text-[#0F172A]">{selectedCatalogItems.length}</strong> test{selectedCatalogItems.length === 1 ? '' : 's'}/package{selectedCatalogItems.length === 1 ? '' : 's'} ·{' '}
                  <span className="font-mono font-semibold text-[#0F766E] tabular-nums">{formatCurrency(selectedOrderTotal)}</span>
                </>
              ) : (
                'Tick one or more tests or packages above'
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => { setOrderModal(false); onClearInitialPatient?.(); }} className={btnSecondaryCls}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={ordering || !patientId || selectedCatalogItems.length === 0}
                className={btnPrimaryCls}
              >
                {ordering
                  ? 'Creating...'
                  : selectedCatalogItems.length > 1
                  ? `Create Combined Order (${selectedCatalogItems.length}) · ${formatCurrency(selectedOrderTotal)}`
                  : 'Create Order & Label'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ON-SCREEN REPORT VIEWER MODAL */}
      <Modal
        open={Boolean(viewOrder)}
        onClose={() => setViewOrder(null)}
        title={`Lab Report · ${viewOrder?.orderNo || ''}`}
        subtitle={viewOrder ? `${viewOrder.patientName} · ${viewOrder.testName}` : ''}
        maxWidth="max-w-2xl"
      >
        {viewOrder && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3">
              <div>
                <div className="text-[#94A3B8]">Barcode</div>
                <div className="font-mono font-medium text-[#0F172A]">{viewOrder.sampleBarcode || '-'}</div>
              </div>
              <div>
                <div className="text-[#94A3B8]">Sample Status</div>
                <div className="font-medium text-[#0F172A]">{viewOrder.sampleStatus}</div>
              </div>
              <div>
                <div className="text-[#94A3B8]">Report Status</div>
                <StatusText status={viewOrder.reportStatus} />
              </div>
              <div>
                <div className="text-[#94A3B8]">Fee / Payment</div>
                <div className="font-mono font-medium text-[#0F172A]">{formatCurrency(viewOrder.price)} · {viewOrder.paymentStatus || 'Pending'}</div>
              </div>
            </div>

            <div className="border border-[#E2E8F0] rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-[#64748B]">
                    <th className="py-2 px-3 font-medium">Parameter</th>
                    <th className="py-2 px-3 font-medium text-right">Result</th>
                    <th className="py-2 px-3 font-medium">Unit</th>
                    <th className="py-2 px-3 font-medium">Ref Range</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewOrder.parameters || []).map((p, idx, arr) => {
                    const showSection = Boolean(p.section) && (idx === 0 || arr[idx - 1].section !== p.section);
                    return (
                      <React.Fragment key={idx}>
                        {showSection && (
                          <tr className="bg-[#F0FDFA] border-b border-[#CCFBF1]">
                            <td colSpan={4} className="py-1.5 px-3 text-[11px] font-semibold text-[#0F766E]">
                              {p.section}
                            </td>
                          </tr>
                        )}
                        <tr className="border-b border-[#F1F5F9] last:border-b-0">
                          <td className="py-2 px-3 font-medium text-[#0F172A]">{p.name}</td>
                          <td className="py-2 px-3 font-mono text-right tabular-nums font-medium text-[#0F172A]">{p.value || '—'}</td>
                          <td className="py-2 px-3 font-mono text-[#64748B]">{p.unit || '-'}</td>
                          <td className="py-2 px-3 font-mono text-[#64748B]">{p.refRange || '-'}</td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {viewOrder.remarks && (
              <div className="text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3">
                <div className="font-semibold text-[#0F172A] mb-0.5">Clinical Remarks</div>
                <div className="text-[#475569]">{viewOrder.remarks}</div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] pt-1">
              <span>Tech: {viewOrder.technicianName || 'Lab Desk'} · Verified: {viewOrder.verifiedBy || 'Pending'}</span>
              <div className="flex items-center gap-2">
                {canEdit && (!['Released', 'Cancelled'].includes(viewOrder.reportStatus) || canApprove) && (
                  <button
                    onClick={() => {
                      const ord = viewOrder;
                      setViewOrder(null);
                      openResultEntry(ord);
                    }}
                    className={btnSecondaryCls}
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit Report Data
                  </button>
                )}
                <button
                  onClick={() => printLabReportPdf(viewOrder, patients.find((p) => p.id === viewOrder.patientId))}
                  className={btnSecondaryCls}
                >
                  <Printer className="w-3.5 h-3.5" /> Print Report
                </button>
                <button
                  onClick={() => downloadLabReportPdf(viewOrder, patients.find((p) => p.id === viewOrder.patientId))}
                  className={btnPrimaryCls}
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* RESULT ENTRY & EDIT REPORT MODAL */}
      <Modal
        open={Boolean(resultOrder)}
        onClose={() => setResultOrder(null)}
        title={`Edit Lab Report · ${resultOrder?.orderNo || ''}`}
        subtitle={resultOrder ? `${resultOrder.patientName} · ${resultOrder.testName}` : ''}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          {/* Order Metadata Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
            <Field label="Sample Status">
              <select value={editSampleStatus} onChange={(e) => setEditSampleStatus(e.target.value as LabOrder['sampleStatus'])} className={`${inputCls} py-1.5 text-xs`}>
                <option>Pending Collection</option>
                <option>Collected</option>
                <option>Accepted</option>
                <option>Rejected</option>
              </select>
            </Field>
            <Field label="Payment">
              <select value={editPaymentStatus} onChange={(e) => setEditPaymentStatus(e.target.value as 'Paid' | 'Pending')} className={`${inputCls} py-1.5 text-xs`}>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
              </select>
            </Field>
            <Field label="Priority">
              <select value={editPriority} onChange={(e) => setEditPriority(e.target.value as LabOrder['priority'])} className={`${inputCls} py-1.5 text-xs`}>
                <option>Routine</option><option>Urgent</option><option>STAT</option>
              </select>
            </Field>
            <Field label="Price (INR)">
              <input type="number" min={0} value={editOrderPrice} onChange={(e) => setEditOrderPrice(Number(e.target.value))} className={`${inputCls} py-1.5 text-xs font-mono`} />
            </Field>
            <Field label="Referring Dr.">
              <select value={editOrderDoctorId} onChange={(e) => setEditOrderDoctorId(e.target.value)} className={`${inputCls} py-1.5 text-xs`}>
                <option value="">Self</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
          </div>

          {/* Editable Parameters Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A]">Parameters & Results ({paramDraft.length}/120)</span>
              {paramDraft.length < 120 && (
                <button
                  type="button"
                  onClick={() => setParamDraft((p) => [...p, { name: '', unit: '', refRange: '', value: '', flag: 'Normal' }])}
                  className="text-xs font-medium text-[#0F766E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Parameter Row
                </button>
              )}
            </div>

            <div className="hidden sm:grid grid-cols-12 gap-2 text-[11px] font-medium text-[#64748B] px-1">
              <span className="col-span-4">Parameter</span>
              <span className="col-span-3">Result</span>
              <span className="col-span-2">Unit</span>
              <span className="col-span-2">Ref Range</span>
              <span className="col-span-1 text-right">Del</span>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {paramDraft.map((p, idx, arr) => {
                const showSection = Boolean(p.section) && (idx === 0 || arr[idx - 1].section !== p.section);
                return (
                <React.Fragment key={idx}>
                  {showSection && (
                    <div className="px-2.5 py-1 mt-1 rounded bg-[#F0FDFA] border border-[#CCFBF1] text-[11px] font-semibold text-[#0F766E]">
                      {p.section}
                    </div>
                  )}
                  <div className="grid grid-cols-12 gap-2 items-center text-xs">
                  <input
                    value={p.name}
                    onChange={(e) => {
                      const next = [...paramDraft];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setParamDraft(next);
                    }}
                    placeholder="Parameter"
                    className={`${inputCls} col-span-6 sm:col-span-4 py-1.5 text-xs`}
                  />
                  <input
                    value={p.value || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const next = [...paramDraft];
                      next[idx] = { ...next[idx], value: val, flag: evaluateLabFlag(val, next[idx].refRange) };
                      setParamDraft(next);
                    }}
                    placeholder="Value"
                    className={`${inputCls} col-span-6 sm:col-span-3 py-1.5 text-xs font-mono`}
                  />
                  <input
                    value={p.unit || ''}
                    onChange={(e) => {
                      const next = [...paramDraft];
                      next[idx] = { ...next[idx], unit: e.target.value };
                      setParamDraft(next);
                    }}
                    placeholder="Unit"
                    className={`${inputCls} col-span-5 sm:col-span-2 py-1.5 text-xs font-mono`}
                  />
                  <input
                    value={p.refRange || ''}
                    onChange={(e) => {
                      const ref = e.target.value;
                      const next = [...paramDraft];
                      next[idx] = { ...next[idx], refRange: ref, flag: evaluateLabFlag(next[idx].value || '', ref) };
                      setParamDraft(next);
                    }}
                    placeholder="Ref range"
                    className={`${inputCls} col-span-6 sm:col-span-2 py-1.5 text-xs font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setParamDraft((arr) => arr.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-end p-1 text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                    title="Remove row"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                </React.Fragment>
                );
              })}
            </div>
          </div>

          <Field label="Pathologist / Technician Remarks">
            <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} className={inputCls} />
          </Field>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button onClick={() => handleSaveResults('Entered')} className={btnSecondaryCls}>Save as Entered</button>
            <button onClick={() => handleSaveResults('Pending Verification')} className={btnSecondaryCls}>Submit for Verification</button>
            {canApprove && (
              <button onClick={() => handleSaveResults('Released')} className={btnPrimaryCls}>Verify, Approve & Release</button>
            )}
          </div>
        </div>
      </Modal>

      {/* TEST MASTER CREATE / EDIT MODAL */}
      <Modal
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title={editingTestId ? 'Edit Laboratory Test' : 'Add Laboratory Test Master'}
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cleanParams = testForm.parameters
              .filter((p) => p.name.trim())
              .slice(0, 25)
              .map((p) => ({
                name: p.name.trim(),
                unit: (p.unit || '').trim(),
                refRange: (p.refRange || '').trim() || '-',
                inputType: p.inputType || 'number',
              }));
            await onSaveTest(
              {
                testCode: testForm.testCode.trim() || `LAB-${String(singleTests.length + 1).padStart(3, '0')}`,
                name: testForm.name.trim(),
                category: testForm.category,
                department: 'Single Test',
                sampleType: testForm.sampleType,
                specimenReq: testForm.specimenReq.trim(),
                price: Math.max(0, Number(testForm.price) || 0),
                processingTime: testForm.processingTime.trim(),
                instructions: testForm.instructions.trim(),
                status: testForm.status,
                parameters: cleanParams.length > 0 ? cleanParams : [{ name: 'Result', unit: '', refRange: '-', inputType: 'number' }],
              },
              editingTestId || undefined
            );
            setTestModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field label="Test Name" required>
                <input required value={testForm.name} onChange={(e) => setTestForm({ ...testForm, name: e.target.value })} placeholder="e.g. HbA1c, CBC, Thyroid Profile" className={inputCls} />
              </Field>
            </div>
            <Field label="Test Code" required>
              <input required value={testForm.testCode} onChange={(e) => setTestForm({ ...testForm, testCode: e.target.value })} className={`${inputCls} font-mono text-xs`} />
            </Field>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Category">
              <select value={testForm.category} onChange={(e) => setTestForm({ ...testForm, category: e.target.value })} className={inputCls}>
                {LAB_CATEGORIES.filter((c) => c !== 'Health Package').map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Sample Type">
              <select value={testForm.sampleType} onChange={(e) => setTestForm({ ...testForm, sampleType: e.target.value })} className={inputCls}>
                {SAMPLE_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Price (INR)" required>
              <input type="number" min={0} required value={testForm.price} onChange={(e) => setTestForm({ ...testForm, price: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Status">
              <select value={testForm.status} onChange={(e) => setTestForm({ ...testForm, status: e.target.value as LabTest['status'] })} className={inputCls}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Turnaround Time">
              <input value={testForm.processingTime} onChange={(e) => setTestForm({ ...testForm, processingTime: e.target.value })} placeholder="4 hours / Same day" className={inputCls} />
            </Field>
            <Field label="Specimen / Preparation">
              <input value={testForm.specimenReq} onChange={(e) => setTestForm({ ...testForm, specimenReq: e.target.value })} placeholder="e.g. 2 mL Fluoride plasma, Fasting" className={inputCls} />
            </Field>
          </div>

          {/* Dynamic Parameters Editor */}
          <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A]">Parameters ({testForm.parameters.length}/25)</span>
              {testForm.parameters.length < 25 && (
                <button
                  type="button"
                  onClick={() =>
                    setTestForm((prev) => ({
                      ...prev,
                      parameters: [...prev.parameters, { name: '', unit: '', refRange: '', inputType: 'number' }],
                    }))
                  }
                  className="text-xs font-medium text-[#0F766E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Parameter
                </button>
              )}
            </div>
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {testForm.parameters.map((p, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    value={p.name}
                    onChange={(e) => {
                      const next = [...testForm.parameters];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setTestForm({ ...testForm, parameters: next });
                    }}
                    placeholder="Parameter name"
                    className={`${inputCls} col-span-4 py-1.5 text-xs`}
                  />
                  <input
                    value={p.unit}
                    onChange={(e) => {
                      const next = [...testForm.parameters];
                      next[idx] = { ...next[idx], unit: e.target.value };
                      setTestForm({ ...testForm, parameters: next });
                    }}
                    placeholder="Unit"
                    className={`${inputCls} col-span-2 py-1.5 text-xs font-mono`}
                  />
                  <input
                    value={p.refRange}
                    onChange={(e) => {
                      const next = [...testForm.parameters];
                      next[idx] = { ...next[idx], refRange: e.target.value };
                      setTestForm({ ...testForm, parameters: next });
                    }}
                    placeholder="e.g. 70 - 100"
                    className={`${inputCls} col-span-4 py-1.5 text-xs font-mono`}
                  />
                  <div className="col-span-2 flex items-center justify-end gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        const next = [...testForm.parameters];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        setTestForm({ ...testForm, parameters: next });
                      }}
                      className="p-1 text-[#94A3B8] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === testForm.parameters.length - 1}
                      onClick={() => {
                        const next = [...testForm.parameters];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        setTestForm({ ...testForm, parameters: next });
                      }}
                      className="p-1 text-[#94A3B8] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    {testForm.parameters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setTestForm((prev) => ({ ...prev, parameters: prev.parameters.filter((_, i) => i !== idx) }))}
                        className="p-1 text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Field label="Instructions / Notes">
            <input value={testForm.instructions} onChange={(e) => setTestForm({ ...testForm, instructions: e.target.value })} placeholder="Optional report footer or prep note" className={inputCls} />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTestModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>{editingTestId ? 'Save Changes' : 'Add Test'}</button>
          </div>
        </form>
      </Modal>

      {/* PACKAGE CREATE / EDIT MODAL */}
      <Modal
        open={pkgModalOpen}
        onClose={() => setPkgModalOpen(false)}
        title={editingPkgId ? 'Edit Lab Health Package' : 'Create Lab Health Package'}
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const params = mergedPackageParams.filter((p) => p.name.trim()).slice(0, 25);
            await onSaveTest(
              {
                testCode: pkgForm.testCode.trim() || `PKG-${String(packages.length + 1).padStart(3, '0')}`,
                name: pkgForm.name.trim(),
                category: 'Health Package',
                department: 'Package',
                sampleType: pkgForm.sampleType,
                specimenReq: pkgForm.specimenReq.trim(),
                price: Math.max(0, Number(pkgForm.price) || 0),
                processingTime: pkgForm.processingTime.trim(),
                instructions: pkgForm.instructions.trim(),
                status: pkgForm.status,
                parameters: params.length > 0 ? params : [{ name: 'Package Result', unit: '', refRange: '-', inputType: 'text' }],
              },
              editingPkgId || undefined
            );
            setPkgModalOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field label="Package Name" required>
                <input required value={pkgForm.name} onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })} placeholder="e.g. Comprehensive Diabetes Panel" className={inputCls} />
              </Field>
            </div>
            <Field label="Package Code" required>
              <input required value={pkgForm.testCode} onChange={(e) => setPkgForm({ ...pkgForm, testCode: e.target.value })} className={`${inputCls} font-mono text-xs`} />
            </Field>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Package Price (INR)" required>
              <input type="number" min={0} required value={pkgForm.price} onChange={(e) => setPkgForm({ ...pkgForm, price: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Sample Type">
              <select value={pkgForm.sampleType} onChange={(e) => setPkgForm({ ...pkgForm, sampleType: e.target.value })} className={inputCls}>
                {SAMPLE_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Turnaround">
              <input value={pkgForm.processingTime} onChange={(e) => setPkgForm({ ...pkgForm, processingTime: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Status">
              <select value={pkgForm.status} onChange={(e) => setPkgForm({ ...pkgForm, status: e.target.value as LabTest['status'] })} className={inputCls}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
          </div>

          {/* Bundle existing tests */}
          <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0F172A]">Select Tests to Include in Package</span>
              {pkgSelectedMrp > 0 && (
                <span className="font-mono text-[#64748B]">
                  Individual Total: {formatCurrency(pkgSelectedMrp)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              {singleTests.map((t) => {
                const checked = pkgForm.selectedTestIds.includes(t.id);
                return (
                  <label key={t.id} className="flex items-center justify-between gap-2 text-xs px-2 py-1 rounded hover:bg-white cursor-pointer">
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...pkgForm.selectedTestIds, t.id]
                            : pkgForm.selectedTestIds.filter((id) => id !== t.id);
                          setPkgForm({ ...pkgForm, selectedTestIds: next });
                        }}
                        className="rounded border-[#CBD5E1] text-[#0F766E] focus:ring-[#0F766E]"
                      />
                      <span className="truncate text-[#0F172A]">{t.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B] shrink-0">{formatCurrency(t.price)}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Package Parameter Preview / Custom Editing */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0F172A]">Included Parameters ({mergedPackageParams.length}/25)</span>
              {pkgForm.customParams.length < 25 && (
                <button
                  type="button"
                  onClick={() =>
                    setPkgForm((prev) => ({
                      ...prev,
                      customParams: [...prev.customParams, { name: '', unit: '', refRange: '', inputType: 'number' }],
                    }))
                  }
                  className="text-xs font-medium text-[#0F766E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Custom Row
                </button>
              )}
            </div>
            {pkgForm.customParams.length > 0 && (
              <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                {pkgForm.customParams.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={p.name}
                      onChange={(e) => {
                        const next = [...pkgForm.customParams];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setPkgForm({ ...pkgForm, customParams: next });
                      }}
                      placeholder="Parameter"
                      className={`${inputCls} col-span-5 py-1 text-xs`}
                    />
                    <input
                      value={p.unit}
                      onChange={(e) => {
                        const next = [...pkgForm.customParams];
                        next[idx] = { ...next[idx], unit: e.target.value };
                        setPkgForm({ ...pkgForm, customParams: next });
                      }}
                      placeholder="Unit"
                      className={`${inputCls} col-span-2 py-1 text-xs font-mono`}
                    />
                    <input
                      value={p.refRange}
                      onChange={(e) => {
                        const next = [...pkgForm.customParams];
                        next[idx] = { ...next[idx], refRange: e.target.value };
                        setPkgForm({ ...pkgForm, customParams: next });
                      }}
                      placeholder="Ref range"
                      className={`${inputCls} col-span-4 py-1 text-xs font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => setPkgForm((prev) => ({ ...prev, customParams: prev.customParams.filter((_, i) => i !== idx) }))}
                      className="col-span-1 flex justify-end text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Field label="Description / Included Tests Summary">
            <input value={pkgForm.instructions} onChange={(e) => setPkgForm({ ...pkgForm, instructions: e.target.value })} placeholder="e.g. Includes HbA1c, FBS, PPBS, Lipid Profile & Creatinine" className={inputCls} />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPkgModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>{editingPkgId ? 'Save Package' : 'Create Package'}</button>
          </div>
        </form>
      </Modal>
      {/* LAB DISTRIBUTOR CREATE / EDIT MODAL */}
      <Modal open={labDistModal} onClose={() => setLabDistModal(false)} title={editingLabDist ? 'Edit Lab Distributor' : 'Add Lab Distributor'} maxWidth="max-w-xl">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (onSaveDistributor) {
              await onSaveDistributor({ ...labDistForm, distributorType: labDistForm.distributorType || 'Laboratory' }, editingLabDist?.id);
            }
            setLabDistModal(false);
          }}
          className="space-y-3.5"
        >
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Company Name" required><input required value={labDistForm.companyName || ''} onChange={(e) => setLabDistForm({ ...labDistForm, companyName: e.target.value })} className={inputCls} /></Field>
            <Field label="Distributor Type" required>
              <select
                value={labDistForm.distributorType || 'Laboratory'}
                onChange={(e) => setLabDistForm({ ...labDistForm, distributorType: e.target.value as 'Pharmacy' | 'Laboratory' | 'Both' })}
                className={inputCls}
              >
                <option value="Laboratory">Laboratory (Reagents &amp; Kits)</option>
                <option value="Both">Both Laboratory &amp; Pharmacy</option>
              </select>
            </Field>
            <Field label="Contact Person"><input value={labDistForm.contactPerson || ''} onChange={(e) => setLabDistForm({ ...labDistForm, contactPerson: e.target.value })} className={inputCls} /></Field>
            <Field label="Phone" required><input required value={labDistForm.phone || ''} onChange={(e) => setLabDistForm({ ...labDistForm, phone: e.target.value })} className={inputCls} /></Field>
            <Field label="GSTIN"><input value={labDistForm.gstin || ''} onChange={(e) => setLabDistForm({ ...labDistForm, gstin: e.target.value })} className={inputCls} /></Field>
            <Field label="License / Reg No"><input value={labDistForm.drugLicenseNo || ''} onChange={(e) => setLabDistForm({ ...labDistForm, drugLicenseNo: e.target.value })} className={inputCls} /></Field>
            <Field label="Payment Terms"><input value={labDistForm.paymentTerms || 'Net 30'} onChange={(e) => setLabDistForm({ ...labDistForm, paymentTerms: e.target.value })} className={inputCls} /></Field>
            <Field label="Opening Balance (INR)"><input type="number" value={labDistForm.openingBalance ?? 0} onChange={(e) => setLabDistForm({ ...labDistForm, openingBalance: Number(e.target.value) })} className={inputCls} /></Field>
            <Field label="Reagents / Kits / Supplies" className="sm:col-span-2">
              <input value={labDistForm.supplyNotes || ''} onChange={(e) => setLabDistForm({ ...labDistForm, supplyNotes: e.target.value })} placeholder="e.g. HbA1c cartridges, EDTA vacutainers, biochemistry reagents..." className={inputCls} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLabDistModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Lab Distributor</button>
          </div>
        </form>
      </Modal>

      {onAddDistributorBill && (
        <DistributorBillModal
          distributor={billLabDist}
          existingPurchasesCount={purchases.length}
          onClose={() => setBillLabDist(null)}
          onSubmit={onAddDistributorBill}
        />
      )}

      {onAddDistributorPayment && (
        <DistributorPaymentModal
          distributor={payLabDist}
          purchases={purchases}
          expenses={expenses}
          onClose={() => setPayLabDist(null)}
          onSubmit={onAddDistributorPayment}
        />
      )}

      <DistributorHistoryModal
        distributor={labHistoryState?.dist || null}
        initialTab={labHistoryState?.tab || 'items'}
        purchases={purchases}
        expenses={expenses}
        canCreate={canCreate}
        canEdit={canEdit}
        onAddBill={onAddDistributorBill ? (d) => setBillLabDist(d) : undefined}
        onAddPayment={onAddDistributorPayment ? (d) => setPayLabDist(d) : undefined}
        onClose={() => setLabHistoryState(null)}
      />

      {/* IMPORT TEST MASTER MODAL */}
      <Modal
        open={importMasterOpen}
        onClose={() => setImportMasterOpen(false)}
        title="Import Tests into Test Master"
        subtitle="Upload a JSON or Excel (.xlsx) file previously exported from Test Master"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <label className={btnPrimaryCls}>
              <Upload className="w-4 h-4" /> Choose File (.json / .xlsx / .csv)
              <input
                type="file"
                accept=".json,.xlsx,.xls,.csv"
                onChange={handleImportMasterFile}
                className="hidden"
              />
            </label>
            <div className="text-xs text-[#64748B]">
              {importMasterFileName ? (
                <span className="font-mono text-[#0F172A]">{importMasterFileName}</span>
              ) : (
                'Supports lossless JSON or 2-sheet Excel (Tests + Parameters)'
              )}
            </div>
          </div>

          {importMasterError && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
              {importMasterError}
            </div>
          )}

          {importMasterTests.length > 0 && (() => {
            const matchCount = importMasterTests.filter((t) => Boolean(findExistingTestMatch(t))).length;
            const newCount = importMasterTests.length - matchCount;
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#475569] font-mono tabular-nums">
                    Parsed <strong className="text-[#0F172A]">{importMasterTests.length}</strong> test(s):{' '}
                    <strong className="text-[#0F766E]">{newCount}</strong> new ·{' '}
                    <strong className="text-[#B45309]">{matchCount}</strong> already in Test Master
                  </span>
                  {matchCount > 0 && (
                    <div className="flex items-center gap-1 p-0.5 bg-[#F1F5F9] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setImportMasterMode('skip')}
                        className={`px-2.5 py-1 rounded-md cursor-pointer ${importMasterMode === 'skip' ? 'bg-white text-[#0F172A] shadow-sm font-medium' : 'text-[#64748B]'}`}
                      >
                        Skip Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportMasterMode('update')}
                        className={`px-2.5 py-1 rounded-md cursor-pointer ${importMasterMode === 'update' ? 'bg-white text-[#0F172A] shadow-sm font-medium' : 'text-[#64748B]'}`}
                      >
                        Update Existing
                      </button>
                    </div>
                  )}
                </div>

                <div className="max-h-64 overflow-y-auto border border-[#E2E8F0] rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                      <tr>
                        <th className="py-2 px-3 text-left font-medium">Code</th>
                        <th className="py-2 px-3 text-left font-medium">Test Name</th>
                        <th className="py-2 px-3 text-left font-medium">Category</th>
                        <th className="py-2 px-3 text-right font-medium">Params</th>
                        <th className="py-2 px-3 text-right font-medium">Price</th>
                        <th className="py-2 px-3 text-left font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {importMasterTests.map((t, idx) => {
                        const ex = findExistingTestMatch(t);
                        const actionLabel = ex ? (importMasterMode === 'skip' ? 'Skip' : 'Update') : 'Add New';
                        return (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-mono text-[#475569]">{t.testCode || '-'}</td>
                            <td className="py-2 px-3 font-medium text-[#0F172A]">{t.name}</td>
                            <td className="py-2 px-3 text-[#64748B]">{t.category}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{(t.parameters || []).length}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(Number(t.price) || 0)}</td>
                            <td className={`py-2 px-3 font-medium ${actionLabel === 'Skip' ? 'text-[#94A3B8]' : actionLabel === 'Update' ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                              {actionLabel}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button type="button" onClick={() => setImportMasterOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button
              type="button"
              disabled={
                importingMaster ||
                importMasterTests.length === 0 ||
                (importMasterMode === 'skip' && importMasterTests.every((t) => Boolean(findExistingTestMatch(t))))
              }
              onClick={runImportMaster}
              className={btnPrimaryCls}
            >
              {importingMaster ? 'Importing...' : 'Import to Test Master'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function MiniStat({
  label,
  value,
  danger,
  tone = 'teal',
}: {
  label: string;
  value: string | number;
  danger?: boolean;
  tone?: 'teal' | 'sky' | 'indigo' | 'emerald' | 'amber' | 'rose';
}) {
  const palette = {
    teal: 'bg-[#F0FDFA] border-[#CCFBF1] text-[#0F766E]',
    sky: 'bg-[#F0F9FF] border-[#BAE6FD] text-[#0369A1]',
    indigo: 'bg-[#EEF2FF] border-[#C7D2FE] text-[#4338CA]',
    emerald: 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]',
    amber: 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
    rose: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  }[tone];
  return (
    <div className={`border rounded-2xl p-4 ${palette}`}>
      <div className="text-[11px] font-medium opacity-85">{label}</div>
      <div className={`text-lg font-mono font-semibold tabular-nums mt-1 ${danger ? 'text-[#B91C1C]' : 'text-[#0F172A]'}`}>
        {value}
      </div>
    </div>
  );
}
