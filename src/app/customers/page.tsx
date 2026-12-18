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
  ShoppingBag,
  CheckCircle2,
  AlertTriangle,
  X,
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

function formatCurrency(val: number, compact = false): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: compact ? 0 : 2,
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
    <div className="space-y-3.5 pb-4 min-w-0">
      {/* 1. Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <Users className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              Customers
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Manage customer profiles, advances and credit balances
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadCustomers}
            disabled={loading}
            className="h-9 px-2.5 rounded-xl border-slate-200"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            type="button"
            onClick={openAddCustomer}
            size="sm"
            className="h-9 px-3.5 rounded-xl bg-[#176B3A] hover:bg-[#12552e] text-white font-semibold shadow-xs"
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Customer
          </Button>
        </div>
      </div>

      {/* 2. Compact Summary Cards (2-col on mobile/tablet, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <Card className="p-3 border-slate-200 bg-white shadow-2xs rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              Total Customers
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
              {summary.totalCustomers}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {summary.activeCustomers} active
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <Users className="h-4 w-4" />
          </div>
        </Card>

        <Card className="p-3 border-slate-200 bg-white shadow-2xs rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              Total Purchases
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums truncate">
              {formatCurrency(summary.totalPurchases, true)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              All billed sales
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
            <ShoppingBag className="h-4 w-4" />
          </div>
        </Card>

        <Card className="p-3 border-emerald-200/80 bg-white shadow-2xs rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              Total Paid
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-[#176B3A] mt-0.5 tabular-nums truncate">
              {formatCurrency(summary.totalPaid, true)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              Payments collected
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#2E9D59] flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-4 w-4" />
          </div>
        </Card>

        <Card className="p-3 border-amber-200/80 bg-white shadow-2xs rounded-2xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              Outstanding Balance
            </p>
            <p
              className={`text-lg sm:text-xl font-extrabold mt-0.5 tabular-nums truncate ${
                summary.totalOutstandingCredit > 0
                  ? "text-amber-700"
                  : "text-slate-900"
              }`}
            >
              {formatCurrency(summary.totalOutstandingCredit, true)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {summary.customersWithCredit} with balance due
            </p>
          </div>
          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-4 w-4" />
          </div>
        </Card>
      </div>

      {/* 3. Compact Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-[#176B3A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name or phone..."
            className="pl-9 pr-8 h-9 rounded-xl bg-white border-slate-200 text-xs sm:text-sm shadow-2xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter by customer status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE");
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
          >
            <option value="ALL">Status: All</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>

          <select
            aria-label="Filter by outstanding balance"
            value={balanceFilter}
            onChange={(e) => {
              setBalanceFilter(
                e.target.value as "ALL" | "OUTSTANDING" | "PAID"
              );
              setPage(1);
            }}
            className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
          >
            <option value="ALL">Balance: All</option>
            <option value="OUTSTANDING">Outstanding</option>
            <option value="PAID">Fully Paid</option>
          </select>
        </div>
      </div>

      {/* 4. Customer Directory */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-2.5">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="p-3.5 border-slate-200 bg-white rounded-2xl space-y-2">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-10 w-full" />
            </Card>
          ))}
        </div>
      ) : customers.length === 0 ? (
        <Card className="p-6 border-slate-200 bg-white rounded-2xl">
          <EmptyState
            icon={<Users className="h-7 w-7 text-slate-400" />}
            title="No customers found"
            description="Try adjusting your search or filters, or add a new customer."
            action={
              <Button
                type="button"
                onClick={openAddCustomer}
                size="sm"
                className="bg-[#176B3A] hover:bg-[#12552e] text-white"
              >
                <Plus className="h-4 w-4 mr-1" />
                Add Customer
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop Table (lg+) */}
          <Card className="hidden lg:block overflow-hidden border-slate-200 bg-white rounded-2xl shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Customer Name</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Location</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Purchases
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">Paid</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Outstanding
                    </th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.map((c) => {
                    const cid = c._id || (c as any).id;
                    const outstanding = Number(c.outstandingCredit ?? 0);
                    const advanceBal = Number((c as any).advanceBalance ?? 0);
                    return (
                      <tr
                        key={cid}
                        onClick={() => router.push(`/customers/${cid}`)}
                        className="hover:bg-emerald-50/40 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-semibold text-sm text-slate-900">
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
                        <td className="px-4 py-3 text-slate-600 max-w-[180px] truncate">
                          {c.village || c.address || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(c.totalPurchases)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#176B3A] tabular-nums whitespace-nowrap">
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
                          {advanceBal > 0 && (
                            <span className="block text-[10px] font-semibold text-[#176B3A]">
                              Adv: {formatCurrency(advanceBal)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            className={
                              c.status === "ACTIVE"
                                ? "bg-emerald-50 text-[#176B3A] border border-emerald-200 text-[10px]"
                                : "bg-slate-100 text-slate-600 border border-slate-200 text-[10px]"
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
                              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 h-8 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                              className="h-8 px-2 rounded-lg"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => openReceiveAdvance(c, e)}
                              title="Receive Advance Deposit"
                              className="h-8 px-2.5 rounded-lg text-[#176B3A] border-emerald-200 hover:bg-emerald-50 text-xs"
                            >
                              <Wallet className="h-3.5 w-3.5 mr-1" />
                              Advance
                            </Button>
                            {outstanding > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={(e) => openRecordPayment(c, e)}
                                className="h-8 px-2.5 rounded-lg bg-[#176B3A] hover:bg-[#12552e] text-white text-xs"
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

          {/* Mobile & Tablet Cards (< lg) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 lg:hidden">
            {customers.map((c) => {
              const cid = c._id || (c as any).id;
              const outstanding = Number(c.outstandingCredit ?? 0);
              const advanceBal = Number((c as any).advanceBalance ?? 0);

              return (
                <Card
                  key={cid}
                  onClick={() => router.push(`/customers/${cid}`)}
                  className="p-3 border-slate-200 bg-white rounded-2xl shadow-2xs space-y-2.5 active:bg-slate-50 cursor-pointer flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    {/* Name & Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900 truncate">
                          {c.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-[#176B3A]" />
                            {c.phone}
                          </span>
                          {(c.village || c.address) && (
                            <span className="inline-flex items-center gap-1 truncate max-w-[170px]">
                              <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                              {c.village || c.address}
                            </span>
                          )}
                        </div>
                      </div>
                      <Badge
                        className={
                          c.status === "ACTIVE"
                            ? "bg-emerald-50 text-[#176B3A] border border-emerald-200 text-[10px] shrink-0"
                            : "bg-slate-100 text-slate-600 border border-slate-200 text-[10px] shrink-0"
                        }
                      >
                        {c.status === "ACTIVE" ? "Active" : "Inactive"}
                      </Badge>
                    </div>

                    {/* 3-Column Financial Summary */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F7F9F6] border border-slate-200/70 p-2 text-xs">
                      <div className="min-w-0">
                        <span className="text-[10px] text-slate-500 block">
                          Purchases
                        </span>
                        <span className="font-bold text-slate-900 tabular-nums truncate block">
                          {formatCurrency(c.totalPurchases, true)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] text-slate-500 block">
                          Paid
                        </span>
                        <span className="font-bold text-[#176B3A] tabular-nums truncate block">
                          {formatCurrency(c.totalPaid, true)}
                        </span>
                      </div>
                      <div className="text-right min-w-0">
                        <span className="text-[10px] text-slate-500 block">
                          Outstanding
                        </span>
                        <span
                          className={`font-bold tabular-nums truncate block ${
                            outstanding > 0 ? "text-amber-700" : "text-slate-900"
                          }`}
                        >
                          {formatCurrency(outstanding, true)}
                        </span>
                        {advanceBal > 0 && (
                          <span className="block text-[10px] font-semibold text-[#2E9D59] truncate">
                            Adv: {formatCurrency(advanceBal, true)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Compact Action Buttons */}
                  <div
                    className="flex flex-wrap items-center gap-1.5 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link
                      href={`/customers/${cid}`}
                      className="flex-1 min-w-[80px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white h-8 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1" />
                      Profile
                    </Link>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => openEditCustomer(c, e)}
                      className="h-8 px-2.5 rounded-lg text-xs"
                      title="Edit"
                    >
                      <Edit2 className="h-3.5 w-3.5 mr-1" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => openReceiveAdvance(c, e)}
                      className="h-8 px-2.5 rounded-lg text-xs text-[#176B3A] border-emerald-200 hover:bg-emerald-50"
                    >
                      <Wallet className="h-3.5 w-3.5 mr-1" />
                      Advance
                    </Button>
                    {outstanding > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={(e) => openRecordPayment(c, e)}
                        className="h-8 px-2.5 rounded-lg text-xs bg-[#176B3A] hover:bg-[#12552e] text-white"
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
            <div className="flex items-center justify-between pt-1">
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
                  className="h-8 text-xs rounded-lg"
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                  Prev
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 text-xs rounded-lg"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5 ml-1" />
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
