"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  TrendingUp,
  Package,
  AlertTriangle,
  RefreshCw,
  ArrowRight,
  Home,
  Receipt,
  Calendar,
  Wrench,
  RotateCcw,
  IndianRupee,
  Clock,
  FileText,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { getKolkataTodayYmd, formatDDMMYYYY } from "@/lib/date-periods";

type UrlPeriod = "today" | "week" | "month" | "custom";

interface UnitStock {
  unit: string;
  totalQuantity: number;
  productCount: number;
}

interface RecentProductBill {
  _id: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  isWalkIn: boolean;
  grandTotal: number;
  outstandingAmount: number;
}

interface RecentRentalItem {
  _id: string;
  rentalNumber: string;
  customerName: string;
  status: "ACTIVE" | "RETURNED";
  itemCount: number;
  amount: number;
  timestamp: string;
}

interface DashboardPayload {
  business: {
    shopName: string;
    financialYear: string;
  };
  permissions: {
    sales: boolean;
    inventory: boolean;
    rentals: boolean;
    customers: boolean;
    cashbook: boolean;
  };
  dateRange: {
    period: string;
    startDate: string;
    endDate: string;
  };
  unifiedKpis: {
    salesAmount: number | null;
    salesBills: number | null;
    rentalCharges: number | null;
    rentalsIssued: number | null;
    rentalReturns: number | null;
    amountCollected: number | null;
    salesOutstanding: number | null;
    rentalOutstanding: number | null;
    retailStockByUnit: UnitStock[] | null;
    retailActiveProducts: number | null;
    activeRentals: number | null;
  };
  recentProductBills: RecentProductBill[];
  recentRentalActivity: RecentRentalItem[];
}

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidYmd(val: string | null): val is string {
  if (!val || !YMD_REGEX.test(val)) return false;
  const [y, m, d] = val.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseUrlPeriod(searchParams: ReturnType<typeof useSearchParams>): {
  period: UrlPeriod;
  from: string;
  to: string;
} {
  const raw = (searchParams.get("period") || "today").toLowerCase();
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");

  if (
    raw === "custom" &&
    isValidYmd(fromParam) &&
    isValidYmd(toParam) &&
    fromParam <= toParam
  ) {
    return { period: "custom", from: fromParam, to: toParam };
  }
  if (raw === "week") {
    return { period: "week", from: "", to: "" };
  }
  if (raw === "month") {
    return { period: "month", from: "", to: "" };
  }
  return { period: "today", from: "", to: "" };
}

function formatInr(amount: number | null | undefined, compact = false): string {
  const num = Number(amount || 0);
  if (compact) {
    return `₹${num.toLocaleString("en-IN", {
      maximumFractionDigits: 0,
    })}`;
  }
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTimeIst(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function getPaymentStatus(bill: RecentProductBill): {
  label: "Paid" | "Partially Paid" | "Credit";
  variant: "success" | "warning" | "danger";
} {
  const outstanding = Number(bill.outstandingAmount || 0);
  const total = Number(bill.grandTotal || 0);
  if (outstanding <= 0.009) {
    return { label: "Paid", variant: "success" };
  }
  if (outstanding < total) {
    return { label: "Partially Paid", variant: "warning" };
  }
  return { label: "Credit", variant: "danger" };
}

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const todayYmd = useMemo(() => getKolkataTodayYmd(), []);

  const activeFilter = useMemo(() => parseUrlPeriod(searchParams), [searchParams]);

  const [customEditorOpen, setCustomEditorOpen] = useState<boolean>(false);
  const [draftFrom, setDraftFrom] = useState<string>(activeFilter.from || todayYmd);
  const [draftTo, setDraftTo] = useState<string>(activeFilter.to || todayYmd);
  const [customError, setCustomError] = useState<string>("");

  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeFilter.period === "custom") {
      setDraftFrom(activeFilter.from);
      setDraftTo(activeFilter.to);
    }
  }, [activeFilter]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiPeriod =
        activeFilter.period === "week"
          ? "THIS_WEEK"
          : activeFilter.period === "month"
          ? "THIS_MONTH"
          : activeFilter.period === "custom"
          ? "CUSTOM"
          : "TODAY";

      const params = new URLSearchParams({ period: apiPeriod });
      if (activeFilter.period === "custom") {
        params.set("fromDate", activeFilter.from);
        params.set("toDate", activeFilter.to);
      }

      const res = await fetch(`/api/dashboard?${params.toString()}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load dashboard data");
      }
      setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [activeFilter]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSelectPeriod = (next: UrlPeriod) => {
    if (next === "custom") {
      setCustomError("");
      setDraftFrom(activeFilter.from || data?.dateRange?.startDate || todayYmd);
      setDraftTo(activeFilter.to || data?.dateRange?.endDate || todayYmd);
      setCustomEditorOpen((prev) => !prev);
      return;
    }
    setCustomEditorOpen(false);
    setCustomError("");
    router.push(`/?period=${next}`, { scroll: false });
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidYmd(draftFrom) || !isValidYmd(draftTo)) {
      setCustomError("Please select valid From and To dates.");
      return;
    }
    if (draftTo < draftFrom) {
      setCustomError("End date cannot be earlier than start date.");
      return;
    }
    setCustomError("");
    setCustomEditorOpen(false);
    router.push(`/?period=custom&from=${draftFrom}&to=${draftTo}`, {
      scroll: false,
    });
  };

  const kpis = data?.unifiedKpis;
  const nonZeroUnits = (kpis?.retailStockByUnit || []).filter(
    (u) => u.totalQuantity > 0
  );

  const hasAnyCard = Boolean(
    kpis &&
      (kpis.salesAmount !== null ||
        kpis.rentalCharges !== null ||
        kpis.retailStockByUnit !== null ||
        kpis.activeRentals !== null)
  );

  const selectedRangeText =
    activeFilter.period === "custom"
      ? `${formatDDMMYYYY(activeFilter.from)} – ${formatDDMMYYYY(activeFilter.to)}`
      : data?.dateRange
      ? data.dateRange.startDate === data.dateRange.endDate
        ? formatDDMMYYYY(data.dateRange.startDate)
        : `${formatDDMMYYYY(data.dateRange.startDate)} – ${formatDDMMYYYY(data.dateRange.endDate)}`
      : "";

  return (
    <div className="space-y-3.5 pb-4 min-w-0">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs text-slate-500"
      >
        <Link
          href="/"
          className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-[#176B3A] transition-colors"
        >
          <Home className="h-3.5 w-3.5" />
          <span>Home</span>
        </Link>
        <span className="text-slate-400" aria-hidden="true">
          /
        </span>
        <span className="font-semibold text-[#176B3A]" aria-current="page">
          Dashboard
        </span>
      </nav>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
            KASI Agri Agencies Dashboard
          </h1>
          {data?.business.financialYear && (
            <Badge className="bg-emerald-50 text-[#176B3A] border border-emerald-200">
              FY {data.business.financialYear}
            </Badge>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={loadDashboard}
          disabled={loading}
          leftIcon={
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          }
          title="Refresh dashboard"
        >
          Refresh
        </Button>
      </div>

      {/* Shared Date Filter Row */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full py-0.5">
            {(
              [
                { key: "today", label: "Today" },
                { key: "week", label: "This Week" },
                { key: "month", label: "This Month" },
                { key: "custom", label: "Custom" },
              ] as const
            ).map((opt) => {
              const isSelected = activeFilter.period === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleSelectPeriod(opt.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors min-h-[32px] inline-flex items-center gap-1.5 ${
                    isSelected
                      ? "bg-[#176B3A] text-white shadow-2xs"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {opt.key === "custom" && <Calendar className="h-3.5 w-3.5" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {selectedRangeText && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-[#176B3A]">
              <Calendar className="h-3 w-3" />
              {selectedRangeText}
            </span>
          )}
        </div>

        {/* Custom Date Range Picker */}
        {customEditorOpen && (
          <Card className="p-3 border border-emerald-200 bg-white shadow-xs">
            <form
              onSubmit={handleApplyCustom}
              className="flex flex-col sm:flex-row sm:items-end gap-2.5"
            >
              <div className="grid grid-cols-2 gap-2.5 flex-1 sm:max-w-md">
                <div>
                  <label
                    htmlFor="dash-from-date"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    From Date
                  </label>
                  <input
                    id="dash-from-date"
                    type="date"
                    max={todayYmd}
                    value={draftFrom}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setDraftFrom(nextFrom);
                      if (draftTo && nextFrom && draftTo < nextFrom) {
                        setDraftTo(nextFrom);
                      }
                      setCustomError("");
                    }}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dash-to-date"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    To Date
                  </label>
                  <input
                    id="dash-to-date"
                    type="date"
                    min={draftFrom || undefined}
                    max={todayYmd}
                    value={draftTo}
                    onChange={(e) => {
                      setDraftTo(e.target.value);
                      setCustomError("");
                    }}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button type="submit" variant="primary" size="sm">
                  Apply
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCustomEditorOpen(false);
                    setCustomError("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
            {customError && (
              <p className="text-xs text-rose-600 font-medium mt-2">{customError}</p>
            )}
          </Card>
        )}
      </div>

      {/* Error State */}
      {error && (
        <Card className="p-4 border-rose-200 bg-rose-50 text-rose-800 text-sm flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={loadDashboard}>
            Retry
          </Button>
        </Card>
      )}

      {/* Loading Skeleton */}
      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton
                key={idx}
                className={`h-20 sm:h-24 rounded-2xl ${
                  idx === 4 ? "col-span-2 sm:col-span-1" : ""
                }`}
              />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <Skeleton className="h-56 rounded-2xl" />
            <Skeleton className="h-56 rounded-2xl" />
          </div>
        </div>
      ) : data && !hasAnyCard ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6" />}
          title="No dashboard sections available"
          description="Your account does not currently have permission to view sales, rental, or inventory summaries."
        />
      ) : data && kpis ? (
        <div className="space-y-4">
          {/* 5 Compact KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3 items-stretch">
            {/* 1. Sales */}
            {kpis.salesAmount !== null && (
              <Link href="/reports/daily-bills" className="group block min-w-0">
                <Card className="h-full p-2.5 sm:p-3 border border-emerald-200/80 bg-white shadow-2xs hover:border-[#176B3A]/50 hover:shadow-sm transition-all flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                      Sales
                    </span>
                    <div className="h-6 w-6 rounded-md bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
                      <TrendingUp className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div>
                    <p className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums truncate leading-tight">
                      {formatInr(kpis.salesAmount, true)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {kpis.salesBills ?? 0}{" "}
                      {(kpis.salesBills ?? 0) === 1 ? "bill" : "bills"}
                    </p>
                  </div>
                </Card>
              </Link>
            )}

            {/* 2. Rentals */}
            {kpis.rentalCharges !== null && (
              <Link href="/rentals" className="group block min-w-0">
                <Card className="h-full p-2.5 sm:p-3 border border-emerald-200/80 bg-white shadow-2xs hover:border-[#176B3A]/50 hover:shadow-sm transition-all flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                      Rentals
                    </span>
                    <div className="h-6 w-6 rounded-md bg-[#EAF5EE] text-[#2E9D59] flex items-center justify-center shrink-0">
                      <Wrench className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div>
                    <p className="text-base sm:text-lg font-extrabold text-[#176B3A] tabular-nums truncate leading-tight">
                      {formatInr(kpis.rentalCharges, true)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {kpis.rentalsIssued ?? 0} issued • {kpis.rentalReturns ?? 0} returned
                    </p>
                  </div>
                </Card>
              </Link>
            )}

            {/* 3. Total Outstanding */}
            {(kpis.salesOutstanding !== null || kpis.rentalOutstanding !== null) && (
              <Link href="/customers" className="group block min-w-0">
                <Card className="h-full p-2.5 sm:p-3 border border-amber-200/80 bg-white shadow-2xs hover:border-amber-400 hover:shadow-sm transition-all flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                      Total Outstanding
                    </span>
                    <div className="h-6 w-6 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div>
                    <p className="text-base sm:text-lg font-extrabold text-amber-700 tabular-nums truncate leading-tight">
                      {formatInr(
                        (kpis.salesOutstanding ?? 0) + (kpis.rentalOutstanding ?? 0),
                        true
                      )}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">
                      {[
                        kpis.salesOutstanding !== null
                          ? `Sales ${formatInr(kpis.salesOutstanding, true)}`
                          : null,
                        kpis.rentalOutstanding !== null
                          ? `Rental ${formatInr(kpis.rentalOutstanding, true)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  </div>
                </Card>
              </Link>
            )}

            {/* 4. Retail Stock */}
            {kpis.retailStockByUnit !== null && (
              <Link href="/inventory" className="group block min-w-0">
                <Card className="h-full p-2.5 sm:p-3 border border-slate-200 bg-white shadow-2xs hover:border-[#176B3A]/50 hover:shadow-sm transition-all flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                      Retail Stock
                    </span>
                    <div className="h-6 w-6 rounded-md bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
                      <Package className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div>
                    {nonZeroUnits.length === 0 ? (
                      <p className="text-sm font-bold text-slate-900">0 units</p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {nonZeroUnits.slice(0, 3).map((u) => (
                          <span
                            key={u.unit}
                            className="inline-flex items-baseline gap-0.5 rounded border border-emerald-200/80 bg-emerald-50/70 px-1.5 py-0.5 text-[11px] font-bold text-slate-900 tabular-nums"
                          >
                            {u.totalQuantity.toLocaleString("en-IN")}
                            <span className="text-[9px] font-semibold text-[#176B3A]">
                              {u.unit}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {kpis.retailActiveProducts ?? 0} active products
                    </p>
                  </div>
                </Card>
              </Link>
            )}

            {/* 5. Active Rentals (Full width on mobile) */}
            {kpis.activeRentals !== null && (
              <Link
                href="/rentals"
                className="group block min-w-0 col-span-2 sm:col-span-1"
              >
                <Card className="h-full p-2.5 sm:p-3 border border-slate-200 bg-white shadow-2xs hover:border-[#176B3A]/50 hover:shadow-sm transition-all flex flex-col justify-between gap-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                      Active Rentals
                    </span>
                    <div className="h-6 w-6 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                      <Clock className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div>
                    <p className="text-base sm:text-lg font-extrabold text-amber-700 tabular-nums leading-tight">
                      {kpis.activeRentals}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Currently with customers
                    </p>
                  </div>
                </Card>
              </Link>
            )}
          </div>

          {/* Two Compact Recent Activity Groups */}
          {(data.permissions.sales || data.permissions.rentals) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {/* Group 1: Recent Bills */}
              {data.permissions.sales && (
                <Card className="border border-slate-200/90 bg-white shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Receipt className="h-4 w-4 text-[#176B3A]" />
                      <h2 className="text-sm font-bold text-slate-900">
                        Recent Bills
                      </h2>
                    </div>
                    <Link
                      href="/reports/daily-bills"
                      className="text-xs font-semibold text-[#176B3A] hover:underline inline-flex items-center gap-1"
                    >
                      View All <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {data.recentProductBills.length === 0 ? (
                    <div className="p-5 text-center text-xs text-slate-500">
                      No completed product bills recorded yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.recentProductBills.map((bill) => {
                        const payStatus = getPaymentStatus(bill);
                        return (
                          <Link
                            key={bill._id}
                            href={`/billing/${bill._id}`}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-emerald-50/40 transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-[#176B3A]">
                                  {bill.invoiceNumber}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {formatDateTimeIst(bill.invoiceDate)}
                                </span>
                              </div>
                              <p className="text-xs font-medium text-slate-800 truncate mt-0.5">
                                {bill.customerName}
                              </p>
                            </div>

                            <div className="text-right shrink-0 flex flex-col items-end gap-1">
                              <span className="text-xs font-bold text-slate-900 tabular-nums">
                                {formatInr(bill.grandTotal)}
                              </span>
                              <Badge variant={payStatus.variant} size="sm">
                                {payStatus.label}
                              </Badge>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </Card>
              )}

              {/* Group 2: Recent Rental Activity */}
              {data.permissions.rentals && (
                <Card className="border border-slate-200/90 bg-white shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wrench className="h-4 w-4 text-[#176B3A]" />
                      <h2 className="text-sm font-bold text-slate-900">
                        Recent Rental Activity
                      </h2>
                    </div>
                    <Link
                      href="/rentals"
                      className="text-xs font-semibold text-[#176B3A] hover:underline inline-flex items-center gap-1"
                    >
                      View All <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {data.recentRentalActivity.length === 0 ? (
                    <div className="p-5 text-center text-xs text-slate-500">
                      No equipment rentals recorded yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.recentRentalActivity.map((rnt) => (
                        <Link
                          key={rnt._id}
                          href="/rentals"
                          className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-emerald-50/40 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-[#176B3A]">
                                {rnt.rentalNumber}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {formatDateTimeIst(rnt.timestamp)}
                              </span>
                            </div>
                            <p className="text-xs font-medium text-slate-800 truncate mt-0.5">
                              {rnt.customerName} • {rnt.itemCount}{" "}
                              {rnt.itemCount === 1 ? "item" : "items"}
                            </p>
                          </div>

                          <div className="text-right shrink-0 flex flex-col items-end gap-1">
                            <span className="text-xs font-bold text-slate-900 tabular-nums">
                              {formatInr(rnt.amount)}
                              {rnt.status === "ACTIVE" ? "/day" : ""}
                            </span>
                            <Badge
                              variant={
                                rnt.status === "RETURNED" ? "success" : "warning"
                              }
                              size="sm"
                            >
                              {rnt.status === "RETURNED" ? "Returned" : "Active"}
                            </Badge>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-64 rounded-lg" />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton
                key={idx}
                className={`h-20 sm:h-24 rounded-2xl ${
                  idx === 4 ? "col-span-2 sm:col-span-1" : ""
                }`}
              />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <Skeleton className="h-56 rounded-2xl" />
            <Skeleton className="h-56 rounded-2xl" />
          </div>
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
