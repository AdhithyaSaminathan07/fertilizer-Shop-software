"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Wrench,
  FileText,
  Settings,
  Receipt,
  Eye,
  Plus,
  Search,
  X,
  Calendar,
  CheckCircle2,
  Clock,
  AlertTriangle,
  IndianRupee,
  User,
  Phone,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { toKolkataYmd } from "@/lib/rental-date";
import {
  RentalAgreementDialog,
  type RentalShopDetails,
  getRentalItemsList,
  formatRentalDateIST,
  formatRentalCurrency,
} from "@/components/rentals/rental-agreement-dialog";
import type { IEquipmentRental } from "@/types/rental";

type RentalFilterTab =
  | "ALL"
  | "ACTIVE"
  | "RETURNED"
  | "PENDING_PAYMENT"
  | "FULLY_PAID";

interface ComputedRentalSummary {
  rentalAmt: number;
  paidAmt: number;
  outstandingAmt: number;
  hasActiveInvoice: boolean;
  hasDamagedEquipment: boolean;
  paymentState: "PENDING_RETURN" | "PAID" | "PARTIALLY_PAID" | "PENDING_PAYMENT";
}

function computeRentalFinancials(r: IEquipmentRental): ComputedRentalSummary {
  const items = getRentalItemsList(r);
  const hasActiveInvoice = Boolean(
    r.invoiceId && r.invoiceStatus !== "CANCELLED"
  );
  const rentalAmt = r.status === "RETURNED" ? Number(r.totalAmount ?? 0) : 0;
  const paidAmt = hasActiveInvoice
    ? Number(r.invoiceTotalPaid ?? 0)
    : Number(r.amountReceived ?? 0);
  const outstandingAmt =
    r.status !== "RETURNED"
      ? 0
      : hasActiveInvoice
        ? Number(r.invoiceOutstanding ?? Math.max(0, rentalAmt - paidAmt))
        : Math.max(0, rentalAmt - paidAmt);

  const hasDamagedEquipment =
    r.status === "RETURNED" &&
    (r.returnCondition === "DAMAGED" ||
      items.some((it) => it.returnCondition === "DAMAGED"));

  let paymentState: ComputedRentalSummary["paymentState"] = "PENDING_RETURN";
  if (r.status === "RETURNED") {
    if (hasActiveInvoice && outstandingAmt <= 0.01) {
      paymentState = "PAID";
    } else if (paidAmt > 0.01 && outstandingAmt > 0.01) {
      paymentState = "PARTIALLY_PAID";
    } else {
      paymentState = "PENDING_PAYMENT";
    }
  }

  return {
    rentalAmt,
    paidAmt,
    outstandingAmt,
    hasActiveInvoice,
    hasDamagedEquipment,
    paymentState,
  };
}

