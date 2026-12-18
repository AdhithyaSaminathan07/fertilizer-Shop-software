"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Boxes,
  Users,
  Receipt,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  Building2,
  Package,
  Landmark,
  FolderArchive,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export interface NavSubItem {
  title: string;
  href: string;
}

export interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  badgeVariant?: "agri" | "warning" | "neutral";
  children?: NavSubItem[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    title: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    title: "Inventory",
    href: "/inventory",
    icon: Package,
  },
  {
    title: "Warehouse",
    href: "/warehouse",
    icon: Boxes,
    children: [
      { title: "Warehouse Dashboard", href: "/warehouse" },
      { title: "Warehouse Locations", href: "/warehouse/locations" },
      { title: "Warehouse Stock", href: "/warehouse/stock" },
      { title: "Goods Inward", href: "/warehouse/inward" },
      { title: "Stock Transfers", href: "/warehouse/transfers" },
      { title: "Warehouse Stock Audit", href: "/warehouse/audit" },
      { title: "Batches & Expiry", href: "/warehouse/expiry" },
      { title: "Movement History", href: "/warehouse/movements" },
    ],
  },
  {
    title: "Billing & Invoicing",
    href: "/billing",
    icon: Receipt,
  },
  {
    title: "Customers",
    href: "/customers",
    icon: Users,
  },
  {
    title: "Equipment Rental",
    href: "/rentals",
    icon: Wrench,
  },
  {
    title: "Reports",
    href: "/reports",
    icon: FolderArchive,
    children: [
      { title: "Day-wise Bills", href: "/reports/daily-bills" },
      { title: "Purchase Reports", href: "/reports/purchases" },
      { title: "Sales Reports", href: "/reports/sales" },
      { title: "Inventory Reports", href: "/reports/inventory" },
      { title: "Warehouse Reports", href: "/reports/warehouse" },
      { title: "Supplier Reports", href: "/reports/suppliers" },
      { title: "Customer / Khata Reports", href: "/reports/customers" },
      { title: "Expense Reports", href: "/reports/expenses" },
      { title: "Cashbook Reports", href: "/reports/cashbook" },
      { title: "Stock Movement Reports", href: "/reports/movements" },
    ],
  },
  {
    title: "Finance",
    href: "/cashbook",
    icon: Landmark,
    children: [
      { title: "Purchase Register", href: "/purchases" },
      { title: "Supplier Management", href: "/suppliers" },
      { title: "Cashbook", href: "/cashbook" },
      { title: "Expenses", href: "/expenses" },
      { title: "Financial Reports", href: "/cashbook/reports" },
    ],
  },
  {
    title: "Settings",
    href: "/settings",
    icon: Settings,
    children: [
      { title: "Shop Settings", href: "/settings" },
      { title: "Employee Management", href: "/employees" },
      { title: "Access Management", href: "/employees?tab=roles" },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  className?: string;
}

export function isPathMatch(pathname: string, href: string): boolean {
  const baseHref = href.split("?")[0];
  if (href.includes("?")) return false;
  if (baseHref === "/") return pathname === "/";
  if (pathname === baseHref) return true;
  // Avoid /cashbook matching /cashbook/reports as exact child highlight
  if (baseHref === "/cashbook" && pathname.startsWith("/cashbook/reports")) return false;
  if (baseHref === "/inventory" && pathname.startsWith("/inventory/")) return false;
  return pathname.startsWith(baseHref + "/");
}

export function Sidebar({ collapsed, onToggleCollapse, className }: SidebarProps) {
  const pathname = usePathname();
  const [expandedGroups, setExpandedGroups] = React.useState<Record<string, boolean>>({});

  const isGroupExpanded = (item: NavItem): boolean => {
    if (expandedGroups[item.title] !== undefined) {
      return expandedGroups[item.title];
    }
    if (item.children) {
      return item.children.some((c) => isPathMatch(pathname, c.href)) || isPathMatch(pathname, item.href);
    }
    return false;
  };

  const toggleGroup = (item: NavItem) => {
    const currentlyExpanded = isGroupExpanded(item);
    setExpandedGroups((prev) => ({ ...prev, [item.title]: !currentlyExpanded }));
  };

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 76 : 260 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className={cn(
        "relative flex h-full flex-col border-r border-slate-200/80 bg-white select-none z-30",
        className
      )}
    >
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between px-4 border-b border-slate-100">
        <Link
          href="/"
          className="flex items-center gap-3 overflow-hidden text-left focus-visible:outline-none"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-emerald-200/80 p-0.5 shadow-xs overflow-hidden">
            <img
              src="/assets/icon-192.png"
              alt="KASI Agri Agencies"
              className="h-full w-full object-contain"
            />
          </div>
          <AnimatePresence>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.15 }}
                className="flex flex-col whitespace-nowrap overflow-hidden"
              >
                <span className="text-sm font-bold tracking-tight text-slate-900 leading-tight">
                  KASI Agri Agencies
                </span>
                <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                  <span className="text-[#176B3A] font-semibold">Prop.</span> R. Balamurugan
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </Link>
      </div>

      {/* Agency Sub-info badge */}
      <AnimatePresence>
        {!collapsed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="px-4 py-2 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-600"
          >
            <div className="flex items-center gap-1.5 truncate">
              <Building2 className="h-3 w-3 text-[#176B3A] shrink-0" />
              <span className="truncate font-medium">Fertilizers • Seeds • Pesticides</span>
            </div>
            <span className="text-[10px] text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded font-mono font-medium shrink-0">
              Active
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation Items */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1 overscroll-contain">
        <div
          className={cn(
            "px-3 pb-2 text-[11px] font-semibold tracking-wider uppercase text-slate-400",
            collapsed && "text-center"
          )}
        >
          {collapsed ? "•••" : "Menu"}
        </div>

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const hasChildren = Boolean(item.children && item.children.length > 0);
          const childActive = hasChildren
            ? item.children!.some((c) => isPathMatch(pathname, c.href))
            : false;
          const isActive = hasChildren
            ? childActive || isPathMatch(pathname, item.href)
            : isPathMatch(pathname, item.href);
          const expanded = hasChildren && !collapsed && isGroupExpanded(item);

          if (hasChildren && !collapsed) {
            return (
              <div key={item.title} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(item)}
                  className={cn(
                    "group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B3A]",
                    isActive
                      ? "bg-[#EAF5EE] text-[#176B3A] shadow-xs font-semibold"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  )}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#176B3A]" />
                  )}
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-colors",
                      isActive ? "text-[#176B3A]" : "text-slate-400 group-hover:text-slate-700"
                    )}
                  />
                  <span className="flex-1 text-left truncate">{item.title}</span>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 text-slate-400 transition-transform duration-150",
                      expanded && "rotate-180 text-[#176B3A]"
                    )}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.15 }}
                      className="overflow-hidden pl-7 pr-1 space-y-0.5"
                    >
                      {item.children!.map((sub) => {
                        const subActive = isPathMatch(pathname, sub.href);
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            className={cn(
                              "block rounded-md px-2.5 py-1.5 text-[11.5px] transition-colors",
                              subActive
                                ? "bg-emerald-50 text-[#176B3A] font-semibold border-l-2 border-[#176B3A]"
                                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                            )}
                          >
                            {sub.title}
                          </Link>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.title : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B3A]",
                isActive
                  ? "bg-[#EAF5EE] text-[#176B3A] shadow-xs font-semibold"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              {isActive && (
                <motion.div
                  layoutId="activeNavIndicator"
                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#176B3A]"
                />
              )}

              <Icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  isActive ? "text-[#176B3A]" : "text-slate-400 group-hover:text-slate-700"
                )}
              />

              {!collapsed && (
                <div className="flex flex-1 items-center justify-between overflow-hidden">
                  <span className="truncate">{item.title}</span>
                  {item.badge && (
                    <Badge
                      variant={item.badgeVariant || "agri"}
                      size="sm"
                      className="ml-auto text-[10px]"
                    >
                      {item.badge}
                    </Badge>
                  )}
                </div>
              )}
            </Link>
          );
        })}
      </div>

      {/* Footer / Collapse Toggle */}
      <div className="shrink-0 border-t border-slate-100 p-3 bg-white">
        {!collapsed && (
          <div className="mb-3 rounded-lg bg-emerald-50/60 p-2.5 text-[11px] text-emerald-900 border border-emerald-100/60">
            <div className="flex items-center gap-1.5 font-semibold text-[#176B3A]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>TN Agri Licence Verified</span>
            </div>
            <p className="mt-0.5 text-[10px] text-emerald-700">
              KASI-AGRI-2026-GSTN33
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          className={cn(
            "flex w-full items-center gap-2 rounded-lg p-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
            collapsed ? "justify-center" : "justify-between"
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {!collapsed && <span>Collapse Sidebar</span>}
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
    </motion.aside>
  );
}
