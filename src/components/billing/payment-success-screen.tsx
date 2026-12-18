"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Check,
  Sprout,
  Eye,
  PlusCircle,
  User,
  Calendar,
  CreditCard,
  Receipt,
  Wrench,
} from "lucide-react";
import type { ISale } from "@/types/sale";

interface PaymentSuccessScreenProps {
  sale: ISale;
  onNewBill: () => void;
}

const CONFETTI_PARTICLES = [
  { angle: -155, distance: 72, color: "#176B3A", size: 7, delay: 0.35 },
  { angle: -125, distance: 84, color: "#2E9D59", size: 6, delay: 0.38 },
  { angle: -95, distance: 78, color: "#86EFAC", size: 8, delay: 0.36 },
  { angle: -65, distance: 86, color: "#2E9D59", size: 6, delay: 0.4 },
  { angle: -35, distance: 74, color: "#176B3A", size: 7, delay: 0.37 },
  { angle: -10, distance: 68, color: "#EAB308", size: 5, delay: 0.42 },
  { angle: 20, distance: 76, color: "#86EFAC", size: 7, delay: 0.39 },
  { angle: 50, distance: 82, color: "#2E9D59", size: 6, delay: 0.41 },
  { angle: 130, distance: 76, color: "#176B3A", size: 6, delay: 0.38 },
  { angle: 165, distance: 70, color: "#86EFAC", size: 7, delay: 0.4 },
];

function formatDateTimeIST(value: string | Date): string {
  try {
    const date = new Date(value);
    return date.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return String(value);
  }
}

function getPaymentMethodSummary(sale: ISale): Array<{ label: string; amount?: number }> {
  const { payment } = sale;
  const parts: Array<{ label: string; amount?: number }> = [];

  if (payment.advanceApplied && payment.advanceApplied > 0) {
    parts.push({ label: "Advance", amount: payment.advanceApplied });
  }
  if (payment.cashAmount > 0) {
    parts.push({ label: "Cash", amount: payment.cashAmount });
  }
  if (payment.upiAmount > 0) {
    parts.push({ label: "UPI", amount: payment.upiAmount });
  }
  if (payment.creditAmount > 0) {
    parts.push({ label: "Credit", amount: payment.creditAmount });
  }

  if (parts.length === 0) {
    parts.push({ label: payment.method || "CASH", amount: sale.grandTotal });
  }

  return parts;
}

