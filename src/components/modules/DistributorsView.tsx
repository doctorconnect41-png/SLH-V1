import React, { useMemo, useState } from 'react';
import { Truck, Plus, Search } from 'lucide-react';
import { Distributor, Expense, Medicine, PharmacyPurchase } from '../../lib/types';
import {
  DistributorCard,
  DistributorBillModal,
  DistributorPaymentModal,
  DistributorHistoryModal,
  DistributorBillPayload,
  DistributorPaymentPayload,
} from './DistributorCardPanel';
import {
  Modal,
  Field,
  SectionHeader,
  EmptyState,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../ui/Primitives';

interface Props {
  distributors: Distributor[];
  purchases: PharmacyPurchase[];
  expenses?: Expense[];
  medicines?: Medicine[];
  onSave: (d: Partial<Distributor>, id?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onAddBill: (payload: DistributorBillPayload) => Promise<void>;
  onAddPayment: (payload: DistributorPaymentPayload) => Promise<void>;
  canCreate: boolean;
  canEdit: boolean;
  canDelete?: boolean;
  canSeeFinance?: boolean;
}

const effectiveType = (d: Distributor): 'Pharmacy' | 'Laboratory' | 'Both' =>
  d.distributorType || 'Pharmacy';

export function DistributorsView({
  distributors,
  purchases,
  expenses = [],
  medicines = [],
  onSave,
  onDelete,
  onAddBill,
  onAddPayment,
  canCreate,
  canEdit,
  canDelete = false,
  canSeeFinance = true,
}: Props) {
  const [filterType, setFilterType] = useState<'All' | 'Pharmacy' | 'Laboratory' | 'Both'>('All');
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Distributor | null>(null);
  const [form, setForm] = useState<Partial<Distributor>>({
    status: 'Active',
    paymentTerms: 'Net 30',
    openingBalance: 0,
    distributorType: 'Pharmacy',
  });
  const [billDist, setBillDist] = useState<Distributor | null>(null);
  const [payDist, setPayDist] = useState<Distributor | null>(null);
  const [historyState, setHistoryState] = useState<{ dist: Distributor; tab: 'items' | 'bills' | 'payments' } | null>(null);

  const counts = useMemo(() => {
    const pharmacy = distributors.filter((d) => effectiveType(d) === 'Pharmacy').length;
    const lab = distributors.filter((d) => effectiveType(d) === 'Laboratory').length;
    const both = distributors.filter((d) => effectiveType(d) === 'Both').length;
    return { all: distributors.length, pharmacy, lab, both };
  }, [distributors]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return distributors.filter((d) => {
      const t = effectiveType(d);
      if (filterType !== 'All' && t !== filterType) return false;
      if (q) {
        const hay = `${d.companyName} ${d.distributorCode} ${d.contactPerson || ''} ${d.phone} ${d.gstin || ''} ${d.supplyNotes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [distributors, filterType, query]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Distributors & Suppliers"
        subtitle={`${counts.pharmacy + counts.both} Pharmacy · ${counts.lab + counts.both} Laboratory suppliers · Bills, reagents purchased, payments & statements`}
        actions={
          canCreate ? (
            <button
              onClick={() => {
                setEditing(null);
                setForm({
                  status: 'Active',
                  paymentTerms: 'Net 30',
                  openingBalance: 0,
                  currentBalance: 0,
                  distributorType: filterType === 'Laboratory' ? 'Laboratory' : filterType === 'Both' ? 'Both' : 'Pharmacy',
                });
                setModalOpen(true);
              }}
              className={btnPrimaryCls}
            >
              <Plus className="w-4 h-4" /> Add Distributor
            </button>
          ) : undefined
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#DCE6EE] rounded-xl w-fit">
          {([
            ['All', `All (${counts.all})`],
            ['Pharmacy', `Pharmacy (${counts.pharmacy})`],
            ['Laboratory', `Laboratory (${counts.lab})`],
            ['Both', `Both (${counts.both})`],
          ] as ['All' | 'Pharmacy' | 'Laboratory' | 'Both', string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilterType(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
                filterType === key
                  ? key === 'Laboratory'
                    ? 'bg-[#E0F2FE] text-[#0369A1]'
                    : key === 'Pharmacy'
                    ? 'bg-[#ECFDF5] text-[#047857]'
                    : 'bg-[#CCFBF1] text-[#0F766E]'
                  : 'text-[#5B6B7F] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search supplier, phone, GSTIN..."
            className={`${inputCls} pl-9`}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Truck className="w-5 h-5" />}
          title="No matching distributors"
          description="Add pharmaceutical or laboratory reagent suppliers to manage bills, purchased items, and payments."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((d) => (
            <DistributorCard
              key={d.id}
              distributor={d}
              purchases={purchases}
              expenses={expenses}
              context="all"
              canCreate={canCreate}
              canEdit={canEdit}
              canSeeFinance={canSeeFinance}
              onAddBill={(dist) => setBillDist(dist)}
              onAddPayment={(dist) => setPayDist(dist)}
              onViewHistory={(dist, tab) => setHistoryState({ dist, tab })}
              onEdit={(dist) => {
                setEditing(dist);
                setForm({ ...dist, distributorType: effectiveType(dist) });
                setModalOpen(true);
              }}
              onDelete={
                onDelete
                  ? async (dist) => {
                      try {
                        await onDelete(dist.id);
                      } catch (err) {
                        alert(err instanceof Error ? err.message : 'Failed to delete distributor.');
                      }
                    }
                  : undefined
              }
            />
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Distributor' : 'Add Distributor'} maxWidth="max-w-xl">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSave(form, editing?.id);
            setModalOpen(false);
          }}
          className="space-y-3.5"
        >
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Company Name" required><input required value={form.companyName || ''} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className={inputCls} /></Field>
            <Field label="Distributor Type" required>
              <select
                value={form.distributorType || 'Pharmacy'}
                onChange={(e) => setForm({ ...form, distributorType: e.target.value as 'Pharmacy' | 'Laboratory' | 'Both' })}
                className={inputCls}
              >
                <option value="Pharmacy">Pharmacy (Medicines &amp; Consumables)</option>
                <option value="Laboratory">Laboratory (Reagents, Kits &amp; Diagnostics)</option>
                <option value="Both">Both Pharmacy &amp; Laboratory</option>
              </select>
            </Field>
            <Field label="Contact Person"><input value={form.contactPerson || ''} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className={inputCls} /></Field>
            <Field label="Phone" required><input required value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} /></Field>
            <Field label="Email"><input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></Field>
            <Field label="GSTIN"><input value={form.gstin || ''} onChange={(e) => setForm({ ...form, gstin: e.target.value })} className={inputCls} /></Field>
            <Field label="Drug / Lab License No"><input value={form.drugLicenseNo || ''} onChange={(e) => setForm({ ...form, drugLicenseNo: e.target.value })} className={inputCls} /></Field>
            <Field label="Payment Terms"><input value={form.paymentTerms || 'Net 30'} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} className={inputCls} /></Field>
            <Field label="Opening Balance (INR)"><input type="number" value={form.openingBalance ?? 0} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} className={inputCls} /></Field>
            <Field label="Status">
              <select value={form.status || 'Active'} onChange={(e) => setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })} className={inputCls}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
            <Field label="Supplies / Notes" className="sm:col-span-2">
              <input value={form.supplyNotes || ''} onChange={(e) => setForm({ ...form, supplyNotes: e.target.value })} placeholder="e.g. HbA1c cartridges, diabetic strips, cardiac tablets..." className={inputCls} />
            </Field>
            <Field label="Address" className="sm:col-span-2"><input value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Distributor</button>
          </div>
        </form>
      </Modal>

      <DistributorBillModal
        distributor={billDist}
        existingPurchasesCount={purchases.length}
        medicines={medicines}
        onClose={() => setBillDist(null)}
        onSubmit={onAddBill}
      />

      <DistributorPaymentModal
        distributor={payDist}
        purchases={purchases}
        expenses={expenses}
        onClose={() => setPayDist(null)}
        onSubmit={onAddPayment}
      />

      <DistributorHistoryModal
        distributor={historyState?.dist || null}
        initialTab={historyState?.tab || 'items'}
        purchases={purchases}
        expenses={expenses}
        canCreate={canCreate}
        canEdit={canEdit}
        onAddBill={(d) => setBillDist(d)}
        onAddPayment={(d) => setPayDist(d)}
        onClose={() => setHistoryState(null)}
      />
    </div>
  );
}
