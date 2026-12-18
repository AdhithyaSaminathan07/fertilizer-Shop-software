"use client";

import * as React from "react";
import Link from "next/link";
import {
  FileSpreadsheet,
  Printer,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Wallet,
  Coins,
  Calendar,
  Search,
  SlidersHorizontal,
  X,
  ExternalLink,
  ArrowUpDown,
} from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import {
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
  formatDDMMYYYY,
} from "@/lib/date-periods";

type CashbookPeriodPreset =
  | "TODAY"
  | "YESTERDAY"
  | "THIS_WEEK"
  | "THIS_MONTH"
  | "FINANCIAL_YEAR"
  | "CUSTOM";
type CashbookTab = "all" | "in" | "out" | "categories" | "methods";

function getKolkataYesterdayYmd(): string {
  const todayYmd = getKolkataTodayYmd();
  const [y, m, d] = todayYmd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

function getKolkataFinancialYearRangeYmd(): { startDate: string; endDate: string } {
  const todayYmd = getKolkataTodayYmd();
  const [y, m] = todayYmd.split("-").map(Number);
  const fyStartYear = m >= 4 ? y : y - 1;
  return {
    startDate: `${fyStartYear}-04-01`,
    endDate: `${fyStartYear + 1}-03-31`,
  };
}

function formatInr(val: number) {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatModuleLabel(mod?: string) {
  switch (mod) {
    case "SALES":
      return "Sales";
    case "CUSTOMER_KHATA":
      return "Customer Accounts";
    case "EXPENSES":
      return "Operating Expenses";
    case "SUPPLIERS":
      return "Supplier Payments";
    case "PURCHASES":
      return "Purchase Payments";
    default:
      return mod || "Cashbook";
  }
}

function formatMethodLabel(method?: string) {
  if (!method) return "-";
  if (method === "BANK_TRANSFER") return "Bank Transfer";
  if (method === "UPI") return "UPI";
  return method.charAt(0) + method.slice(1).toLowerCase();
}

export default function CashbookReportsPage() {
  const [activeTab, setActiveTab] = React.useState<CashbookTab>("all");

  // Date period (default: This Month in Asia/Kolkata)
  const [periodPreset, setPeriodPreset] = React.useState<CashbookPeriodPreset>("THIS_MONTH");
  const [startDate, setStartDate] = React.useState<string>(
    () => getKolkataThisMonthRangeYmd().startDate
  );
  const [endDate, setEndDate] = React.useState<string>(
    () => getKolkataThisMonthRangeYmd().endDate
  );
  const [customRangeOpen, setCustomRangeOpen] = React.useState(false);

  // Report summary & breakdowns
  const [report, setReport] = React.useState<any>(null);
  const [reportLoading, setReportLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Ledger transactions (All / Money In / Money Out)
  const [entries, setEntries] = React.useState<any[]>([]);
  const [ledgerLoading, setLedgerLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [moduleFilter, setModuleFilter] = React.useState("ALL");
  const [methodFilter, setMethodFilter] = React.useState("ALL");
  const [filtersExpanded, setFiltersExpanded] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [total, setTotal] = React.useState(0);

  // Fetch report summary, method breakdown, expense category breakdown, module breakdown, and daily trend
  React.useEffect(() => {
    let ignore = false;
    async function loadReport() {
      setReportLoading(true);
      setErrorMsg("");
      try {
        const params = new URLSearchParams();
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);

        const res = await fetch(`/api/cashbook/reports?${params.toString()}`, {
          credentials: "same-origin",
        });
        const json = await res.json();
        if (!ignore) {
          if (res.ok && json.success && json.data) {
            setReport(json.data);
          } else {
            setErrorMsg(json.error?.message || json.error || "Unable to load cashbook report.");
          }
        }
      } catch {
        if (!ignore) setErrorMsg("Network error while loading cashbook report.");
      } finally {
        if (!ignore) setReportLoading(false);
      }
    }
    loadReport();
    return () => {
      ignore = true;
    };
  }, [startDate, endDate, refreshKey]);

  // Fetch paginated ledger entries for All / Money In / Money Out
  React.useEffect(() => {
    if (activeTab !== "all" && activeTab !== "in" && activeTab !== "out") return;
    let ignore = false;
    async function loadLedger() {
      setLedgerLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "25",
        });
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        if (activeTab === "in") params.set("direction", "IN");
        if (activeTab === "out") params.set("direction", "OUT");
        if (moduleFilter !== "ALL") params.set("module", moduleFilter);
        if (methodFilter !== "ALL") params.set("paymentMethod", methodFilter);
        if (search.trim()) params.set("search", search.trim());

        const res = await fetch(`/api/cashbook?${params.toString()}`, {
          credentials: "same-origin",
        });
        const json = await res.json();
        if (!ignore && res.ok && json.success && json.data) {
          setEntries(json.data.entries || []);
          setTotal(json.data.total || 0);
          setTotalPages(json.data.totalPages || 1);
        }
      } catch {
        // silent
      } finally {
        if (!ignore) setLedgerLoading(false);
      }
    }
    loadLedger();
    return () => {
      ignore = true;
    };
  }, [activeTab, startDate, endDate, moduleFilter, methodFilter, search, page, refreshKey]);

  function applyPreset(preset: CashbookPeriodPreset) {
    if (preset === "TODAY") {
      const t = getKolkataTodayYmd();
      setStartDate(t);
      setEndDate(t);
    } else if (preset === "YESTERDAY") {
      const y = getKolkataYesterdayYmd();
      setStartDate(y);
      setEndDate(y);
    } else if (preset === "THIS_WEEK") {
      const w = getKolkataThisWeekRangeYmd();
      setStartDate(w.startDate);
      setEndDate(w.endDate);
    } else if (preset === "THIS_MONTH") {
      const m = getKolkataThisMonthRangeYmd();
      setStartDate(m.startDate);
      setEndDate(m.endDate);
    } else if (preset === "FINANCIAL_YEAR") {
      const fy = getKolkataFinancialYearRangeYmd();
      setStartDate(fy.startDate);
      setEndDate(fy.endDate);
    }
    setPeriodPreset(preset);
    setPage(1);
  }

  const periodInflows = Number(report?.summary?.periodInflows?.total || 0);
  const periodOutflows = Number(report?.summary?.periodOutflows?.total || 0);
  const netMovement = periodInflows - periodOutflows;
  const openingBalance = Number(report?.summary?.openingBalances?.total || 0);
  const closingBalance = Number(report?.summary?.closingBalances?.total || 0);

  const activeFilterCount =
    (moduleFilter !== "ALL" ? 1 : 0) + (methodFilter !== "ALL" ? 1 : 0);

  return (
    <div className="space-y-4 pb-6 min-w-0 print:p-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 sm:h-6 sm:w-6 text-[#176B3A] shrink-0" />
            <span>Cashbook Reports</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track money inflows, outflows, payment methods, and opening/closing balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link href="/cashbook">
            <Button variant="outline" size="sm" leftIcon={<ExternalLink className="h-3.5 w-3.5" />}>
              Cashbook
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={reportLoading}
            leftIcon={<RefreshCw className={`h-4 w-4 ${reportLoading ? "animate-spin" : ""}`} />}
          >
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            leftIcon={<Printer className="h-4 w-4" />}
          >
            Print
          </Button>
        </div>
      </div>

      {/* Print-only Heading */}
      <div className="hidden print:block border-b pb-2 mb-3">
        <h1 className="text-lg font-bold">KASI Agri Agencies — Cashbook Financial Report</h1>
        <p className="text-xs text-slate-600">
          Period: {formatDDMMYYYY(startDate)} to {formatDDMMYYYY(endDate)} (IST)
        </p>
      </div>

      <div className="print:hidden">
        <RecordsNav />
      </div>

      {/* Date Filters */}
      <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-1.5 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 min-w-0">
            {(
              [
                { key: "TODAY", label: "Today" },
                { key: "YESTERDAY", label: "Yesterday" },
                { key: "THIS_WEEK", label: "This Week" },
                { key: "THIS_MONTH", label: "This Month" },
                { key: "FINANCIAL_YEAR", label: "Financial Year" },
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

          <span className="text-[11px] font-medium text-[#176B3A] shrink-0">
            Period: {formatDDMMYYYY(startDate)} – {formatDDMMYYYY(endDate)} (IST)
          </span>
        </div>
      </Card>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* 5 Overview KPI Cards */}
      {reportLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <Card className="p-3 bg-white border border-emerald-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800 truncate">
                Total Inflows
              </p>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-emerald-700 truncate">
              {formatInr(periodInflows)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-rose-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-800 truncate">
                Total Outflows
              </p>
              <TrendingDown className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-rose-700 truncate">
              {formatInr(periodOutflows)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 truncate">
                Net Cash Movement
              </p>
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            </div>
            <p
              className={`mt-1.5 text-base font-bold truncate ${
                netMovement >= 0 ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {netMovement >= 0 ? "+" : ""}
              {formatInr(netMovement)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                Opening Balance
              </p>
              <Wallet className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-slate-900 truncate">
              {formatInr(openingBalance)}
            </p>
          </Card>

          <Card className="col-span-2 sm:col-span-1 p-3 bg-white border border-emerald-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#176B3A] truncate">
                Closing Balance
              </p>
              <Coins className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-[#176B3A] truncate">
              {formatInr(closingBalance)}
            </p>
          </Card>
        </div>
      )}

      {/* Horizontally Scrollable Report Tabs */}
      <div className="w-full max-w-full overflow-x-auto scrollbar-none border-b border-slate-200 print:hidden">
        <div className="flex items-center gap-1 min-w-max">
          {(
            [
              { key: "all", label: "All Transactions" },
              { key: "in", label: "Money In" },
              { key: "out", label: "Money Out" },
              { key: "categories", label: "Category Breakdown" },
              { key: "methods", label: "Payment Method Breakdown" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setPage(1);
              }}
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

      {/* Transaction Tabs: All / Money In / Money Out */}
      {(activeTab === "all" || activeTab === "in" || activeTab === "out") && (
        <div className="space-y-2.5">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2 print:hidden">
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search voucher #, description, or method..."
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
                    onClick={() => {
                      setSearch("");
                      setModuleFilter("ALL");
                      setMethodFilter("ALL");
                      setPage(1);
                    }}
                    className="h-9 gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </Button>
                )}
              </div>
            </div>

            <div className={`${filtersExpanded ? "grid" : "hidden"} lg:grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100`}>
              <select
                value={moduleFilter}
                onChange={(e) => {
                  setModuleFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by transaction category"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Categories / Sources</option>
                <option value="SALES">Sales</option>
                <option value="CUSTOMER_KHATA">Customer Accounts</option>
                <option value="EXPENSES">Operating Expenses</option>
                <option value="SUPPLIERS">Supplier Payments</option>
                <option value="PURCHASES">Purchase Payments</option>
              </select>

              <select
                value={methodFilter}
                onChange={(e) => {
                  setMethodFilter(e.target.value);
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
            </div>
          </Card>

          {ledgerLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <Card className="p-8 text-center text-xs text-slate-500">
              No cashbook transactions found for this selection.
            </Card>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block">
                <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Voucher / Ref #</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Category / Type</TableHead>
                        <TableHead>Method</TableHead>
                        <TableHead className="text-right">Money In</TableHead>
                        <TableHead className="text-right">Money Out</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {entries.map((e) => (
                        <TableRow key={e.id} className="hover:bg-slate-50/70">
                          <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                            {new Date(e.date).toLocaleDateString("en-IN")}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold text-[#176B3A]">
                            {e.reference}
                          </TableCell>
                          <TableCell className="text-xs text-slate-900 max-w-[280px] truncate">
                            {e.description}
                          </TableCell>
                          <TableCell>
                            <Badge variant="neutral" size="sm">
                              {formatModuleLabel(e.module)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-slate-700">
                            {formatMethodLabel(e.paymentMethod)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold text-emerald-700">
                            {e.inflow > 0 ? formatInr(e.inflow) : "-"}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold text-rose-700">
                            {e.outflow > 0 ? formatInr(e.outflow) : "-"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              </div>

              {/* Mobile & Tablet Compact Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 lg:hidden">
                {entries.map((e) => (
                  <Card key={e.id} className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-[#176B3A] truncate">{e.reference}</p>
                        <p className="text-xs font-semibold text-slate-900 line-clamp-1">{e.description}</p>
                      </div>
                      <Badge variant="neutral" size="sm">{formatModuleLabel(e.module)}</Badge>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-xs">
                      <span className="text-slate-500">
                        {new Date(e.date).toLocaleDateString("en-IN")} · {formatMethodLabel(e.paymentMethod)}
                      </span>
                      {e.inflow > 0 ? (
                        <span className="font-mono text-sm font-bold text-emerald-700">+{formatInr(e.inflow)}</span>
                      ) : (
                        <span className="font-mono text-sm font-bold text-rose-700">-{formatInr(e.outflow)}</span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-1 text-xs text-slate-600 print:hidden">
                  <span>
                    Page {page} of {totalPages} ({total} transactions)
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
        </div>
      )}

      {/* TAB 4: Category Breakdown (Source Modules + Operating Expense Categories) */}
      {activeTab === "categories" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900">
              Cashbook Flows by Source Module
            </h2>
            {(report?.moduleBreakdown || []).length === 0 ? (
              <p className="text-xs text-slate-500">No cashbook movements in this period.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {(report?.moduleBreakdown || []).map((m: any) => (
                  <div key={m.module} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{formatModuleLabel(m.module)}</p>
                      <p className="text-[11px] text-slate-500">{m.count} transactions</p>
                    </div>
                    <div className="text-right font-mono">
                      {m.inflow > 0 && <p className="text-emerald-700 font-bold">+{formatInr(m.inflow)}</p>}
                      {m.outflow > 0 && <p className="text-rose-700 font-bold">-{formatInr(m.outflow)}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900">
              Operating Expense Category Breakdown
            </h2>
            {(report?.categoryBreakdown || []).length === 0 ? (
              <p className="text-xs text-slate-500">
                No recorded operating expenses in this period.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {(report?.categoryBreakdown || []).map((c: any) => (
                  <div key={c.categoryId} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-900">
                        {c.categoryName} ({c.count})
                      </span>
                      <span className="font-mono font-bold text-rose-700">
                        {formatInr(c.totalAmount)} ({c.percentage}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-rose-500 rounded-full" style={{ width: `${c.percentage}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: Payment Method Breakdown + Daily Trend */}
      {activeTab === "methods" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"] as const).map((methodKey) => {
              const row = report?.methodBreakdown?.[methodKey] || {
                opening: 0,
                inflow: 0,
                outflow: 0,
                net: 0,
                closing: 0,
              };
              return (
                <Card key={methodKey} className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                    <span className="font-bold text-slate-900">{formatMethodLabel(methodKey)}</span>
                    <Wallet className="w-4 h-4 text-[#176B3A]" />
                  </div>
                  <div className="space-y-1 font-mono">
                    <div className="flex justify-between text-slate-600">
                      <span>Opening</span>
                      <span>{formatInr(row.opening)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Inflow</span>
                      <span>+{formatInr(row.inflow)}</span>
                    </div>
                    <div className="flex justify-between text-rose-700 font-semibold">
                      <span>Outflow</span>
                      <span>-{formatInr(row.outflow)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 border-t border-slate-100 pt-1">
                      <span>Closing</span>
                      <span className="text-[#176B3A]">{formatInr(row.closing)}</span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900">
              Daily Cash Movement Trend (Asia/Kolkata)
            </h2>
            {(report?.dailyTimeline || []).length === 0 ? (
              <p className="text-xs text-slate-500">No daily movements in this period.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {(report?.dailyTimeline || []).map((d: any) => (
                  <div key={d.date} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">{formatDDMMYYYY(d.date)}</span>
                    <div className="flex flex-wrap items-center gap-3 font-mono">
                      <span className="text-emerald-700">In: +{formatInr(d.inflow)}</span>
                      <span className="text-rose-700">Out: -{formatInr(d.outflow)}</span>
                      <span className="font-bold text-slate-900">Close: {formatInr(d.closingBalance)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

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
        onClear={() => applyPreset("THIS_MONTH")}
      />
    </div>
  );
}
