import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts';
import {
  SlidersHorizontal,
  ArrowUpRight,
  Database,
  AlertTriangle,
  Users,
  Calendar,
  BedDouble,
  IndianRupee,
  Pill,
  FlaskConical,
} from 'lucide-react';
import {
  Admission,
  AppNotification,
  Appointment,
  DashboardWidgetId,
  Distributor,
  Doctor,
  HmsModule,
  Invoice,
  LabOrder,
  Medicine,
  Patient,
  PharmacyPurchase,
  PharmacySale,
  StaffMember,
} from '../../lib/types';
import { todayStr } from '../../lib/firebase';
import {
  StatusText,
  SectionHeader,
  btnPrimaryCls,
  btnSecondaryCls,
  formatCurrency,
} from '../ui/Primitives';

interface Props {
  patients: Patient[];
  doctors: Doctor[];
  staffList: StaffMember[];
  appointments: Appointment[];
  admissions: Admission[];
  invoices: Invoice[];
  pharmacySales: PharmacySale[];
  pharmacyPurchases: PharmacyPurchase[];
  medicines: Medicine[];
  distributors: Distributor[];
  labOrders: LabOrder[];
  notifications: AppNotification[];
  widgets: Record<DashboardWidgetId, boolean>;
  onToggleWidget: (id: DashboardWidgetId) => void;
  onNavigate: (module: string) => void;
  onOpenPatient: (id: string) => void;
  showSeedCta: boolean;
  seeding: boolean;
  seedStatus: string;
  onSeedData: () => void;
  canSeeFinance: boolean;
}

const WIDGET_LABELS: { id: DashboardWidgetId; label: string }[] = [
  { id: 'kpis', label: 'Key Hospital Metrics' },
  { id: 'revenue_chart', label: 'Revenue & Volume Charts' },
  { id: 'pharmacy_summary', label: 'Pharmacy Summary' },
  { id: 'lab_summary', label: 'Laboratory Summary' },
  { id: 'alerts', label: 'Operational Alerts' },
  { id: 'recent_patients', label: 'Recent Registrations' },
  { id: 'recent_transactions', label: 'Recent Transactions' },
];

