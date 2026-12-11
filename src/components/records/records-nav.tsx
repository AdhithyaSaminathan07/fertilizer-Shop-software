"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Receipt,
  ClipboardList,
  IndianRupee,
  Truck,
  WalletCards,
  Package,
  Warehouse,
  Landmark,
  History,
} from "lucide-react";
import { cn } from "@/lib/utils";

const REPORTS_TABS = [
  { label: "Day-wise Bills", href: "/reports/daily-bills", icon: Receipt },
  { label: "Purchase Reports", href: "/reports/purchases", alias: "/records/purchases", icon: ClipboardList },
  { label: "Sales Reports", href: "/reports/sales", alias: "/records/sales", icon: Receipt },
  { label: "Inventory Reports", href: "/reports/inventory", icon: Package },
  { label: "Warehouse Reports", href: "/reports/warehouse", icon: Warehouse },
  { label: "Supplier Reports", href: "/reports/suppliers", alias: "/records/supplier-payments", icon: Truck },
  { label: "Customer / Khata", href: "/reports/customers", alias: "/records/customer-payments", icon: IndianRupee },
  { label: "Expense Reports", href: "/reports/expenses", alias: "/records/expenses", icon: WalletCards },
  { label: "Cashbook Reports", href: "/reports/cashbook", icon: Landmark },
  { label: "Stock Movements", href: "/reports/movements", alias: "/records/movements", icon: History },
];

export function RecordsNav() {
  const pathname = usePathname();

  return (
    <div className="flex border-b border-slate-200 overflow-x-auto no-scrollbar gap-1 mb-6">
      {REPORTS_TABS.map((tab) => {
        const Icon = tab.icon;
        const active = pathname === tab.href || (tab.alias ? pathname === tab.alias : false);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors",
              active
                ? "border-[#176B3A] text-[#176B3A]"
                : "border-transparent text-slate-500 hover:text-slate-900"
            )}
          >
            <Icon className={cn("h-3.5 w-3.5", active ? "text-[#176B3A]" : "text-slate-400")} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

