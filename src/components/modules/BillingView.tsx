import React, { useMemo, useState } from 'react';
import { Receipt, Plus, Download, Printer, CreditCard, Wallet, Trash2, RotateCcw, Search, X } from 'lucide-react';
import { EXPENSE_CATEGORIES, Expense, Invoice, Patient } from '../../lib/types';
import { todayStr } from '../../lib/firebase';
import { downloadInvoicePdf, printInvoicePdf } from '../../lib/pdf';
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
} from '../ui/DiscountInput';
import {
  INITIAL_PAYMENT_STATE,
  PaymentEntryState,
  PaymentModeFields,
  resolvePaymentSummary,
} from '../ui/PaymentModeFields';

interface Props {
  invoices: Invoice[];
  expenses: Expense[];
  patients: Patient[];
  staffName: string;
  onCreateInvoice: (inv: Omit<Invoice, 'id' | 'createdBy'>) => Promise<void>;
  onRecordPayment: (inv: Invoice, amount: number, mode: string) => Promise<void>;
  onRefundInvoice: (inv: Invoice, amount: number, mode: string, reason: string) => Promise<void>;
  onCancelInvoice: (inv: Invoice) => Promise<void>;
  onCreateExpense: (exp: Omit<Expense, 'id' | 'createdBy'>) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onOpenPatient: (id: string) => void;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canDeleteExpense: boolean;
}

const CATEGORIES = [
  'Registration Fees',
  'Consultation Fees',
  'Laboratory Charges',
  'Pharmacy Charges',
  'Admission & Bed Charges',
  'Nursing Charges',
  'Procedure Charges',
  'Operation Theatre Charges',
  'Other Services',
];

const EXPENSE_MODES: Expense['paymentMode'][] = ['Cash', 'UPI', 'Card', 'Bank Transfer'];

