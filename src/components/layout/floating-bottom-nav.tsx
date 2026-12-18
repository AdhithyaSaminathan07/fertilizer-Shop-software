"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  LayoutGrid,
  Boxes,
  FolderArchive,
  Landmark,
  Truck,
  ShieldCheck,
  Settings,
  X,
} from "lucide-react";
import { NAV_ITEMS, isPathMatch } from "./sidebar";
import { cn } from "@/lib/utils";

interface MoreItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefixes: string[];
}

const dashboardNav = NAV_ITEMS.find((i) => i.href === "/")!;
const inventoryNav = NAV_ITEMS.find((i) => i.href === "/inventory")!;
const billingNav = NAV_ITEMS.find((i) => i.href === "/billing")!;
const customersNav = NAV_ITEMS.find((i) => i.href === "/customers")!;

const MORE_ITEMS: MoreItem[] = [
  {
    title: "Warehouse",
    href: NAV_ITEMS.find((i) => i.title === "Warehouse")?.href || "/warehouse",
    icon: Boxes,
    matchPrefixes: ["/warehouse"],
  },
  {
    title: "Reports",
    href: NAV_ITEMS.find((i) => i.title === "Reports")?.href || "/reports",
    icon: FolderArchive,
    matchPrefixes: ["/reports", "/records"],
  },
  {
    title: "Finance",
    href: NAV_ITEMS.find((i) => i.title === "Finance")?.href || "/cashbook",
    icon: Landmark,
    matchPrefixes: ["/cashbook", "/purchases", "/expenses"],
  },
  {
    title: "Suppliers",
    href: "/suppliers",
    icon: Truck,
    matchPrefixes: ["/suppliers"],
  },
  {
    title: "Employees",
    href: "/employees",
    icon: ShieldCheck,
    matchPrefixes: ["/employees"],
  },
  {
    title: "Settings",
    href: NAV_ITEMS.find((i) => i.title === "Settings")?.href || "/settings",
    icon: Settings,
    matchPrefixes: ["/settings"],
  },
];

