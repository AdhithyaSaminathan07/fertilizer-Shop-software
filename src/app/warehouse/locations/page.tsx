"use client";

import * as React from "react";
import {
  MapPin,
  Plus,
  Search,
  RefreshCw,
  Edit3,
  Power,
  Building2,
  Store,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

export default function WarehouseLocationsPage() {
  const toast = useToast();
  const [locations, setLocations] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<"ALL" | "WAREHOUSE" | "RETAIL">("ALL");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [refreshKey, setRefreshKey] = React.useState(0);

  // Migration preview & owner allocation dialog
  const [migrationPreview, setMigrationPreview] = React.useState<any>(null);
  const [allocDialogOpen, setAllocDialogOpen] = React.useState(false);
  const [allocRows, setAllocRows] = React.useState<
    Array<{ batchId: string; productName: string; batchNumber: string; maxQty: number; unit: string; targetLocationId: string; quantity: string }>
  >([]);
  const [allocating, setAllocating] = React.useState(false);

  // Add / Edit Location Dialog
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingLoc, setEditingLoc] = React.useState<any>(null);
  const [formName, setFormName] = React.useState("");
  const [formCode, setFormCode] = React.useState("");
  const [formType, setFormType] = React.useState<"WAREHOUSE" | "RETAIL">("WAREHOUSE");
  const [formAddress, setFormAddress] = React.useState("");
  const [formContactPerson, setFormContactPerson] = React.useState("");
  const [formContactNumber, setFormContactNumber] = React.useState("");
  const [formCapacity, setFormCapacity] = React.useState("");
  const [formCapacityUnit, setFormCapacityUnit] = React.useState("BAGS");
  const [formNotes, setFormNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let ignore = false;
    setLoading(true);
    const params = new URLSearchParams();
    params.set("type", typeFilter);
    params.set("status", statusFilter);
    if (search.trim()) params.set("search", search.trim());

    Promise.all([
      fetch(`/api/warehouse/locations?${params.toString()}`, { credentials: "same-origin" }),
      fetch("/api/warehouse/migration", { credentials: "same-origin" }),
    ])
      .then(async ([locRes, migRes]) => {
        if (ignore) return;
        if (locRes.ok) {
          const lj = await locRes.json();
          setLocations(lj?.data?.locations || []);
        }
        if (migRes.ok) {
          const mj = await migRes.json();
          setMigrationPreview(mj?.data || null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [search, typeFilter, statusFilter, refreshKey]);

  const openCreate = () => {
    setEditingLoc(null);
    setFormName("");
    setFormCode("");
    setFormType("WAREHOUSE");
    setFormAddress("");
    setFormContactPerson("");
    setFormContactNumber("");
    setFormCapacity("");
    setFormCapacityUnit("BAGS");
    setFormNotes("");
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (loc: any) => {
    setEditingLoc(loc);
    setFormName(loc.name || "");
    setFormCode(loc.code || "");
    setFormType(loc.type || "WAREHOUSE");
    setFormAddress(loc.address || "");
    setFormContactPerson(loc.contactPerson || "");
    setFormContactNumber(loc.contactNumber || "");
    setFormCapacity(loc.capacity !== undefined ? String(loc.capacity) : "");
    setFormCapacityUnit(loc.capacityUnit || "BAGS");
    setFormNotes(loc.notes || "");
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: formName.trim(),
        address: formAddress.trim() || undefined,
        contactPerson: formContactPerson.trim() || undefined,
        contactNumber: formContactNumber.trim() || undefined,
        capacity: formCapacity.trim() ? parseFloat(formCapacity) : undefined,
        capacityUnit: formCapacityUnit.trim() || undefined,
        notes: formNotes.trim() || undefined,
      };

      const url = editingLoc
        ? `/api/warehouse/locations/${editingLoc._id}`
        : "/api/warehouse/locations";
      const method = editingLoc ? "PATCH" : "POST";
      if (!editingLoc) {
        payload.code = formCode.trim().toUpperCase();
        payload.type = formType;
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || "Failed to save location");
      }

      toast.success(
        editingLoc ? `Updated location "${formName}".` : `Created location "${formName}".`
      );
      setDialogOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save location";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (loc: any) => {
    const nextStatus = loc.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      const res = await fetch(`/api/warehouse/locations/${loc._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || "Unable to update status");
      }
      toast.success(
        `Location "${loc.name}" ${nextStatus === "ACTIVE" ? "activated" : "deactivated"}.`
      );
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update status");
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <MapPin className="h-6 w-6 text-[#176B3A] shrink-0" />
          <span>Warehouse Locations</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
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
            onClick={openCreate}
            className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Plus className="h-4 w-4" />
            Add Location
          </Button>
        </div>
      </div>

      {/* Controlled Migration / Setup Notice */}
      {migrationPreview && (migrationPreview.requiresSetup || migrationPreview.requiresAllocationDecision) && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Multi-location setup &amp; stock allocation status
              </p>
              <p className="text-amber-800">
                {!migrationPreview.hasRetailLocation &&
                  "Retail Shop location (type RETAIL) is not yet configured. "}
                {migrationPreview.warehouseCount === 0 &&
                  "No physical Godown/Warehouse locations (type WAREHOUSE) created yet. "}
                {migrationPreview.unallocatedBatchCount > 0 &&
                  `${migrationPreview.unallocatedBatchCount} existing batch(es) have unallocated stock awaiting owner allocation. `}
                {migrationPreview.productBatchDiscrepancyCount > 0 &&
                  `${migrationPreview.productBatchDiscrepancyCount} product(s) have Product vs Batch quantity discrepancies.`}
              </p>
            </div>
          </div>
          {migrationPreview.unallocatedBatchCount > 0 && locations.filter((l) => l.status === "ACTIVE").length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="border-amber-300 bg-white text-amber-900 hover:bg-amber-100 shrink-0"
              onClick={() => {
                const activeLocs = locations.filter((l) => l.status === "ACTIVE");
                const defaultLocId = activeLocs[0]?._id || activeLocs[0]?.id || "";
                setAllocRows(
                  (migrationPreview.unallocatedBatches || []).map((b: any) => ({
                    batchId: b.batchId,
                    productName: b.productName,
                    batchNumber: b.batchNumber,
                    maxQty: b.unallocatedQuantity,
                    unit: b.primaryUnit,
                    targetLocationId: defaultLocId,
                    quantity: String(b.unallocatedQuantity),
                  }))
                );
                setAllocDialogOpen(true);
              }}
            >
              Review &amp; Allocate Stock
            </Button>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, code, contact..."
            className="pl-9 h-9 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
          >
            <option value="ALL">All Types</option>
            <option value="WAREHOUSE">Warehouses Only</option>
            <option value="RETAIL">Retail Shop Only</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
      </div>

      {/* Location Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full rounded-xl" />
          ))}
        </div>
      ) : locations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No warehouses found. Click <strong>Add Location</strong> to configure your physical warehouses (godowns).
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {locations.map((loc) => {
            const isRetail = loc.type === "RETAIL";
            return (
              <div
                key={loc._id}
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`p-2 rounded-lg shrink-0 ${
                          isRetail
                            ? "bg-sky-50 text-sky-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {isRetail ? <Store className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-slate-900 truncate">
                          {loc.name}
                        </h3>
                        <p className="font-mono text-[11px] text-slate-500">{loc.code}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      {isRetail && (
                        <Badge variant="neutral" size="sm">
                          System Managed
                        </Badge>
                      )}
                      <Badge variant={isRetail ? "info" : "agri"} size="sm">
                        {isRetail ? "RETAIL (Shop)" : loc.type}
                      </Badge>
                      <Badge variant={loc.status === "ACTIVE" ? "success" : "neutral"} size="sm">
                        {loc.status}
                      </Badge>
                    </div>
                  </div>

                  {loc.address && (
                    <p className="text-xs text-slate-600 line-clamp-2">{loc.address}</p>
                  )}

                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                    <div>
                      <span className="block text-[10px] text-slate-500">Products Stored</span>
                      <span className="font-bold text-slate-900">
                        {loc.stockSummary?.distinctProducts ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500">Available / Transit</span>
                      <span className="font-bold text-emerald-700">
                        {loc.stockSummary?.totalAvailable ?? 0}
                      </span>
                      {loc.stockSummary?.totalInTransit > 0 && (
                        <span className="text-[11px] text-sky-700">
                          {" "}
                          ({loc.stockSummary.totalInTransit} transit)
                        </span>
                      )}
                    </div>
                  </div>

                  {(loc.contactPerson || loc.contactNumber) && (
                    <p className="text-[11px] text-slate-500">
                      Contact: {loc.contactPerson || "—"} {loc.contactNumber ? `(${loc.contactNumber})` : ""}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(loc)}
                    className="h-8 text-xs gap-1"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  {!isRetail && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggleStatus(loc)}
                      className="h-8 text-xs gap-1"
                    >
                      <Power className="h-3.5 w-3.5" />
                      {loc.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Location Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(val) => {
          if (!val && !submitting) setDialogOpen(false);
        }}
        title={editingLoc ? `Edit Location: ${editingLoc.name}` : "Add Stock Location"}
        description="Configure a physical warehouse or the retail shop stock location."
        maxWidth="md"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          {formError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-md">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Location Name *
              </label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Godown 1 - Main Road"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unique Code *
              </label>
              <Input
                value={formCode}
                onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                placeholder="e.g. WH-01"
                disabled={Boolean(editingLoc)}
                className="font-mono uppercase"
                required
              />
            </div>
          </div>

          {!editingLoc && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Location Type:</span> Physical Warehouse (Godown)
              <span className="block text-[11px] text-slate-500 mt-0.5">
                Inventory (RETAIL) is automatically managed by the system from your Business Profile.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
            <Input
              value={formAddress}
              onChange={(e) => setFormAddress(e.target.value)}
              placeholder="Street, Town / Area"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Person
              </label>
              <Input
                value={formContactPerson}
                onChange={(e) => setFormContactPerson(e.target.value)}
                placeholder="In-charge name"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Number
              </label>
              <Input
                value={formContactNumber}
                onChange={(e) => setFormContactNumber(e.target.value)}
                placeholder="Phone number"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Capacity (Optional)
              </label>
              <Input
                type="number"
                min="0"
                step="any"
                value={formCapacity}
                onChange={(e) => setFormCapacity(e.target.value)}
                placeholder="e.g. 5000"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Capacity Unit
              </label>
              <Input
                value={formCapacityUnit}
                onChange={(e) => setFormCapacityUnit(e.target.value.toUpperCase())}
                placeholder="BAGS / MT / SQFT"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              className="w-full rounded-md border border-slate-300 p-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {submitting ? "Saving..." : editingLoc ? "Update Location" : "Create Location"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Owner Stock Allocation Preview & Confirmation Dialog */}
      <Dialog
        open={allocDialogOpen}
        onOpenChange={setAllocDialogOpen}
        title="Owner Stock Allocation Review"
        maxWidth="lg"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600">
            Existing stock is preserved until you explicitly assign each batch to Retail Shop or a Godown.
            You can split a batch across multiple locations before confirming.
          </p>

          {migrationPreview?.productBatchDiscrepancies?.length > 0 && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 space-y-1">
              <p className="font-semibold">Product vs Batch Discrepancies Detected:</p>
              {migrationPreview.productBatchDiscrepancies.map((d: any) => (
                <div key={d.productId} className="flex justify-between">
                  <span>{d.productName} ({d.sku})</span>
                  <span>
                    Product: {d.productCurrentStock} | Batches: {d.totalBatchQuantity} (Diff: {d.difference})
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
            {(migrationPreview?.unallocatedBatches || []).map((b: any) => (
              <div key={b.batchId} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {b.productName} — <span className="font-mono">{b.batchNumber}</span>
                  </span>
                  <Badge variant="warning" size="sm">
                    {b.allocationStatus}: {b.unallocatedQuantity} {b.primaryUnit} unallocated
                  </Badge>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap gap-3">
                  <span>Product Stock: {b.productCurrentStock}</span>
                  <span>Batch Qty: {b.batchQuantity}</span>
                  <span>Allocated: {b.allocatedQuantity}</span>
                  <span>In-Transit: {b.inTransitQuantity}</span>
                  {b.purchaseReferences?.length > 0 && (
                    <span>GRN/Purchase: {b.purchaseReferences.join(", ")}</span>
                  )}
                </div>
              </div>
            ))}

            <div className="pt-2 border-t border-slate-200 space-y-2">
              <p className="font-semibold text-slate-700">Allocation Assignments:</p>
              {allocRows.map((row, idx) => (
                <div key={`${row.batchId}-${idx}`} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-slate-200">
                  <div className="sm:col-span-4 truncate font-medium text-slate-800">
                    {row.productName} ({row.batchNumber})
                  </div>
                  <div className="sm:col-span-4">
                    <select
                      value={row.targetLocationId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAllocRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, targetLocationId: val } : r))
                        );
                      }}
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs"
                    >
                      {locations
                        .filter((l) => l.status === "ACTIVE")
                        .map((l) => (
                          <option key={l._id || l.id} value={l._id || l.id}>
                            {l.name} ({l.type === "RETAIL" ? "Retail Shop" : "Godown"})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      max={row.maxQty}
                      value={row.quantity}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAllocRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantity: val } : r))
                        );
                      }}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button
                      type="button"
                      className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      onClick={() =>
                        setAllocRows((prev) => {
                          const next = [...prev];
                          next.splice(idx + 1, 0, { ...row, quantity: "0" });
                          return next;
                        })
                      }
                    >
                      +Split
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button type="button" variant="outline" size="sm" onClick={() => setAllocDialogOpen(false)} disabled={allocating}>
              Close
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={allocating}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={async () => {
                const payloadAllocs = allocRows
                  .map((r) => ({
                    batchId: r.batchId,
                    targetLocationId: r.targetLocationId,
                    quantity: parseFloat(r.quantity) || 0,
                  }))
                  .filter((r) => r.quantity > 0);
                if (payloadAllocs.length === 0) {
                  toast.error("Enter a positive quantity for at least one allocation.");
                  return;
                }
                setAllocating(true);
                try {
                  const res = await fetch("/api/warehouse/migration", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "allocate_stock",
                      idempotencyKey: `alloc-${Date.now()}`,
                      allocations: payloadAllocs,
                    }),
                  });
                  const json = await res.json();
                  if (!res.ok || !json.success) {
                    throw new Error(json.error?.message || "Allocation failed");
                  }
                  toast.success("Stock allocated to locations successfully.");
                  setAllocDialogOpen(false);
                  setRefreshKey((k) => k + 1);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Allocation failed");
                } finally {
                  setAllocating(false);
                }
              }}
            >
              {allocating ? "Allocating..." : "Confirm Stock Allocation"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

