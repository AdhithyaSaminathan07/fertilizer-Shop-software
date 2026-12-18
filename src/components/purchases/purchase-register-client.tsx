"use client";

import * as React from "react";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ClipboardList,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileText,
  Building2,
  ChevronRight,
  TrendingUp,
  CreditCard,
  DollarSign,
  Package,
  Eye,
  Pencil,
  Ban,
  Calendar,
  SlidersHorizontal,
  X,
  ExternalLink,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { DateRangeDialog } from "@/components/ui/date-range-dialog";
import { useToast } from "@/components/ui/toast";
import {
  type DatePeriodPreset,
  getKolkataTodayYmd,
  getKolkataThisWeekRangeYmd,
  getKolkataThisMonthRangeYmd,
  formatDDMMYYYY,
} from "@/lib/date-periods";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { NewPurchaseModal } from "@/components/purchases/new-purchase-modal";
import type { IPurchase, PurchaseStatus, PurchasePaymentStatus } from "@/types/purchase";
import type { ISupplier } from "@/types/supplier";

export function PurchaseRegisterClient({
  initialNewOpen = false,
}: {
  initialNewOpen?: boolean;
}) {
  const router = useRouter();
  const [newPurchaseOpen, setNewPurchaseOpen] = useState(initialNewOpen);
  const [purchases, setPurchases] = useState<IPurchase[]>([]);
  const [suppliers, setSuppliers] = useState<ISupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PurchaseStatus | "ALL">("ALL");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PurchasePaymentStatus | "ALL">("ALL");
  const [supplierFilter, setSupplierFilter] = useState<string>("ALL");
  const [refreshKey, setRefreshKey] = useState(0);

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [periodPreset, setPeriodPreset] = useState<DatePeriodPreset>("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [customRangeOpen, setCustomRangeOpen] = useState(false);
  const toast = useToast();

  // Edit / Cancel / Details modals state
  const [editingPurchase, setEditingPurchase] = useState<IPurchase | null>(null);
  const [viewingPurchase, setViewingPurchase] = useState<IPurchase | null>(null);
  const [detailPurchase, setDetailPurchase] = useState<IPurchase | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<IPurchase | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  // Aggregated stats
  const [stats, setStats] = useState({
    totalCount: 0,
    totalGrossAmount: 0,
    totalPaidAmount: 0,
    totalOutstandingAmount: 0,
    pendingReceiptCount: 0,
    partiallyReceivedCount: 0,
    receivedCount: 0,
    draftCount: 0,
    cancelledCount: 0,
  });

  // Load suppliers list for filtering
  useEffect(() => {
    async function loadSuppliers() {
      try {
        const res = await fetch("/api/suppliers?limit=100");
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.data?.suppliers) {
            setSuppliers(data.data.suppliers);
          }
        }
      } catch (err) {
        console.error("Failed to load suppliers:", err);
      }
    }
    loadSuppliers();
  }, []);

  // Fetch purchase bills
  useEffect(() => {
    let ignore = false;
    async function fetchPurchases() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (paymentStatusFilter !== "ALL") params.set("paymentStatus", paymentStatusFilter);
        if (supplierFilter !== "ALL") params.set("supplierId", supplierFilter);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        params.set("page", page.toString());
        params.set("limit", "15");

        const res = await fetch(`/api/purchases?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to load purchases");
        const json = await res.json();

        if (!ignore && json.success && json.data) {
          setPurchases(json.data.purchases || []);
          setTotalPages(json.data.totalPages || 1);
          setTotalCount(json.data.totalCount || 0);
          if (json.data.stats) {
            setStats(json.data.stats);
          }
        }
      } catch (err) {
        console.error("Error loading purchases:", err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    fetchPurchases();
    return () => {
      ignore = true;
    };
  }, [search, statusFilter, paymentStatusFilter, supplierFilter, startDate, endDate, page, refreshKey]);

  function getReceiptStatusBadge(status: PurchaseStatus) {
    switch (status) {
      case "DRAFT":
        return <Badge variant="neutral" dot>Draft</Badge>;
      case "PENDING_RECEIPT":
        return <Badge variant="warning" dot>Pending Goods</Badge>;
      case "PARTIALLY_RECEIVED":
        return <Badge variant="info" dot>Partially Received</Badge>;
      case "RECEIVED":
        return <Badge variant="success" dot>Received in Stock</Badge>;
      case "CANCELLED":
        return <Badge variant="danger" dot>Cancelled</Badge>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  }

  function getPaymentStatusBadge(status: PurchasePaymentStatus) {
    switch (status) {
      case "PAID":
        return <Badge variant="success" size="sm">PAID</Badge>;
      case "PARTIALLY_PAID":
        return <Badge variant="warning" size="sm">PARTIAL</Badge>;
      case "UNPAID":
        return <Badge variant="danger" size="sm">UNPAID</Badge>;
      default:
        return <Badge variant="neutral" size="sm">{status}</Badge>;
    }
  }

  async function openPurchaseDetails(po: IPurchase) {
    const poId = po.id || po._id;
    setViewingPurchase(po);
    setDetailPurchase(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/purchases/${poId}`, { credentials: "same-origin" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || json.error || "Failed to load purchase details");
      }
      setDetailPurchase(json.data?.purchase || json.data || po);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Failed to load purchase details");
    } finally {
      setDetailLoading(false);
    }
  }

  const activeFilterCount =
    (supplierFilter !== "ALL" ? 1 : 0) +
    (statusFilter !== "ALL" ? 1 : 0) +
    (paymentStatusFilter !== "ALL" ? 1 : 0) +
    (periodPreset !== "ALL" ? 1 : 0);

  function clearAllFilters() {
    setSearch("");
    setSupplierFilter("ALL");
    setStatusFilter("ALL");
    setPaymentStatusFilter("ALL");
    setPeriodPreset("ALL");
    setStartDate("");
    setEndDate("");
    setPage(1);
  }

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Purchase Register
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track supplier inward invoices, batch stock receipts, and payable balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/records/purchases">
            <Button variant="outline" size="sm" leftIcon={<FileText className="w-4 h-4" />}>
              <span className="hidden sm:inline">Purchase Reports</span>
              <span className="sm:hidden">Reports</span>
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            leftIcon={<RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />}
            title="Refresh List"
          >
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setNewPurchaseOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
            className="shadow-xs"
          >
            New Purchase Entry
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards (2 cols on mobile/tablet, 4 cols on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
              Total Invoices
            </p>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#176B3A] flex items-center justify-center shrink-0">
              <ClipboardList className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-lg sm:text-xl font-bold text-slate-900 truncate">
            {stats.totalCount}
          </p>
        </Card>

        <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
              Invoiced Value
            </p>
            <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-slate-900 truncate">
            ₹{stats.totalGrossAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
        </Card>

        <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
              Paid to Suppliers
            </p>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CreditCard className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="mt-1.5 text-base sm:text-xl font-bold text-emerald-700 truncate">
            ₹{stats.totalPaidAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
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
            ₹{stats.totalOutstandingAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
        </Card>
      </div>

      {/* Compact Search & Filter Area */}
      <Card className="p-3 sm:p-4 bg-white border border-slate-200/80 shadow-xs space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Search bill #, supplier invoice #, or supplier..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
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

        {/* Date Period Chips (horizontally scrollable without page overflow) */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 min-w-0">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "TODAY", label: "Today" },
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
                    const today = getKolkataTodayYmd();
                    setStartDate(today);
                    setEndDate(today);
                    setPeriodPreset("TODAY");
                  } else if (opt.key === "THIS_WEEK") {
                    const week = getKolkataThisWeekRangeYmd();
                    setStartDate(week.startDate);
                    setEndDate(week.endDate);
                    setPeriodPreset("THIS_WEEK");
                  } else {
                    const month = getKolkataThisMonthRangeYmd();
                    setStartDate(month.startDate);
                    setEndDate(month.endDate);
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

          {periodPreset !== "ALL" && startDate && endDate && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-[#176B3A] shrink-0">
              {formatDDMMYYYY(startDate)} – {formatDDMMYYYY(endDate)}
            </span>
          )}
        </div>

        {/* Collapsible Advanced Filters on Mobile, Always Visible on Desktop */}
        <div className={`${filtersExpanded ? "block" : "hidden"} lg:block pt-2.5 border-t border-slate-100 space-y-2.5`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                Supplier:
              </span>
              <select
                value={supplierFilter}
                onChange={(e) => {
                  setSupplierFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by Supplier"
                className="flex-1 lg:w-52 h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
              >
                <option value="ALL">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id || s._id} value={s.id || s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Receipt:
              </span>
              {(["ALL", "PENDING_RECEIPT", "PARTIALLY_RECEIVED", "RECEIVED", "DRAFT", "CANCELLED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                    statusFilter === st
                      ? "bg-[#176B3A] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st === "ALL" ? "All" : st.replace("_", " ")}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Payment:
              </span>
              {(["ALL", "UNPAID", "PARTIALLY_PAID", "PAID"] as const).map((pst) => (
                <button
                  key={pst}
                  type="button"
                  onClick={() => {
                    setPaymentStatusFilter(pst);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                    paymentStatusFilter === pst
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {pst === "ALL" ? "All" : pst.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Purchase Register Content */}
      {loading ? (
        <Card className="p-10 text-center text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[#176B3A]" />
          <p className="text-sm">Loading purchase entries...</p>
        </Card>
      ) : purchases.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="No purchase invoices found"
          description={
            search || activeFilterCount > 0
              ? "No purchases match your selected filters. Try clearing filters or searching for another invoice."
              : "Record your first inward purchase bill to update stock, batch inventories, and vendor accounts."
          }
          action={
            <Button
              variant="primary"
              onClick={() => setNewPurchaseOpen(true)}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              New Purchase Entry
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop Table View (lg+) */}
          <div className="hidden lg:block">
            <Card className="overflow-hidden border border-slate-200/80 shadow-xs">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80">
                    <TableHead className="font-semibold text-slate-700">Purchase #</TableHead>
                    <TableHead className="font-semibold text-slate-700">Supplier</TableHead>
                    <TableHead className="font-semibold text-slate-700">Supplier Invoice</TableHead>
                    <TableHead className="font-semibold text-slate-700">Purchase Date</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Grand Total</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Amount Paid</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Outstanding</TableHead>
                    <TableHead className="font-semibold text-slate-700">Receipt Status</TableHead>
                    <TableHead className="font-semibold text-slate-700">Payment Status</TableHead>
                    <TableHead className="font-semibold text-slate-700 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchases.map((po) => {
                    const poId = po.id || po._id;
                    const canEdit = po.status !== "CANCELLED";
                    const isAmend =
                      po.status === "PARTIALLY_RECEIVED" || po.status === "RECEIVED";
                    const canCancel =
                      (po.status === "DRAFT" || po.status === "PENDING_RECEIPT") &&
                      (po.receivedQty || 0) === 0 &&
                      (po.amountPaid || 0) === 0 &&
                      (po.advanceAdjustments?.length || 0) === 0;
                    const cancelDisabledReason =
                      (po.receivedQty || 0) > 0 ||
                      po.status === "PARTIALLY_RECEIVED" ||
                      po.status === "RECEIVED"
                        ? "Cannot cancel purchase with received stock. Use Purchase Returns."
                        : (po.amountPaid || 0) > 0 || (po.advanceAdjustments?.length || 0) > 0
                          ? "Cannot cancel purchase with linked payments/advances."
                          : undefined;

                    return (
                      <TableRow key={poId} className="hover:bg-slate-50/60 transition-colors">
                        <TableCell className="font-medium">
                          <button
                            type="button"
                            onClick={() => openPurchaseDetails(po)}
                            className="text-[#176B3A] hover:underline font-semibold tracking-tight text-left"
                          >
                            {po.purchaseNumber}
                          </button>
                        </TableCell>

                        <TableCell>
                          <div className="font-medium text-slate-900">
                            {po.supplierSnapshot?.name || "Unknown Supplier"}
                          </div>
                          {po.supplierSnapshot?.gstin && (
                            <div className="text-[11px] font-mono text-slate-400">
                              {po.supplierSnapshot.gstin}
                            </div>
                          )}
                        </TableCell>

                        <TableCell>
                          <div className="font-mono text-xs text-slate-800 font-semibold">
                            {po.supplierInvoiceNumber}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {new Date(po.supplierInvoiceDate).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </div>
                        </TableCell>

                        <TableCell className="text-xs text-slate-600">
                          {new Date(po.purchaseDate || po.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </TableCell>

                        <TableCell className="text-right font-semibold text-slate-900">
                          ₹{po.grandTotal.toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </TableCell>

                        <TableCell className="text-right font-medium text-emerald-700">
                          ₹{(po.amountPaid || 0).toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </TableCell>

                        <TableCell className="text-right font-bold text-amber-700">
                          ₹{(po.outstandingAmount || 0).toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </TableCell>

                        <TableCell>{getReceiptStatusBadge(po.status)}</TableCell>

                        <TableCell>{getPaymentStatusBadge(po.paymentStatus)}</TableCell>

                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openPurchaseDetails(po)}
                              className="h-7 px-2 text-xs text-slate-700"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              View
                            </Button>
                            {canEdit && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingPurchase(po);
                                  setNewPurchaseOpen(true);
                                }}
                                className="h-7 px-2 text-xs text-[#176B3A]"
                              >
                                <Pencil className="w-3.5 h-3.5 mr-1" />
                                Edit
                              </Button>
                            )}
                            {po.status !== "CANCELLED" && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={!canCancel}
                                title={cancelDisabledReason || "Cancel Purchase"}
                                onClick={() => {
                                  setCancelTarget(po);
                                  setCancelReason("");
                                  setCancelError("");
                                }}
                                className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                              >
                                <Ban className="w-3.5 h-3.5 mr-1" />
                                Cancel
                              </Button>
                            )}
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
            {purchases.map((po) => {
              const poId = po.id || po._id;
              const canEdit = po.status !== "CANCELLED";
              const isAmend = po.status === "PARTIALLY_RECEIVED" || po.status === "RECEIVED";
              const canCancel =
                (po.status === "DRAFT" || po.status === "PENDING_RECEIPT") &&
                (po.receivedQty || 0) === 0 &&
                (po.amountPaid || 0) === 0 &&
                (po.advanceAdjustments?.length || 0) === 0;

              return (
                <Card key={poId} className="p-3.5 border border-slate-200/80 shadow-xs space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openPurchaseDetails(po)}
                        className="text-xs font-bold text-[#176B3A] tracking-tight hover:underline text-left"
                      >
                        {po.purchaseNumber}
                      </button>
                      <h2 className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                        {po.supplierSnapshot?.name || "Unknown Supplier"}
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                        Inv <span className="font-mono font-semibold text-slate-700">{po.supplierInvoiceNumber}</span>
                        {" · "}
                        {new Date(po.purchaseDate || po.createdAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {getReceiptStatusBadge(po.status)}
                    </div>
                  </div>

                  {/* 3-Column Financial Strip */}
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Grand Total
                      </p>
                      <p className="mt-0.5 truncate text-xs sm:text-sm font-bold text-slate-900">
                        ₹{po.grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Paid
                      </p>
                      <p className="mt-0.5 truncate text-xs sm:text-sm font-bold text-emerald-700">
                        ₹{(po.amountPaid || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Outstanding
                      </p>
                      <p className="mt-0.5 truncate text-xs sm:text-sm font-bold text-amber-700">
                        ₹{(po.outstandingAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  {/* Payment Badge + Compact Actions */}
                  <div className="pt-1 flex items-center justify-between gap-2 border-t border-slate-100">
                    <div>{getPaymentStatusBadge(po.paymentStatus)}</div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openPurchaseDetails(po)}
                        className="h-8 px-2.5 text-xs"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" />
                        View
                      </Button>
                      {canEdit && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingPurchase(po);
                            setNewPurchaseOpen(true);
                          }}
                          className="h-8 px-2.5 text-xs text-[#176B3A] border-emerald-200"
                        >
                          <Pencil className="w-3.5 h-3.5 mr-1" />
                          Edit
                        </Button>
                      )}
                      {canCancel && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setCancelTarget(po);
                            setCancelReason("");
                            setCancelError("");
                          }}
                          className="h-8 px-2 text-xs text-rose-600 border-rose-200"
                          title="Cancel Purchase"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500">
                Showing {purchases.length} of {totalCount} bills (Page {page} of {totalPages})
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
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

      <NewPurchaseModal
        open={newPurchaseOpen}
        editPurchase={editingPurchase}
        onClose={() => {
          setNewPurchaseOpen(false);
          setEditingPurchase(null);
          if (initialNewOpen) {
            router.replace("/purchases");
          }
        }}
        onSuccess={() => {
          setNewPurchaseOpen(false);
          setEditingPurchase(null);
          setRefreshKey((k) => k + 1);
          if (initialNewOpen) {
            router.replace("/purchases");
          }
        }}
      />

      {/* Cancel Purchase Confirmation Dialog */}
      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open && !cancelling) {
            setCancelTarget(null);
          }
        }}
        title="Cancel Purchase Bill"
        description={
          cancelTarget
            ? `Review impact before cancelling ${cancelTarget.purchaseNumber}`
            : undefined
        }
        maxWidth="md"
      >
        {cancelTarget && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Purchase Number:</span>
                <span className="font-mono font-bold text-slate-900">
                  {cancelTarget.purchaseNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Supplier:</span>
                <span className="font-semibold text-slate-900">
                  {cancelTarget.supplierSnapshot?.name || "-"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Invoice Total:</span>
                <span className="font-bold text-slate-900">
                  ₹{Number(cancelTarget.grandTotal || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Receipt Status:</span>
                <span className="font-medium text-slate-800">
                  {cancelTarget.status.replace(/_/g, " ")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount Paid:</span>
                <span className="font-medium text-slate-800">
                  ₹{Number(cancelTarget.amountPaid || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-500">Stock Impact:</span>
                <span className="font-medium text-emerald-700">
                  {cancelTarget.receivedQty || 0} units received (no stock reversal needed)
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Cancelling marks this purchase as <strong>CANCELLED</strong> while preserving its full audit history. Cancelled purchases cannot be inwarded or amended later.
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cancellation Reason * (min 3 characters)
              </label>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Duplicate entry or supplier cancelled order"
              />
            </div>

            {cancelError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {cancelError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
              >
                Keep Purchase
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                loading={cancelling}
                onClick={async () => {
                  if (cancelling) return;
                  if (cancelReason.trim().length < 3) {
                    setCancelError("Please enter a cancellation reason (at least 3 characters).");
                    return;
                  }
                  setCancelError("");
                  setCancelling(true);
                  try {
                    const poId = cancelTarget.id || cancelTarget._id;
                    const res = await fetch(`/api/purchases/${poId}`, {
                      method: "PATCH",
                      credentials: "same-origin",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "cancel",
                        reason: cancelReason.trim(),
                      }),
                    });
                    const json = await res.json();
                    if (!res.ok) {
                      const msg =
                        typeof json.error === "string"
                          ? json.error
                          : json.error?.message || "Failed to cancel purchase";
                      throw new Error(msg);
                    }
                    toast.success(`Purchase ${cancelTarget.purchaseNumber} cancelled.`);
                    setCancelTarget(null);
                    setRefreshKey((k) => k + 1);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : "Failed to cancel purchase";
                    setCancelError(msg);
                    toast.error(msg);
                  } finally {
                    setCancelling(false);
                  }
                }}
              >
                Confirm Cancellation
              </Button>
            </div>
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
            setDetailError("");
          }
        }}
        title={viewingPurchase ? `Purchase ${viewingPurchase.purchaseNumber}` : "Purchase Details"}
        description={
          viewingPurchase
            ? `${viewingPurchase.supplierSnapshot?.name || "Supplier"} · Inv ${viewingPurchase.supplierInvoiceNumber}`
            : undefined
        }
        maxWidth="xl"
      >
        {viewingPurchase && (() => {
          const p: any = detailPurchase || viewingPurchase;
          const pId = p.id || p._id;
          return (
            <div className="space-y-4 text-xs sm:text-sm max-h-[75dvh] overflow-y-auto pr-1">
              {detailLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#176B3A]" />
                  Loading full invoice &amp; GRN details...
                </div>
              )}
              {detailError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {detailError}
                </div>
              )}

              {/* Header Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Purchase Date</p>
                  <p className="font-semibold text-slate-900">
                    {new Date(p.purchaseDate || p.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Invoice Date</p>
                  <p className="font-semibold text-slate-900">
                    {new Date(p.supplierInvoiceDate).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Receipt Status</p>
                  <div className="mt-0.5">{getReceiptStatusBadge(p.status)}</div>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Payment Status</p>
                  <div className="mt-0.5">{getPaymentStatusBadge(p.paymentStatus)}</div>
                </div>
              </div>

              {/* Items */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#176B3A]" />
                  Items ({(p.items || []).length})
                </p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                  {(p.items || []).map((it: any, idx: number) => (
                    <div key={idx} className="p-2.5 text-xs space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">
                            {it.productName} {it.brand ? `(${it.brand})` : ""}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Qty: {it.orderedQty} {it.unit} (Rec: {it.receivedQty || 0}) · Rate: ₹
                            {Number(it.unitPurchasePrice || 0).toFixed(2)} · GST: {it.taxRate || 0}%
                          </p>
                        </div>
                        <p className="font-bold text-slate-900 shrink-0">
                          ₹{Number(it.lineTotal || 0).toFixed(2)}
                        </p>
                      </div>
                      {Array.isArray(it.batches) && it.batches.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {it.batches.map((b: any, bIdx: number) => (
                            <span
                              key={bIdx}
                              className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[10px] font-mono text-slate-700"
                            >
                              {b.batchNumber || "No Batch"}: {b.quantity} {it.unit}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono">₹{Number(p.subtotal || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono text-emerald-700">-₹{Number(p.discountAmount || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST</span>
                  <span className="font-mono">₹{Number(p.taxAmount || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-slate-900 border-t border-slate-200 pt-1">
                  <span>Grand Total</span>
                  <span className="font-mono text-[#176B3A]">₹{Number(p.grandTotal || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Amount Paid</span>
                  <span className="font-mono">₹{Number(p.amountPaid || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-amber-700 font-bold">
                  <span>Outstanding</span>
                  <span className="font-mono">₹{Number(p.outstandingAmount || 0).toFixed(2)}</span>
                </div>
              </div>

              {/* GRN History */}
              {Array.isArray(p.receipts) && p.receipts.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    GRN History ({p.receipts.length})
                  </p>
                  <div className="space-y-1.5">
                    {p.receipts.map((grn: any, idx: number) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-mono font-semibold text-emerald-900">{grn.receiptNumber}</p>
                          <p className="text-[11px] text-emerald-700">
                            {new Date(grn.receiptDate).toLocaleDateString("en-IN")} · By {grn.receivedByName || "Admin"}
                          </p>
                        </div>
                        <span className="font-bold text-emerald-900">
                          ₹{Number(grn.totalRecognizedValue || 0).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Advance Adjustments */}
              {Array.isArray(p.advanceAdjustments) && p.advanceAdjustments.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Supplier Advance Adjustments
                  </p>
                  <div className="space-y-1">
                    {p.advanceAdjustments.map((adj: any, idx: number) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs flex items-center justify-between"
                      >
                        <span className="font-mono text-slate-700">{adj.paymentNumber}</span>
                        <span className="font-semibold text-emerald-700">
                          ₹{Number(adj.amount || 0).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <Link href={`/purchases/${pId}`}>
                  <Button variant="outline" size="sm" leftIcon={<ExternalLink className="w-3.5 h-3.5" />}>
                    Open Full Page
                  </Button>
                </Link>
                <div className="flex items-center gap-2">
                  {p.status !== "CANCELLED" && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setViewingPurchase(null);
                        setEditingPurchase(p);
                        setNewPurchaseOpen(true);
                      }}
                      leftIcon={<Pencil className="w-3.5 h-3.5" />}
                    >
                      Edit
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={() => setViewingPurchase(null)}>
                    Close
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Dialog>
    </div>
  );
}
