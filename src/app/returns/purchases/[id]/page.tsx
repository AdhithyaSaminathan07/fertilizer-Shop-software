"use client";

import * as React from "react";
import { use, useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Truck,
  CheckCircle2,
  XCircle,
  Ban,
  Clock,
  Building2,
  Phone,
  Calendar,
  FileText,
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
import type { IPurchaseReturn, ReturnStatus, PurchaseReturnSupplierResponse } from "@/types/returns";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function PurchaseReturnDetailPage({ params }: PageProps) {
  const router = useRouter();
  const { id } = use(params);

  const [purchaseReturn, setPurchaseReturn] = useState<IPurchaseReturn | null>(null);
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

  // Supplier settlement modal state
  const [settlementDialogOpen, setSettlementDialogOpen] = useState(false);
  const [settlementAmount, setSettlementAmount] = useState("");
  const [settlementMethod, setSettlementMethod] = useState<"CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [settlementReference, setSettlementReference] = useState("");
  const [settlementDate, setSettlementDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [settlementNotes, setSettlementNotes] = useState("");
  const [settlementIdempotencyKey, setSettlementIdempotencyKey] = useState("");
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const [submittingSettlement, setSubmittingSettlement] = useState(false);

  useEffect(() => {
    let ignore = false;
    async function loadDetail() {
      try {
        const res = await fetch(`/api/purchase-returns/${id}`);
        const json = await res.json();
        if (!ignore && res.ok) {
          setPurchaseReturn(json.data?.purchaseReturn || json.data);
          setError(null);
        } else if (!ignore) {
          setError(json.error?.message || json.message || "Failed to load purchase return details");
        }
      } catch (err) {
        if (!ignore) {
          setError(err instanceof Error ? err.message : "Failed to load purchase return details");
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
    if (!actionDialog.action || !purchaseReturn) return;
    const action = actionDialog.action;
    let url = "";
    if (action === "APPROVE") url = `/api/purchase-returns/${purchaseReturn._id}/approve`;
    else if (action === "REJECT") url = `/api/purchase-returns/${purchaseReturn._id}/reject`;
    else if (action === "CANCEL") url = `/api/purchase-returns/${purchaseReturn._id}/cancel`;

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

  const formatSupplierResponse = (response: PurchaseReturnSupplierResponse) => {
    switch (response) {
      case "REFUND_EXPECTED":
        return "Refund Expected";
      case "CREDIT_NOTE_EXPECTED":
        return "Credit Note Expected";
      case "REPLACEMENT_EXPECTED":
        return "Replacement Expected";
      case "PENDING_CONFIRMATION":
        return "Pending Confirmation";
      case "OTHER":
      default:
        return "Other";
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

  if (error || !purchaseReturn) {
    return (
      <div className="space-y-6">
        <Button variant="outline" size="sm" onClick={() => router.push("/returns/purchases")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Purchase Returns
        </Button>
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 space-y-2">
          <h2 className="font-semibold text-base flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-rose-600" />
            Failed to load return record
          </h2>
          <p className="text-sm">{error || "Supplier purchase return record not found."}</p>
        </div>
      </div>
    );
  }

  const canApproveOrReject =
    purchaseReturn.status === "PENDING_APPROVAL" || purchaseReturn.status === "DRAFT";
  const canCancel =
    purchaseReturn.status === "DRAFT" || purchaseReturn.status === "PENDING_APPROVAL";

  return (
    <div className="space-y-6">
      <ReturnsNav />

        {/* Top bar with back button and action buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/returns/purchases")}
              className="gap-1.5"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
                  {purchaseReturn.returnNumber}
                </h1>
                {getStatusBadge(purchaseReturn.status)}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Recorded on {new Date(purchaseReturn.returnDate).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })} • Created by {purchaseReturn.createdByName}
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
        <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg text-xs text-purple-900 flex items-start gap-2.5">
          <Info className="h-4 w-4 text-purple-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Location-Aware Stock &amp; Supplier Credit Policy:</span> Approving this return deducts stock from the selected source Retail Shop or Godown batch and adjusts supplier payable/advance credit. Any actual cash refund from the supplier must be recorded as a separate settlement.
          </div>
        </div>

        {/* Grid info cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Original Purchase Card */}
          <Card className="border-slate-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-700 flex items-center justify-between">
                <span>Original Purchase Order</span>
                <Link
                  href={`/purchases/${purchaseReturn.purchaseId}`}
                  className="text-xs text-purple-600 hover:underline flex items-center gap-1 font-normal"
                >
                  View PO <ExternalLink className="h-3 w-3" />
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">PO Number:</span>
                <span className="font-mono font-medium text-slate-900">{purchaseReturn.purchaseNumber}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Supplier Inv #:</span>
                <span className="font-mono font-medium text-slate-800">
                  {purchaseReturn.supplierInvoiceNumber || "N/A"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Purchase Date:</span>
                <span className="text-slate-700 font-medium">
                  {new Date(purchaseReturn.purchaseDate).toLocaleDateString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">General Reason:</span>
                <span className="font-semibold text-slate-800">{purchaseReturn.generalReason || "DEFECTIVE"}</span>
              </div>
              {purchaseReturn.remarks && (
                <div className="mt-2 pt-2 border-t border-slate-100 text-slate-600 italic">
                  &ldquo;{purchaseReturn.remarks}&rdquo;
                </div>
              )}
            </CardContent>
          </Card>

          {/* Supplier Snapshot Card */}
          <Card className="border-slate-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-700">Supplier Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center gap-2 py-1 text-slate-900 font-semibold text-sm">
                <Building2 className="h-4 w-4 text-purple-600" />
                {purchaseReturn.supplierSnapshot.name}
              </div>
              {purchaseReturn.supplierSnapshot.phone && (
                <div className="flex items-center gap-2 py-0.5 text-slate-600">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  {purchaseReturn.supplierSnapshot.phone}
                </div>
              )}
              {purchaseReturn.supplierSnapshot.gstin && (
                <div className="flex justify-between py-1 border-t border-slate-100 mt-2">
                  <span className="text-slate-500">GSTIN:</span>
                  <span className="font-mono">{purchaseReturn.supplierSnapshot.gstin}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Settlement & Response Card */}
          <Card className="border-slate-200 bg-slate-50/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-purple-600" />
                Return Valuation & Settlement
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Items Subtotal:</span>
                <span className="font-mono">₹{purchaseReturn.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Discount Deducted:</span>
                <span className="font-mono text-slate-600">-₹{purchaseReturn.discountTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Tax Component:</span>
                <span className="font-mono text-slate-600">+₹{purchaseReturn.taxTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-t border-slate-200 font-bold text-sm text-purple-700">
                <span>Net Return Total:</span>
                <span className="font-mono">₹{purchaseReturn.returnTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 pt-2 border-t border-slate-200 text-slate-600">
                <span>Expected Response:</span>
                <span className="font-semibold text-slate-800">
                  {formatSupplierResponse(purchaseReturn.supplierResponse)}
                </span>
              </div>
              {purchaseReturn.supplierCreditNoteNumber && (
                <div className="flex justify-between py-0.5 text-slate-600">
                  <span>Credit Note #:</span>
                  <span className="font-mono">{purchaseReturn.supplierCreditNoteNumber}</span>
                </div>
              )}
              {purchaseReturn.supplierCreditNoteDate && (
                <div className="flex justify-between py-0.5 text-slate-600">
                  <span>Credit Note Date:</span>
                  <span>{new Date(purchaseReturn.supplierCreditNoteDate).toLocaleDateString("en-IN")}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* 3-Stage Supplier Settlement & Refund Tracking */}
        {(() => {
          const approvedTotal = Number(purchaseReturn.returnTotal || 0);
          const payableAdjusted = Number(purchaseReturn.payableAdjustedAmount || 0);
          const advanceCredited = Number(purchaseReturn.advanceCreditedAmount || 0);
          const alreadyRefunded = Number(purchaseReturn.refundReceivedAmount || 0);
          const remainingSupplierRefund = Math.max(
            0,
            Math.round((advanceCredited - alreadyRefunded) * 100) / 100
          );
          const settlementStatus =
            purchaseReturn.settlementStatus ||
            (purchaseReturn.status === "APPROVED"
              ? remainingSupplierRefund <= 0
                ? "SETTLED"
                : "PENDING_SUPPLIER_SETTLEMENT"
              : "PENDING_APPROVAL");
          const history = Array.isArray(purchaseReturn.settlementHistory) ? purchaseReturn.settlementHistory : [];

          const statusVariant =
            settlementStatus === "SETTLED"
              ? "success"
              : settlementStatus === "PENDING_SUPPLIER_SETTLEMENT"
                ? "warning"
                : "neutral";

          const openSettlementModal = () => {
            setSettlementAmount(remainingSupplierRefund.toFixed(2));
            setSettlementMethod(
              purchaseReturn.refundSettlementMethod === "UPI" ||
                purchaseReturn.refundSettlementMethod === "BANK_TRANSFER" ||
                purchaseReturn.refundSettlementMethod === "CHEQUE"
                ? purchaseReturn.refundSettlementMethod
                : "CASH"
            );
            setSettlementReference("");
            setSettlementDate(new Date().toISOString().split("T")[0]);
            setSettlementNotes("");
            setSettlementIdempotencyKey(
              `pr-${purchaseReturn._id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
            );
            setSettlementError(null);
            setSettlementDialogOpen(true);
          };

          const handleRecordSettlement = async (e: React.FormEvent) => {
            e.preventDefault();
            if (submittingSettlement) return;
            const parsedAmount = Number(settlementAmount);
            if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
              setSettlementError("Refund amount must be greater than ₹0.00.");
              return;
            }
            if (parsedAmount > remainingSupplierRefund + 0.001) {
              setSettlementError(
                `Refund amount cannot exceed pending supplier credit balance (₹${remainingSupplierRefund.toLocaleString("en-IN", { minimumFractionDigits: 2 })}).`
              );
              return;
            }
            setSettlementError(null);
            setSubmittingSettlement(true);
            try {
              const res = await fetch(`/api/purchase-returns/${purchaseReturn._id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "record_settlement",
                  amount: Math.round(parsedAmount * 100) / 100,
                  method: settlementMethod,
                  date: settlementDate || undefined,
                  reference: settlementReference.trim() || undefined,
                  notes: settlementNotes.trim() || undefined,
                  idempotencyKey: settlementIdempotencyKey || undefined,
                }),
              });
              const json = await res.json();
              if (!res.ok || !json.success) {
                throw new Error(json.error || "Failed to record supplier refund");
              }
              toast.success("Supplier refund recorded successfully");
              setSettlementDialogOpen(false);
              setRefreshTrigger((t) => t + 1);
            } catch (err: any) {
              setSettlementError(err?.message || "Failed to record supplier refund");
            } finally {
              setSubmittingSettlement(false);
            }
          };

          return (
            <>
              <Card className="border-slate-200">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">Purchase Return Settlement</h3>
                    <p className="text-xs text-slate-500">
                      Stage 1: Return Approval → Stage 2: Payable & Credit Adjustment → Stage 3: Supplier Cash/Bank Refund
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={statusVariant}>{settlementStatus.replace(/_/g, " ")}</Badge>
                    {purchaseReturn.status === "APPROVED" && remainingSupplierRefund > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        className="bg-emerald-700 hover:bg-emerald-800 text-white"
                        onClick={openSettlementModal}
                      >
                        Record Supplier Refund
                      </Button>
                    )}
                  </div>
                </div>
                <CardContent className="p-4 space-y-4">
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 font-medium">Approved Return</p>
                      <p className="text-base font-bold text-slate-900 mt-1">
                        ₹{approvedTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 font-medium">Payable Adjusted</p>
                      <p className="text-base font-bold text-slate-900 mt-1">
                        ₹{payableAdjusted.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 font-medium">Credit / Advance</p>
                      <p className="text-base font-bold text-slate-900 mt-1">
                        ₹{advanceCredited.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-emerald-700 font-medium">Refund Received</p>
                      <p className="text-base font-bold text-emerald-800 mt-1">
                        ₹{alreadyRefunded.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 col-span-2 lg:col-span-1">
                      <p className="text-[11px] uppercase tracking-wide text-amber-700 font-medium">Remaining Refund</p>
                      <p className="text-base font-bold text-amber-800 mt-1">
                        ₹{remainingSupplierRefund.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
                      Supplier Refund History
                    </h4>
                    {history.length === 0 ? (
                      <p className="text-sm text-slate-500 py-3 px-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50">
                        {purchaseReturn.status === "APPROVED" && remainingSupplierRefund === 0 && payableAdjusted > 0
                          ? "Full return amount was adjusted against supplier payable. No cash/bank refund pending."
                          : "No supplier cash or bank refund receipts recorded yet."}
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
                open={settlementDialogOpen}
                onOpenChange={(open) => {
                  if (!submittingSettlement) setSettlementDialogOpen(open);
                }}
                title="Record Supplier Refund"
                description={`Record cash or bank refund received from supplier for ${purchaseReturn.returnNumber}`}
                maxWidth="md"
              >
                <form onSubmit={handleRecordSettlement} className="space-y-4">
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex justify-between">
                    <span>Pending Supplier Refund Balance:</span>
                    <span className="font-bold">
                      ₹{remainingSupplierRefund.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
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
                        max={remainingSupplierRefund}
                        value={settlementAmount}
                        onChange={(e) => setSettlementAmount(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Received Method *
                      </label>
                      <select
                        value={settlementMethod}
                        onChange={(e) =>
                          setSettlementMethod(e.target.value as "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE")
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
                        value={settlementDate}
                        onChange={(e) => setSettlementDate(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Reference Number
                      </label>
                      <Input
                        type="text"
                        placeholder="UTR / Cheque No / Receipt Ref"
                        value={settlementReference}
                        onChange={(e) => setSettlementReference(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                    <textarea
                      rows={2}
                      placeholder="Optional receipt notes..."
                      value={settlementNotes}
                      onChange={(e) => setSettlementNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  {settlementError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {settlementError}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submittingSettlement}
                      onClick={() => setSettlementDialogOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={submittingSettlement}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white"
                    >
                      {submittingSettlement ? "Recording..." : "Confirm Refund"}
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
              Returned Items ({purchaseReturn.items.length})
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
                    <TableHead className="text-right">Purchased Qty</TableHead>
                    <TableHead className="text-right">Returned Qty</TableHead>
                    <TableHead className="text-right">Unit Price</TableHead>
                    <TableHead className="text-right">Tax</TableHead>
                    <TableHead className="text-right">Line Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchaseReturn.items.map((item, idx) => (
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
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 rounded border border-slate-200">
                            {item.condition}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-purple-50 text-purple-800 rounded border border-purple-200">
                            {item.reason}
                          </span>
                        </div>
                        {item.remarks && (
                          <p className="text-[11px] text-slate-500 italic mt-1">&ldquo;{item.remarks}&rdquo;</p>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-slate-600">
                        {item.originalPurchasedQty} {item.productSnapshot.primaryUnit}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-purple-700">
                        {item.returnQty} {item.productSnapshot.primaryUnit}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-slate-700">
                        ₹{item.unitPurchasePrice.toFixed(2)}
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
                <span className="font-semibold text-slate-900">{purchaseReturn.createdByName}</span>
                <span className="text-slate-400 block text-[11px] mt-0.5">
                  {new Date(purchaseReturn.createdAt).toLocaleString("en-IN")}
                </span>
              </div>

              {purchaseReturn.approvedByName && (
                <div className="p-3 bg-emerald-50 rounded border border-emerald-200">
                  <span className="text-emerald-700 font-semibold block">Approved By:</span>
                  <span className="font-semibold text-slate-900">{purchaseReturn.approvedByName}</span>
                  <span className="text-slate-500 block text-[11px] mt-0.5">
                    {purchaseReturn.approvedAt && new Date(purchaseReturn.approvedAt).toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              {purchaseReturn.rejectedByName && (
                <div className="p-3 bg-rose-50 rounded border border-rose-200">
                  <span className="text-rose-700 font-semibold block">Rejected By:</span>
                  <span className="font-semibold text-slate-900">{purchaseReturn.rejectedByName}</span>
                  <span className="text-slate-500 block text-[11px] mt-0.5">
                    {purchaseReturn.rejectedAt && new Date(purchaseReturn.rejectedAt).toLocaleString("en-IN")}
                  </span>
                  {purchaseReturn.rejectionReason && (
                    <p className="text-rose-800 text-[11px] mt-1 italic">
                      Reason: {purchaseReturn.rejectionReason}
                    </p>
                  )}
                </div>
              )}

              {purchaseReturn.cancelledByName && (
                <div className="p-3 bg-slate-100 rounded border border-slate-300">
                  <span className="text-slate-700 font-semibold block">Cancelled By:</span>
                  <span className="font-semibold text-slate-900">{purchaseReturn.cancelledByName}</span>
                  <span className="text-slate-500 block text-[11px] mt-0.5">
                    {purchaseReturn.cancelledAt && new Date(purchaseReturn.cancelledAt).toLocaleString("en-IN")}
                  </span>
                  {purchaseReturn.cancellationReason && (
                    <p className="text-slate-800 text-[11px] mt-1 italic">
                      Reason: {purchaseReturn.cancellationReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Timeline entries */}
            {purchaseReturn.statusHistory && purchaseReturn.statusHistory.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-slate-600 mb-2">History Log</h4>
                <div className="space-y-2">
                  {purchaseReturn.statusHistory.map((entry, index) => (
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
          returnType="PURCHASE"
          returnNumber={purchaseReturn.returnNumber}
          onClose={() => setActionDialog({ open: false, action: null })}
          onConfirm={handleConfirmAction}
        />
      </div>
  );
}

