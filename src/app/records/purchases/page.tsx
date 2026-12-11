"use client";

import * as React from "react";
import Link from "next/link";
import {
  FolderArchive,
  Search,
  RefreshCw,
  Eye,
  X,
  ChevronDown,
  ChevronUp,
  Calendar,
} from "lucide-react";
import { DayPicker, type DateRange } from "react-day-picker";
import "react-day-picker/style.css";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog } from "@/components/ui/dialog";

type DatePeriodPreset = "ALL" | "TODAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";

function getKolkataTodayYmd(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getThisWeekRangeYmd(): { startDate: string; endDate: string } {
  const todayYmd = getKolkataTodayYmd();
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

function getThisMonthRangeYmd(): { startDate: string; endDate: string } {
  const todayYmd = getKolkataTodayYmd();
  const [y, m] = todayYmd.split("-").map(Number);
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const lastDay = new Date(Date.UTC(y, m, 0));
  return {
    startDate: firstDay.toISOString().slice(0, 10),
    endDate: lastDay.toISOString().slice(0, 10),
  };
}

function formatDDMMYYYY(ymd: string | undefined | null): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "-";
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

function ymdToLocalDate(ymd: string): Date | undefined {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return undefined;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function localDateToYmd(date: Date | undefined): string {
  if (!date) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatINR(value: number | undefined | null): string {
  const num = Number(value || 0);
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string | Date | undefined | null): string {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatStatusLabel(status: string | undefined | null): string {
  if (!status) return "-";
  return status.replace(/_/g, " ");
}

function getReceiptVariant(status: string | undefined): "success" | "danger" | "warning" | "neutral" {
  if (status === "RECEIVED") return "success";
  if (status === "CANCELLED") return "danger";
  if (status === "PARTIALLY_RECEIVED" || status === "PENDING_RECEIPT") return "warning";
  return "neutral";
}

function getPaymentVariant(status: string | undefined): "success" | "danger" | "warning" {
  if (status === "PAID") return "success";
  if (status === "PARTIALLY_PAID") return "warning";
  return "danger";
}

function getDestinationNames(purchase: any): string[] {
  const names = new Set<string>();
  for (const r of purchase.receipts || []) {
    if (r.items && r.items.length > 0) {
      for (const ri of r.items) {
        if (Array.isArray(ri.destinationAllocations) && ri.destinationAllocations.length > 0) {
          for (const alloc of ri.destinationAllocations) {
            names.add(alloc.destinationLocationName || "Location");
          }
        } else {
          names.add(ri.destinationLocationName || r.destinationLocationName || "Retail / Legacy");
        }
      }
    } else if (r.destinationLocationName) {
      names.add(r.destinationLocationName);
    }
  }
  return Array.from(names);
}

export default function PurchaseRecordsPage() {
  const [purchases, setPurchases] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("ALL");
  const [paymentStatus, setPaymentStatus] = React.useState("ALL");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [periodPreset, setPeriodPreset] = React.useState<DatePeriodPreset>("ALL");
  const [customPickerOpen, setCustomPickerOpen] = React.useState(false);
  const [draftRange, setDraftRange] = React.useState<DateRange | undefined>(undefined);
  const [rangeError, setRangeError] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalCount, setTotalCount] = React.useState(0);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [expandedCards, setExpandedCards] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (status !== "ALL") params.set("status", status);
        if (paymentStatus !== "ALL") params.set("paymentStatus", paymentStatus);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        const res = await fetch(`/api/purchases?${params.toString()}`, { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          setPurchases(json.data.purchases || []);
          setTotalPages(json.data.totalPages || 1);
          setTotalCount(json.data.totalCount || 0);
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
  }, [page, search, status, paymentStatus, startDate, endDate, refreshKey]);

  const hasActiveFilters =
    search.trim() !== "" ||
    status !== "ALL" ||
    paymentStatus !== "ALL" ||
    startDate !== "" ||
    endDate !== "";

  const clearFilters = () => {
    setSearch("");
    setStatus("ALL");
    setPaymentStatus("ALL");
    setStartDate("");
    setEndDate("");
    setPeriodPreset("ALL");
    setDraftRange(undefined);
    setRangeError(null);
    setPage(1);
  };

  const applyQuickPeriod = (preset: "TODAY" | "THIS_WEEK" | "THIS_MONTH") => {
    if (periodPreset === preset) {
      setStartDate("");
      setEndDate("");
      setPeriodPreset("ALL");
      setPage(1);
      return;
    }
    if (preset === "TODAY") {
      const today = getKolkataTodayYmd();
      setStartDate(today);
      setEndDate(today);
    } else if (preset === "THIS_WEEK") {
      const week = getThisWeekRangeYmd();
      setStartDate(week.startDate);
      setEndDate(week.endDate);
    } else {
      const month = getThisMonthRangeYmd();
      setStartDate(month.startDate);
      setEndDate(month.endDate);
    }
    setPeriodPreset(preset);
    setPage(1);
  };

  const openCustomPicker = () => {
    setDraftRange({
      from: ymdToLocalDate(startDate),
      to: ymdToLocalDate(endDate),
    });
    setRangeError(null);
    setCustomPickerOpen(true);
  };

  const handleApplyCustomRange = () => {
    if (!draftRange?.from) {
      setRangeError("Please select a start date.");
      return;
    }
    const fromDate = draftRange.from;
    const toDate = draftRange.to || draftRange.from;
    if (toDate < fromDate) {
      setRangeError("End date cannot be earlier than start date.");
      return;
    }
    setStartDate(localDateToYmd(fromDate));
    setEndDate(localDateToYmd(toDate));
    setPeriodPreset("CUSTOM");
    setRangeError(null);
    setCustomPickerOpen(false);
    setPage(1);
  };

  const handleClearCustomRange = () => {
    setDraftRange(undefined);
    setRangeError(null);
    setStartDate("");
    setEndDate("");
    setPeriodPreset("ALL");
    setCustomPickerOpen(false);
    setPage(1);
  };

  const pageTotals = React.useMemo(() => {
    return purchases.reduce(
      (acc, p) => {
        acc.grandTotal += Number(p.grandTotal || 0);
        acc.amountPaid += Number(p.amountPaid || 0);
        acc.outstanding += Number(p.outstandingAmount ?? p.balanceDue ?? 0);
        return acc;
      },
      { grandTotal: 0, amountPaid: 0, outstanding: 0 }
    );
  }, [purchases]);

  const toggleCardDetails = (id: string) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="min-w-0 w-full max-w-full space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <FolderArchive className="h-6 w-6 text-[#176B3A] shrink-0" />
            <span>Purchase Reports</span>
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Complete distributor purchase report including ordered, received, pending quantities, destination locations, and payment status.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={loading}
          className="self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Report Tabs Navigation */}
      <RecordsNav />

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Total Purchase Records
          </p>
          <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {loading ? "-" : totalCount.toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Showing {purchases.length} on page {page}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Page Purchase Value
          </p>
          <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {loading ? "-" : formatINR(pageTotals.grandTotal)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Current page grand total</p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 px-4 py-3 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#176B3A]">
            Page Amount Paid
          </p>
          <p className="text-lg sm:text-xl font-bold text-[#176B3A] mt-1 tabular-nums">
            {loading ? "-" : formatINR(pageTotals.amountPaid)}
          </p>
          <p className="text-[11px] text-emerald-700/70 mt-0.5">Settled on visible records</p>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/40 px-4 py-3 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
            Page Outstanding
          </p>
          <p className="text-lg sm:text-xl font-bold text-rose-700 mt-1 tabular-nums">
            {loading ? "-" : formatINR(pageTotals.outstanding)}
          </p>
          <p className="text-[11px] text-rose-700/70 mt-0.5">Payable on visible records</p>
        </div>
      </div>

      {/* Filters & Report Table Card */}
      <Card className="border-slate-200 shadow-xs overflow-hidden min-w-0">
        <CardHeader className="p-4 border-b border-slate-200 bg-slate-50/60">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end gap-3">
            {/* Search */}
            <div className="sm:col-span-2 lg:flex-1 lg:min-w-[220px] lg:max-w-xs">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Search
              </label>
              <div className="relative">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="PO #, invoice # or supplier..."
                  aria-label="Search by PO number, invoice number or supplier"
                  className="w-full h-9 rounded-md border border-slate-300 bg-white pl-9 pr-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#176B3A]/20 focus:border-[#176B3A]"
                />
              </div>
            </div>

            {/* Receipt Status */}
            <div className="w-full lg:w-44">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Receipt Status
              </label>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by receipt status"
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]/20 focus:border-[#176B3A]"
              >
                <option value="ALL">All Receipt Statuses</option>
                <option value="PENDING_RECEIPT">Pending Receipt</option>
                <option value="PARTIALLY_RECEIVED">Partially Received</option>
                <option value="RECEIVED">Received</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            {/* Payment Status */}
            <div className="w-full lg:w-40">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Payment Status
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => {
                  setPaymentStatus(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by payment status"
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]/20 focus:border-[#176B3A]"
              >
                <option value="ALL">All Payment Statuses</option>
                <option value="UNPAID">Unpaid</option>
                <option value="PARTIALLY_PAID">Partially Paid</option>
                <option value="PAID">Paid</option>
              </select>
            </div>

            {/* Quick Date Period Filter */}
            <div className="sm:col-span-2 lg:w-auto">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Date Period
              </label>
              <div className="inline-flex flex-wrap items-center rounded-md border border-slate-300 bg-white p-0.5 gap-0.5">
                {(
                  [
                    { key: "TODAY", label: "Today" },
                    { key: "THIS_WEEK", label: "This Week" },
                    { key: "THIS_MONTH", label: "This Month" },
                  ] as const
                ).map((opt) => {
                  const active = periodPreset === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => applyQuickPeriod(opt.key)}
                      className={`h-8 px-2.5 rounded text-xs font-medium transition-colors ${
                        active
                          ? "bg-[#176B3A] text-white"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={openCustomPicker}
                  className={`h-8 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                    periodPreset === "CUSTOM"
                      ? "bg-[#176B3A] text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Custom</span>
                </button>
              </div>
            </div>

            {/* Clear Filters */}
            <div className="sm:col-span-2 lg:w-auto flex items-center justify-between lg:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={clearFilters}
                disabled={!hasActiveFilters}
                className="h-9 text-xs px-3 text-slate-600 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5 mr-1" />
                Clear Filters
              </Button>
            </div>
          </div>

          {periodPreset !== "ALL" && startDate && endDate && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#176B3A]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-medium">
                <Calendar className="h-3 w-3" />
                {periodPreset === "TODAY"
                  ? `Today: ${formatDDMMYYYY(startDate)}`
                  : periodPreset === "THIS_WEEK"
                    ? `This Week: ${formatDDMMYYYY(startDate)} – ${formatDDMMYYYY(endDate)}`
                    : periodPreset === "THIS_MONTH"
                      ? `This Month: ${formatDDMMYYYY(startDate)} – ${formatDDMMYYYY(endDate)}`
                      : `Custom: ${formatDDMMYYYY(startDate)} – ${formatDDMMYYYY(endDate)}`}
              </span>
            </div>
          )}
        </CardHeader>

        {/* Custom Calendar Date-Range Picker Dialog */}
        <Dialog
          open={customPickerOpen}
          onOpenChange={setCustomPickerOpen}
          title="Select Date Range"
          description="Choose a start and end date to filter purchase records."
          maxWidth="sm"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                  From Date
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {draftRange?.from ? formatDDMMYYYY(localDateToYmd(draftRange.from)) : "Select start"}
                </span>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                  To Date
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {draftRange?.to
                    ? formatDDMMYYYY(localDateToYmd(draftRange.to))
                    : draftRange?.from
                      ? formatDDMMYYYY(localDateToYmd(draftRange.from))
                      : "Select end"}
                </span>
              </div>
            </div>

            <div
              className="flex justify-center rounded-lg border border-slate-200 bg-white p-2 overflow-x-auto"
              style={
                {
                  "--rdp-accent-color": "#176B3A",
                  "--rdp-accent-background-color": "#ecfdf5",
                  "--rdp-range_middle-background-color": "#dcfce7",
                  "--rdp-range_middle-color": "#14532d",
                } as React.CSSProperties
              }
            >
              <DayPicker
                mode="range"
                selected={draftRange}
                onSelect={(range) => {
                  setDraftRange(range);
                  setRangeError(null);
                }}
              />
            </div>

            {rangeError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {rangeError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearCustomRange}
                className="text-xs"
              >
                Clear
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCustomPickerOpen(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleApplyCustomRange}
                  className="text-xs bg-[#176B3A] hover:bg-[#12552e] text-white"
                >
                  Apply
                </Button>
              </div>
            </div>
          </div>
        </Dialog>

        <CardContent className="p-0">
          {/* Compact Desktop Table */}
          <div className="hidden md:block w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs text-slate-700">
              <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Purchase #</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Date</th>
                  <th className="px-2.5 py-2.5">Supplier</th>
                  <th className="px-2.5 py-2.5">Products</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Ord / Rec / Pend</th>
                  <th className="px-2.5 py-2.5">Destination</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Receipt Status</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap text-right">Grand Total</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={9} className="px-3 py-3">
                        <Skeleton className="h-9 w-full" />
                      </td>
                    </tr>
                  ))
                ) : purchases.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-sm text-slate-500">
                      No purchases found matching the selected filters.
                    </td>
                  </tr>
                ) : (
                  purchases.map((p) => {
                    const rowId = p.id || p._id;
                    const destNames = getDestinationNames(p);
                    const grnCount = (p.receipts || []).length;
                    const taxAmt = Number(p.taxAmount ?? p.taxTotal ?? 0);
                    const discAmt = Number(p.discountAmount ?? p.discountTotal ?? 0);
                    const grandTotal = Number(p.grandTotal || 0);
                    const subtotal = Number(
                      p.subtotal ?? Math.max(0, grandTotal - taxAmt + discAmt)
                    );
                    const paidAmt = Number(p.amountPaid || 0);
                    const outstandingAmt = Number(p.outstandingAmount ?? p.balanceDue ?? 0);
                    const isExpanded = Boolean(expandedCards[rowId]);

                    return (
                      <React.Fragment key={rowId}>
                        <tr className="hover:bg-slate-50/80 align-top transition-colors">
                          {/* Purchase Number */}
                          <td className="px-2.5 py-2.5 whitespace-nowrap font-mono text-xs font-bold text-[#176B3A]">
                            {p.purchaseNumber}
                          </td>

                          {/* Purchase Date */}
                          <td className="px-2.5 py-2.5 whitespace-nowrap text-[11px] text-slate-600 tabular-nums">
                            {formatDate(p.purchaseDate)}
                          </td>

                          {/* Supplier */}
                          <td className="px-2.5 py-2.5 max-w-[160px]">
                            <div className="font-semibold text-slate-900 leading-snug break-words">
                              {p.supplierSnapshot?.name || "-"}
                            </div>
                          </td>

                          {/* Products */}
                          <td className="px-2.5 py-2.5 max-w-[180px]">
                            <div className="space-y-1">
                              {(p.items || []).map((it: any, idx: number) => (
                                <div
                                  key={idx}
                                  className="text-[11px] font-medium text-slate-800 leading-snug truncate"
                                  title={`${it.productSnapshot?.name || "Unnamed Product"}${
                                    it.productSnapshot?.brand ? ` (${it.productSnapshot.brand})` : ""
                                  }`}
                                >
                                  {it.productSnapshot?.name || "Unnamed Product"}
                                </div>
                              ))}
                            </div>
                          </td>

                          {/* Ordered / Received / Pending Quantities */}
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            <div className="space-y-1">
                              {(p.items || []).map((it: any, idx: number) => {
                                const ordered = Number(it.orderedQty || 0);
                                const received = Number(it.receivedQty || 0);
                                const pending = Math.max(0, ordered - received);
                                return (
                                  <div
                                    key={idx}
                                    className="text-[11px] font-mono tabular-nums text-slate-600 leading-snug"
                                  >
                                    <span>{ordered}</span>
                                    <span className="text-slate-300"> / </span>
                                    <span className="text-emerald-700 font-medium">{received}</span>
                                    <span className="text-slate-300"> / </span>
                                    <span className={pending > 0 ? "text-amber-700 font-semibold" : "text-slate-500"}>
                                      {pending}
                                    </span>
                                    <span className="text-slate-400 uppercase ml-1">{it.unit || ""}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </td>

                          {/* Destination */}
                          <td className="px-2.5 py-2.5 max-w-[140px]">
                            <div className="text-[11px] font-medium text-slate-700 leading-snug break-words">
                              {destNames.length > 0 ? destNames.join(", ") : "Pending Inward"}
                            </div>
                          </td>

                          {/* Receipt Status */}
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            <Badge variant={getReceiptVariant(p.status)} size="sm">
                              {formatStatusLabel(p.status)}
                            </Badge>
                          </td>

                          {/* Grand Total */}
                          <td className="px-2.5 py-2.5 text-right whitespace-nowrap font-bold text-slate-900 tabular-nums">
                            {formatINR(grandTotal)}
                          </td>

                          {/* Actions */}
                          <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => toggleCardDetails(rowId)}
                                className="h-7 px-2 text-[11px] text-slate-600 hover:text-slate-900"
                                aria-expanded={isExpanded}
                                title={isExpanded ? "Hide details" : "Show details"}
                              >
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </Button>
                              <Link href={`/purchases/${rowId}`}>
                                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-[#176B3A]">
                                  <Eye className="h-3.5 w-3.5 mr-1" />
                                  View
                                </Button>
                              </Link>
                            </div>
                          </td>
                        </tr>

                        {/* Expandable Secondary Details Row */}
                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={9} className="px-4 py-3 border-t border-slate-200/80">
                              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                                {/* Supplier Invoice & Meta */}
                                <div className="rounded-md border border-slate-200 bg-white p-3 space-y-1.5">
                                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                    Invoice Particulars
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <span className="text-slate-500">Supplier Invoice #:</span>
                                    <span className="font-mono font-medium text-slate-800">
                                      {p.supplierInvoiceNumber || "-"}
                                    </span>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <span className="text-slate-500">Invoice Date:</span>
                                    <span className="text-slate-800">
                                      {formatDate(p.supplierInvoiceDate)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between gap-2">
                                    <span className="text-slate-500">GRN Count:</span>
                                    <span className="font-medium text-slate-800 tabular-nums">
                                      {grnCount} GRN{grnCount === 1 ? "" : "s"}
                                    </span>
                                  </div>
                                </div>

                                {/* Financial Breakdown */}
                                <div className="rounded-md border border-slate-200 bg-white p-3 space-y-1.5 tabular-nums">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                      Financial Breakdown
                                    </span>
                                    <Badge variant={getPaymentVariant(p.paymentStatus)} size="sm">
                                      {formatStatusLabel(p.paymentStatus)}
                                    </Badge>
                                  </div>
                                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">Subtotal:</span>
                                      <span className="font-medium text-slate-800">{formatINR(subtotal)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">Discount:</span>
                                      <span className="font-medium text-slate-800">{formatINR(discAmt)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">GST:</span>
                                      <span className="font-medium text-slate-800">{formatINR(taxAmt)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">Grand Total:</span>
                                      <span className="font-bold text-slate-900">{formatINR(grandTotal)}</span>
                                    </div>
                                    <div className="flex justify-between pt-1 border-t border-slate-100">
                                      <span className="text-slate-500">Paid:</span>
                                      <span className="font-semibold text-[#176B3A]">{formatINR(paidAmt)}</span>
                                    </div>
                                    <div className="flex justify-between pt-1 border-t border-slate-100">
                                      <span className="text-slate-500">Outstanding:</span>
                                      <span className={`font-semibold ${outstandingAmt > 0 ? "text-rose-700" : "text-slate-600"}`}>
                                        {formatINR(outstandingAmt)}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* GRN History & Destination Allocation Breakdown */}
                                <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
                                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                    GRN &amp; Destination Allocation
                                  </div>
                                  {grnCount === 0 ? (
                                    <p className="text-[11px] text-slate-400">
                                      No GRNs recorded yet. Goods are pending inward.
                                    </p>
                                  ) : (
                                    <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                                      {(p.receipts || []).map((rec: any, rIdx: number) => (
                                        <div
                                          key={rIdx}
                                          className="border-b border-slate-100 pb-1.5 last:border-0 last:pb-0 space-y-1 text-[11px]"
                                        >
                                          <div className="flex items-center justify-between font-medium">
                                            <span className="font-mono text-[#176B3A]">{rec.receiptNumber}</span>
                                            <span className="text-slate-400">{formatDate(rec.receiptDate)}</span>
                                          </div>
                                          {(rec.items || []).map((ri: any, riIdx: number) => (
                                            <div key={riIdx} className="flex flex-wrap justify-between gap-1 text-slate-600">
                                              <span className="truncate max-w-[140px]">
                                                {ri.productName || "Item"} ({ri.receivedQty})
                                              </span>
                                              <span className="font-medium text-slate-800">
                                                {Array.isArray(ri.destinationAllocations) &&
                                                ri.destinationAllocations.length > 0
                                                  ? ri.destinationAllocations
                                                      .map(
                                                        (a: any) =>
                                                          `${a.destinationLocationName || "Loc"}: ${a.quantity}`
                                                      )
                                                      .join(" | ")
                                                  : ri.destinationLocationName ||
                                                    rec.destinationLocationName ||
                                                    "Retail / Legacy"}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Structured Cards */}
          <div className="md:hidden divide-y divide-slate-200 bg-white">
            {loading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-36 w-full rounded-lg" />
                ))}
              </div>
            ) : purchases.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500">
                No purchases found matching the selected filters.
              </div>
            ) : (
              purchases.map((p) => {
                const rowId = p.id || p._id;
                const destNames = getDestinationNames(p);
                const grnCount = (p.receipts || []).length;
                const taxAmt = Number(p.taxAmount ?? p.taxTotal ?? 0);
                const discAmt = Number(p.discountAmount ?? p.discountTotal ?? 0);
                const grandTotal = Number(p.grandTotal || 0);
                const subtotal = Number(
                  p.subtotal ?? Math.max(0, grandTotal - taxAmt + discAmt)
                );
                const paidAmt = Number(p.amountPaid || 0);
                const outstandingAmt = Number(p.outstandingAmount ?? p.balanceDue ?? 0);
                const isExpanded = Boolean(expandedCards[rowId]);

                return (
                  <div key={rowId} className="p-4 space-y-3 text-xs">
                    {/* 1. Purchase #, Supplier, Invoice # & Dates */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-sm font-bold text-[#176B3A]">
                          {p.purchaseNumber}
                        </div>
                        <div className="font-semibold text-slate-900 mt-0.5 break-words">
                          {p.supplierSnapshot?.name || "-"}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          Inv #: {p.supplierInvoiceNumber || "-"}
                        </div>
                      </div>
                      <div className="text-right shrink-0 text-[11px] text-slate-500">
                        <div>PO: {formatDate(p.purchaseDate)}</div>
                        <div>Inv: {formatDate(p.supplierInvoiceDate)}</div>
                      </div>
                    </div>

                    {/* 2. Ordered / Received / Pending Quantities */}
                    <div className="rounded-md bg-slate-50 border border-slate-200/80 p-2.5 space-y-1.5">
                      {(p.items || []).map((it: any, idx: number) => {
                        const ordered = Number(it.orderedQty || 0);
                        const received = Number(it.receivedQty || 0);
                        const pending = Math.max(0, ordered - received);
                        return (
                          <div
                            key={idx}
                            className="pb-1.5 border-b border-slate-200/70 last:border-0 last:pb-0"
                          >
                            <div className="font-medium text-slate-800">
                              {it.productSnapshot?.name || "Unnamed Product"}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] font-mono tabular-nums text-slate-600">
                              <span>Ord: {ordered}</span>
                              <span className="text-emerald-700">Rec: {received}</span>
                              <span className={pending > 0 ? "text-amber-700 font-semibold" : "text-slate-500"}>
                                Pend: {pending}
                              </span>
                              <span className="text-slate-400 uppercase">{it.unit || "-"}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* 3. Destination Locations & Receipt Status */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] text-slate-600">
                        <span className="text-slate-400">Dest: </span>
                        <span className="font-medium text-slate-800">
                          {destNames.length > 0 ? destNames.join(", ") : "Pending Inward"}
                        </span>
                        <span className="text-slate-400"> · {grnCount} GRN(s)</span>
                      </div>
                      <Badge variant={getReceiptVariant(p.status)} size="sm">
                        {formatStatusLabel(p.status)}
                      </Badge>
                    </div>

                    {/* 4. Grand Total, Paid & Outstanding */}
                    <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-200 p-2.5 text-center tabular-nums">
                      <div>
                        <div className="text-[10px] uppercase text-slate-400">Grand Total</div>
                        <div className="font-bold text-slate-900 mt-0.5">{formatINR(grandTotal)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-slate-400">Paid</div>
                        <div className="font-semibold text-[#176B3A] mt-0.5">{formatINR(paidAmt)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-slate-400">Outstanding</div>
                        <div className={`font-semibold mt-0.5 ${outstandingAmt > 0 ? "text-rose-700" : "text-slate-600"}`}>
                          {formatINR(outstandingAmt)}
                        </div>
                      </div>
                    </div>

                    {/* Expandable Financial & Receipt Breakdown */}
                    {isExpanded && (
                      <div className="rounded-md bg-slate-50 border border-slate-200 p-2.5 space-y-1 text-[11px] text-slate-600 tabular-nums">
                        <div className="flex justify-between">
                          <span>Subtotal</span>
                          <span className="font-medium text-slate-800">{formatINR(subtotal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Discount</span>
                          <span className="font-medium text-slate-800">{formatINR(discAmt)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>GST</span>
                          <span className="font-medium text-slate-800">{formatINR(taxAmt)}</span>
                        </div>
                        <div className="flex justify-between pt-1 border-t border-slate-200">
                          <span>Payment Status</span>
                          <Badge variant={getPaymentVariant(p.paymentStatus)} size="sm">
                            {formatStatusLabel(p.paymentStatus)}
                          </Badge>
                        </div>
                      </div>
                    )}

                    {/* Card Footer Actions */}
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => toggleCardDetails(rowId)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" /> Hide Details
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" /> Financial Details
                          </>
                        )}
                      </button>
                      <Link
                        href={`/purchases/${rowId}`}
                        className="inline-flex items-center gap-1 text-[#176B3A] font-semibold hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Details
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="p-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="h-7 text-xs"
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="h-7 text-xs"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

