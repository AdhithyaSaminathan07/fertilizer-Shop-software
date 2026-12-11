"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users,
  Plus,
  Search,
  Edit2,
  Phone,
  MapPin,
  CreditCard,
  Eye,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  CustomerFormDialog,
  RecordRepaymentDialog,
  ReceiveAdvanceDialog,
} from "@/components/customers";
import type { ICustomer } from "@/types/customer";

interface CustomersSummary {
  totalCustomers: number;
  activeCustomers: number;
  totalPurchases: number;
  totalPaid: number;
  totalOutstandingCredit: number;
  customersWithCredit: number;
}

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(val || 0);
}

export default function CustomersDirectoryPage() {
  const router = useRouter();
  const toast = useToast();

  const [customers, setCustomers] = useState<ICustomer[]>([]);
  const [summary, setSummary] = useState<CustomersSummary>({
    totalCustomers: 0,
    activeCustomers: 0,
    totalPurchases: 0,
    totalPaid: 0,
    totalOutstandingCredit: 0,
    customersWithCredit: 0,
  });
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [balanceFilter, setBalanceFilter] = useState<"ALL" | "OUTSTANDING" | "PAID">("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<ICustomer | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentCustomer, setPaymentCustomer] = useState<ICustomer | null>(null);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [advanceCustomer, setAdvanceCustomer] = useState<ICustomer | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (balanceFilter !== "ALL") params.set("balanceStatus", balanceFilter);
      params.set("page", String(page));
      params.set("limit", "20");

      const res = await fetch(`/api/customers?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load customers");
      }

      setCustomers(json.data?.customers || []);
      if (json.data?.summary) {
        setSummary(json.data.summary);
      }
      setTotalPages(json.data?.pagination?.pages || 1);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load customers",
        "Error"
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, balanceFilter, page, toast]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openAddCustomer = () => {
    setEditingCustomer(null);
    setFormOpen(true);
  };

  const openEditCustomer = (c: ICustomer, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingCustomer(c);
    setFormOpen(true);
  };

  const openRecordPayment = (c: ICustomer, e: React.MouseEvent) => {
    e.stopPropagation();
    setPaymentCustomer(c);
    setPaymentOpen(true);
  };

  const openReceiveAdvance = (c: ICustomer, e: React.MouseEvent) => {
    e.stopPropagation();
    setAdvanceCustomer(c);
    setAdvanceOpen(true);
  };

  return (
    <div className="space-y-5 pb-10 min-w-0">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-[#176B3A]" />
            Customers
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            View customer profiles, purchases, equipment rentals, and outstanding balances.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadCustomers}
            className="shrink-0"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            onClick={openAddCustomer}
            className="bg-[#176B3A] hover:bg-[#12552e] text-white flex-1 sm:flex-initial"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add Customer
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5 sm:p-4 border-slate-200 bg-white">
          <p className="text-xs font-medium text-slate-500">Total Customers</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.totalCustomers}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.activeCustomers} active
          </p>
        </Card>

        <Card className="p-3.5 sm:p-4 border-slate-200 bg-white">
          <p className="text-xs font-medium text-slate-500">Total Purchases</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums truncate">
            {formatCurrency(summary.totalPurchases)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Across all customers
          </p>
        </Card>

        <Card className="p-3.5 sm:p-4 border-slate-200 bg-white">
          <p className="text-xs font-medium text-slate-500">Total Paid</p>
          <p className="text-xl sm:text-2xl font-bold text-[#176B3A] mt-1 tabular-nums truncate">
            {formatCurrency(summary.totalPaid)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Payments collected
          </p>
        </Card>

        <Card className="p-3.5 sm:p-4 border-slate-200 bg-white">
          <p className="text-xs font-medium text-slate-500">
            Outstanding Balance
          </p>
          <p
            className={`text-xl sm:text-2xl font-bold mt-1 tabular-nums truncate ${
              summary.totalOutstandingCredit > 0
                ? "text-amber-700"
                : "text-slate-900"
            }`}
          >
            {formatCurrency(summary.totalOutstandingCredit)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.customersWithCredit} with balance due
          </p>
        </Card>
      </div>

      {/* Search & Filters */}
      <Card className="p-3.5 sm:p-4 border-slate-200 bg-white">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-6 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by customer name or phone number..."
              className="pl-9"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by customer status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE");
                setPage(1);
              }}
              className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            >
              <option value="ALL">Status: All</option>
              <option value="ACTIVE">Status: Active</option>
              <option value="INACTIVE">Status: Inactive</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by outstanding balance"
              value={balanceFilter}
              onChange={(e) => {
                setBalanceFilter(
                  e.target.value as "ALL" | "OUTSTANDING" | "PAID"
                );
                setPage(1);
              }}
              className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            >
              <option value="ALL">Balance: All</option>
              <option value="OUTSTANDING">With Outstanding Balance</option>
              <option value="PAID">Fully Paid (₹0)</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Customer Directory */}
      {loading ? (
        <Card className="p-4 space-y-3 border-slate-200 bg-white">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : customers.length === 0 ? (
        <Card className="p-8 border-slate-200 bg-white">
          <EmptyState
            icon={<Users className="h-8 w-8 text-slate-400" />}
            title="No customers found"
            description="Try adjusting your search or filters, or add a new customer."
            action={
              <Button
                type="button"
                onClick={openAddCustomer}
                className="bg-[#176B3A] hover:bg-[#12552e] text-white"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Add Customer
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop & Tablet Table */}
          <Card className="hidden md:block overflow-hidden border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Customer Name</th>
                    <th className="px-4 py-3 font-medium">Phone Number</th>
                    <th className="px-4 py-3 font-medium">Village / Address</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Total Purchases
                    </th>
                    <th className="px-4 py-3 font-medium text-right">
                      Total Paid
                    </th>
                    <th className="px-4 py-3 font-medium text-right">
                      Outstanding Balance
                    </th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.map((c) => {
                    const cid = c._id || (c as any).id;
                    const outstanding = Number(c.outstandingCredit ?? 0);
                    return (
                      <tr
                        key={cid}
                        onClick={() => router.push(`/customers/${cid}`)}
                        className="hover:bg-emerald-50/40 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <Link
                            href={`/customers/${cid}`}
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-[#176B3A] hover:underline"
                          >
                            {c.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {c.phone}
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate">
                          {c.village || c.address || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(c.totalPurchases)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-[#176B3A] tabular-nums whitespace-nowrap">
                          {formatCurrency(c.totalPaid)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                          <span
                            className={
                              outstanding > 0
                                ? "text-amber-700"
                                : "text-slate-700"
                            }
                          >
                            {formatCurrency(outstanding)}
                          </span>
                          {Number((c as any).advanceBalance ?? 0) > 0 && (
                            <span className="block text-[11px] font-medium text-[#176B3A]">
                              Advance: {formatCurrency(Number((c as any).advanceBalance ?? 0))}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            className={
                              c.status === "ACTIVE"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                            }
                          >
                            {c.status === "ACTIVE" ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1.5">
                            <Link
                              href={`/customers/${cid}`}
                              className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-2.5 h-8 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              title="View Profile"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              Profile
                            </Link>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => openEditCustomer(c, e)}
                              title="Edit Customer"
                              className="h-8 px-2.5"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => openReceiveAdvance(c, e)}
                              title="Receive Advance Deposit"
                              className="h-8 px-2.5 text-[#176B3A] border-emerald-200 hover:bg-emerald-50 text-xs"
                            >
                              <Wallet className="h-3.5 w-3.5 mr-1" />
                              Advance
                            </Button>
                            {outstanding > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={(e) => openRecordPayment(c, e)}
                                className="h-8 px-2.5 bg-[#176B3A] hover:bg-[#12552e] text-white text-xs"
                              >
                                <CreditCard className="h-3.5 w-3.5 mr-1" />
                                Pay
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {customers.map((c) => {
              const cid = c._id || (c as any).id;
              const outstanding = Number(c.outstandingCredit ?? 0);
              return (
                <Card
                  key={cid}
                  onClick={() => router.push(`/customers/${cid}`)}
                  className="p-4 border-slate-200 bg-white space-y-3 active:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {c.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {c.phone}
                        </span>
                        {(c.village || c.address) && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {c.village || c.address}
                          </span>
                        )}
                      </div>
                    </div>
                    <Badge
                      className={
                        c.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0"
                          : "bg-slate-100 text-slate-600 border border-slate-200 shrink-0"
                      }
                    >
                      {c.status === "ACTIVE" ? "Active" : "Inactive"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                    <div>
                      <span className="text-slate-500 block">Purchases</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(c.totalPurchases)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Paid</span>
                      <span className="font-semibold text-[#176B3A] tabular-nums">
                        {formatCurrency(c.totalPaid)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 block">Balance</span>
                      <div className="font-bold tabular-nums">
                        <span
                          className={
                            outstanding > 0 ? "text-amber-700" : "text-slate-900"
                          }
                        >
                          {formatCurrency(outstanding)}
                        </span>
                        {Number((c as any).advanceBalance ?? 0) > 0 && (
                          <span className="block text-[10px] font-semibold text-[#176B3A]">
                            Adv: {formatCurrency(Number((c as any).advanceBalance ?? 0))}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link
                      href={`/customers/${cid}`}
                      className="flex-1 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white h-9 text-xs font-semibold text-slate-700"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      View Profile
                    </Link>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => openEditCustomer(c, e)}
                      className="h-9 px-3"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => openReceiveAdvance(c, e)}
                      className="h-9 px-3 text-[#176B3A] border-emerald-200 hover:bg-emerald-50"
                    >
                      <Wallet className="h-3.5 w-3.5 mr-1" />
                      Advance
                    </Button>
                    {outstanding > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={(e) => openRecordPayment(c, e)}
                        className="h-9 px-3 bg-[#176B3A] hover:bg-[#12552e] text-white"
                      >
                        <CreditCard className="h-3.5 w-3.5 mr-1" />
                        Pay
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Add / Edit Customer Dialog */}
      <CustomerFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        customer={editingCustomer}
        onSuccess={() => {
          loadCustomers();
        }}
      />

      {/* Record Payment Dialog */}
      {paymentCustomer && (
        <RecordRepaymentDialog
          open={paymentOpen}
          onOpenChange={setPaymentOpen}
          customerId={paymentCustomer._id || (paymentCustomer as any).id}
          customerName={paymentCustomer.name}
          customerPhone={paymentCustomer.phone}
          currentOutstanding={Number(paymentCustomer.outstandingCredit ?? 0)}
          onSuccess={() => {
            loadCustomers();
          }}
        />
      )}

      {/* Receive Advance Dialog */}
      {advanceCustomer && (
        <ReceiveAdvanceDialog
          open={advanceOpen}
          onOpenChange={setAdvanceOpen}
          customerId={advanceCustomer._id || (advanceCustomer as any).id}
          customerName={advanceCustomer.name}
          customerPhone={advanceCustomer.phone}
          currentAdvance={Number((advanceCustomer as any).advanceBalance ?? 0)}
          currentOutstanding={Number(advanceCustomer.outstandingCredit ?? 0)}
          onSuccess={() => {
            loadCustomers();
          }}
        />
      )}
    </div>
  );
}