export default function EquipmentRentalsHistoryPage() {
  const toast = useToast();

  const [rentals, setRentals] = useState<IEquipmentRental[]>([]);
  const [filterTab, setFilterTab] = useState<RentalFilterTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [shop, setShop] = useState<RentalShopDetails>({
    shopName: "KASI Agri Agencies",
  });
  const [loading, setLoading] = useState(true);

  const [viewingRental, setViewingRental] =
    useState<IEquipmentRental | null>(null);
  const [agreementRental, setAgreementRental] =
    useState<IEquipmentRental | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [rntRes, setRes] = await Promise.all([
        fetch("/api/rentals", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);

      const [rntJson, setJson] = await Promise.all([
        rntRes.json(),
        setRes.json().catch(() => null),
      ]);

      if (rntRes.ok && rntJson?.success) {
        setRentals(rntJson.data?.rentals || []);
      }
      if (
        setRes.ok &&
        setJson?.success &&
        setJson.data?.settings?.businessProfile
      ) {
        const bp = setJson.data.settings.businessProfile;
        setShop({
          shopName: bp.shopName || "KASI Agri Agencies",
          proprietorName: bp.proprietorName,
          phone: bp.phone,
          address: bp.address,
          city: bp.city,
          state: bp.state,
          pincode: bp.pincode,
        });
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to load rental history",
        "Error"
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const kpis = useMemo(() => {
    let activeCount = 0;
    let returnedCount = 0;
    let pendingPaymentCount = 0;
    let pendingPaymentTotal = 0;
    let fullyPaidCount = 0;

    for (const r of rentals) {
      const summary = computeRentalFinancials(r);
      if (r.status === "ACTIVE") {
        activeCount++;
      } else if (r.status === "RETURNED") {
        returnedCount++;
        if (summary.paymentState === "PAID") {
          fullyPaidCount++;
        } else {
          pendingPaymentCount++;
          pendingPaymentTotal += summary.outstandingAmt;
        }
      }
    }

    return {
      totalCount: rentals.length,
      activeCount,
      returnedCount,
      pendingPaymentCount,
      pendingPaymentTotal: Math.round(pendingPaymentTotal * 100) / 100,
      fullyPaidCount,
    };
  }, [rentals]);

  const filteredRentals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return rentals.filter((r) => {
      const summary = computeRentalFinancials(r);

      if (filterTab === "ACTIVE" && r.status !== "ACTIVE") return false;
      if (filterTab === "RETURNED" && r.status !== "RETURNED") return false;
      if (
        filterTab === "PENDING_PAYMENT" &&
        summary.paymentState !== "PENDING_PAYMENT" &&
        summary.paymentState !== "PARTIALLY_PAID"
      ) {
        return false;
      }
      if (filterTab === "FULLY_PAID" && summary.paymentState !== "PAID") {
        return false;
      }

      if (fromDate || toDate) {
        const issueYmd = toKolkataYmd(r.issueDate);
        if (fromDate && issueYmd < fromDate) return false;
        if (toDate && issueYmd > toDate) return false;
      }

      if (q) {
        const items = getRentalItemsList(r);
        const matchesEquipment = items.some(
          (it) =>
            it.equipmentSnapshot.name.toLowerCase().includes(q) ||
            (it.equipmentSnapshot.code || "").toLowerCase().includes(q)
        );
        const matchesCore =
          r.rentalNumber.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          (r.customerPhone || "").toLowerCase().includes(q) ||
          (r.invoiceNumber || "").toLowerCase().includes(q);
        if (!matchesCore && !matchesEquipment) return false;
      }

      return true;
    });
  }, [rentals, filterTab, searchQuery, fromDate, toDate]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || fromDate || toDate || filterTab !== "ALL"
  );

  const renderStatusBadges = (
    r: IEquipmentRental,
    summary: ComputedRentalSummary
  ) => (
    <div className="flex flex-wrap items-center gap-1">
      {/* 1. Rental Lifecycle Badge */}
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
          r.status === "ACTIVE"
            ? "bg-amber-50 text-amber-800 border-amber-200"
            : "bg-slate-100 text-slate-700 border-slate-200"
        }`}
      >
        {r.status === "ACTIVE" ? "Active" : "Returned"}
      </span>

      {/* 2. Invoice Payment Status Badge (separate from condition) */}
      {r.status === "RETURNED" && (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
            summary.paymentState === "PAID"
              ? "bg-emerald-50 text-[#176B3A] border-emerald-200"
              : summary.paymentState === "PARTIALLY_PAID"
                ? "bg-amber-50 text-amber-800 border-amber-200"
                : "bg-rose-50 text-rose-700 border-rose-200"
          }`}
        >
          {summary.paymentState === "PAID"
            ? "Paid"
            : summary.paymentState === "PARTIALLY_PAID"
              ? "Partially Paid"
              : "Pending Payment"}
        </span>
      )}

      {/* 3. Equipment Condition Badge (when damaged) */}
      {summary.hasDamagedEquipment && (
        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-rose-50 text-rose-700 border-rose-200">
          <AlertTriangle className="w-2.5 h-2.5" />
          Damaged Equipment
        </span>
      )}
    </div>
  );

  const viewingSummary = viewingRental
    ? computeRentalFinancials(viewingRental)
    : null;

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* 1. Compact Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0 mt-0.5">
            <Wrench className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              Equipment Rental History
            </h1>
            <p className="text-xs text-slate-500">
              Manage rental records, returns and invoices
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/billing?mode=rent"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#176B3A] hover:bg-[#12552e] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Rent Equipment
          </Link>
          <Link
            href="/settings?section=equipment"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Settings className="h-3.5 w-3.5 text-[#176B3A]" />
            <span>Equipment Settings</span>
          </Link>
        </div>
      </div>

      {/* 2. Compact KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <Card className="p-3 sm:p-3.5 border-slate-200 bg-white shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Total Rentals
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {loading ? "—" : kpis.totalCount}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
        </Card>

        <Card className="p-3 sm:p-3.5 border-slate-200 bg-white shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Active Rentals
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-amber-700 tabular-nums mt-0.5">
              {loading ? "—" : kpis.activeCount}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
        </Card>

        <Card className="p-3 sm:p-3.5 border-slate-200 bg-white shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Returned Rentals
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-[#176B3A] tabular-nums mt-0.5">
              {loading ? "—" : kpis.returnedCount}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#2E9D59] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </Card>

        <Card className="p-3 sm:p-3.5 border-slate-200 bg-white shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Pending Payments
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-rose-700 tabular-nums mt-0.5">
              {loading ? "—" : kpis.pendingPaymentCount}
            </p>
            {!loading && kpis.pendingPaymentTotal > 0 && (
              <p className="text-[10px] font-semibold text-rose-600 tabular-nums truncate">
                {formatRentalCurrency(kpis.pendingPaymentTotal)} due
              </p>
            )}
          </div>
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <IndianRupee className="w-4 h-4" />
          </div>
        </Card>
      </div>

      {/* 3. Search, Date Range & Filter Tabs */}
      <Card className="p-3 border-slate-200 bg-white shadow-2xs space-y-2.5">
        <div className="flex flex-col md:flex-row md:items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#176B3A] pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search rental #, customer, phone or equipment..."
              className="pl-9 pr-8 h-9 text-xs rounded-lg border-slate-200"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap shrink-0">
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-slate-500 font-medium">From</span>
              <input
                type="date"
                aria-label="From issue date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 text-xs border border-slate-200 rounded-lg px-2 bg-white text-slate-700"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-slate-500 font-medium">To</span>
              <input
                type="date"
                aria-label="To issue date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 text-xs border border-slate-200 rounded-lg px-2 bg-white text-slate-700"
              />
            </div>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFilterTab("ALL");
                  setSearchQuery("");
                  setFromDate("");
                  setToDate("");
                }}
                className="h-9 px-2.5 text-xs text-slate-600 hover:text-slate-900"
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* Horizontal Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          {(
            [
              { key: "ALL", label: `All (${kpis.totalCount})` },
              { key: "ACTIVE", label: `Active (${kpis.activeCount})` },
              { key: "RETURNED", label: `Returned (${kpis.returnedCount})` },
              {
                key: "PENDING_PAYMENT",
                label: `Pending Payment (${kpis.pendingPaymentCount})`,
              },
              {
                key: "FULLY_PAID",
                label: `Fully Paid (${kpis.fullyPaidCount})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterTab(tab.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                filterTab === tab.key
                  ? "bg-[#176B3A] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </Card>

      {/* 4. Rental Records */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="p-4 border-slate-200 bg-white space-y-2.5">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-8 w-full" />
            </Card>
          ))}
        </div>
      ) : filteredRentals.length === 0 ? (
        <Card className="p-8 text-center border-slate-200 bg-white space-y-2">
          <Wrench className="w-7 h-7 mx-auto text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">
            No rental records found
          </p>
          <p className="text-xs text-slate-500">
            {hasActiveFilters
              ? "Try adjusting your search, date range, or status filter."
              : "Issue your first equipment rental from Billing Rent Mode."}
          </p>
        </Card>
      ) : (
        <>
          {/* Desktop Table (lg+) */}
          <Card className="hidden lg:block overflow-hidden border-slate-200 bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Rental &amp; Status</th>
                    <th className="px-3.5 py-2.5 font-semibold">Customer</th>
                    <th className="px-3.5 py-2.5 font-semibold">
                      Equipment &amp; Rate
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold">Dates &amp; Days</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">
                      Total
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">
                      Paid
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">
                      Outstanding
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRentals.map((r) => {
                    const rentalId = r._id || r.id;
                    const items = getRentalItemsList(r);
                    const summary = computeRentalFinancials(r);

                    return (
                      <tr
                        key={rentalId}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-3.5 py-3 align-top space-y-1.5">
                          <div className="font-bold text-sm text-slate-900 tabular-nums">
                            {r.rentalNumber}
                          </div>
                          {renderStatusBadges(r, summary)}
                        </td>

                        <td className="px-3.5 py-3 align-top">
                          <div className="font-semibold text-slate-900">
                            {r.customerName}
                          </div>
                          {r.customerPhone && (
                            <div className="text-[11px] text-slate-500">
                              {r.customerPhone}
                            </div>
                          )}
                        </td>

                        <td className="px-3.5 py-3 align-top">
                          <div className="space-y-1">
                            {items.map((it, i) => (
                              <div
                                key={`${it.equipmentId}-${i}`}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="font-medium text-slate-800">
                                  {it.equipmentSnapshot.name}
                                  {it.equipmentSnapshot.code && (
                                    <span className="text-slate-400 font-normal ml-1">
                                      ({it.equipmentSnapshot.code})
                                    </span>
                                  )}
                                </span>
                                <span className="text-slate-600 tabular-nums whitespace-nowrap">
                                  {formatRentalCurrency(it.dailyRate)}/d
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>

                        <td className="px-3.5 py-3 align-top text-slate-600 whitespace-nowrap space-y-0.5">
                          <div>In: {formatRentalDateIST(r.issueDate)}</div>
                          <div>
                            Out:{" "}
                            {r.status === "RETURNED"
                              ? formatRentalDateIST(r.returnDate)
                              : "—"}
                          </div>
                          {r.status === "RETURNED" && (
                            <div className="font-semibold text-[#176B3A]">
                              {r.rentalDays ?? 1}{" "}
                              {(r.rentalDays ?? 1) === 1 ? "day" : "days"}
                            </div>
                          )}
                        </td>

                        <td className="px-3.5 py-3 align-top text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {r.status === "RETURNED"
                            ? formatRentalCurrency(summary.rentalAmt)
                            : "—"}
                        </td>

                        <td className="px-3.5 py-3 align-top text-right font-semibold text-[#176B3A] tabular-nums whitespace-nowrap">
                          {r.status === "RETURNED"
                            ? formatRentalCurrency(summary.paidAmt)
                            : "—"}
                        </td>

                        <td className="px-3.5 py-3 align-top text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {r.status === "RETURNED" ? (
                            <span
                              className={
                                summary.outstandingAmt > 0
                                  ? "text-rose-700"
                                  : "text-slate-700"
                              }
                            >
                              {formatRentalCurrency(summary.outstandingAmt)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>

                        <td className="px-3.5 py-3 align-top text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              title="View Details"
                              onClick={() => setViewingRental(r)}
                              className="h-8 px-2 text-xs"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              Details
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              title="View Agreement"
                              onClick={() => setAgreementRental(r)}
                              className="h-8 px-2 text-xs"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </Button>
                            {summary.hasActiveInvoice && (
                              <Link
                                href={`/billing/${r.invoiceId}`}
                                className="inline-flex items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 h-8 text-xs font-semibold text-[#176B3A] hover:bg-emerald-100"
                              >
                                <Receipt className="h-3.5 w-3.5 mr-1" />
                                Invoice
                              </Link>
                            )}
                            {r.status === "ACTIVE" && (
                              <Link
                                href="/billing?mode=rent"
                                className="inline-flex items-center justify-center rounded-md bg-[#176B3A] hover:bg-[#12552e] px-2.5 h-8 text-xs font-semibold text-white"
                              >
                                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                Return
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile & Tablet Cards (< lg) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:hidden">
            {filteredRentals.map((r) => {
              const rentalId = r._id || r.id;
              const items = getRentalItemsList(r);
              const summary = computeRentalFinancials(r);

              return (
                <Card
                  key={rentalId}
                  className="p-3.5 border-slate-200 bg-white shadow-2xs space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900 tabular-nums">
                          {r.rentalNumber}
                        </p>
                        <p className="text-xs font-medium text-slate-700 truncate">
                          {r.customerName}
                          {r.customerPhone ? ` • ${r.customerPhone}` : ""}
                        </p>
                      </div>
                      {renderStatusBadges(r, summary)}
                    </div>

                    {/* Equipment List */}
                    <div className="rounded-xl bg-[#F7F9F6] border border-slate-200/70 p-2.5 space-y-1 text-xs">
                      {items.map((it, i) => (
                        <div
                          key={`${it.equipmentId}-c-${i}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-slate-800 truncate">
                            {it.equipmentSnapshot.name}
                            {it.equipmentSnapshot.code && (
                              <span className="text-slate-400 font-normal ml-1">
                                ({it.equipmentSnapshot.code})
                              </span>
                            )}
                          </span>
                          <span className="text-slate-600 tabular-nums shrink-0">
                            {formatRentalCurrency(it.dailyRate)}/day
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Dates & Duration */}
                    <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600">
                      <div>
                        <span className="text-slate-400 block">Issued</span>
                        <span className="font-medium text-slate-800">
                          {formatRentalDateIST(r.issueDate)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Returned</span>
                        <span className="font-medium text-slate-800">
                          {r.status === "RETURNED"
                            ? formatRentalDateIST(r.returnDate)
                            : "—"}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400 block">Duration</span>
                        <span className="font-semibold text-[#176B3A]">
                          {r.status === "RETURNED"
                            ? `${r.rentalDays ?? 1} ${
                                (r.rentalDays ?? 1) === 1 ? "day" : "days"
                              }`
                            : "Ongoing"}
                        </span>
                      </div>
                    </div>

                    {/* Financials (if Returned) */}
                    {r.status === "RETURNED" && (
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block">
                            Total Charge
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {formatRentalCurrency(summary.rentalAmt)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">
                            Amount Paid
                          </span>
                          <span className="font-bold text-[#176B3A] tabular-nums">
                            {formatRentalCurrency(summary.paidAmt)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block">
                            Outstanding
                          </span>
                          <span
                            className={`font-bold tabular-nums ${
                              summary.outstandingAmt > 0
                                ? "text-rose-700"
                                : "text-slate-700"
                            }`}
                          >
                            {formatRentalCurrency(summary.outstandingAmt)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setViewingRental(r)}
                      className="h-8 px-2.5 text-xs flex-1"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1" />
                      Details
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAgreementRental(r)}
                      className="h-8 px-2.5 text-xs flex-1"
                    >
                      <FileText className="h-3.5 w-3.5 mr-1" />
                      Agreement
                    </Button>
                    {summary.hasActiveInvoice && (
                      <Link
                        href={`/billing/${r.invoiceId}`}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 h-8 text-xs font-semibold text-[#176B3A] hover:bg-emerald-100 flex-1"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        Invoice
                      </Link>
                    )}
                    {r.status === "ACTIVE" && (
                      <Link
                        href="/billing?mode=rent"
                        className="inline-flex items-center justify-center gap-1 rounded-md bg-[#176B3A] hover:bg-[#12552e] px-2.5 h-8 text-xs font-semibold text-white flex-1"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Return
                      </Link>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* 5. Rental Details Popup */}
      <Dialog
        open={Boolean(viewingRental)}
        onOpenChange={(open) => {
          if (!open) setViewingRental(null);
        }}
        title={
          viewingRental
            ? `Rental Details — ${viewingRental.rentalNumber}`
            : "Rental Details"
        }
        maxWidth="lg"
      >
        {viewingRental && viewingSummary && (
          <div className="space-y-3.5 max-h-[75dvh] overflow-y-auto pr-1 text-xs">
            {/* Rental & Customer Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-[#F7F9F6] p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Rental Info
                  </span>
                  {renderStatusBadges(viewingRental, viewingSummary)}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Rental Number</span>
                  <span className="font-bold text-slate-900">
                    {viewingRental.rentalNumber}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> Issue Date
                  </span>
                  <span className="font-medium text-slate-900">
                    {formatRentalDateIST(viewingRental.issueDate)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Return Date</span>
                  <span className="font-medium text-slate-900">
                    {viewingRental.status === "RETURNED"
                      ? formatRentalDateIST(viewingRental.returnDate)
                      : "Not returned yet"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Duration</span>
                  <span className="font-semibold text-[#176B3A]">
                    {viewingRental.status === "RETURNED"
                      ? `${viewingRental.rentalDays ?? 1} ${
                          (viewingRental.rentalDays ?? 1) === 1 ? "day" : "days"
                        }`
                      : "Ongoing"}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F7F9F6] p-3 space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Customer Info
                </span>
                <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900">
                  <User className="w-3.5 h-3.5 text-[#176B3A]" />
                  <span>{viewingRental.customerName}</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-600">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>{viewingRental.customerPhone || "No phone provided"}</span>
                </div>
              </div>
            </div>

            {/* Equipment Items */}
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                Equipment Items ({getRentalItemsList(viewingRental).length})
              </div>
              <div className="divide-y divide-slate-100">
                {getRentalItemsList(viewingRental).map((it, i) => {
                  const cond =
                    it.returnCondition || viewingRental.returnCondition;
                  return (
                    <div
                      key={`${it.equipmentId}-d-${i}`}
                      className="p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">
                          {it.equipmentSnapshot.name}
                          {it.equipmentSnapshot.code && (
                            <span className="text-slate-400 font-normal ml-1">
                              ({it.equipmentSnapshot.code})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatRentalCurrency(it.dailyRate)}/day
                          {viewingRental.status === "RETURNED" && (
                            <>
                              {" "}
                              • {it.rentalDays ?? viewingRental.rentalDays ?? 1}{" "}
                              {(it.rentalDays ?? viewingRental.rentalDays ?? 1) ===
                              1
                                ? "day"
                                : "days"}
                              {" "}• Returned{" "}
                              {formatRentalDateIST(
                                it.returnDate || viewingRental.returnDate
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {viewingRental.status === "RETURNED" && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              cond === "DAMAGED"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-emerald-50 text-[#176B3A] border-emerald-200"
                            }`}
                          >
                            {cond === "DAMAGED" ? "Damaged" : "Good"}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 tabular-nums">
                          {viewingRental.status === "RETURNED"
                            ? formatRentalCurrency(
                                it.rentalAmount ??
                                  Number(it.dailyRate) *
                                    Number(
                                      it.rentalDays ??
                                        viewingRental.rentalDays ??
                                        1
                                    )
                              )
                            : `${formatRentalCurrency(it.dailyRate)}/d`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Invoice & Payment Breakdown */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#176B3A]">
                  Invoice &amp; Payment
                </span>
                {viewingSummary.hasActiveInvoice ? (
                  <Link
                    href={`/billing/${viewingRental.invoiceId}`}
                    className="font-bold text-[#176B3A] hover:underline"
                  >
                    #{viewingRental.invoiceNumber}
                  </Link>
                ) : (
                  <span className="text-slate-500 font-medium">
                    {viewingRental.status === "ACTIVE"
                      ? "Generated on return"
                      : viewingRental.invoiceStatus === "CANCELLED"
                        ? "Invoice Cancelled"
                        : "Pending Invoice"}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-600">Total Rental Charge</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {viewingRental.status === "RETURNED"
                    ? formatRentalCurrency(viewingSummary.rentalAmt)
                    : `${formatRentalCurrency(viewingRental.dailyRate)}/day`}
                </span>
              </div>
              {viewingRental.status === "RETURNED" && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Amount Paid</span>
                    <span className="font-bold text-[#176B3A] tabular-nums">
                      {formatRentalCurrency(viewingSummary.paidAmt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-emerald-200/80 pt-1.5">
                    <span className="font-semibold text-slate-800">
                      Outstanding Balance
                    </span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        viewingSummary.outstandingAmt > 0
                          ? "text-rose-700"
                          : "text-[#176B3A]"
                      }`}
                    >
                      {formatRentalCurrency(viewingSummary.outstandingAmt)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {viewingRental.notes && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  Notes
                </span>
                <p className="text-slate-700">{viewingRental.notes}</p>
              </div>
            )}

            {/* Dialog Footer Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAgreementRental(viewingRental)}
              >
                <FileText className="h-3.5 w-3.5 mr-1" />
                View Agreement
              </Button>
              {viewingSummary.hasActiveInvoice && (
                <Link
                  href={`/billing/${viewingRental.invoiceId}`}
                  className="inline-flex items-center justify-center rounded-md bg-[#176B3A] hover:bg-[#12552e] px-3 h-8 text-xs font-semibold text-white"
                >
                  <Receipt className="h-3.5 w-3.5 mr-1" />
                  View Invoice
                </Link>
              )}
              {viewingRental.status === "ACTIVE" && (
                <Link
                  href="/billing?mode=rent"
                  className="inline-flex items-center justify-center rounded-md bg-[#176B3A] hover:bg-[#12552e] px-3 h-8 text-xs font-semibold text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1" />
                  Complete Return
                </Link>
              )}
            </div>
          </div>
        )}
      </Dialog>

      <RentalAgreementDialog
        rental={agreementRental}
        shop={shop}
        onClose={() => setAgreementRental(null)}
      />
    </div>
  );
}
