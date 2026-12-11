"use client";

import * as React from "react";
import Link from "next/link";
import { FolderArchive, Search, RefreshCw, Eye } from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

export default function ReturnsRecordsPage() {
  const [returnKind, setReturnKind] = React.useState<"SALES" | "PURCHASES">("SALES");
  const [records, setRecords] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("ALL");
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
        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (status !== "ALL") params.set("status", status);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        const endpoint =
          returnKind === "SALES" ? "/api/sales-returns" : "/api/purchase-returns";
        const res = await fetch(`${endpoint}?${params.toString()}`, { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          const list = json.data.returns || json.data.items || [];
          setRecords(list);
          setTotalPages(json.data.totalPages || json.data.pagination?.pages || 1);
          setTotal(json.data.total || json.data.pagination?.total || list.length);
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
  }, [returnKind, page, search, status, startDate, endDate, refreshKey]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <FolderArchive className="h-6 w-6 text-[#176B3A]" />
            Returns Records
          </h1>
          <p className="text-sm text-slate-500">
            Historical sales returns and supplier purchase returns with approval status.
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
            <div className="inline-flex rounded-md border border-slate-200 p-0.5 bg-slate-50">
              <button
                type="button"
                onClick={() => { setReturnKind("SALES"); setPage(1); }}
                className={`px-3 py-1 text-xs font-semibold rounded ${returnKind === "SALES" ? "bg-[#176B3A] text-white" : "text-slate-600"}`}
              >
                Sales Returns
              </button>
              <button
                type="button"
                onClick={() => { setReturnKind("PURCHASES"); setPage(1); }}
                className={`px-3 py-1 text-xs font-semibold rounded ${returnKind === "PURCHASES" ? "bg-[#176B3A] text-white" : "text-slate-600"}`}
              >
                Purchase Returns
              </button>
            </div>
            <div className="relative w-full sm:w-52">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Return #..."
                className="pl-9 h-9 text-xs sm:text-sm"
              />
            </div>
            <select
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              className="h-9 rounded-md border border-slate-300 px-2.5 text-xs bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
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
                  <TableHead>Return #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>{returnKind === "SALES" ? "Customer" : "Supplier"}</TableHead>
                  <TableHead className="text-right">Total Value</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                  ))
                ) : records.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">No return records found.</TableCell></TableRow>
                ) : (
                  records.map((r) => (
                    <TableRow key={r._id || r.id} className="hover:bg-slate-50/70">
                      <TableCell className="font-mono text-xs font-semibold text-slate-900">{r.returnNumber}</TableCell>
                      <TableCell className="text-xs text-slate-600">{new Date(r.returnDate || r.createdAt).toLocaleDateString("en-IN")}</TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">
                        {returnKind === "SALES" ? r.customerSnapshot?.name || "Walk-in" : r.supplierSnapshot?.name || "Supplier"}
                      </TableCell>
                      <TableCell className="text-right text-xs font-bold text-slate-900">₹{(r.totalReturnValue || r.grandTotal || 0).toFixed(2)}</TableCell>
                      <TableCell>
                        <Badge variant={r.status === "APPROVED" ? "success" : r.status === "PENDING" ? "warning" : "neutral"} size="sm">
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Link href={returnKind === "SALES" ? `/returns/sales/${r._id || r.id}` : `/returns/purchases/${r._id || r.id}`}>
                          <Button variant="ghost" size="sm" className="h-7 text-xs text-[#176B3A]">
                            <Eye className="h-3.5 w-3.5 mr-1" /> View
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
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

