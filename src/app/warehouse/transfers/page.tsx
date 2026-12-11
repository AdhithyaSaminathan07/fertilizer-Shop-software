"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  Plus,
  RefreshCw,
  CheckCircle2,
  Truck,
  PackageCheck,
  XCircle,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

export default function WarehouseTransfersPage() {
  const toast = useToast();
  const [transfers, setTransfers] = React.useState<any[]>([]);
  const [locations, setLocations] = React.useState<any[]>([]);
  const [sourceStockItems, setSourceStockItems] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Create Transfer Modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [sourceLocationId, setSourceLocationId] = React.useState("");
  const [destLocationId, setDestLocationId] = React.useState("");
  const [selectedStockKey, setSelectedStockKey] = React.useState("");
  const [requestedQty, setRequestedQty] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // Receive Transfer Modal
  const [receivingTransfer, setReceivingTransfer] = React.useState<any>(null);
  const [receiveLines, setReceiveLines] = React.useState<
    Record<string, { receivedQty: string; discrepancyType: string; discrepancyNotes: string }>
  >({});

  // Resolve Discrepancy Modal
  const [resolvingTransfer, setResolvingTransfer] = React.useState<any>(null);
  const [resolutionNotes, setResolutionNotes] = React.useState("");
  const [writeOffShortage, setWriteOffShortage] = React.useState(true);

  React.useEffect(() => {
    fetch("/api/warehouse/locations?status=ACTIVE", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data?.locations) setLocations(j.data.locations);
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    let ignore = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== "ALL") params.set("status", statusFilter);

    fetch(`/api/warehouse/transfers?${params.toString()}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!ignore && j?.data?.transfers) setTransfers(j.data.transfers);
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [statusFilter, refreshKey]);

  React.useEffect(() => {
    if (!sourceLocationId) {
      setSourceStockItems([]);
      return;
    }
    fetch(`/api/warehouse/stock?locationId=${sourceLocationId}&includeRetail=true`, {
      credentials: "same-origin",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data?.items) {
          setSourceStockItems(j.data.items.filter((i: any) => i.availableQuantity > 0));
        }
      })
      .catch(() => {});
  }, [sourceLocationId]);

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const stockItem = sourceStockItems.find((i) => i.id === selectedStockKey);
    if (!stockItem) {
      toast.error("Please select a product batch from the source location.");
      return;
    }
    const qty = parseFloat(requestedQty);
    if (isNaN(qty) || qty <= 0) {
      toast.error("Requested quantity must be greater than 0.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/warehouse/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          sourceLocationId,
          destinationLocationId: destLocationId,
          notes: notes.trim() || undefined,
          items: [
            {
              productId: stockItem.productId,
              batchId: stockItem.batchId,
              requestedQty: qty,
            },
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to create transfer");

      toast.success(`Transfer ${json.data?.transfer?.transferNumber} created.`);
      setCreateOpen(false);
      setRequestedQty("");
      setSelectedStockKey("");
      setNotes("");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create transfer");
    } finally {
      setSubmitting(false);
    }
  };

  const runTransferAction = async (
    transferId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    try {
      const res = await fetch(`/api/warehouse/transfers/${transferId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Action failed");
      toast.success(successMsg);
      setRefreshKey((k) => k + 1);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
      return false;
    }
  };

  const openReceiveModal = (trf: any) => {
    const initial: Record<string, { receivedQty: string; discrepancyType: string; discrepancyNotes: string }> = {};
    for (const it of trf.items) {
      const pending = Math.max(0, Number((it.dispatchedQty - it.receivedQty).toFixed(2)));
      initial[it.batchId] = {
        receivedQty: String(pending),
        discrepancyType: "NONE",
        discrepancyNotes: "",
      };
    }
    setReceiveLines(initial);
    setReceivingTransfer(trf);
  };

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingTransfer || submitting) return;
    setSubmitting(true);
    const items = receivingTransfer.items.map((it: any) => {
      const entry = receiveLines[it.batchId] || { receivedQty: "0", discrepancyType: "NONE", discrepancyNotes: "" };
      return {
        batchId: it.batchId,
        receivedQty: parseFloat(entry.receivedQty) || 0,
        discrepancyType: entry.discrepancyType as any,
        discrepancyNotes: entry.discrepancyNotes.trim() || undefined,
      };
    });
    const ok = await runTransferAction(
      receivingTransfer._id,
      {
        action: "receive",
        idempotencyKey: `rcv-${receivingTransfer._id}-${Date.now()}`,
        items,
      },
      `Receipt confirmed for ${receivingTransfer.transferNumber}.`
    );
    setSubmitting(false);
    if (ok) setReceivingTransfer(null);
  };

  const handleResolveDiscrepancy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTransfer || submitting) return;
    const unresolvedItem = resolvingTransfer.items.find((i: any) => !i.discrepancyResolved);
    if (!unresolvedItem) return;
    setSubmitting(true);
    const ok = await runTransferAction(
      resolvingTransfer._id,
      {
        action: "resolve_discrepancy",
        batchId: unresolvedItem.batchId,
        resolutionNotes,
        writeOffShortage,
      },
      `Discrepancy resolved for ${resolvingTransfer.transferNumber}.`
    );
    setSubmitting(false);
    if (ok) {
      setResolvingTransfer(null);
      setResolutionNotes("");
    }
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "RECEIVED":
        return <Badge variant="success" size="sm">Received</Badge>;
      case "DISPATCHED":
        return <Badge variant="info" size="sm">In Transit</Badge>;
      case "PARTIALLY_RECEIVED":
        return <Badge variant="warning" size="sm">Partial / Discrepancy</Badge>;
      case "APPROVED":
        return <Badge variant="agri" size="sm">Approved</Badge>;
      case "CANCELLED":
        return <Badge variant="danger" size="sm">Cancelled</Badge>;
      default:
        return <Badge variant="neutral" size="sm">Draft</Badge>;
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ArrowLeftRight className="h-6 w-6 text-[#176B3A] shrink-0" />
          <span>Stock Transfers</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="APPROVED">Approved</option>
            <option value="DISPATCHED">In Transit</option>
            <option value="PARTIALLY_RECEIVED">Partial / Discrepancy</option>
            <option value="RECEIVED">Received</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Plus className="h-4 w-4" />
            New Transfer
          </Button>
        </div>
      </div>

      {/* Transfers List */}
      <div className="space-y-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)
        ) : transfers.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No stock transfers found. Create a transfer to move stock between warehouses or to the retail shop.
          </div>
        ) : (
          transfers.map((trf) => {
            const hasUnresolved = trf.items?.some((i: any) => !i.discrepancyResolved);
            return (
              <div
                key={trf._id}
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {trf.transferNumber}
                      </span>
                      {statusBadge(trf.status)}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      <strong>{trf.sourceLocationSnapshot?.name}</strong> ({trf.sourceLocationSnapshot?.code}) &rarr;{" "}
                      <strong>{trf.destinationLocationSnapshot?.name}</strong> ({trf.destinationLocationSnapshot?.code})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {trf.status === "DRAFT" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          runTransferAction(
                            trf._id,
                            { action: "approve" },
                            `Transfer ${trf.transferNumber} approved.`
                          )
                        }
                        className="h-8 text-xs gap-1"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Approve
                      </Button>
                    )}
                    {(trf.status === "APPROVED" || trf.status === "DRAFT") && (
                      <Button
                        size="sm"
                        onClick={() =>
                          runTransferAction(
                            trf._id,
                            { action: "dispatch", idempotencyKey: `dsp-${trf._id}` },
                            `Transfer ${trf.transferNumber} dispatched into in-transit.`
                          )
                        }
                        className="h-8 text-xs gap-1 bg-sky-600 hover:bg-sky-700 text-white"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Dispatch
                      </Button>
                    )}
                    {(trf.status === "DISPATCHED" || trf.status === "PARTIALLY_RECEIVED") && (
                      <Button
                        size="sm"
                        onClick={() => openReceiveModal(trf)}
                        className="h-8 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Confirm Receipt
                      </Button>
                    )}
                    {hasUnresolved && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setResolutionNotes("");
                          setResolvingTransfer(trf);
                        }}
                        className="h-8 text-xs gap-1 border-amber-400 text-amber-800 hover:bg-amber-50"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Resolve Discrepancy
                      </Button>
                    )}
                    {(trf.status === "DRAFT" || trf.status === "APPROVED") && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          runTransferAction(
                            trf._id,
                            { action: "cancel", reason: "Cancelled by operator" },
                            `Transfer ${trf.transferNumber} cancelled.`
                          )
                        }
                        className="h-8 text-xs gap-1 text-rose-600 border-rose-200 hover:bg-rose-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>

                {/* Line Items */}
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/70 text-xs">
                  {trf.items?.map((it: any, idx: number) => (
                    <div key={idx} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900">{it.productSnapshot?.name}</span>{" "}
                        <span className="font-mono text-[11px] text-slate-500">
                          (Batch: {it.batchNumber})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        <span>Req: <strong>{it.requestedQty} {it.unit}</strong></span>
                        <span>Disp: <strong>{it.dispatchedQty} {it.unit}</strong></span>
                        <span>Rcvd: <strong className="text-emerald-700">{it.receivedQty} {it.unit}</strong></span>
                        {!it.discrepancyResolved && (
                          <Badge variant="danger" size="sm">
                            {it.discrepancyType}: {it.discrepancyQty} {it.unit}
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create Transfer Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(v) => {
          if (!v && !submitting) setCreateOpen(false);
        }}
        title="Create Stock Transfer"
        description="Move available batch stock between warehouses or to the retail shop."
        maxWidth="md"
      >
        <form onSubmit={handleCreateTransfer} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Source Location *
              </label>
              <select
                value={sourceLocationId}
                onChange={(e) => {
                  setSourceLocationId(e.target.value);
                  setSelectedStockKey("");
                }}
                required
                className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm bg-white"
              >
                <option value="">-- Select Source --</option>
                {locations.map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name} ({l.type})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Destination Location *
              </label>
              <select
                value={destLocationId}
                onChange={(e) => setDestLocationId(e.target.value)}
                required
                className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm bg-white"
              >
                <option value="">-- Select Destination --</option>
                {locations
                  .filter((l) => l._id !== sourceLocationId)
                  .map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} ({l.type})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Product &amp; Batch *
            </label>
            <select
              value={selectedStockKey}
              onChange={(e) => setSelectedStockKey(e.target.value)}
              disabled={!sourceLocationId}
              required
              className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm bg-white"
            >
              <option value="">
                {!sourceLocationId
                  ? "Select source location first..."
                  : sourceStockItems.length === 0
                  ? "No available stock at source location"
                  : "-- Select Product Batch --"}
              </option>
              {sourceStockItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.productName} | Batch {it.batchNumber} | Avail: {it.availableQuantity} {it.unit}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Requested Quantity *
            </label>
            <Input
              type="number"
              step="any"
              min="0.01"
              value={requestedQty}
              onChange={(e) => setRequestedQty(e.target.value)}
              placeholder="e.g. 20"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional vehicle or dispatch notes"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {submitting ? "Creating..." : "Create Transfer"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Confirm Receipt Dialog */}
      <Dialog
        open={Boolean(receivingTransfer)}
        onOpenChange={(v) => {
          if (!v && !submitting) setReceivingTransfer(null);
        }}
        title={`Confirm Receipt: ${receivingTransfer?.transferNumber || ""}`}
        description="Enter actual received quantities. Shortages, excesses, or damages are flagged for reconciliation."
        maxWidth="md"
      >
        {receivingTransfer && (
          <form onSubmit={handleConfirmReceive} className="space-y-3.5">
            {receivingTransfer.items.map((it: any) => {
              const entry = receiveLines[it.batchId] || {
                receivedQty: "0",
                discrepancyType: "NONE",
                discrepancyNotes: "",
              };
              return (
                <div key={it.batchId} className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2 text-xs">
                  <div className="font-semibold text-slate-900">
                    {it.productSnapshot?.name} (Batch: {it.batchNumber})
                  </div>
                  <div className="text-slate-600">
                    Dispatched: {it.dispatchedQty} {it.unit} | Already Received: {it.receivedQty} {it.unit}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Received Qty *</label>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        value={entry.receivedQty}
                        onChange={(e) =>
                          setReceiveLines((prev) => ({
                            ...prev,
                            [it.batchId]: { ...entry, receivedQty: e.target.value },
                          }))
                        }
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Discrepancy Type</label>
                      <select
                        value={entry.discrepancyType}
                        onChange={(e) =>
                          setReceiveLines((prev) => ({
                            ...prev,
                            [it.batchId]: { ...entry, discrepancyType: e.target.value },
                          }))
                        }
                        className="w-full h-10 rounded-md border border-slate-300 px-2 text-xs bg-white"
                      >
                        <option value="NONE">None / Auto-detect</option>
                        <option value="SHORTAGE">Shortage</option>
                        <option value="DAMAGED">Damaged in Transit</option>
                        <option value="EXCESS">Excess</option>
                      </select>
                    </div>
                  </div>
                  <Input
                    value={entry.discrepancyNotes}
                    onChange={(e) =>
                      setReceiveLines((prev) => ({
                        ...prev,
                        [it.batchId]: { ...entry, discrepancyNotes: e.target.value },
                      }))
                    }
                    placeholder="Optional receipt / discrepancy notes"
                  />
                </div>
              );
            })}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button type="button" variant="outline" size="sm" onClick={() => setReceivingTransfer(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {submitting ? "Confirming..." : "Confirm Receipt"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Resolve Discrepancy Dialog */}
      <Dialog
        open={Boolean(resolvingTransfer)}
        onOpenChange={(v) => {
          if (!v && !submitting) setResolvingTransfer(null);
        }}
        title={`Resolve Discrepancy: ${resolvingTransfer?.transferNumber || ""}`}
        maxWidth="sm"
      >
        {resolvingTransfer && (
          <form onSubmit={handleResolveDiscrepancy} className="space-y-3.5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={writeOffShortage}
                onChange={(e) => setWriteOffShortage(e.target.checked)}
                className="h-4 w-4 text-emerald-600 rounded"
              />
              <span>Write off unreceived transit shortage (unchecked = return to source available)</span>
            </label>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Resolution Notes *</label>
              <textarea
                rows={3}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 p-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button type="button" variant="outline" size="sm" onClick={() => setResolvingTransfer(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {submitting ? "Resolving..." : "Resolve & Complete"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}

