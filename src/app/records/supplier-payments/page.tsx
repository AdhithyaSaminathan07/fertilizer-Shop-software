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

export default function SupplierPaymentRecordsPage() {
  const [payments, setPayments] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState("ALL");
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
        if (paymentMethod !== "ALL") params.set("paymentMethod", paymentMethod);
        if (status !== "ALL") params.set("status", status);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        const res = await fetch(`/api/supplier-payments?${params.toString()}`, { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          setPayments(json.data.payments || []);
          setTotalPages(json.data.totalPages || json.data.pagination?.pages || 1);
          setTotal(json.data.totalCount || json.data.pagination?.total || (json.data.payments || []).length);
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
  }, [page, search, paymentMethod, status, startDate, endDate, refreshKey]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <FolderArchive className="h-6 w-6 text-[#176B3A]" />
            Supplier Payment Records
          </h1>
          <p className="text-sm text-slate-500">
            Historical distributor payments, invoice allocations, unallocated advances and reversals.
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
            <div className="relative w-full sm:w-56">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Payment #, supplier..."
                className="pl-9 h-9 text-xs sm:text-sm"
              />
            </div>
            <select
              value={paymentMethod}
              onChange={(e) => { setPaymentMethod(e.target.value); setPage(1); }}
              className="h-9 rounded-md border border-slate-300 px-2.5 text-xs bg-white"
            >
              <option value="ALL">All Payment Methods</option>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CHEQUE">Cheque</option>
            </select>
            <select
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              className="h-9 rounded-md border border-slate-300 px-2.5 text-xs bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="RECORDED">Recorded</option>
              <option value="REVERSED">Reversed</option>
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
                  <TableHead>Payment #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Supplier</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={7}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                  ))
                ) : payments.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-slate-500">No supplier payment records found.</TableCell></TableRow>
                ) : (
                  payments.map((p) => (
                    <TableRow key={p._id || p.id} className="hover:bg-slate-50/70">
                      <TableCell className="font-mono text-xs font-semibold text-slate-900">{p.paymentNumber}</TableCell>
                      <TableCell className="text-xs text-slate-600">{new Date(p.paymentDate || p.createdAt).toLocaleDateString("en-IN")}</TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">{p.supplierSnapshot?.name || "Supplier"}</TableCell>
                      <TableCell><Badge variant="neutral" size="sm">{p.paymentMethod}</Badge></TableCell>
                      <TableCell className="text-right text-xs font-bold text-slate-900">₹{(p.amount || 0).toFixed(2)}</TableCell>
                      <TableCell><Badge variant={p.status === "REVERSED" ? "danger" : "success"} size="sm">{p.status}</Badge></TableCell>
                      <TableCell className="text-right">
                        {p.supplierId && (
                          <Link href={`/suppliers/${p.supplierId}`}>
                            <Button variant="ghost" size="sm" className="h-7 text-xs text-[#176B3A]">
                              <Eye className="h-3.5 w-3.5 mr-1" /> Profile
                            </Button>
                          </Link>
                        )}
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

