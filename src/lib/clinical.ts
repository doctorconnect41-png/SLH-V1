import type { LabParameter } from './types';

// Common clinical allergy cross-reactivity groups for real-time prescribing safety checks.
const ALLERGY_GROUPS: { trigger: string[]; drugs: string[]; label: string }[] = [
  {
    trigger: ['penicillin', 'beta-lactam', 'amoxicillin', 'ampicillin'],
    drugs: ['amoxicillin', 'augmentin', 'ampicillin', 'cloxacillin', 'piperacillin', 'penicillin'],
    label: 'Beta-lactam / Penicillin cross-reactivity',
  },
  {
    trigger: ['sulfa', 'sulfonamide', 'cotrimoxazole'],
    drugs: ['sulfamethoxazole', 'cotrimoxazole', 'bactrim', 'sulfadiazine', 'celecoxib', 'furosemide'],
    label: 'Sulfonamide cross-reactivity',
  },
  {
    trigger: ['aspirin', 'nsaid', 'salicylate', 'ibuprofen'],
    drugs: ['aspirin', 'ecosprin', 'ibuprofen', 'diclofenac', 'naproxen', 'ketorolac', 'mefenamic'],
    label: 'NSAID / Aspirin sensitivity',
  },
  {
    trigger: ['cephalosporin', 'ceftriaxone', 'cefixime'],
    drugs: ['ceftriaxone', 'cefixime', 'cefuroxime', 'cephalexin', 'cefotaxime'],
    label: 'Cephalosporin sensitivity',
  },
  {
    trigger: ['statin', 'atorvastatin'],
    drugs: ['atorvastatin', 'rosuvastatin', 'simvastatin', 'pravastatin'],
    label: 'Statin intolerance / allergy',
  },
];

export interface AllergyWarning {
  medicine: string;
  allergen: string;
  reason: string;
}

export function checkAllergyConflicts(
  allergiesText: string | undefined,
  medicineNames: string[]
): AllergyWarning[] {
  if (!allergiesText) return [];
  const cleanAllergy = allergiesText.trim().toLowerCase();
  if (!cleanAllergy || cleanAllergy === 'none' || cleanAllergy === 'no known allergies' || cleanAllergy === 'nkda') {
    return [];
  }

  const tokens = cleanAllergy
    .split(/[,;/\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);

  const warnings: AllergyWarning[] = [];
  for (const rawMed of medicineNames) {
    const med = rawMed.trim().toLowerCase();
    if (!med) continue;
    let matched = false;

    for (const grp of ALLERGY_GROUPS) {
      const hasTrigger = grp.trigger.some((tr) => cleanAllergy.includes(tr));
      const hasDrug = grp.drugs.some((dr) => med.includes(dr));
      if (hasTrigger && hasDrug) {
        warnings.push({
          medicine: rawMed,
          allergen: allergiesText,
          reason: grp.label,
        });
        matched = true;
        break;
      }
    }

    if (!matched) {
      for (const tok of tokens) {
        if (med.includes(tok)) {
          warnings.push({
            medicine: rawMed,
            allergen: tok,
            reason: 'Direct drug-name match with documented allergy',
          });
          break;
        }
      }
    }
  }
  return warnings;
}

// Parse reference ranges like "13.0 - 17.0", "< 200", "> 40", "<= 150", ">= 60".
export function evaluateLabFlag(
  rawValue: string | undefined,
  refRange: string | undefined
): LabParameter['flag'] {
  if (!rawValue || !refRange) return 'Normal';
  const val = parseFloat(rawValue.replace(/,/g, '').trim());
  if (Number.isNaN(val)) {
    const s = rawValue.trim().toLowerCase();
    if (s === 'positive' || s === 'reactive' || s === 'abnormal') return 'Abnormal';
    return 'Normal';
  }

  const range = refRange.replace(/,/g, '').trim();
  const ltMatch = range.match(/^<=?\s*([\d.]+)$/);
  if (ltMatch) {
    const upper = parseFloat(ltMatch[1]);
    if (val > upper * 1.3) return 'Critical';
    if (val > upper) return 'High';
    return 'Normal';
  }

  const gtMatch = range.match(/^>=?\s*([\d.]+)$/);
  if (gtMatch) {
    const lower = parseFloat(gtMatch[1]);
    if (val < lower * 0.7) return 'Critical';
    if (val < lower) return 'Low';
    return 'Normal';
  }

  const bandMatch = range.match(/([\d.]+)\s*[-–to]+\s*([\d.]+)/i);
  if (bandMatch) {
    const min = parseFloat(bandMatch[1]);
    const max = parseFloat(bandMatch[2]);
    if (val < min * 0.75 || val > max * 1.3) return 'Critical';
    if (val < min) return 'Low';
    if (val > max) return 'High';
    return 'Normal';
  }

  return 'Normal';
}
