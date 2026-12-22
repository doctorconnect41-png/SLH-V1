import React, { useEffect, useState } from 'react';
import {
  Building2,
  Pill,
  FlaskConical,
  Upload,
  Trash2,
  Save,
  RotateCcw,
  Download,
  Copy,
  Check,
  Lock,
} from 'lucide-react';
import {
  DEFAULT_BRANDING,
  EntityBranding,
  HospitalBrandingConfig,
  LetterheadStyle,
  LogoPosition,
} from '../../lib/types';
import { downloadSampleLetterheadPdf } from '../../lib/pdf';
import {
  Field,
  SectionHeader,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from '../ui/Primitives';

interface Props {
  branding: HospitalBrandingConfig;
  canEdit: boolean;
  onSave: (cfg: HospitalBrandingConfig) => Promise<void>;
}

type EntityKey = 'hospital' | 'pharmacy' | 'lab';

const ENTITY_META: { key: EntityKey; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'hospital', label: 'Hospital', subtitle: 'OPD, IPD, Prescriptions & Billing PDFs', icon: Building2 },
  { key: 'pharmacy', label: 'Pharmacy', subtitle: 'A4 Pharmacy Bills, Thermal Slips & POs', icon: Pill },
  { key: 'lab', label: 'Laboratory', subtitle: 'Diagnostic Reports & Combined Lab PDFs', icon: FlaskConical },
];

const STYLES: { id: LetterheadStyle; label: string; desc: string }[] = [
  { id: 'classic', label: 'Classic', desc: 'Top bar, left logo & divider' },
  { id: 'modern-band', label: 'Modern Band', desc: 'Full-width colored header' },
  { id: 'centered', label: 'Centered', desc: 'Symmetrical formal layout' },
  { id: 'minimal', label: 'Minimal', desc: 'Clean type with thin rule' },
  { id: 'preprinted', label: 'Pre-printed Pad', desc: 'Blank top gap for paper pads' },
];

const ACCENT_SWATCHES = ['#0F766E', '#0F172A', '#1D4ED8', '#0369A1', '#7C2D12', '#15803D', '#6D28D9'];

