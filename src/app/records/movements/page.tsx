"use client";

import * as React from "react";
import { FolderArchive, Filter, RefreshCw, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { IStockMovement } from "@/types/inventory";

export default function StockMovementRecordsPage() {
  const [movements, setMovements] = React.useState<IStockMovement[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [movementType, setMovementType] = React.useState("ALL");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "25" });
        if (movementType !== "ALL") params.set("movementType", movementType);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        const res = await fetch(`/api/inventory/movements?${params.toString()}`, { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          setMovements(json.data.movements || []);
          setTotalPages(json.data.pages || 1);
          setTotal(json.data.total || 0);
        }
      } catch {
        // silent
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [page, movementType, startDate, endDate, refreshKey]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <FolderArchive className="h-6 w-6 text-[#176B3A]" />
            Stock Movement Records
          </h1>
          <p className="text-sm text-slate-500">
            Unified historical ledger of opening stock, purchase inwards, sales deductions and adjustments.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setRefreshKey((k) => k + 1)} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <RecordsNav />

      <Card className="border-slate-200 shadow-xs">
        <CardHeader className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Filter className="h-4 w-4 text-slate-400" />
              <select
                value={movementType}
                onChange={(e) => { setMovementType(e.target.value); setPage(1); }}
                className="h-9 rounded-md border border-slate-300 px-2.5 text-xs bg-white"
              >
                <option value="ALL">All Movement Types</option>
                <option value="OPENING_STOCK">Opening Stock (+)</option>
                <option value="PURCHASE_INWARD">Purchase Inward (+)</option>
                <option value="SALE_DEDUCTION">Sale Deduction (-)</option>
                <option value="SALE_CANCELLATION_RESTORE">Sale Cancelled (+)</option>
                <option value="STOCK_ADJUSTMENT_INCREASE">Stock Adjustment (+)</option>
                <option value="STOCK_ADJUSTMENT_DECREASE">Stock Adjustment (-)</option>
                <option value="DAMAGE_WRITEOFF">Damage Write-off (-)</option>
                <option value="EXPIRED_WRITEOFF">Expired Write-off (-)</option>
              </select>
            </div>
            <Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPage(1); }} className="h-9 w-36 text-xs" />
            <Input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPage(1); }} className="h-9 w-36 text-xs" />
          </div>
          <span className="text-xs text-slate-500">Total: {total}</span>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">In / Out</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                  ))
                ) : movements.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">No stock movement records found.</TableCell></TableRow>
                ) : (
                  movements.map((m) => {
                    const isIn = m.quantityIn > 0;
                    return (
                      <TableRow key={m.id} className="hover:bg-slate-50/70">
                        <TableCell className="text-xs text-slate-600">{new Date(m.date).toLocaleDateString("en-IN")}</TableCell>
                        <TableCell className="text-xs">
                          <div className="font-semibold text-slate-900">{m.productName}</div>
                          {m.batchNumber && <div className="text-[11px] font-mono text-slate-400">Batch: {m.batchNumber}</div>}
                        </TableCell>
                        <TableCell>
                          <Badge variant={isIn ? "success" : "warning"} size="sm">{m.movementType}</Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs font-bold">
                          {isIn ? (
                            <span className="inline-flex items-center text-emerald-700 gap-0.5">
                              <ArrowUpRight className="h-3.5 w-3.5" />+{m.quantityIn} {m.unit}
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-rose-600 gap-0.5">
                              <ArrowDownRight className="h-3.5 w-3.5" />-{m.quantityOut} {m.unit}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-800">{m.sourceReference}</TableCell>
                        <TableCell className="text-xs text-slate-600">{m.notes}</TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
          {totalPages > 1 && (
            <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>Page {page} of {totalPages}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-7 text-xs">Previous</Button>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-7 text-xs">Next</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

