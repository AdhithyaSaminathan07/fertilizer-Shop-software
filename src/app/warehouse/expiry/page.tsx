"use client";

import * as React from "react";
import { ClockAlert, Search, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

export default function WarehouseExpiryPage() {
  const [locations, setLocations] = React.useState<any[]>([]);
  const [items, setItems] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [locationId, setLocationId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [expiryBucket, setExpiryBucket] = React.useState("ALL");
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
    params.set("includeRetail", "true");
    if (locationId) params.set("locationId", locationId);
    if (search.trim()) params.set("search", search.trim());
    if (expiryBucket !== "ALL") params.set("expiryBucket", expiryBucket);

    fetch(`/api/warehouse/stock?${params.toString()}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!ignore && j?.data?.items) {
          setItems(j.data.items);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [locationId, search, expiryBucket, refreshKey]);

  const statusBadge = (status: string, days: number | null) => {
    if (status === "EXPIRED") return <Badge variant="danger" size="sm">Expired ({Math.abs(days || 0)}d ago)</Badge>;
    if (status === "EXPIRING_7D") return <Badge variant="danger" size="sm">≤ 7 Days ({days}d)</Badge>;
    if (status === "EXPIRING_30D") return <Badge variant="warning" size="sm">{days}d left</Badge>;
    if (status === "EXPIRING_60D") return <Badge variant="info" size="sm">{days}d left</Badge>;
    if (status === "NO_EXPIRY") return <Badge variant="neutral" size="sm">No Expiry</Badge>;
    return <Badge variant="success" size="sm">{days}d left</Badge>;
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ClockAlert className="h-6 w-6 text-rose-600 shrink-0" />
          <span>Batches &amp; Expiry</span>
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

      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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

        <div className="relative">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product or batch #..."
            className="pl-9 h-9 text-xs"
          />
        </div>

        <select
          value={expiryBucket}
          onChange={(e) => setExpiryBucket(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
        >
          <option value="ALL">All Expiry Windows</option>
          <option value="EXPIRED">Expired Only</option>
          <option value="EXPIRING_7D">Expiring ≤ 7 Days</option>
          <option value="EXPIRING_30D">Expiring 8–30 Days</option>
          <option value="EXPIRING_60D">Expiring 31–60 Days</option>
          <option value="VALID">Valid (&gt; 60 Days)</option>
          <option value="NO_EXPIRY">No Expiry Date</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase">
              <tr>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Product &amp; Batch</th>
                <th className="py-3 px-4 text-right">Batch Qty</th>
                <th className="py-3 px-4">Expiry Date</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="p-4"><Skeleton className="h-20 w-full" /></td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={5} className="py-10 text-center text-slate-500">No batches found.</td></tr>
              ) : (
                items.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-800">{b.locationName}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{b.productName}</div>
                      <div className="font-mono text-[11px] text-slate-500">Batch: {b.batchNumber}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-slate-900">
                      {b.availableQuantity} {b.unit}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("en-IN") : "—"}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {statusBadge(b.expiryStatus, b.daysRemaining)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            <div className="p-3 space-y-3"><Skeleton className="h-20 w-full" /></div>
          ) : items.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500">No batches found.</div>
          ) : (
            items.map((b) => (
              <div key={b.id} className="p-3.5 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{b.productName}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {b.locationName} &bull; Batch: {b.batchNumber}
                    </div>
                  </div>
                  {statusBadge(b.expiryStatus, b.daysRemaining)}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1">
                  <span>Qty: <strong>{b.availableQuantity} {b.unit}</strong></span>
                  <span>Exp: {b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("en-IN") : "—"}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

