import React from 'react';
import { formatCurrency, inputCls } from './Primitives';

export type DiscountMode = 'amount' | 'percent';

export function computeDiscountAmount(
  subtotal: number,
  mode: DiscountMode,
  rawValue: number
): number {
  const sub = Math.max(0, Number(subtotal) || 0);
  const val = Math.max(0, Number(rawValue) || 0);
  if (sub === 0 || val === 0) return 0;
  const amt = mode === 'percent' ? (sub * Math.min(100, val)) / 100 : val;
  return Number(Math.min(sub, Math.max(0, amt)).toFixed(2));
}

export function formatDiscountLabel(mode: DiscountMode, rawValue: number): string {
  const val = Math.max(0, Number(rawValue) || 0);
  if (val === 0) return '';
  return mode === 'percent' ? `${Number(val.toFixed(2))}%` : '';
}

interface DiscountInputProps {
  label?: string;
  subtotal: number;
  mode: DiscountMode;
  value: number;
  onModeChange: (mode: DiscountMode) => void;
  onValueChange: (value: number) => void;
  compact?: boolean;
}

export function DiscountInput({
  label = 'Discount',
  subtotal,
  mode,
  value,
  onModeChange,
  onValueChange,
  compact = false,
}: DiscountInputProps) {
  const discountAmt = computeDiscountAmount(subtotal, mode, value);
  const pctEquivalent =
    subtotal > 0 && discountAmt > 0 ? ((discountAmt / subtotal) * 100).toFixed(1) : null;

  return (
    <div className="block">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-medium text-[#475569]">{label}</span>
        <div className="inline-flex rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[10px] font-semibold">
          <button
            type="button"
            onClick={() => {
              if (mode === 'amount') {
                const nextPct =
                  subtotal > 0 && value > 0
                    ? Number(((Math.min(value, subtotal) / subtotal) * 100).toFixed(2))
                    : 0;
                onModeChange('percent');
                onValueChange(nextPct);
              }
            }}
            className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
              mode === 'percent'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
            title="Discount in Percentage (%)"
          >
            %
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode === 'percent') {
                const nextAmt = computeDiscountAmount(subtotal, 'percent', value);
                onModeChange('amount');
                onValueChange(nextAmt);
              }
            }}
            className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
              mode === 'amount'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
            title="Discount in Amount (₹)"
          >
            ₹
          </button>
        </div>
      </div>
      <div className="relative">
        <input
          type="number"
          min={0}
          max={mode === 'percent' ? 100 : Math.max(0, subtotal)}
          step="any"
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            const safe = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
            onValueChange(mode === 'percent' ? Math.min(100, safe) : safe);
          }}
          className={`${inputCls} font-mono pr-7 ${compact ? 'py-1.5 text-xs' : ''}`}
          placeholder={mode === 'percent' ? '0 %' : '0'}
        />
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#94A3B8]">
          {mode === 'percent' ? '%' : '₹'}
        </span>
      </div>
      {discountAmt > 0 && (
        <div className="mt-1 text-[10px] font-mono tabular-nums text-[#0F766E]">
          {mode === 'percent'
            ? `= ${formatCurrency(discountAmt)}`
            : pctEquivalent
              ? `= ${pctEquivalent}%`
              : ''}
        </div>
      )}
    </div>
  );
}
