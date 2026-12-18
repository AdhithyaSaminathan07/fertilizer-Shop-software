/**
 * Shared Asia/Kolkata rental calendar-date and duration helpers.
 * Used identically across frontend previews and backend authoritative calculations.
 */

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function getKolkataTodayYmd(referenceDate: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(referenceDate);
}

/**
 * Extracts a YYYY-MM-DD calendar date in Asia/Kolkata without UTC day-shift bugs.
 * Date-only strings ("YYYY-MM-DD") are returned directly without Date() timezone conversion.
 */
export function toKolkataYmd(dateInput?: Date | string | null): string {
  if (!dateInput) return getKolkataTodayYmd();
  if (typeof dateInput === "string") {
    const trimmed = dateInput.trim();
    if (YMD_REGEX.test(trimmed)) {
      return trimmed;
    }
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    return getKolkataTodayYmd();
  }
  return getKolkataTodayYmd(d);
}

/**
 * Parses a date-only YYYY-MM-DD or timestamp into a Date anchored to Asia/Kolkata.
 * Throws if the input is not a valid date.
 */
export function parseKolkataDateInput(dateInput?: Date | string | null): Date {
  if (!dateInput) {
    return new Date();
  }
  if (typeof dateInput === "string") {
    const trimmed = dateInput.trim();
    if (YMD_REGEX.test(trimmed)) {
      const parsed = new Date(`${trimmed}T00:00:00+05:30`);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error("Invalid date");
      }
      return parsed;
    }
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new Error("Invalid date");
  }
  return d;
}

function toKolkataUtcMidnightMs(dateInput: Date | string): number {
  const ymd = toKolkataYmd(dateInput);
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Calculates rental duration in days using Asia/Kolkata calendar dates:
 * - Same-day issue & return = 1 day
 * - Next calendar day = 1 day
 * - N calendar days later (N >= 2) = N days
 * - Rejects returnDate earlier than issueDate
 */
export function calculateRentalDays(
  issueDate: Date | string,
  returnDate: Date | string
): number {
  const issueMs = toKolkataUtcMidnightMs(issueDate);
  const returnMs = toKolkataUtcMidnightMs(returnDate);
  if (returnMs < issueMs) {
    throw new Error("Return date cannot be earlier than the issue date.");
  }
  const diffDays = Math.round((returnMs - issueMs) / 86400000);
  return Math.max(1, diffDays);
}

/**
 * Non-throwing variant for live UI previews.
 */
export function calculateRentalDaysSafe(
  issueDate: Date | string,
  returnDate: Date | string
): { valid: boolean; days: number; error?: string } {
  try {
    const days = calculateRentalDays(issueDate, returnDate);
    return { valid: true, days };
  } catch (err) {
    return {
      valid: false,
      days: 1,
      error:
        err instanceof Error
          ? err.message
          : "Return date cannot be earlier than the issue date.",
    };
  }
}

