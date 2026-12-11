"use client";

import * as React from "react";
import { use, useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Receipt,
  CheckCircle2,
  XCircle,
  Ban,
  Clock,
  User,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  AlertTriangle,
  Info,
  ExternalLink,
} from "lucide-react";
import { ReturnsNav } from "@/components/returns/returns-nav";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { ReturnActionDialog } from "@/components/returns/return-action-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { ISalesReturn, ReturnStatus } from "@/types/returns";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function SalesReturnDetailPage({ params }: PageProps) {
  const router = useRouter();
  const { id } = use(params);

  const [salesReturn, setSalesReturn] = useState<ISalesReturn | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionDialog, setActionDialog] = useState<{
    open: boolean;
    action: "APPROVE" | "REJECT" | "CANCEL" | null;
  }>({
    open: false,
    action: null,
  });
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const toast = useToast();

  // Settlement modal state
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundMethod, setRefundMethod] = useState<"CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [refundReference, setRefundReference] = useState("");
  const [refundDate, setRefundDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [refundNotes, setRefundNotes] = useState("");
  const [refundIdempotencyKey, setRefundIdempotencyKey] = useState("");
  const [refundError, setRefundError] = useState<string | null>(null);
  const [submittingRefund, setSubmittingRefund] = useState(false);

  useEffect(() => {
    let ignore = false;
    async function loadDetail() {
      try {
        const res = await fetch(`/api/sales-returns/${id}`);
        const json = await res.json();
        if (!ignore && res.ok) {
          setSalesReturn(json.data?.salesReturn || json.data);
          setError(null);
        } else if (!ignore) {
          setError(json.error?.message || json.message || "Failed to load sales return details");
        }
      } catch (err) {
        if (!ignore) {
          setError(err instanceof Error ? err.message : "Failed to load sales return details");
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadDetail();
    return () => {
      ignore = true;
    };
  }, [id, refreshTrigger]);

  const handleConfirmAction = async (reason?: string) => {
    if (!actionDialog.action || !salesReturn) return;
    const action = actionDialog.action;
    let url = "";
    if (action === "APPROVE") url = `/api/sales-returns/${salesReturn._id}/approve`;
    else if (action === "REJECT") url = `/api/sales-returns/${salesReturn._id}/reject`;
    else if (action === "CANCEL") url = `/api/sales-returns/${salesReturn._id}/cancel`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });

    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error?.message || json.message || `Failed to ${action.toLowerCase()} return`);
    }

    setRefreshTrigger((k) => k + 1);
  };

  const getStatusBadge = (status: ReturnStatus) => {
    switch (status) {
      case "APPROVED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Approved
          </span>
        );
      case "PENDING_APPROVAL":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
            <Clock className="h-3.5 w-3.5" />
            Pending Approval
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-300">
            <XCircle className="h-3.5 w-3.5" />
            Rejected
          </span>
        );
      case "CANCELLED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-300">
            <Ban className="h-3.5 w-3.5" />
            Cancelled
          </span>
        );
      case "DRAFT":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            Draft
          </span>
        );
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-64" />
        </div>
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !salesReturn) {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" onClick={() => router.push("/returns/sales")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Sales Returns
        </Button>
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 space-y-2">
          <h2 className="font-semibold text-base flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-rose-600" />
            Failed to load return record
          </h2>
          <p className="text-sm">{error || "Sales return record not found."}</p>
        </div>
      </div>
    );
  }

  const canApproveOrReject =
    salesReturn.status === "PENDING_APPROVAL" || salesReturn.status === "DRAFT";
  const canCancel =
    salesReturn.status === "DRAFT" || salesReturn.status === "PENDING_APPROVAL";

  return (
    <div className="space-y-6">
      <ReturnsNav />

        {/* Top bar with back button and action buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/returns/sales")}
              className="gap-1.5"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
                  {salesReturn.returnNumber}
                </h1>
                {getStatusBadge(salesReturn.status)}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Recorded on {new Date(salesReturn.returnDate).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })} • Created by {salesReturn.createdByName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canApproveOrReject && (
              <>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                  onClick={() => setActionDialog({ open: true, action: "APPROVE" })}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve Return
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-rose-300 text-rose-700 hover:bg-rose-50 gap-1.5"
                  onClick={() => setActionDialog({ open: true, action: "REJECT" })}
                >
                  <XCircle className="h-4 w-4" />
                  Reject Return
                </Button>
              </>
            )}

            {canCancel && (
              <Button
                variant="outline"
                size="sm"
                className="border-slate-300 text-slate-700 hover:bg-slate-100 gap-1.5"
                onClick={() => setActionDialog({ open: true, action: "CANCEL" })}
              >
                <Ban className="h-4 w-4" />
                Cancel Return
              </Button>
            )}
          </div>
        </div>

        {/* Strict Module Independence Notice */}
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 flex items-start gap-2.5">
          <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Location-Aware Stock &amp; Credit Policy:</span> Approving this return updates physical stock only if marked resalable (to the selected Retail Shop or Godown), adjusts outstanding credit on the sale/customer if applicable, and requires a separate refund settlement entry for any cash/bank payout.
          </div>
        </div>

        {/* Grid info cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Original Invoice Card */}
          <Card className="border-slate-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-700 flex items-center justify-between">
                <span>Original Sales Invoice</span>
                <Link
                  href={`/billing/${salesReturn.saleId}`}
                  className="text-xs text-emerald-600 hover:underline flex items-center gap-1 font-normal"
                >
                  View Bill <ExternalLink className="h-3 w-3" />
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Invoice No:</span>
                <span className="font-mono font-medium text-slate-900">{salesReturn.saleNumber}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Invoice Date:</span>
                <span className="text-slate-700 font-medium">
                  {new Date(salesReturn.saleDate).toLocaleDateString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Reason:</span>
                <span className="font-semibold text-slate-800">{salesReturn.generalReason || "DAMAGED"}</span>
              </div>
              {salesReturn.remarks && (
                <div className="mt-2 pt-2 border-t border-slate-100 text-slate-600 italic">
                  &ldquo;{salesReturn.remarks}&rdquo;
                </div>
              )}
            </CardContent>
          </Card>

          {/* Customer Snapshot Card */}
          <Card className="border-slate-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-700">Customer Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center gap-2 py-1 text-slate-900 font-semibold text-sm">
                <User className="h-4 w-4 text-slate-500" />
                {salesReturn.customerSnapshot.name}
              </div>
              {salesReturn.customerSnapshot.mobile && (
                <div className="flex items-center gap-2 py-0.5 text-slate-600">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  {salesReturn.customerSnapshot.mobile}
                </div>
              )}
              {salesReturn.customerSnapshot.village && (
                <div className="flex items-center gap-2 py-0.5 text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {salesReturn.customerSnapshot.village}
                </div>
              )}
              {salesReturn.customerSnapshot.gstin && (
                <div className="flex justify-between py-1 border-t border-slate-100 mt-2">
                  <span className="text-slate-500">GSTIN:</span>
                  <span className="font-mono">{salesReturn.customerSnapshot.gstin}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Refund Details Card */}
          <Card className="border-slate-200 bg-slate-50/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-emerald-600" />
                Refund Breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Items Subtotal:</span>
                <span className="font-mono">₹{salesReturn.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Discount Deducted:</span>
                <span className="font-mono text-slate-600">-₹{salesReturn.discountTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Tax Refund:</span>
                <span className="font-mono text-slate-600">+₹{salesReturn.taxTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-t border-slate-200 font-bold text-sm text-emerald-700">
                <span>Net Refund Total:</span>
                <span className="font-mono">₹{salesReturn.refundTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 pt-2 border-t border-slate-200 text-slate-600">
                <span>Refund Method:</span>
                <span className="font-semibold text-slate-800">{salesReturn.refundMethod}</span>
              </div>
              {salesReturn.refundReference && (
                <div className="flex justify-between py-0.5 text-slate-600">
                  <span>Reference:</span>
                  <span className="font-mono">{salesReturn.refundReference}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* 3-Stage Settlement & Refund Tracking */}
        {(() => {
          const approvedTotal = Number(salesReturn.refundTotal || 0);
          const creditAdjusted = Number(salesReturn.creditAdjustedAmount || 0);
          const alreadyRefunded = Number(salesReturn.refundSettledAmount || 0);
          const remainingRefund = Math.max(
            0,
            Math.round((Number(salesReturn.pendingRefundAmount ?? Math.max(0, approvedTotal - creditAdjusted - alreadyRefunded))) * 100) / 100
          );
          const settlementStatus =
            remainingRefund <= 0
              ? "REFUNDED"
              : alreadyRefunded > 0
                ? "PARTIALLY_REFUNDED"
                : "NOT_REFUNDED";
          const history = Array.isArray(salesReturn.settlementHistory) ? salesReturn.settlementHistory : [];

          const statusVariant =
            settlementStatus === "REFUNDED"
              ? "success"
              : settlementStatus === "PARTIALLY_REFUNDED"
                ? "warning"
                : "neutral";

          const openRefundModal = () => {
            setRefundAmount(remainingRefund.toFixed(2));
            setRefundMethod(
              salesReturn.refundMethod === "UPI" ||
                salesReturn.refundMethod === "BANK_TRANSFER" ||
                salesReturn.refundMethod === "CHEQUE"
                ? salesReturn.refundMethod
                : "CASH"
            );
            setRefundReference("");
            setRefundDate(new Date().toISOString().split("T")[0]);
            setRefundNotes("");
            setRefundIdempotencyKey(`sr-${salesReturn._id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
            setRefundError(null);
            setRefundDialogOpen(true);
          };

          const handleRecordRefund = async (e: React.FormEvent) => {
            e.preventDefault();
            if (submittingRefund) return;
            const parsedAmount = Number(refundAmount);
            if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
              setRefundError("Refund amount must be greater than ₹0.00.");
              return;
            }
            if (parsedAmount > remainingRefund + 0.001) {
              setRefundError(`Refund amount cannot exceed remaining balance (₹${remainingRefund.toLocaleString("en-IN", { minimumFractionDigits: 2 })}).`);
              return;
            }
            setRefundError(null);
            setSubmittingRefund(true);
            try {
              const res = await fetch(`/api/sales-returns/${salesReturn._id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "record_refund",
                  amount: Math.round(parsedAmount * 100) / 100,
                  method: refundMethod,
                  date: refundDate || undefined,
                  reference: refundReference.trim() || undefined,
                  notes: refundNotes.trim() || undefined,
                  idempotencyKey: refundIdempotencyKey || undefined,
                }),
              });
              const json = await res.json();
              if (!res.ok || !json.success) {
                throw new Error(json.error || "Failed to record refund");
              }
              toast.success("Refund recorded successfully");
              setRefundDialogOpen(false);
              setRefreshTrigger((t) => t + 1);
            } catch (err: any) {
              setRefundError(err?.message || "Failed to record refund");
            } finally {
              setSubmittingRefund(false);
            }
          };

          return (
            <>
              <Card className="border-slate-200">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">Sales Return Settlement</h3>
                    <p className="text-xs text-slate-500">
                      Stage 1: Return Approval → Stage 2: Credit Adjustment → Stage 3: Cash/Bank Settlement
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={statusVariant}>{settlementStatus.replace(/_/g, " ")}</Badge>
                    {salesReturn.status === "APPROVED" && remainingRefund > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        className="bg-emerald-700 hover:bg-emerald-800 text-white"
                        onClick={openRefundModal}
                      >
                        Record Refund
                      </Button>
                    )}
                  </div>
                </div>
                <CardContent className="p-4 space-y-4">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 font-medium">Approved Return</p>
                      <p className="text-base font-bold text-slate-900 mt-1">
                        ₹{approvedTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 font-medium">Credit Adjusted</p>
                      <p className="text-base font-bold text-slate-900 mt-1">
                        ₹{creditAdjusted.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-emerald-700 font-medium">Already Refunded</p>
                      <p className="text-base font-bold text-emerald-800 mt-1">
                        ₹{alreadyRefunded.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-amber-700 font-medium">Remaining Refund</p>
                      <p className="text-base font-bold text-amber-800 mt-1">
                        ₹{remainingRefund.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
                      Settlement History
                    </h4>
                    {history.length === 0 ? (
                      <p className="text-sm text-slate-500 py-3 px-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50">
                        {salesReturn.status === "APPROVED" && remainingRefund === 0 && creditAdjusted > 0
                          ? "Full return amount was adjusted against customer balance. No cash/bank payout pending."
                          : "No cash or bank refund settlements recorded yet."}
                      </p>
                    ) : (
                      <>
                        <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                              <tr>
                                <th className="text-left px-3 py-2 font-medium">Date</th>
                                <th className="text-right px-3 py-2 font-medium">Amount</th>
                                <th className="text-left px-3 py-2 font-medium">Method</th>
                                <th className="text-left px-3 py-2 font-medium">Reference</th>
                                <th className="text-left px-3 py-2 font-medium">Notes</th>
                                <th className="text-left px-3 py-2 font-medium">Recorded By</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {history.map((entry, idx) => (
                                <tr key={entry.idempotencyKey || idx} className="hover:bg-slate-50/50">
                                  <td className="px-3 py-2 text-slate-700">
                                    {entry.date ? new Date(entry.date).toLocaleDateString("en-IN") : "-"}
                                  </td>
                                  <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                                    ₹{Number(entry.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                  </td>
                                  <td className="px-3 py-2 text-slate-700">{entry.method}</td>
                                  <td className="px-3 py-2 font-mono text-xs text-slate-600">{entry.reference || "-"}</td>
                                  <td className="px-3 py-2 text-slate-600">{entry.notes || "-"}</td>
                                  <td className="px-3 py-2 text-slate-600">{entry.recordedByName || "-"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div className="md:hidden space-y-2">
                          {history.map((entry, idx) => (
                            <div
                              key={entry.idempotencyKey || idx}
                              className="rounded-lg border border-slate-200 p-3 text-sm space-y-1"
                            >
                              <div className="flex justify-between items-center">
                                <span className="font-semibold text-emerald-700">
                                  ₹{Number(entry.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                </span>
                                <span className="text-xs text-slate-500">
                                  {entry.date ? new Date(entry.date).toLocaleDateString("en-IN") : "-"}
                                </span>
                              </div>
                              <div className="flex justify-between text-xs text-slate-600">
                                <span>Method: {entry.method}</span>
                                <span className="font-mono">{entry.reference || "-"}</span>
                              </div>
                              {(entry.notes || entry.recordedByName) && (
                                <div className="text-xs text-slate-500 pt-1 border-t border-slate-100 flex justify-between">
                                  <span>{entry.notes || "-"}</span>
                                  <span>By {entry.recordedByName || "-"}</span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Dialog
                open={refundDialogOpen}
                onOpenChange={(open) => {
                  if (!submittingRefund) setRefundDialogOpen(open);
                }}
                title="Record Customer Refund"
                description={`Record cash or bank refund payout for ${salesReturn.returnNumber}`}
                maxWidth="md"
              >
                <form onSubmit={handleRecordRefund} className="space-y-4">
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex justify-between">
                    <span>Remaining Refundable Balance:</span>
                    <span className="font-bold">
                      ₹{remainingRefund.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Refund Amount (₹) *
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={remainingRefund}
                        value={refundAmount}
                        onChange={(e) => setRefundAmount(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Refund Method *
                      </label>
                      <select
                        value={refundMethod}
                        onChange={(e) =>
                          setRefundMethod(e.target.value as "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE")
                        }
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        <option value="CASH">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="CHEQUE">Cheque</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Refund Date *
                      </label>
                      <Input
                        type="date"
                        value={refundDate}
                        onChange={(e) => setRefundDate(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Reference Number
                      </label>
                      <Input
                        type="text"
                        placeholder="UPI Ref / Cheque No / UTR"
                        value={refundReference}
                        onChange={(e) => setRefundReference(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                    <textarea
                      rows={2}
                      placeholder="Optional payout notes..."
                      value={refundNotes}
                      onChange={(e) => setRefundNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  {refundError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {refundError}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submittingRefund}
                      onClick={() => setRefundDialogOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={submittingRefund}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white"
                    >
                      {submittingRefund ? "Recording..." : "Confirm Refund"}
                    </Button>
                  </div>
                </form>
              </Dialog>
            </>
          );
        })()}

        {/* Returned Items Table */}
        <Card className="border-slate-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold text-slate-900">
              Returned Items ({salesReturn.items.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="w-12 text-center">#</TableHead>
                    <TableHead>Product Details</TableHead>
                    <TableHead>Condition & Reason</TableHead>
                    <TableHead className="text-right">Invoiced Qty</TableHead>
                    <TableHead className="text-right">Returned Qty</TableHead>
                    <TableHead className="text-right">Unit Price</TableHead>
                    <TableHead className="text-right">Tax</TableHead>
                    <TableHead className="text-right">Refund Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {salesReturn.items.map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="text-center font-mono text-xs text-slate-400">
                        {idx + 1}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-slate-900 text-xs sm:text-sm">
                          {item.productSnapshot.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono flex items-center gap-2 mt-0.5">
                          <span>SKU: {item.productSnapshot.sku}</span>
                          {item.batchNumber && <span>• Batch: {item.batchNumber}</span>}
                          {item.productSnapshot.hsnCode && (
                            <span>• HSN: {item.productSnapshot.hsnCode}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 rounded border border-slate-200">
                            {item.condition}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-amber-50 text-amber-800 rounded border border-amber-200">
                            {item.reason}
                          </span>
                        </div>
                        {item.remarks && (
                          <p className="text-[11px] text-slate-500 italic mt-1">&ldquo;{item.remarks}&rdquo;</p>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-slate-600">
                        {item.originalSoldQty} {item.productSnapshot.primaryUnit}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-emerald-700">
                        {item.returnQty} {item.productSnapshot.primaryUnit}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-slate-700">
                        ₹{item.unitSellingPrice.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-slate-600">
                        {item.taxRate}% (₹{item.taxAmount.toFixed(2)})
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-slate-900">
                        ₹{item.lineTotal.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Audit & Status History Card */}
        <Card className="border-slate-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-500" />
              Status & Approval Audit Trail
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3 bg-slate-50 rounded border border-slate-200">
                <span className="text-slate-500 block">Created By:</span>
                <span className="font-semibold text-slate-900">{salesReturn.createdByName}</span>
                <span className="text-slate-400 block text-[11px] mt-0.5">
                  {new Date(salesReturn.createdAt).toLocaleString("en-IN")}
                </span>
              </div>

              {salesReturn.approvedByName && (
                <div className="p-3 bg-emerald-50 rounded border border-emerald-200">
                  <span className="text-emerald-700 font-semibold block">Approved By:</span>
                  <span className="font-semibold text-slate-900">{salesReturn.approvedByName}</span>
                  <span className="text-slate-500 block text-[11px] mt-0.5">
                    {salesReturn.approvedAt && new Date(salesReturn.approvedAt).toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              {salesReturn.rejectedByName && (
                <div className="p-3 bg-rose-50 rounded border border-rose-200">
                  <span className="text-rose-700 font-semibold block">Rejected By:</span>
                  <span className="font-semibold text-slate-900">{salesReturn.rejectedByName}</span>
                  <span className="text-slate-500 block text-[11px] mt-0.5">
                    {salesReturn.rejectedAt && new Date(salesReturn.rejectedAt).toLocaleString("en-IN")}
                  </span>
                  {salesReturn.rejectionReason && (
                    <p className="text-rose-800 text-[11px] mt-1 italic">
                      Reason: {salesReturn.rejectionReason}
                    </p>
                  )}
                </div>
              )}

              {salesReturn.cancelledByName && (
                <div className="p-3 bg-slate-100 rounded border border-slate-300">
                  <span className="text-slate-700 font-semibold block">Cancelled By:</span>
                  <span className="font-semibold text-slate-900">{salesReturn.cancelledByName}</span>
                  <span className="text-slate-500 block text-[11px] mt-0.5">
                    {salesReturn.cancelledAt && new Date(salesReturn.cancelledAt).toLocaleString("en-IN")}
                  </span>
                  {salesReturn.cancellationReason && (
                    <p className="text-slate-800 text-[11px] mt-1 italic">
                      Reason: {salesReturn.cancellationReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Timeline entries */}
            {salesReturn.statusHistory && salesReturn.statusHistory.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-600 mb-2">History Log</h4>
                <div className="space-y-2">
                  {salesReturn.statusHistory.map((entry, index) => (
                    <div
                      key={index}
                      className="flex items-start justify-between text-xs py-1 px-2.5 rounded bg-slate-50/70 border border-slate-100"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800 font-mono">{entry.status}</span>
                        <span className="text-slate-500">by {entry.changedByName}</span>
                        {entry.reason && (
                          <span className="text-slate-600 italic">— &ldquo;{entry.reason}&rdquo;</span>
                        )}
                      </div>
                      <span className="text-slate-400 text-[11px] font-mono">
                        {new Date(entry.changedAt).toLocaleString("en-IN")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Action Dialog */}
        <ReturnActionDialog
          open={actionDialog.open}
          action={actionDialog.action}
          returnType="SALES"
          returnNumber={salesReturn.returnNumber}
          onClose={() => setActionDialog({ open: false, action: null })}
          onConfirm={handleConfirmAction}
        />
      </div>
  );
}

