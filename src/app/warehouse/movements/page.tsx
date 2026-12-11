"use client";

import * as React from "react";
import { History, RefreshCw, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export default function WarehouseMovementsPage() {
  const [locations, setLocations] = React.useState<any[]>([]);
  const [movements, setMovements] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [locationId, setLocationId] = React.useState("");
  const [movementType, setMovementType] = React.useState("ALL");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);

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
    if (locationId) params.set("locationId", locationId);
    if (movementType !== "ALL") params.set("movementType", movementType);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);

    fetch(`/api/warehouse/movements?${params.toString()}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!ignore && j?.data?.movements) setMovements(j.data.movements);
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [locationId, movementType, startDate, endDate, refreshKey]);

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <History className="h-6 w-6 text-[#176B3A] shrink-0" />
          <span>Movement History</span>
        </h1>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={loading}
          className="gap-1.5 w-full sm:w-auto justify-center"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <select
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
        >
          <option value="">All Locations</option>
          {locations.map((l) => (
            <option key={l._id} value={l._id}>
              {l.name} ({l.type})
            </option>
          ))}
        </select>

        <select
          value={movementType}
          onChange={(e) => setMovementType(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
        >
          <option value="ALL">All Movement Types</option>
          <option value="PURCHASE_INWARD">Goods Inward</option>
          <option value="TRANSFER_DISPATCH">Transfer Dispatch</option>
          <option value="TRANSFER_RECEIPT">Transfer Receipt</option>
          <option value="TRANSFER_DISCREPANCY">Transfer Discrepancy</option>
          <option value="SALE">Sales</option>
          <option value="SALE_CANCELLATION">Sale Cancellation</option>
          <option value="SALES_RETURN">Sales Returns</option>
          <option value="PURCHASE_RETURN">Purchase Returns</option>
          <option value="DAMAGED_GOODS">Damaged Goods</option>
          <option value="OPENING_STOCK">Opening Stock</option>
          <option value="PHYSICAL_CORRECTION">Stock Audit / Correction</option>
        </select>

        <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-xs" />
        <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 text-xs" />
      </div>

      {/* Desktop Table & Mobile Cards */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Product &amp; Batch</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Route (Source &rarr; Dest)</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4">Reference &amp; Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="p-4"><Skeleton className="h-20 w-full" /></td></tr>
              ) : movements.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-slate-500">No stock movements found.</td></tr>
              ) : (
                movements.map((m) => {
                  const isIn = m.direction === "IN";
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {new Date(m.date).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{m.productName}</div>
                        {m.batchNumber && (
                          <div className="font-mono text-[11px] text-slate-500">Batch: {m.batchNumber}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            isIn ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {isIn ? <ArrowDownRight className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                          {String(m.movementType).replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {m.sourceLocationName || "—"} &rarr; {m.destinationLocationName || "—"}
                      </td>
                      <td className={`py-3 px-4 text-right font-bold tabular-nums ${isIn ? "text-emerald-700" : "text-rose-600"}`}>
                        {isIn ? `+${m.quantity}` : `-${m.quantity}`} {m.unit}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-800">{m.reference}</div>
                        <div className="text-[11px] text-slate-400">{m.actorName}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            <div className="p-3 space-y-3"><Skeleton className="h-20 w-full" /></div>
          ) : movements.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500">No stock movements found.</div>
          ) : (
            movements.map((m) => {
              const isIn = m.direction === "IN";
              return (
                <div key={m.id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{m.productName}</div>
                      <div className="text-[11px] text-slate-500">
                        {String(m.movementType).replace(/_/g, " ")} &bull; {m.reference}
                      </div>
                    </div>
                    <span className={`font-bold shrink-0 ${isIn ? "text-emerald-700" : "text-rose-600"}`}>
                      {isIn ? `+${m.quantity}` : `-${m.quantity}`} {m.unit}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {m.sourceLocationName || "—"} &rarr; {m.destinationLocationName || "—"}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

