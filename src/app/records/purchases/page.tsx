"use client";

import * as React from "react";
import {
  FolderArchive,
  Search,
  RefreshCw,
  Eye,
  X,
  ChevronDown,
  ChevronUp,
  Calendar,
  FileSpreadsheet,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Phone,
  MapPin,
  FileText,
  CreditCard,
  Truck,
  AlertCircle,
} from "lucide-react";
import { DayPicker, type DateRange } from "react-day-picker";
import "react-day-picker/style.css";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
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

function formatINR(value: number | undefined | null, compact = false): string {
  const num = Number(value || 0);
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

function formatDate(value: string | Date | undefined | null): string {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatStatusLabel(status: string | undefined | null): string {
  if (!status) return "-";
  return status.replace(/_/g, " ");
}

function getReceiptVariant(
  status: string | undefined
): "success" | "danger" | "warning" | "neutral" {
  if (status === "RECEIVED") return "success";
  if (status === "CANCELLED") return "danger";
  if (status === "PARTIALLY_RECEIVED" || status === "PENDING_RECEIPT")
    return "warning";
  return "neutral";
}

function getPaymentVariant(
  status: string | undefined
): "success" | "danger" | "warning" {
  if (status === "PAID") return "success";
  if (status === "PARTIALLY_PAID") return "warning";
  return "danger";
}

function getDestinationNames(purchase: any): string[] {
  const names = new Set<string>();
  for (const r of purchase.receipts || []) {
    if (r.items && r.items.length > 0) {
      for (const ri of r.items) {
        if (
          Array.isArray(ri.destinationAllocations) &&
          ri.destinationAllocations.length > 0
        ) {
          for (const alloc of ri.destinationAllocations) {
            names.add(alloc.destinationLocationName || "Location");
          }
        } else {
          names.add(
            ri.destinationLocationName ||
              r.destinationLocationName ||
              "Retail / Legacy"
          );
        }
      }
    } else if (r.destinationLocationName) {
      names.add(r.destinationLocationName);
    }
  }
  return Array.from(names);
}

function csvEscape(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function PurchaseRecordsPage() {
  const [purchases, setPurchases] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("ALL");
  const [paymentStatus, setPaymentStatus] = React.useState("ALL");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [periodPreset, setPeriodPreset] =
    React.useState<DatePeriodPreset>("ALL");
  const [customPickerOpen, setCustomPickerOpen] = React.useState(false);
  const [draftRange, setDraftRange] = React.useState<DateRange | undefined>(
    undefined
  );
  const [rangeError, setRangeError] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalCount, setTotalCount] = React.useState(0);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [expandedCards, setExpandedCards] = React.useState<
    Record<string, boolean>
  >({});

  // Purchase Details Popup state
  const [viewingPurchase, setViewingPurchase] = React.useState<any | null>(
    null
  );
  const [detailPurchase, setDetailPurchase] = React.useState<any | null>(null);
  const [detailPayments, setDetailPayments] = React.useState<any[]>([]);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);

  const openPurchaseDetails = async (purchaseSummary: any) => {
    const rowId = purchaseSummary.id || purchaseSummary._id;
    setViewingPurchase(purchaseSummary);
    setDetailPurchase(null);
    setDetailPayments([]);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/purchases/${rowId}`, {
        credentials: "same-origin",
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data?.purchase) {
        throw new Error(json.error || "Failed to load purchase details");
      }
      const loaded = json.data.purchase;
      setDetailPurchase(loaded);

      const supId = loaded.supplierId || purchaseSummary.supplierId;
      if (supId) {
        try {
          const payRes = await fetch(
            `/api/supplier-payments?supplierId=${encodeURIComponent(
              String(supId)
            )}&limit=50`,
            { credentials: "same-origin" }
          );
          if (payRes.ok) {
            const payJson = await payRes.json();
            const allPayments: any[] = payJson?.data?.payments || [];
            const linked = allPayments.filter(
              (pmt) =>
                pmt.status !== "REVERSED" &&
                Array.isArray(pmt.allocations) &&
                pmt.allocations.some(
                  (a: any) => String(a.purchaseId) === String(rowId)
                )
            );
            setDetailPayments(linked);
          }
        } catch {
          // Non-blocking payment history lookup
        }
      }
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : "Failed to load purchase details"
      );
    } finally {
      setDetailLoading(false);
    }
  };

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "20",
        });
        if (search.trim()) params.set("search", search.trim());
        if (status !== "ALL") params.set("status", status);
        if (paymentStatus !== "ALL") params.set("paymentStatus", paymentStatus);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        const res = await fetch(`/api/purchases?${params.toString()}`, {
          credentials: "same-origin",
        });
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
    const fromD = draftRange.from;
    const toD = draftRange.to || draftRange.from;
    if (toD < fromD) {
      setRangeError("End date cannot be earlier than start date.");
      return;
    }
    setStartDate(localDateToYmd(fromD));
    setEndDate(localDateToYmd(toD));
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

  const handleExportCsv = () => {
    const rows: string[][] = [];
    rows.push(["KASI Agri Agencies - Purchase Report (Visible Page)"]);
    rows.push(["Page", `${page} of ${totalPages}`]);
    rows.push([
      "Purchase Number",
      "Purchase Date",
      "Supplier Name",
      "Supplier Invoice #",
      "Receipt Status",
      "Payment Status",
      "Purchase Amount",
      "Amount Paid",
      "Outstanding Payable",
    ]);

    for (const p of purchases) {
      const grandTotal = Number(p.grandTotal || 0);
      const paidAmt = Number(p.amountPaid || 0);
      const outstandingAmt = Number(p.outstandingAmount ?? p.balanceDue ?? 0);
      rows.push([
        p.purchaseNumber || "",
        formatDate(p.purchaseDate),
        p.supplierSnapshot?.name || "-",
        p.supplierInvoiceNumber || "-",
        formatStatusLabel(p.status),
        formatStatusLabel(p.paymentStatus),
        grandTotal.toFixed(2),
        paidAmt.toFixed(2),
        outstandingAmt.toFixed(2),
      ]);
    }

    const csvContent =
      "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kasi-purchase-report-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-w-0 w-full max-w-full space-y-3.5 pb-24 md:pb-6">
      {/* 1. Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <FolderArchive className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              Purchase Reports
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Track distributor purchases, goods received and supplier payments
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={loading || purchases.length === 0}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#176B3A] mr-1" />
            <span>Export Excel</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            className="h-8 sm:h-9 px-2.5 rounded-xl text-xs"
            title="Refresh"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      {/* Report Tabs Navigation */}
      <RecordsNav />

      {/* 2. Compact 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
        <Card className="p-2.5 sm:p-3 border-slate-200 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-normal sm:tracking-wide text-slate-500 leading-tight">
              Purchase Records
            </p>
            <p className="text-base sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
              {loading ? "—" : totalCount.toLocaleString("en-IN")}
            </p>
            <p className="text-[10px] text-slate-400 truncate">
              Page {page} ({purchases.length} shown)
            </p>
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <FolderArchive className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </Card>

        <Card className="p-2.5 sm:p-3 border-slate-200 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-normal sm:tracking-wide text-slate-500 leading-tight">
              Purchase Value
            </p>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums truncate">
              {loading ? "—" : formatINR(pageTotals.grandTotal, true)}
            </p>
            <p className="text-[10px] text-slate-400 truncate">
              Current page total
            </p>
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </Card>

        <Card className="p-2.5 sm:p-3 border-emerald-200/80 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-normal sm:tracking-wide text-slate-500 leading-tight">
              Amount Paid
            </p>
            <p className="text-base sm:text-lg font-extrabold text-[#176B3A] mt-0.5 tabular-nums truncate">
              {loading ? "—" : formatINR(pageTotals.amountPaid, true)}
            </p>
            <p className="text-[10px] text-slate-400 truncate">
              Current page settled
            </p>
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-50 text-[#2E9D59] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </Card>

        <Card className="p-2.5 sm:p-3 border-amber-200/80 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-normal sm:tracking-wide text-slate-500 leading-tight">
              Outstanding
            </p>
            <p className="text-base sm:text-lg font-extrabold text-amber-700 mt-0.5 tabular-nums truncate">
              {loading ? "—" : formatINR(pageTotals.outstanding, true)}
            </p>
            <p className="text-[10px] text-slate-400 truncate">
              Current page due
            </p>
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        </Card>
      </div>

      {/* 3. Compact Search & Filters */}
      <div className="space-y-2">
        <div className="flex flex-col md:flex-row gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-0">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#176B3A] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search PO #, invoice # or supplier..."
              aria-label="Search by PO number, invoice number or supplier"
              className="w-full h-9 rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Receipt & Payment Status */}
          <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by receipt status"
              className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            >
              <option value="ALL">Receipt: All</option>
              <option value="PENDING_RECEIPT">Pending Receipt</option>
              <option value="PARTIALLY_RECEIVED">Partially Received</option>
              <option value="RECEIVED">Received</option>
              <option value="CANCELLED">Cancelled</option>
            </select>

            <select
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by payment status"
              className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            >
              <option value="ALL">Payment: All</option>
              <option value="UNPAID">Unpaid</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="PAID">Paid</option>
            </select>
          </div>
        </div>

        {/* Date Filter Pills + Clear */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full py-0.5">
            {(
              [
                { key: "TODAY", label: "Today" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => applyQuickPeriod(opt.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors shrink-0 ${
                  periodPreset === opt.key
                    ? "bg-[#176B3A] text-white shadow-2xs"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={openCustomPicker}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 transition-colors shrink-0 ${
                periodPreset === "CUSTOM"
                  ? "bg-[#176B3A] text-white shadow-2xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Calendar className="h-3 w-3" />
              <span>Custom</span>
            </button>

            {periodPreset !== "ALL" && startDate && endDate && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-medium text-[#176B3A] whitespace-nowrap shrink-0">
                {formatDDMMYYYY(startDate)} – {formatDDMMYYYY(endDate)}
              </span>
            )}
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="h-8 text-xs px-2.5 text-slate-600 hover:text-slate-900 shrink-0"
            >
              <X className="h-3.5 w-3.5 mr-1" />
              Clear Filters
            </Button>
          )}
        </div>
      </div>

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
                {draftRange?.from
                  ? formatDDMMYYYY(localDateToYmd(draftRange.from))
                  : "Select start"}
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

      {/* 4. Purchase Register */}
      <Card className="border-slate-200 bg-white rounded-2xl shadow-2xs overflow-hidden min-w-0">
        <CardHeader className="px-3.5 py-2.5 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-bold text-slate-900">
            Purchase Register ({purchases.length})
          </CardTitle>
          <span className="text-[11px] text-slate-500">
            Tap row to expand GRN &amp; breakdown
          </span>
        </CardHeader>

        <CardContent className="p-0">
          {/* Tablet & Desktop Table (md+) */}
          <div className="hidden md:block w-full overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs text-slate-700">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap">Purchase #</th>
                  <th className="px-3 py-2.5">Supplier &amp; Invoice #</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Date</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">
                    Amount
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">
                    Paid
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">
                    Outstanding
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Receipt</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Payment</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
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
                    <td
                      colSpan={9}
                      className="py-10 text-center text-xs sm:text-sm text-slate-500"
                    >
                      No purchases found matching the selected filters.
                    </td>
                  </tr>
                ) : (
                  purchases.map((p) => {
                    const rowId = p.id || p._id;
                    const destNames = getDestinationNames(p);
                    const grnCount = (p.receipts || []).length;
                    const taxAmt = Number(p.taxAmount ?? p.taxTotal ?? 0);
                    const discAmt = Number(
                      p.discountAmount ?? p.discountTotal ?? 0
                    );
                    const grandTotal = Number(p.grandTotal || 0);
                    const subtotal = Number(
                      p.subtotal ?? Math.max(0, grandTotal - taxAmt + discAmt)
                    );
                    const paidAmt = Number(p.amountPaid || 0);
                    const outstandingAmt = Number(
                      p.outstandingAmount ?? p.balanceDue ?? 0
                    );
                    const isExpanded = Boolean(expandedCards[rowId]);

                    return (
                      <React.Fragment key={rowId}>
                        <tr
                          onClick={() => toggleCardDetails(rowId)}
                          className="hover:bg-emerald-50/35 cursor-pointer transition-colors"
                        >
                          <td className="px-3 py-2.5 whitespace-nowrap font-mono font-bold text-[#176B3A]">
                            {p.purchaseNumber}
                          </td>

                          <td className="px-3 py-2.5 max-w-[200px]">
                            <div className="font-semibold text-slate-900 truncate">
                              {p.supplierSnapshot?.name || "-"}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              Inv: {p.supplierInvoiceNumber || "-"}
                            </div>
                          </td>

                          <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 tabular-nums">
                            {formatDate(p.purchaseDate)}
                          </td>

                          <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold text-slate-900 tabular-nums">
                            {formatINR(grandTotal)}
                          </td>

                          <td className="px-3 py-2.5 text-right whitespace-nowrap font-semibold text-[#176B3A] tabular-nums">
                            {formatINR(paidAmt)}
                          </td>

                          <td className="px-3 py-2.5 text-right whitespace-nowrap font-bold tabular-nums">
                            <span
                              className={
                                outstandingAmt > 0
                                  ? "text-amber-700"
                                  : "text-slate-600"
                              }
                            >
                              {formatINR(outstandingAmt)}
                            </span>
                          </td>

                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <Badge variant={getReceiptVariant(p.status)} size="sm">
                              {formatStatusLabel(p.status)}
                            </Badge>
                          </td>

                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <Badge
                              variant={getPaymentVariant(p.paymentStatus)}
                              size="sm"
                            >
                              {formatStatusLabel(p.paymentStatus)}
                            </Badge>
                          </td>

                          <td
                            className="px-3 py-2.5 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => toggleCardDetails(rowId)}
                                className="h-7 px-2 text-slate-500 hover:text-slate-900"
                                aria-expanded={isExpanded}
                                title={isExpanded ? "Hide details" : "Show details"}
                              >
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => openPurchaseDetails(p)}
                                className="h-7 px-2 text-xs text-[#176B3A]"
                              >
                                <Eye className="h-3.5 w-3.5 mr-1" />
                                View
                              </Button>
                            </div>
                          </td>
                        </tr>

                        {/* Expandable GRN, Product & Financial Breakdown */}
                        {isExpanded && (
                          <tr className="bg-[#F7F9F6]">
                            <td
                              colSpan={9}
                              className="px-4 py-3 border-t border-slate-200/80"
                            >
                              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                    Products &amp; Quantities
                                  </div>
                                  <div className="space-y-1">
                                    {(p.items || []).map(
                                      (it: any, idx: number) => {
                                        const ordered = Number(
                                          it.orderedQty || 0
                                        );
                                        const received = Number(
                                          it.receivedQty || 0
                                        );
                                        const pending = Math.max(
                                          0,
                                          ordered - received
                                        );
                                        return (
                                          <div
                                            key={idx}
                                            className="flex items-center justify-between gap-2 text-[11px]"
                                          >
                                            <span className="font-medium text-slate-800 truncate">
                                              {it.productSnapshot?.name ||
                                                "Item"}
                                            </span>
                                            <span className="font-mono text-slate-600 shrink-0">
                                              {ordered}/{received}/{pending}{" "}
                                              {it.unit || ""}
                                            </span>
                                          </div>
                                        );
                                      }
                                    )}
                                  </div>
                                  <div className="pt-1 border-t border-slate-100 flex justify-between text-[11px]">
                                    <span className="text-slate-500">
                                      Destination:
                                    </span>
                                    <span className="font-medium text-slate-800">
                                      {destNames.length > 0
                                        ? destNames.join(", ")
                                        : "Pending Inward"}
                                    </span>
                                  </div>
                                </div>

                                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 tabular-nums">
                                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                    Financial Breakdown
                                  </div>
                                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">
                                        Subtotal:
                                      </span>
                                      <span className="font-medium text-slate-800">
                                        {formatINR(subtotal)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">
                                        Discount:
                                      </span>
                                      <span className="font-medium text-slate-800">
                                        {formatINR(discAmt)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">
                                        GST:
                                      </span>
                                      <span className="font-medium text-slate-800">
                                        {formatINR(taxAmt)}
                                      </span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">
                                        Invoice Date:
                                      </span>
                                      <span className="font-medium text-slate-800">
                                        {formatDate(p.supplierInvoiceDate)}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                    GRN History ({grnCount})
                                  </div>
                                  {grnCount === 0 ? (
                                    <p className="text-[11px] text-slate-400">
                                      No GRNs recorded yet.
                                    </p>
                                  ) : (
                                    <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                                      {(p.receipts || []).map(
                                        (rec: any, rIdx: number) => (
                                          <div
                                            key={rIdx}
                                            className="border-b border-slate-100 pb-1 last:border-0 text-[11px]"
                                          >
                                            <div className="flex justify-between font-medium">
                                              <span className="font-mono text-[#176B3A]">
                                                {rec.receiptNumber}
                                              </span>
                                              <span className="text-slate-400">
                                                {formatDate(rec.receiptDate)}
                                              </span>
                                            </div>
                                          </div>
                                        )
                                      )}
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

          {/* Mobile Compact Purchase Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100 bg-white">
            {loading ? (
              <div className="p-3 space-y-2.5">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 w-full rounded-xl" />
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
                const grandTotal = Number(p.grandTotal || 0);
                const paidAmt = Number(p.amountPaid || 0);
                const outstandingAmt = Number(
                  p.outstandingAmount ?? p.balanceDue ?? 0
                );
                const isExpanded = Boolean(expandedCards[rowId]);

                return (
                  <div key={rowId} className="p-3 space-y-2 text-xs">
                    {/* Header Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#176B3A]">
                            {p.purchaseNumber}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatDate(p.purchaseDate)}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-900 truncate mt-0.5">
                          {p.supplierSnapshot?.name || "-"}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate">
                          Inv: {p.supplierInvoiceNumber || "-"}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Badge variant={getReceiptVariant(p.status)} size="sm">
                          {formatStatusLabel(p.status)}
                        </Badge>
                        <Badge
                          variant={getPaymentVariant(p.paymentStatus)}
                          size="sm"
                        >
                          {formatStatusLabel(p.paymentStatus)}
                        </Badge>
                      </div>
                    </div>

                    {/* Compact 3-Column Financial Summary */}
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F7F9F6] border border-slate-200/70 px-2 py-1.5 tabular-nums">
                      <div className="min-w-0">
                        <span className="text-[10px] text-slate-500 block leading-tight">
                          Amount
                        </span>
                        <span className="text-[11px] font-bold text-slate-900 truncate block">
                          {formatINR(grandTotal, true)}
                        </span>
                      </div>
                      <div className="min-w-0 text-center">
                        <span className="text-[10px] text-slate-500 block leading-tight">
                          Paid
                        </span>
                        <span className="text-[11px] font-bold text-[#176B3A] truncate block">
                          {formatINR(paidAmt, true)}
                        </span>
                      </div>
                      <div className="min-w-0 text-right">
                        <span className="text-[10px] text-slate-500 block leading-tight">
                          Outstanding
                        </span>
                        <span
                          className={`text-[11px] font-bold truncate block ${
                            outstandingAmt > 0
                              ? "text-amber-700"
                              : "text-slate-600"
                          }`}
                        >
                          {formatINR(outstandingAmt, true)}
                        </span>
                      </div>
                    </div>

                    {/* Expandable Items & GRN Details */}
                    {isExpanded && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-1.5 text-[11px]">
                        {(p.items || []).map((it: any, idx: number) => {
                          const ordered = Number(it.orderedQty || 0);
                          const received = Number(it.receivedQty || 0);
                          const pending = Math.max(0, ordered - received);
                          return (
                            <div
                              key={idx}
                              className="flex justify-between gap-2"
                            >
                              <span className="font-medium text-slate-800 truncate">
                                {it.productSnapshot?.name || "Item"}
                              </span>
                              <span className="font-mono text-slate-600 shrink-0">
                                {ordered}/{received}/{pending} {it.unit || ""}
                              </span>
                            </div>
                          );
                        })}
                        <div className="pt-1 border-t border-slate-200 flex justify-between text-slate-600">
                          <span>
                            Dest:{" "}
                            {destNames.length > 0
                              ? destNames.join(", ")
                              : "Pending"}
                          </span>
                          <span>{grnCount} GRN(s)</span>
                        </div>
                      </div>
                    )}

                    {/* Card Footer */}
                    <div className="flex items-center justify-between pt-0.5">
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
                            <ChevronDown className="h-3.5 w-3.5" /> Items &amp; GRNs
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openPurchaseDetails(p)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#176B3A] hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Details
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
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

      {/* Purchase Details Popup */}
      <Dialog
        open={Boolean(viewingPurchase)}
        onOpenChange={(open) => {
          if (!open) {
            setViewingPurchase(null);
            setDetailPurchase(null);
            setDetailPayments([]);
            setDetailError(null);
          }
        }}
        maxWidth="xl"
        className="max-sm:max-h-[85dvh] max-sm:p-3.5"
        title={
          viewingPurchase ? (
            <div className="flex flex-wrap items-center gap-2 pr-6">
              <span className="font-mono font-bold text-[#176B3A]">
                {viewingPurchase.purchaseNumber}
              </span>
              <Badge variant={getReceiptVariant((detailPurchase || viewingPurchase).status)} size="sm">
                {formatStatusLabel((detailPurchase || viewingPurchase).status)}
              </Badge>
              <Badge
                variant={getPaymentVariant((detailPurchase || viewingPurchase).paymentStatus)}
                size="sm"
              >
                {formatStatusLabel((detailPurchase || viewingPurchase).paymentStatus)}
              </Badge>
            </div>
          ) : undefined
        }
        description={
          viewingPurchase
            ? `Purchase Date: ${formatDate((detailPurchase || viewingPurchase).purchaseDate)}`
            : undefined
        }
      >
        {viewingPurchase && (
          <PurchaseDetailsPopupBody
            summaryPurchase={viewingPurchase}
            detailPurchase={detailPurchase}
            linkedPayments={detailPayments}
            loading={detailLoading}
            error={detailError}
          />
        )}
      </Dialog>
    </div>
  );
}

function PurchaseDetailsPopupBody({
  summaryPurchase,
  detailPurchase,
  linkedPayments,
  loading,
  error,
}: {
  summaryPurchase: any;
  detailPurchase: any | null;
  linkedPayments: any[];
  loading: boolean;
  error: string | null;
}) {
  const p = detailPurchase || summaryPurchase;
  const items: any[] = p.items || [];
  const receipts: any[] = p.receipts || [];
  const advanceAdjustments: any[] = p.advanceAdjustments || [];

  const grandTotal = Number(p.grandTotal || 0);
  const taxAmt = Number(p.taxAmount ?? p.taxTotal ?? 0);
  const discAmt = Number(p.discountAmount ?? p.discountTotal ?? 0);
  const subtotal = Number(
    p.subtotal ?? Math.max(0, grandTotal - taxAmt + discAmt)
  );
  const recognizedValue = Number(p.recognizedInvoiceValue ?? 0);
  const paidAmt = Number(p.amountPaid || 0);
  const outstandingAmt = Number(p.outstandingAmount ?? p.balanceDue ?? 0);

  return (
    <div className="max-h-[64dvh] sm:max-h-[70dvh] overflow-y-auto overscroll-contain pr-1 space-y-3 text-xs">
      {loading && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-[#176B3A] flex items-center gap-2">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Loading full purchase details...</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error} Showing summary information.</span>
        </div>
      )}

      {/* Supplier & Invoice Particulars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-[#F7F9F6] p-3 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <Building2 className="h-3.5 w-3.5 text-[#176B3A]" />
            Supplier Details
          </div>
          <p className="font-bold text-sm text-slate-900">
            {p.supplierSnapshot?.name || "-"}
          </p>
          {p.supplierSnapshot?.phone && (
            <p className="text-slate-600 flex items-center gap-1">
              <Phone className="h-3 w-3 text-slate-400" />
              {p.supplierSnapshot.phone}
            </p>
          )}
          {(p.supplierSnapshot?.address || p.supplierSnapshot?.gstin) && (
            <p className="text-slate-500 flex items-start gap-1">
              <MapPin className="h-3 w-3 text-slate-400 shrink-0 mt-0.5" />
              <span>
                {[p.supplierSnapshot?.address, p.supplierSnapshot?.gstin ? `GSTIN: ${p.supplierSnapshot.gstin}` : null]
                  .filter(Boolean)
                  .join(" • ")}
              </span>
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-[#F7F9F6] p-3 space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <FileText className="h-3.5 w-3.5 text-[#176B3A]" />
            Invoice Information
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Supplier Invoice #:</span>
            <span className="font-mono font-semibold text-slate-900">
              {p.supplierInvoiceNumber || "-"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Supplier Invoice Date:</span>
            <span className="font-medium text-slate-800">
              {formatDate(p.supplierInvoiceDate)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Purchase Date:</span>
            <span className="font-medium text-slate-800">
              {formatDate(p.purchaseDate)}
            </span>
          </div>
        </div>
      </div>

      {/* Product Items */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 font-bold text-[11px] uppercase tracking-wider text-slate-600">
          Product Items ({items.length})
        </div>

        {/* Tablet/Desktop Items Table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-white text-slate-500">
                <th className="py-2 px-3 text-left font-semibold">Product</th>
                <th className="py-2 px-2 text-right font-semibold">Ord / Rec / Pend</th>
                <th className="py-2 px-2 text-right font-semibold">Rate</th>
                <th className="py-2 px-2 text-right font-semibold">Disc / GST</th>
                <th className="py-2 px-3 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {items.map((it: any, idx: number) => {
                const ordered = Number(it.orderedQty || 0);
                const received = Number(it.receivedQty || 0);
                const pending = Math.max(0, ordered - received);
                return (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">
                        {it.productSnapshot?.name || "Item"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {[it.productSnapshot?.brand, it.productSnapshot?.sku ? `SKU: ${it.productSnapshot.sku}` : null]
                          .filter(Boolean)
                          .join(" • ")}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {ordered} / <span className="text-[#176B3A]">{received}</span> /{" "}
                      <span className={pending > 0 ? "text-amber-700 font-semibold" : "text-slate-400"}>
                        {pending}
                      </span>{" "}
                      <span className="text-slate-400 uppercase">{it.unit || ""}</span>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                      {formatINR(it.unitPurchasePrice)}
                    </td>
                    <td className="py-2 px-2 text-right text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                      {formatINR(it.discountAmount)} / {formatINR(it.taxAmount)} ({it.taxRate || 0}%)
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(it.lineTotal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Items Cards */}
        <div className="sm:hidden divide-y divide-slate-100 bg-white">
          {items.map((it: any, idx: number) => {
            const ordered = Number(it.orderedQty || 0);
            const received = Number(it.receivedQty || 0);
            const pending = Math.max(0, ordered - received);
            return (
              <div key={idx} className="p-2.5 space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {it.productSnapshot?.name || "Item"}
                  </span>
                  <span className="font-bold text-slate-900 tabular-nums shrink-0">
                    {formatINR(it.lineTotal)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                  <span>
                    Qty: {ordered}/{received}/{pending} {it.unit || ""}
                  </span>
                  <span>Rate: {formatINR(it.unitPurchasePrice)}</span>
                  <span>GST: {formatINR(it.taxAmount)} ({it.taxRate || 0}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Financial Totals & Payment History */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 tabular-nums">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Purchase Totals
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Subtotal</span>
            <span className="font-medium text-slate-800">{formatINR(subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Discount</span>
            <span className="font-medium text-slate-800">- {formatINR(discAmt)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">GST</span>
            <span className="font-medium text-slate-800">{formatINR(taxAmt)}</span>
          </div>
          <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900">
            <span>Grand Total</span>
            <span>{formatINR(grandTotal)}</span>
          </div>
          {recognizedValue > 0 && (
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>Recognized Value (Received)</span>
              <span className="font-semibold">{formatINR(recognizedValue)}</span>
            </div>
          )}
          <div className="flex justify-between text-[#176B3A] font-semibold">
            <span>Amount Paid</span>
            <span>{formatINR(paidAmt)}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span className="text-slate-700">Outstanding Balance</span>
            <span className={outstandingAmt > 0 ? "text-amber-700" : "text-[#176B3A]"}>
              {formatINR(outstandingAmt)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <CreditCard className="h-3.5 w-3.5 text-[#176B3A]" />
            Payments &amp; Advance Adjustments
          </div>

          {paidAmt === 0 && advanceAdjustments.length === 0 && linkedPayments.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              No supplier payments or advance adjustments recorded yet.
            </p>
          ) : (
            <div className="space-y-1.5 text-[11px]">
              {p.paymentMethod && paidAmt > 0 && (
                <div className="flex items-center justify-between rounded-lg bg-emerald-50/60 border border-emerald-100 px-2.5 py-1.5">
                  <span className="text-slate-700 font-medium">
                    Invoice Payment ({p.paymentMethod}
                    {p.paymentReference ? ` • ${p.paymentReference}` : ""})
                  </span>
                  <span className="font-bold text-[#176B3A] tabular-nums">
                    {formatINR(paidAmt)}
                  </span>
                </div>
              )}

              {advanceAdjustments.map((adj: any, i: number) => (
                <div
                  key={`adv-${i}`}
                  className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5"
                >
                  <span className="text-slate-700">
                    Advance {adj.paymentNumber} ({formatDate(adj.adjustedAt)})
                  </span>
                  <span className="font-bold text-[#176B3A] tabular-nums">
                    {formatINR(adj.amount)}
                  </span>
                </div>
              ))}

              {linkedPayments.map((pmt: any, i: number) => {
                const rowId = String(p.id || p._id);
                const alloc = (pmt.allocations || []).find(
                  (a: any) => String(a.purchaseId) === rowId
                );
                return (
                  <div
                    key={`pmt-${i}`}
                    className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5"
                  >
                    <span className="text-slate-700">
                      {pmt.paymentNumber} • {pmt.paymentMethod} ({formatDate(pmt.paymentDate)})
                    </span>
                    <span className="font-bold text-[#176B3A] tabular-nums">
                      {formatINR(alloc?.allocatedAmount ?? pmt.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* GRN / Goods Receipt History */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
          <Truck className="h-3.5 w-3.5 text-[#176B3A]" />
          GRN / Goods Receipt History ({receipts.length})
        </div>
        {receipts.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            No GRNs recorded yet. Goods are pending inward.
          </p>
        ) : (
          <div className="space-y-2">
            {receipts.map((rec: any, rIdx: number) => (
              <div
                key={rIdx}
                className="rounded-lg border border-slate-200/80 bg-[#F7F9F6] p-2.5 space-y-1.5 text-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#176B3A]">
                    {rec.receiptNumber}
                  </span>
                  <span className="text-slate-500">
                    {formatDate(rec.receiptDate)}
                    {rec.receivedByName ? ` • By ${rec.receivedByName}` : ""}
                  </span>
                </div>
                <div className="space-y-1">
                  {(rec.items || []).map((ri: any, riIdx: number) => (
                    <div
                      key={riIdx}
                      className="flex flex-wrap items-center justify-between gap-1 text-slate-700"
                    >
                      <span className="font-medium">
                        {ri.productName || "Item"} — Qty: {ri.receivedQty}
                      </span>
                      <span className="text-[#176B3A] font-medium">
                        {Array.isArray(ri.destinationAllocations) &&
                        ri.destinationAllocations.length > 0
                          ? ri.destinationAllocations
                              .map(
                                (a: any) =>
                                  `${a.destinationLocationName || "Location"}: ${a.quantity}`
                              )
                              .join(" | ")
                          : ri.destinationLocationName ||
                            rec.destinationLocationName ||
                            "Retail / Legacy"}
                      </span>
                    </div>
                  ))}
                </div>
                {rec.notes && (
                  <p className="text-slate-500 italic">Note: {rec.notes}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Notes */}
      {p.notes && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Notes
          </div>
          <p className="text-slate-700">{p.notes}</p>
        </div>
      )}
    </div>
  );
}
