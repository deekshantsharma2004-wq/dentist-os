import React from 'react';
import { AlertTriangle } from 'lucide-react';

// Red banner shown wherever a patient is selected. Advisory only — the
// treating dentist always decides. Empty allergy = no banner (never invent).
export default function AllergyBanner({ patient }) {
  if (!patient) return null;
  const allergies = String(patient.allergies || '').trim();
  const history = String(patient.medicalHistory || '').trim();
  if (!allergies && !history) return null;
  return (
    <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          {allergies && <p><strong>Allergy:</strong> {allergies}</p>}
          {history && <p><strong>Medical history:</strong> {history}</p>}
          <p className="mt-1 text-xs text-red-700">Check before prescribing or starting any procedure.</p>
        </div>
      </div>
    </div>
  );
}

// Simple advisory check: does the medicine text mention a recorded allergy word?
export function allergyConflict(patient, medicinesText) {
  const a = String(patient?.allergies || '').toLowerCase().trim();
  const m = String(medicinesText || '').toLowerCase();
  if (!a || !m) return null;
  const words = a.split(/[,;/]/).map((w) => w.trim()).filter((w) => w.length > 3);
  const hit = words.find((w) => m.includes(w));
  return hit || null;
}
