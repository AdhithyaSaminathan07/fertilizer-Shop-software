"use client";

import * as React from "react";
import { Warehouse, RefreshCw } from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

export default function WarehouseReportPage() {
  const [stockRows, setStockRows] = React.useState<any[]>([]);
  const [locations, setLocations] = React.useState<any[]>([]);
  const [selectedLoc, setSelectedLoc] = React.useState("ALL");
  const [loading, setLoading] = React.useState(true);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (selectedLoc !== "ALL") params.set("locationId", selectedLoc);
        const [locRes, stockRes] = await Promise.all([
          fetch("/api/warehouse/locations?type=WAREHOUSE", { credentials: "same-origin" }),
          fetch(`/api/warehouse/stock?${params.toString()}`, { credentials: "same-origin" }),
        ]);
        const [locJson, stockJson] = await Promise.all([locRes.json(), stockRes.json()]);
        if (!ignore) {
          if (locRes.ok && locJson.data?.locations) setLocations(locJson.data.locations);
          if (stockRes.ok && stockJson.data?.items) {
            setStockRows(
              stockJson.data.items.filter((it: any) => it.locationType === "WAREHOUSE")
            );
          }
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [selectedLoc, refreshKey]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Warehouse className="h-6 w-6 text-[#176B3A]" />
            Warehouse / Godown Reports
          </h1>
          <p className="text-sm text-slate-500">
            Godown-only available and in-transit batch stock (kept strictly separate from Retail Shop stock).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setRefreshKey((k) => k + 1)} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <RecordsNav />

      <Card className="border-slate-200">
        <CardHeader className="p-4 border-b border-slate-100 flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-sm font-semibold text-slate-800">Godown Stock Breakdown</CardTitle>
          <select
            value={selectedLoc}
            onChange={(e) => setSelectedLoc(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-3 text-xs bg-white"
          >
            <option value="ALL">All Godowns</option>
            {locations.map((l) => (
              <option key={l._id || l.id} value={l._id || l.id}>
                {l.name} ({l.code})
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent className="p-0">
          <div className="hidden md:block overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>Godown</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead className="text-right">In Transit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}><Skeleton className="h-8 w-full" /></TableCell>
                    </TableRow>
                  ))
                ) : stockRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-xs text-slate-500">
                      No godown stock records found.
                    </TableCell>
                  </TableRow>
                ) : (
                  stockRows.map((row) => (
                    <TableRow key={row.id || `${row.locationId}-${row.batchId}`}>
                      <TableCell className="text-xs font-medium">{row.locationName}</TableCell>
                      <TableCell className="text-xs">{row.productName}</TableCell>
                      <TableCell className="text-xs font-mono">{row.batchNumber}</TableCell>
                      <TableCell className="text-right text-xs font-semibold text-emerald-700">
                        {row.quantity} {row.unit}
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold text-amber-700">
                        {row.inTransitQuantity || 0} {row.unit}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden divide-y divide-slate-200">
            {stockRows.map((row) => (
              <div key={row.id || `${row.locationId}-${row.batchId}`} className="p-3.5 text-xs space-y-1">
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>{row.productName}</span>
                  <Badge variant="neutral" size="sm">{row.locationName}</Badge>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span className="font-mono">{row.batchNumber}</span>
                  <span>Avail: {row.quantity} {row.unit} · Transit: {row.inTransitQuantity || 0}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

