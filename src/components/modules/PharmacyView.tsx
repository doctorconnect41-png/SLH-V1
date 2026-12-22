import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Download,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  RotateCcw,
  Printer,
  ClipboardCheck,
  Truck,
  Wallet,
  Pencil,
  Banknote,
  Smartphone,
  Clock,
  IndianRupee,
} from 'lucide-react';
import {
  Distributor,
  Expense,
  Invoice,
  LineItem,
  Medicine,
  Patient,
  PharmacyPurchase,
  PharmacySale,
  SplitPayment,
  StockLog,
} from '../../lib/types';
import {
  DiscountInput,
  DiscountMode,
  computeDiscountAmount,
} from '../ui/DiscountInput';
import {
  DistributorCard,
  DistributorBillModal,
  DistributorPaymentModal,
  DistributorHistoryModal,
  DistributorBillPayload,
  DistributorPaymentPayload,
} from './DistributorCardPanel';
import { todayStr } from '../../lib/firebase';
import { downloadPharmacySalePdf, downloadPharmacyThermalPdf } from '../../lib/pdf';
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

type Tab = 'overview' | 'pos' | 'inventory' | 'purchases' | 'distributors' | 'alerts' | 'sales' | 'audit';

interface Props {
  medicines: Medicine[];
  sales: PharmacySale[];
  purchases: PharmacyPurchase[];
  distributors: Distributor[];
  expenses?: Expense[];
  invoices?: Invoice[];
  patients: Patient[];
  stockLogs: StockLog[];
  staffName: string;
  onSaveMedicine: (m: Partial<Medicine>, id?: string) => Promise<void>;
  onCreateSale: (
    sale: Omit<PharmacySale, 'id' | 'createdBy'>,
    stockUpdates: { id: string; newQty: number; newLooseQty?: number }[]
  ) => Promise<void>;
  onReturnSale: (sale: PharmacySale, reason: string) => Promise<void>;
  onCreatePurchase: (p: Omit<PharmacyPurchase, 'id' | 'createdBy'>, medId: string, addQty: number) => Promise<void>;
  onAdjustStock: (med: Medicine, newQty: number, actionType: StockLog['actionType'], reason: string) => Promise<void>;
  onSaveDistributor?: (d: Partial<Distributor>, id?: string) => Promise<void>;
  onAddDistributorBill?: (payload: DistributorBillPayload) => Promise<void>;
  onAddDistributorPayment?: (payload: DistributorPaymentPayload) => Promise<void>;
  onImportMedicines?: (rows: Record<string, unknown>[]) => Promise<void>;
  onDeleteMedicine?: (id: string) => Promise<void>;
  onNotify?: (message: string) => void;
  onError?: (message: string) => void;
  canCreate: boolean;
  canEdit: boolean;
  canDelete?: boolean;
  canExport?: boolean;
  canSeeFinance: boolean;
}

