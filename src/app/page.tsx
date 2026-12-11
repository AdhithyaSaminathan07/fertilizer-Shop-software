"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  Receipt,
  Package,
  Users,
  Wallet,
  Building2,
  Landmark,
  AlertTriangle,
  RefreshCw,
  Clock,
  ArrowRight,
  Coins,
  Calendar,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

type PeriodKey = "TODAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";

interface SalesBucket {
  totalSales: number;
  invoiceCount: number;
  cashAmount: number;
  upiAmount: number;
  creditAmount: number;
  advanceApplied: number;
}

interface DashboardPayload {
  business: {
    shopName: string;
    financialYear: string;
  };
  permissions: {
    sales: boolean;
    inventory: boolean;
    customers: boolean;
    suppliers: boolean;
    purchases: boolean;
    expenses: boolean;
    cashbook: boolean;
    rentals: boolean;
  };
  dateRange: {
    period: PeriodKey;
    startDate: string;
    endDate: string;
  };
  cards: {
    todaySales: number | null;
    monthlySales: number | null;
    retailStockByUnit: Array<{ unit: string; totalQuantity: number; productCount: number }> | null;
    retailActiveProducts: number | null;
    customerOutstandingBalance: number | null;
    customerAvailableAdvance: number | null;
    supplierOutstandingBalance: number | null;
    todayExpenses: number | null;
    cashbookBalance: number | null;
  };
  salesOverview: {
    daily: SalesBucket;
    weekly: SalesBucket;
    monthly: SalesBucket;
    selectedPeriod: SalesBucket;
  } | null;
  inventoryOverview: {
    totalActiveProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
    nearExpiryBatchesCount: number;
    expiredBatchesCount: number;
    totalInventoryValuation: number;
    stockByUnit: Array<{ unit: string; totalQuantity: number; productCount: number }>;
  } | null;
  customerOverview: {
    totalCustomers: number;
    activeCustomers: number;
    outstandingBalance: number;
    availableAdvance: number;
  } | null;
  supplierOverview: {
    totalSuppliers: number | null;
    activeSuppliers: number | null;
    outstandingBalance: number | null;
    pendingReceiptsCount: number | null;
    recentPurchases: Array<{
      id: string;
      purchaseNumber: string;
      supplierName: string;
      grandTotal: number;
      status: string;
      purchaseDate: string;
    }>;
  } | null;
  cashbookOverview: {
    cashBalance: number;
    upiBalance: number;
    bankBalance: number;
    totalBalance: number;
    todayInflow: number;
    todayOutflow: number;
    todayExpenses: number;
    periodInflow: number;
    periodOutflow: number;
    periodExpenses: number;
    recentTransactions: Array<{
      id: string;
      date: string;
      reference: string;
      description: string;
      paymentMethod: string;
      inflow: number;
      outflow: number;
    }>;
  } | null;
  recentActivity: Array<{
    id: string;
    type:
      | "SALE"
      | "CUSTOMER_PAYMENT"
      | "ADVANCE_DEPOSIT"
      | "PURCHASE"
      | "SUPPLIER_PAYMENT"
      | "EXPENSE"
      | "RENTAL";
    label: string;
    title: string;
    subtitle: string;
    amount: number;
    timestamp: string;
    href: string;
  }>;
}