export function PaymentSuccessScreen({ sale, onNewBill }: PaymentSuccessScreenProps) {
  const amountPaid = Number(
    sale.payment?.totalPaid ??
      (sale.payment?.cashAmount || 0) + (sale.payment?.upiAmount || 0)
  );
  const advanceApplied = Number(sale.payment?.advanceApplied || 0);
  const collectedTotal = amountPaid + advanceApplied;
  const remainingCredit = Number(
    sale.outstandingAmount ?? sale.payment?.creditAmount ?? 0
  );
  const customerName = sale.customerSnapshot?.name || "Walk-in Buyer";
  const paymentParts = getPaymentMethodSummary(sale);
  const invoiceDateTime = formatDateTimeIST(sale.invoiceDate || sale.createdAt);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Payment Successful"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
        className="w-full max-w-md rounded-3xl bg-white border border-emerald-100 shadow-2xl overflow-hidden my-auto"
      >
        {/* Top KASI Growth Success Animation Banner */}
        <div className="relative bg-gradient-to-b from-[#EAF5EE] via-[#F4FBF6] to-white pt-7 pb-5 px-5 text-center overflow-hidden">
          <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
            {/* 4. Subtle green ripple expanding around icon */}
            <motion.div
              initial={{ scale: 0.6, opacity: 0.65 }}
              animate={{ scale: 1.65, opacity: 0 }}
              transition={{ duration: 1.1, delay: 0.35, ease: "easeOut" }}
              className="absolute inset-0 rounded-full border-2 border-[#2E9D59]/50"
            />
            <motion.div
              initial={{ scale: 0.7, opacity: 0.45 }}
              animate={{ scale: 1.95, opacity: 0 }}
              transition={{ duration: 1.35, delay: 0.5, ease: "easeOut" }}
              className="absolute inset-0 rounded-full border border-[#2E9D59]/35"
            />

            {/* 5. Brief, restrained green confetti burst */}
            {CONFETTI_PARTICLES.map((p, idx) => {
              const rad = (p.angle * Math.PI) / 180;
              const x = Math.cos(rad) * p.distance;
              const y = Math.sin(rad) * p.distance;
              return (
                <motion.span
                  key={idx}
                  initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
                  animate={{
                    x: [0, x * 0.85, x],
                    y: [0, y * 0.85, y + 6],
                    scale: [0, 1.1, 0.4],
                    opacity: [0, 0.95, 0],
                  }}
                  transition={{
                    duration: 0.95,
                    delay: p.delay,
                    ease: "easeOut",
                  }}
                  style={{
                    width: p.size,
                    height: p.size,
                    backgroundColor: p.color,
                  }}
                  className="absolute rounded-full pointer-events-none"
                />
              );
            })}

            {/* 1. Green circular background expands smoothly */}
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
              className="relative w-20 h-20 rounded-full bg-gradient-to-br from-[#176B3A] to-[#2E9D59] shadow-lg shadow-[#176B3A]/25 flex items-center justify-center"
            >
              {/* 2. Sprout icon appears in the centre */}
              <motion.div
                initial={{ scale: 0.3, opacity: 0, y: 6 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                transition={{ delay: 0.18, duration: 0.32, ease: "easeOut" }}
              >
                <Sprout className="w-9 h-9 text-white" strokeWidth={2.2} />
              </motion.div>

              {/* 3. White checkmark draws itself beside/over the sprout */}
              <motion.div
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.36, type: "spring", stiffness: 320, damping: 18 }}
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#176B3A] border-2 border-white shadow-md flex items-center justify-center"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 text-white"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <motion.path
                    d="M5 13l4 4L19 7"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ delay: 0.44, duration: 0.35, ease: "easeOut" }}
                  />
                </svg>
                <Check className="sr-only" />
              </motion.div>
            </motion.div>
          </div>

          {/* 6. Payment Successful and Paid Amount */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45, duration: 0.28 }}
            className="mt-3 space-y-1"
          >
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Payment Successful!
            </h2>
            <p className="text-2xl sm:text-3xl font-black text-[#176B3A] tabular-nums">
              ₹{collectedTotal.toFixed(2)}
            </p>
            <p className="text-[11px] font-medium text-slate-500">
              {remainingCredit > 0 && collectedTotal === 0
                ? "Issued on Customer Credit"
                : advanceApplied > 0 && amountPaid === 0
                ? "Settled via Customer Advance"
                : "Amount Paid"}
            </p>
          </motion.div>
        </div>

        {/* Invoice & Payment Details */}
        <div className="px-5 pb-5 space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-[#F7F9F6] p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-[#176B3A]" />
                Invoice Number
              </span>
              <span className="font-bold text-slate-900 tabular-nums">
                #{sale.invoiceNumber}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#176B3A]" />
                Customer
              </span>
              <span className="font-semibold text-slate-900 truncate max-w-[60%] text-right">
                {customerName}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#176B3A]" />
                Date &amp; Time
              </span>
              <span className="font-medium text-slate-700 text-right">
                {invoiceDateTime}
              </span>
            </div>

            <div className="border-t border-slate-200/80 pt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Total Invoice Amount</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  ₹{sale.grandTotal.toFixed(2)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Amount Paid</span>
                <span className="font-bold text-[#176B3A] tabular-nums">
                  ₹{collectedTotal.toFixed(2)}
                </span>
              </div>

              {remainingCredit > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-amber-700 font-medium">Remaining Credit</span>
                  <span className="font-bold text-amber-700 tabular-nums">
                    ₹{remainingCredit.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-slate-200/80 pt-2 flex items-start justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5 shrink-0 pt-0.5">
                <CreditCard className="w-3.5 h-3.5 text-[#176B3A]" />
                Payment Method
              </span>
              <div className="flex flex-wrap justify-end gap-1">
                {paymentParts.map((part) => (
                  <span
                    key={part.label}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      part.label === "Credit"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-emerald-50 text-[#176B3A] border-emerald-200"
                    }`}
                  >
                    <span>{part.label}</span>
                    {part.amount !== undefined && (
                      <span className="tabular-nums">₹{part.amount.toFixed(2)}</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <Link
              href={`/billing/${sale._id}`}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 text-[#176B3A] font-bold text-xs sm:text-sm py-2.5 px-3 transition-colors"
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>View Invoice</span>
            </Link>

            <button
              type="button"
              onClick={onNewBill}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#176B3A] hover:bg-[#12552e] text-white font-bold text-xs sm:text-sm py-2.5 px-3 shadow-md shadow-[#176B3A]/20 transition-colors"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>New Bill</span>
            </button>
          </div>

          {sale.invoiceType === "EQUIPMENT_RENTAL" && (
            <Link
              href="/rentals"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs py-2 px-3 transition-colors"
            >
              <Wrench className="w-3.5 h-3.5 text-[#176B3A]" />
              <span>Back to Rentals</span>
            </Link>
          )}
        </div>
      </motion.div>
    </div>
  );
}