export function PharmacyView({
  medicines,
  sales,
  purchases,
  distributors,
  expenses = [],
  invoices = [],
  patients,
  stockLogs,
  staffName,
  onSaveMedicine,
  onCreateSale,
  onReturnSale,
  onCreatePurchase,
  onAdjustStock,
  onSaveDistributor,
  onAddDistributorBill,
  onAddDistributorPayment,
  onImportMedicines,
  onDeleteMedicine,
  onNotify,
  onError,
  canCreate,
  canEdit,
  canDelete = false,
  canExport = false,
  canSeeFinance,
}: Props) {
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState('');
  const [salesQuery, setSalesQuery] = useState('');

  const filteredSales = useMemo(() => {
    const q = salesQuery.trim().toLowerCase();
    if (!q) return sales;
    const digits = q.replace(/\D/g, '');
    return sales.filter((s) => {
      const pat = patients.find((p) => p.id === s.patientId);
      const hay = `${s.invoiceNo} ${s.patientName} ${s.saleDate} ${s.paymentMode} ${pat?.patientCode || ''} ${pat?.uhid || ''} ${pat?.phone || ''} ${pat?.altPhone || ''} ${pat?.whatsapp || ''}`.toLowerCase();
      if (hay.includes(q)) return true;
      if (digits.length >= 2 && [pat?.phone, pat?.altPhone, pat?.whatsapp].some((ph) => (ph || '').replace(/\D/g, '').includes(digits))) return true;
      return false;
    });
  }, [sales, salesQuery, patients]);

  const pharmacyDistributors = useMemo(
    () => distributors.filter((d) => (d.distributorType || 'Pharmacy') !== 'Laboratory'),
    [distributors]
  );

  // Distributor modal inside Pharmacy
  const [distModal, setDistModal] = useState(false);
  const [editingDist, setEditingDist] = useState<Distributor | null>(null);
  const [distForm, setDistForm] = useState<Partial<Distributor>>({
    status: 'Active',
    paymentTerms: 'Net 30',
    openingBalance: 0,
    distributorType: 'Pharmacy',
  });
  const [billDist, setBillDist] = useState<Distributor | null>(null);
  const [payDist, setPayDist] = useState<Distributor | null>(null);
  const [historyState, setHistoryState] = useState<{ dist: Distributor; tab: 'items' | 'bills' | 'payments' } | null>(null);

  // POS cart
  const [cart, setCart] = useState<
    (LineItem & { maxQty: number; expired: boolean; packPrice: number; saleUnit: 'Pack' | 'Loose'; packSize: number })[]
  >([]);
  const [posPatientId, setPosPatientId] = useState('');
  const [posWalkIn, setPosWalkIn] = useState('Walk-in Customer');
  const [posDiscountMode, setPosDiscountMode] = useState<DiscountMode>('amount');
  const [posDiscountValue, setPosDiscountValue] = useState(0);
  const [posMode, setPosMode] = useState<PharmacySale['paymentMode']>('Cash');
  const [posPaid, setPosPaid] = useState<string>('');
  const [splitCash, setSplitCash] = useState<string>('');
  const [splitUpi, setSplitUpi] = useState<string>('');
  const [splitCard, setSplitCard] = useState<string>('');
  const [splitCredit, setSplitCredit] = useState<string>('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [posError, setPosError] = useState<string | null>(null);

  // Stock Audit / Adjustment form
  const [auditMedId, setAuditMedId] = useState(medicines[0]?.id || '');
  const [auditNewQty, setAuditNewQty] = useState<string>('');
  const [auditAction, setAuditAction] = useState<StockLog['actionType']>('Physical Audit');
  const [auditReason, setAuditReason] = useState('');

  // Add Medicine Modal
  const [medModal, setMedModal] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [medForm, setMedForm] = useState<Partial<Medicine>>({ gstPercent: 12, minStock: 30, stockQty: 0, sellingPrice: 0 });

  // Add Purchase Modal
  const [purModal, setPurModal] = useState(false);
  const [purSupplierId, setPurSupplierId] = useState(pharmacyDistributors[0]?.id || '');
  const [purMedId, setPurMedId] = useState(medicines[0]?.id || '');
  const [purInvoiceNo, setPurInvoiceNo] = useState('');
  const [purQty, setPurQty] = useState(50);
  const [purPrice, setPurPrice] = useState(0);

  // Bulk Import Modal in Medicine Master
  const [bulkImportModal, setBulkImportModal] = useState(false);
  const [importRows, setImportRows] = useState<Record<string, unknown>[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importDuplicates, setImportDuplicates] = useState(0);
  const [importingStock, setImportingStock] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const now = new Date();
  const isExpired = (dateStr: string) => new Date(dateStr) < now;
  const daysToExpiry = (dateStr: string) => Math.ceil((new Date(dateStr).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

  const stats = useMemo(() => {
    const today = todayStr();
    let todaySales = 0;
    let todayCashSale = 0;
    let todayPhonePeSale = 0;
    let todayCardBankSale = 0;
    let todayDues = 0;
    let todayBillCount = 0;
    let totalCustomerDues = 0;
    const todaySalesList: PharmacySale[] = [];

    for (const s of sales) {
      if (s.status !== 'Completed') continue;
      let saleCash = 0;
      let saleUpi = 0;
      let saleCardBank = 0;
      let saleDue = 0;

      if (s.splitPayments && s.splitPayments.length > 0) {
        for (const sp of s.splitPayments) {
          const amt = Number(sp.amount) || 0;
          if (amt <= 0) continue;
          const m = (sp.mode || '').toLowerCase();
          if (m === 'credit' || m === 'due') {
            saleDue += amt;
          } else if (m === 'upi' || m.includes('phonepe') || m.includes('gpay') || m.includes('paytm')) {
            saleUpi += amt;
          } else if (m === 'card' || m === 'bank transfer' || m === 'bank') {
            saleCardBank += amt;
          } else {
            saleCash += amt;
          }
        }
      } else {
        const paid = s.paidAmount ?? (s.paymentMode === 'Credit' ? 0 : s.totalAmount);
        saleDue = Math.max(0, s.totalAmount - paid);
        if (paid > 0) {
          const m = (s.paymentMode || 'Cash').toLowerCase();
          if (m === 'upi' || m.includes('phonepe') || m.includes('gpay') || m.includes('paytm')) {
            saleUpi += paid;
          } else if (m === 'card' || m === 'bank transfer' || m === 'bank') {
            saleCardBank += paid;
          } else if (m !== 'credit') {
            saleCash += paid;
          }
        }
      }

      const linkedInv = invoices.find(
        (inv) =>
          inv.category === 'Pharmacy Charges' &&
          inv.paymentStatus !== 'Cancelled' &&
          inv.paymentStatus !== 'Refunded' &&
          (inv.notes || '').includes(s.invoiceNo)
      );
      const currentDue = linkedInv ? Math.max(0, linkedInv.balanceDue || 0) : saleDue;
      totalCustomerDues += currentDue;

      if (s.saleDate === today) {
        todayBillCount += 1;
        todaySales += s.totalAmount;
        todayCashSale += saleCash;
        todayPhonePeSale += saleUpi;
        todayCardBankSale += saleCardBank;
        todayDues += currentDue;
        todaySalesList.push(s);
      }
    }

    // Include standalone Pharmacy Charges invoices created directly in Billing (not linked from POS)
    for (const inv of invoices) {
      if (
        inv.category !== 'Pharmacy Charges' ||
        inv.paymentStatus === 'Cancelled' ||
        inv.paymentStatus === 'Refunded' ||
        (inv.notes || '').startsWith('Linked from Pharmacy Bill')
      ) {
        continue;
      }
      const invDue = Math.max(0, inv.balanceDue || 0);
      totalCustomerDues += invDue;
      if (inv.date === today) {
        todayBillCount += 1;
        todaySales += inv.totalAmount || 0;
        todayDues += invDue;
        if (inv.splitPayments && inv.splitPayments.length > 0) {
          for (const sp of inv.splitPayments) {
            const amt = Number(sp.amount) || 0;
            if (amt <= 0) continue;
            const m = (sp.mode || '').toLowerCase();
            if (m === 'upi' || m.includes('phonepe') || m.includes('gpay') || m.includes('paytm')) {
              todayPhonePeSale += amt;
            } else if (m === 'card' || m === 'bank transfer' || m === 'bank') {
              todayCardBankSale += amt;
            } else if (m !== 'credit' && m !== 'due') {
              todayCashSale += amt;
            }
          }
        } else {
          const paid = inv.paidAmount || 0;
          const m = (inv.paymentMode || 'Cash').toLowerCase();
          if (m === 'upi' || m.includes('phonepe') || m.includes('gpay') || m.includes('paytm')) {
            todayPhonePeSale += paid;
          } else if (m === 'card' || m === 'bank transfer' || m === 'bank') {
            todayCardBankSale += paid;
          } else if (m !== 'credit' && m !== 'due') {
            todayCashSale += paid;
          }
        }
      }
    }

    const totalSales = sales.filter((s) => s.status === 'Completed').reduce((s, x) => s + x.totalAmount, 0);
    const totalPurchases = purchases.reduce((s, p) => s + p.totalAmount, 0);
    const invValue = medicines.reduce((s, m) => s + (m.purchasePrice ?? m.sellingPrice * 0.65) * m.stockQty, 0);
    const lowStock = medicines.filter((m) => m.stockQty <= m.minStock);
    const expired = medicines.filter((m) => isExpired(m.expiryDate));
    const exp30 = medicines.filter((m) => { const d = daysToExpiry(m.expiryDate); return d >= 0 && d <= 30; });
    const exp60 = medicines.filter((m) => { const d = daysToExpiry(m.expiryDate); return d > 30 && d <= 60; });
    const exp90 = medicines.filter((m) => { const d = daysToExpiry(m.expiryDate); return d > 60 && d <= 90; });
    const pendingSupp = purchases.filter((p) => p.paymentStatus !== 'Paid').reduce((s, p) => s + Math.max(0, p.totalAmount - (p.paidAmount || 0)), 0);
    return {
      todaySales,
      todayCashSale,
      todayPhonePeSale,
      todayCardBankSale,
      todayDues,
      todayBillCount,
      totalCustomerDues,
      todaySalesList,
      totalSales,
      totalPurchases,
      invValue,
      lowStock,
      expired,
      exp30,
      exp60,
      exp90,
      pendingSupp,
    };
  }, [medicines, sales, purchases, invoices]);

  const parsePackSize = (packStr?: string, unitStr?: string): number => {
    const raw = (packStr || unitStr || '').trim();
    if (!raw) return 1;
    // Multi-ampoule/bottle with volume or weight on 2nd factor (e.g., "5x10ml", "1x100 ml") -> count is 1st number
    const volMul = raw.match(/(\d+)\s*[xX×*]\s*\d+(?:\.\d+)?\s*(?:ml|l|ltr|gm|g|mg|mcg|kg)\b/i);
    if (volMul) return Math.max(1, Number(volMul[1]));
    // Single bottle/tube/vial with volume or weight (e.g., "100ml", "60 ml", "30gm")
    if (/^\d+(?:\.\d+)?\s*(?:ml|l|ltr|gm|g|mg|mcg|kg)\b/i.test(raw)) return 1;
    // Standard pack multiplier (e.g., "1x10", "2x15", "10 x 10 Tabs")
    const mulMatch = raw.match(/(\d+)\s*[xX×*]\s*(\d+)/);
    if (mulMatch) return Math.max(1, Number(mulMatch[1]) * Number(mulMatch[2]));
    // Descriptive pack strings (e.g., "Strip of 10", "Pack of 15", "Box of 20")
    const ofMatch = raw.match(/\bof\s+(\d+)\b/i);
    if (ofMatch) return Math.max(1, Number(ofMatch[1]));
    // Unit-suffixed count (e.g., "10 Tabs", "15 Caps", "10's", "10 pcs")
    const unitCountMatch = raw.match(
      /\b(\d+)\s*(?:'?s|tab(?:let)?s?|cap(?:sule)?s?|units?|pcs?|pc|nos?|strip(?:s)?|sachet(?:s)?|amp(?:oule)?s?|vial(?:s)?|loz(?:enge)?s?|gum(?:s)?)\b/i
    );
    if (unitCountMatch) return Math.max(1, Number(unitCountMatch[1]));
    // Standalone integer (e.g., "10", "15")
    const pureNum = raw.match(/(?:^|\s)(\d+)(?:$|\s)/);
    if (pureNum) return Math.max(1, Number(pureNum[1]));
    return 1;
  };

  const parsePackUnits = (med: Medicine): number => parsePackSize(med.pack, med.unit);

  const computeLoosePrice = (packPrice: number, ps: number): number =>
    ps > 1 ? Number((packPrice / ps).toFixed(2)) : Number(packPrice.toFixed(2));

  const getCartUsedUnits = (medId: string, ps: number, excludeIndex?: number) =>
    cart.reduce((sum, c, i) => {
      if (i === excludeIndex || c.medicineId !== medId) return sum;
      return sum + (c.saleUnit === 'Loose' ? c.qty : c.qty * ps);
    }, 0);

  const addToCart = (med: Medicine, mode: 'Pack' | 'Loose' = 'Pack') => {
    setPosError(null);
    if (isExpired(med.expiryDate)) {
      setPosError(`Blocked: ${med.name} (Batch ${med.batchNo}) expired on ${med.expiryDate}. Expired medicine sales are prohibited.`);
      return;
    }
    const ps = parsePackUnits(med);
    const totalAvailUnits = med.stockQty * ps + (med.looseQty ?? 0);
    if (totalAvailUnits <= 0) {
      setPosError(`${med.name} is out of stock.`);
      return;
    }
    const usedUnits = getCartUsedUnits(med.id, ps);
    const unitsPerAdd = mode === 'Loose' ? 1 : ps;
    if (usedUnits + unitsPerAdd > totalAvailUnits) {
      setPosError(
        `Insufficient stock for ${med.name} (${mode}). Available: ${med.stockQty} pack(s) & ${med.looseQty ?? 0} loose.`
      );
      return;
    }
    const packSell = Number((med.sellingPrice || med.mrp || 0).toFixed(2));
    const unitPrice = mode === 'Loose' ? computeLoosePrice(packSell, ps) : packSell;

    const existingIdx = cart.findIndex((c) => c.medicineId === med.id && c.saleUnit === mode);
    if (existingIdx >= 0) {
      setCart(
        cart.map((c, idx) => {
          if (idx !== existingIdx) return c;
          const usedElsewhere = getCartUsedUnits(med.id, ps, idx);
          const rem = Math.max(1, totalAvailUnits - usedElsewhere);
          const maxForMode = mode === 'Loose' ? rem : Math.max(1, Math.floor(rem / ps));
          const nextQty = Math.min(maxForMode, c.qty + 1);
          return {
            ...c,
            qty: nextQty,
            maxQty: maxForMode,
            amount: Number((nextQty * c.unitPrice).toFixed(2)),
          };
        })
      );
    } else {
      const maxForMode =
        mode === 'Loose'
          ? Math.max(1, totalAvailUnits - usedUnits)
          : Math.max(1, Math.floor((totalAvailUnits - usedUnits) / ps));
      setCart([
        ...cart,
        {
          medicineId: med.id,
          name: med.name,
          batchNo: med.batchNo,
          expiryDate: med.expiryDate,
          qty: 1,
          unitPrice,
          packPrice: packSell,
          saleUnit: mode,
          packSize: ps,
          gstPercent: med.gstPercent ?? 12,
          amount: Number(unitPrice.toFixed(2)),
          maxQty: maxForMode,
          expired: false,
        },
      ]);
    }
  };

  const switchCartUnit = (idx: number, nextUnit: 'Pack' | 'Loose') => {
    setPosError(null);
    const item = cart[idx];
    if (!item || item.saleUnit === nextUnit) return;
    const med = medicines.find((m) => m.id === item.medicineId);
    if (!med) return;
    const ps = item.packSize || parsePackUnits(med);
    const totalAvailUnits = med.stockQty * ps + (med.looseQty ?? 0);
    const usedElsewhere = getCartUsedUnits(med.id, ps, idx);
    const remainingUnits = Math.max(0, totalAvailUnits - usedElsewhere);
    const maxAllowed = nextUnit === 'Loose' ? remainingUnits : Math.floor(remainingUnits / ps);
    if (maxAllowed <= 0) {
      setPosError(`No ${nextUnit.toLowerCase()} stock remaining for ${med.name}.`);
      return;
    }
    const nextQty = Math.min(item.qty, maxAllowed);
    const nextPrice =
      nextUnit === 'Loose'
        ? computeLoosePrice(item.packPrice, ps)
        : Number(item.packPrice.toFixed(2));

    const dupIdx = cart.findIndex((c, i) => i !== idx && c.medicineId === item.medicineId && c.saleUnit === nextUnit);
    if (dupIdx >= 0) {
      const mergedQty = Math.min(
        cart[dupIdx].qty + nextQty,
        nextUnit === 'Loose' ? totalAvailUnits : Math.floor(totalAvailUnits / ps)
      );
      setCart(
        cart
          .map((c, i) =>
            i === dupIdx
              ? { ...c, qty: mergedQty, maxQty: nextUnit === 'Loose' ? totalAvailUnits : Math.floor(totalAvailUnits / ps), amount: Number((mergedQty * c.unitPrice).toFixed(2)) }
              : c
          )
          .filter((_, i) => i !== idx)
      );
    } else {
      setCart(
        cart.map((c, i) =>
          i === idx
            ? {
                ...c,
                saleUnit: nextUnit,
                qty: nextQty,
                unitPrice: nextPrice,
                maxQty: maxAllowed,
                amount: Number((nextQty * nextPrice).toFixed(2)),
              }
            : c
        )
      );
    }
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = barcodeInput.trim().toLowerCase();
    const match = medicines.find(
      (m) => m.barcode?.toLowerCase() === q || m.medicineCode.toLowerCase() === q || m.name.toLowerCase().includes(q)
    );
    if (match) {
      addToCart(match, 'Pack');
      setBarcodeInput('');
    } else {
      setPosError(`No medicine matching "${barcodeInput}"`);
    }
  };

  const subtotal = cart.reduce((s, c) => s + c.amount, 0);
  const posDiscount = computeDiscountAmount(subtotal, posDiscountMode, posDiscountValue);
  const taxable = Math.max(0, subtotal - posDiscount);
  const gstAmount = cart.reduce((s, c) => s + (c.amount / Math.max(1, subtotal)) * taxable * ((c.gstPercent ?? 12) / 100), 0);
  const totalAmount = Math.round(taxable + gstAmount);

  const fefoMeds = useMemo(() => {
    const q = barcodeInput.trim().toLowerCase();
    const list = medicines.filter(
      (m) => !q || m.name.toLowerCase().includes(q) || (m.barcode || '').toLowerCase().includes(q) || m.batchNo.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      const aExp = isExpired(a.expiryDate) ? 1 : 0;
      const bExp = isExpired(b.expiryDate) ? 1 : 0;
      if (aExp !== bExp) return aExp - bExp;
      return (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31');
    });
  }, [medicines, barcodeInput]);

  const fefoTopByName = useMemo(() => {
    const map = new Map<string, string>();
    const counts = new Map<string, number>();
    medicines.forEach((m) => {
      if (!isExpired(m.expiryDate) && m.stockQty > 0) {
        const key = m.name.trim().toLowerCase();
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    fefoMeds.forEach((m) => {
      const key = m.name.trim().toLowerCase();
      if (!isExpired(m.expiryDate) && m.stockQty > 0 && !map.has(key) && ((counts.get(key) || 0) > 1 || daysToExpiry(m.expiryDate) <= 90)) {
        map.set(key, m.id);
      }
    });
    return new Set(map.values());
  }, [fefoMeds, medicines]);

  const splitEntries: SplitPayment[] = useMemo(() => {
    const list: SplitPayment[] = [];
    if (Number(splitCash) > 0) list.push({ mode: 'Cash', amount: Number(splitCash) });
    if (Number(splitUpi) > 0) list.push({ mode: 'UPI', amount: Number(splitUpi) });
    if (Number(splitCard) > 0) list.push({ mode: 'Card', amount: Number(splitCard) });
    if (Number(splitCredit) > 0) list.push({ mode: 'Credit', amount: Number(splitCredit) });
    return list;
  }, [splitCash, splitUpi, splitCard, splitCredit]);

  const splitTotalPaid = splitEntries
    .filter((s) => s.mode !== 'Credit')
    .reduce((acc, s) => acc + s.amount, 0);
  const splitAllocated = splitEntries.reduce((acc, s) => acc + s.amount, 0);

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setPosError(null);
    if (posMode === 'Mixed' && Math.abs(splitAllocated - totalAmount) > 0.5) {
      setPosError(`Split payment sum (${formatCurrency(splitAllocated)}) must equal net payable (${formatCurrency(totalAmount)}).`);
      return;
    }
    const pat = patients.find((p) => p.id === posPatientId);
    const paid =
      posMode === 'Mixed'
        ? splitTotalPaid
        : posPaid !== ''
          ? Number(posPaid)
          : posMode === 'Credit'
            ? 0
            : totalAmount;
    const status: PharmacySale['paymentStatus'] = paid >= totalAmount ? 'Paid' : paid > 0 ? 'Partial' : 'Pending';
    const byMedId = new Map<string, typeof cart>();
    cart.forEach((c) => {
      if (!c.medicineId) return;
      const arr = byMedId.get(c.medicineId) || [];
      arr.push(c);
      byMedId.set(c.medicineId, arr);
    });
    const updates: { id: string; newQty: number; newLooseQty?: number }[] = [];
    byMedId.forEach((rows, medId) => {
      const med = medicines.find((m) => m.id === medId);
      if (!med) return;
      const ps = parsePackUnits(med);
      const startLoose = med.looseQty ?? 0;
      const hasLooseSale = rows.some((r) => r.saleUnit === 'Loose');
      const totalUnitsSold = rows.reduce((s, r) => s + (r.saleUnit === 'Loose' ? r.qty : r.qty * ps), 0);

      if (!hasLooseSale) {
        const packsSold = rows.reduce((s, r) => s + r.qty, 0);
        updates.push({ id: med.id, newQty: Math.max(0, med.stockQty - packsSold), newLooseQty: startLoose });
      } else if (ps > 1) {
        const startTotal = med.stockQty * ps + startLoose;
        const remTotal = Math.max(0, startTotal - totalUnitsSold);
        updates.push({
          id: med.id,
          newQty: Math.floor(remTotal / ps),
          newLooseQty: remTotal % ps,
        });
      } else {
        const fromLoose = Math.min(startLoose, totalUnitsSold);
        const remFromPack = totalUnitsSold - fromLoose;
        updates.push({
          id: med.id,
          newQty: Math.max(0, med.stockQty - remFromPack),
          newLooseQty: startLoose - fromLoose,
        });
      }
    });
    await onCreateSale(
      {
        invoiceNo: `PHM-2026-${String(sales.length + 1).padStart(3, '0')}`,
        patientId: pat?.id || '',
        patientName: pat?.fullName || posWalkIn || 'Walk-in Customer',
        items: cart.map(({ maxQty: _m, expired: _e, packPrice: _pp, ...rest }) => rest),
        subtotal,
        discount: posDiscount,
        ...(posDiscount > 0 ? { discountType: posDiscountMode, discountValue: posDiscountValue } : {}),
        gstAmount: Number(gstAmount.toFixed(2)),
        totalAmount,
        paidAmount: paid,
        paymentMode: posMode,
        ...(posMode === 'Mixed' ? { splitPayments: splitEntries } : {}),
        paymentStatus: status,
        billingStaff: staffName,
        saleDate: todayStr(),
        status: 'Completed',
      },
      updates
    );
    setCart([]);
    setPosDiscountValue(0);
    setPosDiscountMode('amount');
    setPosPaid('');
    setSplitCash('');
    setSplitUpi('');
    setSplitCard('');
    setSplitCredit('');
  };

  const computeAdjRate = (rate?: number, discountPct?: number, qty?: number, freeQty?: number) => {
    const r = Number(rate) || 0;
    if (r <= 0) return 0;
    const d = Math.max(0, Number(discountPct) || 0);
    const q = Math.max(0, Number(qty) || 0);
    const f = Math.max(0, Number(freeQty) || 0);
    const netRate = r * (1 - d / 100);
    const eff = q > 0 && q + f > 0 ? (netRate * q) / (q + f) : netRate;
    return Number(eff.toFixed(2));
  };

  const computeMarginPct = (sellOrMrp?: number, effRate?: number) => {
    const s = Number(sellOrMrp) || 0;
    const r = Number(effRate) || 0;
    if (s <= 0 || r <= 0) return 0;
    return Number((((s - r) / s) * 100).toFixed(2));
  };

  const filteredMeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return medicines;
    return medicines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.composition || '').toLowerCase().includes(q) ||
        (m.genericName || '').toLowerCase().includes(q) ||
        (m.brandName || '').toLowerCase().includes(q) ||
        (m.preferredSupplierName || '').toLowerCase().includes(q) ||
        (m.hsnCode || '').toLowerCase().includes(q) ||
        (m.boxNumber || '').toLowerCase().includes(q) ||
        (m.rackNo || '').toLowerCase().includes(q) ||
        (m.manufacturer || '').toLowerCase().includes(q) ||
        (m.barcode || '').toLowerCase().includes(q) ||
        m.batchNo.toLowerCase().includes(q)
    );
  }, [medicines, search]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Shri Lakshmi Pharmacy"
        subtitle="Medicine master, batch & expiry guard, fast POS billing, purchases, and low-stock alerts"
        actions={
          <>
            {canCreate && (
              <button
                onClick={() => {
                  setPurSupplierId(pharmacyDistributors[0]?.id || '');
                  setPurMedId(medicines[0]?.id || '');
                  setPurPrice(medicines[0]?.purchasePrice || 0);
                  setPurModal(true);
                }}
                className={btnSecondaryCls}
              >
                <Plus className="w-4 h-4" /> New Purchase
              </button>
            )}
            {canCreate && (
              <button
                onClick={() => {
                  setEditingMed(null);
                  setMedForm({
                    gstPercent: 12,
                    minStock: 30,
                    stockQty: 0,
                    freeQty: 0,
                    looseQty: 0,
                    discountPercent: 0,
                    purchasePrice: 0,
                    adjustedRate: 0,
                    marginPercent: 0,
                    mrp: 0,
                    sellingPrice: 0,
                    pack: '1x10',
                    expiryDate: todayStr(),
                  });
                  setMedModal(true);
                }}
                className={btnPrimaryCls}
              >
                <Plus className="w-4 h-4" /> Add Medicine
              </button>
            )}
          </>
        }
      />

      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#DCE6EE]">
        {([
          ['overview', 'Dashboard'],
          ['pos', 'POS & Billing'],
          ['inventory', 'Medicine Master & Stock'],
          ['purchases', 'Purchases'],
          ['distributors', `Distributors (${pharmacyDistributors.length})`],
          ['alerts', `Alerts (${stats.lowStock.length + stats.expired.length + stats.exp30.length})`],
          ['sales', 'Sales History'],
          ['audit', `Stock Audit (${stockLogs.length})`],
        ] as [Tab, string][]).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              tab === key ? 'border-[#059669] text-[#047857]' : 'border-transparent text-[#5B6B7F] hover:text-[#0F172A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatBox
              label="Today's Cash Sale"
              value={canSeeFinance ? formatCurrency(stats.todayCashSale) : 'Restricted'}
              sub="Cash counter collections"
              icon={<Banknote className="w-4 h-4" />}
              tone="teal"
            />
            <StatBox
              label="Today's PhonePe / UPI"
              value={canSeeFinance ? formatCurrency(stats.todayPhonePeSale) : 'Restricted'}
              sub="PhonePe · GPay · UPI"
              icon={<Smartphone className="w-4 h-4" />}
              tone="violet"
            />
            <StatBox
              label="Today's Dues"
              value={canSeeFinance ? formatCurrency(stats.todayDues) : 'Restricted'}
              sub={canSeeFinance ? `All-time dues: ${formatCurrency(stats.totalCustomerDues)}` : 'Credit / balance pending'}
              danger={stats.todayDues > 0}
              icon={<Clock className="w-4 h-4" />}
              tone="rose"
            />
            <StatBox
              label="Today's Total Sales"
              value={canSeeFinance ? formatCurrency(stats.todaySales) : 'Restricted'}
              sub={
                canSeeFinance
                  ? `${stats.todayBillCount} bill(s)${stats.todayCardBankSale > 0 ? ` · Card/Bank: ${formatCurrency(stats.todayCardBankSale)}` : ''}`
                  : `${stats.todayBillCount} bill(s) today`
              }
              icon={<IndianRupee className="w-4 h-4" />}
              tone="emerald"
            />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatBox label="Total Sales (All Time)" value={canSeeFinance ? formatCurrency(stats.totalSales) : 'Restricted'} tone="teal" />
            <StatBox label="Inventory Value" value={canSeeFinance ? formatCurrency(stats.invValue) : 'Restricted'} tone="sky" />
            <StatBox label="Supplier Pending" value={canSeeFinance ? formatCurrency(stats.pendingSupp) : 'Restricted'} warn={stats.pendingSupp > 0} tone="amber" />
            <StatBox label="Customer Dues (Total)" value={canSeeFinance ? formatCurrency(stats.totalCustomerDues) : 'Restricted'} danger={stats.totalCustomerDues > 0} tone="rose" />
            <StatBox label="Low-Stock Medicines" value={String(stats.lowStock.length)} warn={stats.lowStock.length > 0} tone="amber" />
            <StatBox label="Expired Batches" value={String(stats.expired.length)} danger={stats.expired.length > 0} tone="rose" />
            <StatBox label="Pharmacy Distributors" value={String(pharmacyDistributors.length)} tone="indigo" />
            <StatBox label="Total SKUs" value={String(medicines.length)} tone="sky" />
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">Today&apos;s Pharmacy Bills ({todayStr()})</h3>
                <p className="text-xs text-[#64748B]">Cash, PhonePe / UPI, and credit due breakdown for today&apos;s counter sales</p>
              </div>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setTab('pos')}
                  className={btnPrimaryCls}
                >
                  <ShoppingCart className="w-4 h-4" /> Open POS Billing
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs text-[#64748B]">
                    <th className="py-2.5 px-5 font-medium">Invoice</th>
                    <th className="py-2.5 px-4 font-medium">Patient / Customer</th>
                    <th className="py-2.5 px-4 font-medium">Mode</th>
                    <th className="py-2.5 px-4 font-medium text-right">Bill Total</th>
                    <th className="py-2.5 px-4 font-medium text-right">Paid</th>
                    <th className="py-2.5 px-4 font-medium text-right">Due</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-5 font-medium text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.todaySalesList.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-[#64748B]">
                        No pharmacy bills recorded today yet. Use POS &amp; Billing to create a Cash, PhonePe/UPI, or Due sale.
                      </td>
                    </tr>
                  ) : (
                    stats.todaySalesList.map((s) => {
                      const paid = s.paidAmount ?? (s.paymentMode === 'Credit' ? 0 : s.totalAmount);
                      const due = Math.max(0, s.totalAmount - paid);
                      const modeLabel =
                        s.paymentMode === 'UPI'
                          ? 'PhonePe / UPI'
                          : s.paymentMode === 'Mixed' && s.splitPayments?.length
                            ? s.splitPayments
                                .map((sp) => `${sp.mode === 'UPI' ? 'PhonePe/UPI' : sp.mode === 'Credit' ? 'Due' : sp.mode}: ${formatCurrency(sp.amount)}`)
                                .join(' · ')
                            : s.paymentMode;
                      return (
                        <tr key={s.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-5 font-mono text-xs tabular-nums">{s.invoiceNo}</td>
                          <td className="py-2.5 px-4 text-xs font-medium text-[#0F172A]">{s.patientName}</td>
                          <td className="py-2.5 px-4 text-xs text-[#475569]">{modeLabel}</td>
                          <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                            {canSeeFinance ? formatCurrency(s.totalAmount) : '-'}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-[#15803D]">
                            {canSeeFinance ? formatCurrency(paid) : '-'}
                          </td>
                          <td className={`py-2.5 px-4 font-mono text-xs text-right tabular-nums ${due > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#64748B]'}`}>
                            {canSeeFinance ? formatCurrency(due) : '-'}
                          </td>
                          <td className="py-2.5 px-4"><StatusText status={s.paymentStatus} /></td>
                          <td className="py-2.5 px-5 text-right">
                            <div className="inline-flex gap-1">
                              <button onClick={() => downloadPharmacyThermalPdf(s)} className={btnGhostCls} title="80mm Thermal Receipt">
                                <Printer className="w-3.5 h-3.5" /> 80mm
                              </button>
                              <button onClick={() => downloadPharmacySalePdf(s)} className={btnGhostCls}>
                                <Download className="w-3.5 h-3.5" /> PDF
                              </button>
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

      {tab === 'pos' && (
        <div className="grid lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={handleBarcodeEnter}
                placeholder="Scan barcode or type medicine name & press Enter..."
                className={`${inputCls} pl-9`}
              />
            </div>
            {posError && (
              <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {posError}
              </div>
            )}
            <div className="divide-y divide-[#F1F5F9] max-h-[420px] overflow-y-auto">
              {fefoMeds.map((m) => {
                const exp = isExpired(m.expiryDate);
                const isFefo = fefoTopByName.has(m.id);
                const ps = parsePackUnits(m);
                const packSell = Number((m.sellingPrice || m.mrp || 0).toFixed(2));
                const looseRate = computeLoosePrice(packSell, ps);
                const totalUnitsAvail = m.stockQty * ps + (m.looseQty ?? 0);
                const packLabel = m.pack || m.unit;
                return (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">
                        {m.name}
                        {packLabel && (
                          <span className="ml-2 text-[10px] font-mono text-[#64748B]">[{packLabel}{ps > 1 ? ` · ${ps}u` : ''}]</span>
                        )}
                        {isFefo && <span className="ml-2 text-[11px] font-medium text-[#0F766E]">FEFO</span>}
                      </div>
                      <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                        Batch {m.batchNo} · Exp {m.expiryDate} · {m.stockQty} Pack
                        {(m.looseQty ?? 0) > 0 ? ` + ${m.looseQty} Loose` : ''} · {formatCurrency(packSell)}/Pk
                        {ps > 1 ? ` · ${formatCurrency(looseRate)}/Ls` : ` · ${formatCurrency(looseRate)}/u`}
                        {exp && <span className="ml-2 text-[#DC2626] font-semibold">EXPIRED</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => addToCart(m, 'Pack')}
                        disabled={exp || m.stockQty <= 0}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#059669] hover:text-white hover:border-[#059669] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        title={`Add 1 Pack${ps > 1 ? ` (${ps} units)` : ''} @ ${formatCurrency(packSell)}`}
                      >
                        + Pack ({formatCurrency(packSell)})
                      </button>
                      <button
                        type="button"
                        onClick={() => addToCart(m, 'Loose')}
                        disabled={exp || totalUnitsAvail <= 0}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA] hover:bg-[#4338CA] hover:text-white hover:border-[#4338CA] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        title={`Add 1 Loose Unit @ ${formatCurrency(looseRate)} (${packLabel || '1 unit'})`}
                      >
                        + Loose ({formatCurrency(looseRate)})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                <ShoppingCart className="w-4 h-4 text-[#0F766E]" /> Current Bill ({cart.length})
              </div>
              <PatientSearchPicker
                patients={patients}
                value={posPatientId}
                onChange={setPosPatientId}
                variant="compact"
                allowWalkIn
                walkInLabel="Walk-in Customer"
                placeholder="Search patient by name, phone, or ID..."
              />
              {!posPatientId && (
                <input value={posWalkIn} onChange={(e) => setPosWalkIn(e.target.value)} placeholder="Walk-in customer name (optional)" className={inputCls} />
              )}

              <div className="divide-y divide-[#F1F5F9] max-h-64 overflow-y-auto">
                {cart.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#64748B]">Add medicines as Pack or Loose to begin billing.</p>
                ) : (
                  cart.map((c, idx) => (
                    <div key={`${c.medicineId}-${c.saleUnit}`} className="py-2.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[#0F172A] truncate">{c.name}</div>
                          <div className="text-[10px] text-[#64748B] font-mono tabular-nums">
                            {c.packSize > 1
                              ? `1 Pack = ${c.packSize}u · Pk ${formatCurrency(c.packPrice)} · Ls ${formatCurrency(computeLoosePrice(c.packPrice, c.packSize))}/u`
                              : `Single unit pack (1u) · ${formatCurrency(c.packPrice)}/u`}
                          </div>
                        </div>
                        <div className="inline-flex rounded-md border border-[#E2E8F0] overflow-hidden shrink-0">
                          {(['Pack', 'Loose'] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => switchCartUnit(idx, u)}
                              className={`px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                                c.saleUnit === u
                                  ? u === 'Pack'
                                    ? 'bg-[#059669] text-white'
                                    : 'bg-[#4338CA] text-white'
                                  : 'bg-white text-[#64748B] hover:text-[#0F172A]'
                              }`}
                            >
                              {u}
                            </button>
                          ))}
                        </div>
                        <button onClick={() => setCart(cart.filter((_, i) => i !== idx))} className="text-[#DC2626] cursor-pointer shrink-0">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[11px]">
                        <div className="flex items-center gap-1 text-[#64748B]">
                          <span>₹</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={c.unitPrice}
                            onChange={(e) => {
                              const p = Math.max(0, Number(e.target.value) || 0);
                              const nextPackPrice =
                                c.saleUnit === 'Pack'
                                  ? p
                                  : c.packSize > 1
                                    ? Number((p * c.packSize).toFixed(2))
                                    : p;
                              const next = [...cart];
                              next[idx] = {
                                ...next[idx],
                                unitPrice: p,
                                packPrice: nextPackPrice,
                                amount: Number((c.qty * p).toFixed(2)),
                              };
                              setCart(next);
                            }}
                            className="w-16 px-1.5 py-0.5 border border-[#E2E8F0] rounded text-[#0F172A] font-mono text-[11px]"
                            title={`Rate per ${c.saleUnit}`}
                          />
                          <span>×</span>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, c.maxQty)}
                            value={c.qty}
                            onChange={(e) => {
                              const med = medicines.find((m) => m.id === c.medicineId);
                              const ps = med ? parsePackUnits(med) : c.packSize;
                              const totalAvail = med ? med.stockQty * ps + (med.looseQty ?? 0) : c.maxQty;
                              const usedElsewhere = med ? getCartUsedUnits(med.id, ps, idx) : 0;
                              const rem = Math.max(1, totalAvail - usedElsewhere);
                              const maxQ = c.saleUnit === 'Loose' ? rem : Math.max(1, Math.floor(rem / ps));
                              const q = Math.min(maxQ, Math.max(1, Number(e.target.value) || 1));
                              const next = [...cart];
                              next[idx] = { ...next[idx], qty: q, maxQty: maxQ, amount: Number((q * c.unitPrice).toFixed(2)) };
                              setCart(next);
                            }}
                            className="w-14 px-1.5 py-0.5 border border-[#E2E8F0] rounded text-center font-mono text-[11px] text-[#0F172A]"
                          />
                          <span className="text-[10px] text-[#94A3B8]">{c.saleUnit}</span>
                        </div>
                        <span className="font-semibold text-[#0F172A]">{formatCurrency(c.amount)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="border-t border-[#E2E8F0] pt-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2 items-start">
                <DiscountInput
                  label="Discount"
                  subtotal={subtotal}
                  mode={posDiscountMode}
                  value={posDiscountValue}
                  onModeChange={setPosDiscountMode}
                  onValueChange={setPosDiscountValue}
                  compact
                />
                <Field label="Payment Mode">
                  <select value={posMode} onChange={(e) => setPosMode(e.target.value as PharmacySale['paymentMode'])} className={inputCls}>
                    <option value="Cash">Cash</option>
                    <option value="UPI">PhonePe / UPI</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Credit">Credit (Due)</option>
                    <option value="Mixed">Mixed / Split</option>
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['Paid', 'Partial', 'Due'] as const).map((st) => {
                  const curPaid =
                    posMode === 'Mixed'
                      ? splitTotalPaid
                      : posPaid !== ''
                        ? Number(posPaid)
                        : posMode === 'Credit'
                          ? 0
                          : totalAmount;
                  const curSt =
                    posMode === 'Credit' || curPaid <= 0
                      ? 'Due'
                      : curPaid >= totalAmount
                        ? 'Paid'
                        : 'Partial';
                  const active = curSt === st;
                  const activeCls =
                    st === 'Paid'
                      ? 'bg-[#15803D] border-[#15803D] text-white'
                      : st === 'Partial'
                        ? 'bg-[#B45309] border-[#B45309] text-white'
                        : 'bg-[#B91C1C] border-[#B91C1C] text-white';
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        if (st === 'Due') {
                          setPosMode('Credit');
                          setPosPaid('0');
                        } else if (st === 'Paid') {
                          if (posMode === 'Credit') setPosMode('Cash');
                          setPosPaid(String(totalAmount));
                        } else {
                          if (posMode === 'Credit') setPosMode('Cash');
                          const half = totalAmount > 1 ? String(Math.floor(totalAmount / 2)) : '0';
                          setPosPaid(half);
                        }
                      }}
                      className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer transition-colors ${
                        active ? activeCls : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8]'
                      }`}
                    >
                      {st === 'Partial' ? 'Partial Due' : st}
                    </button>
                  );
                })}
              </div>
              {posMode === 'Mixed' ? (
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <div className="text-[11px] font-semibold text-[#475569]">Split Payment Allocation</div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" min={0} placeholder="Cash" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} className={inputCls} />
                    <input type="number" min={0} placeholder="PhonePe / UPI" value={splitUpi} onChange={(e) => setSplitUpi(e.target.value)} className={inputCls} />
                    <input type="number" min={0} placeholder="Card" value={splitCard} onChange={(e) => setSplitCard(e.target.value)} className={inputCls} />
                    <input type="number" min={0} placeholder="Credit (Due)" value={splitCredit} onChange={(e) => setSplitCredit(e.target.value)} className={inputCls} />
                  </div>
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#64748B]">
                    <span>Allocated: {formatCurrency(splitAllocated)}</span>
                    <span className={Math.abs(splitAllocated - totalAmount) > 0.5 ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                      Diff: {formatCurrency(totalAmount - splitAllocated)}
                    </span>
                  </div>
                </div>
              ) : (
                <Field label="Amount Paid (leave blank for full)">
                  <input type="number" min={0} value={posPaid} onChange={(e) => setPosPaid(e.target.value)} placeholder={String(totalAmount)} className={inputCls} />
                </Field>
              )}
              <div className="space-y-1 pt-2 font-mono tabular-nums">
                <div className="flex justify-between text-[#64748B]"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                <div className="flex justify-between text-[#64748B]"><span>GST</span><span>{formatCurrency(gstAmount)}</span></div>
                <div className="flex justify-between text-sm font-semibold text-[#0F172A] pt-1 border-t border-[#F1F5F9]"><span>Net Payable</span><span>{formatCurrency(totalAmount)}</span></div>
                {(() => {
                  const curPaid =
                    posMode === 'Mixed'
                      ? splitTotalPaid
                      : posPaid !== ''
                        ? Math.min(totalAmount, Math.max(0, Number(posPaid) || 0))
                        : posMode === 'Credit'
                          ? 0
                          : totalAmount;
                  const curDue = Math.max(0, totalAmount - curPaid);
                  return curDue > 0 ? (
                    <div className="flex justify-between text-xs font-semibold text-[#B91C1C]">
                      <span>{curPaid > 0 ? 'Partial Due' : 'Balance Due'}</span>
                      <span>{formatCurrency(curDue)}</span>
                    </div>
                  ) : null;
                })()}
              </div>
              <button onClick={handleCheckout} disabled={cart.length === 0 || !canCreate} className={`${btnPrimaryCls} w-full`}>
                Complete Sale & Print Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search drug, composition, brand, supplier, batch, HSN, box..."
                className={`${inputCls} pl-9`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canExport && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const exportRows = filteredMeds.map((m) => {
                        const ps = parsePackUnits(m);
                        const mrpVal = m.mrp ?? m.sellingPrice;
                        const packSellVal = m.sellingPrice || mrpVal;
                        const looseSellVal = computeLoosePrice(packSellVal, ps);
                        const rate = m.purchasePrice ?? 0;
                        const adjRate =
                          m.adjustedRate !== undefined
                            ? m.adjustedRate
                            : computeAdjRate(rate, m.discountPercent, m.stockQty, m.freeQty);
                        const marginVal =
                          m.marginPercent !== undefined
                            ? m.marginPercent
                            : computeMarginPct(packSellVal, adjRate || rate);
                        const base: Record<string, unknown> = {
                          'Medicine Code': m.medicineCode,
                          'Drug Name': m.name,
                          Composition: m.composition || m.genericName || '',
                          'Brand Name': m.brandName || '',
                          Category: m.category,
                          'MRP (₹)': mrpVal,
                          'Selling Price / Pack (₹)': packSellVal,
                          'Loose Price / Unit (₹)': looseSellVal,
                          Qty: m.stockQty,
                          Free: m.freeQty ?? 0,
                          Pack: m.pack || m.unit || '',
                          'Pack Size': ps,
                          Supplier: m.preferredSupplierName || '',
                          'Expiry Date': m.expiryDate,
                        };
                        if (canSeeFinance) {
                          base['Rate (₹)'] = rate;
                          base['Adj. Rate (₹)'] = adjRate;
                        }
                        base['Box Number'] = m.boxNumber || m.rackNo || '';
                        base['GST (%)'] = m.gstPercent ?? 12;
                        base['Discount (%)'] = m.discountPercent ?? 0;
                        if (canSeeFinance) {
                          base['Margin (%)'] = marginVal;
                        }
                        base['Batch'] = m.batchNo;
                        base['HSN Code'] = m.hsnCode || '';
                        base['MFG'] = m.mfgDate || m.manufacturer || '';
                        base['Loose'] = m.looseQty ?? 0;
                        base['Min Stock'] = m.minStock;
                        return base;
                      });
                      const ws = XLSX.utils.json_to_sheet(exportRows.length > 0 ? exportRows : [{ note: 'No medicine records' }]);
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, 'MedicineStock');
                      XLSX.writeFile(wb, `Medicine_Master_Stock_${todayStr()}.xlsx`);
                      onNotify?.(`Exported ${exportRows.length} medicine record(s) to Excel.`);
                    }}
                    className={btnSecondaryCls}
                    title="Export current Medicine Master & Stock to Excel (.xlsx)"
                  >
                    <Download className="w-4 h-4" /> Export Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const exportRows = filteredMeds.map((m) => {
                        const ps = parsePackUnits(m);
                        const mrpVal = m.mrp ?? m.sellingPrice;
                        const packSellVal = m.sellingPrice || mrpVal;
                        const looseSellVal = computeLoosePrice(packSellVal, ps);
                        const rate = m.purchasePrice ?? 0;
                        const adjRate =
                          m.adjustedRate !== undefined
                            ? m.adjustedRate
                            : computeAdjRate(rate, m.discountPercent, m.stockQty, m.freeQty);
                        const marginVal =
                          m.marginPercent !== undefined
                            ? m.marginPercent
                            : computeMarginPct(packSellVal, adjRate || rate);
                        const base: Record<string, unknown> = {
                          'Medicine Code': m.medicineCode,
                          'Drug Name': m.name,
                          Composition: m.composition || m.genericName || '',
                          'Brand Name': m.brandName || '',
                          Category: m.category,
                          'MRP (₹)': mrpVal,
                          'Selling Price / Pack (₹)': packSellVal,
                          'Loose Price / Unit (₹)': looseSellVal,
                          Qty: m.stockQty,
                          Free: m.freeQty ?? 0,
                          Pack: m.pack || m.unit || '',
                          'Pack Size': ps,
                          Supplier: m.preferredSupplierName || '',
                          'Expiry Date': m.expiryDate,
                        };
                        if (canSeeFinance) {
                          base['Rate (₹)'] = rate;
                          base['Adj. Rate (₹)'] = adjRate;
                        }
                        base['Box Number'] = m.boxNumber || m.rackNo || '';
                        base['GST (%)'] = m.gstPercent ?? 12;
                        base['Discount (%)'] = m.discountPercent ?? 0;
                        if (canSeeFinance) {
                          base['Margin (%)'] = marginVal;
                        }
                        base['Batch'] = m.batchNo;
                        base['HSN Code'] = m.hsnCode || '';
                        base['MFG'] = m.mfgDate || m.manufacturer || '';
                        base['Loose'] = m.looseQty ?? 0;
                        base['Min Stock'] = m.minStock;
                        return base;
                      });
                      const ws = XLSX.utils.json_to_sheet(exportRows.length > 0 ? exportRows : [{ note: 'No medicine records' }]);
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, 'MedicineStock');
                      XLSX.writeFile(wb, `Medicine_Master_Stock_${todayStr()}.csv`);
                      onNotify?.(`Exported ${exportRows.length} medicine record(s) to CSV.`);
                    }}
                    className={btnSecondaryCls}
                    title="Export current Medicine Master & Stock to CSV"
                  >
                    <FileSpreadsheet className="w-4 h-4" /> CSV
                  </button>
                </>
              )}
              {canCreate && onImportMedicines && (
                <button
                  type="button"
                  onClick={() => {
                    setImportRows([]);
                    setImportFileName('');
                    setImportDuplicates(0);
                    setImportError(null);
                    setBulkImportModal(true);
                  }}
                  className={btnSecondaryCls}
                >
                  <Upload className="w-4 h-4" /> Bulk Import
                </button>
              )}
              {canCreate && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingMed(null);
                    setMedForm({
                      gstPercent: 12,
                      minStock: 30,
                      stockQty: 0,
                      freeQty: 0,
                      looseQty: 0,
                      discountPercent: 0,
                      purchasePrice: 0,
                      adjustedRate: 0,
                      marginPercent: 0,
                      mrp: 0,
                      sellingPrice: 0,
                      pack: '1x10',
                      expiryDate: todayStr(),
                    });
                    setMedModal(true);
                  }}
                  className={btnPrimaryCls}
                >
                  <Plus className="w-4 h-4" /> Add Medicine Stock
                </button>
              )}
            </div>
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-[11px] text-[#64748B]">
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Drug Name / Composition</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Brand Name</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">MRP (₹)</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">Qty</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">Free</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Pack</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Supplier</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Expiry Date</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">Rate (₹)</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">Adj. Rate (₹)</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Box Number</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">GST (%)</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">Discount (%)</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">Margin (%)</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Batch</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">HSN Code</th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">MFG</th>
                    <th className="py-2.5 px-2.5 font-medium text-right whitespace-nowrap">Loose</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMeds.length === 0 ? (
                    <tr>
                      <td colSpan={19} className="py-8 text-center text-xs text-[#64748B]">
                        {medicines.length === 0 ? 'No medicines added yet. Click Add Medicine Stock to begin.' : `No medicines matching "${search}".`}
                      </td>
                    </tr>
                  ) : (
                    filteredMeds.map((m) => {
                      const exp = isExpired(m.expiryDate);
                      const low = m.stockQty <= m.minStock;
                      const ps = parsePackUnits(m);
                      const rate = m.purchasePrice ?? 0;
                      const adjRate =
                        m.adjustedRate !== undefined
                          ? m.adjustedRate
                          : computeAdjRate(rate, m.discountPercent, m.stockQty, m.freeQty);
                      const mrpVal = m.mrp ?? m.sellingPrice;
                      const packSellVal = m.sellingPrice || mrpVal;
                      const looseSellVal = computeLoosePrice(packSellVal, ps);
                      const marginVal =
                        m.marginPercent !== undefined
                          ? m.marginPercent
                          : computeMarginPct(packSellVal, adjRate || rate);
                      const packDisplay = m.pack || m.unit || '-';
                      return (
                        <tr key={m.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-3 min-w-[180px]">
                            <div className="font-semibold text-[#0F172A]">{m.name}</div>
                            <div className="text-[11px] text-[#64748B] truncate max-w-[200px]" title={m.composition || m.genericName || m.category}>
                              {m.composition || m.genericName || m.category} · {m.medicineCode}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 text-[#334155] whitespace-nowrap">{m.brandName || '-'}</td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                            <div>{formatCurrency(mrpVal)}</div>
                            {packSellVal !== mrpVal && (
                              <div className="text-[10px] text-[#64748B]">Pk {formatCurrency(packSellVal)}</div>
                            )}
                            {ps > 1 && (
                              <div className="text-[10px] text-[#4338CA]">Ls {formatCurrency(looseSellVal)}/u</div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                            <span className={low ? 'text-[#DC2626] font-semibold' : 'text-[#0F172A] font-medium'}>{m.stockQty}</span>
                            <span className="text-[#94A3B8] text-[10px]"> / {m.minStock}</span>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums text-[#0F766E] whitespace-nowrap">{m.freeQty ?? 0}</td>
                          <td className="py-2.5 px-2.5 text-[#475569] whitespace-nowrap">
                            <div>{packDisplay}</div>
                            {ps > 1 && <div className="text-[10px] font-mono text-[#64748B]">{ps}u / pack</div>}
                          </td>
                          <td className="py-2.5 px-2.5 text-[#475569] max-w-[130px] truncate" title={m.preferredSupplierName || '-'}>
                            {m.preferredSupplierName || '-'}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                            <span className={exp ? 'text-[#DC2626] font-semibold' : daysToExpiry(m.expiryDate) <= 30 ? 'text-[#D97706] font-medium' : 'text-[#475569]'}>
                              {m.expiryDate}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                            {rate > 0 ? formatCurrency(rate) : '-'}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums text-[#047857] whitespace-nowrap">
                            {adjRate > 0 ? formatCurrency(adjRate) : '-'}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-[#475569] whitespace-nowrap">{m.boxNumber || m.rackNo || '-'}</td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums whitespace-nowrap">{m.gstPercent ?? 12}%</td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums whitespace-nowrap">{m.discountPercent ?? 0}%</td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums text-[#1D4ED8] whitespace-nowrap">{marginVal}%</td>
                          <td className="py-2.5 px-2.5 font-mono text-[#475569] whitespace-nowrap">{m.batchNo}</td>
                          <td className="py-2.5 px-2.5 font-mono text-[#475569] whitespace-nowrap">{m.hsnCode || '-'}</td>
                          <td className="py-2.5 px-2.5 text-[#475569] whitespace-nowrap">{m.mfgDate || m.manufacturer || '-'}</td>
                          <td className="py-2.5 px-2.5 font-mono text-right tabular-nums text-[#475569] whitespace-nowrap">
                            <div>{m.looseQty ?? 0}</div>
                            {ps > 1 && <div className="text-[10px] text-[#94A3B8]">{m.stockQty * ps + (m.looseQty ?? 0)}u</div>}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && (
                                <button
                                  onClick={() => {
                                    setEditingMed(m);
                                    setMedForm({ ...m, pack: m.pack || m.unit || '1x10' });
                                    setMedModal(true);
                                  }}
                                  className={btnGhostCls}
                                >
                                  <Pencil className="w-3.5 h-3.5" /> Edit
                               </button>
                              )}
                              {(canEdit || canDelete) && onDeleteMedicine && (
                                <button
                                  onClick={async () => {
                                    if (window.confirm(`Are you sure you want to delete "${m.name}" (Batch ${m.batchNo}) from inventory?`)) {
                                      try {
                                        await onDeleteMedicine(m.id);
                                        onNotify?.(`Deleted ${m.name} from inventory.`);
                                      } catch (err) {
                                        onError?.(err instanceof Error ? err.message : 'Failed to delete medicine.');
                                      }
                                    }
                                  }}
                                  className="px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                                  title="Delete medicine from inventory"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete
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

      {tab === 'purchases' && (
        <div className="bg-white border border-[#DCE6EE] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="py-2.5 px-5 font-medium">PO / Invoice</th>
                  <th className="py-2.5 px-4 font-medium">Supplier</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Items</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total</th>
                  <th className="py-2.5 px-5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {purchases.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-xs text-[#64748B]">No purchase entries yet.</td></tr>
                ) : (
                  purchases.map((p) => (
                    <tr key={p.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                      <td className="py-3 px-5 font-mono text-xs tabular-nums">{p.poNumber} · {p.invoiceNo}</td>
                      <td className="py-3 px-4 text-xs font-medium text-[#0F172A]">{p.supplierName}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#475569] tabular-nums">{p.invoiceDate}</td>
                      <td className="py-3 px-4 text-xs text-[#475569]">{p.items.map((i) => `${i.name} (×${i.qty})`).join(', ')}</td>
                      <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">{canSeeFinance ? formatCurrency(p.totalAmount) : '-'}</td>
                      <td className="py-3 px-5"><StatusText status={p.paymentStatus} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'distributors' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#ECFDF5] border border-[#A7F3D0] rounded-2xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#059669] text-white flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#064E3B]">Pharmacy Distributors &amp; Medicine Suppliers</h3>
                <p className="text-xs text-[#047857]">Manage medicine stockists, GSTIN, drug licenses, payments, and quick purchase orders</p>
              </div>
            </div>
            {canCreate && onSaveDistributor && (
              <button
                onClick={() => {
                  setEditingDist(null);
                  setDistForm({ status: 'Active', paymentTerms: 'Net 30', openingBalance: 0, distributorType: 'Pharmacy' });
                  setDistModal(true);
                }}
                className={btnPrimaryCls}
              >
                <Plus className="w-4 h-4" /> Add Pharmacy Distributor
              </button>
            )}
          </div>

          {pharmacyDistributors.length === 0 ? (
            <div className="bg-white border border-[#DCE6EE] rounded-2xl p-10 text-center space-y-2">
              <Truck className="w-6 h-6 text-[#059669] mx-auto" />
              <div className="text-sm font-semibold text-[#0F172A]">No pharmacy distributors yet</div>
              <p className="text-xs text-[#5B6B7F]">Add your medicine stockists to track purchases, drug licenses, and balances right from Pharmacy POS.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {pharmacyDistributors.map((d) => (
                <DistributorCard
                  key={d.id}
                  distributor={d}
                  purchases={purchases}
                  expenses={expenses}
                  context="pharmacy"
                  canCreate={canCreate}
                  canEdit={canEdit}
                  canSeeFinance={canSeeFinance}
                  onAddBill={onAddDistributorBill ? (dist) => setBillDist(dist) : undefined}
                  onAddPayment={onAddDistributorPayment ? (dist) => setPayDist(dist) : undefined}
                  onViewHistory={(dist, t) => setHistoryState({ dist, tab: t })}
                  onEdit={
                    onSaveDistributor
                      ? (dist) => {
                          setEditingDist(dist);
                          setDistForm({ ...dist, distributorType: dist.distributorType || 'Pharmacy' });
                          setDistModal(true);
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <AlertGroup title={`Low-Stock Medicines (${stats.lowStock.length})`} items={stats.lowStock.map((m) => ({ name: m.name, meta: `Available: ${m.stockQty} · Min: ${m.minStock} · Reorder: ${m.reorderQty || m.minStock * 2} · ${m.preferredSupplierName || 'Any supplier'}` }))} tone="warning" />
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <h3 className="text-sm font-semibold mb-3 text-[#B91C1C]">Already Expired ({stats.expired.length})</h3>
            {stats.expired.length === 0 ? (
              <p className="text-xs text-[#64748B]">No expired batches on shelf.</p>
            ) : (
              <ul className="divide-y divide-[#F1F5F9]">
                {stats.expired.map((m) => (
                  <li key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-medium text-[#0F172A]">{m.name}</div>
                      <div className="text-[#64748B] mt-0.5">Batch {m.batchNo} · Expired {m.expiryDate} · Qty {m.stockQty} (POS Blocked)</div>
                    </div>
                    {canEdit && m.stockQty > 0 && (
                      <button
                        onClick={() => onAdjustStock(m, 0, 'Expiry Disposal', `Expired batch ${m.batchNo} disposed`)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Dispose Expired Batch
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <AlertGroup title={`Expiring Within 30 Days (${stats.exp30.length})`} items={stats.exp30.map((m) => ({ name: m.name, meta: `Batch ${m.batchNo} · ${daysToExpiry(m.expiryDate)} days left` }))} tone="warning" />
          <AlertGroup title={`Expiring Within 31–90 Days (${stats.exp60.length + stats.exp90.length})`} items={[...stats.exp60, ...stats.exp90].map((m) => ({ name: m.name, meta: `Batch ${m.batchNo} · ${daysToExpiry(m.expiryDate)} days left` }))} tone="info" />
        </div>
      )}

      {tab === 'sales' && (
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={salesQuery}
              onChange={(e) => setSalesQuery(e.target.value)}
              placeholder="Search sales by patient name, phone, ID, or invoice no..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                    <th className="py-2.5 px-5 font-medium">Invoice</th>
                    <th className="py-2.5 px-4 font-medium">Patient / Customer</th>
                    <th className="py-2.5 px-4 font-medium">Date</th>
                    <th className="py-2.5 px-4 font-medium">Mode</th>
                    <th className="py-2.5 px-4 font-medium text-right">Total</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.length === 0 ? (
                    <tr><td colSpan={7} className="py-8 text-center text-xs text-[#64748B]">{sales.length === 0 ? 'No pharmacy sales yet.' : `No sales matching "${salesQuery}".`}</td></tr>
                  ) : (
                    filteredSales.map((s) => (
                    <tr key={s.id} className="border-b border-[#F1F5F9] last:border-b-0">
                      <td className="py-3 px-5 font-mono text-xs tabular-nums">{s.invoiceNo}</td>
                      <td className="py-3 px-4 text-xs font-medium text-[#0F172A]">{s.patientName}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#475569] tabular-nums">{s.saleDate}</td>
                      <td className="py-3 px-4 text-xs text-[#475569]">{s.paymentMode}</td>
                      <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">{canSeeFinance ? formatCurrency(s.totalAmount) : '-'}</td>
                      <td className="py-3 px-4"><StatusText status={s.status === 'Returned' ? 'Returned' : s.paymentStatus} /></td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex gap-1">
                          <button onClick={() => downloadPharmacyThermalPdf(s)} className={btnGhostCls} title="80mm Thermal Receipt">
                            <Printer className="w-3.5 h-3.5" /> 80mm
                          </button>
                          <button onClick={() => downloadPharmacySalePdf(s)} className={btnGhostCls}><Download className="w-3.5 h-3.5" /> PDF</button>
                          {canEdit && s.status === 'Completed' && (
                            <button onClick={() => onReturnSale(s, 'Customer return')} className={btnGhostCls}>
                              <RotateCcw className="w-3.5 h-3.5" /> Return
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
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-4">
          {canEdit && medicines.length > 0 && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const med = medicines.find((m) => m.id === (auditMedId || medicines[0]?.id));
                if (!med || auditNewQty === '') return;
                await onAdjustStock(med, Math.max(0, Number(auditNewQty)), auditAction, auditReason || auditAction);
                setAuditNewQty('');
                setAuditReason('');
              }}
              className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                <ClipboardCheck className="w-4 h-4 text-[#0F766E]" /> Physical Stock Audit & Adjustment
              </div>
              <div className="grid sm:grid-cols-4 gap-3">
                <select value={auditMedId || medicines[0]?.id || ''} onChange={(e) => setAuditMedId(e.target.value)} className={inputCls}>
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} (Batch {m.batchNo} · Qty {m.stockQty})</option>
                  ))}
                </select>
                <select value={auditAction} onChange={(e) => setAuditAction(e.target.value as StockLog['actionType'])} className={inputCls}>
                  <option>Physical Audit</option>
                  <option>Adjustment</option>
                  <option>Damage</option>
                  <option>Expiry Disposal</option>
                </select>
                <input type="number" min={0} required placeholder="New physical qty" value={auditNewQty} onChange={(e) => setAuditNewQty(e.target.value)} className={inputCls} />
                <input placeholder="Reason / remarks" value={auditReason} onChange={(e) => setAuditReason(e.target.value)} className={inputCls} />
              </div>
              <div className="flex justify-end">
                <button type="submit" className={btnPrimaryCls}>Record Stock Adjustment</button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                    <th className="py-2.5 px-5 font-medium">Date</th>
                    <th className="py-2.5 px-4 font-medium">Medicine / Batch</th>
                    <th className="py-2.5 px-4 font-medium">Action</th>
                    <th className="py-2.5 px-4 font-medium text-right">Prev → New (Delta)</th>
                    <th className="py-2.5 px-4 font-medium">Actor</th>
                    <th className="py-2.5 px-5 font-medium">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {stockLogs.length === 0 ? (
                    <tr><td colSpan={6} className="py-8 text-center text-xs text-[#64748B]">No stock audit entries recorded yet.</td></tr>
                  ) : (
                    stockLogs.map((l) => (
                      <tr key={l.id} className="border-b border-[#F1F5F9] last:border-b-0">
                        <td className="py-2.5 px-5 font-mono text-xs text-[#64748B] whitespace-nowrap tabular-nums">{l.dateStr}</td>
                        <td className="py-2.5 px-4 text-xs">
                          <div className="font-medium text-[#0F172A]">{l.medicineName}</div>
                          <div className="text-[#64748B] font-mono">{l.batchNo || '-'}</div>
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium text-[#0F766E]">{l.actionType}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                          {l.previousQty} → {l.newQty} ({l.changeQty >= 0 ? `+${l.changeQty}` : l.changeQty})
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#475569]">{l.actorName}</td>
                        <td className="py-2.5 px-5 text-xs text-[#64748B]">{l.reason || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Medicine Modal */}
      <Modal
        open={medModal}
        onClose={() => setMedModal(false)}
        title={editingMed ? 'Edit Medicine Stock Entry' : 'Add Medicine to Master & Stock'}
        maxWidth="max-w-4xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const rateNum = Math.max(0, Number(medForm.purchasePrice) || 0);
            const discNum = Math.max(0, Number(medForm.discountPercent) || 0);
            const qtyNum = Math.max(0, Number(medForm.stockQty) || 0);
            const freeNum = Math.max(0, Number(medForm.freeQty) || 0);
            const looseNum = Math.max(0, Number(medForm.looseQty) || 0);
            const mrpNum = Math.max(0, Number(medForm.mrp) || 0);
            const sellNum = Math.max(0, Number(medForm.sellingPrice || mrpNum) || 0);
            const adjNum =
              medForm.adjustedRate !== undefined && medForm.adjustedRate !== null && !Number.isNaN(Number(medForm.adjustedRate))
                ? Math.max(0, Number(medForm.adjustedRate))
                : computeAdjRate(rateNum, discNum, qtyNum, freeNum);
            const marginNum =
              medForm.marginPercent !== undefined && medForm.marginPercent !== null && !Number.isNaN(Number(medForm.marginPercent))
                ? Number(medForm.marginPercent)
                : computeMarginPct(sellNum || mrpNum, adjNum || rateNum);

            const payload: Partial<Medicine> = {
              name: (medForm.name || '').trim().slice(0, 160),
              composition: (medForm.composition || '').trim().slice(0, 240),
              genericName: (medForm.genericName || medForm.composition || '').trim().slice(0, 160),
              brandName: (medForm.brandName || '').trim().slice(0, 120),
              category: (medForm.category || 'Tablets').trim().slice(0, 80),
              manufacturer: (medForm.manufacturer || '').trim().slice(0, 120),
              mfgDate: (medForm.mfgDate || '').trim().slice(0, 40),
              pack: (medForm.pack || '').trim().slice(0, 40),
              hsnCode: (medForm.hsnCode || '').trim().slice(0, 30),
              barcode: (medForm.barcode || '').trim().slice(0, 60),
              boxNumber: (medForm.boxNumber || '').trim().slice(0, 30),
              rackNo: (medForm.rackNo || medForm.boxNumber || '').trim().slice(0, 30),
              batchNo: (medForm.batchNo || '').trim().slice(0, 60),
              expiryDate: (medForm.expiryDate || todayStr()).trim().slice(0, 30),
              stockQty: qtyNum,
              freeQty: freeNum,
              looseQty: looseNum,
              minStock: Math.max(0, Number(medForm.minStock) || 0),
              gstPercent: Math.max(0, Number(medForm.gstPercent) || 0),
              discountPercent: discNum,
              purchasePrice: rateNum,
              adjustedRate: adjNum,
              marginPercent: marginNum,
              mrp: mrpNum > 0 ? mrpNum : sellNum,
              sellingPrice: sellNum,
              preferredSupplierId: (medForm.preferredSupplierId || '').trim().slice(0, 128),
              preferredSupplierName: (medForm.preferredSupplierName || '').trim().slice(0, 140),
            };
            await onSaveMedicine(payload, editingMed?.id);
            setMedModal(false);
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Drug Name" required>
              <input
                required
                maxLength={160}
                value={medForm.name || ''}
                onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                placeholder="e.g. Glycomet GP 2"
                className={inputCls}
              />
            </Field>
            <Field label="Composition / Salt">
              <input
                maxLength={240}
                value={medForm.composition ?? medForm.genericName ?? ''}
                onChange={(e) => setMedForm({ ...medForm, composition: e.target.value, genericName: e.target.value })}
                placeholder="e.g. Glimepiride 2mg + Metformin 500mg"
                className={inputCls}
              />
            </Field>
            <Field label="Brand Name">
              <input
                maxLength={120}
                value={medForm.brandName || ''}
                onChange={(e) => setMedForm({ ...medForm, brandName: e.target.value })}
                placeholder="e.g. USV / Sun Pharma"
                className={inputCls}
              />
            </Field>
            <Field label="Category" required>
              <input
                required
                maxLength={80}
                value={medForm.category || ''}
                onChange={(e) => setMedForm({ ...medForm, category: e.target.value })}
                placeholder="Tablets / Syrup / Injection"
                className={inputCls}
              />
            </Field>

            <Field label="MRP / Pack (₹)">
              <input
                type="number"
                min={0}
                step="0.01"
                value={medForm.mrp ?? 0}
                onChange={(e) => {
                  const mrpVal = Number(e.target.value);
                  const nextSell = !medForm.sellingPrice || medForm.sellingPrice === medForm.mrp ? mrpVal : medForm.sellingPrice;
                  const effRate = medForm.adjustedRate ?? computeAdjRate(medForm.purchasePrice, medForm.discountPercent, medForm.stockQty, medForm.freeQty);
                  setMedForm({
                    ...medForm,
                    mrp: mrpVal,
                    sellingPrice: nextSell,
                    marginPercent: computeMarginPct(nextSell || mrpVal, effRate),
                  });
                }}
                className={inputCls}
              />
            </Field>
            <Field label="Selling Price / Pack (₹)" required>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={medForm.sellingPrice ?? 0}
                onChange={(e) => {
                  const sellVal = Number(e.target.value);
                  const effRate = medForm.adjustedRate ?? computeAdjRate(medForm.purchasePrice, medForm.discountPercent, medForm.stockQty, medForm.freeQty);
                  setMedForm({
                    ...medForm,
                    sellingPrice: sellVal,
                    marginPercent: computeMarginPct(sellVal || medForm.mrp, effRate),
                  });
                }}
                className={inputCls}
              />
            </Field>
            <Field label="Qty (Packs)" required>
              <input
                type="number"
                min={0}
                required
                value={medForm.stockQty ?? 0}
                onChange={(e) => {
                  const q = Number(e.target.value);
                  const adj = computeAdjRate(medForm.purchasePrice, medForm.discountPercent, q, medForm.freeQty);
                  setMedForm({
                    ...medForm,
                    stockQty: q,
                    adjustedRate: adj,
                    marginPercent: computeMarginPct(medForm.sellingPrice || medForm.mrp, adj),
                  });
                }}
                className={inputCls}
              />
            </Field>
            <Field label="Free (Packs)">
              <input
                type="number"
                min={0}
                value={medForm.freeQty ?? 0}
                onChange={(e) => {
                  const f = Number(e.target.value);
                  const adj = computeAdjRate(medForm.purchasePrice, medForm.discountPercent, medForm.stockQty, f);
                  setMedForm({
                    ...medForm,
                    freeQty: f,
                    adjustedRate: adj,
                    marginPercent: computeMarginPct(medForm.sellingPrice || medForm.mrp, adj),
                  });
                }}
                className={inputCls}
              />
            </Field>

            <Field label="Pack (e.g. 1x10 / Strip of 15)">
              <input
                maxLength={40}
                value={medForm.pack || ''}
                onChange={(e) => setMedForm({ ...medForm, pack: e.target.value })}
                placeholder="e.g. 1x10 / Strip of 15 / 100ml"
                className={inputCls}
              />
            </Field>
            <Field label="Supplier">
              <select
                value={medForm.preferredSupplierId || ''}
                onChange={(e) => {
                  const dist = pharmacyDistributors.find((d) => d.id === e.target.value);
                  setMedForm({
                    ...medForm,
                    preferredSupplierId: e.target.value,
                    preferredSupplierName: dist?.companyName || medForm.preferredSupplierName || '',
                  });
                }}
                className={inputCls}
              >
                <option value="">Select Supplier / Custom</option>
                {pharmacyDistributors.map((d) => (
                  <option key={d.id} value={d.id}>{d.companyName}</option>
                ))}
              </select>
            </Field>
            <Field label="Supplier Name (Custom)">
              <input
                maxLength={140}
                value={medForm.preferredSupplierName || ''}
                onChange={(e) => setMedForm({ ...medForm, preferredSupplierName: e.target.value })}
                placeholder="Or type supplier name"
                className={inputCls}
              />
            </Field>
            <Field label="Expiry Date" required>
              <input
                type="date"
                required
                value={medForm.expiryDate || ''}
                onChange={(e) => setMedForm({ ...medForm, expiryDate: e.target.value })}
                className={inputCls}
              />
            </Field>

            <Field label="Rate (₹)">
              <input
                type="number"
                min={0}
                step="0.01"
                value={medForm.purchasePrice ?? 0}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  const adj = computeAdjRate(r, medForm.discountPercent, medForm.stockQty, medForm.freeQty);
                  setMedForm({
                    ...medForm,
                    purchasePrice: r,
                    adjustedRate: adj,
                    marginPercent: computeMarginPct(medForm.sellingPrice || medForm.mrp, adj),
                  });
                }}
                className={inputCls}
              />
            </Field>
            <Field label="Discount (%)">
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={medForm.discountPercent ?? 0}
                onChange={(e) => {
                  const disc = Number(e.target.value);
                  const adj = computeAdjRate(medForm.purchasePrice, disc, medForm.stockQty, medForm.freeQty);
                  setMedForm({
                    ...medForm,
                    discountPercent: disc,
                    adjustedRate: adj,
                    marginPercent: computeMarginPct(medForm.sellingPrice || medForm.mrp, adj),
                  });
                }}
                className={inputCls}
              />
            </Field>
            <Field label="Adj. Rate (₹)">
              <input
                type="number"
                min={0}
                step="0.01"
                value={medForm.adjustedRate ?? 0}
                onChange={(e) => {
                  const adj = Number(e.target.value);
                  setMedForm({
                    ...medForm,
                    adjustedRate: adj,
                    marginPercent: computeMarginPct(medForm.sellingPrice || medForm.mrp, adj),
                  });
                }}
                className={inputCls}
              />
            </Field>
            <Field label="Margin (%)">
              <input
                type="number"
                step="0.01"
                value={medForm.marginPercent ?? 0}
                onChange={(e) => setMedForm({ ...medForm, marginPercent: Number(e.target.value) })}
                className={inputCls}
              />
            </Field>

            <Field label="GST (%)">
              <input
                type="number"
                min={0}
                max={28}
                step="0.01"
                value={medForm.gstPercent ?? 12}
                onChange={(e) => setMedForm({ ...medForm, gstPercent: Number(e.target.value) })}
                className={inputCls}
              />
            </Field>
            <Field label="Box Number">
              <input
                maxLength={30}
                value={medForm.boxNumber || ''}
                onChange={(e) => setMedForm({ ...medForm, boxNumber: e.target.value })}
                placeholder="e.g. B-12"
                className={inputCls}
              />
            </Field>
            <Field label="Batch Number" required>
              <input
                required
                maxLength={60}
                value={medForm.batchNo || ''}
                onChange={(e) => setMedForm({ ...medForm, batchNo: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="HSN Code">
              <input
                maxLength={30}
                value={medForm.hsnCode || ''}
                onChange={(e) => setMedForm({ ...medForm, hsnCode: e.target.value })}
                placeholder="e.g. 30049099"
                className={inputCls}
              />
            </Field>

            <Field label="MFG (Date / Company)">
              <input
                maxLength={40}
                value={medForm.mfgDate || ''}
                onChange={(e) => setMedForm({ ...medForm, mfgDate: e.target.value })}
                placeholder="e.g. 2025-11"
                className={inputCls}
              />
            </Field>
            <Field label="Manufacturer">
              <input
                maxLength={120}
                value={medForm.manufacturer || ''}
                onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })}
                placeholder="e.g. Cipla Ltd"
                className={inputCls}
              />
            </Field>
            <Field label="Loose (Units)">
              <input
                type="number"
                min={0}
                value={medForm.looseQty ?? 0}
                onChange={(e) => setMedForm({ ...medForm, looseQty: Number(e.target.value) })}
                className={inputCls}
              />
            </Field>
            <Field label="Minimum Stock Alert" required>
              <input
                type="number"
                min={0}
                required
                value={medForm.minStock ?? 0}
                onChange={(e) => setMedForm({ ...medForm, minStock: Number(e.target.value) })}
                className={inputCls}
              />
            </Field>

            <Field label="Rack Number">
              <input
                maxLength={30}
                value={medForm.rackNo || ''}
                onChange={(e) => setMedForm({ ...medForm, rackNo: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="Barcode">
              <input
                maxLength={60}
                value={medForm.barcode || ''}
                onChange={(e) => setMedForm({ ...medForm, barcode: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>
          {(() => {
            const ps = parsePackSize(medForm.pack, medForm.unit);
            const mrpPack = Math.max(0, Number(medForm.mrp) || 0);
            const sellPack = Math.max(0, Number(medForm.sellingPrice || mrpPack) || 0);
            const adjPack =
              medForm.adjustedRate !== undefined && medForm.adjustedRate !== null && !Number.isNaN(Number(medForm.adjustedRate))
                ? Math.max(0, Number(medForm.adjustedRate))
                : computeAdjRate(medForm.purchasePrice, medForm.discountPercent, medForm.stockQty, medForm.freeQty);
            const looseSell = computeLoosePrice(sellPack, ps);
            const looseMrp = computeLoosePrice(mrpPack || sellPack, ps);
            const looseCost = computeLoosePrice(adjPack || Number(medForm.purchasePrice || 0), ps);
            const totalUnits = Math.max(0, Number(medForm.stockQty) || 0) * ps + Math.max(0, Number(medForm.looseQty) || 0);
            return (
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold">Pack Size</div>
                  <div className="font-mono font-semibold text-[#0F172A] mt-0.5">
                    {ps} unit{ps > 1 ? 's' : ''} / pack
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold">Pack Billing Price</div>
                  <div className="font-mono font-semibold text-[#047857] mt-0.5">
                    {formatCurrency(sellPack)} / Pack
                    {mrpPack > 0 && mrpPack !== sellPack ? ` (MRP ${formatCurrency(mrpPack)})` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold">Loose Billing Price</div>
                  <div className="font-mono font-semibold text-[#4338CA] mt-0.5">
                    {formatCurrency(looseSell)} / Unit
                    {ps > 1 && looseMrp !== looseSell ? ` (MRP ${formatCurrency(looseMrp)})` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold">Stock &amp; Unit Cost</div>
                  <div className="font-mono text-[#0F172A] mt-0.5">
                    {totalUnits} total units{looseCost > 0 ? ` · Cost ${formatCurrency(looseCost)}/u` : ''}
                  </div>
                </div>
              </div>
            );
          })()}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMedModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Medicine</button>
          </div>
        </form>
      </Modal>

      {/* Purchase Modal */}
      <Modal open={purModal} onClose={() => setPurModal(false)} title="Record Medicine Purchase (Auto-Updates Stock)" maxWidth="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const sup = distributors.find((d) => d.id === purSupplierId);
            const med = medicines.find((m) => m.id === purMedId);
            if (!sup || !med) return;
            const sub = purQty * purPrice;
            const gst = sub * ((med.gstPercent ?? 12) / 100);
            await onCreatePurchase(
              {
                poNumber: `PO-2026-${String(purchases.length + 1).padStart(3, '0')}`,
                invoiceNo: purInvoiceNo || `SUP-${Date.now().toString().slice(-4)}`,
                invoiceDate: todayStr(),
                supplierId: sup.id,
                supplierName: sup.companyName,
                items: [{ name: med.name, batchNo: med.batchNo, expiryDate: med.expiryDate, qty: purQty, unitPrice: purPrice, gstPercent: med.gstPercent ?? 12, amount: sub, medicineId: med.id }],
                subtotal: sub,
                discount: 0,
                gstAmount: Number(gst.toFixed(2)),
                totalAmount: Math.round(sub + gst),
                paidAmount: 0,
                paymentStatus: 'Pending',
                status: 'Approved',
              },
              med.id,
              purQty
            );
            setPurModal(false);
          }}
          className="space-y-3.5"
        >
          <Field label="Pharmacy Distributor / Supplier" required>
            <select required value={purSupplierId} onChange={(e) => setPurSupplierId(e.target.value)} className={inputCls}>
              {pharmacyDistributors.length === 0 && <option value="">No pharmacy distributors found</option>}
              {pharmacyDistributors.map((d) => <option key={d.id} value={d.id}>{d.companyName}</option>)}
            </select>
          </Field>
          <Field label="Medicine" required>
            <select
              required
              value={purMedId}
              onChange={(e) => {
                setPurMedId(e.target.value);
                const m = medicines.find((x) => x.id === e.target.value);
                if (m) setPurPrice(m.purchasePrice || 0);
              }}
              className={inputCls}
            >
              {medicines.map((m) => <option key={m.id} value={m.id}>{m.name} (Stock: {m.stockQty})</option>)}
            </select>
          </Field>
          <Field label="Supplier Invoice No" required><input required value={purInvoiceNo} onChange={(e) => setPurInvoiceNo(e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity" required><input type="number" min={1} required value={purQty} onChange={(e) => setPurQty(Number(e.target.value))} className={inputCls} /></Field>
            <Field label="Unit Price (INR)" required><input type="number" min={0} step="0.01" required value={purPrice} onChange={(e) => setPurPrice(Number(e.target.value))} className={inputCls} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPurModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Approve Purchase & Add Stock</button>
          </div>
        </form>
      </Modal>
      {/* Add / Edit Pharmacy Distributor Modal */}
      <Modal open={distModal} onClose={() => setDistModal(false)} title={editingDist ? 'Edit Pharmacy Distributor' : 'Add Pharmacy Distributor'} maxWidth="max-w-xl">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (onSaveDistributor) {
              await onSaveDistributor({ ...distForm, distributorType: distForm.distributorType || 'Pharmacy' }, editingDist?.id);
            }
            setDistModal(false);
          }}
          className="space-y-3.5"
        >
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Company Name" required><input required value={distForm.companyName || ''} onChange={(e) => setDistForm({ ...distForm, companyName: e.target.value })} className={inputCls} /></Field>
            <Field label="Distributor Type" required>
              <select
                value={distForm.distributorType || 'Pharmacy'}
                onChange={(e) => setDistForm({ ...distForm, distributorType: e.target.value as 'Pharmacy' | 'Laboratory' | 'Both' })}
                className={inputCls}
              >
                <option value="Pharmacy">Pharmacy</option>
                <option value="Both">Both Pharmacy &amp; Lab</option>
              </select>
            </Field>
            <Field label="Contact Person"><input value={distForm.contactPerson || ''} onChange={(e) => setDistForm({ ...distForm, contactPerson: e.target.value })} className={inputCls} /></Field>
            <Field label="Phone" required><input required value={distForm.phone || ''} onChange={(e) => setDistForm({ ...distForm, phone: e.target.value })} className={inputCls} /></Field>
            <Field label="GSTIN"><input value={distForm.gstin || ''} onChange={(e) => setDistForm({ ...distForm, gstin: e.target.value })} className={inputCls} /></Field>
            <Field label="Drug License No"><input value={distForm.drugLicenseNo || ''} onChange={(e) => setDistForm({ ...distForm, drugLicenseNo: e.target.value })} className={inputCls} /></Field>
            <Field label="Payment Terms"><input value={distForm.paymentTerms || 'Net 30'} onChange={(e) => setDistForm({ ...distForm, paymentTerms: e.target.value })} className={inputCls} /></Field>
            <Field label="Opening Balance (INR)"><input type="number" value={distForm.openingBalance ?? 0} onChange={(e) => setDistForm({ ...distForm, openingBalance: Number(e.target.value) })} className={inputCls} /></Field>
            <Field label="Medicine Supplies / Notes" className="sm:col-span-2">
              <input value={distForm.supplyNotes || ''} onChange={(e) => setDistForm({ ...distForm, supplyNotes: e.target.value })} placeholder="e.g. Diabetes care, cardiac, insulin cold-chain..." className={inputCls} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDistModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Distributor</button>
          </div>
        </form>
      </Modal>

      {onAddDistributorBill && (
        <DistributorBillModal
          distributor={billDist}
          existingPurchasesCount={purchases.length}
          medicines={medicines}
          onClose={() => setBillDist(null)}
          onSubmit={onAddDistributorBill}
        />
      )}

      {onAddDistributorPayment && (
        <DistributorPaymentModal
          distributor={payDist}
          purchases={purchases}
          expenses={expenses}
          onClose={() => setPayDist(null)}
          onSubmit={onAddDistributorPayment}
        />
      )}

      <DistributorHistoryModal
        distributor={historyState?.dist || null}
        initialTab={historyState?.tab || 'items'}
        purchases={purchases}
        expenses={expenses}
        canCreate={canCreate}
        canEdit={canEdit}
        onAddBill={onAddDistributorBill ? (d) => setBillDist(d) : undefined}
        onAddPayment={onAddDistributorPayment ? (d) => setPayDist(d) : undefined}
        onClose={() => setHistoryState(null)}
      />

      {/* Bulk Import Medicines Modal */}
      <Modal
        open={bulkImportModal}
        onClose={() => !importingStock && setBulkImportModal(false)}
        title="Bulk Import Medicine Master & Stock (Excel / CSV)"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            <div className="text-xs text-[#475569] space-y-0.5">
              <div className="font-semibold text-[#0F172A]">Upload spreadsheet (.xlsx, .xls, or .csv)</div>
              <div>Matching Drug Name + Batch records already in inventory are automatically skipped.</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const sample = [
                    {
                      'Drug Name': 'Sample Tablet 500mg',
                      Composition: 'Generic Salt 500mg',
                      'Brand Name': 'Sample Brand',
                      Category: 'General',
                      Pack: '1x10',
                      Batch: 'B2026-01',
                      'Expiry Date': '2027-12-31',
                      Qty: 100,
                      Free: 0,
                      Loose: 0,
                      'Min Stock': 20,
                      'MRP (₹)': 60,
                      'Selling Price / Pack (₹)': 50,
                      'Rate (₹)': 30,
                      'Discount (%)': 0,
                      'GST (%)': 12,
                      'HSN Code': '30049099',
                      'Box Number': 'B-1',
                      MFG: '2026-01',
                      Supplier: 'Apex Pharma Distributors',
                    },
                  ];
                  const ws = XLSX.utils.json_to_sheet(sample);
                  const wb = XLSX.utils.book_new();
                  XLSX.utils.book_append_sheet(wb, ws, 'MedicineTemplate');
                  XLSX.writeFile(wb, 'Medicine_Master_Template.xlsx');
                }}
                className={btnSecondaryCls}
              >
                <Download className="w-4 h-4" /> Template
              </button>
              <label className={btnPrimaryCls}>
                <Upload className="w-4 h-4" /> Choose File
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setImportError(null);
                    setImportFileName(file.name);
                    try {
                      const data = await file.arrayBuffer();
                      const wb = XLSX.read(data, { cellDates: true });
                      const ws = wb.Sheets[wb.SheetNames[0]];
                      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
                      setImportRows(rows);
                      const existingKeys = new Set(
                        medicines.map((m) => `${m.name.trim().toLowerCase()}::${m.batchNo.trim().toLowerCase()}`)
                      );
                      const dups = rows.filter((r) => {
                        const rawName = String(
                          r.name ?? r['Drug Name'] ?? r['Drug Name / Composition'] ?? r['Medicine Name'] ?? r.Medicine ?? ''
                        ).trim().toLowerCase();
                        const rawBatch = String(
                          r.batchNo ?? r.Batch ?? r['Batch No'] ?? r['Batch Number'] ?? 'B-IMP'
                        ).trim().toLowerCase();
                        return rawName && existingKeys.has(`${rawName}::${rawBatch}`);
                      }).length;
                      setImportDuplicates(dups);
                    } catch (err) {
                      setImportRows([]);
                      setImportError(err instanceof Error ? err.message : 'Unable to read spreadsheet file.');
                    }
                  }}
                />
              </label>
            </div>
          </div>

          {importError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {importError}
            </div>
          )}

          {importRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0F172A]">
                  {importFileName} · {importRows.length} row(s) detected
                </span>
                {importDuplicates > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[#B45309]">
                    <AlertTriangle className="w-3.5 h-3.5" /> {importDuplicates} existing Drug + Batch match(es) will be skipped
                  </span>
                )}
              </div>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg max-h-60">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-[#64748B]">
                      {Object.keys(importRows[0]).slice(0, 7).map((k) => (
                        <th key={k} className="py-2 px-3 font-medium whitespace-nowrap">{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.slice(0, 6).map((r, i) => (
                      <tr key={i} className="border-b border-[#F1F5F9] last:border-b-0">
                        {Object.keys(importRows[0]).slice(0, 7).map((k) => {
                          const v = r[k];
                          const display = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '');
                          return <td key={k} className="py-2 px-3 text-[#334155] whitespace-nowrap">{display}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              disabled={importingStock}
              onClick={() => setBulkImportModal(false)}
              className={btnSecondaryCls}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importingStock || importRows.length === 0 || !onImportMedicines}
              onClick={async () => {
                if (!onImportMedicines || importRows.length === 0) return;
                setImportingStock(true);
                setImportError(null);
                try {
                  await onImportMedicines(importRows);
                  setBulkImportModal(false);
                  setImportRows([]);
                  setImportFileName('');
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'Bulk import failed.';
                  setImportError(msg);
                  onError?.(msg);
                } finally {
                  setImportingStock(false);
                }
              }}
              className={btnPrimaryCls}
            >
              <Upload className="w-4 h-4" />
              {importingStock ? 'Importing...' : `Import ${importRows.length} Medicine(s)`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function StatBox({
  label,
  value,
  sub,
  icon,
  warn,
  danger,
  tone = 'teal',
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: React.ReactNode;
  warn?: boolean;
  danger?: boolean;
  tone?: 'teal' | 'emerald' | 'sky' | 'indigo' | 'violet' | 'amber' | 'rose';
}) {
  const palette = {
    teal: 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]',
    emerald: 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]',
    sky: 'bg-[#F0F9FF] border-[#BAE6FD] text-[#0369A1]',
    indigo: 'bg-[#EEF2FF] border-[#C7D2FE] text-[#4338CA]',
    violet: 'bg-[#F5F3FF] border-[#DDD6FE] text-[#6D28D9]',
    amber: 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
    rose: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  }[tone];
  const iconBg = {
    teal: 'bg-[#0F766E] text-white',
    emerald: 'bg-[#059669] text-white',
    sky: 'bg-[#0284C7] text-white',
    indigo: 'bg-[#4338CA] text-white',
    violet: 'bg-[#6D28D9] text-white',
    amber: 'bg-[#D97706] text-white',
    rose: 'bg-[#DC2626] text-white',
  }[tone];
  return (
    <div className={`border rounded-2xl p-4 flex items-start justify-between gap-3 ${palette}`}>
      <div className="min-w-0">
        <div className="text-xs font-medium opacity-90 mb-1.5 whitespace-nowrap truncate">{label}</div>
        <div className={`text-xl font-mono font-semibold tabular-nums ${danger ? 'text-[#B91C1C]' : warn ? 'text-[#B45309]' : 'text-[#0F172A]'}`}>
          {value}
        </div>
        {sub && <div className="text-[11px] opacity-80 mt-1 truncate">{sub}</div>}
      </div>
      {icon && (
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
          {icon}
        </div>
      )}
    </div>
  );
}

function AlertGroup({ title, items, tone }: { title: string; items: { name: string; meta: string }[]; tone: 'warning' | 'danger' | 'info' }) {
  const titleColor = tone === 'danger' ? 'text-[#B91C1C]' : tone === 'warning' ? 'text-[#B45309]' : 'text-[#0F766E]';
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <h3 className={`text-sm font-semibold mb-3 ${titleColor}`}>{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-[#64748B]">No alerts in this category.</p>
      ) : (
        <ul className="divide-y divide-[#F1F5F9]">
          {items.map((it, i) => (
            <li key={i} className="py-2.5 text-xs">
              <div className="font-medium text-[#0F172A]">{it.name}</div>
              <div className="text-[#64748B] mt-0.5">{it.meta}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
