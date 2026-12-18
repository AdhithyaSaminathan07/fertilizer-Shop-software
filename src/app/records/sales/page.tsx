"use client";

import * as React from "react";
import Link from "next/link";
import {
  TrendingUp,
  Receipt,
  CreditCard,
  AlertTriangle,
  Search,
  RefreshCw,
  Eye,
  FileText,
  Printer,
  Calendar,
  SlidersHorizontal,
  X,
  User,
  Layers,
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
import { EmptyState } from "@/components/ui/empty-state";
import {
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
  formatDDMMYYYY,
} from "@/lib/date-periods";

type SalesPeriodPreset = "ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";

function getKolkataYesterdayYmd(): string {
  const todayYmd = getKolkataTodayYmd();
  const [y, m, d] = todayYmd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

function getSalePaidAndOutstanding(s: any) {
  const grandTotal = Math.max(0, Number(s.grandTotal || 0));
  const outstanding = Math.max(0, Number(s.outstandingAmount || 0));
  const paid = Math.max(0, Math.round((grandTotal - outstanding + Number.EPSILON) * 100) / 100);
  return { grandTotal, paid, outstanding };
}

function getPaymentStatusBadge(s: any) {
  if (s.status === "CANCELLED") {
    return (
      <Badge variant="danger" size="sm">
        CANCELLED
      </Badge>
    );
  }
  const { grandTotal, outstanding } = getSalePaidAndOutstanding(s);
  if (outstanding <= 0.009) {
    return (
      <Badge variant="success" size="sm">
        PAID
      </Badge>
    );
  }
  if (outstanding < grandTotal) {
    return (
      <Badge variant="warning" size="sm">
        PARTIAL
      </Badge>
    );
  }
  return (
    <Badge variant="danger" size="sm">
      UNPAID
    </Badge>
  );
}

function formatMethodLabel(method?: string) {
  if (!method) return "-";
  if (method === "BANK_TRANSFER") return "Bank Transfer";
  if (method === "UPI") return "UPI";
  return method.charAt(0) + method.slice(1).toLowerCase();
}

export default function SalesReportsPage() {
  const [sales, setSales] = React.useState<any[]>([]);
  const [summary, setSummary] = React.useState({
    totalSales: 0,
    totalBills: 0,
    amountCollected: 0,
    outstandingBalance: 0,
  });
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [paymentStatus, setPaymentStatus] = React.useState("ALL");
  const [paymentMethod, setPaymentMethod] = React.useState("ALL");
  const [periodPreset, setPeriodPreset] = React.useState<SalesPeriodPreset>("ALL");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [customRangeOpen, setCustomRangeOpen] = React.useState(false);
  const [filtersExpanded, setFiltersExpanded] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Invoice details popup state
  const [viewingSale, setViewingSale] = React.useState<any | null>(null);
  const [detailSale, setDetailSale] = React.useState<any | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "20",
          productOnly: "true",
        });
        if (search.trim()) params.set("search", search.trim());
        if (paymentStatus !== "ALL") params.set("paymentStatus", paymentStatus);
        if (paymentMethod !== "ALL") params.set("paymentMethod", paymentMethod);
        if (fromDate) params.set("fromDate", fromDate);
        if (toDate) params.set("toDate", toDate);

        const res = await fetch(`/api/sales?${params.toString()}`, { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          setSales(json.data.sales || []);
          setTotalPages(json.data.pagination?.pages || 1);
          setTotal(json.data.pagination?.total || 0);
          if (json.data.summary) {
            setSummary(json.data.summary);
          }
        }
      } catch {
        // silent
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [page, search, paymentStatus, paymentMethod, fromDate, toDate, refreshKey]);

  async function openInvoiceDetails(sale: any) {
    setViewingSale(sale);
    setDetailSale(null);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/sales/${sale._id}`, { credentials: "same-origin" });
      const json = await res.json();
      if (res.ok && json.success) {
        setDetailSale(json.data?.sale || json.data || sale);
      }
    } catch {
      // keep summary snapshot
    } finally {
      setDetailLoading(false);
    }
  }

  const activeFilterCount =
    (paymentStatus !== "ALL" ? 1 : 0) +
    (paymentMethod !== "ALL" ? 1 : 0) +
    (periodPreset !== "ALL" ? 1 : 0);

  function clearAllFilters() {
    setSearch("");
    setPaymentStatus("ALL");
    setPaymentMethod("ALL");
    setPeriodPreset("ALL");
    setFromDate("");
    setToDate("");
    setPage(1);
  }

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Sales Reports
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track sales invoices, collections and outstanding balances.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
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

      {/* Report Navigation Tabs */}
      <RecordsNav />

      {/* KPI Summary Cards (2 cols on mobile, 4 cols on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
              Total Sales
            </p>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#176B3A] flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-slate-900 truncate">
            ₹{summary.totalSales.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
        </Card>

        <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
              Total Bills
            </p>
            <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Receipt className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-bold text-slate-900 truncate">
            {summary.totalBills}
          </p>
        </Card>

        <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
              Amount Collected
            </p>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CreditCard className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-emerald-700 truncate">
            ₹{summary.amountCollected.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
        </Card>

        <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
              Outstanding Balance
            </p>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-amber-700 truncate">
            ₹{summary.outstandingBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
        </Card>
      </div>

      {/* Compact Search & Filters */}
      <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search invoice #, customer name, or phone..."
              className="pl-9 h-9 w-full bg-slate-50 border-slate-200 text-xs sm:text-sm"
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
                <span className="ml-0.5 rounded-full bg-white/25 px-1.5 py-0.2 text-[10px] font-bold">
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

        {/* Date Preset Chips (horizontally scrollable without page overflow) */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 min-w-0">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "TODAY", label: "Today" },
                { key: "YESTERDAY", label: "Yesterday" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  if (opt.key === "ALL") {
                    setFromDate("");
                    setToDate("");
                    setPeriodPreset("ALL");
                  } else if (opt.key === "TODAY") {
                    const today = getKolkataTodayYmd();
                    setFromDate(today);
                    setToDate(today);
                    setPeriodPreset("TODAY");
                  } else if (opt.key === "YESTERDAY") {
                    const yest = getKolkataYesterdayYmd();
                    setFromDate(yest);
                    setToDate(yest);
                    setPeriodPreset("YESTERDAY");
                  } else if (opt.key === "THIS_WEEK") {
                    const week = getKolkataThisWeekRangeYmd();
                    setFromDate(week.startDate);
                    setToDate(week.endDate);
                    setPeriodPreset("THIS_WEEK");
                  } else {
                    const month = getKolkataThisMonthRangeYmd();
                    setFromDate(month.startDate);
                    setToDate(month.endDate);
                    setPeriodPreset("THIS_MONTH");
                  }
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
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
              className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 transition-colors shrink-0 ${
                periodPreset === "CUSTOM"
                  ? "bg-[#176B3A] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Calendar className="w-3 h-3" />
              <span>Custom</span>
            </button>
          </div>

          {periodPreset !== "ALL" && fromDate && toDate && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-[#176B3A] shrink-0">
              {formatDDMMYYYY(fromDate)} – {formatDDMMYYYY(toDate)}
            </span>
          )}
        </div>

        {/* Collapsible Advanced Filters on Mobile, Always Visible on Desktop */}
        <div className={`${filtersExpanded ? "block" : "hidden"} lg:block pt-2.5 border-t border-slate-100 space-y-2.5`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Status:
              </span>
              {(
                [
                  { key: "ALL", label: "All" },
                  { key: "PAID", label: "Paid" },
                  { key: "PARTIALLY_PAID", label: "Partially Paid" },
                  { key: "UNPAID", label: "Unpaid" },
                ] as const
              ).map((pst) => (
                <button
                  key={pst.key}
                  type="button"
                  onClick={() => {
                    setPaymentStatus(pst.key);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                    paymentStatus === pst.key
                      ? "bg-[#176B3A] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {pst.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Method:
              </span>
              {(
                [
                  { key: "ALL", label: "All" },
                  { key: "CASH", label: "Cash" },
                  { key: "UPI", label: "UPI" },
                  { key: "BANK_TRANSFER", label: "Bank Transfer" },
                  { key: "SPLIT", label: "Split" },
                  { key: "CREDIT", label: "Credit" },
                ] as const
              ).map((pm) => (
                <button
                  key={pm.key}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(pm.key);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                    paymentMethod === pm.key
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Sales Records */}
      {loading ? (
        <Card className="p-10 text-center text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[#176B3A]" />
          <p className="text-sm">Loading sales invoices...</p>
        </Card>
      ) : sales.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" />}
          title="No product sales found"
          description={
            search || activeFilterCount > 0
              ? "No product sales match your selected filters. Try clearing filters or changing the date range."
              : "Completed product sales invoices will appear here."
          }
          action={
            activeFilterCount > 0 || search ? (
              <Button variant="outline" onClick={clearAllFilters}>
                Clear Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Desktop Table View (lg+) */}
          <div className="hidden lg:block">
            <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
              <Table>
                <TableHeader className="bg-slate-50/80">
                  <TableRow>
                    <TableHead className="font-semibold text-slate-700">Invoice Number</TableHead>
                    <TableHead className="font-semibold text-slate-700">Date</TableHead>
                    <TableHead className="font-semibold text-slate-700">Customer</TableHead>
                    <TableHead className="font-semibold text-slate-700">Payment Method</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Grand Total</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Amount Paid</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Outstanding</TableHead>
                    <TableHead className="font-semibold text-slate-700">Payment Status</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((s) => {
                    const { grandTotal, paid, outstanding } = getSalePaidAndOutstanding(s);
                    return (
                      <TableRow key={s._id} className="hover:bg-slate-50/60 transition-colors">
                        <TableCell className="font-mono text-xs font-semibold text-[#176B3A]">
                          <button
                            type="button"
                            onClick={() => openInvoiceDetails(s)}
                            className="hover:underline text-left"
                          >
                            {s.invoiceNumber}
                          </button>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                          {new Date(s.invoiceDate || s.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium text-slate-900">
                            {s.customerSnapshot?.name || "Walk-in Customer"}
                          </div>
                          {s.customerSnapshot?.phone && (
                            <div className="text-[11px] text-slate-400">{s.customerSnapshot.phone}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge variant="neutral" size="sm">
                            {formatMethodLabel(s.payment?.method)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs font-bold text-slate-900">
                          ₹{grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-right text-xs font-semibold text-emerald-700">
                          ₹{paid.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-right text-xs font-bold text-amber-700">
                          ₹{outstanding.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell>{getPaymentStatusBadge(s)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openInvoiceDetails(s)}
                              className="h-7 px-2 text-xs text-[#176B3A]"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              View Details
                            </Button>
                            <Link href={`/billing/${s._id}`}>
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-slate-700">
                                <FileText className="h-3.5 w-3.5 mr-1" />
                                Invoice
                              </Button>
                            </Link>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </div>

          {/* Mobile & Tablet Compact Cards (< lg) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:hidden">
            {sales.map((s) => {
              const { grandTotal, paid, outstanding } = getSalePaidAndOutstanding(s);
              return (
                <Card key={s._id} className="p-3.5 border border-slate-200/80 shadow-xs space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openInvoiceDetails(s)}
                        className="font-mono text-xs font-bold text-[#176B3A] hover:underline text-left"
                      >
                        {s.invoiceNumber}
                      </button>
                      <h2 className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                        {s.customerSnapshot?.name || "Walk-in Customer"}
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {new Date(s.invoiceDate || s.createdAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        {s.customerSnapshot?.phone ? ` · ${s.customerSnapshot.phone}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      {getPaymentStatusBadge(s)}
                      <Badge variant="neutral" size="sm">
                        {formatMethodLabel(s.payment?.method)}
                      </Badge>
                    </div>
                  </div>

                  {/* 3-Column Financial Strip */}
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Grand Total
                      </p>
                      <p className="mt-0.5 truncate text-xs sm:text-sm font-bold text-slate-900">
                        ₹{grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Paid
                      </p>
                      <p className="mt-0.5 truncate text-xs sm:text-sm font-bold text-emerald-700">
                        ₹{paid.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Outstanding
                      </p>
                      <p className="mt-0.5 truncate text-xs sm:text-sm font-bold text-amber-700">
                        ₹{outstanding.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-1 flex items-center justify-end gap-2 border-t border-slate-100">
                    <Link href={`/billing/${s._id}`}>
                      <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs">
                        <FileText className="h-3.5 w-3.5 mr-1" />
                        View Invoice
                      </Button>
                    </Link>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => openInvoiceDetails(s)}
                      className="h-8 px-2.5 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1" />
                      View Details
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
              <span>
                Showing {sales.length} of {total} bills (Page {page} of {totalPages})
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

      <DateRangeDialog
        open={customRangeOpen}
        onOpenChange={setCustomRangeOpen}
        startDate={fromDate}
        endDate={toDate}
        onApply={(fromYmd, toYmd) => {
          setFromDate(fromYmd);
          setToDate(toYmd);
          setPeriodPreset("CUSTOM");
          setPage(1);
        }}
        onClear={() => {
          setFromDate("");
          setToDate("");
          setPeriodPreset("ALL");
          setPage(1);
        }}
      />

      {/* Invoice Details Popup */}
      <Dialog
        open={Boolean(viewingSale)}
        onOpenChange={(open) => {
          if (!open) {
            setViewingSale(null);
            setDetailSale(null);
          }
        }}
        title={viewingSale ? `Invoice ${viewingSale.invoiceNumber}` : "Invoice Details"}
        description={
          viewingSale
            ? new Date(viewingSale.invoiceDate || viewingSale.createdAt).toLocaleString("en-IN")
            : undefined
        }
        maxWidth="xl"
      >
        {viewingSale && (() => {
          const s = detailSale || viewingSale;
          const { grandTotal, paid, outstanding } = getSalePaidAndOutstanding(s);
          const cashAmt = Number(s.payment?.cashAmount || 0);
          const upiAmt = Number(s.payment?.upiAmount || 0);
          const creditAmt = Number(s.payment?.creditAmount || 0);
          const advanceApplied = Number(s.payment?.advanceApplied || 0);

          return (
            <div className="space-y-4 text-xs sm:text-sm max-h-[75dvh] overflow-y-auto pr-1">
              {detailLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#176B3A]" />
                  Loading full invoice details...
                </div>
              )}

              {/* Customer & Status */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#176B3A]" />
                    {s.customerSnapshot?.name || "Walk-in Customer"}
                  </p>
                  {s.customerSnapshot?.phone && (
                    <p className="text-slate-600">Phone: {s.customerSnapshot.phone}</p>
                  )}
                  {s.customerSnapshot?.village && (
                    <p className="text-slate-500">Location: {s.customerSnapshot.village}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="neutral" size="sm">
                    {formatMethodLabel(s.payment?.method)}
                  </Badge>
                  {getPaymentStatusBadge(s)}
                </div>
              </div>

              {/* Product Items */}
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#176B3A]" />
                  Items ({(s.items || []).length})
                </p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                  {(s.items || []).map((it: any, idx: number) => (
                    <div key={idx} className="p-2.5 text-xs flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {it.productSnapshot?.name || "Product"}
                          {it.productSnapshot?.brand ? ` (${it.productSnapshot.brand})` : ""}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {it.quantity} {it.unit || it.productSnapshot?.primaryUnit || "PCS"} × ₹
                          {Number(it.unitPrice || 0).toFixed(2)}
                          {Number(it.discount || 0) > 0 ? ` · Disc ₹${Number(it.discount).toFixed(2)}` : ""}
                          {Number(it.gstAmount || 0) > 0 ? ` · GST ₹${Number(it.gstAmount).toFixed(2)}` : ""}
                        </p>
                      </div>
                      <p className="font-bold text-slate-900 shrink-0">
                        ₹{Number(it.total || 0).toFixed(2)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals & Payment Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 text-xs">
                  <p className="font-bold text-slate-800 pb-1 border-b border-slate-200">
                    Bill Breakdown
                  </p>
                  <div className="flex justify-between text-slate-600 pt-0.5">
                    <span>Subtotal</span>
                    <span className="font-mono">₹{Number(s.subtotal || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Discount</span>
                    <span className="font-mono text-emerald-700">
                      -₹{Number((s.totalDiscount || 0) + (s.invoiceDiscount || 0)).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>GST</span>
                    <span className="font-mono">₹{Number(s.totalGst || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 border-t border-slate-200 pt-1">
                    <span>Grand Total</span>
                    <span className="font-mono text-[#176B3A]">₹{grandTotal.toFixed(2)}</span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 text-xs">
                  <p className="font-bold text-slate-800 pb-1 border-b border-slate-200">
                    Payment &amp; Balance
                  </p>
                  {cashAmt > 0 && (
                    <div className="flex justify-between text-slate-600 pt-0.5">
                      <span>Cash</span>
                      <span className="font-mono">₹{cashAmt.toFixed(2)}</span>
                    </div>
                  )}
                  {upiAmt > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>UPI {s.payment?.upiReference ? `(${s.payment.upiReference})` : ""}</span>
                      <span className="font-mono">₹{upiAmt.toFixed(2)}</span>
                    </div>
                  )}
                  {advanceApplied > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span>Advance Applied</span>
                      <span className="font-mono">₹{advanceApplied.toFixed(2)}</span>
                    </div>
                  )}
                  {creditAmt > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Initial Credit</span>
                      <span className="font-mono">₹{creditAmt.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-emerald-700 border-t border-slate-200 pt-1">
                    <span>Amount Paid</span>
                    <span className="font-mono">₹{paid.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-amber-700">
                    <span>Outstanding Balance</span>
                    <span className="font-mono">₹{outstanding.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  <Link href={`/billing/${s._id}`}>
                    <Button variant="primary" size="sm" leftIcon={<FileText className="w-3.5 h-3.5" />}>
                      View Invoice
                    </Button>
                  </Link>
                  <Link href={`/billing/${s._id}?print=1`} target="_blank">
                    <Button variant="outline" size="sm" leftIcon={<Printer className="w-3.5 h-3.5" />}>
                      Print Invoice
                    </Button>
                  </Link>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setViewingSale(null)}>
                  Close
                </Button>
              </div>
            </div>
          );
        })()}
      </Dialog>
    </div>
  );
}
