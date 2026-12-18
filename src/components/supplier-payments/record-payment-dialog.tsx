"use client";

import * as React from "react";
import { useState, useEffect, useMemo } from "react";
import {
  CreditCard,
  AlertCircle,
  CheckCircle2,
  Receipt,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Wallet,
} from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { getKolkataTodayYmd } from "@/lib/date-periods";
import type { SupplierPaymentMethod } from "@/types/supplier-payment";

interface RecordPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplierId: string;
  supplierName: string;
  availableAdvance?: number;
  prefilledPurchaseId?: string;
  prefilledAmount?: number;
  onSuccess: () => void;
}

interface EligiblePurchase {
  _id: string;
  id?: string;
  purchaseNumber: string;
  supplierInvoiceNumber: string;
  purchaseDate?: string;
  createdAt: string;
  outstandingAmount: number;
}

interface AllocationState {
  purchaseId: string;
  purchaseNumber: string;
  supplierInvoiceNumber: string;
  outstandingAmount: number;
  allocatedAmount: number;
  selected: boolean;
}

interface RecordedReceiptSummary {
  paymentNumber: string;
  amount: number;
  allocated: number;
  advanceUsed: number;
  newAdvance: number;
  allocations: Array<{ purchaseNumber: string; amount: number }>;
}

