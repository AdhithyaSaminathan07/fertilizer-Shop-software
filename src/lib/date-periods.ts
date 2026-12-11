export type DatePeriodPreset = "ALL" | "TODAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";

export function getKolkataTodayYmd(referenceDate: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(referenceDate);
}

export function getKolkataThisWeekRangeYmd(referenceDate: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const todayYmd = getKolkataTodayYmd(referenceDate);
  const [y, m, d] = todayYmd.split("-").map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const mondayOffset = (utcDate.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(y, m - 1, d - mondayOffset));
  const sunday = new Date(Date.UTC(y, m - 1, d - mondayOffset + 6));
  return {
    startDate: monday.toISOString().slice(0, 10),
    endDate: sunday.toISOString().slice(0, 10),
  };
}

export function getKolkataThisMonthRangeYmd(referenceDate: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const todayYmd = getKolkataTodayYmd(referenceDate);
  const [y, m] = todayYmd.split("-").map(Number);
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const lastDay = new Date(Date.UTC(y, m, 0));
  return {
    startDate: firstDay.toISOString().slice(0, 10),
    endDate: lastDay.toISOString().slice(0, 10),
  };
}

export function formatDDMMYYYY(ymd: string | undefined | null): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "-";
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

export function ymdToLocalDate(ymd: string): Date | undefined {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return undefined;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function localDateToYmd(date: Date | undefined): string {
  if (!date) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

