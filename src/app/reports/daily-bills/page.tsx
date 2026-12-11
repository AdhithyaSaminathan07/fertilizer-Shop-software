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
  Wrench,
  Package,
  Layers,
  User,
  Phone,
  MapPin,
  FileText,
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
  DailyBillType,
} from "@/services/daily-bills-report.service";

type QuickPeriod = "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM_DAY";

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatInr(amount: number | undefined | null): string {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTimeKolkata(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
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

function BillTypeBadge({ type }: { type: DailyBillType }) {
  if (type === "EQUIPMENT_RENTAL") {
    return (
      <Badge variant="info" size="sm" className="inline-flex items-center gap-1">
        <Wrench className="h-3 w-3" />
        Equipment Rental
      </Badge>
    );
  }
  if (type === "MIXED") {
    return (
      <Badge variant="warning" size="sm" className="inline-flex items-center gap-1">
        <Layers className="h-3 w-3" />
        Mixed
      </Badge>
    );
  }
  return (
    <Badge variant="agri" size="sm" className="inline-flex items-center gap-1">
      <Package className="h-3 w-3" />
      Product Sale
    </Badge>
  );
}

function PaymentStatusBadge({ status }: { status: IDailyBillRecord["paymentStatus"] }) {
  switch (status) {
    case "PAID":
      return <Badge variant="success" size="sm">Paid</Badge>;
    case "PARTIAL":
      return <Badge variant="warning" size="sm">Partial</Badge>;
    case "UNPAID":
      return <Badge variant="danger" size="sm">Unpaid</Badge>;
    case "CANCELLED":
      return <Badge variant="neutral" size="sm">Cancelled</Badge>;
  }
}

export default function DailyBillsReportPage() {
  const todayYmd = React.useMemo(() => getKolkataTodayYmd(), []);
  const [period, setPeriod] = React.useState<QuickPeriod>("TODAY");
  const [startDate, setStartDate] = React.useState<string>(todayYmd);
  const [endDate, setEndDate] = React.useState<string>(todayYmd);

  const [data, setData] = React.useState<IDailyBillsReportData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Filters for bill register & export
  const [search, setSearch] = React.useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [billTypeFilter, setBillTypeFilter] = React.useState<string>("ALL");

  // Full Bill Details Popup state
  const [selectedBill, setSelectedBill] = React.useState<IDailyBillRecord | null>(null);
  const [billDetail, setBillDetail] = React.useState<any | null>(null);
  const [billDetailLoading, setBillDetailLoading] = React.useState(false);
  const [billDetailError, setBillDetailError] = React.useState<string | null>(null);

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
        const res = await fetch(`/api/reports/daily-bills?${params.toString()}`, {
          credentials: "same-origin",
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Failed to load day-wise bills report");
        }
        if (!ignore) {
          setData(json.data);
        }
      } catch (err) {
        if (!ignore) {
          setError(err instanceof Error ? err.message : "Failed to load report");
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

  const filteredBills = React.useMemo(() => {
    if (!data?.bills) return [];
    const q = search.trim().toLowerCase();
    return data.bills.filter((b) => {
      if (statusFilter !== "ALL" && b.status !== statusFilter) return false;
      if (billTypeFilter !== "ALL" && b.billType !== billTypeFilter) return false;
      if (paymentMethodFilter !== "ALL" && b.paymentMethod !== paymentMethodFilter) return false;
      if (q) {
        const matchesInvoice = b.invoiceNumber.toLowerCase().includes(q);
        const matchesName = b.customerName.toLowerCase().includes(q);
        const matchesPhone = (b.customerPhone || "").toLowerCase().includes(q);
        if (!matchesInvoice && !matchesName && !matchesPhone) return false;
      }
      return true;
    });
  }, [data, search, statusFilter, billTypeFilter, paymentMethodFilter]);

  const isSingleDay = startDate === endDate;
  const selectedLabel = isSingleDay
    ? formatDDMMYYYY(startDate)
    : `${formatDDMMYYYY(startDate)} – ${formatDDMMYYYY(endDate)}`;

  const handleSelectQuickPeriod = (next: QuickPeriod) => {
    setPeriod(next);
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

  const handlePrevDay = () => {
    const base = startDate || todayYmd;
    const prev = shiftYmd(base, -1);
    setPeriod("CUSTOM_DAY");
    setStartDate(prev);
    setEndDate(prev);
  };

  const handleNextDay = () => {
    const base = endDate || todayYmd;
    const next = shiftYmd(base, 1);
    if (next > todayYmd) return;
    setPeriod(next === todayYmd ? "TODAY" : "CUSTOM_DAY");
    setStartDate(next);
    setEndDate(next);
  };

  const openBillPopup = async (bill: IDailyBillRecord) => {
    setSelectedBill(bill);
    setBillDetail(null);
    setBillDetailError(null);
    setBillDetailLoading(true);
    try {
      const res = await fetch(`/api/sales/${bill._id}`, { credentials: "same-origin" });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data?.sale) {
        throw new Error(json.error || "Failed to load complete invoice details");
      }
      setBillDetail(json.data.sale);
    } catch (err) {
      setBillDetailError(
        err instanceof Error ? err.message : "Failed to load complete invoice details"
      );
    } finally {
      setBillDetailLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows: string[][] = [];
    rows.push(["KASI Agri Agencies - Day-wise Bills & End-of-Day Accounting Report"]);
    rows.push(["Period (Asia/Kolkata)", selectedLabel]);
    rows.push([
      "Active Filters",
      `Status=${statusFilter}, BillType=${billTypeFilter}, Payment=${paymentMethodFilter}, Search=${search || "None"}`,
    ]);
    rows.push([]);
    rows.push([
      "Invoice Number",
      "Date & Time (IST)",
      "Customer Name",
      "Customer Phone",
      "Bill Type",
      "Items",
      "Subtotal",
      "Discount",
      "GST",
      "Grand Total",
      "Cash Paid",
      "UPI Paid",
      "Bank/Cheque Paid",
      "Advance Applied",
      "Credit Created",
      "Current Outstanding",
      "Payment Status",
      "Invoice Status",
    ]);

    for (const b of filteredBills) {
      rows.push([
        b.invoiceNumber,
        formatDateTimeKolkata(b.invoiceDate),
        b.customerName,
        b.customerPhone || "",
        b.billType,
        String(b.itemCount),
        b.subtotal.toFixed(2),
        roundSum(b.totalDiscount, b.invoiceDiscount).toFixed(2),
        b.totalGst.toFixed(2),
        b.grandTotal.toFixed(2),
        b.cashPaid.toFixed(2),
        b.upiPaid.toFixed(2),
        b.bankChequePaid.toFixed(2),
        b.advanceApplied.toFixed(2),
        b.creditAmount.toFixed(2),
        b.outstandingAmount.toFixed(2),
        b.paymentStatus,
        b.status,
      ]);
    }

    rows.push([]);
    rows.push(["End-of-Day Summary (All Transactions in Selected Period)"]);
    rows.push(["Completed Bills", String(data.summary.completedBillsCount)]);
    rows.push(["Total Billed Sales Value", data.summary.totalBilledSalesValue.toFixed(2)]);
    rows.push(["Cancelled Bills Count", String(data.summary.cancelledBillsCount)]);
    rows.push(["Cancelled Bills Value", data.summary.cancelledBillsValue.toFixed(2)]);
    rows.push(["Cash Collected", data.summary.cashCollection.toFixed(2)]);
    rows.push(["UPI Collected", data.summary.upiCollection.toFixed(2)]);
    rows.push(["Bank / Cheque Collected", data.summary.bankChequeCollection.toFixed(2)]);
    rows.push(["Total Money Collected", data.summary.totalAmountCollected.toFixed(2)]);
    rows.push(["Customer Advance Applied (Prior Money)", data.summary.customerAdvanceApplied.toFixed(2)]);
    rows.push(["Customer Credit Created", data.summary.customerCreditCreated.toFixed(2)]);

    if (data.endOfDay.expenses.available) {
      rows.push(["Total Expenses", data.endOfDay.expenses.total.toFixed(2)]);
    }
    if (data.endOfDay.closingBalances.available && data.endOfDay.closingBalances.closing) {
      const c = data.endOfDay.closingBalances.closing;
      rows.push(["Cashbook Closing - Cash", c.cash.toFixed(2)]);
      rows.push(["Cashbook Closing - UPI", c.upi.toFixed(2)]);
      rows.push(["Cashbook Closing - Bank", c.bank.toFixed(2)]);
      rows.push(["Cashbook Closing - Cheque", c.cheque.toFixed(2)]);
      rows.push(["Cashbook Closing - Total", c.total.toFixed(2)]);
    }

    const csvContent =
      "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kasi-daily-bills-${startDate}${endDate !== startDate ? `_to_${endDate}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 pb-6 print:pb-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200 print:border-slate-400">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Day-wise Bills
          </h1>
          <span className="text-xs sm:text-sm font-semibold text-[#176B3A] bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
            {selectedLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            leftIcon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
          >
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={!data || loading}
            leftIcon={<FileSpreadsheet className="h-4 w-4 text-[#176B3A]" />}
          >
            Export Excel (CSV)
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.print()}
            disabled={!data || loading}
            leftIcon={<Printer className="h-4 w-4" />}
          >
            Print Report
          </Button>
        </div>
      </div>

      {/* Date Navigation & Quick Filters */}
      <Card className="p-3 border-slate-200 shadow-xs print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Quick Presets */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { key: "TODAY", label: "Today" },
                { key: "YESTERDAY", label: "Yesterday" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSelectQuickPeriod(opt.key)}
                className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  period === opt.key
                    ? "bg-[#176B3A] text-white shadow-2xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Prev / Date Picker / Next */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrevDay}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev Day
            </Button>

            <div className="relative flex items-center">
              <Calendar className="h-3.5 w-3.5 text-[#176B3A] absolute left-2.5 pointer-events-none" />
              <input
                type="date"
                aria-label="Select business date"
                max={todayYmd}
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  setPeriod(val === todayYmd ? "TODAY" : "CUSTOM_DAY");
                  setStartDate(val);
                  setEndDate(val);
                }}
                className="h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleNextDay}
              disabled={endDate >= todayYmd}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next Day
            </Button>
          </div>
        </div>
      </Card>

      {error && (
        <Card className="p-4 border-rose-200 bg-rose-50 text-rose-800 text-sm flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {Array.from({ length: 10 }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* 1. Daily Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <SummaryCard
              label="Total Bills"
              value={String(data.summary.completedBillsCount)}
              sub="Completed invoices"
              tone="neutral"
            />
            <SummaryCard
              label="Total Billed Sales"
              value={formatInr(data.summary.totalBilledSalesValue)}
              sub="Invoice value (excl. cancelled)"
              tone="agri"
            />
            <SummaryCard
              label="Total Collected"
              value={formatInr(data.summary.totalAmountCollected)}
              sub="Actual money received"
              tone="emerald"
            />
            <SummaryCard
              label="Cash Collection"
              value={formatInr(data.summary.cashCollection)}
              sub="Billing + repayments + adv"
              tone="neutral"
            />
            <SummaryCard
              label="UPI Collection"
              value={formatInr(data.summary.upiCollection)}
              sub="Billing + repayments + adv"
              tone="neutral"
            />
            <SummaryCard
              label="Bank / Cheque"
              value={formatInr(data.summary.bankChequeCollection)}
              sub="Customer payments"
              tone="neutral"
            />
            <SummaryCard
              label="Credit Created"
              value={formatInr(data.summary.customerCreditCreated)}
              sub="Billed on credit"
              tone="amber"
            />
            <SummaryCard
              label="Advance Applied"
              value={formatInr(data.summary.customerAdvanceApplied)}
              sub="Prior advance used (not cash)"
              tone="sky"
            />
            <SummaryCard
              label="Outstanding Due"
              value={formatInr(data.summary.outstandingAmount)}
              sub="Unpaid on day's bills"
              tone="amber"
            />
            <SummaryCard
              label="Cancelled Bills"
              value={`${data.summary.cancelledBillsCount} (${formatInr(data.summary.cancelledBillsValue)})`}
              sub="Excluded from sales totals"
              tone="rose"
            />
          </div>

          {/* 2. Detailed Bill Register */}
          <Card className="border-slate-200 shadow-xs">
            <CardHeader className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900">
                    Detailed Bill Register
                  </CardTitle>
                  <p className="text-xs text-slate-500">
                    Showing {filteredBills.length} of {data.bills.length} bills for {selectedLabel}. Click any bill to view full invoice details.
                  </p>
                </div>
              </div>

              {/* Bill Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 print:hidden">
                <div className="relative">
                  <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Invoice #, customer name or phone..."
                    className="pl-9 h-9 text-xs sm:text-sm"
                  />
                </div>

                <select
                  aria-label="Filter by bill type"
                  value={billTypeFilter}
                  onChange={(e) => setBillTypeFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                >
                  <option value="ALL">All Bill Types</option>
                  <option value="PRODUCT">Product Sale</option>
                  <option value="EQUIPMENT_RENTAL">Equipment Rental</option>
                  <option value="MIXED">Mixed</option>
                </select>

                <select
                  aria-label="Filter by payment method"
                  value={paymentMethodFilter}
                  onChange={(e) => setPaymentMethodFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                >
                  <option value="ALL">All Payment Methods</option>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CREDIT">Credit</option>
                  <option value="SPLIT">Split</option>
                  <option value="ADVANCE">Advance</option>
                </select>

                <select
                  aria-label="Filter by invoice status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="COMPLETED">Completed Only</option>
                  <option value="CANCELLED">Cancelled Only</option>
                </select>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {filteredBills.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<Receipt className="h-6 w-6" />}
                    title="No bills found"
                    description={
                      data.bills.length === 0
                        ? `No bills were recorded for ${selectedLabel}.`
                        : "No bills match your current search or filter criteria."
                    }
                  />
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden lg:block overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-50/90 text-[11px]">
                          <TableHead>Invoice # / Time</TableHead>
                          <TableHead>Customer</TableHead>
                          <TableHead>Bill Type</TableHead>
                          <TableHead className="text-right">Items</TableHead>
                          <TableHead className="text-right">Subtotal / Disc / GST</TableHead>
                          <TableHead className="text-right">Grand Total</TableHead>
                          <TableHead className="text-right">Cash / UPI</TableHead>
                          <TableHead className="text-right">Adv. Applied</TableHead>
                          <TableHead className="text-right">Credit / Due</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredBills.map((bill) => {
                          const discTotal = roundSum(bill.totalDiscount, bill.invoiceDiscount);
                          return (
                            <TableRow
                              key={bill._id}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  openBillPopup(bill);
                                }
                              }}
                              className={`cursor-pointer transition-colors ${
                                bill.status === "CANCELLED"
                                  ? "bg-rose-50/30 hover:bg-rose-50/60"
                                  : "hover:bg-emerald-50/40"
                              }`}
                              onClick={() => openBillPopup(bill)}
                            >
                              <TableCell>
                                <div className="font-semibold text-[#176B3A]">
                                  {bill.invoiceNumber}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {formatDateTimeKolkata(bill.invoiceDate)}
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="font-medium text-slate-900">
                                  {bill.customerName}
                                </div>
                                {bill.customerPhone && (
                                  <div className="text-[11px] text-slate-500">
                                    {bill.customerPhone}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell>
                                <BillTypeBadge type={bill.billType} />
                              </TableCell>
                              <TableCell className="text-right text-xs font-medium">
                                {bill.itemCount}
                              </TableCell>
                              <TableCell className="text-right text-[11px] text-slate-600">
                                <div>Sub: {formatInr(bill.subtotal)}</div>
                                <div>
                                  Disc: {formatInr(discTotal)} • GST: {formatInr(bill.totalGst)}
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-bold text-slate-900">
                                {formatInr(bill.grandTotal)}
                              </TableCell>
                              <TableCell className="text-right text-xs">
                                <div className="text-slate-800">
                                  C: {formatInr(bill.cashPaid)}
                                </div>
                                <div className="text-slate-600">
                                  U: {formatInr(bill.upiPaid)}
                                </div>
                              </TableCell>
                              <TableCell className="text-right text-xs font-medium text-sky-700">
                                {formatInr(bill.advanceApplied)}
                              </TableCell>
                              <TableCell className="text-right text-xs">
                                <div className="text-slate-700">
                                  Cr: {formatInr(bill.creditAmount)}
                                </div>
                                <div className="font-semibold text-amber-700">
                                  Due: {formatInr(bill.outstandingAmount)}
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex flex-col gap-1 items-start">
                                  <PaymentStatusBadge status={bill.paymentStatus} />
                                  {bill.status === "CANCELLED" ? (
                                    <Badge variant="danger" size="sm">Cancelled</Badge>
                                  ) : (
                                    <Badge variant="neutral" size="sm">Completed</Badge>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobile & Tablet Cards */}
                  <div className="lg:hidden divide-y divide-slate-100">
                    {filteredBills.map((bill) => (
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
                        className={`p-3.5 space-y-2.5 cursor-pointer transition-colors ${
                          bill.status === "CANCELLED"
                            ? "bg-rose-50/20 hover:bg-rose-50/40"
                            : "hover:bg-emerald-50/30"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-[#176B3A]">
                                {bill.invoiceNumber}
                              </span>
                              <BillTypeBadge type={bill.billType} />
                            </div>
                            <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                              {bill.customerName}
                              {bill.customerPhone ? ` • ${bill.customerPhone}` : ""}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateTimeKolkata(bill.invoiceDate)} • {bill.itemCount} item(s)
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold text-slate-900">
                              {formatInr(bill.grandTotal)}
                            </p>
                            <div className="mt-1 flex justify-end gap-1">
                              <PaymentStatusBadge status={bill.paymentStatus} />
                              {bill.status === "CANCELLED" && (
                                <Badge variant="danger" size="sm">Cancelled</Badge>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 rounded-lg p-2.5">
                          <div>
                            <span className="text-slate-400 block text-[10px]">Cash / UPI</span>
                            <span className="font-medium text-slate-800">
                              {formatInr(bill.cashPaid)} / {formatInr(bill.upiPaid)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Advance Used</span>
                            <span className="font-medium text-sky-700">
                              {formatInr(bill.advanceApplied)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Credit Created</span>
                            <span className="font-medium text-slate-800">
                              {formatInr(bill.creditAmount)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Outstanding Due</span>
                            <span className="font-bold text-amber-700">
                              {formatInr(bill.outstandingAmount)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-0.5 text-xs">
                          <span className="font-semibold text-[#176B3A]">
                            Tap to view full invoice details
                          </span>
                          <span className="text-slate-400">#{bill.invoiceNumber}</span>
                        </div>
                      </div>
                    ))}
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
        className="max-sm:h-[94dvh] max-sm:max-h-[94dvh] max-sm:p-4"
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
              <div className="flex items-center gap-1.5">
                {selectedBill.status === "CANCELLED" ? (
                  <Badge variant="danger" size="sm">Cancelled</Badge>
                ) : (
                  <Badge variant="success" size="sm">Completed</Badge>
                )}
                <PaymentStatusBadge status={selectedBill.paymentStatus} />
              </div>
            </div>
          ) : undefined
        }
        description={
          selectedBill
            ? `${formatDateTimeKolkata(selectedBill.invoiceDate)} (IST)${
                selectedBill.rentalNumber ? ` • Rental #${selectedBill.rentalNumber}` : ""
              }`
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
              <Link href={`/sales/${selectedBill._id}`}>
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

function roundSum(a: number, b: number): number {
  return Math.round(((a || 0) + (b || 0) + Number.EPSILON) * 100) / 100;
}

function SummaryCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: "agri" | "emerald" | "amber" | "sky" | "rose" | "neutral";
}) {
  const toneClasses = {
    agri: "border-emerald-200 bg-emerald-50/40 text-[#176B3A]",
    emerald: "border-emerald-200 bg-white text-emerald-700",
    amber: "border-amber-200 bg-amber-50/30 text-amber-700",
    sky: "border-sky-200 bg-sky-50/30 text-sky-700",
    rose: "border-rose-200 bg-rose-50/30 text-rose-700",
    neutral: "border-slate-200 bg-white text-slate-900",
  }[tone];

  return (
    <Card className={`p-3 border shadow-2xs ${toneClasses}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
        {label}
      </p>
      <p className="text-base sm:text-lg font-bold mt-1 truncate">{value}</p>
      <p className="text-[11px] text-slate-500 mt-0.5 truncate">{sub}</p>
    </Card>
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
      <span className={muted ? "text-slate-400" : "text-slate-600"}>{label}</span>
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
  const itemDiscounts = Number(sale?.totalDiscount ?? summaryBill.totalDiscount ?? 0);
  const invoiceDiscount = Number(sale?.invoiceDiscount ?? summaryBill.invoiceDiscount ?? 0);
  const totalGst = Number(sale?.totalGst ?? summaryBill.totalGst ?? 0);
  const roundOff = Number(sale?.roundOff ?? summaryBill.roundOff ?? 0);
  const grandTotal = Number(sale?.grandTotal ?? summaryBill.grandTotal ?? 0);

  const cashAmount = Number(sale?.payment?.cashAmount ?? summaryBill.cashPaid ?? 0);
  const upiAmount = Number(sale?.payment?.upiAmount ?? summaryBill.upiPaid ?? 0);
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
  const cancelledByName = sale?.cancelledBy?.name || sale?.cancelledBy?.username;
  const cancelledAt = sale?.cancelledAt || summaryBill.cancelledAt;
  const cancellationReason =
    sale?.cancellationReason || summaryBill.cancellationReason;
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

      {/* Cancellation Banner */}
      {summaryBill.status === "CANCELLED" && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-start gap-2">
          <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Cancelled {cancelledAt ? `on ${formatDateTimeKolkata(cancelledAt)}` : ""}
              {cancelledByName ? ` by ${cancelledByName}` : ""}
            </p>
            {cancellationReason && (
              <p className="mt-0.5">Reason: {cancellationReason}</p>
            )}
          </div>
        </div>
      )}

      {/* Customer Details */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Customer Details
          </h4>
          <BillTypeBadge type={summaryBill.billType} />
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
        <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Item Details ({items.length})
          </h4>
        </div>

        {/* Desktop / Tablet Item Table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-white text-slate-500">
                <th className="py-2 px-3 text-left font-semibold">Product / Equipment</th>
                <th className="py-2 px-2 text-right font-semibold">Qty & Unit</th>
                <th className="py-2 px-2 text-right font-semibold">Rate</th>
                <th className="py-2 px-2 text-right font-semibold">Discount</th>
                <th className="py-2 px-2 text-right font-semibold">GST</th>
                <th className="py-2 px-3 text-right font-semibold">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {items.map((item, idx) => {
                const name = item.productSnapshot?.name || item.name || "Item";
                const brand = item.productSnapshot?.brand || item.brand;
                const sku = item.productSnapshot?.sku || item.sku;
                const isRental = item.itemType === "RENTAL_SERVICE";
                const rentalDays = item.rentalDetails?.rentalDays ?? item.rentalDays;
                const dailyRate = item.rentalDetails?.dailyRate ?? item.dailyRate;
                const returnDate = item.rentalDetails?.returnDate;

                return (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">{name}</div>
                      <div className="text-[11px] text-slate-500">
                        {isRental ? (
                          <>
                            Equipment Rental
                            {rentalDays ? ` • ${rentalDays} day(s)` : ""}
                            {dailyRate !== undefined ? ` @ ${formatInr(dailyRate)}/day` : ""}
                            {returnDate ? ` • Returned ${formatDDMMYYYY(new Date(returnDate).toISOString().slice(0, 10))}` : ""}
                          </>
                        ) : (
                          <>
                            {brand ? `${brand} • ` : ""}
                            {sku ? `SKU: ${sku}` : ""}
                          </>
                        )}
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

        {/* Mobile Item Cards (no horizontal scroll) */}
        <div className="sm:hidden divide-y divide-slate-100 bg-white">
          {items.map((item, idx) => {
            const name = item.productSnapshot?.name || item.name || "Item";
            const brand = item.productSnapshot?.brand || item.brand;
            const isRental = item.itemType === "RENTAL_SERVICE";
            const rentalDays = item.rentalDetails?.rentalDays ?? item.rentalDays;
            const dailyRate = item.rentalDetails?.dailyRate ?? item.dailyRate;
            const returnDate = item.rentalDetails?.returnDate;

            return (
              <div key={idx} className="p-3 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{name}</p>
                    {brand && <p className="text-[11px] text-slate-500">{brand}</p>}
                    {isRental && (
                      <p className="text-[11px] text-sky-700">
                        {rentalDays ? `${rentalDays} day(s)` : "Rental"}
                        {dailyRate !== undefined ? ` @ ${formatInr(dailyRate)}/day` : ""}
                        {returnDate ? ` • Ret: ${formatDDMMYYYY(new Date(returnDate).toISOString().slice(0, 10))}` : ""}
                      </p>
                    )}
                  </div>
                  <span className="font-bold text-slate-900 shrink-0">
                    {formatInr(item.total)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                  <span>Qty: {item.quantity} {item.unit}</span>
                  <span>Rate: {formatInr(item.unitSellingPrice)}</span>
                  <span>Disc: {formatInr(item.discountAmount)}</span>
                  <span>GST: {formatInr(item.gstAmount)} ({item.gstRate}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bill Calculation & Payment Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {/* Calculation */}
        <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5 bg-white">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Bill Calculation
          </h4>
          <Row label="Subtotal" value={formatInr(subtotal)} />
          <Row label="Item Discounts" value={`- ${formatInr(itemDiscounts)}`} />
          <Row label="Invoice Discount" value={`- ${formatInr(invoiceDiscount)}`} />
          <Row label="GST" value={formatInr(totalGst)} />
          {roundOff !== 0 && <Row label="Round Off" value={formatInr(roundOff)} />}
          <div className="pt-2 mt-2 border-t border-slate-200">
            <Row label="Grand Total" value={formatInr(grandTotal)} bold />
          </div>
        </div>

        {/* Payment Details */}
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
            <Row label="Bank Transfer (Allocated)" value={formatInr(bankAllocTotal)} />
          )}
          {chequeAllocTotal > 0 && (
            <Row label="Cheque (Allocated)" value={formatInr(chequeAllocTotal)} />
          )}
          <Row label="Customer Advance Applied" value={formatInr(advanceApplied)} />
          <Row label="Credit Amount" value={formatInr(creditAmount)} />
          <div className="pt-2 mt-2 border-t border-slate-200 space-y-1">
            <Row label="Total Paid at Billing" value={formatInr(totalPaid)} bold />
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-medium">Outstanding Balance</span>
              <span className="font-bold text-amber-700">{formatInr(outstandingAmount)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Additional Details & Linked References */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5 text-xs">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Additional Details & References
        </h4>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-600">
          {createdByName && (
            <span>
              Created by: <strong className="text-slate-900">{createdByName}</strong>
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
            <p className="font-semibold text-slate-700 mb-1">Advance Sources Applied</p>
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
            <p className="text-slate-400">No subsequent customer payment allocations linked.</p>
          ) : (
            <ul className="space-y-1">
              {summaryBill.allocations.map((alloc, i) => (
                <li key={i} className="flex items-center justify-between text-slate-600">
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

