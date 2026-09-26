import { z } from 'zod';

const nonBlankString = z.string().refine((value) => value.trim().length > 0, {
  message: 'Must not be empty',
});

function hasValidCalendarDate(year: number, month: number, day: number): boolean {
  const expected = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const date = new Date(`${expected}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === expected;
}

export function isValidDateValue(value: string): boolean {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly !== null) {
    return hasValidCalendarDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
  }

  const dateTime =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/i.exec(
      value,
    );
  if (dateTime === null) return false;

  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = dateTime;
  if (!hasValidCalendarDate(Number(year), Number(month), Number(day))) return false;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return false;
  if (offsetHour !== undefined && (Number(offsetHour) > 23 || Number(offsetMinute) > 59))
    return false;
  return Number.isFinite(new Date(value).getTime());
}

export function isValidHttpUrl(value: string): boolean {
  if (value !== value.trim()) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export const sourceEvidenceSchema = z
  .object({
    url: z.string().refine(isValidHttpUrl, { message: 'Must be a valid http or https URL' }),
    title: nonBlankString,
    retrievedAt: z
      .string()
      .refine(isValidDateValue, { message: 'Must be a valid ISO date or timestamp' }),
    excerpt: nonBlankString,
  })
  .strict();

export function isValidSourceEvidence(value: unknown): boolean {
  return sourceEvidenceSchema.safeParse(value).success;
}
