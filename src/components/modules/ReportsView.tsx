import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Stethoscope,
  BedDouble,
  FlaskConical,
  Pill,
  Wallet,
  Download,
  Lock,
} from 'lucide-react';
import {
  Admission,
  Appointment,
  Doctor,
  Expense,
  Invoice,
  LabOrder,
  Medicine,
  Patient,
  PharmacySale,
} from '../../lib/types';
import { todayStr } from '../../lib/firebase';
import { SectionHeader, btnSecondaryCls, formatCurrency } from '../ui/Primitives';

interface Props {
  patients: Patient[];
  doctors: Doctor[];
  appointments: Appointment[];
  admissions: Admission[];
  invoices: Invoice[];
  expenses: Expense[];
  pharmacySales: PharmacySale[];
  medicines: Medicine[];
  labOrders: LabOrder[];
  canSeeFinance: boolean;
}

type RangeMode = 'day' | 'week' | 'month' | 'all';
type HeadKey = 'op' | 'ip' | 'lab' | 'pharmacy' | 'expenses';

interface HeadStats {
  key: HeadKey;
  title: string;
  subtitle: string;
  count: number;
  totalSale: number;
  cash: number;
  upi: number;
  cardBank: number;
  due: number;
  refund: number;
  dueReceived: number;
  dueReceivedCash: number;
  dueReceivedUpi: number;
  dueReceivedCardBank: number;
  refundCash: number;
  refundUpi: number;
  refundCardBank: number;
}

const COLORS = ['#0F766E', '#0F172A', '#64748B', '#D97706', '#2563EB', '#DC2626'];

const IP_CATEGORIES = new Set([
  'Admission & Bed Charges',
  'Nursing Charges',
  'Operation Theatre Charges',
]);

function makeEmptyHead(key: HeadKey, title: string, subtitle: string): HeadStats {
  return {
    key,
    title,
    subtitle,
    count: 0,
    totalSale: 0,
    cash: 0,
    upi: 0,
    cardBank: 0,
    due: 0,
    refund: 0,
    dueReceived: 0,
    dueReceivedCash: 0,
    dueReceivedUpi: 0,
    dueReceivedCardBank: 0,
    refundCash: 0,
    refundUpi: 0,
    refundCardBank: 0,
  };
}

function addModeBucket(
  target: { cash: number; upi: number; cardBank: number },
  mode: string | undefined,
  amount: number
) {
  if (!amount) return;
  const m = (mode || 'Cash').toLowerCase();
  if (m === 'upi') target.upi += amount;
  else if (m === 'card' || m === 'bank transfer' || m === 'bank' || m === 'neft' || m === 'rtgs') target.cardBank += amount;
  else target.cash += amount;
}

function shiftDateDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function ReportsView({
  patients,
  doctors,
  appointments,
  admissions,
  invoices,
  expenses,
  pharmacySales,
  medicines,
  labOrders,
  canSeeFinance,
}: Props) {
  const [rangeMode, setRangeMode] = useState<RangeMode>('day');
  const [selectedDate, setSelectedDate] = useState(todayStr());

  const rangeBounds = useMemo(() => {
    const start =
      rangeMode === 'day'
        ? selectedDate
        : rangeMode === 'week'
          ? shiftDateDays(selectedDate, -6)
          : rangeMode === 'month'
            ? `${selectedDate.slice(0, 7)}-01`
            : '';
    const end = rangeMode === 'month' ? `${selectedDate.slice(0, 7)}-31` : selectedDate;
    const label =
      rangeMode === 'day'
        ? selectedDate
        : rangeMode === 'week'
          ? `${start} to ${end}`
          : rangeMode === 'month'
            ? selectedDate.slice(0, 7)
            : 'All Time';
    return { start, end, label };
  }, [rangeMode, selectedDate]);

  const inRange = (d?: string) => {
    if (!d) return false;
    if (rangeMode === 'all') return true;
    return d >= rangeBounds.start && d <= rangeBounds.end;
  };

  const dailyClose = useMemo(() => {
    const heads: Record<HeadKey, HeadStats> = {
      op: makeEmptyHead('op', 'OP Bill', 'Consultation, Reg & Procedures'),
      ip: makeEmptyHead('ip', 'IP Bill', 'Admissions, Bed & OT Charges'),
      lab: makeEmptyHead('lab', 'Lab Bill', 'Shri Lakshmi Diagnostics'),
      pharmacy: makeEmptyHead('pharmacy', 'Pharmacy Bill', 'Shri Lakshmi Pharmacy'),
      expenses: makeEmptyHead('expenses', 'Expenses', 'Vouchers & Petty Cash'),
    };

    const headForInvoice = (inv: Invoice): HeadKey => {
      if (IP_CATEGORIES.has(inv.category)) return 'ip';
      if (inv.category === 'Laboratory Charges') return 'lab';
      if (inv.category === 'Pharmacy Charges') return 'pharmacy';
      return 'op';
    };

    // Track already-invoiced lab entries to avoid double-counting when both invoice & labOrder exist
    const invoicedLabSignatures = new Set<string>();
    for (const inv of invoices) {
      if (inv.paymentStatus === 'Cancelled') continue;
      if (inv.category === 'Laboratory Charges') {
        invoicedLabSignatures.add(`${inv.patientId}|${inv.date}|${Math.round(inv.totalAmount)}`);
      }

      const key = headForInvoice(inv);
      const h = heads[key];
      const isLinkedPharmacy =
        inv.category === 'Pharmacy Charges' && (inv.notes || '').startsWith('Linked from Pharmacy Bill');

      // Initial sale & due — skip linked pharmacy bills because pharmacySales owns the sale total
      if (!isLinkedPharmacy && inRange(inv.date)) {
        h.count += 1;
        h.totalSale += inv.totalAmount;
        if (inv.paymentStatus !== 'Refunded') {
          h.due += Math.max(0, inv.balanceDue);
        }

        if (inv.paymentHistory && inv.paymentHistory.length > 0) {
          for (const entry of inv.paymentHistory) {
            if (entry.type === 'Initial' && inRange(entry.date)) {
              const bucket = { cash: 0, upi: 0, cardBank: 0 };
              addModeBucket(bucket, entry.mode, entry.amount);
              h.cash += bucket.cash;
              h.upi += bucket.upi;
              h.cardBank += bucket.cardBank;
            }
          }
        } else if (inv.paymentStatus === 'Refunded') {
          const bucket = { cash: 0, upi: 0, cardBank: 0 };
          addModeBucket(bucket, inv.paymentMode, inv.paidAmount);
          h.refund += inv.paidAmount;
          h.refundCash += bucket.cash;
          h.refundUpi += bucket.upi;
          h.refundCardBank += bucket.cardBank;
        } else {
          const bucket = { cash: 0, upi: 0, cardBank: 0 };
          addModeBucket(bucket, inv.paymentMode, inv.paidAmount);
          h.cash += bucket.cash;
          h.upi += bucket.upi;
          h.cardBank += bucket.cardBank;
        }
      }

      // Subsequent due collections and refunds count on the date the transaction occurred
      if (inv.paymentHistory && inv.paymentHistory.length > 0) {
        for (const entry of inv.paymentHistory) {
          if (!inRange(entry.date)) continue;
          const bucket = { cash: 0, upi: 0, cardBank: 0 };
          addModeBucket(bucket, entry.mode, entry.amount);
          if (entry.type === 'Due Received') {
            h.dueReceived += entry.amount;
            h.dueReceivedCash += bucket.cash;
            h.dueReceivedUpi += bucket.upi;
            h.dueReceivedCardBank += bucket.cardBank;
          } else if (entry.type === 'Refund') {
            h.refund += entry.amount;
            h.refundCash += bucket.cash;
            h.refundUpi += bucket.upi;
            h.refundCardBank += bucket.cardBank;
          }
        }
      }
    }

    // Include unbilled lab orders from Shri Lakshmi Diagnostics
    for (const order of labOrders) {
      if (!inRange(order.orderedDate)) continue;
      const sig = `${order.patientId}|${order.orderedDate}|${Math.round(order.price)}`;
      if (invoicedLabSignatures.has(sig)) continue;

      const h = heads.lab;
      if (order.reportStatus === 'Cancelled') {
        if (order.paymentStatus === 'Paid') {
          h.refund += order.price;
          h.refundCash += order.price;
        }
        continue;
      }
      h.count += 1;
      h.totalSale += order.price;
      if (order.paymentStatus === 'Paid') {
        h.cash += order.price;
      } else {
        h.due += order.price;
      }
    }

    // Pharmacy POS sales (Shri Lakshmi Pharmacy)
    for (const sale of pharmacySales) {
      if (!inRange(sale.saleDate) || sale.status === 'Cancelled') continue;
      const h = heads.pharmacy;
      h.count += 1;
      h.totalSale += sale.totalAmount;

      if (sale.status === 'Returned' || sale.paymentStatus === 'Refunded') {
        const refAmt = sale.paidAmount ?? sale.totalAmount;
        h.refund += refAmt;
        if (sale.splitPayments && sale.splitPayments.length > 0) {
          for (const sp of sale.splitPayments) {
            if (sp.mode === 'Credit') continue;
            const bucket = { cash: 0, upi: 0, cardBank: 0 };
            addModeBucket(bucket, sp.mode, sp.amount);
            h.refundCash += bucket.cash;
            h.refundUpi += bucket.upi;
            h.refundCardBank += bucket.cardBank;
          }
        } else {
          const bucket = { cash: 0, upi: 0, cardBank: 0 };
          addModeBucket(bucket, sale.paymentMode, refAmt);
          h.refundCash += bucket.cash;
          h.refundUpi += bucket.upi;
          h.refundCardBank += bucket.cardBank;
        }
        continue;
      }

      if (sale.splitPayments && sale.splitPayments.length > 0) {
        for (const sp of sale.splitPayments) {
          if (sp.mode === 'Credit') {
            h.due += sp.amount;
          } else {
            const bucket = { cash: 0, upi: 0, cardBank: 0 };
            addModeBucket(bucket, sp.mode, sp.amount);
            h.cash += bucket.cash;
            h.upi += bucket.upi;
            h.cardBank += bucket.cardBank;
          }
        }
      } else {
        const paid = sale.paidAmount ?? (sale.paymentMode === 'Credit' ? 0 : sale.totalAmount);
        const dueAmt = Math.max(0, sale.totalAmount - paid);
        if (paid > 0) {
          const bucket = { cash: 0, upi: 0, cardBank: 0 };
          addModeBucket(bucket, sale.paymentMode, paid);
          h.cash += bucket.cash;
          h.upi += bucket.upi;
          h.cardBank += bucket.cardBank;
        }
        h.due += dueAmt;
      }
    }

    // Expenses
    for (const exp of expenses) {
      if (!inRange(exp.date)) continue;
      const h = heads.expenses;
      h.count += 1;
      h.totalSale += exp.amount;
      const bucket = { cash: 0, upi: 0, cardBank: 0 };
      addModeBucket(bucket, exp.paymentMode, exp.amount);
      h.cash += bucket.cash;
      h.upi += bucket.upi;
      h.cardBank += bucket.cardBank;
    }

    const salesHeads = [heads.op, heads.ip, heads.lab, heads.pharmacy];
    const totals = salesHeads.reduce(
      (acc, h) => ({
        count: acc.count + h.count,
        totalSale: acc.totalSale + h.totalSale,
        cash: acc.cash + h.cash,
        upi: acc.upi + h.upi,
        cardBank: acc.cardBank + h.cardBank,
        due: acc.due + h.due,
        refund: acc.refund + h.refund,
        dueReceived: acc.dueReceived + h.dueReceived,
        dueReceivedCash: acc.dueReceivedCash + h.dueReceivedCash,
        dueReceivedUpi: acc.dueReceivedUpi + h.dueReceivedUpi,
        dueReceivedCardBank: acc.dueReceivedCardBank + h.dueReceivedCardBank,
        refundCash: acc.refundCash + h.refundCash,
        refundUpi: acc.refundUpi + h.refundUpi,
        refundCardBank: acc.refundCardBank + h.refundCardBank,
      }),
      {
        count: 0,
        totalSale: 0,
        cash: 0,
        upi: 0,
        cardBank: 0,
        due: 0,
        refund: 0,
        dueReceived: 0,
        dueReceivedCash: 0,
        dueReceivedUpi: 0,
        dueReceivedCardBank: 0,
        refundCash: 0,
        refundUpi: 0,
        refundCardBank: 0,
      }
    );

    const netCashInHand =
      totals.cash + totals.dueReceivedCash - totals.refundCash - heads.expenses.cash;
    const netDigitalInBank =
      totals.upi +
      totals.cardBank +
      totals.dueReceivedUpi +
      totals.dueReceivedCardBank -
      totals.refundUpi -
      totals.refundCardBank -
      heads.expenses.upi -
      heads.expenses.cardBank;
    const grossCollected = totals.cash + totals.upi + totals.cardBank + totals.dueReceived;
    const netDayClosing = grossCollected - totals.refund - heads.expenses.totalSale;

    return {
      list: [heads.op, heads.ip, heads.lab, heads.pharmacy, heads.expenses],
      salesHeads,
      expensesHead: heads.expenses,
      totals,
      grossCollected,
      netCashInHand,
      netDigitalInBank,
      netDayClosing,
    };
  }, [invoices, labOrders, pharmacySales, expenses, rangeMode, rangeBounds]);

  const exportDailyCloseExcel = () => {
    const rows = dailyClose.list.map((h) => ({
      Department: h.title,
      Count: h.count,
      'Total Sale / Expense': h.totalSale,
      Cash: h.cash,
      UPI: h.upi,
      'Card / Bank': h.cardBank,
      Due: h.due,
      'Refund / Returns': h.refund,
      'Due Received': h.dueReceived,
    }));

    rows.push({
      Department: 'TOTAL SALES (OP+IP+Lab+Pharmacy)',
      Count: dailyClose.totals.count,
      'Total Sale / Expense': dailyClose.totals.totalSale,
      Cash: dailyClose.totals.cash,
      UPI: dailyClose.totals.upi,
      'Card / Bank': dailyClose.totals.cardBank,
      Due: dailyClose.totals.due,
      'Refund / Returns': dailyClose.totals.refund,
      'Due Received': dailyClose.totals.dueReceived,
    });
    rows.push({
      Department: 'NET CASH IN HAND',
      Count: 0,
      'Total Sale / Expense': dailyClose.netCashInHand,
      Cash: dailyClose.netCashInHand,
      UPI: 0,
      'Card / Bank': 0,
      Due: 0,
      'Refund / Returns': 0,
      'Due Received': 0,
    });
    rows.push({
      Department: 'NET UPI & BANK',
      Count: 0,
      'Total Sale / Expense': dailyClose.netDigitalInBank,
      Cash: 0,
      UPI: dailyClose.netDigitalInBank,
      'Card / Bank': 0,
      Due: 0,
      'Refund / Returns': 0,
      'Due Received': 0,
    });
    rows.push({
      Department: 'NET DAY CLOSING (Collected - Refunds - Expenses)',
      Count: 0,
      'Total Sale / Expense': dailyClose.netDayClosing,
      Cash: 0,
      UPI: 0,
      'Card / Bank': 0,
      Due: 0,
      'Refund / Returns': 0,
      'Due Received': 0,
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daily Close');
    XLSX.writeFile(wb, `ShriLakshmi_DailyClose_${rangeBounds.label.replace(/\s+/g, '_')}.xlsx`);
  };

  const doctorRevData = useMemo(() => {
    return doctors.map((d) => {
      const apts = appointments.filter((a) => a.doctorId === d.id && a.status !== 'Cancelled');
      return {
        name: d.name.replace('Dr. ', ''),
        appointments: apts.length,
        revenue: apts.reduce((s, a) => s + a.fee, 0),
      };
    });
  }, [doctors, appointments]);

  const paymentModeData = useMemo(() => {
    const map: Record<string, number> = {};
    invoices.filter((i) => i.paymentStatus !== 'Cancelled' && i.paymentStatus !== 'Refunded').forEach((i) => {
      if ((i.notes || '').startsWith('Linked from Pharmacy Bill')) return;
      if (i.splitPayments && i.splitPayments.length > 0) {
        i.splitPayments.forEach((sp) => {
          if (sp.mode !== 'Credit') map[sp.mode] = (map[sp.mode] || 0) + sp.amount;
        });
      } else if (i.paidAmount > 0) {
        const m = i.paymentMode || 'Cash';
        map[m] = (map[m] || 0) + i.paidAmount;
      }
    });
    pharmacySales.filter((s) => s.status === 'Completed').forEach((s) => {
      if (s.splitPayments && s.splitPayments.length > 0) {
        s.splitPayments.forEach((sp) => {
          if (sp.mode !== 'Credit') map[sp.mode] = (map[sp.mode] || 0) + sp.amount;
        });
      } else {
        const paid = s.paidAmount ?? (s.paymentMode === 'Credit' ? 0 : s.totalAmount);
        if (paid > 0) map[s.paymentMode] = (map[s.paymentMode] || 0) + paid;
      }
    });
    return Object.entries(map).map(([name, value]) => ({ name, value: Math.round(value) }));
  }, [invoices, pharmacySales]);

  const labStatusData = useMemo(() => {
    const map: Record<string, number> = {};
    labOrders.forEach((l) => {
      map[l.reportStatus] = (map[l.reportStatus] || 0) + 1;
    });
    return Object.entries(map).map(([name, count]) => ({ name, count }));
  }, [labOrders]);

  const invTotal = invoices.filter((i) => i.paymentStatus !== 'Cancelled').reduce((s, i) => s + i.totalAmount, 0);
  const phmTotal = pharmacySales.filter((s) => s.status === 'Completed').reduce((s, x) => s + x.totalAmount, 0);
  const stockValue = medicines.reduce((s, m) => s + (m.purchasePrice ?? m.sellingPrice * 0.65) * m.stockQty, 0);
  const totalDue = invoices.filter((i) => !['Cancelled', 'Refunded'].includes(i.paymentStatus)).reduce((s, i) => s + Math.max(0, i.balanceDue), 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Reports & Analytics"
        subtitle="Department-wise daily close dashboard, cash & UPI reconciliation, expenses, and clinical analytics"
        actions={
          canSeeFinance ? (
            <button onClick={exportDailyCloseExcel} className={btnSecondaryCls}>
              <Download className="w-4 h-4" /> Export Daily Close (.xlsx)
            </button>
          ) : undefined
        }
      />

      {/* Daily Close Dashboard */}
      {canSeeFinance ? (
        <section className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">Daily Close Collection Summary</h3>
              <p className="text-xs text-[#64748B]">
                Showing <span className="font-mono text-[#0F172A]">{rangeBounds.label}</span> across OP, IP, Lab, Pharmacy & Expenses
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg overflow-hidden text-xs">
                {(
                  [
                    ['day', 'Day'],
                    ['week', '7 Days'],
                    ['month', 'Month'],
                    ['all', 'All Time'],
                  ] as [RangeMode, string][]
                ).map(([m, label]) => (
                  <button
                    key={m}
                    onClick={() => setRangeMode(m)}
                    className={`px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                      rangeMode === m
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-white text-[#475569] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {rangeMode !== 'all' && (
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-2.5 py-1.5 border border-[#E2E8F0] rounded-lg text-xs font-mono text-[#0F172A] bg-white focus:outline-none focus:border-[#0F766E]"
                />
              )}
            </div>
          </div>

          {/* 5 Department Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {dailyClose.list.map((h) => (
              <DepartmentTile key={h.key} head={h} />
            ))}
          </div>

          {/* Net Closing Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs text-[#64748B]">Cash In Hand (Net)</div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5">Cash + Due Rec. − Refunds − Cash Exp.</div>
              </div>
              <div className={`text-lg font-mono font-semibold tabular-nums ${dailyClose.netCashInHand < 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>
                {formatCurrency(dailyClose.netCashInHand)}
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs text-[#64748B]">UPI / Card / Bank (Net)</div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5">Online + Due Rec. − Refunds − Online Exp.</div>
              </div>
              <div className={`text-lg font-mono font-semibold tabular-nums ${dailyClose.netDigitalInBank < 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>
                {formatCurrency(dailyClose.netDigitalInBank)}
              </div>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs text-[#64748B]">Net Day Closing</div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5">Total Collected − Refunds − Expenses</div>
              </div>
              <div className={`text-lg font-mono font-semibold tabular-nums ${dailyClose.netDayClosing < 0 ? 'text-[#DC2626]' : 'text-[#0F766E]'}`}>
                {formatCurrency(dailyClose.netDayClosing)}
              </div>
            </div>
          </div>

          {/* Reconciliation Table */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <h4 className="text-sm font-semibold text-[#0F172A]">Department-wise Breakdown</h4>
              <span className="text-xs font-mono text-[#64748B]">{rangeBounds.label}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B] bg-[#F8FAFC]">
                    <th className="py-2.5 px-5 font-medium">Head</th>
                    <th className="py-2.5 px-3 font-medium text-right">Count</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total Sale / Amt</th>
                    <th className="py-2.5 px-3 font-medium text-right">Cash</th>
                    <th className="py-2.5 px-3 font-medium text-right">UPI</th>
                    <th className="py-2.5 px-3 font-medium text-right">Card / Bank</th>
                    <th className="py-2.5 px-3 font-medium text-right">Due</th>
                    <th className="py-2.5 px-3 font-medium text-right">Refund / Return</th>
                    <th className="py-2.5 px-5 font-medium text-right">Due Received</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyClose.list.map((h) => {
                    const isExp = h.key === 'expenses';
                    return (
                      <tr key={h.key} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                        <td className="py-3 px-5">
                          <div className={`text-xs font-semibold ${isExp ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>{h.title}</div>
                          <div className="text-[11px] text-[#94A3B8]">{h.subtitle}</div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#64748B]">{h.count}</td>
                        <td className={`py-3 px-3 font-mono text-xs text-right tabular-nums font-semibold ${isExp ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>
                          {formatCurrency(h.totalSale)}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-right tabular-nums">{formatCurrency(h.cash)}</td>
                        <td className="py-3 px-3 font-mono text-xs text-right tabular-nums">{formatCurrency(h.upi)}</td>
                        <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#475569]">{formatCurrency(h.cardBank)}</td>
                        <td className={`py-3 px-3 font-mono text-xs text-right tabular-nums ${h.due > 0 ? 'text-[#D97706]' : 'text-[#94A3B8]'}`}>
                          {isExp ? '—' : formatCurrency(h.due)}
                        </td>
                        <td className={`py-3 px-3 font-mono text-xs text-right tabular-nums ${h.refund > 0 ? 'text-[#DC2626]' : 'text-[#94A3B8]'}`}>
                          {isExp ? '—' : formatCurrency(h.refund)}
                        </td>
                        <td className={`py-3 px-5 font-mono text-xs text-right tabular-nums ${h.dueReceived > 0 ? 'text-[#0F766E] font-medium' : 'text-[#94A3B8]'}`}>
                          {isExp ? '—' : formatCurrency(h.dueReceived)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F8FAFC] border-t border-[#E2E8F0] font-semibold">
                    <td className="py-3 px-5 text-xs text-[#0F172A]">Total Revenue Heads</td>
                    <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#0F172A]">{dailyClose.totals.count}</td>
                    <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#0F172A]">{formatCurrency(dailyClose.totals.totalSale)}</td>
                    <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#0F172A]">{formatCurrency(dailyClose.totals.cash)}</td>
                    <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#0F172A]">{formatCurrency(dailyClose.totals.upi)}</td>
                    <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#0F172A]">{formatCurrency(dailyClose.totals.cardBank)}</td>
                    <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#D97706]">{formatCurrency(dailyClose.totals.due)}</td>
                    <td className="py-3 px-3 font-mono text-xs text-right tabular-nums text-[#DC2626]">{formatCurrency(dailyClose.totals.refund)}</td>
                    <td className="py-3 px-5 font-mono text-xs text-right tabular-nums text-[#0F766E]">{formatCurrency(dailyClose.totals.dueReceived)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </section>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex items-center gap-3 text-sm text-[#64748B]">
          <Lock className="w-4 h-4 text-[#94A3B8]" />
          Financial daily close figures are restricted for your role. Contact Hospital Admin for access.
        </div>
      )}

      {/* Overall KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Metric label="Total Patients" value={String(patients.filter((p) => p.status !== 'Merged').length)} />
        <Metric label="Active IPD Admissions" value={String(admissions.filter((a) => a.status === 'Admitted').length)} />
        <Metric label="Cumulative Revenue" value={canSeeFinance ? formatCurrency(invTotal + phmTotal) : 'Restricted'} />
        <Metric label="Stock Value / Dues" value={canSeeFinance ? `${formatCurrency(stockValue)} / ${formatCurrency(totalDue)}` : 'Restricted'} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-[#0F172A] mb-1">Doctor-wise Consultations & Fees</h3>
          <p className="text-xs text-[#64748B] mb-4">Appointments volume and fee totals</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={doctorRevData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Bar dataKey={canSeeFinance ? 'revenue' : 'appointments'} fill="#0F766E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-[#0F172A] mb-1">Payment Mode Distribution</h3>
          <p className="text-xs text-[#64748B] mb-4">Hospital billing and pharmacy POS collections</p>
          <div className="h-64">
            {canSeeFinance && paymentModeData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentModeData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={88} paddingAngle={2}>
                    {paymentModeData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                {canSeeFinance ? 'No collections recorded yet.' : 'Restricted for your role.'}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold text-[#0F172A] mb-1">Laboratory Report Pipeline</h3>
          <p className="text-xs text-[#64748B] mb-4">Distribution across verification workflow stages</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={labStatusData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Bar dataKey="count" fill="#0F172A" radius={[4, 4, 0, 0]} barSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

function DepartmentTile({ head }: { head: HeadStats }) {
  const isExpense = head.key === 'expenses';
  const Icon =
    head.key === 'op'
      ? Stethoscope
      : head.key === 'ip'
        ? BedDouble
        : head.key === 'lab'
          ? FlaskConical
          : head.key === 'pharmacy'
            ? Pill
            : Wallet;

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#0F172A] truncate">{head.title}</div>
          <div className="text-[11px] text-[#94A3B8] truncate">{head.count} {isExpense ? 'voucher(s)' : 'bill(s)'}</div>
        </div>
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${isExpense ? 'bg-red-50 text-[#DC2626]' : 'bg-[#F0FDFA] text-[#0F766E]'}`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>

      <div className="mb-3">
        <div className="text-[11px] text-[#64748B]">{isExpense ? 'Total Expenses' : 'Total Sale'}</div>
        <div className={`text-xl font-mono font-semibold tabular-nums tracking-tight ${isExpense ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>
          {formatCurrency(head.totalSale)}
        </div>
      </div>

      <div className="border-t border-[#F1F5F9] pt-2.5 space-y-1.5 text-xs flex-1">
        <TileRow label="Cash" value={formatCurrency(head.cash)} />
        <TileRow label="UPI" value={formatCurrency(head.upi)} />
        <TileRow label="Card / Bank" value={formatCurrency(head.cardBank)} muted={head.cardBank === 0} />
        <TileRow
          label="Due"
          value={isExpense ? '—' : formatCurrency(head.due)}
          tone={!isExpense && head.due > 0 ? 'warn' : 'muted'}
        />
        <TileRow
          label="Refund / Returns"
          value={isExpense ? '—' : formatCurrency(head.refund)}
          tone={!isExpense && head.refund > 0 ? 'danger' : 'muted'}
        />
        <TileRow
          label="Due Received"
          value={isExpense ? '—' : formatCurrency(head.dueReceived)}
          tone={!isExpense && head.dueReceived > 0 ? 'accent' : 'muted'}
        />
      </div>
    </div>
  );
}

function TileRow({
  label,
  value,
  tone = 'default',
  muted,
}: {
  label: string;
  value: string;
  tone?: 'default' | 'muted' | 'warn' | 'danger' | 'accent';
  muted?: boolean;
}) {
  const color =
    muted || tone === 'muted'
      ? 'text-[#64748B]'
      : tone === 'warn'
        ? 'text-[#D97706] font-medium'
        : tone === 'danger'
          ? 'text-[#DC2626] font-medium'
          : tone === 'accent'
            ? 'text-[#0F766E] font-medium'
            : 'text-[#0F172A]';
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[#64748B] truncate">{label}</span>
      <span className={`font-mono tabular-nums shrink-0 ${color}`}>{value}</span>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <div className="text-xs text-[#64748B] mb-2">{label}</div>
      <div className="text-lg font-mono font-semibold text-[#0F172A] tabular-nums">{value}</div>
    </div>
  );
}
