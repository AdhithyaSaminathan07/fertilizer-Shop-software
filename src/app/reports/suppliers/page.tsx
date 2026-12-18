"use client";

import * as React from "react";
import Link from "next/link";
import {
  Truck,
  RefreshCw,
  Search,
  Calendar,
  CreditCard,
  Wallet,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Eye,
  FileText,
  ExternalLink,
  SlidersHorizontal,
  X,
  BarChart3,
  ChevronDown,
  ChevronUp,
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
type ReportTab = "summary" | "payments" | "settlements" | "advances" | "insights";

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

function toIstMonthKey(dateInput: string | Date): string {
  const d = new Date(dateInput);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  })
    .format(d)
    .slice(0, 7);
}

export default function SupplierReportsPage() {
  const [activeTab, setActiveTab] = React.useState<ReportTab>("summary");

  // Source data
  const [suppliers, setSuppliers] = React.useState<any[]>([]);
  const [supplierSummary, setSupplierSummary] = React.useState({
    totalSuppliers: 0,
    activeSuppliers: 0,
    totalGrossOutstanding: 0,
    totalAvailableAdvance: 0,
    totalNetPayable: 0,
  });
  const [payments, setPayments] = React.useState<any[]>([]);
  const [paymentStats, setPaymentStats] = React.useState({
    totalRecordedAmount: 0,
    totalAllocatedAmount: 0,
    totalUnallocatedAdvance: 0,
    reversedCount: 0,
  });
  const [purchases, setPurchases] = React.useState<any[]>([]);
  const [purchaseStats, setPurchaseStats] = React.useState({
    totalGrossAmount: 0,
    totalPaidAmount: 0,
    totalOutstandingAmount: 0,
  });

  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Period filter (applies to period-based activity: purchases & payments, NOT lifetime balances)
  const [periodPreset, setPeriodPreset] = React.useState<PeriodPreset>("ALL");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [customRangeOpen, setCustomRangeOpen] = React.useState(false);

  // Tab 1: Supplier Summary filters
  const [supSearch, setSupSearch] = React.useState("");
  const [supFilter, setSupFilter] = React.useState<
    "ALL" | "ACTIVE" | "INACTIVE" | "ARCHIVED" | "WITH_OUTSTANDING" | "WITH_ADVANCE"
  >("ALL");
  const [supSort, setSupSort] = React.useState<"purchases" | "outstanding" | "advance" | "name">("purchases");

  // Tab 2: Payment History filters & voucher modal
  const [paySearch, setPaySearch] = React.useState("");
  const [paySupplierId, setPaySupplierId] = React.useState("ALL");
  const [payMethod, setPayMethod] = React.useState("ALL");
  const [payStatus, setPayStatus] = React.useState("ALL");
  const [selectedVoucher, setSelectedVoucher] = React.useState<any | null>(null);

  // Tab 3: Purchase Settlement filters & purchase details modal
  const [settleSupplierId, setSettleSupplierId] = React.useState("ALL");
  const [settlePayStatus, setSettlePayStatus] = React.useState("ALL");
  const [settleReceiptStatus, setSettleReceiptStatus] = React.useState("ALL");
  const [viewingPurchase, setViewingPurchase] = React.useState<any | null>(null);
  const [detailPurchase, setDetailPurchase] = React.useState<any | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);

  const [filtersExpanded, setFiltersExpanded] = React.useState(false);
  const [payFiltersExpanded, setPayFiltersExpanded] = React.useState(false);
  const [expandedVouchers, setExpandedVouchers] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const purParams = new URLSearchParams({ limit: "100", page: "1" });
        const payParams = new URLSearchParams({ limit: "100", page: "1" });
        if (startDate) {
          purParams.set("startDate", startDate);
          payParams.set("startDate", startDate);
        }
        if (endDate) {
          purParams.set("endDate", endDate);
          payParams.set("endDate", endDate);
        }

        const [supRes, purRes, payRes] = await Promise.all([
          fetch("/api/suppliers?limit=100", { credentials: "same-origin" }),
          fetch(`/api/purchases?${purParams.toString()}`, { credentials: "same-origin" }),
          fetch(`/api/supplier-payments?${payParams.toString()}`, { credentials: "same-origin" }),
        ]);

        if (ignore) return;

        if (!supRes.ok) {
          setErrorMsg("Unable to load supplier records. Please check permissions or refresh.");
        }

        if (supRes.ok) {
          const j = await supRes.json();
          if (j.success && j.data) {
            setSuppliers(j.data.suppliers || []);
            if (j.data.summary) setSupplierSummary(j.data.summary);
          }
        }
        if (purRes.ok) {
          const j = await purRes.json();
          if (j.success && j.data) {
            setPurchases(j.data.purchases || []);
            if (j.data.stats) setPurchaseStats(j.data.stats);
          }
        }
        if (payRes.ok) {
          const j = await payRes.json();
          if (j.success && j.data) {
            setPayments(j.data.payments || []);
            if (j.data.stats) setPaymentStats(j.data.stats);
          }
        }
      } catch {
        if (!ignore) setErrorMsg("Network error while loading supplier reports.");
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [startDate, endDate, refreshKey]);

  async function openPurchaseDetails(po: any) {
    const id = po.id || po._id;
    setViewingPurchase(po);
    setDetailPurchase(null);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/purchases/${id}`, { credentials: "same-origin" });
      const j = await res.json();
      if (res.ok && j.success) {
        setDetailPurchase(j.data?.purchase || j.data || po);
      }
    } catch {
      // keep summary
    } finally {
      setDetailLoading(false);
    }
  }

  // Derived Tab 1: Filtered & sorted suppliers
  const filteredSuppliers = React.useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    const list = suppliers.filter((s) => {
      if (supFilter === "ACTIVE" && s.status !== "ACTIVE") return false;
      if (supFilter === "INACTIVE" && s.status !== "INACTIVE") return false;
      if (supFilter === "ARCHIVED" && s.status !== "ARCHIVED") return false;
      if (supFilter === "WITH_OUTSTANDING" && (s.outstandingBalance || 0) <= 0) return false;
      if (supFilter === "WITH_ADVANCE" && (s.advanceBalance || 0) <= 0) return false;
      if (q) {
        const hit =
          (s.name || "").toLowerCase().includes(q) ||
          (s.phone || "").toLowerCase().includes(q) ||
          (s.gstin || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (supSort === "outstanding") return (b.outstandingBalance || 0) - (a.outstandingBalance || 0);
      if (supSort === "advance") return (b.advanceBalance || 0) - (a.advanceBalance || 0);
      if (supSort === "name") return (a.name || "").localeCompare(b.name || "");
      return (b.totalPurchases || 0) - (a.totalPurchases || 0);
    });
    return list;
  }, [suppliers, supSearch, supFilter, supSort]);

  // Derived Tab 2: Filtered Payment Vouchers
  const filteredPayments = React.useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      const sId = p.supplierId?._id || p.supplierId;
      if (paySupplierId !== "ALL" && String(sId) !== paySupplierId) return false;
      if (payMethod !== "ALL" && p.paymentMethod !== payMethod) return false;
      if (payStatus !== "ALL" && p.status !== payStatus) return false;
      if (q) {
        const hit =
          (p.paymentNumber || "").toLowerCase().includes(q) ||
          (p.supplierSnapshot?.name || "").toLowerCase().includes(q) ||
          (p.paymentReference || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [payments, paySupplierId, payMethod, payStatus, paySearch]);

  // Derived Tab 3: Filtered Purchase Settlements
  const filteredPurchases = React.useMemo(() => {
    return purchases.filter((po) => {
      const sId = po.supplierId?._id || po.supplierId;
      if (settleSupplierId !== "ALL" && String(sId) !== settleSupplierId) return false;
      if (settlePayStatus !== "ALL" && po.paymentStatus !== settlePayStatus) return false;
      if (settleReceiptStatus !== "ALL" && po.status !== settleReceiptStatus) return false;
      return true;
    });
  }, [purchases, settleSupplierId, settlePayStatus, settleReceiptStatus]);

  // Derived Tab 4: Advance Management
  const advanceVouchers = React.useMemo(() => {
    return payments.filter(
      (p) =>
        p.status === "RECORDED" &&
        ((p.unallocatedAmount || 0) > 0 || (p.advanceConsumed || 0) > 0 || (p.advanceRemaining || 0) > 0)
    );
  }, [payments]);

  const advanceTotals = React.useMemo(() => {
    let created = 0;
    let consumed = 0;
    let remaining = 0;
    for (const v of advanceVouchers) {
      created += Number(v.unallocatedAmount || 0);
      consumed += Number(v.advanceConsumed || 0);
      remaining += Number(v.advanceRemaining || 0);
    }
    return { created, consumed, remaining };
  }, [advanceVouchers]);

  // Derived Tab 5: Monthly Purchases vs Payments Insights (IST)
  const monthlyTrends = React.useMemo(() => {
    const map = new Map<string, { month: string; purchases: number; payments: number }>();
    for (const po of purchases) {
      if (po.status === "CANCELLED") continue;
      const m = toIstMonthKey(po.purchaseDate || po.createdAt);
      const cur = map.get(m) || { month: m, purchases: 0, payments: 0 };
      cur.purchases += Number(po.recognizedInvoiceValue || po.grandTotal || 0);
      map.set(m, cur);
    }
    for (const p of payments) {
      if (p.status !== "RECORDED") continue;
      const m = toIstMonthKey(p.paymentDate || p.createdAt);
      const cur = map.get(m) || { month: m, purchases: 0, payments: 0 };
      cur.payments += Number(p.amount || 0);
      map.set(m, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [purchases, payments]);

  const maxMonthlyVal = React.useMemo(() => {
    let m = 1;
    for (const r of monthlyTrends) {
      if (r.purchases > m) m = r.purchases;
      if (r.payments > m) m = r.payments;
    }
    return m;
  }, [monthlyTrends]);

  const periodPurchaseTotal =
    periodPreset === "ALL"
      ? suppliers.reduce((sum, s) => sum + Number(s.totalPurchases || 0), 0)
      : purchaseStats.totalGrossAmount;

  const periodPaymentTotal =
    periodPreset === "ALL"
      ? suppliers.reduce((sum, s) => sum + Number(s.totalPaid || 0), 0)
      : paymentStats.totalRecordedAmount;

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Truck className="h-5 w-5 sm:h-6 sm:w-6 text-[#176B3A] shrink-0" />
            <span>Supplier Reports</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Supplier financial summary, payment vouchers, purchase settlements, and advance reconciliation.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link href="/suppliers">
            <Button variant="outline" size="sm" leftIcon={<ExternalLink className="h-3.5 w-3.5" />}>
              Suppliers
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

      {/* Period Filter Bar (distinguishes period activity vs lifetime balances) */}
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
                    setStartDate("");
                    setEndDate("");
                    setPeriodPreset("ALL");
                  } else if (opt.key === "TODAY") {
                    const t = getKolkataTodayYmd();
                    setStartDate(t);
                    setEndDate(t);
                    setPeriodPreset("TODAY");
                  } else if (opt.key === "YESTERDAY") {
                    const y = getKolkataYesterdayYmd();
                    setStartDate(y);
                    setEndDate(y);
                    setPeriodPreset("YESTERDAY");
                  } else if (opt.key === "THIS_WEEK") {
                    const w = getKolkataThisWeekRangeYmd();
                    setStartDate(w.startDate);
                    setEndDate(w.endDate);
                    setPeriodPreset("THIS_WEEK");
                  } else {
                    const m = getKolkataThisMonthRangeYmd();
                    setStartDate(m.startDate);
                    setEndDate(m.endDate);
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
              ? "Showing All Time activity & current lifetime balances"
              : `Period (${formatDDMMYYYY(startDate)} – ${formatDDMMYYYY(endDate)}) · Lifetime balances unaffected`}
          </span>
        </div>
      </Card>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* 1. Dashboard Overview (6 Compact KPIs) */}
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
                Total Suppliers
              </p>
              <Building2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-slate-900">{supplierSummary.totalSuppliers}</p>
          </Card>

          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                Purchase Value {periodPreset !== "ALL" ? "(Period)" : ""}
              </p>
              <FileText className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-slate-900 truncate">
              {formatInr(periodPurchaseTotal)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-emerald-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800 truncate">
                Payments Made {periodPreset !== "ALL" ? "(Period)" : ""}
              </p>
              <CreditCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-emerald-700 truncate">
              {formatInr(periodPaymentTotal)}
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
              {formatInr(supplierSummary.totalGrossOutstanding)}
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
              {formatInr(supplierSummary.totalAvailableAdvance)}
            </p>
          </Card>

          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 truncate">
                Net Payable
              </p>
              <CheckCircle2 className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            </div>
            <p className="mt-1.5 text-base font-bold text-slate-900 truncate">
              {formatInr(supplierSummary.totalNetPayable)}
            </p>
          </Card>
        </div>
      )}

      {/* Report Section Tabs */}
      <div className="w-full max-w-full overflow-x-auto scrollbar-none border-b border-slate-200">
        <div className="flex items-center gap-1 min-w-max">
          {(
            [
              { key: "summary", label: "Supplier Summary" },
              { key: "payments", label: `Payment History (${filteredPayments.length})` },
              { key: "settlements", label: `Purchase Settlements (${filteredPurchases.length})` },
              { key: "advances", label: "Advance Management" },
              { key: "insights", label: "Performance Insights" },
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

      {/* TAB 1: Supplier Financial Summary */}
      {activeTab === "summary" && (
        <div className="space-y-3">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  value={supSearch}
                  onChange={(e) => setSupSearch(e.target.value)}
                  placeholder="Search supplier name, phone, or GSTIN..."
                  className="pl-8 h-9 text-xs sm:text-sm bg-slate-50"
                />
              </div>
              <select
                value={supSort}
                onChange={(e) => setSupSort(e.target.value as any)}
                aria-label="Sort suppliers"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="purchases">Sort: Highest Purchase Value</option>
                <option value="outstanding">Sort: Highest Outstanding</option>
                <option value="advance">Sort: Highest Advance</option>
                <option value="name">Sort: Supplier Name</option>
              </select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFiltersExpanded((v) => !v)}
                className="h-9 text-xs lg:hidden"
                leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              >
                Filters
              </Button>
            </div>

            <div className={`${filtersExpanded ? "flex" : "hidden"} lg:flex flex-wrap gap-1.5`}>
              {(
                [
                  { key: "ALL", label: "All Suppliers" },
                  { key: "ACTIVE", label: "Active" },
                  { key: "INACTIVE", label: "Inactive" },
                  { key: "ARCHIVED", label: "Archived" },
                  { key: "WITH_OUTSTANDING", label: "With Outstanding" },
                  { key: "WITH_ADVANCE", label: "With Advance" },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setSupFilter(f.key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                    supFilter === f.key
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
                    <TableHead>Supplier Name</TableHead>
                    <TableHead className="text-right">Total Purchases</TableHead>
                    <TableHead className="text-right">Total Payments</TableHead>
                    <TableHead className="text-right">Gross Outstanding</TableHead>
                    <TableHead className="text-right">Available Advance</TableHead>
                    <TableHead className="text-right">Net Payable</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSuppliers.map((s) => {
                    const sId = s.id || s._id;
                    const gross = Math.max(0, s.outstandingBalance || 0);
                    const adv = Math.max(0, s.advanceBalance || 0);
                    const net = Math.max(0, gross - adv);
                    const excess = Math.max(0, adv - gross);
                    return (
                      <TableRow key={sId} className="hover:bg-slate-50/60">
                        <TableCell>
                          <Link href={`/suppliers/${sId}`} className="font-semibold text-slate-900 hover:text-[#176B3A]">
                            {s.name}
                          </Link>
                          <p className="text-[11px] text-slate-500">
                            {s.phone} {s.gstin ? `· ${s.gstin}` : ""}
                          </p>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">{formatInr(s.totalPurchases)}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-emerald-700">{formatInr(s.totalPaid)}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold text-amber-700">{formatInr(gross)}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold text-emerald-700">
                          {formatInr(adv)}
                          {excess > 0 && <span className="block text-[10px]">Excess: {formatInr(excess)}</span>}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold text-slate-900">{formatInr(net)}</TableCell>
                        <TableCell>
                          <Badge variant={s.status === "ACTIVE" ? "success" : "neutral"} size="sm">
                            {s.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex gap-1">
                            <Link href={`/suppliers/${sId}`}>
                              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">View</Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setPaySupplierId(sId);
                                setActiveTab("payments");
                              }}
                              className="h-7 px-2 text-xs text-[#176B3A]"
                            >
                              Payments
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSettleSupplierId(sId);
                                setActiveTab("settlements");
                              }}
                              className="h-7 px-2 text-xs text-slate-700"
                            >
                              Purchases
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:hidden">
            {filteredSuppliers.map((s) => {
              const sId = s.id || s._id;
              const gross = Math.max(0, s.outstandingBalance || 0);
              const adv = Math.max(0, s.advanceBalance || 0);
              const net = Math.max(0, gross - adv);
              return (
                <Card key={sId} className="p-3.5 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/suppliers/${sId}`} className="font-bold text-sm text-slate-900 hover:text-[#176B3A] truncate block">
                        {s.name}
                      </Link>
                      <p className="text-[11px] text-slate-500">{s.phone}</p>
                    </div>
                    <Badge variant={s.status === "ACTIVE" ? "success" : "neutral"} size="sm">
                      {s.status}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-2">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Purchases</span>
                      <span className="font-mono font-semibold text-slate-900">{formatInr(s.totalPurchases)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Payments</span>
                      <span className="font-mono font-semibold text-emerald-700">{formatInr(s.totalPaid)}</span>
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
                      Net Payable: <strong className="font-mono text-slate-900">{formatInr(net)}</strong>
                    </span>
                    <div className="flex gap-1.5">
                      <Link href={`/suppliers/${sId}`}>
                        <Button variant="outline" size="sm" className="h-7 px-2 text-xs">View</Button>
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPaySupplierId(sId);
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

      {/* TAB 2: Supplier Payment History */}
      {activeTab === "payments" && (() => {
        const payActiveFilterCount =
          (paySupplierId !== "ALL" ? 1 : 0) +
          (payMethod !== "ALL" ? 1 : 0) +
          (payStatus !== "ALL" ? 1 : 0);

        return (
        <div className="space-y-2.5">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  placeholder="Search voucher #, supplier, or UTR..."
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
                      setPaySupplierId("ALL");
                      setPayMethod("ALL");
                      setPayStatus("ALL");
                    }}
                    className="h-9 gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear{payActiveFilterCount > 0 ? ` (${payActiveFilterCount})` : ""}</span>
                  </Button>
                )}
              </div>
            </div>

            <div className={`${payFiltersExpanded ? "grid" : "hidden"} lg:grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100`}>
              <select
                value={paySupplierId}
                onChange={(e) => setPaySupplierId(e.target.value)}
                aria-label="Filter payments by supplier"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id || s._id} value={s.id || s._id}>
                    {s.name}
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
                aria-label="Filter by voucher status"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="RECORDED">Recorded</option>
                <option value="REVERSED">Reversed</option>
              </select>
            </div>
          </Card>

          <div className="hidden lg:block">
            <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Voucher #</TableHead>
                    <TableHead>Payment Date</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Voucher Amt</TableHead>
                    <TableHead className="text-right">Allocated</TableHead>
                    <TableHead className="text-right">Adv. Created</TableHead>
                    <TableHead className="text-right">Adv. Consumed</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayments.map((p) => {
                    const allocated = (p.allocations || []).reduce(
                      (s: number, a: any) => s + Number(a.allocatedAmount || 0),
                      0
                    );
                    return (
                      <TableRow
                        key={p._id || p.id}
                        onClick={() => setSelectedVoucher(p)}
                        className="cursor-pointer hover:bg-slate-50/80"
                      >
                        <TableCell className="font-mono text-xs font-semibold text-[#176B3A]">
                          {p.paymentNumber}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {new Date(p.paymentDate).toLocaleDateString("en-IN")}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-slate-900">
                          {p.supplierSnapshot?.name || "-"}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge variant="neutral" size="sm">{p.paymentMethod}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold">{formatInr(p.amount)}</TableCell>
                        <TableCell className="text-right font-mono text-xs">{formatInr(allocated)}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-emerald-700">{formatInr(p.unallocatedAmount || 0)}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-slate-600">{formatInr(p.advanceConsumed || 0)}</TableCell>
                        <TableCell>
                          <Badge variant={p.status === "RECORDED" ? "success" : "danger"} size="sm">
                            {p.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:hidden">
            {filteredPayments.map((p) => {
              const pId = String(p._id || p.id);
              const isExpanded = Boolean(expandedVouchers[pId]);
              const allocated = (p.allocations || []).reduce(
                (s: number, a: any) => s + Number(a.allocatedAmount || 0),
                0
              );
              return (
                <Card
                  key={pId}
                  onClick={() => setSelectedVoucher(p)}
                  className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-[#176B3A] truncate">{p.paymentNumber}</p>
                      <p className="text-sm font-semibold text-slate-900 truncate">{p.supplierSnapshot?.name}</p>
                    </div>
                    <Badge variant={p.status === "RECORDED" ? "success" : "danger"} size="sm">
                      {p.status}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs pt-1.5 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 text-slate-600 min-w-0">
                      <span>{new Date(p.paymentDate).toLocaleDateString("en-IN")}</span>
                      <span>·</span>
                      <Badge variant="neutral" size="sm">{p.paymentMethod}</Badge>
                    </div>
                    <span className="font-mono text-sm font-bold text-slate-900 shrink-0">
                      {formatInr(p.amount)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
                    <span className="text-slate-500">Tap card for full voucher</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedVouchers((prev) => ({ ...prev, [pId]: !prev[pId] }));
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#176B3A] hover:underline"
                    >
                      <span>{isExpanded ? "Hide Details" : "More Details"}</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {isExpanded && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 text-[11px] space-y-1.5"
                    >
                      <div className="grid grid-cols-2 gap-1.5">
                        <span>Allocated: <strong className="font-mono text-slate-900">{formatInr(allocated)}</strong></span>
                        <span>Adv. Created: <strong className="font-mono text-emerald-700">{formatInr(p.unallocatedAmount || 0)}</strong></span>
                        <span>Adv. Consumed: <strong className="font-mono text-slate-700">{formatInr(p.advanceConsumed || 0)}</strong></span>
                        <span>Adv. Remaining: <strong className="font-mono text-emerald-700">{formatInr(p.advanceRemaining || 0)}</strong></span>
                      </div>
                      {Array.isArray(p.allocations) && p.allocations.length > 0 && (
                        <div className="pt-1 border-t border-slate-200/70 space-y-0.5">
                          <p className="font-semibold text-slate-700">Invoice Allocations:</p>
                          {p.allocations.map((a: any, idx: number) => (
                            <div key={idx} className="flex justify-between font-mono text-slate-600">
                              <span>{a.purchaseNumber} ({a.supplierInvoiceNumber})</span>
                              <span>{formatInr(a.allocatedAmount)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
        );
      })()}

      {/* TAB 3: Purchase Settlement Analysis */}
      {activeTab === "settlements" && (
        <div className="space-y-3">
          <Card className="p-3 bg-white border border-slate-200/80 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={settleSupplierId}
                onChange={(e) => setSettleSupplierId(e.target.value)}
                aria-label="Filter settlements by supplier"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id || s._id} value={s.id || s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={settlePayStatus}
                onChange={(e) => setSettlePayStatus(e.target.value)}
                aria-label="Filter by payment status"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Payment Statuses</option>
                <option value="PAID">Paid</option>
                <option value="PARTIALLY_PAID">Partially Paid</option>
                <option value="UNPAID">Unpaid</option>
              </select>
              <select
                value={settleReceiptStatus}
                onChange={(e) => setSettleReceiptStatus(e.target.value)}
                aria-label="Filter by receipt status"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
              >
                <option value="ALL">All Receipt Statuses</option>
                <option value="RECEIVED">Received</option>
                <option value="PARTIALLY_RECEIVED">Partially Received</option>
                <option value="PENDING_RECEIPT">Pending Receipt</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
          </Card>

          <div className="hidden lg:block">
            <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Supplier Inv #</TableHead>
                    <TableHead>Purchase #</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="text-right">Invoice Amt</TableHead>
                    <TableHead className="text-right">Direct Paid</TableHead>
                    <TableHead className="text-right">Adv. Adjusted</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPurchases.map((po) => {
                    const advAdj = (po.advanceAdjustments || []).reduce(
                      (s: number, a: any) => s + Number(a.amount || 0),
                      0
                    );
                    const directPaid = Math.max(0, Number(po.amountPaid || 0) - advAdj);
                    return (
                      <TableRow key={po._id || po.id} className="hover:bg-slate-50/60">
                        <TableCell className="font-mono text-xs">{po.supplierInvoiceNumber}</TableCell>
                        <TableCell className="font-mono text-xs font-semibold text-[#176B3A]">{po.purchaseNumber}</TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {new Date(po.purchaseDate || po.createdAt).toLocaleDateString("en-IN")}
                        </TableCell>
                        <TableCell className="text-xs font-medium">{po.supplierSnapshot?.name || "-"}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold">{formatInr(po.grandTotal)}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-emerald-700">{formatInr(directPaid)}</TableCell>
                        <TableCell className="text-right font-mono text-xs text-slate-600">{formatInr(advAdj)}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold text-amber-700">{formatInr(po.outstandingAmount || 0)}</TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <Badge variant={po.status === "RECEIVED" ? "success" : "warning"} size="sm">{po.status}</Badge>
                            <Badge variant={po.paymentStatus === "PAID" ? "success" : po.paymentStatus === "PARTIALLY_PAID" ? "warning" : "danger"} size="sm">{po.paymentStatus}</Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => openPurchaseDetails(po)} className="h-7 px-2 text-xs text-[#176B3A]">
                            <Eye className="w-3.5 h-3.5 mr-1" /> View
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:hidden">
            {filteredPurchases.map((po) => {
              const advAdj = (po.advanceAdjustments || []).reduce(
                (s: number, a: any) => s + Number(a.amount || 0),
                0
              );
              const directPaid = Math.max(0, Number(po.amountPaid || 0) - advAdj);
              return (
                <Card key={po._id || po.id} className="p-3 bg-white border border-slate-200/80 shadow-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-bold text-[#176B3A]">{po.purchaseNumber}</p>
                      <p className="text-xs font-semibold text-slate-900">{po.supplierSnapshot?.name}</p>
                      <p className="text-[11px] text-slate-500">Inv {po.supplierInvoiceNumber}</p>
                    </div>
                    <Badge variant={po.paymentStatus === "PAID" ? "success" : "warning"} size="sm">
                      {po.paymentStatus}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 rounded-lg p-2">
                    <span>Total: <strong className="font-mono">{formatInr(po.grandTotal)}</strong></span>
                    <span>Direct: <strong className="font-mono text-emerald-700">{formatInr(directPaid)}</strong></span>
                    <span>Adv Adj: <strong className="font-mono">{formatInr(advAdj)}</strong></span>
                    <span>Due: <strong className="font-mono text-amber-700">{formatInr(po.outstandingAmount || 0)}</strong></span>
                  </div>
                  <div className="flex justify-end">
                    <Button variant="outline" size="sm" onClick={() => openPurchaseDetails(po)} className="h-7 text-xs">
                      View Purchase
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: Advance Management */}
      {activeTab === "advances" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Card className="p-3 bg-white border border-emerald-200/80">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">Available Advances</p>
              <p className="text-base font-bold text-emerald-700 mt-1">{formatInr(supplierSummary.totalAvailableAdvance)}</p>
            </Card>
            <Card className="p-3 bg-white border border-slate-200/80">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Advance Created</p>
              <p className="text-base font-bold text-slate-900 mt-1">{formatInr(advanceTotals.created)}</p>
            </Card>
            <Card className="p-3 bg-white border border-slate-200/80">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Advance Consumed</p>
              <p className="text-base font-bold text-slate-900 mt-1">{formatInr(advanceTotals.consumed)}</p>
            </Card>
            <Card className="p-3 bg-white border border-slate-200/80">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Voucher Remaining</p>
              <p className="text-base font-bold text-emerald-700 mt-1">{formatInr(advanceTotals.remaining)}</p>
            </Card>
          </div>

          <Card className="p-3.5 bg-white border border-slate-200/80 space-y-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              Advance Vouchers &amp; Bidirectional Purchase Settlement Provenance
            </h3>
            {advanceVouchers.length === 0 ? (
              <p className="text-xs text-slate-500">No advance vouchers recorded in this period.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {advanceVouchers.map((v) => (
                  <div key={v._id || v.id} className="py-2.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#176B3A]">{v.paymentNumber}</span>
                        <span className="text-slate-500 ml-2">{v.supplierSnapshot?.name}</span>
                      </div>
                      <div className="flex items-center gap-3 font-mono">
                        <span>Created: <strong>{formatInr(v.unallocatedAmount || 0)}</strong></span>
                        <span>Consumed: <strong>{formatInr(v.advanceConsumed || 0)}</strong></span>
                        <span className="text-emerald-700">Rem: <strong>{formatInr(v.advanceRemaining || 0)}</strong></span>
                      </div>
                    </div>
                    {Array.isArray(v.advanceAdjustments) && v.advanceAdjustments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {v.advanceAdjustments.map((adj: any, idx: number) => (
                          <span key={idx} className="inline-flex items-center rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] text-emerald-900">
                            {adj.purchaseNumber} ({adj.supplierInvoiceNumber}): {formatInr(adj.amount)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: Supplier Performance Insights */}
      {activeTab === "insights" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <Card className="p-3.5 bg-white border border-slate-200/80 space-y-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#176B3A]" />
              Monthly Purchase vs. Payment Value (IST)
            </h3>
            {monthlyTrends.length === 0 ? (
              <p className="text-xs text-slate-500">No historical monthly records in selected period.</p>
            ) : (
              <div className="space-y-2.5">
                {monthlyTrends.map((row) => (
                  <div key={row.month} className="space-y-1 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{row.month}</span>
                      <span className="font-mono text-slate-700">
                        Pur {formatInr(row.purchases)} · Pay {formatInr(row.payments)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-[#176B3A] rounded-full"
                          style={{ width: `${Math.round((row.purchases / maxMonthlyVal) * 100)}%` }}
                        />
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-[#2E9D59] rounded-full"
                          style={{ width: `${Math.round((row.payments / maxMonthlyVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-3.5 bg-white border border-slate-200/80 space-y-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              Top Suppliers by Purchase Value &amp; Outstanding
            </h3>
            <div className="divide-y divide-slate-100 text-xs">
              {[...suppliers]
                .sort((a, b) => (b.totalPurchases || 0) - (a.totalPurchases || 0))
                .slice(0, 5)
                .map((s) => (
                  <div key={s.id || s._id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{s.name}</span>
                    <div className="font-mono text-right shrink-0">
                      <span className="text-slate-900 font-bold">{formatInr(s.totalPurchases)}</span>
                      <span className="text-[11px] text-amber-700 block">
                        Due: {formatInr(s.outstandingBalance)}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}

      {/* Voucher Details Popup */}
      <Dialog
        open={Boolean(selectedVoucher)}
        onOpenChange={(open) => {
          if (!open) setSelectedVoucher(null);
        }}
        title={selectedVoucher ? `Voucher ${selectedVoucher.paymentNumber}` : "Voucher Details"}
        description={
          selectedVoucher
            ? `${selectedVoucher.supplierSnapshot?.name || "Supplier"} · ${new Date(
                selectedVoucher.paymentDate
              ).toLocaleDateString("en-IN")}`
            : undefined
        }
        maxWidth="lg"
      >
        {selectedVoucher && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div>
                <p className="text-[10px] uppercase text-slate-500">Voucher Amount</p>
                <p className="font-mono font-bold text-sm text-slate-900">{formatInr(selectedVoucher.amount)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Method / Ref</p>
                <p className="font-semibold text-slate-800">
                  {selectedVoucher.paymentMethod} {selectedVoucher.paymentReference ? `(${selectedVoucher.paymentReference})` : ""}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Remaining Advance</p>
                <p className="font-mono font-bold text-emerald-700">{formatInr(selectedVoucher.advanceRemaining || 0)}</p>
              </div>
            </div>

            {Array.isArray(selectedVoucher.allocations) && selectedVoucher.allocations.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold text-slate-700 uppercase text-[11px]">Allocated Purchase Invoices</p>
                {selectedVoucher.allocations.map((a: any, idx: number) => (
                  <div key={idx} className="flex justify-between rounded border border-slate-200 px-2.5 py-1.5">
                    <span className="font-mono">{a.purchaseNumber} ({a.supplierInvoiceNumber})</span>
                    <span className="font-mono font-bold">{formatInr(a.allocatedAmount)}</span>
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(selectedVoucher.advanceAdjustments) && selectedVoucher.advanceAdjustments.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold text-slate-700 uppercase text-[11px]">Advance Adjustments</p>
                {selectedVoucher.advanceAdjustments.map((adj: any, idx: number) => (
                  <div key={idx} className="flex justify-between rounded border border-emerald-200 bg-emerald-50/40 px-2.5 py-1.5">
                    <span className="font-mono">{adj.purchaseNumber} ({adj.supplierInvoiceNumber})</span>
                    <span className="font-mono font-bold text-emerald-800">{formatInr(adj.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            {selectedVoucher.status === "REVERSED" && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-800">
                Reversed on {selectedVoucher.reversedAt ? new Date(selectedVoucher.reversedAt).toLocaleDateString("en-IN") : "-"}:{" "}
                {selectedVoucher.reversalReason || "No reason recorded"}
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Purchase Details Popup */}
      <Dialog
        open={Boolean(viewingPurchase)}
        onOpenChange={(open) => {
          if (!open) {
            setViewingPurchase(null);
            setDetailPurchase(null);
          }
        }}
        title={viewingPurchase ? `Purchase ${viewingPurchase.purchaseNumber}` : "Purchase Details"}
        description={
          viewingPurchase
            ? `${viewingPurchase.supplierSnapshot?.name || "Supplier"} · Inv ${viewingPurchase.supplierInvoiceNumber}`
            : undefined
        }
        maxWidth="lg"
      >
        {viewingPurchase && (() => {
          const p: any = detailPurchase || viewingPurchase;
          const pId = p.id || p._id;
          return (
            <div className="space-y-3 text-xs max-h-[70dvh] overflow-y-auto">
              {detailLoading && <p className="text-slate-500">Loading purchase details...</p>}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="flex justify-between"><span>Grand Total</span><strong className="font-mono">{formatInr(p.grandTotal)}</strong></div>
                <div className="flex justify-between text-emerald-700"><span>Amount Paid</span><strong className="font-mono">{formatInr(p.amountPaid)}</strong></div>
                <div className="flex justify-between text-amber-700"><span>Outstanding</span><strong className="font-mono">{formatInr(p.outstandingAmount)}</strong></div>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200">
                <Link href={`/purchases/${pId}`}>
                  <Button variant="outline" size="sm" leftIcon={<ExternalLink className="w-3.5 h-3.5" />}>
                    Open Full Page
                  </Button>
                </Link>
                <Button variant="outline" size="sm" onClick={() => setViewingPurchase(null)}>
                  Close
                </Button>
              </div>
            </div>
          );
        })()}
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
        }}
        onClear={() => {
          setStartDate("");
          setEndDate("");
          setPeriodPreset("ALL");
        }}
      />
    </div>
  );
}
