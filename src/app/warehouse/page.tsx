"use client";

import * as React from "react";
import Link from "next/link";
import {
  Boxes,
  MapPin,
  Package,
  PackageCheck,
  ArrowLeftRight,
  ClipboardCheck,
  ClockAlert,
  History,
  RefreshCw,
  AlertTriangle,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

export default function WarehouseDashboardPage() {
  const [loading, setLoading] = React.useState(true);
  const [locations, setLocations] = React.useState<any[]>([]);
  const [locationId, setLocationId] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [dashboard, setDashboard] = React.useState<any>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    fetch("/api/warehouse/locations?type=WAREHOUSE&status=ACTIVE", {
      credentials: "same-origin",
    })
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
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);

    fetch(`/api/warehouse/dashboard?${params.toString()}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!ignore && j?.data) setDashboard(j.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [locationId, startDate, endDate, refreshKey]);

  const kpis = dashboard?.kpis;

  return (
    <div className="space-y-5 min-w-0">
      {/* Header & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Boxes className="h-6 w-6 text-[#176B3A] shrink-0" />
          <span>Warehouse Dashboard</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-3 text-xs sm:text-sm bg-white text-slate-700"
          >
            <option value="">All Warehouses</option>
            {locations.map((l) => (
              <option key={l._id} value={l._id}>
                {l.name} ({l.code})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-2.5 text-xs bg-white text-slate-700"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-2.5 text-xs bg-white text-slate-700"
          />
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
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">
            Active Warehouses
          </span>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {loading ? <Skeleton className="h-7 w-12" /> : kpis?.activeWarehouses ?? 0}
          </div>
          <Link href="/warehouse/locations" className="text-[11px] text-emerald-700 hover:underline">
            Manage locations
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">
            Distinct Products
          </span>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {loading ? <Skeleton className="h-7 w-12" /> : kpis?.distinctProducts ?? 0}
          </div>
          <Link href="/warehouse/stock" className="text-[11px] text-emerald-700 hover:underline">
            View stock
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">
            Stock Valuation
          </span>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {loading ? (
              <Skeleton className="h-7 w-24" />
            ) : (
              `₹${(kpis?.totalValuation ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
            )}
          </div>
          <span className="text-[11px] text-slate-500">Available warehouse stock</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">
            Pending Inwards
          </span>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            {loading ? <Skeleton className="h-7 w-12" /> : kpis?.pendingInwardsCount ?? 0}
          </div>
          <Link href="/warehouse/inward" className="text-[11px] text-emerald-700 hover:underline">
            Record GRN
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs col-span-2 sm:col-span-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">
            Transfers (Dispatch / Transit)
          </span>
          <div className="text-lg font-bold text-slate-900 mt-1 flex items-center gap-2">
            <span>{kpis?.transfersAwaitingDispatch ?? 0}</span>
            <span className="text-xs font-normal text-slate-400">/</span>
            <span className="text-sky-700">{kpis?.transfersInTransit ?? 0} in transit</span>
          </div>
          <Link href="/warehouse/transfers" className="text-[11px] text-emerald-700 hover:underline">
            Open transfers
          </Link>
        </div>
      </div>

      {/* Unit-separated stock breakdown */}
      {!loading && kpis?.valuationByUnit && kpis.valuationByUnit.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-700 mr-1">Warehouse Stock by Unit:</span>
          {kpis.valuationByUnit.map((u: any) => (
            <span
              key={u.unit}
              className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-900 font-semibold border border-emerald-200"
            >
              {u.available.toLocaleString()} {u.unit}
              {u.inTransit > 0 ? ` (${u.inTransit} in transit)` : ""}
            </span>
          ))}
        </div>
      )}

      {/* Operational Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Warehouse-wise Summary */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-emerald-600" />
              Warehouse-wise Stock Summary
            </h2>
            <Link href="/warehouse/locations" className="text-xs font-semibold text-emerald-700 hover:underline">
              Locations
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="p-4"><Skeleton className="h-20 w-full" /></div>
            ) : !dashboard?.warehouseSummary || dashboard.warehouseSummary.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                No active warehouses configured yet.{" "}
                <Link href="/warehouse/locations" className="text-emerald-700 font-semibold underline">
                  Set up locations
                </Link>
              </div>
            ) : (
              dashboard.warehouseSummary.map((w: any) => (
                <div key={w.locationId} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {w.name} <span className="font-mono text-slate-400">({w.code})</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-2">
                      <span>{w.distinctProducts} product(s)</span>
                      {w.stockByUnit.map((u: any) => (
                        <span key={u.unit} className="font-medium text-slate-700">
                          {u.qty} {u.unit}
                        </span>
                      ))}
                    </div>
                  </div>
                  <span className="font-bold text-emerald-700 tabular-nums shrink-0">
                    ₹{w.valuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Pending Transfer Actions */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Truck className="h-4 w-4 text-emerald-600" />
              Pending Transfer Actions
            </h2>
            <Link href="/warehouse/transfers" className="text-xs font-semibold text-emerald-700 hover:underline">
              All transfers
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="p-4"><Skeleton className="h-20 w-full" /></div>
            ) : !dashboard?.pendingTransferActions || dashboard.pendingTransferActions.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                No pending stock transfers.
              </div>
            ) : (
              dashboard.pendingTransferActions.map((t: any) => (
                <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900">{t.transferNumber}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {t.sourceName} &rarr; {t.destinationName}
                    </div>
                  </div>
                  <Badge variant={t.status === "DISPATCHED" ? "info" : "warning"} size="sm">
                    {t.status.replace(/_/g, " ")}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Inwards */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-emerald-600" />
              Recent Inward Receipts
            </h2>
            <Link href="/warehouse/inward" className="text-xs font-semibold text-emerald-700 hover:underline">
              Goods Inward
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="p-4"><Skeleton className="h-20 w-full" /></div>
            ) : !dashboard?.recentInwards || dashboard.recentInwards.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                No recent inward transactions.
              </div>
            ) : (
              dashboard.recentInwards.map((r: any, idx: number) => (
                <div key={`${r.receiptNumber}-${idx}`} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900">
                      {r.purchaseNumber} &bull; {r.receiptNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {r.supplierName} &rarr; {r.destinationLocationName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-semibold text-emerald-700 tabular-nums">
                      ₹{(r.totalValue || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {new Date(r.receiptDate).toLocaleDateString("en-IN")}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Expiry & Low Stock Alerts */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Expiry &amp; Low-Stock Alerts
            </h2>
            <Link href="/warehouse/expiry" className="text-xs font-semibold text-emerald-700 hover:underline">
              Batches &amp; Expiry
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="p-4"><Skeleton className="h-20 w-full" /></div>
            ) : (!dashboard?.expiryAlerts?.length && !dashboard?.lowStockAlerts?.length) ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                No expiry or low-stock alerts across warehouses.
              </div>
            ) : (
              <>
                {(dashboard?.expiryAlerts || []).slice(0, 4).map((b: any) => (
                  <div key={b.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 truncate block">{b.productName}</span>
                      <span className="text-[11px] text-slate-500 font-mono">
                        {b.locationCode} &bull; Batch {b.batchNumber} ({b.availableQuantity} {b.unit})
                      </span>
                    </div>
                    <Badge variant={b.expiryStatus === "EXPIRED" ? "danger" : "warning"} size="sm">
                      {b.expiryStatus === "EXPIRED" ? "Expired" : `${b.daysRemaining}d left`}
                    </Badge>
                  </div>
                ))}
                {(dashboard?.lowStockAlerts || []).slice(0, 3).map((l: any) => (
                  <div key={l.productId} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 truncate">{l.name}</span>
                    <Badge variant="warning" size="sm">
                      Low: {l.qty} {l.unit}
                    </Badge>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Quick Module Links */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
        <Link href="/warehouse/stock" className="bg-white border border-slate-200 rounded-lg p-3 text-xs font-semibold text-slate-800 hover:border-emerald-400 flex items-center gap-2">
          <Package className="h-4 w-4 text-emerald-600" /> Warehouse Stock
        </Link>
        <Link href="/warehouse/transfers" className="bg-white border border-slate-200 rounded-lg p-3 text-xs font-semibold text-slate-800 hover:border-emerald-400 flex items-center gap-2">
          <ArrowLeftRight className="h-4 w-4 text-emerald-600" /> Stock Transfers
        </Link>
        <Link href="/warehouse/audit" className="bg-white border border-slate-200 rounded-lg p-3 text-xs font-semibold text-slate-800 hover:border-emerald-400 flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-emerald-600" /> Stock Audit
        </Link>
        <Link href="/warehouse/movements" className="bg-white border border-slate-200 rounded-lg p-3 text-xs font-semibold text-slate-800 hover:border-emerald-400 flex items-center gap-2">
          <History className="h-4 w-4 text-emerald-600" /> Movement History
        </Link>
      </div>
    </div>
  );
}
