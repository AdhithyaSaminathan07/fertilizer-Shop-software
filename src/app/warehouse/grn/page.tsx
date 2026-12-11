"use client";

import * as React from "react";
import Link from "next/link";
import {
  PackageCheck,
  Search,
  RefreshCw,
  ArrowRight,
  Clock,
  CheckCircle2,
  ClipboardList,
} from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { IPurchase, PurchaseStatus } from "@/types/purchase";

export default function WarehouseGrnPage() {
  const [purchases, setPurchases] = React.useState<IPurchase[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("PENDING_ALL");
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalCount, setTotalCount] = React.useState(0);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    let ignore = false;
    async function loadGrns() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(page));
        params.set("limit", "20");
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL" && statusFilter !== "PENDING_ALL") {
          params.set("status", statusFilter);
        }
        const res = await fetch(`/api/purchases?${params.toString()}`, {
          credentials: "same-origin",
        });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          let list: IPurchase[] = json.data.purchases || [];
          if (statusFilter === "PENDING_ALL") {
            list = list.filter(
              (p) => p.status === "PENDING_RECEIPT" || p.status === "PARTIALLY_RECEIVED"
            );
          }
          setPurchases(list);
          setTotalPages(json.data.totalPages || 1);
          setTotalCount(json.data.totalCount || list.length);
        }
      } catch {
        // silent
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadGrns();
    return () => {
      ignore = true;
    };
  }, [page, search, statusFilter, refreshKey]);

  const renderStatus = (status: PurchaseStatus) => {
    switch (status) {
      case "PENDING_RECEIPT":
        return <Badge variant="warning">Pending Goods</Badge>;
      case "PARTIALLY_RECEIVED":
        return <Badge variant="info">Partially Received</Badge>;
      case "RECEIVED":
        return <Badge variant="success">Fully Received</Badge>;
      case "DRAFT":
        return <Badge variant="neutral">Draft</Badge>;
      case "CANCELLED":
        return <Badge variant="danger">Cancelled</Badge>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <PackageCheck className="h-6 w-6 text-[#176B3A] shrink-0" />
          <span>Goods Received (GRN)</span>
        </h1>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            className="gap-1.5 justify-center"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link href="/purchases" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="gap-1.5 w-full justify-center">
              <ClipboardList className="h-4 w-4" />
              Purchase Register
            </Button>
          </Link>
        </div>
      </div>

      <Card className="border-slate-200 shadow-xs">
        <CardHeader className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search PO #, invoice #, supplier..."
                className="pl-9 h-9 text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-md border border-slate-300 px-3 text-xs sm:text-sm bg-white text-slate-700"
            >
              <option value="PENDING_ALL">Awaiting / Partial GRN</option>
              <option value="PENDING_RECEIPT">Pending Receipt Only</option>
              <option value="PARTIALLY_RECEIVED">Partially Received Only</option>
              <option value="RECEIVED">Fully Received</option>
              <option value="ALL">All Purchases</option>
            </select>
          </div>
          <span className="text-xs text-slate-500">
            Showing {purchases.length} record(s) (Total register: {totalCount})
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>Purchase #</TableHead>
                  <TableHead>Supplier &amp; Invoice</TableHead>
                  <TableHead className="text-right">Ordered Qty</TableHead>
                  <TableHead className="text-right">Received Qty</TableHead>
                  <TableHead className="text-right">Pending Qty</TableHead>
                  <TableHead className="text-center">GRNs</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={8}>
                        <Skeleton className="h-9 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : purchases.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-12 text-center text-sm text-slate-500">
                      <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                      No purchase bills match the selected GRN filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  purchases.map((pur) => {
                    const orderedSum = (pur.items || []).reduce((s, it) => s + (it.orderedQty || 0), 0);
                    const receivedSum = pur.receivedQty || 0;
                    const pendingSum = Math.max(0, Number((orderedSum - receivedSum).toFixed(2)));
                    const canInward =
                      pur.status === "PENDING_RECEIPT" || pur.status === "PARTIALLY_RECEIVED";
                    return (
                      <TableRow key={pur.id || pur._id} className="hover:bg-slate-50/70">
                        <TableCell className="font-mono text-xs font-semibold text-slate-900">
                          {pur.purchaseNumber}
                          <div className="text-[11px] font-sans font-normal text-slate-400">
                            {new Date(pur.purchaseDate).toLocaleDateString("en-IN")}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-semibold text-slate-900">
                            {pur.supplierSnapshot?.name}
                          </div>
                          <div className="text-slate-500 font-mono">
                            Inv: {pur.supplierInvoiceNumber}
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium text-slate-700">
                          {orderedSum}
                        </TableCell>
                        <TableCell className="text-right text-xs font-bold text-emerald-700">
                          {receivedSum}
                        </TableCell>
                        <TableCell className="text-right text-xs font-semibold text-amber-700">
                          {pendingSum}
                        </TableCell>
                        <TableCell className="text-center text-xs">
                          <Badge variant="neutral" size="sm">
                            {pur.receipts?.length || 0} receipt(s)
                          </Badge>
                        </TableCell>
                        <TableCell>{renderStatus(pur.status)}</TableCell>
                        <TableCell className="text-right">
                          <Link href={`/purchases/${pur.id || pur._id}`}>
                            <Button
                              size="sm"
                              variant={canInward ? "primary" : "outline"}
                              className="h-8 text-xs gap-1"
                            >
                              {canInward ? (
                                <>
                                  <Clock className="h-3.5 w-3.5" />
                                  Record GRN
                                </>
                              ) : (
                                <>
                                  View GRN
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </>
                              )}
                            </Button>
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {loading ? (
              <div className="p-3 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 w-full rounded-lg" />
                ))}
              </div>
            ) : purchases.length === 0 ? (
              <div className="py-10 px-4 text-center text-sm text-slate-500">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                No purchase bills match the selected GRN filter.
              </div>
            ) : (
              purchases.map((pur) => {
                const orderedSum = (pur.items || []).reduce((s, it) => s + (it.orderedQty || 0), 0);
                const receivedSum = pur.receivedQty || 0;
                const pendingSum = Math.max(0, Number((orderedSum - receivedSum).toFixed(2)));
                const canInward =
                  pur.status === "PENDING_RECEIPT" || pur.status === "PARTIALLY_RECEIVED";
                return (
                  <div key={pur.id || pur._id} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-sm text-slate-900">
                          {pur.purchaseNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {pur.supplierSnapshot?.name} &bull; Inv: {pur.supplierInvoiceNumber}
                        </div>
                      </div>
                      {renderStatus(pur.status)}
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center">
                      <div>
                        <span className="block text-[10px] text-slate-500">Ordered</span>
                        <span className="font-semibold text-slate-800">{orderedSum}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500">Received</span>
                        <span className="font-bold text-emerald-700">{receivedSum}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500">Pending</span>
                        <span className="font-semibold text-amber-700">{pendingSum}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-slate-500">
                        {pur.receipts?.length || 0} receipt(s) &bull;{" "}
                        {new Date(pur.purchaseDate).toLocaleDateString("en-IN")}
                      </span>
                      <Link href={`/purchases/${pur.id || pur._id}`}>
                        <Button
                          size="sm"
                          variant={canInward ? "primary" : "outline"}
                          className="h-8 text-xs gap-1"
                        >
                          {canInward ? (
                            <>
                              <Clock className="h-3.5 w-3.5" />
                              Record GRN
                            </>
                          ) : (
                            <>
                              View GRN
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </Button>
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {totalPages > 1 && (
            <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-7 text-xs"
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-7 text-xs"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

