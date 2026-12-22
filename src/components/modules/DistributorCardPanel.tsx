import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Pill,
  FlaskConical,
  Download,
  Wallet,
  Pencil,
  FilePlus2,
  ListChecks,
  Plus,
  Trash2,
  Search,
} from 'lucide-react';
import {
  Distributor,
  Expense,
  LineItem,
  Medicine,
  PharmacyPurchase,
} from '../../lib/types';
import { todayStr } from '../../lib/firebase';
import { downloadDistributorStatementPdf } from '../../lib/pdf';
import {
  DiscountInput,
  DiscountMode,
  computeDiscountAmount,
} from '../ui/DiscountInput';
import {
  Modal,
  Field,
  StatusText,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
  formatCurrency,
} from '../ui/Primitives';

export interface DistributorPaymentPayload {
  distributor: Distributor;
  amount: number;
  date: string;
  paymentMode: Expense['paymentMode'];
  referenceNo?: string;
  notes?: string;
  targetPurchaseId?: string;
}

export interface DistributorBillPayload {
  distributor: Distributor;
  purchase: Omit<PharmacyPurchase, 'id' | 'createdBy'>;
  stockAdditions: { medicineId: string; addQty: number }[];
  paidMode?: Expense['paymentMode'];
  referenceNo?: string;
}

const effectiveType = (d: Distributor): 'Pharmacy' | 'Laboratory' | 'Both' =>
  d.distributorType || 'Pharmacy';

export function getDistributorPurchases(dist: Distributor, purchases: PharmacyPurchase[]) {
  return purchases
    .filter((p) => p.supplierId === dist.id)
    .sort((a, b) => (b.invoiceDate || '').localeCompare(a.invoiceDate || ''));
}