function round2(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function formatINR(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(val || 0);
}

function computeAdvanceByInvoice(
  list: AllocationState[],
  availableAdv: number,
  applyAdv: boolean
): Map<string, number> {
  const map = new Map<string, number>();
  if (!applyAdv || availableAdv <= 0) return map;
  let rem = round2(availableAdv);
  for (const inv of list) {
    if (rem <= 0) break;
    const take = round2(Math.min(rem, inv.outstandingAmount));
    if (take > 0) {
      map.set(inv.purchaseId, take);
      rem = round2(rem - take);
    }
  }
  return map;
}

function autoDistributePaymentAfterAdvance(
  list: AllocationState[],
  paymentTotal: number,
  advMap: Map<string, number>
): AllocationState[] {
  let remaining = round2(Math.max(0, paymentTotal));
  return list.map((a) => {
    const advTaken = advMap.get(a.purchaseId) || 0;
    const remAfterAdv = Math.max(0, round2(a.outstandingAmount - advTaken));
    if (remaining <= 0 || remAfterAdv <= 0) {
      return { ...a, allocatedAmount: 0, selected: false };
    }
    const take = round2(Math.min(remaining, remAfterAdv));
    remaining = round2(remaining - take);
    return {
      ...a,
      allocatedAmount: take,
      selected: take > 0,
    };
  });
}

function RecordPaymentForm({
  supplierId,
  supplierName,
  availableAdvance: initialAdvance,
  prefilledPurchaseId,
  prefilledAmount,
  onClose,
  onSuccess,
}: {
  supplierId: string;
  supplierName: string;
  availableAdvance?: number;
  prefilledPurchaseId?: string;
  prefilledAmount?: number;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const toast = useToast();
  const [paymentDate, setPaymentDate] = useState(() => getKolkataTodayYmd());
  const [amount, setAmount] = useState<string>(() =>
    prefilledAmount !== undefined && prefilledAmount > 0
      ? String(prefilledAmount)
      : ""
  );
  const [paymentMethod, setPaymentMethod] =
    useState<SupplierPaymentMethod>("CASH");
  const [paymentReference, setPaymentReference] = useState("");
  const [notes, setNotes] = useState("");
  const [idempotencyKey] = useState(
    () => `PAY-UI-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  );

  const [availableAdvance, setAvailableAdvance] = useState<number>(
    Number(initialAdvance || 0)
  );
  const [applyAdvance, setApplyAdvance] = useState<boolean>(
    Number(initialAdvance || 0) > 0 && !prefilledPurchaseId
  );

  const [loadingPurchases, setLoadingPurchases] = useState(true);
  const [allocations, setAllocations] = useState<AllocationState[]>([]);
  const [manualOverride, setManualOverride] = useState(
    Boolean(prefilledPurchaseId)
  );
  const [showAdjustments, setShowAdjustments] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [recordedReceipt, setRecordedReceipt] =
    useState<RecordedReceiptSummary | null>(null);

  useEffect(() => {
    let isMounted = true;
    const purchasesPromise = fetch(
      `/api/purchases?supplierId=${supplierId}&limit=100`,
      { credentials: "same-origin" }
    ).then((r) => r.json());

    const supplierPromise =
      initialAdvance === undefined
        ? fetch(`/api/suppliers/${supplierId}`, {
            credentials: "same-origin",
          }).then((r) => r.json())
        : Promise.resolve(null);

    Promise.all([purchasesPromise, supplierPromise])
      .then(([data, supData]) => {
        if (!isMounted) return;
        let resolvedAdv = Number(initialAdvance || 0);
        if (supData?.success && supData.data?.supplier) {
          resolvedAdv = Number(supData.data.supplier.advanceBalance || 0);
          setAvailableAdvance(resolvedAdv);
          if (!prefilledPurchaseId && resolvedAdv > 0) {
            setApplyAdvance(true);
          }
        }

        if (data.success && data.data?.purchases) {
          const eligible: EligiblePurchase[] = data.data.purchases
            .filter(
              (p: any) =>
                p.status !== "PENDING_RECEIPT" &&
                p.status !== "CANCELLED" &&
                (p.outstandingAmount || 0) > 0.01
            )
            .sort(
              (a: any, b: any) =>
                new Date(a.purchaseDate || a.createdAt).getTime() -
                new Date(b.purchaseDate || b.createdAt).getTime()
            );

          let baseAllocations: AllocationState[] = eligible.map((p) => {
            const pId = p.id || p._id;
            const isPrefilled =
              prefilledPurchaseId && pId === prefilledPurchaseId;
            const defaultAlloc = isPrefilled
              ? prefilledAmount !== undefined
                ? Math.min(prefilledAmount, p.outstandingAmount)
                : p.outstandingAmount
              : 0;

            return {
              purchaseId: pId,
              purchaseNumber: p.purchaseNumber,
              supplierInvoiceNumber: p.supplierInvoiceNumber,
              outstandingAmount: p.outstandingAmount,
              allocatedAmount: defaultAlloc,
              selected: Boolean(isPrefilled),
            };
          });

          if (!prefilledPurchaseId) {
            const useAdv = resolvedAdv > 0;
            const advMap = computeAdvanceByInvoice(
              baseAllocations,
              resolvedAdv,
              useAdv
            );
            const initialNum = parseFloat(amount) || 0;
            if (initialNum > 0) {
              baseAllocations = autoDistributePaymentAfterAdvance(
                baseAllocations,
                initialNum,
                advMap
              );
            }
          } else if (!prefilledAmount) {
            const match = eligible.find(
              (p) => (p.id || p._id) === prefilledPurchaseId
            );
            if (match) {
              setAmount(String(match.outstandingAmount));
            }
          }

          setAllocations(baseAllocations);
        }
      })
      .catch((err) => {
        console.error("Failed to load eligible purchases:", err);
      })
      .finally(() => {
        if (isMounted) setLoadingPurchases(false);
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplierId, prefilledPurchaseId, prefilledAmount]);

  const numAmount = parseFloat(amount) || 0;

  const advanceByInvoice = useMemo(
    () => computeAdvanceByInvoice(allocations, availableAdvance, applyAdvance),
    [allocations, availableAdvance, applyAdvance]
  );

  const advanceUsed = useMemo(
    () =>
      round2(
        Array.from(advanceByInvoice.values()).reduce((sum, v) => sum + v, 0)
      ),
    [advanceByInvoice]
  );

  const totalAllocated = round2(
    allocations.reduce(
      (sum, a) => sum + (a.selected ? a.allocatedAmount || 0 : 0),
      0
    )
  );

  const newAdvance = round2(Math.max(0, numAmount - totalAllocated));
  const isOverAllocated = round2(totalAllocated - numAmount) > 0.001;

  const totalGrossOutstanding = useMemo(
    () =>
      round2(allocations.reduce((sum, a) => sum + a.outstandingAmount, 0)),
    [allocations]
  );

  const remainingOutstanding = round2(
    Math.max(0, totalGrossOutstanding - advanceUsed - totalAllocated)
  );

  const handleAmountChange = (valStr: string) => {
    setErrorMessage("");
    setAmount(valStr);
    const parsed = parseFloat(valStr) || 0;
    if (!manualOverride) {
      setAllocations((prev) =>
        autoDistributePaymentAfterAdvance(prev, parsed, advanceByInvoice)
      );
    }
  };

  const handleToggleApplyAdvance = (checked: boolean) => {
    setErrorMessage("");
    setApplyAdvance(checked);
    if (!manualOverride) {
      const nextAdvMap = computeAdvanceByInvoice(
        allocations,
        availableAdvance,
        checked
      );
      setAllocations((prev) =>
        autoDistributePaymentAfterAdvance(prev, numAmount, nextAdvMap)
      );
    }
  };

  const handleResetAutoAllocate = () => {
    setErrorMessage("");
    setManualOverride(false);
    setAllocations((prev) =>
      autoDistributePaymentAfterAdvance(prev, numAmount, advanceByInvoice)
    );
  };

  const handleToggleSelect = (index: number) => {
    setManualOverride(true);
    setAllocations((prev) =>
      prev.map((a, i) => {
        if (i !== index) return a;
        const advTaken = advanceByInvoice.get(a.purchaseId) || 0;
        const maxAlloc = Math.max(0, round2(a.outstandingAmount - advTaken));
        const nextSelected = !a.selected;
        let nextAlloc = a.allocatedAmount;
        if (nextSelected && nextAlloc === 0) {
          const remainingPayment = Math.max(0, numAmount - totalAllocated);
          nextAlloc = round2(
            Math.min(remainingPayment > 0 ? remainingPayment : maxAlloc, maxAlloc)
          );
        } else if (!nextSelected) {
          nextAlloc = 0;
        }
        return { ...a, selected: nextSelected, allocatedAmount: nextAlloc };
      })
    );
  };

  const handleAllocationAmountChange = (index: number, valStr: string) => {
    setManualOverride(true);
    const val = Math.max(0, parseFloat(valStr) || 0);
    setAllocations((prev) =>
      prev.map((a, i) =>
        i === index ? { ...a, allocatedAmount: val, selected: val > 0 } : a
      )
    );
  };

  const handlePayFullInvoice = (index: number) => {
    setManualOverride(true);
    setAllocations((prev) =>
      prev.map((a, i) => {
        if (i !== index) return a;
        const advTaken = advanceByInvoice.get(a.purchaseId) || 0;
        const maxAlloc = Math.max(0, round2(a.outstandingAmount - advTaken));
        return {
          ...a,
          allocatedAmount: maxAlloc,
          selected: maxAlloc > 0,
        };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage("");

    if (numAmount <= 0 && advanceUsed <= 0) {
      setErrorMessage(
        "Enter a payment amount or apply available advance to settle invoices."
      );
      return;
    }

    if (isOverAllocated) {
      setErrorMessage(
        `Allocated amount (${formatINR(
          totalAllocated
        )}) exceeds payment amount (${formatINR(numAmount)}).`
      );
      return;
    }

    for (const alloc of allocations) {
      if (alloc.selected && alloc.allocatedAmount > 0) {
        const advTaken = advanceByInvoice.get(alloc.purchaseId) || 0;
        const maxEligible = Math.max(
          0,
          round2(alloc.outstandingAmount - advTaken)
        );
        if (alloc.allocatedAmount > maxEligible + 0.001) {
          setErrorMessage(
            `Allocated amount for ${alloc.purchaseNumber} exceeds its remaining balance after advance.`
          );
          return;
        }
      }
    }

    const activeAllocations = allocations
      .filter((a) => a.selected && a.allocatedAmount > 0)
      .map((a) => ({
        purchaseId: a.purchaseId,
        amount: round2(a.allocatedAmount),
      }));

    const payload = {
      supplierId,
      paymentDate: /^\d{4}-\d{2}-\d{2}$/.test(paymentDate)
        ? new Date(`${paymentDate}T00:00:00+05:30`).toISOString()
        : new Date(paymentDate).toISOString(),
      amount: round2(numAmount),
      paymentMethod,
      paymentReference:
        paymentMethod !== "CASH" && paymentReference.trim()
          ? paymentReference.trim()
          : undefined,
      allocations: activeAllocations,
      applyAvailableAdvance: applyAdvance && advanceUsed > 0,
      notes: notes.trim() || undefined,
      idempotencyKey,
    };

    setSubmitting(true);
    try {
      const res = await fetch("/api/supplier-payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": idempotencyKey,
        },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(
          data.error || data.message || "Failed to record supplier payment"
        );
      }

      const pmt = data.data?.payment;
      toast.success(`Supplier payment recorded for ${supplierName}.`);
      setRecordedReceipt({
        paymentNumber: pmt?.paymentNumber || "PAY",
        amount: round2(numAmount),
        allocated: totalAllocated,
        advanceUsed: Number(pmt?.advanceApplied ?? advanceUsed),
        newAdvance,
        allocations: allocations
          .filter((a) => a.selected && a.allocatedAmount > 0)
          .map((a) => ({
            purchaseNumber: a.purchaseNumber,
            amount: round2(a.allocatedAmount),
          })),
      });
      onSuccess();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to record supplier payment";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (recordedReceipt) {
    return (
      <div className="space-y-4 py-2 text-center">
        <div className="mx-auto w-12 h-12 rounded-full bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">
            Payment Recorded!
          </h3>
          <p className="text-xs text-slate-500">
            Voucher{" "}
            <strong className="font-mono text-[#176B3A]">
              {recordedReceipt.paymentNumber}
            </strong>{" "}
            for {supplierName}.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-emerald-200 bg-[#F7F9F6] p-3 text-xs tabular-nums">
          <div>
            <span className="text-[10px] text-slate-500 block">Paid</span>
            <span className="font-bold text-slate-900">
              {formatINR(recordedReceipt.amount)}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">Allocated</span>
            <span className="font-bold text-[#176B3A]">
              {formatINR(recordedReceipt.allocated)}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">
              Adv. Used
            </span>
            <span className="font-bold text-emerald-700">
              {formatINR(recordedReceipt.advanceUsed)}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block">
              New Advance
            </span>
            <span className="font-bold text-[#2E9D59]">
              {formatINR(recordedReceipt.newAdvance)}
            </span>
          </div>
        </div>

        {recordedReceipt.allocations.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 text-xs text-left">
            {recordedReceipt.allocations.map((al) => (
              <div
                key={al.purchaseNumber}
                className="px-3 py-1.5 flex justify-between"
              >
                <span className="font-medium text-slate-700">
                  {al.purchaseNumber}
                </span>
                <span className="font-bold text-[#176B3A] tabular-nums">
                  {formatINR(al.amount)}
                </span>
              </div>
            ))}
          </div>
        )}

        <Button
          type="button"
          onClick={onClose}
          className="w-full bg-[#176B3A] hover:bg-[#12552e] text-white font-semibold"
        >
          Done
        </Button>
      </div>
    );
  }

  const affectedRows = allocations.filter((a) => {
    const advTaken = advanceByInvoice.get(a.purchaseId) || 0;
    return advTaken > 0 || (a.selected && a.allocatedAmount > 0);
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {errorMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span className="font-medium">{errorMessage}</span>
        </div>
      )}

      {/* Available Advance Banner */}
      {availableAdvance > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-[#EAF5EE]/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="h-4 w-4 text-[#176B3A] shrink-0" />
            <span className="text-slate-700">
              Available Advance:{" "}
              <strong className="text-[#176B3A] tabular-nums">
                {formatINR(availableAdvance)}
              </strong>
            </span>
          </div>
          {allocations.length > 0 && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-[#176B3A] shrink-0">
              <input
                type="checkbox"
                checked={applyAdvance}
                onChange={(e) => handleToggleApplyAdvance(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-emerald-300 text-[#176B3A] focus:ring-[#176B3A]"
              />
              <span>Apply FIFO</span>
            </label>
          )}
        </div>
      )}

      {/* Core Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Payment Amount (₹)
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[#176B3A] pointer-events-none">
              ₹
            </span>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={amount}
              onChange={(e) => handleAmountChange(e.target.value)}
              className="h-11 pl-7 text-base sm:text-lg font-extrabold text-[#176B3A] tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Payment Date <span className="text-rose-500">*</span>
          </label>
          <Input
            type="date"
            required
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            className="h-11 text-xs font-medium"
          />
        </div>
      </div>

      {/* Payment Method Segmented Selector */}
      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Payment Method <span className="text-rose-500">*</span>
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
          {(
            [
              { value: "CASH", label: "Cash" },
              { value: "UPI", label: "UPI" },
              { value: "BANK_TRANSFER", label: "Bank Transfer" },
              { value: "CHEQUE", label: "Cheque" },
            ] as const
          ).map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setPaymentMethod(m.value)}
              className={`py-1.5 px-2 rounded-lg font-semibold transition-all ${
                paymentMethod === m.value
                  ? "bg-[#176B3A] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reference / UTR (only when non-Cash) & Optional Notes */}
      <div
        className={`grid grid-cols-1 ${
          paymentMethod !== "CASH" ? "sm:grid-cols-2" : ""
        } gap-2.5`}
      >
        {paymentMethod !== "CASH" && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {paymentMethod === "CHEQUE" ? "Cheque Number" : "Reference / UTR"}
            </label>
            <Input
              placeholder={
                paymentMethod === "CHEQUE"
                  ? "Cheque number (optional)"
                  : "UTR / Transaction ref (optional)"
              }
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              className="h-9 text-xs font-mono"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Notes (Optional)
          </label>
          <Input
            placeholder="Optional remarks"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="h-9 text-xs"
          />
        </div>
      </div>

      {/* Compact FIFO Allocation Summary */}
      <div className="rounded-xl border border-slate-200 bg-[#F7F9F6] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Receipt className="h-3.5 w-3.5 text-[#176B3A]" />
            <span>
              FIFO Invoice Allocation{" "}
              {allocations.length > 0 && !manualOverride && "(Oldest First)"}
            </span>
          </div>

          {allocations.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAdjustments((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#176B3A] hover:underline"
            >
              <span>{showAdjustments ? "Hide" : "Adjust"}</span>
              {showAdjustments ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>

        {loadingPurchases ? (
          <div className="flex items-center justify-center py-3 text-xs text-slate-500">
            <RefreshCw className="h-3.5 w-3.5 animate-spin mr-1.5 text-[#176B3A]" />
            Loading open invoices...
          </div>
        ) : allocations.length === 0 ? (
          <p className="text-[11px] text-slate-600 bg-white rounded-lg border border-slate-200 px-3 py-2">
            No pending inwarded invoices. Payment will be saved as{" "}
            <strong className="text-[#176B3A]">Supplier Advance</strong>.
          </p>
        ) : (
          <>
            {affectedRows.length > 0 ? (
              <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 text-[11px]">
                {affectedRows.map((row) => {
                  const advTaken = advanceByInvoice.get(row.purchaseId) || 0;
                  const paidAmt = row.selected ? row.allocatedAmount : 0;
                  const rem = Math.max(
                    0,
                    round2(row.outstandingAmount - advTaken - paidAmt)
                  );
                  return (
                    <div
                      key={row.purchaseId}
                      className="px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-slate-800">
                        {row.purchaseNumber}
                      </span>
                      <div className="flex items-center gap-2.5 tabular-nums">
                        {advTaken > 0 && (
                          <span className="text-emerald-700 font-semibold">
                            Adv: {formatINR(advTaken)}
                          </span>
                        )}
                        {paidAmt > 0 && (
                          <span className="text-[#176B3A] font-bold">
                            Pay: {formatINR(paidAmt)}
                          </span>
                        )}
                        <span className="text-slate-500">
                          Rem: {formatINR(rem)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 bg-white rounded-lg border border-slate-200 px-3 py-2">
                {numAmount > 0
                  ? "No invoices selected — full amount will be saved as Supplier Advance."
                  : `Enter payment amount to auto-allocate across ${allocations.length} open invoice(s).`}
              </p>
            )}

            {/* Optional Expandable Manual Adjustment Section */}
            {showAdjustments && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-500">
                    Manual Invoice Adjustment
                  </span>
                  {manualOverride && (
                    <button
                      type="button"
                      onClick={handleResetAutoAllocate}
                      className="text-[11px] font-semibold text-[#176B3A] hover:underline"
                    >
                      Reset to FIFO Auto
                    </button>
                  )}
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                  {allocations.map((alloc, idx) => {
                    const advTaken =
                      advanceByInvoice.get(alloc.purchaseId) || 0;
                    const remAfterAdv = Math.max(
                      0,
                      round2(alloc.outstandingAmount - advTaken)
                    );
                    return (
                      <div
                        key={alloc.purchaseId}
                        className={`p-2 text-xs flex items-center justify-between gap-2 ${
                          alloc.selected ? "bg-emerald-50/40" : ""
                        }`}
                      >
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={alloc.selected}
                            onChange={() => handleToggleSelect(idx)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-[#176B3A] focus:ring-[#176B3A]"
                          />
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 block truncate">
                              {alloc.purchaseNumber}
                            </span>
                            <span className="text-[10px] text-amber-700">
                              Due: {formatINR(remAfterAdv)}
                              {advTaken > 0 ? ` (after ₹${advTaken} adv)` : ""}
                            </span>
                          </div>
                        </label>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            max={remAfterAdv}
                            value={alloc.allocatedAmount || ""}
                            onChange={(e) =>
                              handleAllocationAmountChange(idx, e.target.value)
                            }
                            className="w-24 h-7 text-xs font-bold text-right"
                            disabled={!alloc.selected}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handlePayFullInvoice(idx)}
                            className="h-7 text-[10px] px-2"
                          >
                            Full
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* 5-Metric Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-center text-[11px] tabular-nums">
          <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5">
            <span className="text-[10px] text-slate-500 block">Payment</span>
            <strong className="text-slate-900 font-bold">
              {formatINR(numAmount)}
            </strong>
          </div>
          <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5">
            <span className="text-[10px] text-slate-500 block">Allocated</span>
            <strong
              className={`font-bold ${
                isOverAllocated ? "text-rose-600" : "text-[#176B3A]"
              }`}
            >
              {formatINR(totalAllocated)}
            </strong>
          </div>
          <div className="rounded-lg bg-emerald-50/60 border border-emerald-200 px-2 py-1.5">
            <span className="text-[10px] text-slate-500 block">Adv. Used</span>
            <strong className="text-emerald-700 font-bold">
              {formatINR(advanceUsed)}
            </strong>
          </div>
          <div className="rounded-lg bg-emerald-50/60 border border-emerald-200 px-2 py-1.5">
            <span className="text-[10px] text-slate-500 block">New Adv.</span>
            <strong className="text-[#2E9D59] font-bold">
              {formatINR(newAdvance)}
            </strong>
          </div>
          <div className="rounded-lg bg-amber-50/60 border border-amber-200 px-2 py-1.5 col-span-2 sm:col-span-1">
            <span className="text-[10px] text-slate-500 block">
              Rem. Due
            </span>
            <strong className="text-amber-700 font-bold">
              {formatINR(remainingOutstanding)}
            </strong>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={
            submitting ||
            (numAmount <= 0 && advanceUsed <= 0) ||
            isOverAllocated
          }
          className="bg-[#176B3A] hover:bg-[#12552e] text-white font-semibold gap-1.5"
        >
          {submitting ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              <span>Recording...</span>
            </>
          ) : (
            <>
              <CreditCard className="h-3.5 w-3.5" />
              <span>Record Payment</span>
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

export function RecordPaymentDialog({
  open,
  onOpenChange,
  supplierId,
  supplierName,
  availableAdvance,
  prefilledPurchaseId,
  prefilledAmount,
  onSuccess,
}: RecordPaymentDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Record Supplier Payment"
      description={`Payment to ${supplierName}`}
      maxWidth="md"
    >
      {open && supplierId ? (
        <RecordPaymentForm
          supplierId={supplierId}
          supplierName={supplierName}
          availableAdvance={availableAdvance}
          prefilledPurchaseId={prefilledPurchaseId}
          prefilledAmount={prefilledAmount}
          onClose={() => onOpenChange(false)}
          onSuccess={onSuccess}
        />
      ) : null}
    </Dialog>
  );
}
