"use client";

import * as React from "react";
import Link from "next/link";
import { Truck, RefreshCw } from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

export default function SupplierReportsPage() {
  const [suppliers, setSuppliers] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/suppliers?limit=100", { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          setSuppliers(json.data.suppliers || json.data.items || []);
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
            <Truck className="h-6 w-6 text-[#176B3A]" />
            Supplier Reports
          </h1>
          <p className="text-sm text-slate-500">
            Supplier purchase totals, payments made, outstanding payables, and advance credit balances.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/records/supplier-payments">
            <Button variant="outline" size="sm">Payment History</Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((k) => k + 1)} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <RecordsNav />

      <Card className="border-slate-200">
        <CardContent className="p-0">
          <div className="hidden md:block overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="text-right">Total Purchases</TableHead>
                  <TableHead className="text-right">Total Paid</TableHead>
                  <TableHead className="text-right">Outstanding Payable</TableHead>
                  <TableHead className="text-right">Advance Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}><Skeleton className="h-8 w-full" /></TableCell>
                    </TableRow>
                  ))
                ) : suppliers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-xs text-slate-500">
                      No suppliers found.
                    </TableCell>
                  </TableRow>
                ) : (
                  suppliers.map((s) => (
                    <TableRow key={s._id || s.id}>
                      <TableCell className="text-xs font-semibold text-slate-900">{s.name}</TableCell>
                      <TableCell className="text-right text-xs font-mono">₹{(s.totalPurchases || 0).toFixed(2)}</TableCell>
                      <TableCell className="text-right text-xs font-mono text-emerald-700">₹{(s.totalPaid || 0).toFixed(2)}</TableCell>
                      <TableCell className="text-right text-xs font-mono font-semibold text-rose-700">₹{(s.outstandingBalance || 0).toFixed(2)}</TableCell>
                      <TableCell className="text-right text-xs font-mono text-blue-700">₹{(s.advanceBalance || 0).toFixed(2)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden divide-y divide-slate-200">
            {suppliers.map((s) => (
              <div key={s._id || s.id} className="p-3.5 text-xs space-y-1">
                <div className="font-semibold text-slate-900">{s.name}</div>
                <div className="flex justify-between text-slate-600">
                  <span>Purchases: ₹{(s.totalPurchases || 0).toFixed(2)}</span>
                  <span className="text-rose-700 font-semibold">Due: ₹{(s.outstandingBalance || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Paid: ₹{(s.totalPaid || 0).toFixed(2)}</span>
                  <span>Advance: ₹{(s.advanceBalance || 0).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

