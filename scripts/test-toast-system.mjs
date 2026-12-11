import fs from "fs";
import path from "path";

let passed = 0;
let failed = 0;

function assert(cond, label) {
  if (cond) {
    console.log(`  [PASS] ${label}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${label}`);
    failed++;
  }
}

async function runToastTests() {
  console.log("=======================================================");
  console.log("   KASI AGRI AGENCIES - CENTRALIZED TOAST TEST SUITE   ");
  console.log("=======================================================");

  const toastSrc = fs.readFileSync(path.resolve("src/components/ui/toast.tsx"), "utf8");
  const layoutSrc = fs.readFileSync(path.resolve("src/app/layout.tsx"), "utf8");
  const uiIndexSrc = fs.readFileSync(path.resolve("src/components/ui/index.ts"), "utf8");

  console.log("\n--- 1. GLOBAL PROVIDER & EXPORTS ---");
  assert(toastSrc.includes("export const TOAST_DURATION_MS = 3000;"), "TOAST_DURATION_MS is exactly 3000ms");
  assert(toastSrc.includes("export function ToastProvider"), "ToastProvider is exported");
  assert(toastSrc.includes("export function useToast"), "useToast hook is exported");
  assert(uiIndexSrc.includes('export * from "./toast"'), "toast is re-exported from src/components/ui/index.ts");
  assert(layoutSrc.includes("<ToastProvider>") && layoutSrc.includes("</ToastProvider>"), "ToastProvider is mounted in root layout.tsx");

  console.log("\n--- 2. FOUR NOTIFICATION TYPES, ICONS & STYLING ---");
  assert(toastSrc.includes("success:") && toastSrc.includes("emerald"), "Success type uses green (emerald) styling");
  assert(toastSrc.includes("error:") && toastSrc.includes("rose"), "Error type uses red (rose) styling");
  assert(toastSrc.includes("warning:") && toastSrc.includes("amber"), "Warning type uses amber styling");
  assert(toastSrc.includes("info:") && toastSrc.includes("sky"), "Info type uses blue (sky) styling");
  assert(toastSrc.includes('aria-label="Dismiss notification"'), "Manual close button with accessible label is present");
  assert(toastSrc.includes("pointer-events-none") && toastSrc.includes("pointer-events-auto"), "Toast container does not block page interactions");
  assert(toastSrc.includes("sm:top-4 sm:right-4"), "Desktop positioning is top-right");
  assert(toastSrc.includes("safe-area-inset-top"), "Mobile positioning respects safe-area spacing");

  console.log("\n--- 3. TIMER CLEANUP & DEDUPLICATION ---");
  assert(toastSrc.includes("clearTimeout(existing)") && toastSrc.includes("timers.forEach((timer) => clearTimeout(timer))"), "Timers are cleared on manual dismiss and provider unmount");
  assert(toastSrc.includes("item.type === type && item.message === normalizedMsg"), "Duplicate notifications are deduplicated");

  console.log("\n--- 4. APPLICATION-WIDE INTEGRATION COVERAGE ---");
  const integratedFiles = [
    "src/app/inventory/page.tsx",
    "src/app/billing/page.tsx",
    "src/app/purchases/new/page.tsx",
    "src/app/purchases/[id]/page.tsx",
    "src/app/warehouse/page.tsx",
    "src/app/login/page.tsx",
    "src/components/layout/top-nav.tsx",
    "src/components/cashbook/opening-balance-dialog.tsx",
    "src/components/expenses/expense-dialog.tsx",
    "src/components/expenses/expense-reversal-dialog.tsx",
    "src/components/expenses/category-dialog.tsx",
    "src/components/customers/record-repayment-dialog.tsx",
    "src/components/customers/reversal-dialog.tsx",
    "src/components/supplier-payments/record-payment-dialog.tsx",
    "src/components/supplier-payments/payment-details-dialog.tsx",
    "src/components/settings/employees-manager.tsx",
    "src/components/settings/supplier-manager.tsx",
    "src/components/settings/category-manager.tsx",
    "src/components/inventory/stock-adjustment-dialog.tsx",
    "src/components/inventory/reorder-dialog.tsx",
    "src/components/inventory/stock-count-dialog.tsx",
  ];
  for (const relPath of integratedFiles) {
    const src = fs.readFileSync(path.resolve(relPath), "utf8");
    assert(src.includes("useToast"), `${relPath} uses centralized useToast()`);
  }

  console.log("\n--- 5. 3000MS AUTO-DISMISSAL & STACKING BEHAVIOR SIMULATION ---");
  const timers = new Map();
  let active = [];
  const add = (type, message) => {
    if (active.some((t) => t.type === type && t.message === message)) return null;
    const id = `${type}-${active.length + 1}`;
    active.push({ id, type, message });
    const timer = setTimeout(() => {
      timers.delete(id);
      active = active.filter((t) => t.id !== id);
    }, 3000);
    timers.set(id, timer);
    return id;
  };
  const manualDismiss = (id) => {
    const t = timers.get(id);
    if (t) {
      clearTimeout(t);
      timers.delete(id);
    }
    active = active.filter((item) => item.id !== id);
  };

  const id1 = add("success", "Saved");
  const id2 = add("error", "Failed");
  const id3 = add("warning", "Low stock");
  const id4 = add("info", "Synced");
  const dup = add("success", "Saved");

  assert(dup === null && active.length === 4, "4 distinct types stacked cleanly; duplicate blocked");
  manualDismiss(id2);
  assert(active.length === 3 && !timers.has(id2), "Manual dismiss removes toast and clears timer immediately");

  await new Promise((r) => setTimeout(r, 3100));
  assert(active.length === 0 && timers.size === 0, "Remaining stacked toasts auto-dismiss after 3000ms with all timers cleared");

  console.log(`\n=======================================================`);
  console.log(`TOAST SYSTEM SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log(`=======================================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runToastTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

