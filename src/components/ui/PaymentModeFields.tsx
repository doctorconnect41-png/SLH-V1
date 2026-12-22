import React from 'react';
import { PaymentEntry, SplitPayment } from '../../lib/types';
import { formatCurrency, inputCls } from './Primitives';

export type PaymentModeChoice = 'Cash' | 'UPI' | 'Card' | 'Bank Transfer' | 'Split' | 'Due';
export type PaymentStatusChoice = 'Paid' | 'Partial' | 'Due';

export interface SplitDraft {
  cash: string;
  upi: string;
  card: string;
  bank: string;
}

export interface PaymentEntryState {
  mode: PaymentModeChoice;
  statusChoice?: PaymentStatusChoice;
  received: string;
  split: SplitDraft;
}

export const EMPTY_SPLIT: SplitDraft = { cash: '', upi: '', card: '', bank: '' };

export const INITIAL_PAYMENT_STATE: PaymentEntryState = {
  mode: 'Cash',
  statusChoice: undefined,
  received: '',
  split: EMPTY_SPLIT,
};

export interface ResolvedPayment {
  paidNow: number;
  dueAfter: number;
  paymentModeLabel: string;
  splitPayments: SplitPayment[];
  paymentStatus: 'Paid' | 'Partial' | 'Pending';
  displayStatus: PaymentStatusChoice;
  buildHistory: (date: string, staffName: string, type?: PaymentEntry['type']) => PaymentEntry[];
}

export function resolvePaymentSummary(totalDue: number, state: PaymentEntryState): ResolvedPayment {
  const target = Math.max(0, Number(totalDue) || 0);
  const n = (v: string) => {
    const parsed = Number(v);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };

  if (state.mode === 'Due') {
    return {
      paidNow: 0,
      dueAfter: target,
      paymentModeLabel: 'Due',
      splitPayments: target > 0 ? [{ mode: 'Credit', amount: target }] : [],
      paymentStatus: target === 0 ? 'Paid' : 'Pending',
      displayStatus: target === 0 ? 'Paid' : 'Due',
      buildHistory: () => [],
    };
  }

  if (state.mode === 'Split') {
    const entries: SplitPayment[] = [];
    const cashAmt = n(state.split.cash);
    const upiAmt = n(state.split.upi);
    const cardAmt = n(state.split.card);
    const bankAmt = n(state.split.bank);
    if (cashAmt > 0) entries.push({ mode: 'Cash', amount: cashAmt });
    if (upiAmt > 0) entries.push({ mode: 'UPI', amount: upiAmt });
    if (cardAmt > 0) entries.push({ mode: 'Card', amount: cardAmt });
    if (bankAmt > 0) entries.push({ mode: 'Bank Transfer', amount: bankAmt });

    const paidSum = Number(entries.reduce((s, e) => s + e.amount, 0).toFixed(2));
    const dueAfter = Number(Math.max(0, target - paidSum).toFixed(2));
    const fullSplits: SplitPayment[] =
      dueAfter > 0 ? [...entries, { mode: 'Credit', amount: dueAfter }] : entries;
    const paymentStatus: 'Paid' | 'Partial' | 'Pending' =
      target === 0 || paidSum >= target ? 'Paid' : paidSum > 0 ? 'Partial' : 'Pending';

    return {
      paidNow: paidSum,
      dueAfter,
      paymentModeLabel: 'Split',
      splitPayments: fullSplits,
      paymentStatus,
      displayStatus: paymentStatus === 'Paid' ? 'Paid' : paymentStatus === 'Partial' ? 'Partial' : 'Due',
      buildHistory: (date, staffName, type = 'Initial') =>
        entries.map((sp) => ({
          date,
          amount: sp.amount,
          mode: sp.mode,
          type,
          by: staffName,
        })),
    };
  }

  const parsedReceived = state.received === '' ? 0 : n(state.received);
  const paidNow = Number(Math.min(target, parsedReceived).toFixed(2));
  const dueAfter = Number(Math.max(0, target - paidNow).toFixed(2));
  const paymentStatus: 'Paid' | 'Partial' | 'Pending' =
    target === 0 || paidNow >= target ? 'Paid' : paidNow > 0 ? 'Partial' : 'Pending';

  return {
    paidNow,
    dueAfter,
    paymentModeLabel: state.mode,
    splitPayments: [],
    paymentStatus,
    displayStatus: paymentStatus === 'Paid' ? 'Paid' : paymentStatus === 'Partial' ? 'Partial' : 'Due',
    buildHistory: (date, staffName, type = 'Initial') =>
      paidNow > 0
        ? [{ date, amount: paidNow, mode: state.mode, type, by: staffName }]
        : [],
  };
}

interface PaymentModeFieldsProps {
  totalDue: number;
  state: PaymentEntryState;
  onChange: (next: PaymentEntryState) => void;
  amountLabel?: string;
}

const MODES: PaymentModeChoice[] = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Split', 'Due'];
const STATUS_OPTIONS: PaymentStatusChoice[] = ['Paid', 'Partial', 'Due'];

