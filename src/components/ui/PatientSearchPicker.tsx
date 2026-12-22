import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Phone, Search, User, UserRound, X } from 'lucide-react';
import { Patient } from '../../lib/types';
import { inputCls } from './Primitives';

interface PatientSearchPickerProps {
  patients: Patient[];
  value: string;
  onChange: (patientId: string) => void;
  /** 'panel' renders inline scrollable list (great for modals). 'compact' renders a dropdown popover (great for POS/toolbars). */
  variant?: 'panel' | 'compact';
  allowWalkIn?: boolean;
  walkInLabel?: string;
  excludeIds?: string[];
  placeholder?: string;
  autoFocus?: boolean;
  maxResults?: number;
  disabled?: boolean;
}

export function matchPatientQuery(p: Patient, rawQuery: string): boolean {
  const raw = rawQuery.trim().toLowerCase();
  if (!raw) return true;
  if (p.fullName.toLowerCase().includes(raw)) return true;
  if (p.patientCode?.toLowerCase().includes(raw)) return true;
  if (p.uhid?.toLowerCase().includes(raw)) return true;
  if (p.email?.toLowerCase().includes(raw)) return true;
  const phones = [p.phone, p.altPhone, p.whatsapp].filter(Boolean) as string[];
  if (phones.some((ph) => ph.toLowerCase().includes(raw))) return true;
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 2 && phones.some((ph) => ph.replace(/\D/g, '').includes(digits))) return true;
  return false;
}