async function compressLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file. Please select a PNG, JPG, or WEBP logo.'));
      img.onload = () => {
        const maxSide = 240;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        // Keep PNG for transparency if original is PNG/WEBP and small; fallback to JPEG if large
        let out = canvas.toDataURL('image/png');
        if (out.length > 90000) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          out = canvas.toDataURL('image/jpeg', 0.85);
        }
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function HospitalProfileView({ branding, canEdit, onSave }: Props) {
  const [activeTab, setActiveTab] = useState<EntityKey>('hospital');
  const [draft, setDraft] = useState<HospitalBrandingConfig>(branding);
  const [saving, setSaving] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(branding);
    setDirty(false);
  }, [branding]);

  const current = draft[activeTab];

  const updateCurrent = (patch: Partial<EntityBranding>) => {
    setDraft((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], ...patch },
    }));
    setDirty(true);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Please pick a logo image smaller than 5 MB.');
      return;
    }
    try {
      const dataUrl = await compressLogoFile(file);
      updateCurrent({ logoDataUrl: dataUrl, showLogo: true });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load logo.');
    }
  };

  const copyFromHospital = (field: 'contact' | 'logo') => {
    if (activeTab === 'hospital') return;
    if (field === 'contact') {
      updateCurrent({
        address: draft.hospital.address,
        phone: draft.hospital.phone,
        email: draft.hospital.email,
        website: draft.hospital.website,
        gstin: draft.hospital.gstin,
      });
    } else {
      updateCurrent({
        logoDataUrl: draft.hospital.logoDataUrl || '',
        showLogo: Boolean(draft.hospital.logoDataUrl),
      });
    }
  };

  const handleResetTab = () => {
    setDraft((prev) => ({
      ...prev,
      [activeTab]: { ...DEFAULT_BRANDING[activeTab] },
    }));
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Hospital Profile & Letterhead Designer"
        subtitle="Manage names, logos, addresses, license numbers, and printable letterhead layouts for Hospital, Pharmacy, and Laboratory"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadSampleLetterheadPdf(current, activeTab)}
              className={btnSecondaryCls}
            >
              <Download className="w-4 h-4" /> Test Sample PDF
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className={btnPrimaryCls}
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : dirty ? 'Save All Profiles' : 'Saved'}
              </button>
            )}
          </div>
        }
      />

      {!canEdit && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-[#64748B]">
          <Lock className="w-4 h-4 text-[#94A3B8] shrink-0" />
          Only Hospital Admin / Super Admin can save changes to Hospital, Pharmacy, and Lab profiles. You can still preview and download sample PDFs.
        </div>
      )}

      {/* Entity Switcher Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {ENTITY_META.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`text-left rounded-xl p-4 border transition-colors cursor-pointer flex items-start gap-3 ${
                active
                  ? 'bg-white border-[#0F766E] ring-1 ring-[#0F766E]/20'
                  : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  active ? 'bg-[#0F766E] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#0F172A]">{item.label}</div>
                <div className="text-[11px] text-[#64748B] truncate mt-0.5">{item.subtitle}</div>
                <div className="text-[11px] font-medium text-[#0F766E] truncate mt-1">
                  {draft[item.key].name}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Form & Controls */}
        <div className="xl:col-span-7 space-y-5">
          {/* Profile & Contact Card */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1F5F9]">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  {ENTITY_META.find((e) => e.key === activeTab)?.label} Details & Logo
                </h3>
                <p className="text-xs text-[#64748B]">Shown on printed bills, prescriptions, reports, and thermal slips</p>
              </div>
              <div className="flex items-center gap-2">
                {activeTab !== 'hospital' && canEdit && (
                  <button
                    type="button"
                    onClick={() => copyFromHospital('contact')}
                    className="px-2.5 py-1.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> Copy Hospital Contact
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleResetTab}
                    className="px-2.5 py-1.5 text-xs text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                )}
              </div>
            </div>

            {/* Logo uploader */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="w-16 h-16 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center overflow-hidden shrink-0">
                {current.logoDataUrl ? (
                  <img src={current.logoDataUrl} alt="Logo" className="w-full h-full object-contain p-1" />
                ) : (
                  <span className="text-[10px] text-[#94A3B8] text-center px-1">No Logo</span>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="text-xs font-medium text-[#0F172A]">Organization Logo</div>
                <p className="text-[11px] text-[#64748B]">PNG, JPG, or WEBP. Automatically resized for crisp PDF printing and cloud sync.</p>
                {uploadError && <p className="text-[11px] text-[#DC2626]">{uploadError}</p>}
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <label className="px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD5E1] hover:border-[#0F766E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer text-[#0F172A]">
                      <Upload className="w-3.5 h-3.5" /> Upload Logo
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="sr-only" />
                    </label>
                    {activeTab !== 'hospital' && draft.hospital.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => copyFromHospital('logo')}
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg inline-flex items-center gap-1 text-[#475569] cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Use Hospital Logo
                      </button>
                    )}
                    {current.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateCurrent({ logoDataUrl: '' })}
                        className="px-2.5 py-1.5 text-xs text-[#DC2626] hover:bg-red-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <Field label="Display Name" required>
                  <input
                    disabled={!canEdit}
                    value={current.name}
                    onChange={(e) => updateCurrent({ name: e.target.value })}
                    className={inputCls}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Tagline / Subtitle">
                  <input
                    disabled={!canEdit}
                    value={current.tagline || ''}
                    onChange={(e) => updateCurrent({ tagline: e.target.value })}
                    placeholder="e.g. Multi-Specialty & Diabetes Care"
                    className={inputCls}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Address" required>
                  <input
                    disabled={!canEdit}
                    value={current.address}
                    onChange={(e) => updateCurrent({ address: e.target.value })}
                    className={inputCls}
                  />
                </Field>
              </div>
              <Field label="Phone Number" required>
                <input
                  disabled={!canEdit}
                  value={current.phone}
                  onChange={(e) => updateCurrent({ phone: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Email">
                <input
                  disabled={!canEdit}
                  type="email"
                  value={current.email}
                  onChange={(e) => updateCurrent({ email: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Website">
                <input
                  disabled={!canEdit}
                  value={current.website || ''}
                  onChange={(e) => updateCurrent({ website: e.target.value })}
                  placeholder="www.example.org"
                  className={inputCls}
                />
              </Field>
              <Field label="GSTIN">
                <input
                  disabled={!canEdit}
                  value={current.gstin || ''}
                  onChange={(e) => updateCurrent({ gstin: e.target.value })}
                  className={`${inputCls} font-mono text-xs`}
                />
              </Field>
              <Field label="License / Reg Label">
                <input
                  disabled={!canEdit}
                  value={current.licenseLabel || ''}
                  onChange={(e) => updateCurrent({ licenseLabel: e.target.value })}
                  placeholder="Reg / DL No / NABL"
                  className={inputCls}
                />
              </Field>
              <Field label="License / Registration No">
                <input
                  disabled={!canEdit}
                  value={current.regNo}
                  onChange={(e) => updateCurrent({ regNo: e.target.value })}
                  className={`${inputCls} font-mono text-xs`}
                />
              </Field>
            </div>
          </div>

          {/* Letterhead Design & Adjustments Card */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
            <div className="pb-3 border-b border-[#F1F5F9]">
              <h3 className="text-sm font-semibold text-[#0F172A]">Letterhead Design & Margin Adjustments</h3>
              <p className="text-xs text-[#64748B]">Configure style, brand color, logo placement, and exact print spacing in millimeters</p>
            </div>

            {/* Style Picker */}
            <div>
              <div className="text-xs font-medium text-[#334155] mb-2">Letterhead Style</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {STYLES.map((s) => {
                  const selected = current.letterheadStyle === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateCurrent({ letterheadStyle: s.id })}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0F766E] bg-[#F0FDFA]'
                          : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-[#0F172A]">{s.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />}
                      </div>
                      <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug">{s.desc}</div>
                    </button>
                  );
                })}
              </div>
              {current.letterheadStyle === 'preprinted' && (
                <p className="text-[11px] text-[#0F766E] mt-2 bg-[#F0FDFA] border border-[#CCFBF1] rounded-lg px-3 py-2">
                  Pre-printed Pad mode hides the printed logo/header and leaves the exact <strong>Top Margin</strong> gap blank so reports print cleanly below your physical letterhead stationery.
                </p>
              )}
            </div>

            {/* Accent Color & Logo Position */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-medium text-[#334155] mb-2">Accent Color</div>
                <div className="flex items-center gap-2 flex-wrap">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateCurrent({ accentColor: hex })}
                      className={`w-7 h-7 rounded-lg border-2 cursor-pointer transition-transform ${
                        current.accentColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-[#0F172A] scale-110'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                  <input
                    type="color"
                    disabled={!canEdit}
                    value={current.accentColor}
                    onChange={(e) => updateCurrent({ accentColor: e.target.value })}
                    className="w-7 h-7 rounded border border-[#E2E8F0] cursor-pointer p-0 bg-white"
                    title="Custom color"
                  />
                  <span className="text-xs font-mono text-[#64748B]">{current.accentColor.toUpperCase()}</span>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-[#334155] mb-2">Logo Position</div>
                <div className="inline-flex border border-[#E2E8F0] rounded-lg overflow-hidden text-xs">
                  {(['left', 'center', 'right'] as LogoPosition[]).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateCurrent({ logoPosition: pos })}
                      className={`px-3.5 py-1.5 font-medium capitalize cursor-pointer ${
                        current.logoPosition === pos
                          ? 'bg-[#0F766E] text-white'
                          : 'bg-white text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Sliders for print adjustment */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <SliderControl
                label="Top Margin / Letterhead Gap"
                value={current.topMarginMm}
                min={0}
                max={60}
                step={1}
                unit="mm"
                disabled={!canEdit}
                onChange={(v) => updateCurrent({ topMarginMm: v })}
              />
              <SliderControl
                label="Bottom Margin / Footer Space"
                value={current.bottomMarginMm}
                min={8}
                max={40}
                step={1}
                unit="mm"
                disabled={!canEdit}
                onChange={(v) => updateCurrent({ bottomMarginMm: v })}
              />
              <SliderControl
                label="Logo Size"
                value={current.logoSizeMm}
                min={10}
                max={34}
                step={1}
                unit="mm"
                disabled={!canEdit}
                onChange={(v) => updateCurrent({ logoSizeMm: v })}
              />
              <SliderControl
                label="Header Title Size"
                value={current.headerFontSizePt}
                min={11}
                max={20}
                step={0.5}
                unit="pt"
                disabled={!canEdit}
                onChange={(v) => updateCurrent({ headerFontSizePt: v })}
              />
            </div>

            {/* Visibility toggles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {[
                { key: 'showLogo', label: 'Show Logo' },
                { key: 'showTopBar', label: 'Top Accent Bar' },
                { key: 'showDivider', label: 'Divider Line' },
                { key: 'showFooter', label: 'Show Footer' },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#334155] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={Boolean(current[opt.key as keyof EntityBranding])}
                    onChange={(e) => updateCurrent({ [opt.key]: e.target.checked })}
                    className="rounded border-[#CBD5E1] text-[#0F766E] focus:ring-[#0F766E]"
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            {/* Footer & Signatory */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              <Field label="Footer Text / Disclaimer">
                <input
                  disabled={!canEdit}
                  value={current.footerText || ''}
                  onChange={(e) => updateCurrent({ footerText: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Authorized Signatory Label">
                <input
                  disabled={!canEdit}
                  value={current.signatureLabel || ''}
                  onChange={(e) => updateCurrent({ signatureLabel: e.target.value })}
                  className={inputCls}
                />
              </Field>
            </div>
          </div>
        </div>

        {/* Right: Sticky Live A4 Letterhead Preview */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-3">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="text-xs font-semibold text-[#0F172A]">Live A4 Letterhead Preview</h4>
                <p className="text-[11px] text-[#64748B]">
                  {ENTITY_META.find((e) => e.key === activeTab)?.label} · {STYLES.find((s) => s.id === current.letterheadStyle)?.label} · Top {current.topMarginMm}mm
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadSampleLetterheadPdf(current, activeTab)}
                className="text-xs font-medium text-[#0F766E] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
            </div>

            <A4Preview entity={current} kind={activeTab} />
          </div>

          {canEdit && dirty && (
            <div className="bg-[#F0FDFA] border border-[#CCFBF1] rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-xs text-[#0F766E] font-medium">You have unsaved profile or letterhead changes.</span>
              <button type="button" onClick={handleSave} disabled={saving} className={btnPrimaryCls}>
                <Save className="w-3.5 h-3.5" /> Save Now
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  unit,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#475569] font-medium">{label}</span>
        <span className="font-mono tabular-nums text-[#0F172A] font-semibold">
          {value} {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#0F766E] cursor-pointer"
      />
    </div>
  );
}

function A4Preview({ entity, kind }: { entity: EntityBranding; kind: EntityKey }) {
  const titleMap: Record<EntityKey, string> = {
    hospital: 'PRESCRIPTION / INVOICE',
    pharmacy: 'PHARMACY INVOICE',
    lab: 'LABORATORY REPORT',
  };
  // Scale: approximate 1mm ≈ 1.9px inside a clean preview sheet
  const topPadPx = Math.round((entity.topMarginMm || 0) * 1.35);
  const bottomPadPx = Math.round((entity.bottomMarginMm || 14) * 1.15);
  const logoPx = Math.round(Math.max(18, Math.min(54, (entity.logoSizeMm || 18) * 2.1)));
  const titlePx = Math.round(Math.max(10, Math.min(18, (entity.headerFontSizePt || 14) * 0.92)));
  const hasLogo = Boolean(entity.showLogo && entity.logoDataUrl);
  const contactStr = [entity.phone ? `Tel: ${entity.phone}` : '', entity.email, entity.website].filter(Boolean).join(' · ');
  const regStr = [entity.regNo ? `${entity.licenseLabel || 'Reg'}: ${entity.regNo}` : '', entity.gstin ? `GSTIN: ${entity.gstin}` : ''].filter(Boolean).join(' · ');

  return (
    <div
      className="bg-white border border-[#CBD5E1] rounded-lg overflow-hidden shadow-xs flex flex-col justify-between relative"
      style={{ minHeight: 440 }}
    >
      {/* Top gap indicator */}
      <div>
        {topPadPx > 0 && (
          <div
            className="w-full border-b border-dashed border-[#CBD5E1] bg-[#F8FAFC]/80 flex items-center justify-center text-[9px] font-mono text-[#94A3B8]"
            style={{ height: topPadPx }}
          >
            {entity.topMarginMm}mm gap
          </div>
        )}

        {/* Header */}
        {entity.letterheadStyle === 'preprinted' ? (
          <div className="px-5 pt-2 pb-2 flex justify-end border-b border-[#E2E8F0]">
            <span className="text-[10px] font-bold tracking-wide" style={{ color: entity.accentColor }}>
              {titleMap[kind]}
            </span>
          </div>
        ) : entity.letterheadStyle === 'modern-band' ? (
          <div className="px-4 py-3 text-white" style={{ backgroundColor: entity.accentColor }}>
            <div className={`flex ${entity.logoPosition === 'center' ? 'flex-col items-center text-center' : entity.logoPosition === 'right' ? 'flex-row-reverse items-center' : 'flex-row items-center'} gap-3`}>
              {hasLogo && (
                <div className="bg-white/95 rounded p-0.5 shrink-0 flex items-center justify-center" style={{ width: logoPx, height: logoPx }}>
                  <img src={entity.logoDataUrl} alt="" className="w-full h-full object-contain" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="font-bold leading-tight truncate" style={{ fontSize: titlePx }}>{entity.name}</div>
                {entity.tagline && <div className="text-[9px] opacity-90 mt-0.5 truncate">{entity.tagline}</div>}
                <div className="text-[8.5px] opacity-85 mt-0.5 leading-snug">{entity.address}</div>
                {(contactStr || regStr) && (
                  <div className="text-[7.5px] opacity-80 mt-0.5 leading-snug">{[contactStr, regStr].filter(Boolean).join(' | ')}</div>
                )}
              </div>
              {entity.logoPosition === 'left' && (
                <div className="text-[8.5px] font-bold tracking-wide text-right shrink-0 self-start opacity-95">
                  {titleMap[kind]}
                </div>
              )}
            </div>
          </div>
        ) : entity.letterheadStyle === 'centered' ? (
          <div>
            {entity.showTopBar && <div className="h-1.5 w-full" style={{ backgroundColor: entity.accentColor }} />}
            <div className={`px-5 pt-3.5 pb-2.5 text-center ${entity.showDivider ? 'border-b-2' : ''}`} style={entity.showDivider ? { borderColor: entity.accentColor } : undefined}>
              {hasLogo && (
                <img src={entity.logoDataUrl} alt="" className="mx-auto mb-2 object-contain" style={{ width: logoPx, height: logoPx }} />
              )}
              <div className="font-bold text-[#0F172A] leading-tight" style={{ fontSize: titlePx }}>{entity.name}</div>
              {entity.tagline && <div className="text-[9px] mt-0.5 font-medium" style={{ color: entity.accentColor }}>{entity.tagline}</div>}
              <div className="text-[8.5px] text-[#64748B] mt-0.5">{entity.address}</div>
              {contactStr && <div className="text-[8px] text-[#64748B]">{contactStr}</div>}
              {regStr && <div className="text-[7.5px] text-[#94A3B8] font-mono">{regStr}</div>}
            </div>
            <div className="px-5 pt-1.5 flex justify-end">
              <span className="text-[9px] font-bold tracking-wide" style={{ color: entity.accentColor }}>{titleMap[kind]}</span>
            </div>
          </div>
        ) : (
          <div>
            {entity.showTopBar && entity.letterheadStyle === 'classic' && (
              <div className="h-1.5 w-full" style={{ backgroundColor: entity.accentColor }} />
            )}
            <div
              className={`px-4 py-3 ${entity.showDivider ? 'border-b' : ''}`}
              style={entity.showDivider ? { borderColor: entity.letterheadStyle === 'minimal' ? entity.accentColor : '#E2E8F0' } : undefined}
            >
              <div className={`flex ${entity.logoPosition === 'center' ? 'flex-col items-center text-center' : entity.logoPosition === 'right' ? 'flex-row-reverse items-start' : 'flex-row items-start'} gap-2.5`}>
                {hasLogo && (
                  <img src={entity.logoDataUrl} alt="" className="object-contain shrink-0" style={{ width: logoPx, height: logoPx }} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#0F172A] leading-tight" style={{ fontSize: titlePx }}>{entity.name}</div>
                  {entity.tagline && <div className="text-[9px] font-medium mt-0.5" style={{ color: entity.accentColor }}>{entity.tagline}</div>}
                  <div className="text-[8.5px] text-[#64748B] mt-0.5 leading-snug">{entity.address}</div>
                  {contactStr && <div className="text-[7.8px] text-[#64748B]">{contactStr}</div>}
                  {regStr && <div className="text-[7.3px] text-[#94A3B8] font-mono">{regStr}</div>}
                </div>
                {entity.logoPosition === 'left' && (
                  <span className="text-[8.5px] font-bold tracking-wide shrink-0 text-right" style={{ color: entity.accentColor }}>
                    {titleMap[kind]}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Mock Body Content */}
        <div className="px-5 py-4 space-y-3 text-[9px] text-[#334155]">
          <div className="flex justify-between gap-4 border-b border-[#F1F5F9] pb-2">
            <div>
              <div className="font-bold text-[#0F172A]">Patient: Ramesh Kumar</div>
              <div className="text-[#64748B]">ID: SLH-2026-001 · 48 / Male</div>
            </div>
            <div className="text-right font-mono text-[#64748B]">
              <div className="text-[#0F172A] font-semibold">Ref: SAMPLE-001</div>
              <div>{new Date().toISOString().slice(0, 10)}</div>
            </div>
          </div>

          <div className="border border-[#E2E8F0] rounded overflow-hidden">
            <div className="grid grid-cols-3 px-2.5 py-1.5 text-white font-semibold text-[8.5px]" style={{ backgroundColor: entity.accentColor }}>
              <span>{kind === 'lab' ? 'Parameter' : 'Description'}</span>
              <span className="text-center">{kind === 'lab' ? 'Ref Range' : 'Details'}</span>
              <span className="text-right">{kind === 'lab' ? 'Result' : 'Amount'}</span>
            </div>
            <div className="grid grid-cols-3 px-2.5 py-1.5 border-b border-[#F1F5F9]">
              <span>{kind === 'lab' ? 'HbA1c' : kind === 'pharmacy' ? 'Metformin 500mg' : 'Diabetology Visit'}</span>
              <span className="text-center text-[#64748B]">{kind === 'lab' ? '< 5.7%' : 'Sample'}</span>
              <span className="text-right font-mono font-medium">{kind === 'lab' ? '6.8 % H' : '₹500.00'}</span>
            </div>
            <div className="grid grid-cols-3 px-2.5 py-1.5 bg-[#F8FAFC]">
              <span>{kind === 'lab' ? 'Fasting Glucose' : kind === 'pharmacy' ? 'Glimepiride 1mg' : 'Follow-up Note'}</span>
              <span className="text-center text-[#64748B]">{kind === 'lab' ? '70–100' : 'Sample'}</span>
              <span className="text-right font-mono font-medium">{kind === 'lab' ? '124 mg/dL' : '₹200.00'}</span>
            </div>
          </div>

          <div className="space-y-1 pt-2">
            <div className="h-1.5 w-3/4 bg-[#F1F5F9] rounded" />
            <div className="h-1.5 w-1/2 bg-[#F1F5F9] rounded" />
          </div>
        </div>
      </div>

      {/* Signatory & Footer */}
      <div>
        <div className="px-5 pb-2 flex justify-between items-end text-[8.5px]">
          <span className="text-[#94A3B8]">Preview only</span>
          <span className="font-bold text-[#0F172A]">{entity.signatureLabel || 'Authorized Signatory'}</span>
        </div>
        {entity.showFooter && entity.letterheadStyle !== 'preprinted' && (
          <div style={{ paddingBottom: Math.max(0, bottomPadPx - 12) }}>
            <div className="border-t border-[#E2E8F0] px-4 py-2 text-center text-[7.5px] text-[#64748B]">
              {entity.footerText}
            </div>
            <div className="h-1 w-full" style={{ backgroundColor: entity.accentColor }} />
          </div>
        )}
        {(!entity.showFooter || entity.letterheadStyle === 'preprinted') && (
          <div
            className="w-full border-t border-dashed border-[#CBD5E1] bg-[#F8FAFC]/80 flex items-center justify-center text-[9px] font-mono text-[#94A3B8]"
            style={{ height: Math.max(18, bottomPadPx) }}
          >
            {entity.bottomMarginMm}mm bottom margin
          </div>
        )}
      </div>
    </div>
  );
}