export function PaymentModeFields({
  totalDue,
  state,
  onChange,
  amountLabel = 'Amount Received (INR)',
}: PaymentModeFieldsProps) {
  const resolved = resolvePaymentSummary(totalDue, state);
  const activeStatus: PaymentStatusChoice =
    state.mode === 'Due'
      ? 'Due'
      : resolved.paidNow >= totalDue && totalDue > 0
        ? 'Paid'
        : state.statusChoice === 'Partial' || (resolved.paidNow > 0 && resolved.dueAfter > 0)
          ? 'Partial'
          : totalDue === 0
            ? 'Paid'
            : state.statusChoice || 'Due';

  const handleStatusClick = (choice: PaymentStatusChoice) => {
    if (choice === 'Due') {
      onChange({ mode: 'Due', statusChoice: 'Due', received: '0', split: EMPTY_SPLIT });
      return;
    }
    if (choice === 'Paid') {
      if (state.mode === 'Split') {
        const remaining = Math.max(0, Number((totalDue - resolved.paidNow).toFixed(2)));
        if (remaining > 0) {
          const curCash = Number(state.split.cash) || 0;
          onChange({
            ...state,
            statusChoice: 'Paid',
            split: { ...state.split, cash: String(Number((curCash + remaining).toFixed(2))) },
          });
        } else {
          onChange({ ...state, statusChoice: 'Paid' });
        }
        return;
      }
      const nextMode: PaymentModeChoice = state.mode === 'Due' ? 'Cash' : state.mode;
      onChange({
        ...state,
        mode: nextMode,
        statusChoice: 'Paid',
        received: String(totalDue),
      });
      return;
    }
    // Partial
    if (state.mode === 'Split') {
      onChange({ ...state, statusChoice: 'Partial' });
      return;
    }
    const nextMode: PaymentModeChoice = state.mode === 'Due' ? 'Cash' : state.mode;
    const curNum = Number(state.received) || 0;
    const keepCurrent = curNum > 0 && curNum < totalDue;
    onChange({
      ...state,
      mode: nextMode,
      statusChoice: 'Partial',
      received: keepCurrent ? state.received : '',
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
        <div>
          <div className="text-xs font-medium text-[#475569] mb-1.5">Payment Status</div>
          <div className="grid grid-cols-3 gap-1">
            {STATUS_OPTIONS.map((st) => {
              const selected = activeStatus === st;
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
                  onClick={() => handleStatusClick(st)}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                    selected ? activeCls : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8]'
                  }`}
                >
                  {st === 'Partial' ? 'Partial Due' : st}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-[#475569] mb-1.5">Payment Mode</div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  if (m === 'Due') {
                    onChange({ ...state, mode: 'Due', statusChoice: 'Due', received: '0', split: EMPTY_SPLIT });
                  } else {
                    onChange({
                      ...state,
                      mode: m,
                      statusChoice: state.mode === 'Due' ? undefined : state.statusChoice,
                      received: state.mode === 'Due' && state.received === '0' ? '' : state.received,
                    });
                  }
                }}
                className={`px-1.5 py-1.5 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                  state.mode === m
                    ? m === 'Due'
                      ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                      : 'bg-[#0F766E] border-[#0F766E] text-white'
                    : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8]'
                }`}
              >
                {m === 'Bank Transfer' ? 'Bank' : m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {state.mode === 'Split' ? (
        <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#334155]">Split Payment Breakdown</span>
            <span className="font-mono tabular-nums text-[#64748B]">
              Payable: {formatCurrency(totalDue)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                ['cash', 'Cash'],
                ['upi', 'UPI'],
                ['card', 'Card'],
                ['bank', 'Bank'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block">
                <span className="block text-[10px] font-medium text-[#64748B] mb-1">{label} (₹)</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="0"
                  value={state.split[key]}
                  onChange={(e) =>
                    onChange({
                      ...state,
                      statusChoice: undefined,
                      split: { ...state.split, [key]: e.target.value },
                    })
                  }
                  className={`${inputCls} py-1.5 text-xs font-mono`}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono tabular-nums border-t border-[#E2E8F0]">
            <span className="text-[#15803D]">Received: {formatCurrency(resolved.paidNow)}</span>
            <span className={resolved.dueAfter > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#0F766E] font-semibold'}>
              {resolved.paymentStatus === 'Partial' ? 'Partial Due' : 'Due'}: {formatCurrency(resolved.dueAfter)}
            </span>
          </div>
        </div>
      ) : state.mode === 'Due' ? (
        <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 flex items-center justify-between text-xs font-mono tabular-nums">
          <span className="text-[#991B1B] font-medium">Marked as Due (No payment received now)</span>
          <span className="text-[#B91C1C] font-semibold">Due: {formatCurrency(totalDue)}</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
          <label className="block">
            <span className="block text-xs font-medium text-[#475569] mb-1.5">
              {amountLabel}
              {activeStatus === 'Partial' && (
                <span className="ml-1.5 text-[10px] font-semibold text-[#B45309]">· Partial Payment</span>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={totalDue}
                step="any"
                placeholder={activeStatus === 'Partial' ? 'Enter partial amount' : '0'}
                value={state.received}
                onChange={(e) => {
                  const val = e.target.value;
                  const num = Number(val) || 0;
                  const inferred: PaymentStatusChoice | undefined =
                    val === ''
                      ? state.statusChoice
                      : num >= totalDue && totalDue > 0
                        ? 'Paid'
                        : num > 0
                          ? 'Partial'
                          : 'Due';
                  onChange({ ...state, received: val, statusChoice: inferred });
                }}
                className={`${inputCls} font-mono`}
              />
              <button
                type="button"
                onClick={() => onChange({ ...state, received: String(totalDue), statusChoice: 'Paid' })}
                className="px-2.5 py-2 text-[11px] font-medium border border-[#CBD5E1] rounded-lg text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer shrink-0"
                title="Mark Full Paid"
              >
                Full
              </button>
            </div>
          </label>
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-[#64748B]">
              {resolved.paymentStatus === 'Paid'
                ? 'Status: Paid'
                : resolved.paymentStatus === 'Partial'
                  ? 'Partial Due'
                  : 'Balance Due'}
            </span>
            <span className={resolved.dueAfter > 0 ? 'font-semibold text-[#B91C1C]' : 'font-semibold text-[#15803D]'}>
              {formatCurrency(resolved.dueAfter)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