export function getDistributorPayments(dist: Distributor, expenses: Expense[]) {
  const code = (dist.distributorCode || '').toLowerCase();
  const name = (dist.companyName || '').toLowerCase();
  return expenses
    .filter((e) => {
      const cat = (e.category || '').toLowerCase();
      if (!cat.includes('reagent') && !cat.includes('supplier') && !cat.includes('distributor') && !cat.includes('medicine') && !cat.includes('pharmacy')) {
        return false;
      }
      const vendorMatch = e.vendor && e.vendor.toLowerCase() === name;
      const codeMatch = code && `${e.description || ''} ${e.notes || ''}`.toLowerCase().includes(code);
      return Boolean(vendorMatch || codeMatch);
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export function computeAmountPaidTillNow(
  dist: Distributor,
  supPurchases: PharmacyPurchase[],
  supPayments: Expense[]
) {
  const paidOnBills = supPurchases.reduce((s, p) => s + (p.paidAmount || 0), 0);
  const paidViaVouchers = supPayments.reduce((s, e) => s + (e.amount || 0), 0);
  // Avoid double-counting when a bill payment also creates an expense voucher:
  // vouchers represent actual cash/UPI/bank payouts recorded; paidOnBills includes initial payments on bills.
  return Math.max(paidOnBills, paidViaVouchers);
}

interface CardProps {
  distributor: Distributor;
  purchases: PharmacyPurchase[];
  expenses?: Expense[];
  context?: 'all' | 'pharmacy' | 'lab';
  canCreate?: boolean;
  canEdit?: boolean;
  canSeeFinance?: boolean;
  onAddBill?: (d: Distributor) => void;
  onAddPayment?: (d: Distributor) => void;
  onViewHistory?: (d: Distributor, initialTab: 'items' | 'bills' | 'payments') => void;
  onEdit?: (d: Distributor) => void;
  onDelete?: (d: Distributor) => void;
}

export function DistributorCard({
  distributor: d,
  purchases,
  expenses = [],
  context = 'all',
  canCreate = false,
  canEdit = false,
  canSeeFinance = true,
  onAddBill,
  onAddPayment,
  onViewHistory,
  onEdit,
  onDelete,
}: CardProps) {
  const supPurchases = useMemo(() => getDistributorPurchases(d, purchases), [d, purchases]);
  const supPayments = useMemo(() => getDistributorPayments(d, expenses), [d, expenses]);
  const totalBilled = useMemo(
    () => supPurchases.reduce((s, p) => s + (p.totalAmount || 0), 0),
    [supPurchases]
  );
  const amountPaidTillNow = useMemo(
    () => computeAmountPaidTillNow(d, supPurchases, supPayments),
    [d, supPurchases, supPayments]
  );
  const totalItemsPurchased = useMemo(
    () => supPurchases.reduce((s, p) => s + (p.items?.length || 0), 0),
    [supPurchases]
  );

  const dType = effectiveType(d);
  const iconBoxCls =
    dType === 'Laboratory'
      ? 'bg-[#E0F2FE] text-[#0284C7]'
      : dType === 'Both'
      ? 'bg-[#CCFBF1] text-[#0F766E]'
      : 'bg-[#ECFDF5] text-[#059669]';
  const typeTextCls =
    dType === 'Laboratory'
      ? 'text-[#0284C7]'
      : dType === 'Both'
      ? 'text-[#0F766E]'
      : 'text-[#059669]';
  const hoverBorder =
    dType === 'Laboratory'
      ? 'hover:border-[#7DD3FC]'
      : dType === 'Both'
      ? 'hover:border-[#5EEAD4]'
      : 'hover:border-[#6EE7B7]';

  const itemsLabel =
    context === 'lab' || dType === 'Laboratory'
      ? 'Reagents Purchased'
      : dType === 'Both'
      ? 'Reagents & Items'
      : 'Items Purchased';

  return (
    <div className={`bg-white border border-[#DCE6EE] ${hoverBorder} rounded-2xl p-5 space-y-4 transition-colors`}>
      {/* Header row with Name + Balance Due + Amount Paid Till Now */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconBoxCls}`}>
            {dType === 'Laboratory' ? (
              <FlaskConical className="w-5 h-5" />
            ) : dType === 'Both' ? (
              <Truck className="w-5 h-5" />
            ) : (
              <Pill className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-[#0F172A]">{d.companyName}</h3>
              <span className="text-[#CBD5E1]">·</span>
              <StatusText status={d.status} />
            </div>
            <p className="text-xs text-[#5B6B7F] mt-0.5 tabular-nums">
              <span className={`font-medium ${typeTextCls}`}>
                {dType === 'Both' ? 'Pharmacy & Lab' : dType}
              </span>
              <span className="mx-1.5 text-[#CBD5E1]">·</span>
              <span className="font-mono">{d.distributorCode}</span>
              <span className="mx-1.5 text-[#CBD5E1]">·</span>
              <span>{d.paymentTerms || 'Net 30'}</span>
            </p>
          </div>
        </div>

        {/* Financial summary: Balance Due beside Amount Paid Till Now */}
        <div className="flex items-stretch gap-2.5 shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-[#FEF2F2]/70 border border-[#FECACA]/70 text-right min-w-[104px]">
            <div className="text-[10px] font-medium text-[#991B1B]">Balance Due</div>
            <div
              className={`text-sm font-mono font-semibold tabular-nums ${
                (d.currentBalance || 0) > 0 ? 'text-[#B91C1C]' : 'text-[#059669]'
              }`}
            >
              {canSeeFinance ? formatCurrency(d.currentBalance || 0) : '—'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onViewHistory?.(d, 'payments')}
            className="px-3 py-1.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] hover:border-[#34D399] text-right min-w-[116px] transition-colors cursor-pointer"
            title="Click to view all payments done to this distributor"
          >
            <div className="text-[10px] font-medium text-[#065F46]">Paid Till Now</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-[#047857]">
              {canSeeFinance ? formatCurrency(amountPaidTillNow) : '—'}
            </div>
          </button>
        </div>
      </div>

      {/* Contact & summary metadata */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[#475569] border-t border-[#F1F5F9] pt-3">
        <div><strong>Contact:</strong> {d.contactPerson || '-'}</div>
        <div><strong>Phone:</strong> <span className="font-mono tabular-nums">{d.phone}</span></div>
        <div><strong>GSTIN:</strong> <span className="font-mono">{d.gstin || '-'}</span></div>
        <div><strong>License / DL:</strong> <span className="font-mono">{d.drugLicenseNo || '-'}</span></div>
        <div>
          <strong>Bills:</strong>{' '}
          <span className="font-mono tabular-nums">
            {supPurchases.length} ({canSeeFinance ? formatCurrency(totalBilled) : '—'})
          </span>
        </div>
        <div>
          <strong>{itemsLabel}:</strong>{' '}
          <span className="font-mono tabular-nums">{totalItemsPurchased} line{totalItemsPurchased === 1 ? '' : 's'}</span>
        </div>
        {d.supplyNotes && (
          <div className="col-span-2 text-[#5B6B7F]"><strong>Supplies:</strong> {d.supplyNotes}</div>
        )}
      </div>

      {/* Action buttons right on every distributor card */}
      <div className="flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {canCreate && onAddBill && (
            <button
              type="button"
              onClick={() => onAddBill(d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0369A1] bg-[#F0F9FF] hover:bg-[#E0F2FE] border border-[#BAE6FD] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" /> Add Bill
            </button>
          )}
          {onViewHistory && (
            <button
              type="button"
              onClick={() => onViewHistory(d, 'items')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#4338CA] bg-[#EEF2FF] hover:bg-[#E0E7FF] border border-[#C7D2FE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <ListChecks className="w-3.5 h-3.5" /> {itemsLabel}
            </button>
          )}
          {canEdit && onAddPayment && (
            <button
              type="button"
              onClick={() => onAddPayment(d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#047857] bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" /> Add Payment
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => downloadDistributorStatementPdf(d, supPurchases)}
            className={btnGhostCls}
          >
            <Download className="w-3.5 h-3.5" /> Statement
          </button>
          {canEdit && onEdit && (
            <button type="button" onClick={() => onEdit(d)} className={btnGhostCls}>
              <Pencil className="w-3.5 h-3.5" /> Edit
            </button>
          )}
          {canEdit && onDelete && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Are you sure you want to delete distributor "${d.companyName}" (${d.distributorCode})?`)) {
                  onDelete(d);
                }
              }}
              className="px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
              title="Delete distributor"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* MULTI-ITEM ADD BILL MODAL (Medicines or Lab Reagents / Kits / Consumables) */
/* -------------------------------------------------------------------------- */

interface DraftBillItem {
  name: string;
  medicineId?: string;
  batchNo: string;
  expiryDate: string;
  qty: number;
  unitPrice: number;
  gstPercent: number;
}

export function DistributorBillModal({
  distributor,
  existingPurchasesCount,
  medicines = [],
  onClose,
  onSubmit,
}: {
  distributor: Distributor | null;
  existingPurchasesCount: number;
  medicines?: Medicine[];
  onClose: () => void;
  onSubmit: (payload: DistributorBillPayload) => Promise<void>;
}) {
  const isLab = distributor?.distributorType === 'Laboratory';
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayStr());
  const [discountMode, setDiscountMode] = useState<DiscountMode>('amount');
  const [discountValue, setDiscountValue] = useState(0);
  const [paidNow, setPaidNow] = useState<string>('0');
  const [paidMode, setPaidMode] = useState<Expense['paymentMode']>('Bank Transfer');
  const [referenceNo, setReferenceNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<DraftBillItem[]>([
    { name: '', batchNo: '', expiryDate: '', qty: 1, unitPrice: 0, gstPercent: isLab ? 12 : 12 },
  ]);

  useEffect(() => {
    if (distributor) {
      setInvoiceNo('');
      setInvoiceDate(todayStr());
      setDiscountMode('amount');
      setDiscountValue(0);
      setPaidNow('0');
      setPaidMode('Bank Transfer');
      setReferenceNo('');
      setItems([{ name: '', batchNo: '', expiryDate: '', qty: 1, unitPrice: 0, gstPercent: 12 }]);
    }
  }, [distributor?.id]);

  if (!distributor) return null;

  const subtotal = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0);
  const discount = computeDiscountAmount(subtotal, discountMode, discountValue);
  const taxable = Math.max(0, subtotal - discount);
  const gstAmount = items.reduce((s, it) => {
    const lineAmt = (Number(it.qty) || 0) * (Number(it.unitPrice) || 0);
    const share = subtotal > 0 ? lineAmt / subtotal : 0;
    return s + share * taxable * ((Number(it.gstPercent) || 0) / 100);
  }, 0);
  const totalAmount = Math.round(taxable + gstAmount);
  const paidNum = Math.min(totalAmount, Math.max(0, Number(paidNow) || 0));

  const updateRow = (idx: number, patch: Partial<DraftBillItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const valid = items.filter((it) => it.name.trim().length > 0 && it.qty > 0);
    if (valid.length === 0) return;
    setSaving(true);
    try {
      const lineItems: LineItem[] = valid.map((it) => ({
        name: it.name.trim(),
        ...(it.batchNo.trim() ? { batchNo: it.batchNo.trim() } : {}),
        ...(it.expiryDate ? { expiryDate: it.expiryDate } : {}),
        ...(it.medicineId ? { medicineId: it.medicineId } : {}),
        qty: Number(it.qty) || 1,
        unitPrice: Number(it.unitPrice) || 0,
        gstPercent: Number(it.gstPercent) || 0,
        amount: Number(((Number(it.qty) || 1) * (Number(it.unitPrice) || 0)).toFixed(2)),
      }));
      const stockAdditions = valid
        .filter((it) => Boolean(it.medicineId))
        .map((it) => ({ medicineId: it.medicineId!, addQty: Number(it.qty) || 0 }));
      const prefix = isLab ? 'LAB-PO' : 'PO';
      const poNumber = `${prefix}-${new Date().getFullYear()}-${String(existingPurchasesCount + 1).padStart(3, '0')}`;
      const status: PharmacyPurchase['paymentStatus'] =
        paidNum >= totalAmount && totalAmount > 0 ? 'Paid' : paidNum > 0 ? 'Partial' : 'Pending';

      await onSubmit({
        distributor,
        purchase: {
          poNumber,
          invoiceNo: invoiceNo.trim() || `INV-${Date.now().toString().slice(-5)}`,
          invoiceDate: invoiceDate || todayStr(),
          supplierId: distributor.id,
          supplierName: distributor.companyName,
          items: lineItems,
          subtotal: Number(subtotal.toFixed(2)),
          discount,
          ...(discount > 0 ? { discountType: discountMode, discountValue } : {}),
          gstAmount: Number(gstAmount.toFixed(2)),
          totalAmount,
          paidAmount: paidNum,
          paymentStatus: status,
          status: 'Approved',
        },
        stockAdditions,
        paidMode,
        referenceNo: referenceNo.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Add Bill · ${distributor.companyName}`}
      subtitle={
        isLab
          ? 'Record reagents, diagnostic kits, vacutainers & lab consumables purchased on this invoice'
          : 'Record medicines or supplies purchased — linked medicines automatically add to pharmacy stock'
      }
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <Field label="Distributor Invoice / Bill No" required>
            <input
              required
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder="e.g. INV-2026-4412"
              className={inputCls}
            />
          </Field>
          <Field label="Bill Date" required>
            <input
              type="date"
              required
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0F172A]">
              {isLab ? 'Reagents / Diagnostic Kits / Items' : 'Medicines / Items Purchased'} ({items.length})
            </span>
            <button
              type="button"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  { name: '', batchNo: '', expiryDate: '', qty: 1, unitPrice: 0, gstPercent: 12 },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:text-[#115E59] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Line Item
            </button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE6EE] space-y-2"
              >
                <div className="grid grid-cols-12 gap-2 items-center">
                  <div className={isLab || medicines.length === 0 ? 'col-span-11' : 'col-span-6'}>
                    <input
                      required
                      value={it.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      placeholder={
                        isLab
                          ? 'Reagent / kit name (e.g. HbA1c Cartridge, EDTA Tubes)'
                          : 'Medicine / item name'
                      }
                      className={`${inputCls} py-1.5 text-xs`}
                    />
                  </div>
                  {!isLab && medicines.length > 0 && (
                    <div className="col-span-5">
                      <select
                        value={it.medicineId || ''}
                        onChange={(e) => {
                          const med = medicines.find((m) => m.id === e.target.value);
                          if (med) {
                            updateRow(idx, {
                              medicineId: med.id,
                              name: med.name,
                              batchNo: med.batchNo || '',
                              expiryDate: med.expiryDate || '',
                              unitPrice: med.purchasePrice || med.sellingPrice || 0,
                              gstPercent: med.gstPercent ?? 12,
                            });
                          } else {
                            updateRow(idx, { medicineId: undefined });
                          }
                        }}
                        className={`${inputCls} py-1.5 text-xs`}
                      >
                        <option value="">Link stock medicine (optional)</option>
                        {medicines.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} (Stock {m.stockQty})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="col-span-1 flex justify-end">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    value={it.batchNo}
                    onChange={(e) => updateRow(idx, { batchNo: e.target.value })}
                    placeholder="Batch / Lot No"
                    className={`${inputCls} py-1.5 text-xs font-mono`}
                  />
                  <input
                    type="date"
                    value={it.expiryDate}
                    onChange={(e) => updateRow(idx, { expiryDate: e.target.value })}
                    className={`${inputCls} py-1.5 text-xs font-mono`}
                    title="Expiry date"
                  />
                  <input
                    type="number"
                    min={1}
                    required
                    value={it.qty}
                    onChange={(e) => updateRow(idx, { qty: Number(e.target.value) })}
                    placeholder="Qty"
                    className={`${inputCls} py-1.5 text-xs font-mono`}
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={it.unitPrice}
                    onChange={(e) => updateRow(idx, { unitPrice: Number(e.target.value) })}
                    placeholder="Rate (INR)"
                    className={`${inputCls} py-1.5 text-xs font-mono`}
                  />
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={it.gstPercent}
                    onChange={(e) => updateRow(idx, { gstPercent: Number(e.target.value) })}
                    placeholder="GST %"
                    className={`${inputCls} py-1.5 text-xs font-mono`}
                    title="GST %"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-4 gap-3 pt-2 border-t border-[#E2E8F0] items-start">
          <DiscountInput
            label="Discount"
            subtotal={subtotal}
            mode={discountMode}
            value={discountValue}
            onModeChange={setDiscountMode}
            onValueChange={setDiscountValue}
          />
          <Field label="Paid Now (INR)">
            <input
              type="number"
              min={0}
              max={totalAmount}
              value={paidNow}
              onChange={(e) => setPaidNow(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </Field>
          <Field label="Payment Mode">
            <select
              value={paidMode}
              onChange={(e) => setPaidMode(e.target.value as Expense['paymentMode'])}
              className={inputCls}
            >
              <option>Cash</option>
              <option>UPI</option>
              <option>Card</option>
              <option>Bank Transfer</option>
            </select>
          </Field>
          <Field label="Ref / UTR No">
            <input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="Optional"
              className={`${inputCls} font-mono`}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-mono tabular-nums">
          <span>Subtotal: <strong>{formatCurrency(subtotal)}</strong></span>
          <span>GST: <strong>{formatCurrency(gstAmount)}</strong></span>
          <span className="text-sm text-[#0F172A]">Bill Total: <strong>{formatCurrency(totalAmount)}</strong></span>
          <span className="text-[#B91C1C]">Added to Due: <strong>{formatCurrency(Math.max(0, totalAmount - paidNum))}</strong></span>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={btnSecondaryCls}>Cancel</button>
          <button type="submit" disabled={saving} className={btnPrimaryCls}>
            {saving ? 'Saving Bill...' : 'Save Bill & Update Ledger'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* ADD PAYMENT MODAL (Cash / UPI / Card / Bank + Auto Expense Voucher)        */
/* -------------------------------------------------------------------------- */

export function DistributorPaymentModal({
  distributor,
  purchases,
  expenses = [],
  onClose,
  onSubmit,
}: {
  distributor: Distributor | null;
  purchases: PharmacyPurchase[];
  expenses?: Expense[];
  onClose: () => void;
  onSubmit: (payload: DistributorPaymentPayload) => Promise<void>;
}) {
  const supPurchases = useMemo(
    () => (distributor ? getDistributorPurchases(distributor, purchases) : []),
    [distributor, purchases]
  );
  const supPayments = useMemo(
    () => (distributor ? getDistributorPayments(distributor, expenses) : []),
    [distributor, expenses]
  );
  const unpaidBills = supPurchases.filter((p) => (p.totalAmount || 0) - (p.paidAmount || 0) > 0);
  const paidTillNow = distributor ? computeAmountPaidTillNow(distributor, supPurchases, supPayments) : 0;

  const [amount, setAmount] = useState<string>(String(distributor?.currentBalance || 0));
  const [date, setDate] = useState(todayStr());
  const [paymentMode, setPaymentMode] = useState<Expense['paymentMode']>('Bank Transfer');
  const [referenceNo, setReferenceNo] = useState('');
  const [targetPurchaseId, setTargetPurchaseId] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (distributor) {
      setAmount(String(distributor.currentBalance || 0));
      setDate(todayStr());
      setPaymentMode('Bank Transfer');
      setReferenceNo('');
      setTargetPurchaseId('');
      setNotes('');
    }
  }, [distributor?.id, distributor?.currentBalance]);

  if (!distributor) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title={`Add Payment · ${distributor.companyName}`}
      subtitle={`Current Due: ${formatCurrency(distributor.currentBalance || 0)} · Paid Till Now: ${formatCurrency(paidTillNow)}`}
      maxWidth="max-w-md"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const amt = Number(amount) || 0;
          if (amt <= 0) return;
          setSaving(true);
          try {
            await onSubmit({
              distributor,
              amount: amt,
              date: date || todayStr(),
              paymentMode,
              referenceNo: referenceNo.trim(),
              notes: notes.trim(),
              targetPurchaseId: targetPurchaseId || undefined,
            });
            onClose();
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-3.5"
      >
        <div className="grid grid-cols-2 gap-3 text-center">
          <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
            <div className="text-[11px] text-[#991B1B]">Balance Due</div>
            <div className="text-base font-mono font-semibold text-[#B91C1C] tabular-nums">
              {formatCurrency(distributor.currentBalance || 0)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
            <div className="text-[11px] text-[#065F46]">Paid Till Now</div>
            <div className="text-base font-mono font-semibold text-[#047857] tabular-nums">
              {formatCurrency(paidTillNow)}
            </div>
          </div>
        </div>

        <Field label="Payment Amount (INR)" required>
          <input
            type="number"
            min={1}
            step="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputCls} font-mono`}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Payment Date" required>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Payment Mode" required>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as Expense['paymentMode'])}
              className={inputCls}
            >
              <option>Cash</option>
              <option>UPI</option>
              <option>Card</option>
              <option>Bank Transfer</option>
            </select>
          </Field>
        </div>

        {unpaidBills.length > 0 && (
          <Field label="Allocate Against Bill (Optional)">
            <select
              value={targetPurchaseId}
              onChange={(e) => setTargetPurchaseId(e.target.value)}
              className={inputCls}
            >
              <option value="">Auto-allocate to oldest unpaid bills</option>
              {unpaidBills.map((b) => {
                const due = Math.max(0, b.totalAmount - (b.paidAmount || 0));
                return (
                  <option key={b.id} value={b.id}>
                    {b.invoiceNo} ({b.invoiceDate}) — Due {formatCurrency(due)}
                  </option>
                );
              })}
            </select>
          </Field>
        )}

        <Field label="Reference / UTR / Cheque No">
          <input
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
            placeholder="e.g. UTR123456789"
            className={`${inputCls} font-mono`}
          />
        </Field>
        <Field label="Notes">
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Payment remarks..."
            className={inputCls}
          />
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={btnSecondaryCls}>Cancel</button>
          <button type="submit" disabled={saving} className={btnPrimaryCls}>
            {saving ? 'Recording...' : 'Record Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* REAGENTS / ITEMS, BILLS & PAYMENTS HISTORY MODAL                           */
/* -------------------------------------------------------------------------- */

export function DistributorHistoryModal({
  distributor,
  initialTab = 'items',
  purchases,
  expenses = [],
  canCreate = false,
  canEdit = false,
  onAddBill,
  onAddPayment,
  onClose,
}: {
  distributor: Distributor | null;
  initialTab?: 'items' | 'bills' | 'payments';
  purchases: PharmacyPurchase[];
  expenses?: Expense[];
  canCreate?: boolean;
  canEdit?: boolean;
  onAddBill?: (d: Distributor) => void;
  onAddPayment?: (d: Distributor) => void;
  onClose: () => void;
}) {
  const [subTab, setSubTab] = useState<'items' | 'bills' | 'payments'>(initialTab);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSubTab(initialTab);
    setSearch('');
  }, [distributor?.id, initialTab]);

  const supPurchases = useMemo(
    () => (distributor ? getDistributorPurchases(distributor, purchases) : []),
    [distributor, purchases]
  );
  const supPayments = useMemo(
    () => (distributor ? getDistributorPayments(distributor, expenses) : []),
    [distributor, expenses]
  );

  const flatItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = supPurchases.flatMap((p) =>
      (p.items || []).map((it, idx) => ({
        key: `${p.id}-${idx}`,
        invoiceNo: p.invoiceNo,
        poNumber: p.poNumber,
        invoiceDate: p.invoiceDate,
        name: it.name,
        batchNo: it.batchNo || '-',
        expiryDate: it.expiryDate || '-',
        qty: it.qty,
        unitPrice: it.unitPrice,
        gstPercent: it.gstPercent ?? 0,
        amount: it.amount,
      }))
    );
    if (!q) return list;
    return list.filter((it) =>
      `${it.name} ${it.batchNo} ${it.invoiceNo} ${it.poNumber}`.toLowerCase().includes(q)
    );
  }, [supPurchases, search]);

  if (!distributor) return null;

  const totalBilled = supPurchases.reduce((s, p) => s + (p.totalAmount || 0), 0);
  const paidTillNow = computeAmountPaidTillNow(distributor, supPurchases, supPayments);
  const isLab = distributor.distributorType === 'Laboratory';
  const itemsTabTitle = isLab ? 'Reagents Purchased' : distributor.distributorType === 'Both' ? 'Reagents & Items' : 'Items Purchased';

  return (
    <Modal
      open
      onClose={onClose}
      title={`${distributor.companyName} · Ledger & Purchases`}
      subtitle={`${distributor.distributorCode} · ${distributor.phone}`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD]">
            <div className="text-[11px] font-medium text-[#0369A1]">Total Billed ({supPurchases.length} bills)</div>
            <div className="text-lg font-mono font-semibold text-[#0F172A] tabular-nums">{formatCurrency(totalBilled)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
            <div className="text-[11px] font-medium text-[#065F46]">Amount Paid Till Now</div>
            <div className="text-lg font-mono font-semibold text-[#047857] tabular-nums">{formatCurrency(paidTillNow)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
            <div className="text-[11px] font-medium text-[#991B1B]">Balance Due</div>
            <div className="text-lg font-mono font-semibold text-[#B91C1C] tabular-nums">{formatCurrency(distributor.currentBalance || 0)}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE6EE]">
          <div className="flex items-center gap-1">
            {([
              ['items', `${itemsTabTitle} (${flatItems.length})`],
              ['bills', `Bills (${supPurchases.length})`],
              ['payments', `Payments Done (${supPayments.length})`],
            ] as ['items' | 'bills' | 'payments', string][]).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSubTab(k)}
                className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  subTab === k
                    ? 'border-[#0284C7] text-[#0369A1]'
                    : 'border-transparent text-[#5B6B7F] hover:text-[#0F172A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 pb-1.5">
            {canCreate && onAddBill && (
              <button
                type="button"
                onClick={() => { onClose(); onAddBill(distributor); }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0369A1] bg-[#F0F9FF] border border-[#BAE6FD] rounded-lg cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> Add Bill
              </button>
            )}
            {canEdit && onAddPayment && (
              <button
                type="button"
                onClick={() => { onClose(); onAddPayment(distributor); }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" /> Add Payment
              </button>
            )}
          </div>
        </div>

        {subTab === 'items' && (
          <div className="space-y-3">
            <div className="relative max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reagent, item, batch, or invoice..."
                className={`${inputCls} pl-8 py-1.5 text-xs`}
              />
            </div>
            <div className="border border-[#DCE6EE] rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC] sticky top-0">
                    <tr className="border-b border-[#E2E8F0] text-left text-[#64748B]">
                      <th className="py-2 px-3 font-medium">Date · Bill No</th>
                      <th className="py-2 px-3 font-medium">{isLab ? 'Reagent / Kit Name' : 'Item Name'}</th>
                      <th className="py-2 px-3 font-medium">Batch / Expiry</th>
                      <th className="py-2 px-3 font-medium text-right">Qty</th>
                      <th className="py-2 px-3 font-medium text-right">Rate</th>
                      <th className="py-2 px-3 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {flatItems.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-[#64748B]">
                          No purchased reagents or items recorded yet. Click <strong>Add Bill</strong> to add one.
                        </td>
                      </tr>
                    ) : (
                      flatItems.map((it) => (
                        <tr key={it.key} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            <div>{it.invoiceDate}</div>
                            <div className="text-[11px] text-[#64748B]">{it.invoiceNo}</div>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-[#0F172A]">{it.name}</td>
                          <td className="py-2.5 px-3 font-mono text-[#5B6B7F] tabular-nums whitespace-nowrap">
                            {it.batchNo} · {it.expiryDate}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right tabular-nums">{it.qty}</td>
                          <td className="py-2.5 px-3 font-mono text-right tabular-nums">{formatCurrency(it.unitPrice)}</td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-right tabular-nums">{formatCurrency(it.amount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'bills' && (
          <div className="border border-[#DCE6EE] rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] sticky top-0">
                  <tr className="border-b border-[#E2E8F0] text-left text-[#64748B]">
                    <th className="py-2 px-3 font-medium">Date</th>
                    <th className="py-2 px-3 font-medium">PO / Invoice</th>
                    <th className="py-2 px-3 font-medium">Items</th>
                    <th className="py-2 px-3 font-medium text-right">Total</th>
                    <th className="py-2 px-3 font-medium text-right">Paid</th>
                    <th className="py-2 px-3 font-medium text-right">Due</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {supPurchases.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#64748B]">
                        No bills added yet for this distributor.
                      </td>
                    </tr>
                  ) : (
                    supPurchases.map((p) => {
                      const due = Math.max(0, (p.totalAmount || 0) - (p.paidAmount || 0));
                      return (
                        <tr key={p.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{p.invoiceDate}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            <div className="font-medium text-[#0F172A]">{p.invoiceNo}</div>
                            <div className="text-[11px] text-[#64748B]">{p.poNumber}</div>
                          </td>
                          <td className="py-2.5 px-3 text-[#475569]">
                            {(p.items || []).map((i) => `${i.name} ×${i.qty}`).join(', ')}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right tabular-nums">{formatCurrency(p.totalAmount)}</td>
                          <td className="py-2.5 px-3 font-mono text-right tabular-nums text-[#047857]">{formatCurrency(p.paidAmount || 0)}</td>
                          <td className="py-2.5 px-3 font-mono text-right tabular-nums text-[#B91C1C]">{formatCurrency(due)}</td>
                          <td className="py-2.5 px-3"><StatusText status={p.paymentStatus} /></td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === 'payments' && (
          <div className="border border-[#DCE6EE] rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] sticky top-0">
                  <tr className="border-b border-[#E2E8F0] text-left text-[#64748B]">
                    <th className="py-2 px-3 font-medium">Date</th>
                    <th className="py-2 px-3 font-medium">Voucher</th>
                    <th className="py-2 px-3 font-medium">Mode</th>
                    <th className="py-2 px-3 font-medium">Ref No</th>
                    <th className="py-2 px-3 font-medium">Notes / Description</th>
                    <th className="py-2 px-3 font-medium text-right">Amount Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {supPayments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#64748B]">
                        No separate payment vouchers recorded yet. Click <strong>Add Payment</strong> to record a payment.
                      </td>
                    </tr>
                  ) : (
                    supPayments.map((e) => (
                      <tr key={e.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{e.date}</td>
                        <td className="py-2.5 px-3 font-mono text-[#0F172A] whitespace-nowrap">{e.voucherNo}</td>
                        <td className="py-2.5 px-3 text-[#475569]">{e.paymentMode}</td>
                        <td className="py-2.5 px-3 font-mono text-[#64748B]">{e.referenceNo || '-'}</td>
                        <td className="py-2.5 px-3 text-[#475569]">{e.description}{e.notes ? ` · ${e.notes}` : ''}</td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-right text-[#047857] tabular-nums">{formatCurrency(e.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
