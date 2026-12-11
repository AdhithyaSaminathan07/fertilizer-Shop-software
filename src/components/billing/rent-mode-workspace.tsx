"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Wrench,
  Plus,
  Trash2,
  RotateCcw,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Calendar,
  Phone,
  User,
  FileText,
  Settings,
  Receipt,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import type {
  IEquipmentRental,
  IRentalEquipment,
  EquipmentReturnCondition,
} from "@/types/rental";

interface DraftEquipmentRow {
  rowKey: string;
  equipmentId: string;
  dailyRate: string;
}

interface ReturnItemRowState {
  equipmentId: string;
  name: string;
  code?: string;
  dailyRate: number;
  returnDate: string;
  returnCondition: EquipmentReturnCondition;
}

function getTodayISTInput(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function toISTDateInput(value?: string | Date | null): string {
  if (!value) return getTodayISTInput();
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return getTodayISTInput();
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function calculateDaysPreview(
  issueDate: string | Date,
  returnDateStr: string
): number {
  const issueStr = toISTDateInput(issueDate);
  const [iy, im, id] = issueStr.split("-").map(Number);
  const [ry, rm, rd] = returnDateStr.split("-").map(Number);
  if (!iy || !im || !id || !ry || !rm || !rd) return 1;
  const issueUtc = Date.UTC(iy, im - 1, id);
  const returnUtc = Date.UTC(ry, rm - 1, rd);
  const diffDays = Math.round((returnUtc - issueUtc) / 86400000);
  return Math.max(1, diffDays);
}

function createEmptyRow(index: number): DraftEquipmentRow {
  return {
    rowKey: `row-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    equipmentId: "",
    dailyRate: "",
  };
}

interface RentModeWorkspaceProps {
  onCreateBill: (rental: IEquipmentRental) => void;
}

export function RentModeWorkspace({ onCreateBill }: RentModeWorkspaceProps) {
  const toast = useToast();

  const [equipment, setEquipment] = useState<IRentalEquipment[]>([]);
  const [activeRentals, setActiveRentals] = useState<IEquipmentRental[]>([]);
  const [shop, setShop] = useState<RentalShopDetails>({
    shopName: "KASI Agri Agencies",
  });
  const [loading, setLoading] = useState(true);

  // Issue Equipment Form State
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [issueDate, setIssueDate] = useState(getTodayISTInput);
  const [equipmentRows, setEquipmentRows] = useState<DraftEquipmentRow[]>(() => [
    createEmptyRow(0),
  ]);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [lastIssuedRental, setLastIssuedRental] =
    useState<IEquipmentRental | null>(null);

  // Return Equipment Dialog State
  const [returningRental, setReturningRental] =
    useState<IEquipmentRental | null>(null);
  const [returnItemRows, setReturnItemRows] = useState<ReturnItemRowState[]>(
    []
  );
  const [returnNotes, setReturnNotes] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);
  const [lastReturnedRental, setLastReturnedRental] =
    useState<IEquipmentRental | null>(null);

  // Agreement Dialog State
  const [agreementRental, setAgreementRental] =
    useState<IEquipmentRental | null>(null);

  const loadRentData = useCallback(async () => {
    setLoading(true);
    try {
      const [eqRes, rntRes, setRes] = await Promise.all([
        fetch("/api/rental-equipment", { cache: "no-store" }),
        fetch("/api/rentals?status=ACTIVE", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);

      const [eqJson, rntJson, setJson] = await Promise.all([
        eqRes.json(),
        rntRes.json(),
        setRes.json().catch(() => null),
      ]);

      if (eqRes.ok && eqJson?.success) {
        setEquipment(eqJson.data?.equipment || []);
      }
      if (rntRes.ok && rntJson?.success) {
        setActiveRentals(rntJson.data?.rentals || []);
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
        error instanceof Error ? error.message : "Failed to load rental data",
        "Error"
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadRentData();
  }, [loadRentData]);

  const availableEquipment = useMemo(
    () =>
      equipment.filter(
        (item) => item.status === "ACTIVE" && item.availability === "AVAILABLE"
      ),
    [equipment]
  );

  const selectedIds = useMemo(
    () =>
      new Set(
        equipmentRows.map((r) => r.equipmentId).filter((id) => Boolean(id))
      ),
    [equipmentRows]
  );

  const selectedSummaryItems = useMemo(() => {
    return equipmentRows
      .filter((row) => Boolean(row.equipmentId))
      .map((row) => {
        const eq = equipment.find((e) => (e._id || e.id) === row.equipmentId);
        const rateNum = Number(row.dailyRate);
        return {
          rowKey: row.rowKey,
          equipmentId: row.equipmentId,
          name: eq?.name || "Equipment",
          code: eq?.code,
          dailyRate: Number.isFinite(rateNum) && rateNum >= 0 ? rateNum : 0,
        };
      });
  }, [equipmentRows, equipment]);

  const combinedDailyTotal = useMemo(
    () =>
      Math.round(
        selectedSummaryItems.reduce((sum, it) => sum + it.dailyRate, 0) * 100
      ) / 100,
    [selectedSummaryItems]
  );

  const handleRowEquipmentChange = (rowKey: string, equipId: string) => {
    const chosen = equipment.find((e) => (e._id || e.id) === equipId);
    setEquipmentRows((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey
          ? {
              ...row,
              equipmentId: equipId,
              dailyRate: chosen ? String(chosen.dailyRate) : "",
            }
          : row
      )
    );
  };

  const handleRowRateChange = (rowKey: string, value: string) => {
    setEquipmentRows((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey ? { ...row, dailyRate: value } : row
      )
    );
  };

  const handleAddRow = () => {
    setEquipmentRows((prev) => [...prev, createEmptyRow(prev.length)]);
  };

  const handleRemoveRow = (rowKey: string) => {
    setEquipmentRows((prev) => {
      if (prev.length <= 1) {
        return [createEmptyRow(0)];
      }
      return prev.filter((r) => r.rowKey !== rowKey);
    });
  };

  const handleIssueRental = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issuing) return;

    const trimmedName = customerName.trim();
    if (!trimmedName) {
      setIssueError("Customer name is required.");
      return;
    }

    const validRows = equipmentRows.filter((r) => Boolean(r.equipmentId));
    if (validRows.length === 0) {
      setIssueError("Please select at least one available equipment item.");
      return;
    }

    const seen = new Set<string>();
    const payloadItems: { equipmentId: string; dailyRate: number }[] = [];
    for (const row of validRows) {
      if (seen.has(row.equipmentId)) {
        setIssueError("Duplicate equipment cannot be selected in one rental.");
        return;
      }
      seen.add(row.equipmentId);
      const parsedRate = Number(row.dailyRate);
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        setIssueError(
          "Every selected equipment item must have a daily rate greater than 0."
        );
        return;
      }
      payloadItems.push({
        equipmentId: row.equipmentId,
        dailyRate: parsedRate,
      });
    }

    if (!agreementAccepted) {
      setIssueError(
        "Please confirm the customer responsibility agreement checkbox."
      );
      return;
    }

    setIssueError(null);
    setIssuing(true);
    try {
      const res = await fetch("/api/rentals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: trimmedName,
          customerPhone: customerPhone.trim(),
          issueDate,
          items: payloadItems,
          agreementAccepted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to issue rental");
      }

      const created: IEquipmentRental = json.data.rental;
      setLastIssuedRental(created);
      setCustomerName("");
      setCustomerPhone("");
      setIssueDate(getTodayISTInput());
      setEquipmentRows([createEmptyRow(0)]);
      setAgreementAccepted(false);

      toast.success(
        `${created.rentalNumber} issued (${payloadItems.length} ${
          payloadItems.length === 1 ? "item" : "items"
        }) to ${created.customerName}.`,
        "Rental issued"
      );
      await loadRentData();
    } catch (error) {
      setIssueError(
        error instanceof Error ? error.message : "Failed to issue rental"
      );
    } finally {
      setIssuing(false);
    }
  };

  const openReturnDialog = (rental: IEquipmentRental) => {
    const today = getTodayISTInput();
    const items = getRentalItemsList(rental);
    const initialRows: ReturnItemRowState[] = items.map((item) => ({
      equipmentId: item.equipmentId,
      name: item.equipmentSnapshot.name,
      code: item.equipmentSnapshot.code,
      dailyRate: item.dailyRate,
      returnDate: today,
      returnCondition: "GOOD",
    }));

    setReturningRental(rental);
    setReturnItemRows(initialRows);
    setReturnNotes("");
    setReturnError(null);
  };

  const returnCalculatedRows = useMemo(() => {
    if (!returningRental) return [];
    return returnItemRows.map((row) => {
      const days = calculateDaysPreview(
        returningRental.issueDate,
        row.returnDate
      );
      const amount = Math.round(days * row.dailyRate * 100) / 100;
      return {
        ...row,
        rentalDays: days,
        rentalAmount: amount,
      };
    });
  }, [returningRental, returnItemRows]);

  const returnGrandTotal = useMemo(
    () =>
      Math.round(
        returnCalculatedRows.reduce((sum, r) => sum + r.rentalAmount, 0) * 100
      ) / 100,
    [returnCalculatedRows]
  );

  const anyDamagedInReturn = useMemo(
    () => returnItemRows.some((r) => r.returnCondition === "DAMAGED"),
    [returnItemRows]
  );

  const handleReturnItemChange = (
    equipmentId: string,
    patch: Partial<Pick<ReturnItemRowState, "returnDate" | "returnCondition">>
  ) => {
    setReturnItemRows((prev) =>
      prev.map((row) =>
        row.equipmentId === equipmentId ? { ...row, ...patch } : row
      )
    );
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningRental || returning) return;

    const issueStr = toISTDateInput(returningRental.issueDate);
    for (const row of returnItemRows) {
      if (!row.returnDate || row.returnDate < issueStr) {
        setReturnError(
          `Return date for ${row.name} cannot be earlier than issue date.`
        );
        return;
      }
    }

    setReturnError(null);
    setReturning(true);
    try {
      const rentalId = returningRental._id || returningRental.id;
      const res = await fetch(`/api/rentals/${rentalId}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: returnItemRows.map((row) => ({
            equipmentId: row.equipmentId,
            returnDate: row.returnDate,
            returnCondition: row.returnCondition,
          })),
          amountReceived: 0,
          notes: returnNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to process equipment return");
      }

      const returnedDoc: IEquipmentRental = json.data.rental;
      setLastReturnedRental(returnedDoc);

      toast.success(
        anyDamagedInReturn
          ? `${returningRental.rentalNumber} returned. Damaged item(s) marked inactive until reactivated in Settings.`
          : `${returningRental.rentalNumber} returned. Click Create Bill to generate invoice.`,
        "Equipment returned"
      );
      setReturningRental(null);
      await loadRentData();
    } catch (error) {
      setReturnError(
        error instanceof Error ? error.message : "Failed to return equipment"
      );
    } finally {
      setReturning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Post-Return Create Bill Banner */}
      {lastReturnedRental && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
          <div className="space-y-0.5 text-xs text-emerald-900">
            <div className="text-sm font-bold text-[#176B3A] flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              {lastReturnedRental.rentalNumber} Returned Successfully
            </div>
            <p>
              Customer: <strong>{lastReturnedRental.customerName}</strong> •
              Total Rental Charge:{" "}
              <strong>
                {formatRentalCurrency(lastReturnedRental.totalAmount ?? 0)}
              </strong>
              . Click <strong>Create Bill</strong> to prefill and issue the
              invoice.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAgreementRental(lastReturnedRental)}
              className="bg-white border-emerald-300 text-emerald-800"
            >
              <FileText className="h-3.5 w-3.5 mr-1" />
              Agreement
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => onCreateBill(lastReturnedRental)}
              className="bg-[#176B3A] hover:bg-[#12552e] text-white"
            >
              <Receipt className="h-3.5 w-3.5 mr-1.5" />
              Create Bill
            </Button>
          </div>
        </div>
      )}

      {/* Issue Equipment Form */}
      <Card className="p-4 sm:p-5 border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[#176B3A]" />
              Issue Equipment Rental
            </h2>
            <p className="text-xs text-slate-500">
              Select one or more available equipment items to issue under a
              single rental number.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="bg-slate-100 text-slate-700 border border-slate-200">
              {selectedSummaryItems.length} Selected
            </Badge>
            <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200">
              {availableEquipment.length} Available
            </Badge>
            <Link
              href="/rentals"
              className="text-xs font-semibold text-[#176B3A] hover:underline ml-1"
            >
              Rental History →
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <form onSubmit={handleIssueRental} className="space-y-5">
            {issueError && (
              <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {issueError}
              </div>
            )}

            {/* Customer Details */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Customer Name <span className="text-red-500">*</span>
                </label>
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter customer name"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Customer Phone
                </label>
                <Input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Optional phone"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Issue Date <span className="text-red-500">*</span>
                </label>
                <Input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Equipment Selection + Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Equipment Selection
                  </h3>
                  {availableEquipment.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddRow}
                      disabled={
                        equipmentRows.length >= availableEquipment.length
                      }
                      className="border-[#176B3A] text-[#176B3A] hover:bg-emerald-50"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Add Equipment
                    </Button>
                  )}
                </div>

                {availableEquipment.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-800">
                      No equipment is currently available for rental
                    </p>
                    <p className="text-xs text-slate-500">
                      Register equipment or reactivate items in Settings.
                    </p>
                    <Link
                      href="/settings?section=equipment"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176B3A] hover:underline"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Manage Equipment in Settings
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {equipmentRows.map((row, idx) => {
                      const rowOptions = availableEquipment.filter((eq) => {
                        const eqId = eq._id || eq.id;
                        return (
                          eqId === row.equipmentId || !selectedIds.has(eqId)
                        );
                      });

                      return (
                        <div
                          key={row.rowKey}
                          className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 flex flex-col sm:flex-row sm:items-end gap-2.5"
                        >
                          <div className="flex-1 min-w-0 space-y-1">
                            <label className="text-[11px] font-semibold text-slate-600">
                              Equipment #{idx + 1}
                            </label>
                            <select
                              value={row.equipmentId}
                              onChange={(e) =>
                                handleRowEquipmentChange(
                                  row.rowKey,
                                  e.target.value
                                )
                              }
                              className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                            >
                              <option value="">-- Select equipment --</option>
                              {rowOptions.map((item) => {
                                const itemId = item._id || item.id;
                                return (
                                  <option key={itemId} value={itemId}>
                                    {item.name}
                                    {item.code ? ` (${item.code})` : ""} — ₹
                                    {item.dailyRate}/day
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div className="w-full sm:w-36 space-y-1">
                            <label className="text-[11px] font-semibold text-slate-600">
                              Daily Rate (₹)
                            </label>
                            <Input
                              type="number"
                              min="1"
                              step="0.01"
                              value={row.dailyRate}
                              disabled={!row.equipmentId}
                              onChange={(e) =>
                                handleRowRateChange(row.rowKey, e.target.value)
                              }
                              placeholder="Rate/day"
                              className="h-9 bg-white"
                            />
                          </div>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleRemoveRow(row.rowKey)}
                            disabled={
                              equipmentRows.length === 1 && !row.equipmentId
                            }
                            aria-label="Remove equipment row"
                            className="h-9 px-2.5 text-rose-600 border-slate-200 hover:bg-rose-50 shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Rental Summary */}
              <div className="lg:col-span-5 rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-emerald-200/70 pb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#176B3A]">
                    Rental Summary
                  </h3>
                  <span className="text-xs text-slate-600">
                    {selectedSummaryItems.length}{" "}
                    {selectedSummaryItems.length === 1 ? "item" : "items"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 text-xs">
                  <span className="text-slate-500">Customer:</span>
                  <span className="font-semibold text-slate-900 text-right truncate">
                    {customerName.trim() || "—"}
                  </span>
                  <span className="text-slate-500">Issue Date:</span>
                  <span className="font-medium text-slate-900 text-right">
                    {formatRentalDateIST(issueDate)}
                  </span>
                </div>

                {selectedSummaryItems.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2 text-center border-t border-emerald-200/60">
                    Select equipment to preview daily rates.
                  </p>
                ) : (
                  <div className="border-t border-emerald-200/70 pt-2">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-500 border-b border-emerald-200/60">
                          <th className="py-1 text-left font-medium">
                            Equipment
                          </th>
                          <th className="py-1 text-right font-medium">
                            Daily Rate
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-100">
                        {selectedSummaryItems.map((it) => (
                          <tr key={it.rowKey}>
                            <td className="py-1.5 text-slate-800 font-medium">
                              {it.name}
                              {it.code && (
                                <span className="text-slate-500 font-normal ml-1">
                                  ({it.code})
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 text-right text-slate-900">
                              {formatRentalCurrency(it.dailyRate)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-emerald-300 font-bold text-[#176B3A]">
                          <td className="pt-2">Combined Daily Rate</td>
                          <td className="pt-2 text-right">
                            {formatRentalCurrency(combinedDailyTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-100">
              <label className="inline-flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreementAccepted}
                  onChange={(e) => setAgreementAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#176B3A] focus:ring-[#176B3A]"
                />
                <span>
                  Customer accepts responsibility for returning all listed
                  equipment in good condition and paying daily rental charges
                  until return.
                </span>
              </label>

              <Button
                type="submit"
                disabled={
                  issuing ||
                  availableEquipment.length === 0 ||
                  selectedSummaryItems.length === 0
                }
                className="bg-[#176B3A] hover:bg-[#12552e] text-white shrink-0 w-full sm:w-auto px-5"
              >
                {issuing && (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                )}
                Issue Rental
              </Button>
            </div>
          </form>
        )}

        {lastIssuedRental && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="text-xs text-emerald-900">
              <span className="font-semibold">
                Issued {lastIssuedRental.rentalNumber}
              </span>{" "}
              ({getRentalItemsList(lastIssuedRental).length}{" "}
              {getRentalItemsList(lastIssuedRental).length === 1
                ? "item"
                : "items"}
              ) to {lastIssuedRental.customerName} — Combined{" "}
              {formatRentalCurrency(lastIssuedRental.dailyRate)}/day.
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAgreementRental(lastIssuedRental)}
              className="border-emerald-300 bg-white text-[#176B3A] hover:bg-emerald-50 shrink-0 w-full sm:w-auto"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" />
              Print Rental Agreement
            </Button>
          </div>
        )}
      </Card>

      {/* Active Rentals & Returns */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Active Rentals ({activeRentals.length})
        </h2>

        {loading ? (
          <Card className="p-4 space-y-3 border-slate-200 bg-white">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </Card>
        ) : activeRentals.length === 0 ? (
          <Card className="p-6 text-center border-slate-200 bg-white text-sm text-slate-500">
            No active rentals right now.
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
                      <th className="px-4 py-3 font-medium">Issue Date</th>
                      <th className="px-4 py-3 font-medium">
                        Equipment &amp; Daily Rates
                      </th>
                      <th className="px-4 py-3 font-medium text-right">
                        Combined / Day
                      </th>
                      <th className="px-4 py-3 font-medium text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeRentals.map((r) => {
                      const rentalId = r._id || r.id;
                      const items = getRentalItemsList(r);
                      return (
                        <tr key={rentalId} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 font-semibold text-slate-900 align-top">
                            {r.rentalNumber}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="font-medium text-slate-900">
                              {r.customerName}
                            </div>
                            {r.customerPhone && (
                              <div className="text-xs text-slate-500">
                                {r.customerPhone}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600 align-top whitespace-nowrap">
                            {formatRentalDateIST(r.issueDate)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="space-y-1">
                              {items.map((it, i) => (
                                <div
                                  key={`${it.equipmentId}-${i}`}
                                  className="flex items-center justify-between gap-3 text-xs bg-slate-50 rounded px-2 py-1 border border-slate-100"
                                >
                                  <span className="font-medium text-slate-800">
                                    {it.equipmentSnapshot.name}
                                    {it.equipmentSnapshot.code && (
                                      <span className="text-slate-400 font-normal ml-1">
                                        ({it.equipmentSnapshot.code})
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-slate-700 font-medium whitespace-nowrap">
                                    {formatRentalCurrency(it.dailyRate)}/day
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-[#176B3A] align-top whitespace-nowrap">
                            {formatRentalCurrency(r.dailyRate)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setAgreementRental(r)}
                              >
                                <FileText className="h-3.5 w-3.5 mr-1" />
                                Agreement
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => openReturnDialog(r)}
                                className="bg-[#176B3A] hover:bg-[#12552e] text-white"
                              >
                                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                Return Equipment
                              </Button>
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
              {activeRentals.map((r) => {
                const rentalId = r._id || r.id;
                const items = getRentalItemsList(r);
                return (
                  <Card
                    key={rentalId}
                    className="p-4 border-slate-200 bg-white space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {r.rentalNumber}
                        </p>
                        <p className="text-xs text-slate-500">
                          Issued {formatRentalDateIST(r.issueDate)}
                        </p>
                      </div>
                      <Badge className="bg-amber-50 text-amber-700 border border-amber-200">
                        {items.length} {items.length === 1 ? "Item" : "Items"}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        <span className="truncate font-medium text-slate-800">
                          {r.customerName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 justify-end">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        <span>{r.customerPhone || "—"}</span>
                      </div>
                    </div>

                    <div className="space-y-1 border-t border-slate-100 pt-2">
                      {items.map((it, i) => (
                        <div
                          key={`${it.equipmentId}-${i}`}
                          className="flex justify-between text-xs"
                        >
                          <span className="text-slate-700 font-medium">
                            {it.equipmentSnapshot.name}
                          </span>
                          <span className="text-slate-900">
                            {formatRentalCurrency(it.dailyRate)}/day
                          </span>
                        </div>
                      ))}
                      <div className="flex justify-between text-xs font-bold text-[#176B3A] pt-1 border-t border-slate-100">
                        <span>Combined Daily Rate</span>
                        <span>{formatRentalCurrency(r.dailyRate)}/day</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => setAgreementRental(r)}
                      >
                        <FileText className="h-3.5 w-3.5 mr-1" />
                        Agreement
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="flex-1 bg-[#176B3A] hover:bg-[#12552e] text-white"
                        onClick={() => openReturnDialog(r)}
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Return
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Return Equipment Dialog */}
      <Dialog
        open={Boolean(returningRental)}
        onOpenChange={(open) => {
          if (!open && !returning) setReturningRental(null);
        }}
        title="Return Equipment"
        maxWidth="lg"
      >
        {returningRental && (
          <form onSubmit={handleConfirmReturn} className="space-y-4">
            {returnError && (
              <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {returnError}
              </div>
            )}

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <span className="text-slate-500 block">Rental Number</span>
                <span className="font-semibold text-slate-900">
                  {returningRental.rentalNumber}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Customer</span>
                <span className="font-medium text-slate-900">
                  {returningRental.customerName}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Issued On</span>
                <span className="font-medium text-slate-900 flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {formatRentalDateIST(returningRental.issueDate)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
              {returnCalculatedRows.map((row) => (
                <div
                  key={row.equipmentId}
                  className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {row.name}
                        {row.code && (
                          <span className="text-xs font-normal text-slate-500 ml-1">
                            ({row.code})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        Rate: {formatRentalCurrency(row.dailyRate)} / day
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-slate-500 block">
                        {row.rentalDays}{" "}
                        {row.rentalDays === 1 ? "day" : "days"}
                      </span>
                      <span className="text-sm font-bold text-[#176B3A]">
                        {formatRentalCurrency(row.rentalAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Return Date
                      </label>
                      <Input
                        type="date"
                        value={row.returnDate}
                        min={toISTDateInput(returningRental.issueDate)}
                        onChange={(e) =>
                          handleReturnItemChange(row.equipmentId, {
                            returnDate: e.target.value,
                          })
                        }
                        required
                        className="h-9"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Condition
                      </label>
                      <select
                        value={row.returnCondition}
                        onChange={(e) =>
                          handleReturnItemChange(row.equipmentId, {
                            returnCondition: e.target
                              .value as EquipmentReturnCondition,
                          })
                        }
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                      >
                        <option value="GOOD">Good</option>
                        <option value="DAMAGED">Damaged</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {anyDamagedInReturn && (
              <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Items marked as Damaged will become unavailable and inactive
                  until manually reactivated in Settings.
                </span>
              </div>
            )}

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-700 block">
                  Total Rental Amount ({returnCalculatedRows.length}{" "}
                  {returnCalculatedRows.length === 1 ? "item" : "items"})
                </span>
                <span className="text-[11px] text-slate-500">
                  Invoice and payment will be completed via Create Bill after
                  return.
                </span>
              </div>
              <span className="text-base font-bold text-[#176B3A]">
                {formatRentalCurrency(returnGrandTotal)}
              </span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">
                Notes
              </label>
              <textarea
                rows={2}
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="Optional return notes or damage details"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setReturningRental(null)}
                disabled={returning}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={returning}
                className="bg-[#176B3A] hover:bg-[#12552e] text-white"
              >
                {returning ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                )}
                Confirm Return
              </Button>
            </div>
          </form>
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