export function BillingView({
  invoices,
  expenses,
  patients,
  staffName,
  onCreateInvoice,
  onRecordPayment,
  onRefundInvoice,
  onCancelInvoice,
  onCreateExpense,
  onDeleteExpense,
  onOpenPatient,
  canCreate,
  canEdit,
  canApprove,
  canDeleteExpense,
}: Props) {
  const [tab, setTab] = useState<'invoices' | 'expenses'>('invoices');

  // Invoice modals state
  const [modalOpen, setModalOpen] = useState(false);
  const [payInv, setPayInv] = useState<Invoice | null>(null);
  const [payAmt, setPayAmt] = useState(0);
  const [payMode, setPayMode] = useState('Cash');

  const [refundInv, setRefundInv] = useState<Invoice | null>(null);
  const [refundAmt, setRefundAmt] = useState(0);
  const [refundMode, setRefundMode] = useState('Cash');
  const [refundReason, setRefundReason] = useState('');

  const [patientId, setPatientId] = useState('');
  const [category, setCategory] = useState(CATEGORIES[1]);
  const [itemDesc, setItemDesc] = useState('');
  const [itemAmt, setItemAmt] = useState(0);
  const [discountMode, setDiscountMode] = useState<DiscountMode>('amount');
  const [discountValue, setDiscountValue] = useState(0);
  const [gstPct, setGstPct] = useState(0);
  const [paymentState, setPaymentState] = useState<PaymentEntryState>(INITIAL_PAYMENT_STATE);

  // Expense modals & filters state
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expDate, setExpDate] = useState(todayStr());
  const [expCategory, setExpCategory] = useState<string>(EXPENSE_CATEGORIES[4]);
  const [expDesc, setExpDesc] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expAmount, setExpAmount] = useState(0);
  const [expMode, setExpMode] = useState<Expense['paymentMode']>('Cash');
  const [expRef, setExpRef] = useState('');
  const [expNotes, setExpNotes] = useState('');

  const [expFilterDate, setExpFilterDate] = useState('');
  const [expFilterCategory, setExpFilterCategory] = useState('All');
  const [expQuery, setExpQuery] = useState('');
  const [invQuery, setInvQuery] = useState('');

  const filteredInvoices = useMemo(() => {
    const q = invQuery.trim().toLowerCase();
    if (!q) return invoices;
    const digits = q.replace(/\D/g, '');
    return invoices.filter((inv) => {
      const pat = patients.find((p) => p.id === inv.patientId);
      const hay = `${inv.invoiceNo} ${inv.patientName} ${inv.category} ${inv.date} ${inv.paymentStatus} ${pat?.patientCode || ''} ${pat?.uhid || ''} ${pat?.phone || ''} ${pat?.altPhone || ''} ${pat?.whatsapp || ''}`.toLowerCase();
      if (hay.includes(q)) return true;
      if (digits.length >= 2 && [pat?.phone, pat?.altPhone, pat?.whatsapp].some((ph) => (ph || '').replace(/\D/g, '').includes(digits))) return true;
      return false;
    });
  }, [invoices, invQuery, patients]);

  const summary = useMemo(() => {
    const today = todayStr();
    const valid = invoices.filter((i) => i.paymentStatus !== 'Cancelled');
    const totalBilled = valid.reduce((s, i) => s + i.totalAmount, 0);
    const totalCollected = valid.filter((i) => i.paymentStatus !== 'Refunded').reduce((s, i) => s + i.paidAmount, 0);

    let todayCollection = 0;
    for (const inv of valid) {
      if (inv.paymentHistory && inv.paymentHistory.length > 0) {
        for (const entry of inv.paymentHistory) {
          if (entry.date === today) {
            todayCollection += entry.type === 'Refund' ? -entry.amount : entry.amount;
          }
        }
      } else if (inv.date === today && inv.paymentStatus !== 'Refunded') {
        todayCollection += inv.paidAmount;
      }
    }

    const totalDue = valid.filter((i) => i.paymentStatus !== 'Refunded').reduce((s, i) => s + Math.max(0, i.balanceDue), 0);
    return { totalBilled, totalCollected, todayCollection, totalDue };
  }, [invoices]);

  const expenseSummary = useMemo(() => {
    const today = todayStr();
    const total = expenses.reduce((s, e) => s + e.amount, 0);
    const todayTotal = expenses.filter((e) => e.date === today).reduce((s, e) => s + e.amount, 0);
    const cashOut = expenses.filter((e) => e.paymentMode === 'Cash').reduce((s, e) => s + e.amount, 0);
    const digitalOut = expenses.filter((e) => e.paymentMode !== 'Cash').reduce((s, e) => s + e.amount, 0);
    return { total, todayTotal, cashOut, digitalOut };
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const q = expQuery.trim().toLowerCase();
    return [...expenses]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.voucherNo || '').localeCompare(a.voucherNo || ''))
      .filter((e) => {
        if (expFilterDate && e.date !== expFilterDate) return false;
        if (expFilterCategory !== 'All' && e.category !== expFilterCategory) return false;
        if (q) {
          const hay = `${e.voucherNo} ${e.description} ${e.vendor || ''} ${e.category} ${e.referenceNo || ''} ${e.paidBy || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [expenses, expFilterDate, expFilterCategory, expQuery]);

  const openExpenseModal = () => {
    setExpDate(todayStr());
    setExpCategory(EXPENSE_CATEGORIES[4]);
    setExpDesc('');
    setExpVendor('');
    setExpAmount(0);
    setExpMode('Cash');
    setExpRef('');
    setExpNotes('');
    setExpModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Hospital Billing & Expenses"
        subtitle="Centralized invoicing, due collections, refunds, daily expenses, and PDF receipts"
        actions={
          canCreate ? (
            <div className="flex items-center gap-2">
              <button
                onClick={openExpenseModal}
                className={tab === 'expenses' ? btnPrimaryCls : btnSecondaryCls}
              >
                <Wallet className="w-4 h-4" /> Record Expense
              </button>
              <button
                onClick={() => {
                  setPatientId('');
                  setItemDesc('');
                  setItemAmt(0);
                  setDiscountMode('amount');
                  setDiscountValue(0);
                  setGstPct(0);
                  setPaymentState(INITIAL_PAYMENT_STATE);
                  setModalOpen(true);
                }}
                className={tab === 'invoices' ? btnPrimaryCls : btnSecondaryCls}
              >
                <Plus className="w-4 h-4" /> Create Invoice
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-[#E2E8F0]">
        <button
          onClick={() => setTab('invoices')}
          className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'invoices'
              ? 'border-[#0F766E] text-[#0F766E]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          Invoices <span className="ml-1 font-mono text-xs text-[#94A3B8] tabular-nums">{invoices.length}</span>
        </button>
        <button
          onClick={() => setTab('expenses')}
          className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'expenses'
              ? 'border-[#0F766E] text-[#0F766E]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          Expenses <span className="ml-1 font-mono text-xs text-[#94A3B8] tabular-nums">{expenses.length}</span>
        </button>
      </div>

      {tab === 'invoices' ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <SummaryCard label="Total Billed" value={formatCurrency(summary.totalBilled)} />
            <SummaryCard label="Total Collected" value={formatCurrency(summary.totalCollected)} accent />
            <SummaryCard label="Today's Net Collection" value={formatCurrency(summary.todayCollection)} />
            <SummaryCard label="Outstanding Dues" value={formatCurrency(summary.totalDue)} danger={summary.totalDue > 0} />
          </div>

          {invoices.length === 0 ? (
            <EmptyState icon={<Receipt className="w-5 h-5" />} title="No invoices created" description="Generate invoices for consultations, labs, admissions, procedures, and pharmacy charges." />
          ) : (
            <div className="space-y-3">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={invQuery}
                  onChange={(e) => setInvQuery(e.target.value)}
                  placeholder="Search invoice by patient name, phone, ID, or invoice no..."
                  className={`${inputCls} pl-9 pr-8`}
                />
                {invQuery && (
                  <button
                    type="button"
                    onClick={() => setInvQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569] cursor-pointer"
                    aria-label="Clear invoice search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                        <th className="py-2.5 px-5 font-medium">Invoice / Date</th>
                        <th className="py-2.5 px-4 font-medium">Patient</th>
                        <th className="py-2.5 px-4 font-medium">Category</th>
                        <th className="py-2.5 px-4 font-medium text-right">Total</th>
                        <th className="py-2.5 px-4 font-medium text-right">Paid</th>
                        <th className="py-2.5 px-4 font-medium text-right">Balance</th>
                        <th className="py-2.5 px-4 font-medium">Status</th>
                        <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInvoices.length === 0 ? (
                        <tr><td colSpan={8} className="py-8 text-center text-xs text-[#64748B]">No invoices match &ldquo;{invQuery}&rdquo;.</td></tr>
                      ) : filteredInvoices.map((inv) => {
                      const paymentCount = inv.paymentHistory?.filter((p) => p.type !== 'Refund').length || 0;
                      return (
                        <tr key={inv.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                          <td className="py-3 px-5 font-mono text-xs tabular-nums">
                            <div className="font-semibold text-[#0F172A]">{inv.invoiceNo}</div>
                            <div className="text-[#94A3B8]">{inv.date}</div>
                          </td>
                          <td className="py-3 px-4">
                            <button onClick={() => onOpenPatient(inv.patientId)} className="text-xs font-medium text-[#0F172A] hover:text-[#0F766E] cursor-pointer">
                              {inv.patientName}
                            </button>
                            <div className="text-[11px] text-[#64748B]">{inv.paymentMode || 'Cash'} · {inv.cashierName || 'Desk'}</div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#475569]">{inv.category}</td>
                          <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">{formatCurrency(inv.totalAmount)}</td>
                          <td className="py-3 px-4 font-mono text-xs text-right tabular-nums text-[#15803D]">{formatCurrency(inv.paidAmount)}</td>
                          <td className="py-3 px-4 font-mono text-xs text-right tabular-nums font-medium">{formatCurrency(inv.balanceDue)}</td>
                          <td className="py-3 px-4">
                            <StatusText status={inv.paymentStatus} />
                            {paymentCount > 1 && (
                              <div className="text-[10px] text-[#94A3B8] font-mono tabular-nums mt-0.5">{paymentCount} receipts</div>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && inv.balanceDue > 0 && !['Cancelled', 'Refunded'].includes(inv.paymentStatus) && (
                                <button onClick={() => { setPayInv(inv); setPayAmt(inv.balanceDue); setPayMode(inv.paymentMode || 'UPI'); }} className={btnGhostCls}>
                                  <CreditCard className="w-3.5 h-3.5" /> Pay
                                </button>
                              )}
                              <button type="button" onClick={() => printInvoicePdf(inv)} className={btnGhostCls} title="Print Bill">
                                <Printer className="w-3.5 h-3.5" /> Print
                              </button>
                              <button type="button" onClick={() => downloadInvoicePdf(inv)} className={btnGhostCls} title="Download PDF">
                                <Download className="w-3.5 h-3.5" /> PDF
                              </button>
                              {canApprove && inv.paidAmount > 0 && !['Cancelled', 'Refunded'].includes(inv.paymentStatus) && (
                                <button
                                  onClick={() => {
                                    setRefundInv(inv);
                                    setRefundAmt(inv.paidAmount);
                                    setRefundMode(inv.paymentMode && EXPENSE_MODES.includes(inv.paymentMode as Expense['paymentMode']) ? inv.paymentMode : 'Cash');
                                    setRefundReason('');
                                  }}
                                  className="px-2 py-1 text-xs text-[#D97706] hover:bg-amber-50 rounded cursor-pointer inline-flex items-center gap-1"
                                >
                                  <RotateCcw className="w-3 h-3" /> Refund
                                </button>
                              )}
                              {canApprove && !['Cancelled', 'Refunded'].includes(inv.paymentStatus) && (
                                <button onClick={() => onCancelInvoice(inv)} className="px-2 py-1 text-xs text-[#DC2626] hover:bg-red-50 rounded cursor-pointer">
                                  Cancel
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
            </div>
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <SummaryCard label="Total Expenses" value={formatCurrency(expenseSummary.total)} danger={expenseSummary.total > 0} />
            <SummaryCard label="Today's Expenses" value={formatCurrency(expenseSummary.todayTotal)} />
            <SummaryCard label="Cash Outflow" value={formatCurrency(expenseSummary.cashOut)} />
            <SummaryCard label="UPI / Card / Bank Outflow" value={formatCurrency(expenseSummary.digitalOut)} />
          </div>

          {/* Filters */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={expQuery}
                onChange={(e) => setExpQuery(e.target.value)}
                placeholder="Search voucher, description, vendor, ref..."
                className={`${inputCls} pl-8 py-1.5`}
              />
            </div>
            <select
              value={expFilterCategory}
              onChange={(e) => setExpFilterCategory(e.target.value)}
              className={`${inputCls} w-auto py-1.5`}
            >
              <option value="All">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={expFilterDate}
                onChange={(e) => setExpFilterDate(e.target.value)}
                className={`${inputCls} w-auto py-1.5 font-mono text-xs`}
              />
              {expFilterDate && (
                <button
                  onClick={() => setExpFilterDate('')}
                  className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  title="Clear date filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredExpenses.length === 0 ? (
            <EmptyState
              icon={<Wallet className="w-5 h-5" />}
              title={expenses.length === 0 ? 'No expenses recorded yet' : 'No matching expenses'}
              description="Track daily utility bills, consumables, lab reagents, salaries, generator diesel, and petty cash vouchers."
            />
          ) : (
            <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                      <th className="py-2.5 px-5 font-medium">Voucher / Date</th>
                      <th className="py-2.5 px-4 font-medium">Category</th>
                      <th className="py-2.5 px-4 font-medium">Description / Vendor</th>
                      <th className="py-2.5 px-4 font-medium">Mode / Ref</th>
                      <th className="py-2.5 px-4 font-medium">Recorded By</th>
                      <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                      {canDeleteExpense && <th className="py-2.5 px-5 font-medium text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpenses.map((exp) => (
                      <tr key={exp.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                        <td className="py-3 px-5 font-mono text-xs tabular-nums">
                          <div className="font-semibold text-[#0F172A]">{exp.voucherNo}</div>
                          <div className="text-[#94A3B8]">{exp.date}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569]">{exp.category}</td>
                        <td className="py-3 px-4">
                          <div className="text-xs font-medium text-[#0F172A]">{exp.description}</div>
                          {(exp.vendor || exp.notes) && (
                            <div className="text-[11px] text-[#64748B]">
                              {[exp.vendor, exp.notes].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569]">
                          <div>{exp.paymentMode}</div>
                          {exp.referenceNo && <div className="text-[11px] font-mono text-[#94A3B8]">{exp.referenceNo}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#64748B]">{exp.paidBy || 'Accounts'}</td>
                        <td className="py-3 px-4 font-mono text-xs text-right tabular-nums font-semibold text-[#DC2626]">
                          {formatCurrency(exp.amount)}
                        </td>
                        {canDeleteExpense && (
                          <td className="py-3 px-5 text-right">
                            <button
                              onClick={() => onDeleteExpense(exp.id)}
                              className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] hover:bg-red-50 rounded cursor-pointer"
                              title="Delete expense voucher"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
                <span className="font-mono tabular-nums">{filteredExpenses.length} voucher(s)</span>
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  Filtered Total: {formatCurrency(filteredExpenses.reduce((s, e) => s + e.amount, 0))}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* Create Invoice Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Hospital Invoice" maxWidth="max-w-lg">
        {(() => {
          const sub = Number(itemAmt) || 0;
          const discountAmt = computeDiscountAmount(sub, discountMode, discountValue);
          const taxable = Math.max(0, sub - discountAmt);
          const gst = Number((taxable * ((Number(gstPct) || 0) / 100)).toFixed(2));
          const total = Math.round(taxable + gst);
          const resolved = resolvePaymentSummary(total, paymentState);

          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const p = patients.find((x) => x.id === patientId);
                if (!p) return;
                const date = todayStr();
                await onCreateInvoice({
                  invoiceNo: `INV-${new Date().getFullYear()}-${String(invoices.length + 1).padStart(3, '0')}`,
                  patientId: p.id,
                  patientName: p.fullName,
                  category,
                  items: [{ name: itemDesc || category, qty: 1, unitPrice: sub, gstPercent: gstPct, amount: sub }],
                  subtotal: sub,
                  discount: discountAmt,
                  ...(discountAmt > 0 ? { discountType: discountMode, discountValue } : {}),
                  gstAmount: gst,
                  depositApplied: 0,
                  totalAmount: total,
                  paidAmount: resolved.paidNow,
                  balanceDue: resolved.dueAfter,
                  paymentMode: resolved.paymentModeLabel,
                  ...(resolved.splitPayments.length > 0 ? { splitPayments: resolved.splitPayments } : {}),
                  paymentStatus: resolved.paymentStatus,
                  paymentHistory: resolved.buildHistory(date, staffName, 'Initial'),
                  cashierName: staffName,
                  date,
                });
                setModalOpen(false);
              }}
              className="space-y-3.5"
            >
              <Field label="Patient (Search by Name, Phone, or ID)" required>
                <PatientSearchPicker
                  patients={patients}
                  value={patientId}
                  onChange={setPatientId}
                  autoFocus
                />
              </Field>
              <Field label="Billing Category">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Description" required>
                <input required value={itemDesc} onChange={(e) => setItemDesc(e.target.value)} placeholder="Service or procedure details" className={inputCls} />
              </Field>
              <div className="grid grid-cols-3 gap-3 items-start">
                <Field label="Amount (INR)" required>
                  <input type="number" min={0} step="any" required value={itemAmt} onChange={(e) => setItemAmt(Number(e.target.value))} className={`${inputCls} font-mono`} />
                </Field>
                <DiscountInput
                  label="Discount"
                  subtotal={sub}
                  mode={discountMode}
                  value={discountValue}
                  onModeChange={setDiscountMode}
                  onValueChange={setDiscountValue}
                />
                <Field label="GST %">
                  <input type="number" min={0} max={28} step="any" value={gstPct} onChange={(e) => setGstPct(Number(e.target.value))} className={`${inputCls} font-mono`} />
                </Field>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="text-[#64748B]">
                  Sub: {formatCurrency(sub)}
                  {discountAmt > 0 ? ` · Disc: -${formatCurrency(discountAmt)}` : ''}
                  {gst > 0 ? ` · GST: ${formatCurrency(gst)}` : ''}
                </span>
                <span className="font-semibold text-[#0F172A]">Net Payable: {formatCurrency(total)}</span>
              </div>
              <PaymentModeFields
                totalDue={total}
                state={paymentState}
                onChange={setPaymentState}
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
                <button type="submit" disabled={!patientId} className={btnPrimaryCls}>Generate Invoice</button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Collect Due Payment Modal */}
      <Modal open={Boolean(payInv)} onClose={() => setPayInv(null)} title={`Collect Payment · ${payInv?.invoiceNo || ''}`} maxWidth="max-w-sm">
        <div className="space-y-4">
          <div className="text-xs text-[#64748B]">
            Invoice Date: <span className="font-mono text-[#0F172A]">{payInv?.date}</span> · Balance Due:{' '}
            <span className="font-mono font-semibold text-[#DC2626]">{formatCurrency(payInv?.balanceDue || 0)}</span>
          </div>
          <Field label="Amount Received (INR)">
            <input type="number" min={1} max={payInv?.balanceDue || 0} value={payAmt} onChange={(e) => setPayAmt(Number(e.target.value))} className={inputCls} />
          </Field>
          <Field label="Payment Mode">
            <select value={payMode} onChange={(e) => setPayMode(e.target.value)} className={inputCls}>
              <option>Cash</option><option>UPI</option><option>Card</option><option>Bank Transfer</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setPayInv(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              onClick={async () => {
                if (payInv && payAmt > 0) await onRecordPayment(payInv, payAmt, payMode);
                setPayInv(null);
              }}
              className={btnPrimaryCls}
            >
              Record Receipt
            </button>
          </div>
        </div>
      </Modal>

      {/* Refund Invoice Modal */}
      <Modal open={Boolean(refundInv)} onClose={() => setRefundInv(null)} title={`Refund Invoice · ${refundInv?.invoiceNo || ''}`} maxWidth="max-w-sm">
        <div className="space-y-4">
          <div className="text-xs text-[#64748B]">
            Paid amount on <span className="font-mono text-[#0F172A]">{refundInv?.invoiceNo}</span>:{' '}
            <span className="font-mono font-semibold text-[#0F172A]">{formatCurrency(refundInv?.paidAmount || 0)}</span>
          </div>
          <Field label="Refund Amount (INR)">
            <input type="number" min={1} max={refundInv?.paidAmount || 0} value={refundAmt} onChange={(e) => setRefundAmt(Number(e.target.value))} className={inputCls} />
          </Field>
          <Field label="Refund Mode">
            <select value={refundMode} onChange={(e) => setRefundMode(e.target.value)} className={inputCls}>
              {EXPENSE_MODES.map((m) => <option key={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Reason (optional)">
            <input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Duplicate charge, cancelled test, etc." className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setRefundInv(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              onClick={async () => {
                if (refundInv && refundAmt > 0) await onRefundInvoice(refundInv, refundAmt, refundMode, refundReason);
                setRefundInv(null);
              }}
              className="px-4 py-2 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-medium cursor-pointer"
            >
              Confirm Refund
            </button>
          </div>
        </div>
      </Modal>

      {/* Record Expense Modal */}
      <Modal open={expModalOpen} onClose={() => setExpModalOpen(false)} title="Record Hospital Expense" maxWidth="max-w-lg">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (expAmount <= 0 || !expDesc.trim()) return;
            await onCreateExpense({
              voucherNo: `EXP-${new Date().getFullYear()}-${String(expenses.length + 1).padStart(3, '0')}`,
              date: expDate || todayStr(),
              category: expCategory,
              description: expDesc.trim(),
              ...(expVendor.trim() ? { vendor: expVendor.trim() } : {}),
              amount: Number(expAmount),
              paymentMode: expMode,
              ...(expRef.trim() ? { referenceNo: expRef.trim() } : {}),
              paidBy: staffName,
              ...(expNotes.trim() ? { notes: expNotes.trim() } : {}),
            });
            setExpModalOpen(false);
            setTab('expenses');
          }}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expense Date" required>
              <input type="date" required value={expDate} onChange={(e) => setExpDate(e.target.value)} className={`${inputCls} font-mono text-xs`} />
            </Field>
            <Field label="Category" required>
              <select value={expCategory} onChange={(e) => setExpCategory(e.target.value)} className={inputCls}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description" required>
            <input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="e.g. Monthly electricity bill, HbA1c reagent kit, generator diesel" className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vendor / Payee">
              <input value={expVendor} onChange={(e) => setExpVendor(e.target.value)} placeholder="Optional payee name" className={inputCls} />
            </Field>
            <Field label="Amount (INR)" required>
              <input type="number" min={1} step="0.01" required value={expAmount || ''} onChange={(e) => setExpAmount(Number(e.target.value))} placeholder="0" className={`${inputCls} font-mono`} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment Mode" required>
              <select value={expMode} onChange={(e) => setExpMode(e.target.value as Expense['paymentMode'])} className={inputCls}>
                {EXPENSE_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Bill / UTR / Ref No">
              <input value={expRef} onChange={(e) => setExpRef(e.target.value)} placeholder="Optional ref number" className={`${inputCls} font-mono text-xs`} />
            </Field>
          </div>
          <Field label="Notes">
            <input value={expNotes} onChange={(e) => setExpNotes(e.target.value)} placeholder="Optional remark" className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Expense Voucher</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function SummaryCard({ label, value, accent, danger }: { label: string; value: string; accent?: boolean; danger?: boolean }) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <div className="text-xs text-[#64748B] mb-2">{label}</div>
      <div className={`text-xl font-mono font-semibold tabular-nums ${danger ? 'text-[#DC2626]' : accent ? 'text-[#0F766E]' : 'text-[#0F172A]'}`}>
        {value}
      </div>
    </div>
  );
}