export function DashboardView({
  patients,
  doctors,
  staffList,
  appointments,
  admissions,
  invoices,
  pharmacySales,
  pharmacyPurchases,
  medicines,
  distributors,
  labOrders,
  notifications,
  widgets,
  onToggleWidget,
  onNavigate,
  onOpenPatient,
  showSeedCta,
  seeding,
  seedStatus,
  onSeedData,
  canSeeFinance,
}: Props) {
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const today = todayStr();

  const metrics = useMemo(() => {
    const todayApts = appointments.filter((a) => a.date === today);
    const todayOpd = todayApts.filter((a) => a.visitType !== 'Online');
    const currentIpd = admissions.filter((a) => a.status === 'Admitted');

    const todayInvRev = invoices
      .filter((i) => i.date === today && i.paymentStatus !== 'Cancelled')
      .reduce((s, i) => s + (i.paidAmount || 0), 0);
    const pendingPayments = invoices
      .filter((i) => i.paymentStatus !== 'Cancelled' && i.paymentStatus !== 'Refunded')
      .reduce((s, i) => s + Math.max(0, i.balanceDue || 0), 0);

    const phmSalesTotal = pharmacySales
      .filter((s) => s.status === 'Completed')
      .reduce((s, x) => s + (x.totalAmount || 0), 0);
    let todayPhmCash = 0;
    let todayPhmPhonePe = 0;
    let todayPhmDues = 0;
    for (const s of pharmacySales) {
      if (s.status !== 'Completed') continue;
      let saleCash = 0;
      let saleUpi = 0;
      let saleDue = 0;
      if (s.splitPayments && s.splitPayments.length > 0) {
        for (const sp of s.splitPayments) {
          const amt = Number(sp.amount) || 0;
          if (amt <= 0) continue;
          const m = (sp.mode || '').toLowerCase();
          if (m === 'credit' || m === 'due') saleDue += amt;
          else if (m === 'upi' || m.includes('phonepe') || m.includes('gpay') || m.includes('paytm')) saleUpi += amt;
          else if (m === 'cash' || (!m.includes('card') && !m.includes('bank'))) saleCash += amt;
        }
      } else {
        const paid = s.paidAmount ?? (s.paymentMode === 'Credit' ? 0 : s.totalAmount);
        saleDue = Math.max(0, s.totalAmount - paid);
        if (paid > 0) {
          const m = (s.paymentMode || 'Cash').toLowerCase();
          if (m === 'upi' || m.includes('phonepe') || m.includes('gpay') || m.includes('paytm')) saleUpi += paid;
          else if (m !== 'credit' && !m.includes('card') && !m.includes('bank')) saleCash += paid;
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
      if (s.saleDate === today) {
        todayPhmCash += saleCash;
        todayPhmPhonePe += saleUpi;
        todayPhmDues += currentDue;
      }
    }
    const phmPurchasesTotal = pharmacyPurchases
      .filter((p) => p.status !== 'Returned')
      .reduce((s, x) => s + (x.totalAmount || 0), 0);
    const phmProfit = pharmacySales
      .filter((s) => s.status === 'Completed')
      .reduce((sum, sale) => {
        const cogs = (sale.items || []).reduce((cs, it) => {
          const med = medicines.find((m) => m.id === it.medicineId || m.name === it.name);
          return cs + (med?.purchasePrice ?? it.unitPrice * 0.65) * it.qty;
        }, 0);
        return sum + ((sale.subtotal ?? sale.totalAmount) - (sale.discount ?? 0) - cogs);
      }, 0);

    const lowStock = medicines.filter((m) => m.stockQty <= m.minStock);
    const now = new Date();
    const expired = medicines.filter((m) => new Date(m.expiryDate) < now);
    const nearExpiry = medicines.filter((m) => {
      const diff = (new Date(m.expiryDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= 30;
    });

    const supplierPending = pharmacyPurchases
      .filter((p) => p.paymentStatus !== 'Paid')
      .reduce((s, p) => s + Math.max(0, p.totalAmount - (p.paidAmount || 0)), 0);
    const distOutstanding = distributors.reduce((s, d) => s + (d.currentBalance || 0), 0);

    const pendingLab = labOrders.filter(
      (l) => !['Released', 'Approved', 'Cancelled'].includes(l.reportStatus)
    );
    const completedLab = labOrders.filter((l) =>
      ['Verified', 'Approved', 'Released'].includes(l.reportStatus)
    );

    return {
      totalPatients: patients.filter((p) => p.status !== 'Merged').length,
      todayApts: todayApts.length,
      totalDoctors: doctors.length,
      totalStaff: staffList.length,
      todayOpd: todayOpd.length,
      currentIpd: currentIpd.length,
      todayInvRev,
      pendingPayments,
      phmSalesTotal,
      todayPhmCash,
      todayPhmPhonePe,
      todayPhmDues,
      phmPurchasesTotal,
      phmProfit,
      totalLab: labOrders.length,
      pendingLab: pendingLab.length,
      completedLab: completedLab.length,
      lowStock,
      expired,
      nearExpiry,
      supplierPending,
      distOutstanding,
    };
  }, [
    patients,
    doctors,
    staffList,
    appointments,
    admissions,
    invoices,
    pharmacySales,
    pharmacyPurchases,
    medicines,
    distributors,
    labOrders,
    today,
  ]);

  const revenueChartData = useMemo(() => {
    const byCat: Record<string, number> = {};
    invoices.forEach((inv) => {
      if (inv.paymentStatus === 'Cancelled') return;
      byCat[inv.category] = (byCat[inv.category] || 0) + (inv.totalAmount || 0);
    });
    if (metrics.phmSalesTotal > 0) {
      byCat['Pharmacy POS'] = (byCat['Pharmacy POS'] || 0) + metrics.phmSalesTotal;
    }
    return Object.entries(byCat).map(([name, value]) => ({
      name: name.replace('Charges', '').replace('Fees', '').trim(),
      value: Math.round(value),
    }));
  }, [invoices, metrics.phmSalesTotal]);

  const aptStatusData = useMemo(() => {
    const counts: Record<string, number> = {};
    appointments.forEach((a) => {
      counts[a.status] = (counts[a.status] || 0) + 1;
    });
    return Object.entries(counts).map(([status, count]) => ({ status, count }));
  }, [appointments]);

  const recentPatients = useMemo(() => patients.slice(0, 6), [patients]);
  const recentTx = useMemo(() => {
    const invRows = invoices.map((i) => ({
      id: i.id,
      ref: i.invoiceNo,
      patient: i.patientName,
      category: i.category,
      amount: i.totalAmount,
      status: i.paymentStatus,
      date: i.date,
    }));
    const saleRows = pharmacySales.map((s) => ({
      id: s.id,
      ref: s.invoiceNo,
      patient: s.patientName,
      category: 'Pharmacy POS',
      amount: s.totalAmount,
      status: s.paymentStatus,
      date: s.saleDate,
    }));
    return [...invRows, ...saleRows].slice(0, 7);
  }, [invoices, pharmacySales]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Admin Dashboard"
        subtitle={`Hospital operational overview for ${new Date().toLocaleDateString('en-IN', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}`}
        actions={
          <div className="flex items-center gap-2">
            {canSeeFinance && (
              <button
                onClick={() => onNavigate('reports')}
                className={btnSecondaryCls}
              >
                <IndianRupee className="w-4 h-4" />
                Daily Close
              </button>
            )}
            <div className="relative">
              <button
                onClick={() => setCustomizeOpen((v) => !v)}
                className={btnSecondaryCls}
              >
                <SlidersHorizontal className="w-4 h-4" />
                Customize Widgets
              </button>
              {customizeOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-3 z-30">
                  <p className="text-xs font-semibold text-[#0F172A] px-2 pb-2 border-b border-[#E2E8F0] mb-1.5">
                    Visible Dashboard Widgets
                  </p>
                  {WIDGET_LABELS.map((w) => (
                    <label
                      key={w.id}
                      className="flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-[#F8FAFC] cursor-pointer text-xs text-[#334155]"
                    >
                      <input
                        type="checkbox"
                        checked={widgets[w.id]}
                        onChange={() => onToggleWidget(w.id)}
                        className="rounded border-[#CBD5E1] text-[#0F766E] focus:ring-[#0F766E]"
                      />
                      {w.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        }
      />

      {showSeedCta && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Initialize Hospital Sample Records
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                {seeding
                  ? seedStatus || 'Loading records...'
                  : 'Populate linked sample doctors, patients, OPD/IPD beds, pharmacy stock, lab panels, distributors, and invoices to explore every interconnected workflow.'}
              </p>
            </div>
          </div>
          <button
            onClick={onSeedData}
            disabled={seeding}
            className={btnPrimaryCls}
          >
            {seeding ? 'Loading Data...' : 'Load Sample Hospital Data'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Book Appointment', desc: 'OPD & walk-in token', mod: 'appointments' as HmsModule, icon: Calendar, cls: 'bg-[#F0F9FF] border-[#BAE6FD] hover:border-[#38BDF8] text-[#0369A1]', iconCls: 'bg-[#0284C7] text-white' },
          { label: 'Pharmacy POS', desc: 'Fast bill & suppliers', mod: 'pharmacy' as HmsModule, icon: Pill, cls: 'bg-[#ECFDF5] border-[#A7F3D0] hover:border-[#34D399] text-[#047857]', iconCls: 'bg-[#059669] text-white' },
          { label: 'Laboratory', desc: 'Tests, reports & lab vendors', mod: 'laboratory' as HmsModule, icon: FlaskConical, cls: 'bg-[#EEF2FF] border-[#C7D2FE] hover:border-[#818CF8] text-[#4338CA]', iconCls: 'bg-[#4F46E5] text-white' },
          { label: 'Daily Close', desc: 'Collections & expenses', mod: 'reports' as HmsModule, icon: IndianRupee, cls: 'bg-[#FFFBEB] border-[#FDE68A] hover:border-[#FBBF24] text-[#B45309]', iconCls: 'bg-[#D97706] text-white' },
        ].map((q) => {
          const QIcon = q.icon;
          return (
            <button
              key={q.mod}
              onClick={() => onNavigate(q.mod)}
              className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${q.cls}`}
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${q.iconCls}`}>
                <QIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{q.label}</div>
                <div className="text-[11px] opacity-80 truncate">{q.desc}</div>
              </div>
            </button>
          );
        })}
      </div>

      {widgets.kpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Patients"
            value={metrics.totalPatients}
            sub={`${metrics.todayOpd} OPD today · ${metrics.currentIpd} IPD admitted`}
            icon={<Users className="w-4 h-4" />}
            tone="sky"
            onClick={() => onNavigate('patients')}
          />
          <KpiCard
            label="Today's Appointments"
            value={metrics.todayApts}
            sub={`${metrics.totalDoctors} doctors · ${metrics.totalStaff} staff`}
            icon={<Calendar className="w-4 h-4" />}
            tone="indigo"
            onClick={() => onNavigate('appointments')}
          />
          {canSeeFinance ? (
            <KpiCard
              label="Today's Revenue"
              value={formatCurrency(metrics.todayInvRev + metrics.phmSalesTotal)}
              sub={`Pending dues: ${formatCurrency(metrics.pendingPayments)}`}
              icon={<IndianRupee className="w-4 h-4" />}
              tone="emerald"
              onClick={() => onNavigate('billing')}
            />
          ) : (
            <KpiCard
              label="Current IPD Patients"
              value={metrics.currentIpd}
              sub="Active inpatient beds"
              icon={<BedDouble className="w-4 h-4" />}
              tone="emerald"
              onClick={() => onNavigate('ipd')}
            />
          )}
          <KpiCard
            label="Stock & Lab Alerts"
            value={metrics.lowStock.length + metrics.expired.length + metrics.pendingLab}
            sub={`${metrics.lowStock.length} low stock · ${metrics.expired.length} expired · ${metrics.pendingLab} lab`}
            icon={<AlertTriangle className="w-4 h-4" />}
            tone="amber"
            onClick={() => onNavigate('pharmacy')}
          />
        </div>
      )}

      {widgets.revenue_chart && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  {canSeeFinance ? 'Revenue by Department' : 'Department Activity'}
                </h3>
                <p className="text-xs text-[#64748B]">
                  {canSeeFinance ? 'Billing invoices and pharmacy POS combined' : 'Operational snapshot'}
                </p>
              </div>
              <button
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
              >
                Full reports
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-64">
              {canSeeFinance && revenueChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0F766E" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#0F766E" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                      formatter={(val: unknown) => [formatCurrency(Number(val)), 'Revenue']}
                    />
                    <Area type="monotone" dataKey="value" stroke="#0F766E" strokeWidth={2} fill="url(#revGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                  {canSeeFinance ? 'Add invoices or pharmacy sales to populate revenue trends.' : 'Financial charts are restricted to authorized roles.'}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-[#0F172A]">Appointment Queue</h3>
              <p className="text-xs text-[#64748B]">Distribution by current status</p>
            </div>
            <div className="h-64">
              {aptStatusData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={aptStatusData} layout="vertical" margin={{ top: 0, right: 16, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="status" type="category" width={92} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="count" fill="#0284C7" radius={[0, 6, 6, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                  No appointments recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {(widgets.pharmacy_summary || widgets.lab_summary || widgets.alerts) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {widgets.pharmacy_summary && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-[#0F172A]">
                  <Pill className="w-4 h-4 text-[#0F766E]" />
                  <h3 className="text-sm font-semibold">Pharmacy Summary</h3>
                </div>
                <button onClick={() => onNavigate('pharmacy')} className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer">
                  Open POS
                </button>
              </div>
              <dl className="space-y-2.5 text-sm">
                <RowStat label="Today Cash Sale" value={canSeeFinance ? formatCurrency(metrics.todayPhmCash) : 'Restricted'} accent />
                <RowStat label="Today PhonePe / UPI" value={canSeeFinance ? formatCurrency(metrics.todayPhmPhonePe) : 'Restricted'} accent />
                <RowStat label="Today Pharmacy Dues" value={canSeeFinance ? formatCurrency(metrics.todayPhmDues) : 'Restricted'} danger={metrics.todayPhmDues > 0} />
                <RowStat label="Total Pharmacy Sales" value={canSeeFinance ? formatCurrency(metrics.phmSalesTotal) : 'Restricted'} />
                <RowStat label="Purchases" value={canSeeFinance ? formatCurrency(metrics.phmPurchasesTotal) : 'Restricted'} />
                <RowStat label="Supplier / Distributor Due" value={canSeeFinance ? formatCurrency(metrics.supplierPending + metrics.distOutstanding) : 'Restricted'} />
                <RowStat label="Low / Near-Expiry / Expired" value={`${metrics.lowStock.length} / ${metrics.nearExpiry.length} / ${metrics.expired.length}`} />
              </dl>
            </div>
          )}

          {widgets.lab_summary && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-[#0F172A]">
                  <FlaskConical className="w-4 h-4 text-[#0F766E]" />
                  <h3 className="text-sm font-semibold">Laboratory Summary</h3>
                </div>
                <button onClick={() => onNavigate('laboratory')} className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer">
                  Open Lab
                </button>
              </div>
              <dl className="space-y-2.5 text-sm">
                <RowStat label="Total Lab Orders" value={String(metrics.totalLab)} />
                <RowStat label="Pending Reports" value={String(metrics.pendingLab)} />
                <RowStat label="Completed / Released" value={String(metrics.completedLab)} accent />
                <RowStat label="Critical Results" value={String(labOrders.filter((l) => l.hasCritical).length)} danger={labOrders.some((l) => l.hasCritical)} />
                <RowStat label="Pending Collection" value={String(labOrders.filter((l) => l.sampleStatus === 'Pending Collection').length)} />
                <RowStat label="Registered Doctors" value={String(metrics.totalDoctors)} />
              </dl>
            </div>
          )}

          {widgets.alerts && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-[#0F172A]">
                  <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                  <h3 className="text-sm font-semibold">Notifications & Alerts</h3>
                </div>
                <span className="text-xs text-[#64748B] tabular-nums">
                  {notifications.filter((n) => !n.read).length} unread
                </span>
              </div>
              <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                {notifications.length === 0 ? (
                  <p className="text-xs text-[#64748B]">All stock, expiry, and laboratory alerts are clear.</p>
                ) : (
                  notifications.slice(0, 6).map((n) => (
                    <button
                      key={n.id}
                      onClick={() => n.targetModule && onNavigate(n.targetModule)}
                      className="w-full text-left pb-3 border-b border-[#E2E8F0] last:border-b-0 last:pb-0 hover:bg-[#F8FAFC] rounded px-1 -mx-1 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A] truncate">{n.title}</span>
                        <StatusText status={n.severity} />
                      </div>
                      <p className="text-xs text-[#64748B] mt-0.5 line-clamp-2">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {(widgets.recent_patients || widgets.recent_transactions) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {widgets.recent_patients && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0F172A]">Recent Patient Registrations</h3>
                <button onClick={() => onNavigate('patients')} className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer">
                  View all
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                      <th className="py-2.5 px-5 font-medium">Patient</th>
                      <th className="py-2.5 px-4 font-medium">ID</th>
                      <th className="py-2.5 px-4 font-medium">Blood</th>
                      <th className="py-2.5 px-5 font-medium text-right">Registered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentPatients.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-[#64748B]">
                          No patients registered yet.
                        </td>
                      </tr>
                    ) : (
                      recentPatients.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => onOpenPatient(p.id)}
                          className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 px-5">
                            <div className="font-medium text-[#0F172A]">{p.fullName}</div>
                            <div className="text-xs text-[#64748B]">
                              {p.age ?? '-'}y · {p.gender} · {p.phone}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs text-[#475569] tabular-nums">{p.patientCode}</td>
                          <td className="py-2.5 px-4 text-xs text-[#475569]">{p.bloodGroup || '-'}</td>
                          <td className="py-2.5 px-5 text-right font-mono text-xs text-[#64748B] tabular-nums">
                            {p.registrationDate || '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {widgets.recent_transactions && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0F172A]">Recent Transactions</h3>
                <button onClick={() => onNavigate('billing')} className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer">
                  Open billing
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                      <th className="py-2.5 px-5 font-medium">Reference</th>
                      <th className="py-2.5 px-4 font-medium">Category</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                      <th className="py-2.5 px-5 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!canSeeFinance ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-[#64748B]">
                          Financial transactions are restricted for your role.
                        </td>
                      </tr>
                    ) : recentTx.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-[#64748B]">
                          No transactions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      recentTx.map((t) => (
                        <tr key={`${t.ref}-${t.id}`} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] transition-colors">
                          <td className="py-2.5 px-5">
                            <div className="font-mono text-xs font-medium text-[#0F172A] tabular-nums">{t.ref}</div>
                            <div className="text-xs text-[#64748B] truncate max-w-[160px]">{t.patient}</div>
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#475569]">{t.category}</td>
                          <td className="py-2.5 px-4"><StatusText status={t.status} /></td>
                          <td className="py-2.5 px-5 text-right font-mono text-xs font-medium text-[#0F172A] tabular-nums">
                            {formatCurrency(t.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  tone = 'teal',
  onClick,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: React.ReactNode;
  tone?: 'teal' | 'sky' | 'indigo' | 'emerald' | 'amber';
  onClick: () => void;
}) {
  const toneMap = {
    teal: { hover: 'hover:border-[#5EEAD4]', box: 'bg-[#CCFBF1] text-[#0F766E]', val: 'text-[#0F172A]' },
    sky: { hover: 'hover:border-[#7DD3FC]', box: 'bg-[#E0F2FE] text-[#0284C7]', val: 'text-[#0F172A]' },
    indigo: { hover: 'hover:border-[#A5B4FC]', box: 'bg-[#E0E7FF] text-[#4F46E5]', val: 'text-[#0F172A]' },
    emerald: { hover: 'hover:border-[#6EE7B7]', box: 'bg-[#D1FAE5] text-[#059669]', val: 'text-[#065F46]' },
    amber: { hover: 'hover:border-[#FCD34D]', box: 'bg-[#FEF3C7] text-[#D97706]', val: 'text-[#92400E]' },
  }[tone];
  return (
    <button
      onClick={onClick}
      className={`text-left bg-white border border-[#DCE6EE] rounded-2xl p-5 transition-all cursor-pointer group ${toneMap.hover}`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-xs font-medium text-[#5B6B7F]">{label}</span>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${toneMap.box}`}>{icon}</span>
      </div>
      <div className={`text-2xl font-semibold font-mono tabular-nums tracking-tight ${toneMap.val}`}>
        {value}
      </div>
      <p className="text-xs text-[#5B6B7F] mt-1.5 truncate">{sub}</p>
    </button>
  );
}

function RowStat({
  label,
  value,
  accent,
  danger,
}: {
  label: string;
  value: string;
  accent?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#F1F5F9] last:border-b-0 pb-2 last:pb-0">
      <dt className="text-xs text-[#64748B]">{label}</dt>
      <dd
        className={`font-mono text-xs font-semibold tabular-nums ${
          danger ? 'text-[#DC2626]' : accent ? 'text-[#0F766E]' : 'text-[#0F172A]'
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
