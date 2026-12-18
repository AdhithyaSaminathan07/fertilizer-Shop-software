"use client";

import * as React from "react";
import Link from "next/link";
import {
  Receipt,
  Search,
  RefreshCw,
  Eye,
  Calendar,
  TrendingUp,
  CreditCard,
  Clock,
  SlidersHorizontal,
  X,
  ExternalLink,
  PieChart,
  Wallet,
} from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { DateRangeDialog } from "@/components/ui/date-range-dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
  formatDDMMYYYY,
} from "@/lib/date-periods";

type PeriodPreset = "ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";
type ExpenseTab = "records" | "categories" | "methods";

function getKolkataYesterdayYmd(): string {
  const todayYmd = getKolkataTodayYmd();
  const [y, m, d] = todayYmd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

function formatInr(val: number) {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatMethodLabel(method?: string) {
  if (!method) return "-";
  if (method === "BANK_TRANSFER") return "Bank Transfer";
  if (method === "UPI") return "UPI";
  return method.charAt(0) + method.slice(1).toLowerCase();
}

export default function ExpenseReportsPage() {
  const [activeTab, setActiveTab] = React.useState<ExpenseTab>("records");

  const [expenses, setExpenses] = React.useState<any[]>([]);
  const [categories, setCategories] = React.useState<any[]>([]);
  const [summary, setSummary] = React.useState({
    todayTotal: 0,
    todayCount: 0,
    monthTotal: 0,
    monthCount: 0,
    lifetimeTotal: 0,
    lifetimeCount: 0,
  });
  const [analytics, setAnalytics] = React.useState({
    recordedTotal: 0,
    recordedCount: 0,
    reversedCount: 0,
    categoryBreakdown: [] as any[],
    paymentMethodBreakdown: [] as any[],
  });

  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Filters & pagination
  const [search, setSearch] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("ALL");
  const [paymentMethod, setPaymentMethod] = React.useState("ALL");
  const [status, setStatus] = React.useState("ALL");
  const [sortBy, setSortBy] = React.useState<"date_desc" | "date_asc" | "amount_desc" | "amount_asc">("date_desc");
  const [periodPreset, setPeriodPreset] = React.useState<PeriodPreset>("ALL");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [customRangeOpen, setCustomRangeOpen] = React.useState(false);
  const [filtersExpanded, setFiltersExpanded] = React.useState(false);

  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [total, setTotal] = React.useState(0);

  // Expense details popup
  const [selectedExpense, setSelectedExpense] = React.useState<any | null>(null);

  // Load categories & overview summary (Today, This Month, Lifetime)
  React.useEffect(() => {
    let ignore = false;
    async function loadMeta() {
      try {
        const [catRes, sumRes] = await Promise.all([
          fetch("/api/expenses/categories", { credentials: "same-origin" }),
          fetch("/api/expenses/summary", { credentials: "same-origin" }),
        ]);
        if (ignore) return;
        if (catRes.ok) {
          const j = await catRes.json();
          if (j.success && Array.isArray(j.data?.categories)) {
            setCategories(j.data.categories);
          }
        }
        if (sumRes.ok) {
          const j = await sumRes.json();
          if (j.success && j.data) {
            setSummary({
              todayTotal: j.data.todayTotal || 0,
              todayCount: j.data.todayCount || 0,
              monthTotal: j.data.monthTotal || 0,
              monthCount: j.data.monthCount || 0,
              lifetimeTotal: j.data.lifetimeTotal || 0,
              lifetimeCount: j.data.lifetimeCount || 0,
            });
          }
        }
      } catch {
        // silent
      }
    }
    loadMeta();
    return () => {
      ignore = true;
    };
  }, [refreshKey]);

  // Load paginated expenses + full filtered analytics
  React.useEffect(() => {
    let ignore = false;
    async function loadExpenses() {
      setLoading(true);
      setErrorMsg("");
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "20",
          sortBy,
        });
        if (search.trim()) params.set("search", search.trim());
        if (categoryId !== "ALL") params.set("categoryId", categoryId);
        if (paymentMethod !== "ALL") params.set("paymentMethod", paymentMethod);
        if (status !== "ALL") params.set("status", status);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);

        const res = await fetch(`/api/expenses?${params.toString()}`, { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore) {
          if (res.ok && json.data) {
            setExpenses(json.data.expenses || []);
            setTotalPages(json.data.totalPages || 1);
            setTotal(json.data.total || 0);
            if (json.data.analytics) {
              setAnalytics(json.data.analytics);
            }
          } else {
            setErrorMsg(json.error?.message || json.error || "Unable to load expense reports.");
          }
        }
      } catch {
        if (!ignore) setErrorMsg("Network error while loading expense reports.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadExpenses();
    return () => {
      ignore = true;
    };
  }, [page, search, categoryId, paymentMethod, status, sortBy, startDate, endDate, refreshKey]);

  const activeFilterCount =
    (categoryId !== "ALL" ? 1 : 0) +
    (paymentMethod !== "ALL" ? 1 : 0) +
    (status !== "ALL" ? 1 : 0) +
    (periodPreset !== "ALL" ? 1 : 0);

  function clearAllFilters() {
    setSearch("");
    setCategoryId("ALL");
    setPaymentMethod("ALL");
    setStatus("ALL");
    setSortBy("date_desc");
    setPeriodPreset("ALL");
    setStartDate("");
    setEndDate("");
    setPage(1);
  }

  function applyPreset(preset: PeriodPreset) {
    if (preset === "ALL") {
      setStartDate("");
      setEndDate("");
      setPeriodPreset("ALL");
    } else if (preset === "TODAY") {
      const t = getKolkataTodayYmd();
      setStartDate(t);
      setEndDate(t);
      setPeriodPreset("TODAY");
    } else if (preset === "YESTERDAY") {
      const y = getKolkataYesterdayYmd();
      setStartDate(y);
      setEndDate(y);
      setPeriodPreset("YESTERDAY");
    } else if (preset === "THIS_WEEK") {
      const w = getKolkataThisWeekRangeYmd();
      setStartDate(w.startDate);
      setEndDate(w.endDate);
      setPeriodPreset("THIS_WEEK");
    } else if (preset === "THIS_MONTH") {
      const m = getKolkataThisMonthRangeYmd();
      setStartDate(m.startDate);
      setEndDate(m.endDate);
      setPeriodPreset("THIS_MONTH");
    }
    setPage(1);
  }

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Receipt className="h-5 w-5 sm:h-6 sm:w-6 text-[#176B3A] shrink-0" />
            <span>Expense Reports</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track operating expenses, category spending, payment methods, and reversals.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link href="/expenses">
            <Button variant="outline" size="sm" leftIcon={<ExternalLink className="h-3.5 w-3.5" />}>
              Manage Expenses
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            leftIcon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Report Navigation */}
      <RecordsNav />

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* 1. Overview KPIs (2 cols on mobile, 4 cols on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => {
            setStatus("RECORDED");
            setActiveTab("records");
            setPage(1);
          }}
          className="text-left rounded-xl border border-slate-200/80 bg-white p-3 sm:p-4 shadow-xs hover:border-[#176B3A] transition-colors"
        >
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">
              Filtered Expenses
            </p>
            <TrendingUp className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-slate-900 truncate">
            {formatInr(analytics.recordedTotal)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {analytics.recordedCount} recorded · {analytics.reversedCount} reversed
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            applyPreset("TODAY");
            setActiveTab("records");
          }}
          className="text-left rounded-xl border border-slate-200/80 bg-white p-3 sm:p-4 shadow-xs hover:border-[#176B3A] transition-colors"
        >
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">
              Today&apos;s Expenses
            </p>
            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-amber-700 truncate">
            {formatInr(summary.todayTotal)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">{summary.todayCount} entries (IST)</p>
        </button>

        <button
          type="button"
          onClick={() => {
            applyPreset("THIS_MONTH");
            setActiveTab("records");
          }}
          className="text-left rounded-xl border border-slate-200/80 bg-white p-3 sm:p-4 shadow-xs hover:border-[#176B3A] transition-colors"
        >
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">
              This Month
            </p>
            <Calendar className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-slate-900 truncate">
            {formatInr(summary.monthTotal)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">{summary.monthCount} entries (IST)</p>
        </button>

        <button
          type="button"
          onClick={() => {
            applyPreset("ALL");
            setStatus("RECORDED");
            setActiveTab("records");
          }}
          className="text-left rounded-xl border border-emerald-200/80 bg-white p-3 sm:p-4 shadow-xs hover:border-[#176B3A] transition-colors"
        >
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-emerald-800 truncate">
              Total Recorded (Lifetime)
            </p>
            <CreditCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-emerald-700 truncate">
            {formatInr(summary.lifetimeTotal)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">{summary.lifetimeCount} recorded</p>
        </button>
      </div>

      {/* Search & Filters */}
      <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search voucher #, payee, description, category..."
              className="pl-8 h-9 text-xs sm:text-sm bg-slate-50 w-full"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant={filtersExpanded || activeFilterCount > 0 ? "primary" : "outline"}
              size="sm"
              onClick={() => setFiltersExpanded((v) => !v)}
              className="h-9 gap-1.5 text-xs lg:hidden flex-1 sm:flex-initial justify-center"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="ml-0.5 rounded-full bg-white/25 px-1.5 text-[10px] font-bold">
                  {activeFilterCount}
                </span>
              )}
            </Button>

            {(activeFilterCount > 0 || search.trim() !== "") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearAllFilters}
                className="h-9 gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Date Preset Chips */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 min-w-0">
            {(
              [
                { key: "ALL", label: "All Time" },
                { key: "TODAY", label: "Today" },
                { key: "YESTERDAY", label: "Yesterday" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => applyPreset(opt.key)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  periodPreset === opt.key
                    ? "bg-[#176B3A] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCustomRangeOpen(true)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 shrink-0 transition-colors ${
                periodPreset === "CUSTOM"
                  ? "bg-[#176B3A] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Calendar className="w-3 h-3" />
              <span>Custom</span>
            </button>
          </div>

          {periodPreset !== "ALL" && startDate && endDate && (
            <span className="hidden sm:inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-[#176B3A] shrink-0">
              {formatDDMMYYYY(startDate)} – {formatDDMMYYYY(endDate)}
            </span>
          )}
        </div>

        {/* Collapsible Advanced Filters */}
        <div className={`${filtersExpanded ? "grid" : "hidden"} lg:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-slate-100`}>
          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={paymentMethod}
            onChange={(e) => {
              setPaymentMethod(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by payment method"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="ALL">All Payment Methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="CHEQUE">Cheque</option>
          </select>

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by expense status"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="RECORDED">Recorded</option>
            <option value="REVERSED">Reversed</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as any);
              setPage(1);
            }}
            aria-label="Sort expenses"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
          >
            <option value="date_desc">Sort: Newest First</option>
            <option value="date_asc">Sort: Oldest First</option>
            <option value="amount_desc">Sort: Highest Amount</option>
            <option value="amount_asc">Sort: Lowest Amount</option>
          </select>
        </div>
      </Card>

      {/* Horizontally Scrollable Report Tabs */}
      <div className="w-full max-w-full overflow-x-auto scrollbar-none border-b border-slate-200">
        <div className="flex items-center gap-1 min-w-max">
          {(
            [
              { key: "records", label: `Expense Records (${total})` },
              { key: "categories", label: `Category Analysis (${analytics.categoryBreakdown.length})` },
              { key: "methods", label: `Payment Methods (${analytics.paymentMethodBreakdown.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors shrink-0 ${
                activeTab === tab.key
                  ? "border-[#176B3A] text-[#176B3A] bg-emerald-50/50 rounded-t-md"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Expense Records */}
      {activeTab === "records" && (
        <>
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : expenses.length === 0 ? (
            <EmptyState
              icon={<Receipt className="h-5 w-5" />}
              title="No expense records found"
              description={
                search || activeFilterCount > 0
                  ? "No expenses match your selected filters."
                  : "Recorded operating expenses will appear here."
              }
              action={
                activeFilterCount > 0 || search ? (
                  <Button variant="outline" size="sm" onClick={clearAllFilters}>
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block">
                <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead>Voucher #</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Payee</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Method</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {expenses.map((e) => (
                        <TableRow
                          key={e._id}
                          onClick={() => setSelectedExpense(e)}
                          className="cursor-pointer hover:bg-slate-50/70"
                        >
                          <TableCell className="font-mono text-xs font-semibold text-[#176B3A]">
                            {e.expenseNumber}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                            {new Date(e.expenseDate).toLocaleDateString("en-IN")}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-slate-900">{e.categoryName}</TableCell>
                          <TableCell className="text-xs text-slate-700">{e.paidTo || "-"}</TableCell>
                          <TableCell className="text-xs text-slate-500 max-w-[220px] truncate">
                            {e.description}
                          </TableCell>
                          <TableCell>
                            <Badge variant="neutral" size="sm">{formatMethodLabel(e.paymentMethod)}</Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold text-slate-900">
                            {formatInr(e.amount)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={e.status === "REVERSED" ? "danger" : "success"} size="sm">
                              {e.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedExpense(e);
                              }}
                              className="h-7 px-2 text-xs text-[#176B3A]"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              View
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              </div>

              {/* Mobile & Tablet Compact Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 lg:hidden">
                {expenses.map((e) => (
                  <Card
                    key={e._id}
                    onClick={() => setSelectedExpense(e)}
                    className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-[#176B3A] truncate">{e.expenseNumber}</p>
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {e.categoryName} {e.paidTo ? `· ${e.paidTo}` : ""}
                        </p>
                      </div>
                      <Badge variant={e.status === "REVERSED" ? "danger" : "success"} size="sm">
                        {e.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-1">{e.description}</p>
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-xs">
                      <span className="text-slate-500">
                        {new Date(e.expenseDate).toLocaleDateString("en-IN")} · {formatMethodLabel(e.paymentMethod)}
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900">{formatInr(e.amount)}</span>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
                  <span>
                    Page {page} of {totalPages} ({total} records)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-8 text-xs"
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="h-8 text-xs"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* TAB 2: Expense Category Analysis */}
      {activeTab === "categories" && (
        <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <PieChart className="w-4 h-4 text-[#176B3A]" />
              Category-wise Breakdown (Recorded Expenses Only)
            </h2>
            <span className="text-xs font-mono font-bold text-[#176B3A]">
              {formatInr(analytics.recordedTotal)}
            </span>
          </div>

          {analytics.categoryBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">No recorded expenses in this selection.</p>
          ) : (
            <div className="space-y-2.5">
              {analytics.categoryBreakdown.map((cat: any) => (
                <button
                  key={cat.categoryId}
                  type="button"
                  onClick={() => {
                    setCategoryId(cat.categoryId);
                    setActiveTab("records");
                    setPage(1);
                  }}
                  className="w-full text-left space-y-1 p-2 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-900 truncate">
                      {cat.categoryName}{" "}
                      <span className="text-slate-400 font-normal">({cat.count} entries)</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 shrink-0">
                      {formatInr(cat.totalAmount)} ({cat.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2E9D59]"
                      style={{ width: `${Math.min(100, cat.percentage)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: Payment Method Analysis */}
      {activeTab === "methods" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {analytics.paymentMethodBreakdown.length === 0 ? (
            <Card className="p-4 text-xs text-slate-500 sm:col-span-2 lg:col-span-4">
              No recorded expense outflows in this selection.
            </Card>
          ) : (
            analytics.paymentMethodBreakdown.map((m: any) => (
              <Card
                key={m.paymentMethod}
                onClick={() => {
                  setPaymentMethod(m.paymentMethod);
                  setActiveTab("records");
                  setPage(1);
                }}
                className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-1.5 cursor-pointer hover:border-[#176B3A] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    {formatMethodLabel(m.paymentMethod)}
                  </span>
                  <Wallet className="w-4 h-4 text-[#176B3A]" />
                </div>
                <p className="text-lg font-bold font-mono text-slate-900">{formatInr(m.totalAmount)}</p>
                <p className="text-[11px] text-slate-500">{m.count} recorded outflows</p>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Expense Details Popup */}
      <Dialog
        open={Boolean(selectedExpense)}
        onOpenChange={(open) => {
          if (!open) setSelectedExpense(null);
        }}
        title={selectedExpense ? `Expense ${selectedExpense.expenseNumber}` : "Expense Details"}
        description={
          selectedExpense
            ? `${selectedExpense.categoryName} · ${new Date(selectedExpense.expenseDate).toLocaleDateString("en-IN")}`
            : undefined
        }
        maxWidth="lg"
      >
        {selectedExpense && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-[10px] uppercase text-slate-500">Amount</p>
                <p className="font-mono text-sm font-bold text-slate-900">{formatInr(selectedExpense.amount)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Payment Method</p>
                <p className="font-semibold text-slate-800">{formatMethodLabel(selectedExpense.paymentMethod)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Status</p>
                <Badge variant={selectedExpense.status === "REVERSED" ? "danger" : "success"} size="sm">
                  {selectedExpense.status}
                </Badge>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3 space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Payee</span>
                <span className="font-semibold text-slate-900">{selectedExpense.paidTo || "-"}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Reference / UTR</span>
                <span className="font-mono text-slate-800">{selectedExpense.paymentReference || "-"}</span>
              </div>
              <div className="pt-1 border-t border-slate-100">
                <span className="text-slate-500 block">Description</span>
                <span className="text-slate-900">{selectedExpense.description}</span>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 flex flex-wrap justify-between gap-2">
              <span>Created by {selectedExpense.createdByName} on {new Date(selectedExpense.createdAt).toLocaleString("en-IN")}</span>
              <span>Updated {new Date(selectedExpense.updatedAt).toLocaleString("en-IN")}</span>
            </div>

            {selectedExpense.status === "REVERSED" && selectedExpense.reversal && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-800">
                Reversed by {selectedExpense.reversal.reversedByName} on{" "}
                {new Date(selectedExpense.reversal.reversedAt).toLocaleDateString("en-IN")}:{" "}
                {selectedExpense.reversal.reason}
              </div>
            )}
          </div>
        )}
      </Dialog>

      <DateRangeDialog
        open={customRangeOpen}
        onOpenChange={setCustomRangeOpen}
        startDate={startDate}
        endDate={endDate}
        onApply={(fromYmd, toYmd) => {
          setStartDate(fromYmd);
          setEndDate(toYmd);
          setPeriodPreset("CUSTOM");
          setPage(1);
        }}
        onClear={() => {
          setStartDate("");
          setEndDate("");
          setPeriodPreset("ALL");
          setPage(1);
        }}
      />
    </div>
  );
}
