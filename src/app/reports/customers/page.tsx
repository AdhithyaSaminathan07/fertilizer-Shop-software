"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  RefreshCw,
  Search,
  Calendar,
  TrendingUp,
  CreditCard,
  AlertTriangle,
  Wallet,
  CheckCircle2,
  SlidersHorizontal,
  X,
  ExternalLink,
  FileText,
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
import {
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
  formatDDMMYYYY,
} from "@/lib/date-periods";

type PeriodPreset = "ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM";
type CustomerTab = "summary" | "payments" | "outstanding" | "advances";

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

export default function CustomerAccountReportsPage() {
  const [activeTab, setActiveTab] = React.useState<CustomerTab>("summary");

  // Data states
  const [customers, setCustomers] = React.useState<any[]>([]);
  const [payments, setPayments] = React.useState<any[]>([]);
  const [sales, setSales] = React.useState<any[]>([]);
  const [salesSummary, setSalesSummary] = React.useState({
    totalSales: 0,
    totalBills: 0,
    amountCollected: 0,
    outstandingBalance: 0,
  });

  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Date period filter (applies to period-based sales & payments, NOT lifetime balances)
  const [periodPreset, setPeriodPreset] = React.useState<PeriodPreset>("ALL");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [customRangeOpen, setCustomRangeOpen] = React.useState(false);

  // Tab 1: Account Summary filters
  const [custSearch, setCustSearch] = React.useState("");
  const [custFilter, setCustFilter] = React.useState<
    "ALL" | "WITH_OUTSTANDING" | "WITH_ADVANCE" | "FULLY_PAID"
  >("ALL");
  const [custSort, setCustSort] = React.useState<"outstanding" | "purchases" | "advance" | "name">("outstanding");
  const [custFiltersExpanded, setCustFiltersExpanded] = React.useState(false);

  // Tab 2: Payment History filters & popup
  const [paySearch, setPaySearch] = React.useState("");
  const [payCustomerId, setPayCustomerId] = React.useState("ALL");
  const [payMethod, setPayMethod] = React.useState("ALL");
  const [payStatus, setPayStatus] = React.useState("ALL");
  const [payFiltersExpanded, setPayFiltersExpanded] = React.useState(false);
  const [selectedPayment, setSelectedPayment] = React.useState<any | null>(null);

  // Tab 3: Outstanding Accounts filters
  const [outSearch, setOutSearch] = React.useState("");
  const [outPayStatus, setOutPayStatus] = React.useState<"DUE" | "ALL" | "PAID" | "PARTIALLY_PAID" | "UNPAID">("DUE");

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const payParams = new URLSearchParams({ limit: "100", page: "1" });
        const saleParams = new URLSearchParams({ limit: "100", page: "1", productOnly: "true" });
        if (fromDate) {
          payParams.set("fromDate", fromDate);
          saleParams.set("fromDate", fromDate);
        }
        if (toDate) {
          payParams.set("toDate", toDate);
          saleParams.set("toDate", toDate);
        }

        const [custRes, payRes, saleRes] = await Promise.all([
          fetch("/api/customers?limit=100", { credentials: "same-origin" }),
          fetch(`/api/customers/payments?${payParams.toString()}`, { credentials: "same-origin" }),
          fetch(`/api/sales?${saleParams.toString()}`, { credentials: "same-origin" }),
        ]);

        if (ignore) return;

        if (!custRes.ok) {
          setErrorMsg("Unable to load customer accounts. Please verify permissions or refresh.");
        }

        if (custRes.ok) {
          const j = await custRes.json();
          if (j.success && j.data) {
            setCustomers(j.data.customers || j.data.items || []);
          }
        }
        if (payRes.ok) {
          const j = await payRes.json();
          if (j.success && j.data) {
            setPayments(j.data.payments || []);
          }
        }
        if (saleRes.ok) {
          const j = await saleRes.json();
          if (j.success && j.data) {
            setSales(j.data.sales || []);
            if (j.data.summary) setSalesSummary(j.data.summary);
          }
        }
      } catch {
        if (!ignore) setErrorMsg("Network error while loading customer account reports.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [fromDate, toDate, refreshKey]);

  // Lifetime KPI totals from customer accounts
  const lifetimeStats = React.useMemo(() => {
    let grossOutstanding = 0;
    let availableAdvances = 0;
    let netReceivable = 0;
    for (const c of customers) {
      const out = Math.max(0, Number(c.outstandingCredit || 0));
      const adv = Math.max(0, Number(c.advanceBalance || 0));
      grossOutstanding += out;
      availableAdvances += adv;
      netReceivable += Math.max(0, out - adv);
    }
    return {
      totalCustomers: customers.length,
      grossOutstanding,
      availableAdvances,
      netReceivable,
    };
  }, [customers]);

  // Recorded payments total (excluding REVERSED)
  const recordedPaymentTotal = React.useMemo(() => {
    return payments
      .filter((p) => p.status === "RECORDED")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  }, [payments]);

  // Tab 1: Filtered & sorted customers
  const filteredCustomers = React.useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    const list = customers.filter((c) => {
      const out = Math.max(0, Number(c.outstandingCredit || 0));
      const adv = Math.max(0, Number(c.advanceBalance || 0));
      if (custFilter === "WITH_OUTSTANDING" && out <= 0) return false;
      if (custFilter === "WITH_ADVANCE" && adv <= 0) return false;
      if (custFilter === "FULLY_PAID" && out > 0) return false;
      if (q) {
        const hit =
          (c.name || "").toLowerCase().includes(q) ||
          (c.phone || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (custSort === "purchases") return (b.totalPurchases || 0) - (a.totalPurchases || 0);
      if (custSort === "advance") return (b.advanceBalance || 0) - (a.advanceBalance || 0);
      if (custSort === "name") return (a.name || "").localeCompare(b.name || "");
      return (b.outstandingCredit || 0) - (a.outstandingCredit || 0);
    });
    return list;
  }, [customers, custSearch, custFilter, custSort]);

  // Tab 2: Filtered customer payments
  const filteredPayments = React.useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      const cId = p.customerId?._id || p.customerId;
      if (payCustomerId !== "ALL" && String(cId) !== payCustomerId) return false;
      if (payMethod !== "ALL" && p.paymentMethod !== payMethod) return false;
      if (payStatus !== "ALL" && p.status !== payStatus) return false;
      if (q) {
        const hit =
          (p.paymentNumber || "").toLowerCase().includes(q) ||
          (p.customerSnapshot?.name || "").toLowerCase().includes(q) ||
          (p.transactionReference || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [payments, payCustomerId, payMethod, payStatus, paySearch]);

  // Tab 3: Outstanding product invoices
  const filteredInvoices = React.useMemo(() => {
    const q = outSearch.trim().toLowerCase();
    return sales.filter((s) => {
      if (s.status === "CANCELLED") return false;
      const gt = Number(s.grandTotal || 0);
      const out = Number(s.outstandingAmount || 0);
      const invStatus = out <= 0.009 ? "PAID" : out < gt ? "PARTIALLY_PAID" : "UNPAID";

      if (outPayStatus === "DUE" && out <= 0.009) return false;
      if (outPayStatus !== "DUE" && outPayStatus !== "ALL" && invStatus !== outPayStatus) return false;
      if (q) {
        const hit =
          (s.invoiceNumber || "").toLowerCase().includes(q) ||
          (s.customerSnapshot?.name || "").toLowerCase().includes(q) ||
          (s.customerSnapshot?.phone || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [sales, outPayStatus, outSearch]);

  // Tab 4: Customer Advance Vouchers & Customers with Advances
  const advanceVouchers = React.useMemo(() => {
    return payments.filter(
      (p) =>
        p.status === "RECORDED" &&
        (p.paymentType === "ADVANCE_DEPOSIT" ||
          Number(p.remainingAdvanceAmount || 0) > 0 ||
          (Array.isArray(p.advanceUsage) && p.advanceUsage.length > 0))
    );
  }, [payments]);

  const payActiveFilterCount =
    (payCustomerId !== "ALL" ? 1 : 0) +
    (payMethod !== "ALL" ? 1 : 0) +
    (payStatus !== "ALL" ? 1 : 0);

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Users className="h-5 w-5 sm:h-6 sm:w-6 text-[#176B3A] shrink-0" />
            <span>Customer Account Reports</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track customer accounts, collections, outstanding balances, and advances.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link href="/customers">
            <Button variant="outline" size="sm" leftIcon={<ExternalLink className="h-3.5 w-3.5" />}>
              Customers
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

      {/* Date Filter Bar */}
      <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-1.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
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
                onClick={() => {
                  if (opt.key === "ALL") {
                    setFromDate("");
                    setToDate("");
                    setPeriodPreset("ALL");
                  } else if (opt.key === "TODAY") {
                    const t = getKolkataTodayYmd();
                    setFromDate(t);
                    setToDate(t);
                    setPeriodPreset("TODAY");
                  } else if (opt.key === "YESTERDAY") {
                    const y = getKolkataYesterdayYmd();
                    setFromDate(y);
                    setToDate(y);
                    setPeriodPreset("YESTERDAY");
                  } else if (opt.key === "THIS_WEEK") {
                    const w = getKolkataThisWeekRangeYmd();
                    setFromDate(w.startDate);
                    setToDate(w.endDate);
                    setPeriodPreset("THIS_WEEK");
                  } else {
                    const m = getKolkataThisMonthRangeYmd();
                    setFromDate(m.startDate);
                    setToDate(m.endDate);
                    setPeriodPreset("THIS_MONTH");
                  }
                }}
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
          <span className="text-[11px] text-slate-500 shrink-0">
            {periodPreset === "ALL"
              ? "All Time sales & current lifetime account balances"
              : `Period (${formatDDMMYYYY(fromDate)} – ${formatDDMMYYYY(toDate)}) · Lifetime balances unaffected`}
          </span>
        </div>
      </Card>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* 6 Compact KPI Cards */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                Total Customers
              </p>
              <Users className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-slate-900">{lifetimeStats.totalCustomers}</p>
          </Card>

          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                Product Sales {periodPreset !== "ALL" ? "(Period)" : ""}
              </p>
              <TrendingUp className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-slate-900 truncate">
              {formatInr(salesSummary.totalSales)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-emerald-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800 truncate">
                Collected {periodPreset !== "ALL" ? "(Period)" : ""}
              </p>
              <CreditCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-emerald-700 truncate">
              {formatInr(salesSummary.amountCollected)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-amber-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 truncate">
                Gross Outstanding
              </p>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-amber-700 truncate">
              {formatInr(lifetimeStats.grossOutstanding)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-emerald-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800 truncate">
                Available Advances
              </p>
              <Wallet className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-emerald-700 truncate">
              {formatInr(lifetimeStats.availableAdvances)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 truncate">
                Net Receivable
              </p>
              <CheckCircle2 className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-slate-900 truncate">
              {formatInr(lifetimeStats.netReceivable)}
            </p>
          </Card>
        </div>
      )}

      {/* Horizontally Scrollable Report Tabs */}
      <div className="w-full max-w-full overflow-x-auto scrollbar-none border-b border-slate-200">
        <div className="flex items-center gap-1 min-w-max">
          {(
            [
              { key: "summary", label: `Account Summary (${filteredCustomers.length})` },
              { key: "payments", label: `Account Payments (${filteredPayments.length})` },
              { key: "outstanding", label: `Outstanding Accounts (${filteredInvoices.length})` },
              { key: "advances", label: "Customer Advances" },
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

      {/* TAB 1: Customer Account Summary */}
      {activeTab === "summary" && (
        <div className="space-y-2.5">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  placeholder="Search customer name or phone..."
                  className="pl-8 h-9 text-xs sm:text-sm bg-slate-50"
                />
              </div>
              <select
                value={custSort}
                onChange={(e) => setCustSort(e.target.value as any)}
                aria-label="Sort customer accounts"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="outstanding">Sort: Highest Outstanding</option>
                <option value="purchases">Sort: Highest Purchase Value</option>
                <option value="advance">Sort: Highest Advance</option>
                <option value="name">Sort: Customer Name</option>
              </select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCustFiltersExpanded((v) => !v)}
                className="h-9 text-xs lg:hidden"
                leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              >
                Filters
              </Button>
            </div>

            <div className={`${custFiltersExpanded ? "flex" : "hidden"} lg:flex flex-wrap gap-1.5`}>
              {(
                [
                  { key: "ALL", label: "All Customers" },
                  { key: "WITH_OUTSTANDING", label: "With Outstanding" },
                  { key: "WITH_ADVANCE", label: "With Advance" },
                  { key: "FULLY_PAID", label: "Fully Paid" },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setCustFilter(f.key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                    custFilter === f.key
                      ? "bg-[#176B3A] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </Card>

          <div className="hidden lg:block">
            <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Total Purchases</TableHead>
                    <TableHead className="text-right">Amount Paid</TableHead>
                    <TableHead className="text-right">Gross Outstanding</TableHead>
                    <TableHead className="text-right">Available Advance</TableHead>
                    <TableHead className="text-right">Net Receivable</TableHead>
                    <TableHead>Account Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCustomers.map((c) => {
                    const cId = c._id || c.id;
                    const gross = Math.max(0, Number(c.outstandingCredit || 0));
                    const adv = Math.max(0, Number(c.advanceBalance || 0));
                    const net = Math.max(0, gross - adv);
                    return (
                      <TableRow key={cId} className="hover:bg-slate-50/60">
                        <TableCell>
                          <Link href={`/customers/${cId}`} className="font-semibold text-slate-900 hover:text-[#176B3A]">
                            {c.name}
                          </Link>
                          <p className="text-[11px] text-slate-500">
                            {c.phone} {c.village ? `· ${c.village}` : ""}
                          </p>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">{formatInr(c.totalPurchases)}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-emerald-700">{formatInr(c.totalPaid)}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold text-amber-700">{formatInr(gross)}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold text-emerald-700">{formatInr(adv)}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold text-slate-900">{formatInr(net)}</TableCell>
                        <TableCell>
                          <Badge variant={c.status === "ACTIVE" ? "success" : "neutral"} size="sm">
                            {c.status || "ACTIVE"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex gap-1">
                            <Link href={`/customers/${cId}`}>
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">View</Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setPayCustomerId(cId);
                                setActiveTab("payments");
                              }}
                              className="h-7 px-2 text-xs text-[#176B3A]"
                            >
                              Payments
                            </Button>
                            <Link href={`/customers/${cId}?tab=timeline`}>
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-slate-700">
                                History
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 lg:hidden">
            {filteredCustomers.map((c) => {
              const cId = c._id || c.id;
              const gross = Math.max(0, Number(c.outstandingCredit || 0));
              const adv = Math.max(0, Number(c.advanceBalance || 0));
              const net = Math.max(0, gross - adv);
              return (
                <Card key={cId} className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/customers/${cId}`} className="font-bold text-sm text-slate-900 hover:text-[#176B3A] truncate block">
                        {c.name}
                      </Link>
                      <p className="text-[11px] text-slate-500">{c.phone}</p>
                    </div>
                    <Badge variant={c.status === "ACTIVE" ? "success" : "neutral"} size="sm">
                      {c.status || "ACTIVE"}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-2">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total Purchases</span>
                      <span className="font-mono font-semibold text-slate-900">{formatInr(c.totalPurchases)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Amount Paid</span>
                      <span className="font-mono font-semibold text-emerald-700">{formatInr(c.totalPaid)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Gross Outstanding</span>
                      <span className="font-mono font-bold text-amber-700">{formatInr(gross)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Available Advance</span>
                      <span className="font-mono font-bold text-emerald-700">{formatInr(adv)}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                    <span>
                      Net Receivable: <strong className="font-mono text-slate-900">{formatInr(net)}</strong>
                    </span>
                    <div className="flex gap-1.5">
                      <Link href={`/customers/${cId}`}>
                        <Button variant="outline" size="sm" className="h-7 px-2 text-xs">View</Button>
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPayCustomerId(cId);
                          setActiveTab("payments");
                        }}
                        className="h-7 px-2 text-xs text-[#176B3A]"
                      >
                        Payments
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Customer Payment History */}
      {activeTab === "payments" && (
        <div className="space-y-2.5">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  placeholder="Search payment #, customer, or UTR..."
                  className="pl-8 h-9 text-xs sm:text-sm bg-slate-50 w-full"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant={payFiltersExpanded || payActiveFilterCount > 0 ? "primary" : "outline"}
                  size="sm"
                  onClick={() => setPayFiltersExpanded((v) => !v)}
                  className="h-9 gap-1.5 text-xs lg:hidden flex-1 sm:flex-initial justify-center"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filters</span>
                  {payActiveFilterCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-white/25 px-1.5 text-[10px] font-bold">
                      {payActiveFilterCount}
                    </span>
                  )}
                </Button>
                {(payActiveFilterCount > 0 || paySearch.trim() !== "") && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPaySearch("");
                      setPayCustomerId("ALL");
                      setPayMethod("ALL");
                      setPayStatus("ALL");
                    }}
                    className="h-9 gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </Button>
                )}
              </div>
            </div>

            <div className={`${payFiltersExpanded ? "grid" : "hidden"} lg:grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100`}>
              <select
                value={payCustomerId}
                onChange={(e) => setPayCustomerId(e.target.value)}
                aria-label="Filter payments by customer"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Customers</option>
                {customers.map((c) => (
                  <option key={c._id || c.id} value={c._id || c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                aria-label="Filter by payment method"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Methods</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CHEQUE">Cheque</option>
              </select>
              <select
                value={payStatus}
                onChange={(e) => setPayStatus(e.target.value)}
                aria-label="Filter by payment status"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="RECORDED">Recorded</option>
                <option value="REVERSED">Reversed</option>
              </select>
            </div>

            <div className="text-[11px] text-slate-500 pt-1">
              Recorded Account Payments in view: <strong className="font-mono text-emerald-700">{formatInr(recordedPaymentTotal)}</strong>
            </div>
          </Card>

          <div className="hidden lg:block">
            <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Voucher #</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Payment Date</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Reference / UTR</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayments.map((p) => (
                    <TableRow
                      key={p._id || p.id}
                      onClick={() => setSelectedPayment(p)}
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <TableCell className="font-mono text-xs font-semibold text-[#176B3A]">{p.paymentNumber}</TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">{p.customerSnapshot?.name || "-"}</TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {new Date(p.paymentDate || p.createdAt).toLocaleDateString("en-IN")}
                      </TableCell>
                      <TableCell><Badge variant="neutral" size="sm">{p.paymentMethod}</Badge></TableCell>
                      <TableCell className="text-xs font-mono text-slate-500">{p.transactionReference || "-"}</TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-emerald-700">{formatInr(p.amount)}</TableCell>
                      <TableCell>
                        <Badge variant={p.status === "REVERSED" ? "danger" : "success"} size="sm">
                          {p.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:hidden">
            {filteredPayments.map((p) => (
              <Card
                key={p._id || p.id}
                onClick={() => setSelectedPayment(p)}
                className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-1.5 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[#176B3A] truncate">{p.paymentNumber}</p>
                    <p className="text-sm font-semibold text-slate-900 truncate">{p.customerSnapshot?.name}</p>
                  </div>
                  <Badge variant={p.status === "REVERSED" ? "danger" : "success"} size="sm">
                    {p.status}
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                  <span className="text-slate-600">
                    {new Date(p.paymentDate || p.createdAt).toLocaleDateString("en-IN")} · {p.paymentMethod}
                  </span>
                  <span className="font-mono text-sm font-bold text-emerald-700">{formatInr(p.amount)}</span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Outstanding Accounts */}
      {activeTab === "outstanding" && (
        <div className="space-y-2.5">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  value={outSearch}
                  onChange={(e) => setOutSearch(e.target.value)}
                  placeholder="Search invoice #, customer name, or phone..."
                  className="pl-8 h-9 text-xs sm:text-sm bg-slate-50"
                />
              </div>
              <select
                value={outPayStatus}
                onChange={(e) => setOutPayStatus(e.target.value as any)}
                aria-label="Filter invoices by payment status"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="DUE">Unpaid &amp; Partially Paid</option>
                <option value="UNPAID">Unpaid Only</option>
                <option value="PARTIALLY_PAID">Partially Paid Only</option>
                <option value="PAID">Paid Only</option>
                <option value="ALL">All Invoices</option>
              </select>
            </div>
          </Card>

          <div className="hidden lg:block">
            <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Invoice #</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Invoice Amt</TableHead>
                    <TableHead className="text-right">Amount Paid</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Invoice</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInvoices.map((s) => {
                    const gt = Number(s.grandTotal || 0);
                    const out = Number(s.outstandingAmount || 0);
                    const paid = Math.max(0, gt - out);
                    const st = out <= 0.009 ? "PAID" : out < gt ? "PARTIALLY PAID" : "UNPAID";
                    return (
                      <TableRow key={s._id} className="hover:bg-slate-50/60">
                        <TableCell className="text-xs font-medium text-slate-900">
                          {s.customerSnapshot?.name || "Walk-in Customer"}
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold text-[#176B3A]">
                          {s.invoiceNumber}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {new Date(s.invoiceDate || s.createdAt).toLocaleDateString("en-IN")}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">{formatInr(gt)}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-emerald-700">{formatInr(paid)}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold text-amber-700">{formatInr(out)}</TableCell>
                        <TableCell>
                          <Badge variant={st === "PAID" ? "success" : st === "PARTIALLY PAID" ? "warning" : "danger"} size="sm">
                            {st}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Link href={`/billing/${s._id}`}>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-[#176B3A]">
                              <FileText className="w-3.5 h-3.5 mr-1" /> View
                            </Button>
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:hidden">
            {filteredInvoices.map((s) => {
              const gt = Number(s.grandTotal || 0);
              const out = Number(s.outstandingAmount || 0);
              const paid = Math.max(0, gt - out);
              const st = out <= 0.009 ? "PAID" : out < gt ? "PARTIAL" : "UNPAID";
              return (
                <Card key={s._id} className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-[#176B3A]">{s.invoiceNumber}</p>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {s.customerSnapshot?.name || "Walk-in Customer"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(s.invoiceDate || s.createdAt).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <Badge variant={st === "PAID" ? "success" : st === "PARTIAL" ? "warning" : "danger"} size="sm">
                      {st}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total</span>
                      <span className="font-mono font-bold text-slate-900">{formatInr(gt)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Paid</span>
                      <span className="font-mono font-semibold text-emerald-700">{formatInr(paid)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Due</span>
                      <span className="font-mono font-bold text-amber-700">{formatInr(out)}</span>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Link href={`/billing/${s._id}`}>
                      <Button variant="outline" size="sm" className="h-7 text-xs">View Invoice</Button>
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: Customer Advances */}
      {activeTab === "advances" && (
        <div className="space-y-3">
          <Card className="p-3.5 bg-white border border-slate-200/80 space-y-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              Customer Advance Deposits &amp; Invoice Applications
            </h3>
            {advanceVouchers.length === 0 ? (
              <p className="text-xs text-slate-500">No advance deposit vouchers in the selected period.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {advanceVouchers.map((v) => {
                  const used = (v.advanceUsage || []).reduce((s: number, u: any) => s + Number(u.amountUsed || 0), 0);
                  return (
                    <div key={v._id || v.id} className="py-2.5 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-[#176B3A]">{v.paymentNumber}</span>
                          <span className="text-slate-700 font-medium ml-2">{v.customerSnapshot?.name}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span>Deposited: <strong>{formatInr(v.amount)}</strong></span>
                          <span>Used: <strong>{formatInr(used)}</strong></span>
                          <span className="text-emerald-700">Available: <strong>{formatInr(v.remainingAdvanceAmount || 0)}</strong></span>
                        </div>
                      </div>
                      {Array.isArray(v.advanceUsage) && v.advanceUsage.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {v.advanceUsage.map((u: any, idx: number) => (
                            <span key={idx} className="inline-flex items-center rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] text-emerald-900">
                              Applied to {u.invoiceNumber}: {formatInr(u.amountUsed)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Payment Details Popup */}
      <Dialog
        open={Boolean(selectedPayment)}
        onOpenChange={(open) => {
          if (!open) setSelectedPayment(null);
        }}
        title={selectedPayment ? `Payment ${selectedPayment.paymentNumber}` : "Payment Details"}
        description={
          selectedPayment
            ? `${selectedPayment.customerSnapshot?.name || "Customer"} · ${new Date(
                selectedPayment.paymentDate || selectedPayment.createdAt
              ).toLocaleDateString("en-IN")}`
            : undefined
        }
        maxWidth="lg"
      >
        {selectedPayment && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div>
                <p className="text-[10px] uppercase text-slate-500">Amount</p>
                <p className="font-mono font-bold text-sm text-emerald-700">{formatInr(selectedPayment.amount)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Method / UTR</p>
                <p className="font-semibold text-slate-800">
                  {selectedPayment.paymentMethod} {selectedPayment.transactionReference ? `(${selectedPayment.transactionReference})` : ""}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Remaining Advance</p>
                <p className="font-mono font-bold text-emerald-700">
                  {formatInr(selectedPayment.remainingAdvanceAmount || 0)}
                </p>
              </div>
            </div>

            {Array.isArray(selectedPayment.allocations) && selectedPayment.allocations.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold text-slate-700 uppercase text-[11px]">Invoice Allocations</p>
                {selectedPayment.allocations.map((a: any, idx: number) => (
                  <div key={idx} className="flex justify-between rounded border border-slate-200 px-2.5 py-1.5">
                    <span className="font-mono">{a.invoiceNumber}</span>
                    <span className="font-mono font-bold">{formatInr(a.allocatedAmount)}</span>
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(selectedPayment.advanceUsage) && selectedPayment.advanceUsage.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold text-slate-700 uppercase text-[11px]">Advance Applications</p>
                {selectedPayment.advanceUsage.map((u: any, idx: number) => (
                  <div key={idx} className="flex justify-between rounded border border-emerald-200 bg-emerald-50/40 px-2.5 py-1.5">
                    <span className="font-mono">{u.invoiceNumber}</span>
                    <span className="font-mono font-bold text-emerald-800">{formatInr(u.amountUsed)}</span>
                  </div>
                ))}
              </div>
            )}

            {selectedPayment.status === "REVERSED" && selectedPayment.reversal && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-800">
                Reversed on{" "}
                {selectedPayment.reversal.reversedAt
                  ? new Date(selectedPayment.reversal.reversedAt).toLocaleDateString("en-IN")
                  : "-"}
                : {selectedPayment.reversal.reason || "No reason recorded"}
              </div>
            )}
          </div>
        )}
      </Dialog>

      <DateRangeDialog
        open={customRangeOpen}
        onOpenChange={setCustomRangeOpen}
        startDate={fromDate}
        endDate={toDate}
        onApply={(fromYmd, toYmd) => {
          setFromDate(fromYmd);
          setToDate(toYmd);
          setPeriodPreset("CUSTOM");
        }}
        onClear={() => {
          setFromDate("");
          setToDate("");
          setPeriodPreset("ALL");
        }}
      />
    </div>
  );
}
