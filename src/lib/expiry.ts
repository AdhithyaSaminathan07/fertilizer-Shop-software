/**
 * Consistent date-only expiry helpers across Billing, Inventory, Warehouse, and Returns.
 * A batch with an expiryDate remains valid through the end of that calendar day.
 */
export function getStartOfToday(referenceDate: Date = new Date()): Date {
  return new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
}

export function isBatchExpired(
  expiryDate?: Date | string | null,
  status?: string,
  referenceDate: Date = new Date()
): boolean {
  if (status === "EXPIRED") return true;
  if (!expiryDate) return false;
  const d = new Date(expiryDate);
  if (isNaN(d.getTime())) return false;
  const expDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return expDay < getStartOfToday(referenceDate);
}

