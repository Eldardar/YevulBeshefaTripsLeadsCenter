import { israelParts } from "./time";

export function ageFromBirthYear(birthYear: number | null | undefined, now = new Date()): number | null {
  if (!birthYear) return null;
  return israelParts(now).year - birthYear;
}

// Automatic age group from birth year (overridable manually for family / bar-mitzva groups).
// The spec's ranges overlap (20-50, 40-70) so the cut-off between them is 45.
export function ageGroupFromBirthYear(birthYear: number | null | undefined, now = new Date()): string {
  const age = ageFromBirthYear(birthYear, now);
  if (age == null || age < 18) return "UNSET";
  if (age <= 45) return "YOUNG";
  if (age < 70) return "ADULT";
  return "SENIOR";
}
