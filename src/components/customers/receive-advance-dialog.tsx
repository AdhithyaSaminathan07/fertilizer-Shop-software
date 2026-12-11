"use client";

import React, { useEffect, useState } from "react";
import { Wallet, Loader2, CheckCircle2 } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface ReceiveAdvanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  currentAdvance?: number;
  currentOutstanding?: number;
  onSuccess: () => void;
}

function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(val || 0);
}

export function ReceiveAdvanceDialog({
  open,
  onOpenChange,
  customerId,
  customerName,
  customerPhone,
  currentAdvance = 0,
  currentOutstanding = 0,
  onSuccess,
}: ReceiveAdvanceDialogProps) {
  const toast = useToast();

  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(getTodayIST);
  const [paymentMethod, setPaymentMethod] = useState<
    "CASH" | "UPI" | "BANK_TRANSFER"
  >("CASH");
  const [transactionReference, setTransactionReference] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");

  useEffect(() => {
    if (open) {
      setAmount("");
      setPaymentDate(getTodayIST());
      setPaymentMethod("CASH");
      setTransactionReference("");
      setNotes("");
      setError(null);
      setIdempotencyKey(
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `adv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      );
    }
  }, [open, customerId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Deposit amount must be greater than zero.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/customers/advance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": idempotencyKey,
        },
        body: JSON.stringify({
          customerId,
          amount: parsedAmount,
          paymentMethod,
          paymentDate,
          transactionReference: transactionReference.trim(),
          notes: notes.trim(),
          idempotencyKey,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to record advance deposit");
      }

      const settled = Number(json.data?.settledOutstanding ?? 0);
      const advAdded = Number(json.data?.advanceAdded ?? parsedAmount);
      toast.success(
        settled > 0
          ? `Deposit ${formatCurrency(parsedAmount)}: ${formatCurrency(settled)} applied to outstanding credit, ${formatCurrency(advAdded)} added to Available Advance.`
          : `Advance of ${formatCurrency(parsedAmount)} received from ${customerName}.`,
        "Deposit Recorded"
      );
      onOpenChange(false);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to record advance deposit"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!submitting) onOpenChange(val);
      }}
      title="Receive Customer Advance"
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-500">Customer:</span>
            <span className="font-semibold text-slate-900">
              {customerName}
              {customerPhone ? ` (${customerPhone})` : ""}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Current Available Advance:</span>
            <span className="font-semibold text-[#176B3A]">
              {formatCurrency(currentAdvance)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Current Outstanding Balance:</span>
            <span className="font-medium text-slate-800">
              {formatCurrency(currentOutstanding)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Deposit Amount (₹) <span className="text-red-500">*</span>
            </label>
            <Input
              type="number"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g., 5000"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Payment Date <span className="text-red-500">*</span>
            </label>
            <Input
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Payment Method <span className="text-red-500">*</span>
            </label>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(
                  e.target.value as "CASH" | "UPI" | "BANK_TRANSFER"
                )
              }
              className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Reference Number
            </label>
            <Input
              value={transactionReference}
              onChange={(e) => setTransactionReference(e.target.value)}
              placeholder="Optional UPI / Bank Ref"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-700">Notes</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes about this advance deposit"
            className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
          />
        </div>

        {Number(amount) > 0 && currentOutstanding > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs space-y-1 text-amber-950">
            <div className="flex justify-between">
              <span>Auto-allocated to Outstanding Credit:</span>
              <strong className="tabular-nums">
                {formatCurrency(Math.min(Number(amount), currentOutstanding))}
              </strong>
            </div>
            <div className="flex justify-between text-[#176B3A]">
              <span>Added to Available Advance:</span>
              <strong className="tabular-nums">
                {formatCurrency(Math.max(0, Number(amount) - currentOutstanding))}
              </strong>
            </div>
            <div className="flex justify-between border-t border-amber-200 pt-1">
              <span>New Outstanding Balance:</span>
              <strong className="tabular-nums">
                {formatCurrency(Math.max(0, currentOutstanding - Number(amount)))}
              </strong>
            </div>
          </div>
        )}

        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <Wallet className="h-3.5 w-3.5 text-[#176B3A] shrink-0" />
          Any existing outstanding credit is settled first; the remaining amount
          is stored as Available Advance for future bills.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="bg-[#176B3A] hover:bg-[#12552e] text-white"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <CheckCircle2 className="h-4 w-4 mr-1.5" />
            )}
            Record Advance
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