export function FloatingBottomNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [keyboardVisible, setKeyboardVisible] = React.useState(false);

  // Close More sheet automatically on route navigation
  React.useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // Hide floating bar when virtual keyboard or text input is active on mobile
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const isEditableElement = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (isEditableElement(e.target)) {
        const inputType = (e.target as HTMLInputElement).type;
        if (inputType !== "checkbox" && inputType !== "radio" && inputType !== "button") {
          setKeyboardVisible(true);
        }
      }
    };

    const handleFocusOut = () => {
      window.setTimeout(() => {
        if (!isEditableElement(document.activeElement)) {
          setKeyboardVisible(false);
        }
      }, 120);
    };

    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("focusout", handleFocusOut);
    return () => {
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  // Close More sheet on Escape
  React.useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  const isDashboardActive = isPathMatch(pathname, dashboardNav.href);
  const isInventoryActive =
    isPathMatch(pathname, inventoryNav.href) || pathname.startsWith("/inventory/");
  const isBillingActive = isPathMatch(pathname, billingNav.href);
  const isCustomersActive = isPathMatch(pathname, customersNav.href);
  const isMoreActive = MORE_ITEMS.some((m) =>
    m.matchPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  );

  const DashboardIcon = dashboardNav.icon;
  const InventoryIcon = inventoryNav.icon;
  const BillingIcon = billingNav.icon;
  const CustomersIcon = customersNav.icon;

  return (
    <>
      {/* More Bottom Sheet */}
      <AnimatePresence>
        {moreOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMoreOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              role="dialog"
              aria-modal="true"
              aria-label="More navigation options"
              className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-[540px] md:max-w-[580px] max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white border-t border-slate-200 shadow-2xl px-4 sm:px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" />
              <div className="flex items-center justify-between px-1 pb-3 border-b border-slate-100">
                <span className="text-sm font-bold text-slate-900">More Modules</span>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close more menu"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-3">
                {MORE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = item.matchPrefixes.some(
                    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
                  );
                  return (
                    <Link
                      key={item.title}
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className={cn(
                        "flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 min-h-[76px] sm:min-h-[84px] text-center transition-all active:scale-95",
                        active
                          ? "border-[#176B3A]/30 bg-[#EAF5EE] text-[#176B3A]"
                          : "border-slate-200/80 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl",
                          active ? "bg-[#176B3A] text-white" : "bg-white text-slate-600 shadow-2xs"
                        )}
                      >
                        <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                      </div>
                      <span className="text-xs sm:text-[13px] font-semibold leading-tight">
                        {item.title}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Bottom Pill Navigation (Mobile & Tablet only) */}
      <nav
        aria-label="Mobile bottom navigation"
        className={cn(
          "kasi-bottom-nav fixed inset-x-0 bottom-0 z-30 lg:hidden pointer-events-none px-3 sm:px-6 md:px-8 pb-[calc(env(safe-area-inset-bottom,0px)+10px)] md:pb-[calc(env(safe-area-inset-bottom,0px)+14px)] transition-all duration-200",
          keyboardVisible ? "translate-y-8 opacity-0" : "translate-y-0 opacity-100"
        )}
      >
        <div
          className={cn(
            "kasi-bottom-nav-pill mx-auto w-full max-w-[420px] sm:max-w-[480px] md:max-w-[560px] rounded-[24px] sm:rounded-[28px] md:rounded-[30px] bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_10px_30px_-8px_rgba(15,23,42,0.16)] px-1 sm:px-2.5 md:px-4 py-1.5 sm:py-2",
            keyboardVisible ? "pointer-events-none" : "pointer-events-auto"
          )}
        >
          <div className="grid grid-cols-5 items-end gap-0.5 sm:gap-1 md:gap-2">
            {/* 1. Dashboard */}
            <NavTabItem
              href={dashboardNav.href}
              label="Dashboard"
              active={isDashboardActive}
              icon={<DashboardIcon className="kasi-bottom-nav-icon h-[18px] w-[18px] sm:h-5 sm:w-5" />}
            />

            {/* 2. Inventory */}
            <NavTabItem
              href={inventoryNav.href}
              label="Inventory"
              active={isInventoryActive}
              icon={<InventoryIcon className="kasi-bottom-nav-icon h-[18px] w-[18px] sm:h-5 sm:w-5" />}
            />

            {/* 3. Billing (Elevated Circular Centre Action) */}
            <Link
              href={billingNav.href}
              className="kasi-bottom-nav-center-wrap group flex flex-col items-center justify-end pb-1.5 focus-visible:outline-none"
              aria-label="Billing"
            >
              <span
                className={cn(
                  "kasi-bottom-nav-center-btn flex h-12 w-12 -mt-5 sm:h-14 sm:w-14 sm:-mt-6 md:h-[60px] md:w-[60px] md:-mt-7 items-center justify-center rounded-full bg-gradient-to-br from-[#176B3A] to-[#2E9D59] text-white ring-4 ring-[#F7F9F6] shadow-lg shadow-[#176B3A]/30 transition-transform duration-150 group-active:scale-95",
                  isBillingActive && "ring-[#EAF5EE] shadow-[#176B3A]/40"
                )}
              >
                <BillingIcon className="kasi-bottom-nav-center-icon h-5 w-5 sm:h-6 sm:w-6" />
              </span>
              <span
                className={cn(
                  "kasi-bottom-nav-center-label mt-1 text-[10px] sm:text-[11px] md:text-xs leading-none tracking-tight whitespace-nowrap",
                  isBillingActive ? "font-bold text-[#176B3A]" : "font-semibold text-slate-600"
                )}
              >
                Billing
              </span>
              <span
                className={cn(
                  "mt-0.5 h-1 w-4 rounded-full transition-opacity",
                  isBillingActive ? "bg-[#176B3A] opacity-100" : "opacity-0"
                )}
              />
            </Link>

            {/* 4. Customers */}
            <NavTabItem
              href={customersNav.href}
              label="Customers"
              active={isCustomersActive}
              icon={<CustomersIcon className="kasi-bottom-nav-icon h-[18px] w-[18px] sm:h-5 sm:w-5" />}
            />

            {/* 5. More */}
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className={cn(
                "kasi-bottom-nav-item relative flex flex-col items-center justify-end gap-1 rounded-2xl px-0.5 py-1.5 min-h-[48px] sm:min-h-[52px] transition-colors focus-visible:outline-none",
                isMoreActive || moreOpen
                  ? "text-[#176B3A]"
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              <LayoutGrid className="kasi-bottom-nav-icon h-[18px] w-[18px] sm:h-5 sm:w-5" />
              <span
                className={cn(
                  "text-[10px] sm:text-[11px] md:text-xs leading-none tracking-tight whitespace-nowrap",
                  isMoreActive || moreOpen ? "font-bold" : "font-medium"
                )}
              >
                More
              </span>
              <span
                className={cn(
                  "h-1 w-4 rounded-full transition-opacity",
                  isMoreActive || moreOpen ? "bg-[#176B3A] opacity-100" : "opacity-0"
                )}
              />
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}

function NavTabItem({
  href,
  label,
  active,
  icon,
}: {
  href: string;
  label: string;
  active: boolean;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "kasi-bottom-nav-item relative flex flex-col items-center justify-end gap-1 rounded-2xl px-0.5 py-1.5 min-h-[48px] sm:min-h-[52px] transition-colors focus-visible:outline-none",
        active ? "text-[#176B3A]" : "text-slate-500 hover:text-slate-800"
      )}
    >
      {icon}
      <span
        className={cn(
          "text-[10px] sm:text-[11px] md:text-xs leading-none tracking-tight whitespace-nowrap",
          active ? "font-bold" : "font-medium"
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "h-1 w-4 rounded-full transition-opacity",
          active ? "bg-[#176B3A] opacity-100" : "opacity-0"
        )}
      />
    </Link>
  );
}

