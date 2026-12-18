"use client";

import * as React from "react";
import Link from "next/link";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Printer,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Receipt,
  AlertCircle,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Package,
  User,
  Phone,
  MapPin,
  FileText,
  TrendingUp,
  IndianRupee,
  AlertTriangle,
  X,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
  formatDDMMYYYY,
} from "@/lib/date-periods";
import type {
  IDailyBillsReportData,
  IDailyBillRecord,
} from "@/services/daily-bills-report.service";

type QuickPeriod =
  | "TODAY"
  | "YESTERDAY"
  | "THIS_WEEK"
  | "THIS_MONTH"
  | "CUSTOM";

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function roundSum(a: number, b: number): number {
  return round2((a || 0) + (b || 0));
}

function formatInr(amount: number | undefined | null, compact = false): string {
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

function formatDateTimeKolkata(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function csvEscape(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function PaymentStatusBadge({
  status,
}: {
  status: IDailyBillRecord["paymentStatus"];
}) {
  switch (status) {
    case "PAID":
      return (
        <Badge variant="success" size="sm">
          Paid
        </Badge>
      );
    case "PARTIAL":
      return (
        <Badge variant="warning" size="sm">
          Partial
        </Badge>
      );
    case "UNPAID":
      return (
        <Badge variant="danger" size="sm">
          Unpaid
        </Badge>
      );
    case "CANCELLED":
      return (
        <Badge variant="neutral" size="sm">
          Cancelled
        </Badge>
      );
  }
}

export default function DailyBillsReportPage() {
  const todayYmd = React.useMemo(() => getKolkataTodayYmd(), []);
  const [period, setPeriod] = React.useState<QuickPeriod>("TODAY");
  const [startDate, setStartDate] = React.useState<string>(todayYmd);
  const [endDate, setEndDate] = React.useState<string>(todayYmd);
  const [customEditorOpen, setCustomEditorOpen] = React.useState(false);
  const [draftFrom, setDraftFrom] = React.useState<string>(todayYmd);
  const [draftTo, setDraftTo] = React.useState<string>(todayYmd);

  const [data, setData] = React.useState<IDailyBillsReportData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Filters for sales bill register
  const [search, setSearch] = React.useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] =
    React.useState<string>("ALL");
  const [paymentStatusFilter, setPaymentStatusFilter] =
    React.useState<string>("ALL");

  // Full Bill Details Popup state
  const [selectedBill, setSelectedBill] =
    React.useState<IDailyBillRecord | null>(null);
  const [billDetail, setBillDetail] = React.useState<any | null>(null);
  const [billDetailLoading, setBillDetailLoading] = React.useState(false);
  const [billDetailError, setBillDetailError] = React.useState<string | null>(
    null
  );

  React.useEffect(() => {
    let ignore = false;
    async function loadReport() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          startDate,
          endDate,
        });
        const res = await fetch(
          `/api/reports/daily-bills?${params.toString()}`,
          {
            credentials: "same-origin",
          }
        );
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Failed to load day-wise sales bills");
        }
        if (!ignore) {
          setData(json.data);
        }
      } catch (err) {
        if (!ignore) {
          setError(
            err instanceof Error ? err.message : "Failed to load report"
          );
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadReport();
    return () => {
      ignore = true;
    };
  }, [startDate, endDate, refreshKey]);

  // Strict Scope: Completed PRODUCT sales invoices only (exclude EQUIPMENT_RENTAL & CANCELLED)
  const productBills = React.useMemo(() => {
    if (!data?.bills) return [];
    return data.bills.filter(
      (b) => b.billType === "PRODUCT" && b.status === "COMPLETED"
    );
  }, [data]);

  const productSummary = React.useMemo(() => {
    let totalSales = 0;
    let amountCollected = 0;
    let creditCreated = 0;
    let outstandingDue = 0;

    for (const b of productBills) {
      totalSales += Number(b.grandTotal || 0);
      creditCreated += Number(b.creditAmount || 0);
      outstandingDue += Number(b.outstandingAmount || 0);
      const actualPaid = Math.max(
        0,
        Number(b.grandTotal || 0) -
          Number(b.outstandingAmount || 0) -
          Number(b.advanceApplied || 0)
      );
      amountCollected += actualPaid;
    }

    return {
      totalBills: productBills.length,
      totalSales: round2(totalSales),
      amountCollected: round2(amountCollected),
      creditCreated: round2(creditCreated),
      outstandingDue: round2(outstandingDue),
    };
  }, [productBills]);

  const filteredBills = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return productBills.filter((b) => {
      if (
        paymentStatusFilter !== "ALL" &&
        b.paymentStatus !== paymentStatusFilter
      ) {
        return false;
      }
      if (
        paymentMethodFilter !== "ALL" &&
        b.paymentMethod !== paymentMethodFilter
      ) {
        return false;
      }
      if (q) {
        const matchesInvoice = b.invoiceNumber.toLowerCase().includes(q);
        const matchesName = b.customerName.toLowerCase().includes(q);
        const matchesPhone = (b.customerPhone || "").toLowerCase().includes(q);
        if (!matchesInvoice && !matchesName && !matchesPhone) return false;
      }
      return true;
    });
  }, [productBills, search, paymentStatusFilter, paymentMethodFilter]);

  const isSingleDay = startDate === endDate;
  const selectedLabel = isSingleDay
    ? formatDDMMYYYY(startDate)
    : `${formatDDMMYYYY(startDate)} – ${formatDDMMYYYY(endDate)}`;

  const handleSelectQuickPeriod = (next: QuickPeriod) => {
    setPeriod(next);
    if (next === "CUSTOM") {
      setDraftFrom(startDate);
      setDraftTo(endDate);
      setCustomEditorOpen((prev) => !prev);
      return;
    }
    setCustomEditorOpen(false);
    if (next === "TODAY") {
      setStartDate(todayYmd);
      setEndDate(todayYmd);
    } else if (next === "YESTERDAY") {
      const yest = shiftYmd(todayYmd, -1);
      setStartDate(yest);
      setEndDate(yest);
    } else if (next === "THIS_WEEK") {
      const r = getKolkataThisWeekRangeYmd();
      setStartDate(r.startDate);
      setEndDate(r.endDate);
    } else if (next === "THIS_MONTH") {
      const r = getKolkataThisMonthRangeYmd();
      setStartDate(r.startDate);
      setEndDate(r.endDate);
    }
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftFrom || !draftTo) return;
    const from = draftFrom <= draftTo ? draftFrom : draftTo;
    const to = draftFrom <= draftTo ? draftTo : draftFrom;
    setPeriod("CUSTOM");
    setStartDate(from);
    setEndDate(to);
    setCustomEditorOpen(false);
  };

  const handlePrevDay = () => {
    const base = startDate || todayYmd;
    const prev = shiftYmd(base, -1);
    setCustomEditorOpen(false);
    setPeriod("CUSTOM");
    setStartDate(prev);
    setEndDate(prev);
  };

  const handleNextDay = () => {
    const base = endDate || todayYmd;
    const next = shiftYmd(base, 1);
    if (next > todayYmd) return;
    setCustomEditorOpen(false);
    setPeriod(next === todayYmd ? "TODAY" : "CUSTOM");
    setStartDate(next);
    setEndDate(next);
  };

  const openBillPopup = async (bill: IDailyBillRecord) => {
    setSelectedBill(bill);
    setBillDetail(null);
    setBillDetailError(null);
    setBillDetailLoading(true);
    try {
      const res = await fetch(`/api/sales/${bill._id}`, {
        credentials: "same-origin",
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data?.sale) {
        throw new Error(json.error || "Failed to load complete invoice details");
      }
      setBillDetail(json.data.sale);
    } catch (err) {
      setBillDetailError(
        err instanceof Error
          ? err.message
          : "Failed to load complete invoice details"
      );
    } finally {
      setBillDetailLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows: string[][] = [];
    rows.push(["KASI Agri Agencies - Day-wise Sales Bills (Product Sales Only)"]);
    rows.push(["Period (Asia/Kolkata)", selectedLabel]);
    rows.push([]);
    rows.push([
      "Invoice Number",
      "Date & Time (IST)",
      "Customer Name",
      "Customer Phone",
      "Items",
      "Subtotal",
      "Discount",
      "GST",
      "Bill Amount",
      "Amount Paid",
      "Advance Applied",
      "Credit Created",
      "Outstanding Due",
      "Payment Status",
    ]);

    for (const b of filteredBills) {
      const paidOnBill = Math.max(0, round2(b.grandTotal - b.outstandingAmount));
      rows.push([
        b.invoiceNumber,
        formatDateTimeKolkata(b.invoiceDate),
        b.customerName,
        b.customerPhone || "",
        String(b.itemCount),
        b.subtotal.toFixed(2),
        roundSum(b.totalDiscount, b.invoiceDiscount).toFixed(2),
        b.totalGst.toFixed(2),
        b.grandTotal.toFixed(2),
        paidOnBill.toFixed(2),
        b.advanceApplied.toFixed(2),
        b.creditAmount.toFixed(2),
        b.outstandingAmount.toFixed(2),
        b.paymentStatus,
      ]);
    }

    rows.push([]);
    rows.push(["Product Sales Summary"]);
    rows.push(["Total Bills", String(productSummary.totalBills)]);
    rows.push(["Total Sales", productSummary.totalSales.toFixed(2)]);
    rows.push(["Amount Collected", productSummary.amountCollected.toFixed(2)]);
    rows.push(["Credit Created", productSummary.creditCreated.toFixed(2)]);
    rows.push(["Outstanding Due", productSummary.outstandingDue.toFixed(2)]);

    const csvContent =
      "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kasi-sales-bills-${startDate}${
      endDate !== startDate ? `_to_${endDate}` : ""
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3.5 pb-4 print:pb-0 min-w-0">
      {/* 1. Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200 print:border-slate-400">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <Receipt className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Day-wise Sales Bills
              </h1>
              <span className="text-[11px] font-semibold text-[#176B3A] bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                {selectedLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              View and manage daily product sales
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 print:hidden shrink-0">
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
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={!data || loading}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#176B3A] mr-1" />
            <span>Export Excel</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.print()}
            disabled={!data || loading}
            className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl text-xs bg-[#176B3A] hover:bg-[#12552e]"
          >
            <Printer className="h-3.5 w-3.5 mr-1" />
            <span>Print</span>
          </Button>
        </div>
      </div>

      {/* 2. Date Filters */}
      <div className="space-y-2 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          {/* Quick Presets */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {(
              [
                { key: "TODAY", label: "Today" },
                { key: "YESTERDAY", label: "Yesterday" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
                { key: "CUSTOM", label: "Custom" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSelectQuickPeriod(opt.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors shrink-0 inline-flex items-center gap-1 ${
                  period === opt.key
                    ? "bg-[#176B3A] text-white shadow-2xs"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {opt.key === "CUSTOM" && <Calendar className="h-3 w-3" />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          {/* Prev Day / Date Picker / Next Day */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrevDay}
              className="h-8 px-2.5 rounded-lg text-xs"
              title="Previous Day"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline ml-0.5">Prev</span>
            </Button>

            <div className="relative flex items-center flex-1 sm:flex-initial">
              <Calendar className="h-3.5 w-3.5 text-[#176B3A] absolute left-2.5 pointer-events-none" />
              <input
                type="date"
                aria-label="Select business date"
                max={todayYmd}
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  setCustomEditorOpen(false);
                  setPeriod(val === todayYmd ? "TODAY" : "CUSTOM");
                  setStartDate(val);
                  setEndDate(val);
                }}
                className="w-full sm:w-auto h-8 pl-8 pr-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleNextDay}
              disabled={endDate >= todayYmd}
              className="h-8 px-2.5 rounded-lg text-xs"
              title="Next Day"
            >
              <span className="hidden sm:inline mr-0.5">Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {customEditorOpen && (
          <Card className="p-3 border border-emerald-200 bg-white rounded-xl shadow-xs">
            <form
              onSubmit={handleApplyCustom}
              className="flex flex-col sm:flex-row sm:items-end gap-2"
            >
              <div className="grid grid-cols-2 gap-2 flex-1 sm:max-w-md">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    max={todayYmd}
                    value={draftFrom}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftFrom(val);
                      if (draftTo && val && draftTo < val) setDraftTo(val);
                    }}
                    className="w-full h-8 rounded-lg border border-slate-200 px-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    min={draftFrom || undefined}
                    max={todayYmd}
                    value={draftTo}
                    onChange={(e) => setDraftTo(e.target.value)}
                    className="w-full h-8 rounded-lg border border-slate-200 px-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  size="sm"
                  className="h-8 bg-[#176B3A] hover:bg-[#12552e] text-white text-xs"
                >
                  Apply
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCustomEditorOpen(false)}
                  className="h-8 text-xs"
                >
                  Cancel
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>

      {error && (
        <Card className="p-3.5 border-rose-200 bg-rose-50 text-rose-800 text-xs sm:text-sm flex items-center gap-2 rounded-xl">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      {/* 3. Simplified 5-Card KPI Grid */}
      {loading && !data ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton
              key={idx}
              className={`h-20 rounded-2xl ${
                idx === 4 ? "col-span-2 sm:col-span-1" : ""
              }`}
            />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <Card className="p-2.5 sm:p-3 border-slate-200 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                  Total Bills
                </p>
                <p className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {productSummary.totalBills}
                </p>
              </div>
              <div className="w-7 h-7 rounded-lg bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
                <Receipt className="w-3.5 h-3.5" />
              </div>
            </Card>

            <Card className="p-2.5 sm:p-3 border-emerald-200/80 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                  Total Sales
                </p>
                <p className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
                  {formatInr(productSummary.totalSales, true)}
                </p>
              </div>
              <div className="w-7 h-7 rounded-lg bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
            </Card>

            <Card className="p-2.5 sm:p-3 border-emerald-200/80 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                  Amount Collected
                </p>
                <p className="text-base sm:text-lg font-extrabold text-[#176B3A] tabular-nums mt-0.5 truncate">
                  {formatInr(productSummary.amountCollected, true)}
                </p>
              </div>
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#2E9D59] flex items-center justify-center shrink-0">
                <IndianRupee className="w-3.5 h-3.5" />
              </div>
            </Card>

            <Card className="p-2.5 sm:p-3 border-amber-200/80 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                  Credit Created
                </p>
                <p className="text-base sm:text-lg font-extrabold text-amber-700 tabular-nums mt-0.5 truncate">
                  {formatInr(productSummary.creditCreated, true)}
                </p>
              </div>
              <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <FileText className="w-3.5 h-3.5" />
              </div>
            </Card>

            <Card className="p-2.5 sm:p-3 border-amber-200/80 bg-white rounded-2xl shadow-2xs flex items-center justify-between gap-2 col-span-2 sm:col-span-1">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                  Outstanding Due
                </p>
                <p className="text-base sm:text-lg font-extrabold text-amber-700 tabular-nums mt-0.5 truncate">
                  {formatInr(productSummary.outstandingDue, true)}
                </p>
              </div>
              <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-3.5 h-3.5" />
              </div>
            </Card>
          </div>

          {/* 4. Detailed Sales Bill Register */}
          <Card className="border-slate-200 bg-white rounded-2xl shadow-2xs overflow-hidden">
            <CardHeader className="p-3 sm:p-4 border-b border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm sm:text-base font-bold text-slate-900">
                  Sales Bill Register ({filteredBills.length})
                </CardTitle>
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  Click any bill for full invoice details
                </span>
              </div>

              {/* Compact Register Filters */}
              <div className="flex flex-col sm:flex-row gap-2 print:hidden">
                <div className="relative flex-1 min-w-0">
                  <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#176B3A] pointer-events-none" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search invoice #, customer or phone..."
                    className="pl-9 pr-8 h-9 text-xs rounded-xl border-slate-200"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
                  <select
                    aria-label="Filter by payment method"
                    value={paymentMethodFilter}
                    onChange={(e) => setPaymentMethodFilter(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                  >
                    <option value="ALL">Method: All</option>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CREDIT">Credit</option>
                    <option value="SPLIT">Split</option>
                    <option value="ADVANCE">Advance</option>
                  </select>

                  <select
                    aria-label="Filter by payment status"
                    value={paymentStatusFilter}
                    onChange={(e) => setPaymentStatusFilter(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                  >
                    <option value="ALL">Status: All</option>
                    <option value="PAID">Paid</option>
                    <option value="PARTIAL">Partial</option>
                    <option value="UNPAID">Unpaid</option>
                  </select>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {filteredBills.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<Receipt className="h-6 w-6" />}
                    title="No product sales bills found"
                    description={
                      productBills.length === 0
                        ? `No completed product sales were recorded for ${selectedLabel}.`
                        : "No bills match your current search or filter criteria."
                    }
                  />
                </div>
              ) : (
                <>
                  {/* Tablet & Desktop Table (md+) */}
                  <div className="hidden md:block overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                          <TableHead>Invoice #</TableHead>
                          <TableHead>Customer</TableHead>
                          <TableHead>Date &amp; Time</TableHead>
                          <TableHead className="text-right">Bill Amount</TableHead>
                          <TableHead className="text-right">Amount Paid</TableHead>
                          <TableHead className="text-right">Outstanding</TableHead>
                          <TableHead className="text-right">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredBills.map((bill) => {
                          const paidOnBill = Math.max(
                            0,
                            round2(bill.grandTotal - bill.outstandingAmount)
                          );
                          return (
                            <TableRow
                              key={bill._id}
                              role="button"
                              tabIndex={0}
                              onClick={() => openBillPopup(bill)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  openBillPopup(bill);
                                }
                              }}
                              className="cursor-pointer hover:bg-emerald-50/40 transition-colors"
                            >
                              <TableCell className="font-bold text-[#176B3A] text-xs whitespace-nowrap">
                                {bill.invoiceNumber}
                              </TableCell>
                              <TableCell>
                                <div className="font-semibold text-xs text-slate-900">
                                  {bill.customerName}
                                </div>
                                {bill.customerPhone && (
                                  <div className="text-[11px] text-slate-500">
                                    {bill.customerPhone}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                                {formatDateTimeKolkata(bill.invoiceDate)}
                              </TableCell>
                              <TableCell className="text-right font-bold text-xs text-slate-900 tabular-nums whitespace-nowrap">
                                {formatInr(bill.grandTotal)}
                              </TableCell>
                              <TableCell className="text-right font-semibold text-xs text-[#176B3A] tabular-nums whitespace-nowrap">
                                {formatInr(paidOnBill)}
                              </TableCell>
                              <TableCell className="text-right font-bold text-xs tabular-nums whitespace-nowrap">
                                <span
                                  className={
                                    bill.outstandingAmount > 0
                                      ? "text-amber-700"
                                      : "text-slate-700"
                                  }
                                >
                                  {formatInr(bill.outstandingAmount)}
                                </span>
                              </TableCell>
                              <TableCell className="text-right">
                                <PaymentStatusBadge status={bill.paymentStatus} />
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobile Invoice Cards (< md) */}
                  <div className="md:hidden divide-y divide-slate-100">
                    {filteredBills.map((bill) => {
                      const paidOnBill = Math.max(
                        0,
                        round2(bill.grandTotal - bill.outstandingAmount)
                      );
                      return (
                        <div
                          key={bill._id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openBillPopup(bill)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openBillPopup(bill);
                            }
                          }}
                          className="p-3 space-y-2 cursor-pointer active:bg-emerald-50/40 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-[#176B3A]">
                                  {bill.invoiceNumber}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {formatDateTimeKolkata(bill.invoiceDate)}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                                {bill.customerName}
                                {bill.customerPhone
                                  ? ` • ${bill.customerPhone}`
                                  : ""}
                              </p>
                            </div>
                            <PaymentStatusBadge status={bill.paymentStatus} />
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F7F9F6] border border-slate-200/70 p-2 text-xs">
                            <div>
                              <span className="text-[10px] text-slate-500 block">
                                Bill Amount
                              </span>
                              <span className="font-bold text-slate-900 tabular-nums">
                                {formatInr(bill.grandTotal, true)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">
                                Paid
                              </span>
                              <span className="font-bold text-[#176B3A] tabular-nums">
                                {formatInr(paidOnBill, true)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] text-slate-500 block">
                                Outstanding
                              </span>
                              <span
                                className={`font-bold tabular-nums ${
                                  bill.outstandingAmount > 0
                                    ? "text-amber-700"
                                    : "text-slate-700"
                                }`}
                              >
                                {formatInr(bill.outstandingAmount, true)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {/* Full Bill Details Popup */}
      <Dialog
        open={Boolean(selectedBill)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedBill(null);
            setBillDetail(null);
            setBillDetailError(null);
          }
        }}
        maxWidth="xl"
        className="max-sm:h-[90dvh] max-sm:max-h-[90dvh] max-sm:p-4"
        title={
          selectedBill ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#176B3A]">
                KASI Agri Agencies
              </span>
              <span className="hidden sm:inline text-slate-300">•</span>
              <span className="font-bold text-slate-900">
                Invoice {selectedBill.invoiceNumber}
              </span>
              <PaymentStatusBadge status={selectedBill.paymentStatus} />
            </div>
          ) : undefined
        }
        description={
          selectedBill
            ? `${formatDateTimeKolkata(selectedBill.invoiceDate)} (IST)`
            : undefined
        }
        footer={
          selectedBill ? (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedBill(null);
                  setBillDetail(null);
                  setBillDetailError(null);
                }}
              >
                Close
              </Button>
              <Link href={`/billing/${selectedBill._id}`}>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Printer className="h-4 w-4" />}
                >
                  View / Print Invoice
                </Button>
              </Link>
            </div>
          ) : undefined
        }
      >
        {selectedBill && (
          <BillInvoicePopupBody
            summaryBill={selectedBill}
            detailSale={billDetail}
            loading={billDetailLoading}
            error={billDetailError}
          />
        )}
      </Dialog>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  muted,
}: {
  label: string;
  value: string;
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className={muted ? "text-slate-400" : "text-slate-600"}>
        {label}
      </span>
      <span
        className={
          bold
            ? "font-bold text-slate-900"
            : muted
              ? "font-medium text-rose-600"
              : "font-medium text-slate-800"
        }
      >
        {value}
      </span>
    </div>
  );
}

function BillInvoicePopupBody({
  summaryBill,
  detailSale,
  loading,
  error,
}: {
  summaryBill: IDailyBillRecord;
  detailSale: any | null;
  loading: boolean;
  error: string | null;
}) {
  const sale = detailSale || null;
  const items: any[] = sale?.items || summaryBill.items || [];
  const customerName =
    sale?.customerSnapshot?.name ||
    sale?.customerId?.name ||
    summaryBill.customerName;
  const customerPhone =
    sale?.customerSnapshot?.phone ||
    sale?.customerId?.phone ||
    summaryBill.customerPhone;
  const customerAddress =
    sale?.customerSnapshot?.address ||
    sale?.customerId?.address ||
    sale?.customerSnapshot?.village ||
    sale?.customerId?.village ||
    summaryBill.customerVillage;

  const subtotal = Number(sale?.subtotal ?? summaryBill.subtotal ?? 0);
  const itemDiscounts = Number(
    sale?.totalDiscount ?? summaryBill.totalDiscount ?? 0
  );
  const invoiceDiscount = Number(
    sale?.invoiceDiscount ?? summaryBill.invoiceDiscount ?? 0
  );
  const totalGst = Number(sale?.totalGst ?? summaryBill.totalGst ?? 0);
  const roundOff = Number(sale?.roundOff ?? summaryBill.roundOff ?? 0);
  const grandTotal = Number(sale?.grandTotal ?? summaryBill.grandTotal ?? 0);

  const cashAmount = Number(
    sale?.payment?.cashAmount ?? summaryBill.cashPaid ?? 0
  );
  const upiAmount = Number(
    sale?.payment?.upiAmount ?? summaryBill.upiPaid ?? 0
  );
  const upiReference = sale?.payment?.upiReference || summaryBill.upiReference;
  const advanceApplied = Number(
    sale?.payment?.advanceApplied ?? summaryBill.advanceApplied ?? 0
  );
  const creditAmount = Number(
    sale?.payment?.creditAmount ?? summaryBill.creditAmount ?? 0
  );
  const totalPaid = Number(
    sale?.payment?.totalPaid ?? cashAmount + upiAmount + advanceApplied
  );
  const outstandingAmount = Number(
    sale?.outstandingAmount ?? summaryBill.outstandingAmount ?? 0
  );
  const paymentMethod = sale?.payment?.method || summaryBill.paymentMethod;

  const bankAllocTotal = summaryBill.allocations
    .filter((a) => a.paymentMethod === "BANK_TRANSFER")
    .reduce((s, a) => s + a.allocatedAmount, 0);
  const chequeAllocTotal = summaryBill.allocations
    .filter((a) => a.paymentMethod === "CHEQUE")
    .reduce((s, a) => s + a.allocatedAmount, 0);

  const createdByName = sale?.createdBy?.name || sale?.createdBy?.username;
  const notes = sale?.notes || summaryBill.notes;
  const advanceSources: Array<{
    paymentNumber: string;
    amountUsed: number;
  }> = sale?.advanceSources || [];

  return (
    <div className="space-y-4 text-xs sm:text-sm">
      {loading && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-[#176B3A] flex items-center gap-2">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Loading full invoice details...</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error} Showing summary bill details.</span>
        </div>
      )}

      {/* Customer Details */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Customer Details
          </h4>
          <Badge
            variant="agri"
            size="sm"
            className="inline-flex items-center gap-1"
          >
            <Package className="h-3 w-3" />
            Product Sale
          </Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-800 font-semibold">
            <User className="h-3.5 w-3.5 text-[#176B3A] shrink-0" />
            <span className="truncate">{customerName}</span>
          </div>
          {customerPhone && (
            <div className="flex items-center gap-1.5 text-slate-600">
              <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>{customerPhone}</span>
            </div>
          )}
          {customerAddress && (
            <div className="flex items-center gap-1.5 text-slate-600">
              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{customerAddress}</span>
            </div>
          )}
        </div>
      </div>

      {/* Item Details */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Item Details ({items.length})
          </h4>
        </div>

        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-white text-slate-500">
                <th className="py-2 px-3 text-left font-semibold">Product</th>
                <th className="py-2 px-2 text-right font-semibold">
                  Qty &amp; Unit
                </th>
                <th className="py-2 px-2 text-right font-semibold">Rate</th>
                <th className="py-2 px-2 text-right font-semibold">Discount</th>
                <th className="py-2 px-2 text-right font-semibold">GST</th>
                <th className="py-2 px-3 text-right font-semibold">
                  Line Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {items.map((item, idx) => {
                const name = item.productSnapshot?.name || item.name || "Item";
                const brand = item.productSnapshot?.brand || item.brand;
                const sku = item.productSnapshot?.sku || item.sku;
                return (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">{name}</div>
                      <div className="text-[11px] text-slate-500">
                        {brand ? `${brand} • ` : ""}
                        {sku ? `SKU: ${sku}` : ""}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {formatInr(item.unitSellingPrice)}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {formatInr(item.discountAmount)}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {formatInr(item.gstAmount)} ({item.gstRate}%)
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                      {formatInr(item.total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="sm:hidden divide-y divide-slate-100 bg-white">
          {items.map((item, idx) => {
            const name = item.productSnapshot?.name || item.name || "Item";
            const brand = item.productSnapshot?.brand || item.brand;
            return (
              <div key={idx} className="p-3 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{name}</p>
                    {brand && (
                      <p className="text-[11px] text-slate-500">{brand}</p>
                    )}
                  </div>
                  <span className="font-bold text-slate-900 shrink-0">
                    {formatInr(item.total)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                  <span>
                    Qty: {item.quantity} {item.unit}
                  </span>
                  <span>Rate: {formatInr(item.unitSellingPrice)}</span>
                  <span>Disc: {formatInr(item.discountAmount)}</span>
                  <span>
                    GST: {formatInr(item.gstAmount)} ({item.gstRate}%)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bill Calculation & Payment Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5 bg-white">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Bill Calculation
          </h4>
          <Row label="Subtotal" value={formatInr(subtotal)} />
          <Row label="Item Discounts" value={`- ${formatInr(itemDiscounts)}`} />
          <Row
            label="Invoice Discount"
            value={`- ${formatInr(invoiceDiscount)}`}
          />
          <Row label="GST" value={formatInr(totalGst)} />
          {roundOff !== 0 && (
            <Row label="Round Off" value={formatInr(roundOff)} />
          )}
          <div className="pt-2 mt-2 border-t border-slate-200">
            <Row label="Grand Total" value={formatInr(grandTotal)} bold />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5 bg-white">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Payment Details ({paymentMethod})
          </h4>
          <Row label="Cash" value={formatInr(cashAmount)} />
          <Row
            label={upiReference ? `UPI (Ref: ${upiReference})` : "UPI"}
            value={formatInr(upiAmount)}
          />
          {bankAllocTotal > 0 && (
            <Row
              label="Bank Transfer (Allocated)"
              value={formatInr(bankAllocTotal)}
            />
          )}
          {chequeAllocTotal > 0 && (
            <Row
              label="Cheque (Allocated)"
              value={formatInr(chequeAllocTotal)}
            />
          )}
          <Row
            label="Customer Advance Applied"
            value={formatInr(advanceApplied)}
          />
          <Row label="Credit Amount" value={formatInr(creditAmount)} />
          <div className="pt-2 mt-2 border-t border-slate-200 space-y-1">
            <Row label="Total Paid at Billing" value={formatInr(totalPaid)} bold />
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-medium">
                Outstanding Balance
              </span>
              <span className="font-bold text-amber-700">
                {formatInr(outstandingAmount)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Additional Details & Linked References */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5 text-xs">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Additional Details &amp; References
        </h4>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-600">
          {createdByName && (
            <span>
              Created by:{" "}
              <strong className="text-slate-900">{createdByName}</strong>
            </span>
          )}
          {summaryBill.customerId && (
            <Link
              href={`/customers/${summaryBill.customerId}`}
              className="inline-flex items-center gap-1 font-semibold text-[#176B3A] hover:underline"
            >
              View Customer Ledger <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>

        {notes && (
          <div className="flex items-start gap-1.5 text-slate-600">
            <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>Notes: {notes}</span>
          </div>
        )}

        {advanceSources.length > 0 && (
          <div>
            <p className="font-semibold text-slate-700 mb-1">
              Advance Sources Applied
            </p>
            <ul className="space-y-0.5 text-slate-600">
              {advanceSources.map((src, i) => (
                <li key={i} className="flex items-center justify-between">
                  <span>Advance Receipt #{src.paymentNumber}</span>
                  <span className="font-semibold text-slate-900">
                    {formatInr(src.amountUsed)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="font-semibold text-slate-700 mb-1">
            Linked Customer Payment Allocations
          </p>
          {summaryBill.allocations.length === 0 ? (
            <p className="text-slate-400">
              No subsequent customer payment allocations linked.
            </p>
          ) : (
            <ul className="space-y-1">
              {summaryBill.allocations.map((alloc, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between text-slate-600"
                >
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    {alloc.paymentNumber} ({alloc.paymentMethod} •{" "}
                    {formatDateTimeKolkata(alloc.paymentDate)})
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatInr(alloc.allocatedAmount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
