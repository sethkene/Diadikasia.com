import type { UserRole } from '../types';

export const MAX_CLINICAL_TITLE_LENGTH = 32;

export const CLINICAL_TITLE_SUGGESTIONS = [
  'Student Nurse',
  'Nursing Student',
  'Intern',
  'Medical Student',
  'Registered Nurse',
  'Midwife',
  'Resident',
] as const;

export function sanitizeClinicalTitle(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_CLINICAL_TITLE_LENGTH);
  if (cleaned.toLowerCase() === 'learner') return '';
  return cleaned;
}

export function sanitizeReelRoleLabel(rawRole: string | null | undefined): string {
  if (!rawRole) return '';
  const trimmed = rawRole.trim();
  if (!trimmed || trimmed.toLowerCase() === 'learner') return '';
  return trimmed;
}

export function resolveUserDisplayTitle(params: {
  role?: UserRole | string;
  clinicalTitle?: string | null;
  qualifications?: string | null;
}): string {
  if (params.role === 'instructor') return 'Clinical instructor';
  if (params.role === 'admin' || params.role === 'sub_admin') return 'Contributor';
  return (
    sanitizeClinicalTitle(params.clinicalTitle) ||
    sanitizeClinicalTitle(params.qualifications)
  );
}
