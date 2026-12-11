"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Pencil,
  Power,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import type {
  IRentalEquipment,
  RentalEquipmentAvailability,
  RentalEquipmentStatus,
} from "@/types/rental";

interface EquipmentFormState {
  name: string;
  code: string;
  dailyRate: string;
  status: RentalEquipmentStatus;
  notes: string;
}

const EMPTY_FORM: EquipmentFormState = {
  name: "",
  code: "",
  dailyRate: "",
  status: "ACTIVE",
  notes: "",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function getAvailabilityBadge(
  status: RentalEquipmentStatus,
  availability: RentalEquipmentAvailability
) {
  if (availability === "RENTED") {
    return (
      <Badge className="bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-50">
        Rented Out
      </Badge>
    );
  }
  if (availability === "DAMAGED") {
    return (
      <Badge className="bg-red-50 text-red-700 border border-red-200 hover:bg-red-50">
        Damaged
      </Badge>
    );
  }
  if (status === "INACTIVE") {
    return (
      <Badge className="bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-100">
        Unavailable
      </Badge>
    );
  }
  return (
    <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50">
      Available
    </Badge>
  );
}

export function RentalEquipmentManager() {
  const toast = useToast();
  const [equipment, setEquipment] = useState<IRentalEquipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<IRentalEquipment | null>(null);
  const [form, setForm] = useState<EquipmentFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchEquipment = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/rental-equipment", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load rental equipment");
      }
      setEquipment(json.data?.equipment || []);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to load rental equipment",
        "Error"
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchEquipment();
  }, [fetchEquipment]);

  const openAddDialog = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (item: IRentalEquipment) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      code: item.code || "",
      dailyRate: String(item.dailyRate),
      status: item.status,
      notes: item.notes || "",
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = form.name.trim();
    const parsedRate = Number(form.dailyRate);

    if (!trimmedName) {
      setFormError("Equipment name is required.");
      return;
    }
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setFormError("Rental rate per day must be greater than 0.");
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const targetId = editingItem ? editingItem._id || editingItem.id : null;
      const url = targetId
        ? `/api/rental-equipment/${targetId}`
        : "/api/rental-equipment";
      const method = targetId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          code: form.code.trim(),
          dailyRate: parsedRate,
          status: form.status,
          notes: form.notes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save equipment");
      }

      toast.success(
        `${trimmedName} has been saved.`,
        editingItem ? "Equipment updated" : "Equipment added"
      );
      setDialogOpen(false);
      await fetchEquipment();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to save equipment";
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (item: IRentalEquipment) => {
    const itemId = item._id || item.id;
    if (togglingId || !itemId) return;
    const nextStatus: RentalEquipmentStatus =
      item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";

    setTogglingId(itemId);
    try {
      const res = await fetch(`/api/rental-equipment/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update equipment status");
      }

      toast.success(
        nextStatus === "ACTIVE" && item.availability === "DAMAGED"
          ? `${item.name} is now active and marked available for rental.`
          : `${item.name} is now ${nextStatus.toLowerCase()}.`,
        nextStatus === "ACTIVE"
          ? "Equipment activated"
          : "Equipment deactivated"
      );
      await fetchEquipment();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to change equipment status",
        "Action blocked"
      );
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5 border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[#176B3A]" />
              Registered Rental Equipment
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Register sprayers, drones, or tools available for customer rental.
              Rental equipment is tracked separately from shop sale stock.
            </p>
          </div>
          <Button
            type="button"
            onClick={openAddDialog}
            className="bg-[#176B3A] hover:bg-[#12552e] text-white shrink-0 w-full sm:w-auto"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add Equipment
          </Button>
        </div>
      </Card>

      {loading ? (
        <Card className="p-4 space-y-3 border-slate-200 bg-white">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : equipment.length === 0 ? (
        <Card className="p-8 text-center border-slate-200 bg-white">
          <Wrench className="h-8 w-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-800">
            No rental equipment registered yet
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Add equipment such as battery sprayers or agri drones to start
            issuing rentals.
          </p>
          <Button
            type="button"
            onClick={openAddDialog}
            variant="outline"
            className="border-[#176B3A] text-[#176B3A] hover:bg-emerald-50"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Register First Equipment
          </Button>
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="hidden md:block overflow-hidden border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Equipment</th>
                    <th className="px-4 py-3 font-medium">Code</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Rate / Day
                    </th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Availability</th>
                    <th className="px-4 py-3 font-medium">Notes</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {equipment.map((item) => {
                    const itemId = item._id || item.id;
                    const isBusy = togglingId === itemId;
                    return (
                      <tr key={itemId} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {item.name}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {item.code || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900">
                          {formatCurrency(item.dailyRate)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            className={
                              item.status === "ACTIVE"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50"
                                : "bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-100"
                            }
                          >
                            {item.status === "ACTIVE" ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          {getAvailabilityBadge(item.status, item.availability)}
                        </td>
                        <td className="px-4 py-3 text-slate-500 max-w-[220px] truncate">
                          {item.notes || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditDialog(item)}
                            >
                              <Pencil className="h-3.5 w-3.5 mr-1" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={
                                isBusy || item.availability === "RENTED"
                              }
                              title={
                                item.availability === "RENTED"
                                  ? "Cannot deactivate while equipment is rented out"
                                  : undefined
                              }
                              onClick={() => handleToggleStatus(item)}
                              className={
                                item.status === "ACTIVE"
                                  ? "text-amber-700 border-amber-200 hover:bg-amber-50"
                                  : "text-[#176B3A] border-emerald-200 hover:bg-emerald-50"
                              }
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                              ) : (
                                <Power className="h-3.5 w-3.5 mr-1" />
                              )}
                              {item.status === "ACTIVE"
                                ? "Deactivate"
                                : item.availability === "DAMAGED"
                                  ? "Activate & Mark Good"
                                  : "Activate"}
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
            {equipment.map((item) => {
              const itemId = item._id || item.id;
              const isBusy = togglingId === itemId;
              return (
                <Card
                  key={itemId}
                  className="p-4 border-slate-200 bg-white space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.code ? `Code: ${item.code}` : "No code"} •{" "}
                        {formatCurrency(item.dailyRate)} / day
                      </p>
                    </div>
                    {getAvailabilityBadge(item.status, item.availability)}
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <Badge
                      className={
                        item.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-600 border border-slate-200"
                      }
                    >
                      {item.status === "ACTIVE" ? "Active" : "Inactive"}
                    </Badge>
                    {item.availability === "DAMAGED" && (
                      <span className="inline-flex items-center gap-1 text-red-600">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Needs repair before activation
                      </span>
                    )}
                  </div>

                  {item.notes && (
                    <p className="text-xs text-slate-600 bg-slate-50 rounded px-2.5 py-1.5">
                      {item.notes}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => openEditDialog(item)}
                    >
                      <Pencil className="h-3.5 w-3.5 mr-1" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy || item.availability === "RENTED"}
                      onClick={() => handleToggleStatus(item)}
                      className={
                        item.status === "ACTIVE"
                          ? "flex-1 text-amber-700 border-amber-200 hover:bg-amber-50"
                          : "flex-1 text-[#176B3A] border-emerald-200 hover:bg-emerald-50"
                      }
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                      )}
                      {item.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Add / Edit Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!submitting) setDialogOpen(open);
        }}
        title={editingItem ? "Edit Rental Equipment" : "Add Rental Equipment"}
        maxWidth="sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700">
              Equipment Name <span className="text-red-500">*</span>
            </label>
            <Input
              value={form.name}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, name: e.target.value }))
              }
              placeholder="e.g., Battery Sprayer, Agri Drone"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700">
                Equipment Code
              </label>
              <Input
                value={form.code}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, code: e.target.value }))
                }
                placeholder="Optional (e.g., SPR-01)"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700">
                Rental Rate / Day (₹) <span className="text-red-500">*</span>
              </label>
              <Input
                type="number"
                min="1"
                step="0.01"
                value={form.dailyRate}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, dailyRate: e.target.value }))
                }
                placeholder="e.g., 300"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700">Status</label>
            <select
              value={form.status}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  status: e.target.value as RentalEquipmentStatus,
                }))
              }
              className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
            {editingItem?.availability === "DAMAGED" &&
              form.status === "ACTIVE" && (
                <p className="text-xs text-emerald-700">
                  Activating will clear the Damaged flag and make this equipment
                  available for rental.
                </p>
              )}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder="Optional notes (capacity, accessories included, etc.)"
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[#176B3A] hover:bg-[#12552e] text-white"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              )}
              {editingItem ? "Save Changes" : "Add Equipment"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
