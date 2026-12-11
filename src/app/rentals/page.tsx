"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Wrench,
  FileText,
  Settings,
  Receipt,
  Eye,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import {
  RentalAgreementDialog,
  type RentalShopDetails,
  getRentalItemsList,
  formatRentalDateIST,
  formatRentalCurrency,
} from "@/components/rentals/rental-agreement-dialog";
import type { IEquipmentRental } from "@/types/rental";

export default function EquipmentRentalsHistoryPage() {
  const toast = useToast();

  const [rentals, setRentals] = useState<IEquipmentRental[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "RETURNED" | "ACTIVE">("ALL");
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

  const filteredRentals = useMemo(() => {
    if (statusFilter === "ALL") return rentals;
    return rentals.filter((r) => r.status === statusFilter);
  }, [rentals, statusFilter]);

  return (
    <div className="space-y-6 pb-8 min-w-0">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Wrench className="h-5 w-5 text-[#176B3A]" />
            Equipment Rental History
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Read-only history of equipment rentals, return conditions, and
            linked billing invoices. To issue or return equipment, use{" "}
            <Link
              href="/billing?mode=rent"
              className="font-semibold text-[#176B3A] hover:underline"
            >
              Billing &amp; Invoicing (Rent Mode)
            </Link>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/billing?mode=rent"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#176B3A] hover:bg-[#12552e] px-3 py-2 text-xs font-semibold text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Rent Mode in Billing
          </Link>
          <Link
            href="/settings?section=equipment"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5 text-[#176B3A]" />
            Equipment Settings
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1 gap-1">
          {(["ALL", "RETURNED", "ACTIVE"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                statusFilter === tab
                  ? "bg-[#176B3A] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab === "ALL"
                ? `All (${rentals.length})`
                : tab === "RETURNED"
                  ? `Returned (${rentals.filter((r) => r.status === "RETURNED").length})`
                  : `Active (${rentals.filter((r) => r.status === "ACTIVE").length})`}
            </button>
          ))}
        </div>
      </div>

      {/* Rental Records */}
      {loading ? (
        <Card className="p-4 space-y-3 border-slate-200 bg-white">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : filteredRentals.length === 0 ? (
        <Card className="p-8 text-center border-slate-200 bg-white text-sm text-slate-500">
          No rental records found.
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="hidden md:block overflow-hidden border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Rental #</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">
                      Equipment &amp; Daily Rates
                    </th>
                    <th className="px-4 py-3 font-medium">Issue / Return</th>
                    <th className="px-4 py-3 font-medium text-right">Days</th>
                    <th className="px-4 py-3 font-medium">Conditions</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Rental Amt
                    </th>
                    <th className="px-4 py-3 font-medium">Invoice</th>
                    <th className="px-4 py-3 font-medium text-right">Paid</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Outstanding
                    </th>
                    <th className="px-4 py-3 font-medium text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRentals.map((r) => {
                    const rentalId = r._id || r.id;
                    const items = getRentalItemsList(r);
                    const hasActiveInvoice = Boolean(
                      r.invoiceId && r.invoiceStatus !== "CANCELLED"
                    );
                    const rentalAmt =
                      r.status === "RETURNED" ? (r.totalAmount ?? 0) : 0;
                    const paidAmt = hasActiveInvoice
                      ? (r.invoiceTotalPaid ?? 0)
                      : 0;
                    const outstandingAmt =
                      r.status !== "RETURNED"
                        ? 0
                        : hasActiveInvoice
                          ? (r.invoiceOutstanding ??
                            Math.max(0, rentalAmt - paidAmt))
                          : rentalAmt;

                    return (
                      <tr key={rentalId} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-semibold text-slate-900 align-top whitespace-nowrap">
                          <div>{r.rentalNumber}</div>
                          <Badge
                            className={
                              r.status === "ACTIVE"
                                ? "mt-1 bg-amber-50 text-amber-700 border border-amber-200 text-[10px]"
                                : "mt-1 bg-slate-100 text-slate-700 border border-slate-200 text-[10px]"
                            }
                          >
                            {r.status === "ACTIVE" ? "Out on Rent" : "Returned"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-slate-800 align-top">
                          <div className="font-medium">{r.customerName}</div>
                          {r.customerPhone && (
                            <div className="text-xs text-slate-500">
                              {r.customerPhone}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="space-y-1 text-xs">
                            {items.map((it, i) => (
                              <div
                                key={`${it.equipmentId}-${i}`}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="text-slate-800 font-medium">
                                  {it.equipmentSnapshot.name}
                                </span>
                                <span className="text-slate-500 whitespace-nowrap">
                                  {formatRentalCurrency(it.dailyRate)}/day
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 align-top whitespace-nowrap">
                          <div>In: {formatRentalDateIST(r.issueDate)}</div>
                          <div>
                            Out:{" "}
                            {r.status === "RETURNED"
                              ? formatRentalDateIST(r.returnDate)
                              : "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-800 align-top">
                          {r.status === "RETURNED" ? (r.rentalDays ?? 1) : "—"}
                        </td>
                        <td className="px-4 py-3 align-top">
                          {r.status !== "RETURNED" ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {items.map((it, i) => {
                                const cond =
                                  it.returnCondition || r.returnCondition;
                                return cond === "DAMAGED" ? (
                                  <Badge
                                    key={`${it.equipmentId}-c-${i}`}
                                    className="bg-red-50 text-red-700 border border-red-200 text-[10px]"
                                  >
                                    {items.length > 1
                                      ? `${it.equipmentSnapshot.name}: Damaged`
                                      : "Damaged"}
                                  </Badge>
                                ) : (
                                  <Badge
                                    key={`${it.equipmentId}-c-${i}`}
                                    className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]"
                                  >
                                    {items.length > 1
                                      ? `${it.equipmentSnapshot.name}: Good`
                                      : "Good"}
                                  </Badge>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900 align-top whitespace-nowrap">
                          {r.status === "RETURNED"
                            ? formatRentalCurrency(rentalAmt)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 align-top whitespace-nowrap">
                          {r.status !== "RETURNED" ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : hasActiveInvoice ? (
                            <div className="space-y-1">
                              <Link
                                href={`/billing/${r.invoiceId}`}
                                className="text-xs font-semibold text-[#176B3A] hover:underline block"
                              >
                                {r.invoiceNumber}
                              </Link>
                              <Badge
                                className={
                                  outstandingAmt <= 0
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]"
                                    : paidAmt > 0
                                      ? "bg-amber-50 text-amber-700 border border-amber-200 text-[10px]"
                                      : "bg-slate-100 text-slate-700 border border-slate-200 text-[10px]"
                                }
                              >
                                {outstandingAmt <= 0
                                  ? "Paid"
                                  : paidAmt > 0
                                    ? "Partial / Credit"
                                    : "Unpaid / Credit"}
                              </Badge>
                            </div>
                          ) : r.invoiceStatus === "CANCELLED" ? (
                            <Badge className="bg-red-50 text-red-700 border border-red-200 text-[10px]">
                              Bill Cancelled
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">
                              Pending Bill
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-emerald-700 font-medium align-top whitespace-nowrap">
                          {r.status === "RETURNED"
                            ? formatRentalCurrency(paidAmt)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900 align-top whitespace-nowrap">
                          {r.status === "RETURNED"
                            ? formatRentalCurrency(outstandingAmt)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              title="View Rental Details"
                              onClick={() => setViewingRental(r)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              title="View / Print Agreement"
                              onClick={() => setAgreementRental(r)}
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </Button>
                            {hasActiveInvoice && (
                              <Link
                                href={`/billing/${r.invoiceId}`}
                                className="inline-flex items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 h-8 text-xs font-semibold text-[#176B3A] hover:bg-emerald-100"
                              >
                                View Invoice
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

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filteredRentals.map((r) => {
              const rentalId = r._id || r.id;
              const items = getRentalItemsList(r);
              const hasActiveInvoice = Boolean(
                r.invoiceId && r.invoiceStatus !== "CANCELLED"
              );
              const rentalAmt =
                r.status === "RETURNED" ? (r.totalAmount ?? 0) : 0;
              const paidAmt = hasActiveInvoice
                ? (r.invoiceTotalPaid ?? 0)
                : 0;
              const outstandingAmt =
                r.status !== "RETURNED"
                  ? 0
                  : hasActiveInvoice
                    ? (r.invoiceOutstanding ??
                      Math.max(0, rentalAmt - paidAmt))
                    : rentalAmt;

              return (
                <Card
                  key={rentalId}
                  className="p-4 border-slate-200 bg-white space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {r.rentalNumber}
                      </p>
                      <p className="text-xs text-slate-600">
                        {r.customerName}
                        {r.customerPhone ? ` • ${r.customerPhone}` : ""}
                      </p>
                    </div>
                    {r.status === "ACTIVE" ? (
                      <Badge className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">
                        Out on Rent
                      </Badge>
                    ) : hasActiveInvoice ? (
                      <Badge
                        className={
                          outstandingAmt <= 0
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]"
                            : "bg-amber-50 text-amber-700 border border-amber-200 text-[10px]"
                        }
                      >
                        {r.invoiceNumber} •{" "}
                        {outstandingAmt <= 0 ? "Paid" : "Balance Due"}
                      </Badge>
                    ) : (
                      <Badge className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">
                        Pending Bill
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-1 border-t border-slate-100 pt-2 text-xs">
                    {items.map((it, i) => {
                      const cond = it.returnCondition || r.returnCondition;
                      return (
                        <div
                          key={`${it.equipmentId}-m-${i}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-slate-800">
                            {it.equipmentSnapshot.name} (
                            {formatRentalCurrency(it.dailyRate)}/d)
                          </span>
                          {r.status === "RETURNED" && (
                            <Badge
                              className={
                                cond === "DAMAGED"
                                  ? "bg-red-50 text-red-700 border border-red-200 text-[10px]"
                                  : "bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]"
                              }
                            >
                              {cond === "DAMAGED" ? "Damaged" : "Good"}
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 border-t border-slate-100 pt-2">
                    <div>Issued: {formatRentalDateIST(r.issueDate)}</div>
                    <div>
                      Returned:{" "}
                      {r.status === "RETURNED"
                        ? formatRentalDateIST(r.returnDate)
                        : "—"}
                    </div>
                    {r.status === "RETURNED" && (
                      <>
                        <div>Rental Amt: {formatRentalCurrency(rentalAmt)}</div>
                        <div className="text-emerald-700 font-medium">
                          Paid: {formatRentalCurrency(paidAmt)}
                        </div>
                        <div className="font-semibold text-slate-900 col-span-2">
                          Outstanding: {formatRentalCurrency(outstandingAmt)}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setViewingRental(r)}
                    >
                      <Eye className="h-3.5 w-3.5 mr-1" />
                      Details
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAgreementRental(r)}
                    >
                      <FileText className="h-3.5 w-3.5 mr-1" />
                      Agreement
                    </Button>
                    {hasActiveInvoice && (
                      <Link
                        href={`/billing/${r.invoiceId}`}
                        className="flex-1 text-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-[#176B3A]"
                      >
                        View Invoice
                      </Link>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* View Rental Details Dialog */}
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
        maxWidth="md"
        footer={
          viewingRental && (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setViewingRental(null)}
              >
                Close
              </Button>
              {viewingRental.invoiceId &&
                viewingRental.invoiceStatus !== "CANCELLED" && (
                  <Link
                    href={`/billing/${viewingRental.invoiceId}`}
                    className="inline-flex items-center justify-center rounded-md bg-[#176B3A] hover:bg-[#12552e] px-3 py-2 text-xs font-semibold text-white"
                  >
                    <Receipt className="h-3.5 w-3.5 mr-1.5" />
                    View Invoice
                  </Link>
                )}
            </div>
          )
        }
      >
        {viewingRental && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div>
                <span className="text-slate-500">Customer:</span>{" "}
                <strong className="text-slate-900">
                  {viewingRental.customerName}
                </strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Phone:</span>{" "}
                <strong className="text-slate-900">
                  {viewingRental.customerPhone || "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Issued:</span>{" "}
                <strong>{formatRentalDateIST(viewingRental.issueDate)}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Returned:</span>{" "}
                <strong>
                  {viewingRental.status === "RETURNED"
                    ? formatRentalDateIST(viewingRental.returnDate)
                    : "Active"}
                </strong>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left">Equipment</th>
                    <th className="px-3 py-2 text-right">Days</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-right">Condition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {getRentalItemsList(viewingRental).map((it, idx) => (
                    <tr key={`${it.equipmentId}-v-${idx}`}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {it.equipmentSnapshot.name}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {viewingRental.status === "RETURNED"
                          ? (it.rentalDays ?? viewingRental.rentalDays ?? 1)
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatRentalCurrency(it.dailyRate)}
                      </td>
                      <td className="px-3 py-2 text-right font-medium">
                        {viewingRental.status === "RETURNED"
                          ? formatRentalCurrency(
                              it.rentalAmount ??
                                (it.rentalDays ??
                                  viewingRental.rentalDays ??
                                  1) * it.dailyRate
                            )
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {it.returnCondition ||
                          viewingRental.returnCondition ||
                          "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {viewingRental.status === "RETURNED" && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Rental Charge:</span>
                  <strong>
                    {formatRentalCurrency(viewingRental.totalAmount ?? 0)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Billing Invoice:</span>
                  <strong>
                    {viewingRental.invoiceId &&
                    viewingRental.invoiceStatus !== "CANCELLED"
                      ? viewingRental.invoiceNumber
                      : "Not Billed"}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Amount Paid (via Billing):
                  </span>
                  <strong className="text-emerald-700">
                    {formatRentalCurrency(
                      viewingRental.invoiceId &&
                        viewingRental.invoiceStatus !== "CANCELLED"
                        ? (viewingRental.invoiceTotalPaid ?? 0)
                        : 0
                    )}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Outstanding Balance:</span>
                  <strong>
                    {formatRentalCurrency(
                      viewingRental.invoiceId &&
                        viewingRental.invoiceStatus !== "CANCELLED"
                        ? (viewingRental.invoiceOutstanding ?? 0)
                        : (viewingRental.totalAmount ?? 0)
                    )}
                  </strong>
                </div>
              </div>
            )}

            {viewingRental.notes && (
              <p className="text-slate-600 bg-slate-50 rounded p-2.5 border border-slate-200">
                <strong>Notes:</strong> {viewingRental.notes}
              </p>
            )}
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
