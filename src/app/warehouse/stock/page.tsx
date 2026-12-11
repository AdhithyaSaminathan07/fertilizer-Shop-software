"use client";

import * as React from "react";
import { Package, Search, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

export default function WarehouseStockPage() {
  const [locations, setLocations] = React.useState<any[]>([]);
  const [categories, setCategories] = React.useState<any[]>([]);
  const [items, setItems] = React.useState<any[]>([]);
  const [valuationByUnit, setValuationByUnit] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [locationId, setLocationId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [batchNumber, setBatchNumber] = React.useState("");
  const [expiryBucket, setExpiryBucket] = React.useState("ALL");
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    Promise.all([
      fetch("/api/warehouse/locations?type=WAREHOUSE&status=ACTIVE", { credentials: "same-origin" }),
      fetch("/api/categories?status=ACTIVE", { credentials: "same-origin" }),
    ])
      .then(async ([lRes, cRes]) => {
        if (lRes.ok) {
          const lj = await lRes.json();
          setLocations(lj?.data?.locations || []);
        }
        if (cRes.ok) {
          const cj = await cRes.json();
          setCategories(cj?.data?.categories || []);
        }
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    let ignore = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (locationId) params.set("locationId", locationId);
    if (search.trim()) params.set("search", search.trim());
    if (categoryId) params.set("categoryId", categoryId);
    if (batchNumber.trim()) params.set("batchNumber", batchNumber.trim());
    if (expiryBucket !== "ALL") params.set("expiryBucket", expiryBucket);

    fetch(`/api/warehouse/stock?${params.toString()}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!ignore && j?.data) {
          setItems(j.data.items || []);
          setValuationByUnit(j.data.valuationByUnit || []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [locationId, search, categoryId, batchNumber, expiryBucket, refreshKey]);

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Package className="h-6 w-6 text-[#176B3A] shrink-0" />
          <span>Warehouse Stock</span>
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

      {/* Unit-separated totals */}
      {!loading && valuationByUnit.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {valuationByUnit.map((u) => (
            <div
              key={u.unit}
              className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs shadow-xs"
            >
              <span className="font-bold text-slate-900">
                {u.available.toLocaleString()} {u.unit}
              </span>
              {u.inTransit > 0 && (
                <span className="text-sky-700 ml-1.5 font-medium">
                  (+{u.inTransit} in transit)
                </span>
              )}
              <span className="text-emerald-700 ml-2 font-semibold">
                ₹{u.valuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <select
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
        >
          <option value="">All Physical Warehouses</option>
          {locations.map((l) => (
            <option key={l._id} value={l._id}>
              {l.name} ({l.code})
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Product name, brand, SKU..."
            className="pl-9 h-9 text-xs"
          />
        </div>

        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>

        <Input
          value={batchNumber}
          onChange={(e) => setBatchNumber(e.target.value)}
          placeholder="Filter by Batch #..."
          className="h-9 text-xs font-mono uppercase"
        />

        <select
          value={expiryBucket}
          onChange={(e) => setExpiryBucket(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white text-slate-700"
        >
          <option value="ALL">All Expiry Statuses</option>
          <option value="EXPIRED">Expired</option>
          <option value="EXPIRING_7D">Expiring ≤ 7 Days</option>
          <option value="EXPIRING_30D">Expiring 8–30 Days</option>
          <option value="VALID">Valid (&gt; 60 Days)</option>
          <option value="NO_EXPIRY">No Expiry</option>
        </select>
      </div>

      {/* Desktop Table & Mobile Cards */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase">
              <tr>
                <th className="py-3 px-4">Warehouse</th>
                <th className="py-3 px-4">Product &amp; SKU</th>
                <th className="py-3 px-4">Batch &amp; Expiry</th>
                <th className="py-3 px-4 text-right">Available</th>
                <th className="py-3 px-4 text-right">In Transit</th>
                <th className="py-3 px-4 text-right">Unit Cost</th>
                <th className="py-3 px-4 text-right">Valuation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-4"><Skeleton className="h-20 w-full" /></td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No warehouse stock balances found matching the selected filters.
                  </td>
                </tr>
              ) : (
                items.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{it.locationName}</div>
                      <div className="font-mono text-[10px] text-slate-400">{it.locationCode}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{it.productName}</div>
                      <div className="text-[11px] text-slate-500">
                        {it.brand} &bull; {it.categoryName} &bull; {it.sku}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-800">{it.batchNumber}</div>
                      {it.expiryDate && (
                        <div className="text-[11px] text-slate-500">
                          Exp: {new Date(it.expiryDate).toLocaleDateString("en-IN")}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                      {it.availableQuantity.toLocaleString()} {it.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-sky-700 tabular-nums">
                      {it.inTransitQuantity > 0 ? `${it.inTransitQuantity} ${it.unit}` : "—"}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-700 tabular-nums">
                      ₹{it.unitCost.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-700 tabular-nums">
                      ₹{it.valuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            <div className="p-3 space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-lg" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500">
              No warehouse stock balances found.
            </div>
          ) : (
            items.map((it) => (
              <div key={it.id} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{it.productName}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {it.locationName} ({it.locationCode}) &bull; Batch: {it.batchNumber}
                    </div>
                  </div>
                  <Badge variant="agri" size="sm">
                    {it.availableQuantity} {it.unit}
                  </Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2">
                  <div>
                    <span className="block text-[10px] text-slate-500">In Transit</span>
                    <span className="font-semibold text-sky-700">
                      {it.inTransitQuantity > 0 ? `${it.inTransitQuantity} ${it.unit}` : "0"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-500">Unit Cost</span>
                    <span className="font-semibold text-slate-800">₹{it.unitCost.toFixed(2)}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-500">Valuation</span>
                    <span className="font-bold text-emerald-700">
                      ₹{it.valuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