export function PatientSearchPicker({
  patients,
  value,
  onChange,
  variant = 'panel',
  allowWalkIn = false,
  walkInLabel = 'Walk-in Customer',
  excludeIds = [],
  placeholder = 'Type patient name, phone number, Patient ID, or UHID...',
  autoFocus = false,
  maxResults = 30,
  disabled = false,
}: PatientSearchPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const activePatients = useMemo(() => {
    const excludeSet = new Set(excludeIds);
    return patients.filter((p) => p.status !== 'Merged' && !excludeSet.has(p.id));
  }, [patients, excludeIds]);

  const selectedPatient = useMemo(
    () => (value ? patients.find((p) => p.id === value) : undefined),
    [patients, value]
  );

  const matchedPatients = useMemo(() => {
    if (!query.trim()) return activePatients.slice(0, Math.min(20, maxResults));
    return activePatients.filter((p) => matchPatientQuery(p, query)).slice(0, maxResults);
  }, [activePatients, query, maxResults]);

  useEffect(() => {
    if (variant !== 'compact' || !open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [variant, open]);

  const handleSelect = (patientId: string) => {
    onChange(patientId);
    setQuery('');
    setOpen(false);
  };

  if (variant === 'compact') {
    if (selectedPatient) {
      return (
        <div
          ref={containerRef}
          className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#F0FDFA] border border-[#99F6E4] rounded-lg min-h-[38px]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-full bg-[#0F766E] text-white flex items-center justify-center shrink-0">
              <User className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-semibold text-[#0F172A] truncate">
                {selectedPatient.fullName}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#475569] truncate">
                <span className="text-[#0F766E]">{selectedPatient.patientCode}</span>
                {selectedPatient.phone ? ` · ${selectedPatient.phone}` : ''}
              </div>
            </div>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setQuery('');
                setOpen(true);
                setTimeout(() => inputRef.current?.focus(), 20);
              }}
              className="text-[11px] font-medium text-[#0F766E] hover:text-[#115E59] px-2 py-0.5 rounded border border-[#99F6E4] bg-white hover:bg-[#CCFBF1] transition-colors shrink-0 cursor-pointer"
              title="Change patient"
            >
              Change
            </button>
          )}
        </div>
      );
    }

    return (
      <div ref={containerRef} className="relative">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={query}
          autoFocus={autoFocus}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={allowWalkIn ? `Search patient or use ${walkInLabel}...` : placeholder}
          className={`${inputCls} pl-9 pr-8`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569] cursor-pointer"
            aria-label="Clear patient search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {open && !disabled && (
          <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-[#CBD5E1] rounded-lg shadow-lg overflow-hidden">
            <div className="max-h-56 overflow-y-auto divide-y divide-[#F1F5F9]">
              {allowWalkIn && (
                <button
                  type="button"
                  onClick={() => handleSelect('')}
                  className="w-full text-left px-3 py-2 hover:bg-[#F8FAFC] transition-colors flex items-center gap-2 text-xs cursor-pointer"
                >
                  <UserRound className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="font-medium text-[#0F172A]">{walkInLabel}</span>
                  <span className="text-[11px] text-[#94A3B8] ml-auto">No patient record</span>
                </button>
              )}
              {matchedPatients.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-[#64748B]">
                  No patients matching &ldquo;{query}&rdquo;.
                </div>
              ) : (
                matchedPatients.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelect(p.id)}
                    className="w-full text-left px-3 py-2 hover:bg-[#F0FDFA] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#0F172A] truncate">
                        {p.fullName}
                        <span className="ml-1.5 text-[11px] font-normal text-[#64748B]">
                          {[p.age ? `${p.age}y` : '', p.gender].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#0F766E] truncate">
                        {p.patientCode}
                        {p.uhid ? <span className="text-[#94A3B8] ml-1.5">{p.uhid}</span> : null}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-[#334155] shrink-0">
                      <Phone className="w-3 h-3 text-[#94A3B8]" />
                      {p.phone || '—'}
                    </span>
                  </button>
                ))
              )}
            </div>
            <div className="px-3 py-1.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-[10px] text-[#64748B]">
              <span>
                {query.trim()
                  ? `${matchedPatients.length} match${matchedPatients.length === 1 ? '' : 'es'}`
                  : `${matchedPatients.length} of ${activePatients.length} patients`}
              </span>
              <span>Name · Phone · ID · UHID</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Default 'panel' variant (ideal for modals)
  if (selectedPatient) {
    return (
      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#F0FDFA] border border-[#99F6E4] rounded-lg">
        <div className="min-w-0 flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#0F766E] text-white flex items-center justify-center shrink-0 mt-0.5">
            <User className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#0F172A] truncate">
              {selectedPatient.fullName}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#475569] mt-0.5">
              <span className="font-mono tabular-nums text-[#0F766E] font-medium">
                {selectedPatient.patientCode}
              </span>
              {selectedPatient.uhid && (
                <span className="font-mono tabular-nums text-[#64748B]">
                  {selectedPatient.uhid}
                </span>
              )}
              {selectedPatient.phone && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Phone className="w-3 h-3 text-[#0F766E]" />
                  {selectedPatient.phone}
                </span>
              )}
              <span>
                {[selectedPatient.age ? `${selectedPatient.age}y` : '', selectedPatient.gender]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          </div>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setQuery('');
              setTimeout(() => inputRef.current?.focus(), 20);
            }}
            className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] px-2.5 py-1 rounded-md border border-[#99F6E4] bg-white hover:bg-[#CCFBF1] transition-colors shrink-0 cursor-pointer"
          >
            Change
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className={`${inputCls} pl-9 pr-8`}
          autoFocus={autoFocus}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569] cursor-pointer"
            aria-label="Clear patient search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="border border-[#E2E8F0] rounded-lg bg-white max-h-48 overflow-y-auto divide-y divide-[#F1F5F9]">
        {allowWalkIn && (
          <button
            type="button"
            onClick={() => handleSelect('')}
            className="w-full text-left px-3.5 py-2 hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-3 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 text-sm font-medium text-[#0F172A]">
              <UserRound className="w-4 h-4 text-[#64748B]" />
              {walkInLabel}
            </span>
            <span className="text-xs text-[#94A3B8]">No patient record</span>
          </button>
        )}
        {matchedPatients.length === 0 ? (
          <div className="px-3.5 py-4 text-center text-xs text-[#64748B]">
            No patients found matching &ldquo;{query}&rdquo;. Try a different name, phone number, or ID.
          </div>
        ) : (
          matchedPatients.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelect(p.id)}
              className="w-full text-left px-3.5 py-2.5 hover:bg-[#F0FDFA] transition-colors flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#0F172A] truncate">
                  {p.fullName}
                  <span className="ml-2 text-xs font-normal text-[#64748B]">
                    {[p.age ? `${p.age}y` : '', p.gender].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 text-xs text-[#64748B] font-mono tabular-nums mt-0.5">
                  <span className="text-[#0F766E]">{p.patientCode}</span>
                  {p.uhid && <span>{p.uhid}</span>}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#334155]">
                  <Phone className="w-3 h-3 text-[#94A3B8]" />
                  {p.phone || '—'}
                </div>
              </div>
            </button>
          ))
        )}
      </div>
      <div className="flex items-center justify-between text-[11px] text-[#64748B] px-0.5">
        <span>
          {query.trim()
            ? `${matchedPatients.length} match${matchedPatients.length === 1 ? '' : 'es'} found`
            : `Showing ${matchedPatients.length} of ${activePatients.length} patients`}
        </span>
        <span>Search matches name, phone, WhatsApp, ID, or UHID</span>
      </div>
    </div>
  );
}