function formatINR(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatDateIST(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

function formatTimeIST(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [period, setPeriod] = useState<PeriodKey>("TODAY");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const loadDashboard = useCallback(
    async (opts?: { period?: PeriodKey; from?: string; to?: string }) => {
      const targetPeriod = opts?.period ?? period;
      const targetFrom = opts?.from ?? fromDate;
      const targetTo = opts?.to ?? toDate;

      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ period: targetPeriod });
        if (targetPeriod === "CUSTOM" && targetFrom && targetTo) {
          params.set("fromDate", targetFrom);
          params.set("toDate", targetTo);
        }

        const dashRes = await fetch(`/api/dashboard?${params.toString()}`, {
          cache: "no-store",
        });
        const dashJson = await dashRes.json();
        if (!dashRes.ok || !dashJson.success) {
          throw new Error(dashJson.error || "Failed to load dashboard data");
        }
        setData(dashJson.data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load dashboard"
        );
      } finally {
        setLoading(false);
      }
    },
    [period, fromDate, toDate]
  );

  useEffect(() => {
    loadDashboard({ period: "TODAY" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePeriodClick = (next: PeriodKey) => {
    setPeriod(next);
    if (next !== "CUSTOM") {
      loadDashboard({ period: next });
    }
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromDate || !toDate) return;
    loadDashboard({ period: "CUSTOM", from: fromDate, to: toDate });
  };

  const stockSummaryText = useMemo(() => {
    const units = data?.cards.retailStockByUnit || [];
    const nonZero = units.filter((u) => u.totalQuantity > 0);
    if (nonZero.length === 0) return "0 units";
    return nonZero
      .slice(0, 3)
      .map((u) => `${u.totalQuantity} ${u.unit}`)
      .join(" • ");
  }, [data]);

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              KASI Agri Agencies Dashboard
            </h1>
            {data?.business.financialYear && (
              <Badge className="bg-emerald-50 text-[#176B3A] border border-emerald-200">
                FY {data.business.financialYear}
              </Badge>
            )}
          </div>
        </div>

        {/* Date Range Selector + Refresh */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 gap-0.5">
            {(
              [
                { key: "TODAY", label: "Today" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
                { key: "CUSTOM", label: "Custom" },
              ] as const
            ).map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => handlePeriodClick(p.key)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  period === p.key
                    ? "bg-[#176B3A] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadDashboard()}
            disabled={loading}
            title="Refresh dashboard"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      {/* Custom Date Range */}
      {period === "CUSTOM" && (
        <Card className="p-3 border-slate-200 bg-white">
          <form
            onSubmit={handleApplyCustom}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">
                From Date
              </label>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                required
                className="h-9 w-40"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">
                To Date
              </label>
              <Input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
                required
                className="h-9 w-40"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="bg-[#176B3A] hover:bg-[#12552e] text-white h-9"
            >
              <Calendar className="h-3.5 w-3.5 mr-1.5" />
              Apply Range
            </Button>
          </form>
        </Card>
      )}

      {/* Error State */}
      {error && (
        <Card className="p-4 border-red-200 bg-red-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadDashboard()}
            className="bg-white border-red-200 text-red-700"
          >
            Retry
          </Button>
        </Card>
      )}

      {/* Loading Skeleton */}
      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Card key={i} className="p-3.5 border-slate-200 bg-white">
                <Skeleton className="h-3.5 w-24 mb-2" />
                <Skeleton className="h-6 w-28" />
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        </div>
      ) : data ? (
        <>
          {/* 8 Essential KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {data.cards.todaySales !== null && data.salesOverview && (
              <Card className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Today&apos;s Sales</span>
                  <TrendingUp className="h-4 w-4 text-[#176B3A] shrink-0" />
                </div>
                <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1.5 tabular-nums truncate">
                  {formatINR(data.cards.todaySales)}
                </p>
              </Card>
            )}

            {data.cards.monthlySales !== null && data.salesOverview && (
              <Card className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Monthly Sales</span>
                  <Receipt className="h-4 w-4 text-[#176B3A] shrink-0" />
                </div>
                <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1.5 tabular-nums truncate">
                  {formatINR(data.cards.monthlySales)}
                </p>
              </Card>
            )}

            {data.cards.retailStockByUnit !== null && (
              <Card className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Retail Shop Stock</span>
                  <Package className="h-4 w-4 text-[#176B3A] shrink-0" />
                </div>
                <p className="text-sm sm:text-base font-bold text-slate-900 mt-1.5 leading-snug">
                  {stockSummaryText}
                </p>
              </Card>
            )}

            {data.cards.customerOutstandingBalance !== null && (
              <Card className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Customer Outstanding Balance</span>
                  <Users className="h-4 w-4 text-amber-600 shrink-0" />
                </div>
                <p
                  className={`text-lg sm:text-xl font-bold mt-1.5 tabular-nums truncate ${
                    data.cards.customerOutstandingBalance > 0
                      ? "text-amber-700"
                      : "text-slate-900"
                  }`}
                >
                  {formatINR(data.cards.customerOutstandingBalance)}
                </p>
              </Card>
            )}

            {data.cards.customerAvailableAdvance !== null && (
              <Card className="p-3.5 border-emerald-200 bg-emerald-50/40 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-[#176B3A] font-medium">
                  <span>Customer Available Advance</span>
                  <Wallet className="h-4 w-4 text-[#176B3A] shrink-0" />
                </div>
                <p className="text-lg sm:text-xl font-bold text-[#176B3A] mt-1.5 tabular-nums truncate">
                  {formatINR(data.cards.customerAvailableAdvance)}
                </p>
              </Card>
            )}

            {data.cards.supplierOutstandingBalance !== null && (
              <Card className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Supplier Outstanding Balance</span>
                  <Building2 className="h-4 w-4 text-slate-500 shrink-0" />
                </div>
                <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1.5 tabular-nums truncate">
                  {formatINR(data.cards.supplierOutstandingBalance)}
                </p>
              </Card>
            )}

            {data.cards.todayExpenses !== null && (
              <Card className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Today&apos;s Expenses</span>
                  <Coins className="h-4 w-4 text-rose-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1.5 tabular-nums truncate">
                  {formatINR(data.cards.todayExpenses)}
                </p>
              </Card>
            )}

            {data.cards.cashbookBalance !== null && (
              <Card className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Cashbook Balance</span>
                  <Landmark className="h-4 w-4 text-[#176B3A] shrink-0" />
                </div>
                <p className="text-lg sm:text-xl font-bold text-[#176B3A] mt-1.5 tabular-nums truncate">
                  {formatINR(data.cards.cashbookBalance)}
                </p>
              </Card>
            )}
          </div>

          {/* Row 1: Sales Overview & Inventory Overview */}
          {(data.salesOverview || data.inventoryOverview) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
              {data.salesOverview && (
                <Card className="p-4 border-slate-200 bg-white flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
                      <Receipt className="h-4 w-4 text-[#176B3A]" />
                      Sales Overview
                    </h2>
                    <Link
                      href="/billing"
                      className="text-xs font-semibold text-[#176B3A] hover:underline flex items-center gap-1"
                    >
                      Billing
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                      <span className="text-slate-500 block">Daily</span>
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatINR(data.salesOverview.daily.totalSales)}
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        {data.salesOverview.daily.invoiceCount} bills
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                      <span className="text-slate-500 block">Weekly</span>
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatINR(data.salesOverview.weekly.totalSales)}
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        {data.salesOverview.weekly.invoiceCount} bills
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                      <span className="text-slate-500 block">Monthly</span>
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatINR(data.salesOverview.monthly.totalSales)}
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        {data.salesOverview.monthly.invoiceCount} bills
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between font-semibold text-slate-800">
                      <span>
                        Period Breakdown (
                        {data.salesOverview.selectedPeriod.invoiceCount}{" "}
                        invoices)
                      </span>
                      <span className="text-[#176B3A] tabular-nums">
                        {formatINR(data.salesOverview.selectedPeriod.totalSales)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                      <div>
                        <span className="text-slate-500 block">Cash</span>
                        <strong className="tabular-nums">
                          {formatINR(
                            data.salesOverview.selectedPeriod.cashAmount
                          )}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">UPI</span>
                        <strong className="tabular-nums">
                          {formatINR(
                            data.salesOverview.selectedPeriod.upiAmount
                          )}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Credit</span>
                        <strong className="text-amber-700 tabular-nums">
                          {formatINR(
                            data.salesOverview.selectedPeriod.creditAmount
                          )}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          Advance Used
                        </span>
                        <strong className="text-[#176B3A] tabular-nums">
                          {formatINR(
                            data.salesOverview.selectedPeriod.advanceApplied
                          )}
                        </strong>
                      </div>
                    </div>
                  </div>
                </Card>
              )}

              {data.inventoryOverview && (
                <Card className="p-4 border-slate-200 bg-white flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
                      <Package className="h-4 w-4 text-[#176B3A]" />
                      Inventory Overview
                    </h2>
                    <Link
                      href="/inventory"
                      className="text-xs font-semibold text-[#176B3A] hover:underline flex items-center gap-1"
                    >
                      Inventory
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                      <span className="text-slate-500 block">
                        Active Products
                      </span>
                      <span className="text-base font-bold text-slate-900">
                        {data.inventoryOverview.totalActiveProducts}
                      </span>
                    </div>
                    <div className="rounded-lg bg-amber-50/70 p-2.5 border border-amber-200">
                      <span className="text-amber-800 block">Low Stock</span>
                      <span className="text-base font-bold text-amber-800">
                        {data.inventoryOverview.lowStockCount}
                      </span>
                    </div>
                    <div className="rounded-lg bg-red-50/70 p-2.5 border border-red-200">
                      <span className="text-red-800 block">Out of Stock</span>
                      <span className="text-base font-bold text-red-800">
                        {data.inventoryOverview.outOfStockCount}
                      </span>
                    </div>
                    <div className="rounded-lg bg-amber-50/70 p-2.5 border border-amber-200">
                      <span className="text-amber-800 block">
                        Expiring / Expired
                      </span>
                      <span className="text-base font-bold text-amber-800">
                        {data.inventoryOverview.nearExpiryBatchesCount} /{" "}
                        {data.inventoryOverview.expiredBatchesCount}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-700">
                      Retail Stock Availability
                    </p>
                    {data.inventoryOverview.stockByUnit.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No active inventory stock recorded.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {data.inventoryOverview.stockByUnit.map((u) => (
                          <div
                            key={u.unit}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
                          >
                            <strong className="text-slate-900">
                              {u.totalQuantity} {u.unit}
                            </strong>{" "}
                            <span className="text-slate-500">
                              ({u.productCount} items)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* Row 2: Customer, Supplier, Cashbook Overviews */}
          {(data.customerOverview ||
            data.supplierOverview ||
            data.cashbookOverview) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-stretch">
              {data.customerOverview && (
                <Card className="p-4 border-slate-200 bg-white space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#176B3A]" />
                      Customer Overview
                    </h2>
                    <Link
                      href="/customers"
                      className="text-xs font-semibold text-[#176B3A] hover:underline"
                    >
                      Customers →
                    </Link>
                  </div>
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Total Customers</dt>
                      <dd className="font-semibold text-slate-900">
                        {data.customerOverview.totalCustomers} (
                        {data.customerOverview.activeCustomers} active)
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Outstanding Balance</dt>
                      <dd className="font-bold text-amber-700 tabular-nums">
                        {formatINR(data.customerOverview.outstandingBalance)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Available Advance</dt>
                      <dd className="font-bold text-[#176B3A] tabular-nums">
                        {formatINR(data.customerOverview.availableAdvance)}
                      </dd>
                    </div>
                  </dl>
                </Card>
              )}

              {data.supplierOverview && (
                <Card className="p-4 border-slate-200 bg-white space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#176B3A]" />
                      Supplier Overview
                    </h2>
                    <Link
                      href="/purchases"
                      className="text-xs font-semibold text-[#176B3A] hover:underline"
                    >
                      Purchases →
                    </Link>
                  </div>
                  <dl className="space-y-1.5 text-xs">
                    {data.supplierOverview.totalSuppliers !== null && (
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Total Suppliers</dt>
                        <dd className="font-semibold text-slate-900">
                          {data.supplierOverview.totalSuppliers}
                        </dd>
                      </div>
                    )}
                    {data.supplierOverview.outstandingBalance !== null && (
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Outstanding Payable</dt>
                        <dd className="font-bold text-slate-900 tabular-nums">
                          {formatINR(data.supplierOverview.outstandingBalance)}
                        </dd>
                      </div>
                    )}
                    {data.supplierOverview.pendingReceiptsCount !== null && (
                      <div className="flex justify-between">
                        <dt className="text-slate-500">
                          Pending Goods Receipts
                        </dt>
                        <dd className="font-semibold text-amber-700">
                          {data.supplierOverview.pendingReceiptsCount}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {data.supplierOverview.recentPurchases.length > 0 && (
                    <div className="border-t border-slate-100 pt-2 space-y-1 text-xs">
                      <span className="font-semibold text-slate-600 block">
                        Recent Purchases
                      </span>
                      {data.supplierOverview.recentPurchases
                        .slice(0, 3)
                        .map((p) => (
                          <Link
                            key={p.id}
                            href={`/purchases/${p.id}`}
                            className="flex justify-between hover:text-[#176B3A]"
                          >
                            <span className="truncate">
                              {p.purchaseNumber} • {p.supplierName}
                            </span>
                            <span className="font-medium tabular-nums shrink-0 ml-2">
                              {formatINR(p.grandTotal)}
                            </span>
                          </Link>
                        ))}
                    </div>
                  )}
                </Card>
              )}

              {data.cashbookOverview && (
                <Card className="p-4 border-slate-200 bg-white space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
                      <Landmark className="h-4 w-4 text-[#176B3A]" />
                      Cashbook Overview
                    </h2>
                    <Link
                      href="/cashbook"
                      className="text-xs font-semibold text-[#176B3A] hover:underline"
                    >
                      Cashbook →
                    </Link>
                  </div>
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Cash Balance</dt>
                      <dd className="font-bold text-[#176B3A] tabular-nums">
                        {formatINR(data.cashbookOverview.cashBalance)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">
                        {data.dateRange.period === "TODAY"
                          ? "Today's Inflow"
                          : `Period Inflow (${formatDateIST(
                              data.dateRange.startDate
                            )} – ${formatDateIST(data.dateRange.endDate)})`}
                      </dt>
                      <dd className="font-semibold text-emerald-700 tabular-nums">
                        {formatINR(
                          data.dateRange.period === "TODAY"
                            ? data.cashbookOverview.todayInflow
                            : data.cashbookOverview.periodInflow
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">
                        {data.dateRange.period === "TODAY"
                          ? "Today's Outflow"
                          : "Period Outflow"}
                      </dt>
                      <dd className="font-semibold text-rose-700 tabular-nums">
                        {formatINR(
                          data.dateRange.period === "TODAY"
                            ? data.cashbookOverview.todayOutflow
                            : data.cashbookOverview.periodOutflow
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">
                        {data.dateRange.period === "TODAY"
                          ? "Today's Expenses"
                          : "Period Expenses"}
                      </dt>
                      <dd className="font-semibold text-slate-900 tabular-nums">
                        {formatINR(
                          data.dateRange.period === "TODAY"
                            ? data.cashbookOverview.todayExpenses
                            : data.cashbookOverview.periodExpenses
                        )}
                      </dd>
                    </div>
                  </dl>
                  {data.cashbookOverview.recentTransactions.length > 0 && (
                    <div className="border-t border-slate-100 pt-2 space-y-1 text-xs">
                      <span className="font-semibold text-slate-600 block">
                        Recent Transactions
                      </span>
                      {data.cashbookOverview.recentTransactions
                        .slice(0, 3)
                        .map((t) => (
                          <div
                            key={t.id}
                            className="flex justify-between gap-2"
                          >
                            <span className="truncate text-slate-700">
                              {t.reference}
                            </span>
                            <span
                              className={`font-medium tabular-nums shrink-0 ${
                                t.inflow > 0
                                  ? "text-emerald-700"
                                  : "text-rose-700"
                              }`}
                            >
                              {t.inflow > 0
                                ? `+${formatINR(t.inflow)}`
                                : `-${formatINR(t.outflow)}`}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}

          {/* Recent Business Activity */}
          <Card className="p-4 border-slate-200 bg-white space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#176B3A]" />
                Recent Business Activity
              </h2>
            </div>

            {data.recentActivity.length === 0 ? (
              <EmptyState
                icon={<Clock className="h-7 w-7 text-slate-400" />}
                title="No recent activity"
                description="Sales, purchases, payments, expenses, and rentals will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recentActivity.map((act) => (
                  <Link
                    key={act.id}
                    href={act.href}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 hover:bg-slate-50/70 px-2 -mx-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px]">
                          {act.label}
                        </Badge>
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {act.title}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {act.subtitle} • {formatDateIST(act.timestamp)}{" "}
                        {formatTimeIST(act.timestamp)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatINR(act.amount)}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
