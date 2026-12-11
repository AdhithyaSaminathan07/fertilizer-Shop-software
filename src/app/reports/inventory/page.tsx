"use client";

import * as React from "react";
import { Package, RefreshCw } from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

export default function InventoryReportPage() {
  const [overview, setOverview] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/inventory/overview", { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          setOverview(json.data);
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [refreshKey]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Package className="h-6 w-6 text-[#176B3A]" />
            Inventory Report
          </h1>
          <p className="text-sm text-slate-500">
            Inventory available stock, valuation, low-stock, and expiry summary (excludes Godown stock).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setRefreshKey((k) => k + 1)} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <RecordsNav />

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : overview ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-slate-200">
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-slate-500">Active Products</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-slate-900">
                {overview.totalActiveProducts || 0}
              </CardContent>
            </Card>
            <Card className="border-slate-200">
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-slate-500">Retail Valuation</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-emerald-700">
                ₹{(overview.totalInventoryValuation || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </CardContent>
            </Card>
            <Card className="border-slate-200">
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-slate-500">Low / Out of Stock</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-amber-700">
                {(overview.lowStockCount || 0) + (overview.outOfStockCount || 0)}
              </CardContent>
            </Card>
            <Card className="border-slate-200">
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-slate-500">Near Expiry / Expired</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-rose-700">
                {overview.nearExpiryBatchesCount || 0} / {overview.expiredBatchesCount || 0}
              </CardContent>
            </Card>
          </div>

          <Card className="border-slate-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-800">
                Retail Stock by Unit (Unit-Separated)
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {(overview.stockByUnit || []).map((u: any) => (
                <Badge key={u.unit} variant="neutral" size="sm">
                  {u.unit}: {u.totalQuantity} ({u.productCount} products)
                </Badge>
              ))}
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="p-0">
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead className="text-right">Retail Qty</TableHead>
                      <TableHead className="text-right">Valuation</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(overview.products || []).map((p: any) => (
                      <TableRow key={p.productId}>
                        <TableCell className="text-xs font-medium text-slate-900">{p.name}</TableCell>
                        <TableCell className="text-xs font-mono text-slate-500">{p.sku}</TableCell>
                        <TableCell className="text-right text-xs font-semibold">
                          {p.currentStock} {p.primaryUnit}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono">
                          ₹{(p.valuation || 0).toFixed(2)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={p.stockStatus === "IN_STOCK" ? "success" : p.stockStatus === "LOW_STOCK" ? "warning" : "danger"}
                            size="sm"
                          >
                            {p.stockStatus}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="md:hidden divide-y divide-slate-200">
                {(overview.products || []).map((p: any) => (
                  <div key={p.productId} className="p-3.5 text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{p.name}</span>
                      <span>{p.currentStock} {p.primaryUnit}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span className="font-mono">{p.sku}</span>
                      <span>₹{(p.valuation || 0).toFixed(2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}

