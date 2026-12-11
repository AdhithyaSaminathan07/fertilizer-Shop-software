"use client";

import * as React from "react";
import Link from "next/link";
import { Users, RefreshCw } from "lucide-react";
import { RecordsNav } from "@/components/records/records-nav";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

export default function CustomerKhataReportsPage() {
  const [customers, setCustomers] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/customers?limit=100", { credentials: "same-origin" });
        const json = await res.json();
        if (!ignore && res.ok && json.data) {
          setCustomers(json.data.customers || json.data.items || []);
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
            <Users className="h-6 w-6 text-[#176B3A]" />
            Customer / Khata Reports
          </h1>
          <p className="text-sm text-slate-500">
            Farmer purchase totals, repayments, and outstanding Khata credit balances.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/records/customer-payments">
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
                  <TableHead>Farmer / Customer</TableHead>
                  <TableHead>Village / Phone</TableHead>
                  <TableHead className="text-right">Total Purchases</TableHead>
                  <TableHead className="text-right">Total Paid</TableHead>
                  <TableHead className="text-right">Outstanding Khata</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}><Skeleton className="h-8 w-full" /></TableCell>
                    </TableRow>
                  ))
                ) : customers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-xs text-slate-500">
                      No customer accounts found.
                    </TableCell>
                  </TableRow>
                ) : (
                  customers.map((c) => (
                    <TableRow key={c._id || c.id}>
                      <TableCell className="text-xs font-semibold text-slate-900">{c.name}</TableCell>
                      <TableCell className="text-xs text-slate-500">
                        {c.village ? `${c.village} · ` : ""}{c.phone}
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono">₹{(c.totalPurchases || 0).toFixed(2)}</TableCell>
                      <TableCell className="text-right text-xs font-mono text-emerald-700">₹{(c.totalPaid || 0).toFixed(2)}</TableCell>
                      <TableCell className="text-right text-xs font-mono font-semibold text-rose-700">₹{(c.outstandingCredit || 0).toFixed(2)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden divide-y divide-slate-200">
            {customers.map((c) => (
              <div key={c._id || c.id} className="p-3.5 text-xs space-y-1">
                <div className="font-semibold text-slate-900">{c.name}</div>
                <div className="flex justify-between text-slate-600">
                  <span>{c.phone}</span>
                  <span className="text-rose-700 font-semibold">Khata: ₹{(c.outstandingCredit || 0).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

