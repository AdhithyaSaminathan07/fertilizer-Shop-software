"use client";

import React, { useCallback, useEffect, useMemo, useState, use } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  User,
  Phone,
  MapPin,
  Calendar,
  Edit2,
  CreditCard,
  ShoppingBag,
  Wrench,
  Clock,
  Receipt,
  FileText,
  AlertTriangle,
  Eye,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  CustomerFormDialog,
  RecordRepaymentDialog,
  PaymentDetailsDialog,
  ReceiveAdvanceDialog,
} from "@/components/customers";
import {
  RentalAgreementDialog,
  type RentalShopDetails,
} from "@/components/rentals/rental-agreement-dialog";
import type { ICustomer, ICustomerPayment } from "@/types/customer";
import type { IEquipmentRental } from "@/types/rental";

type ProfileTab =
  | "overview"
  | "purchases"
  | "rentals"
  | "payments"
  | "advance"
  | "activity";
type ActivityFilter = "ALL" | "PURCHASE" | "RENTAL" | "PAYMENT";

interface ProfileData {
  customer: ICustomer & { id?: string; createdAt?: string };
  summary: {
    totalPurchases: number;
    totalRentalCharges: number;
    totalPaid: number;
    outstandingBalance: number;
    availableAdvance: number;
    billCount: number;
    rentalCount: number;
  };
  purchases: Array<{
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    status: string;
    items: Array<{
      name: string;
      sku: string;
      quantity: number;
      unit: string;
      unitSellingPrice: number;
      total: number;
    }>;
    grandTotal: number;
    amountPaid: number;
    balanceDue: number;
    paymentMethod: string;
    paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "CANCELLED";
  }>;
  rentals: IEquipmentRental[];
  ambiguousRentals: Array<{
    id: string;
    rentalNumber: string;
    customerName: string;
    customerPhone?: string;
    reason: string;
  }>;
  payments: Array<{
    id: string;
    paymentNumber: string;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    transactionReference?: string;
    status: string;
    allocations: Array<{
      saleId: string;
      invoiceNumber: string;
      invoiceDate: string;
      allocatedAmount: number;
    }>;
    allocatedTotal: number;
    unallocatedAmount: number;
    notes?: string;
  }>;
  counterPayments: Array<{
    id: string;
    saleId: string;
    invoiceNumber: string;
    invoiceType: string;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    transactionReference?: string;
    remainingBalance: number;
  }>;
  advanceDeposits: Array<{
    id: string;
    paymentNumber: string;
    paymentDate: string;
    amount: number;
    settledOutstandingAmount?: number;
    advanceCreditedAmount?: number;
    amountUsed: number;
    remainingAdvanceAmount: number;
    refundedAmount: number;
    paymentMethod: string;
    transactionReference?: string;
    status: string;
    allocations?: Array<{
      saleId: string;
      invoiceNumber: string;
      invoiceDate: string;
      allocatedAmount: number;
    }>;
    advanceUsage: Array<{
      saleId: string;
      invoiceNumber: string;
      invoiceDate: string;
      amountUsed: number;
      usedAt: string;
    }>;
    notes?: string;
  }>;
  activityTimeline: Array<{
    id: string;
    category: "PURCHASE" | "RENTAL" | "PAYMENT";
    type:
      | "PURCHASE"
      | "RENTAL_ISSUED"
      | "RENTAL_RETURNED"
      | "PAYMENT"
      | "INVOICE_CANCELLED";
    title: string;
    description: string;
    amount?: number;
    referenceNumber?: string;
    linkHref?: string;
    rentalId?: string;
    timestamp: string;
    status?: string;
  }>;
}

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(val || 0);
}

function formatDateIST(val?: string | Date | null): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

function formatTimeIST(val?: string | Date | null): string {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export default function CustomerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const toast = useToast();

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [shop, setShop] = useState<RentalShopDetails>({
    shopName: "KASI Agri Agencies",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ProfileTab>("overview");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("ALL");

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [agreementRental, setAgreementRental] =
    useState<IEquipmentRental | null>(null);
  const [selectedPayment, setSelectedPayment] =
    useState<ICustomerPayment | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profRes, setRes] = await Promise.all([
        fetch(`/api/customers/${id}/profile`, { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      const profJson = await profRes.json();
      const setJson = await setRes.json().catch(() => null);

      if (!profRes.ok || !profJson.success) {
        throw new Error(profJson.error || "Failed to load customer profile");
      }
      setProfile(profJson.data);

      if (
        setRes.ok &&
        setJson?.success &&
        setJson.data?.settings?.businessProfile
      ) {
        const bp = setJson.data.settings.businessProfile;
        setShop({
          shopName: bp.shopName || "KASI Agri Agencies",
          proprietorName: bp.proprietorName,
          phone: bp.phone,
          address: bp.address,
          city: bp.city,
          state: bp.state,
          pincode: bp.pincode,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to load customer profile";
      setError(msg);
      toast.error(msg, "Error");
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const filteredTimeline = useMemo(() => {
    if (!profile) return [];
    if (activityFilter === "ALL") return profile.activityTimeline;
    return profile.activityTimeline.filter(
      (item) => item.category === activityFilter
    );
  }, [profile, activityFilter]);

  if (loading) {
    return (
      <div className="space-y-4 pb-10">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="max-w-xl mx-auto py-14 text-center space-y-4">
        <Card className="p-6 border-red-200 bg-red-50 text-red-700 text-sm">
          {error || "Customer not found"}
        </Card>
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#176B3A] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Customers
        </Link>
      </div>
    );
  }

  const { customer, summary, purchases, rentals, ambiguousRentals, payments, advanceDeposits, counterPayments } =
    profile;
  const fullAddress = [
    customer.village,
    customer.address,
    customer.district,
    customer.state,
    customer.pincode,
  ]
    .filter(Boolean)
    .join(", ");

  const tabs: { key: ProfileTab; label: string; count?: number }[] = [
    { key: "overview", label: "Overview" },
    { key: "purchases", label: "Purchase History", count: purchases.length },
    {
      key: "rentals",
      label: "Equipment Rental History",
      count: rentals.length,
    },
    {
      key: "payments",
      label: "Payments",
      count: payments.length + counterPayments.length,
    },
    {
      key: "advance",
      label: "Advance History",
      count: advanceDeposits.length,
    },
    {
      key: "activity",
      label: "Activity Timeline",
      count: profile.activityTimeline.length,
    },
  ];

  return (
    <div className="space-y-5 pb-10 min-w-0">
      {/* Top Back Link & Profile Header */}
      <div className="space-y-3">
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#176B3A]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Customers
        </Link>

        <Card className="p-4 sm:p-5 border-slate-200 bg-white">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {customer.name}
                </h1>
                <Badge
                  className={
                    customer.status === "ACTIVE"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-slate-100 text-slate-600 border border-slate-200"
                  }
                >
                  {customer.status === "ACTIVE" ? "Active" : "Inactive"}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  {customer.phone}
                </span>
                {fullAddress && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{fullAddress}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  Registered {formatDateIST(customer.createdAt)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <Edit2 className="h-3.5 w-3.5 mr-1.5" />
                Edit Customer
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAdvanceOpen(true)}
                className="border-emerald-200 text-[#176B3A] hover:bg-emerald-50"
              >
                <Wallet className="h-3.5 w-3.5 mr-1.5" />
                Receive Advance
              </Button>
              {summary.outstandingBalance > 0 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setPaymentOpen(true)}
                  className="bg-[#176B3A] hover:bg-[#12552e] text-white"
                >
                  <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                  Record Payment
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Summary Cards (Outstanding Balance & Available Advance strictly separate) */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        <Card className="p-3.5 border-slate-200 bg-white">
          <span className="text-[11px] font-medium text-slate-500 block">
            Total Purchases
          </span>
          <span className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 block tabular-nums">
            {formatCurrency(summary.totalPurchases)}
          </span>
        </Card>
        <Card className="p-3.5 border-slate-200 bg-white">
          <span className="text-[11px] font-medium text-slate-500 block">
            Total Rental Charges
          </span>
          <span className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 block tabular-nums">
            {formatCurrency(summary.totalRentalCharges)}
          </span>
        </Card>
        <Card className="p-3.5 border-slate-200 bg-white">
          <span className="text-[11px] font-medium text-slate-500 block">
            Total Paid
          </span>
          <span className="text-base sm:text-lg font-bold text-[#176B3A] mt-0.5 block tabular-nums">
            {formatCurrency(summary.totalPaid)}
          </span>
        </Card>
        <Card className="p-3.5 border-slate-200 bg-white">
          <span className="text-[11px] font-medium text-slate-500 block">
            Outstanding Balance
          </span>
          <span
            className={`text-base sm:text-lg font-bold mt-0.5 block tabular-nums ${
              summary.outstandingBalance > 0
                ? "text-amber-700"
                : "text-slate-900"
            }`}
          >
            {formatCurrency(summary.outstandingBalance)}
          </span>
        </Card>
        <Card className="p-3.5 border-emerald-200 bg-emerald-50/40">
          <span className="text-[11px] font-medium text-[#176B3A] block">
            Available Advance
          </span>
          <span className="text-base sm:text-lg font-bold text-[#176B3A] mt-0.5 block tabular-nums">
            {formatCurrency(summary.availableAdvance ?? 0)}
          </span>
        </Card>
        <Card className="p-3.5 border-slate-200 bg-white">
          <span className="text-[11px] font-medium text-slate-500 block">
            Number of Bills
          </span>
          <span className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 block tabular-nums">
            {summary.billCount}
          </span>
        </Card>
        <Card className="p-3.5 border-slate-200 bg-white">
          <span className="text-[11px] font-medium text-slate-500 block">
            Number of Rentals
          </span>
          <span className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 block tabular-nums">
            {summary.rentalCount}
          </span>
        </Card>
      </div>

      {/* Horizontally Scrollable Tabs (never overflows page width) */}
      <div className="min-w-0 w-full border-b border-slate-200">
        <nav
          aria-label="Customer Profile Sections"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 ${
                  active
                    ? "bg-[#176B3A] text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-5 p-4 sm:p-5 border-slate-200 bg-white space-y-3">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <User className="h-4 w-4 text-[#176B3A]" />
              Customer Information
            </h2>
            <dl className="grid grid-cols-3 gap-y-2.5 text-xs">
              <dt className="text-slate-500">Name</dt>
              <dd className="col-span-2 font-semibold text-slate-900">
                {customer.name}
              </dd>

              <dt className="text-slate-500">Phone</dt>
              <dd className="col-span-2 font-medium text-slate-900">
                {customer.phone}
              </dd>

              <dt className="text-slate-500">Village / Address</dt>
              <dd className="col-span-2 text-slate-700">
                {fullAddress || "—"}
              </dd>

              <dt className="text-slate-500">Status</dt>
              <dd className="col-span-2">
                <Badge
                  className={
                    customer.status === "ACTIVE"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-slate-100 text-slate-600 border border-slate-200"
                  }
                >
                  {customer.status === "ACTIVE" ? "Active" : "Inactive"}
                </Badge>
              </dd>

              <dt className="text-slate-500">Registered</dt>
              <dd className="col-span-2 text-slate-700">
                {formatDateIST(customer.createdAt)}
              </dd>

              {customer.notes && (
                <>
                  <dt className="text-slate-500">Notes</dt>
                  <dd className="col-span-2 text-slate-700">
                    {customer.notes}
                  </dd>
                </>
              )}
            </dl>
          </Card>

          <Card className="lg:col-span-7 p-4 sm:p-5 border-slate-200 bg-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#176B3A]" />
                Recent Activity
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab("activity")}
                className="text-xs font-semibold text-[#176B3A] hover:underline"
              >
                View Full Timeline →
              </button>
            </div>

            {profile.activityTimeline.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No purchases, rentals, or payments recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {profile.activityTimeline.slice(0, 6).map((act) => (
                  <div
                    key={act.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {act.title}
                      </p>
                      <p className="text-slate-500 truncate">
                        {formatDateIST(act.timestamp)} • {act.description}
                      </p>
                    </div>
                    {act.amount !== undefined && (
                      <span className="font-semibold text-slate-900 shrink-0 tabular-nums">
                        {formatCurrency(act.amount)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: PURCHASE HISTORY (Normal Product Bills Only) */}
      {activeTab === "purchases" && (
        <div className="space-y-3">
          {purchases.length === 0 ? (
            <Card className="p-8 border-slate-200 bg-white">
              <EmptyState
                icon={<ShoppingBag className="h-8 w-8 text-slate-400" />}
                title="No product purchases yet"
                description="Normal billing invoices for this customer will appear here."
              />
            </Card>
          ) : (
            <>
              <Card className="hidden md:block overflow-hidden border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Invoice #</th>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">
                          Products &amp; Quantities
                        </th>
                        <th className="px-4 py-3 font-medium text-right">
                          Total Bill
                        </th>
                        <th className="px-4 py-3 font-medium text-right">
                          Paid
                        </th>
                        <th className="px-4 py-3 font-medium text-right">
                          Balance Due
                        </th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Invoice
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchases.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 font-semibold text-slate-900 align-top whitespace-nowrap">
                            {p.invoiceNumber}
                          </td>
                          <td className="px-4 py-3 text-slate-600 align-top whitespace-nowrap">
                            {formatDateIST(p.invoiceDate)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="space-y-1 text-xs">
                              {p.items.map((it, idx) => (
                                <div
                                  key={`${p.id}-it-${idx}`}
                                  className="flex justify-between gap-3"
                                >
                                  <span className="text-slate-800 font-medium">
                                    {it.name}
                                  </span>
                                  <span className="text-slate-500 whitespace-nowrap">
                                    {it.quantity} {it.unit}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-slate-900 align-top tabular-nums whitespace-nowrap">
                            {formatCurrency(p.grandTotal)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-[#176B3A] align-top tabular-nums whitespace-nowrap">
                            {formatCurrency(p.amountPaid)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900 align-top tabular-nums whitespace-nowrap">
                            {formatCurrency(p.balanceDue)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <Badge
                              className={
                                p.paymentStatus === "PAID"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : p.paymentStatus === "CANCELLED"
                                    ? "bg-red-50 text-red-700 border border-red-200"
                                    : "bg-amber-50 text-amber-700 border border-amber-200"
                              }
                            >
                              {p.paymentStatus === "PAID"
                                ? "Paid"
                                : p.paymentStatus === "PARTIAL"
                                  ? "Partial"
                                  : p.paymentStatus === "CANCELLED"
                                    ? "Cancelled"
                                    : "Unpaid"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <Link
                              href={`/billing/${p.id}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 h-8 text-xs font-semibold text-[#176B3A] hover:bg-emerald-50"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              Open
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="grid grid-cols-1 gap-3 md:hidden">
                {purchases.map((p) => (
                  <Card
                    key={p.id}
                    className="p-4 border-slate-200 bg-white space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {p.invoiceNumber}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatDateIST(p.invoiceDate)}
                        </p>
                      </div>
                      <Badge
                        className={
                          p.paymentStatus === "PAID"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : p.paymentStatus === "CANCELLED"
                              ? "bg-red-50 text-red-700 border border-red-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                        }
                      >
                        {p.paymentStatus === "PAID"
                          ? "Paid"
                          : p.paymentStatus === "PARTIAL"
                            ? "Partial"
                            : p.paymentStatus === "CANCELLED"
                              ? "Cancelled"
                              : "Unpaid"}
                      </Badge>
                    </div>

                    <div className="space-y-1 text-xs border-t border-slate-100 pt-2">
                      {p.items.map((it, idx) => (
                        <div key={`${p.id}-m-${idx}`} className="flex justify-between">
                          <span className="text-slate-800">{it.name}</span>
                          <span className="text-slate-500">
                            {it.quantity} {it.unit}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded p-2">
                      <div>
                        <span className="text-slate-500 block">Total</span>
                        <strong className="tabular-nums">
                          {formatCurrency(p.grandTotal)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Paid</span>
                        <strong className="text-[#176B3A] tabular-nums">
                          {formatCurrency(p.amountPaid)}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">Balance</span>
                        <strong className="tabular-nums">
                          {formatCurrency(p.balanceDue)}
                        </strong>
                      </div>
                    </div>

                    <Link
                      href={`/billing/${p.id}`}
                      className="w-full inline-flex items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 h-9 text-xs font-semibold text-[#176B3A]"
                    >
                      <Receipt className="h-3.5 w-3.5 mr-1.5" />
                      Open Invoice
                    </Link>
                  </Card>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: EQUIPMENT RENTAL HISTORY */}
      {activeTab === "rentals" && (
        <div className="space-y-3">
          {ambiguousRentals.length > 0 && (
            <Card className="p-3.5 border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="font-semibold">
                  {ambiguousRentals.length} rental record(s) require manual review
                </p>
                <p className="text-amber-800 mt-0.5">
                  {ambiguousRentals
                    .map((a) => `${a.rentalNumber} (${a.reason})`)
                    .join("; ")}
                  . These were not automatically linked to avoid mismatched records.
                </p>
              </div>
            </Card>
          )}

          {rentals.length === 0 ? (
            <Card className="p-8 border-slate-200 bg-white">
              <EmptyState
                icon={<Wrench className="h-8 w-8 text-slate-400" />}
                title="No equipment rentals found"
                description="Equipment rented by this customer will appear here."
              />
            </Card>
          ) : (
            <>
              <Card className="hidden md:block overflow-hidden border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Rental #</th>
                        <th className="px-4 py-3 font-medium">
                          Equipment &amp; Daily Rate
                        </th>
                        <th className="px-4 py-3 font-medium">Issue / Return</th>
                        <th className="px-4 py-3 font-medium text-right">Days</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Charges
                        </th>
                        <th className="px-4 py-3 font-medium">Invoice</th>
                        <th className="px-4 py-3 font-medium text-right">Paid</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Balance
                        </th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rentals.map((r) => {
                        const rid = r._id || r.id;
                        const hasActiveInvoice = Boolean(
                          r.invoiceId && r.invoiceStatus !== "CANCELLED"
                        );
                        const rentalAmt =
                          r.status === "RETURNED" ? (r.totalAmount ?? 0) : 0;
                        const paidAmt = hasActiveInvoice
                          ? (r.invoiceTotalPaid ?? 0)
                          : 0;
                        const outAmt =
                          r.status !== "RETURNED"
                            ? 0
                            : hasActiveInvoice
                              ? (r.invoiceOutstanding ??
                                Math.max(0, rentalAmt - paidAmt))
                              : rentalAmt;
                        return (
                          <tr key={rid} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3 font-semibold text-slate-900 align-top whitespace-nowrap">
                              {r.rentalNumber}
                            </td>
                            <td className="px-4 py-3 align-top text-xs">
                              <div className="space-y-1">
                                {(r.items || []).map((it, idx) => (
                                  <div
                                    key={`${rid}-eq-${idx}`}
                                    className="flex justify-between gap-2"
                                  >
                                    <span className="font-medium text-slate-900">
                                      {it.equipmentSnapshot.name}
                                    </span>
                                    <span className="text-slate-500 whitespace-nowrap">
                                      {formatCurrency(it.dailyRate)}/d
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 align-top whitespace-nowrap">
                              <div>In: {formatDateIST(r.issueDate)}</div>
                              <div>
                                Out:{" "}
                                {r.status === "RETURNED"
                                  ? formatDateIST(r.returnDate)
                                  : "—"}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right align-top">
                              {r.status === "RETURNED"
                                ? (r.rentalDays ?? 1)
                                : "—"}
                            </td>
                            <td className="px-4 py-3 text-right font-medium align-top tabular-nums whitespace-nowrap">
                              {r.status === "RETURNED"
                                ? formatCurrency(rentalAmt)
                                : "—"}
                            </td>
                            <td className="px-4 py-3 text-xs align-top whitespace-nowrap">
                              {hasActiveInvoice ? (
                                <Link
                                  href={`/billing/${r.invoiceId}`}
                                  className="font-semibold text-[#176B3A] hover:underline"
                                >
                                  {r.invoiceNumber}
                                </Link>
                              ) : r.status === "RETURNED" ? (
                                <span className="text-amber-700">
                                  Pending Bill
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-4 py-3 text-right text-[#176B3A] font-medium align-top tabular-nums whitespace-nowrap">
                              {r.status === "RETURNED"
                                ? formatCurrency(paidAmt)
                                : "—"}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold align-top tabular-nums whitespace-nowrap">
                              {r.status === "RETURNED"
                                ? formatCurrency(outAmt)
                                : "—"}
                            </td>
                            <td className="px-4 py-3 align-top">
                              <Badge
                                className={
                                  r.status === "ACTIVE"
                                    ? "bg-amber-50 text-amber-700 border border-amber-200"
                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                }
                              >
                                {r.status === "ACTIVE"
                                  ? "Out on Rent"
                                  : "Returned"}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 text-right align-top">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setAgreementRental(r)}
                                  title="View Rental Agreement"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                </Button>
                                {hasActiveInvoice && (
                                  <Link
                                    href={`/billing/${r.invoiceId}`}
                                    className="inline-flex items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 h-8 text-xs font-semibold text-[#176B3A]"
                                  >
                                    Invoice
                                  </Link>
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

              <div className="grid grid-cols-1 gap-3 md:hidden">
                {rentals.map((r) => {
                  const rid = r._id || r.id;
                  const hasActiveInvoice = Boolean(
                    r.invoiceId && r.invoiceStatus !== "CANCELLED"
                  );
                  const rentalAmt =
                    r.status === "RETURNED" ? (r.totalAmount ?? 0) : 0;
                  const paidAmt = hasActiveInvoice
                    ? (r.invoiceTotalPaid ?? 0)
                    : 0;
                  const outAmt =
                    r.status !== "RETURNED"
                      ? 0
                      : hasActiveInvoice
                        ? (r.invoiceOutstanding ??
                          Math.max(0, rentalAmt - paidAmt))
                        : rentalAmt;
                  return (
                    <Card
                      key={rid}
                      className="p-4 border-slate-200 bg-white space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {r.rentalNumber}
                          </p>
                          <p className="text-xs text-slate-500">
                            Issued {formatDateIST(r.issueDate)}
                            {r.status === "RETURNED"
                              ? ` • Returned ${formatDateIST(r.returnDate)}`
                              : ""}
                          </p>
                        </div>
                        <Badge
                          className={
                            r.status === "ACTIVE"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }
                        >
                          {r.status === "ACTIVE" ? "Out on Rent" : "Returned"}
                        </Badge>
                      </div>

                      <div className="space-y-1 text-xs border-t border-slate-100 pt-2">
                        {(r.items || []).map((it, idx) => (
                          <div key={`${rid}-m-${idx}`} className="flex justify-between">
                            <span className="font-medium text-slate-800">
                              {it.equipmentSnapshot.name}
                            </span>
                            <span className="text-slate-600">
                              {formatCurrency(it.dailyRate)}/day
                            </span>
                          </div>
                        ))}
                      </div>

                      {r.status === "RETURNED" && (
                        <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded p-2">
                          <div>
                            <span className="text-slate-500 block">Charges</span>
                            <strong>{formatCurrency(rentalAmt)}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Paid</span>
                            <strong className="text-[#176B3A]">
                              {formatCurrency(paidAmt)}
                            </strong>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-500 block">Balance</span>
                            <strong>{formatCurrency(outAmt)}</strong>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={() => setAgreementRental(r)}
                        >
                          <FileText className="h-3.5 w-3.5 mr-1" />
                          Agreement
                        </Button>
                        {hasActiveInvoice && (
                          <Link
                            href={`/billing/${r.invoiceId}`}
                            className="flex-1 text-center rounded-md border border-emerald-200 bg-emerald-50 py-1.5 text-xs font-semibold text-[#176B3A]"
                          >
                            View Invoice
                          </Link>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: PAYMENTS */}
      {activeTab === "payments" && (
        <div className="space-y-4">
          {/* Prominent Total Outstanding Balance Summary */}
          <Card className="p-4 sm:p-5 border-emerald-200 bg-emerald-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 block">
                Total Outstanding Balance
              </span>
              <span
                className={`text-2xl font-bold tabular-nums ${
                  summary.outstandingBalance > 0
                    ? "text-amber-700"
                    : "text-[#176B3A]"
                }`}
              >
                {formatCurrency(summary.outstandingBalance)}
              </span>
              <span className="text-xs text-slate-600 block mt-0.5">
                Total Paid across all bills &amp; payments:{" "}
                <strong>{formatCurrency(summary.totalPaid)}</strong>
              </span>
            </div>
            {summary.outstandingBalance > 0 && (
              <Button
                type="button"
                onClick={() => setPaymentOpen(true)}
                className="bg-[#176B3A] hover:bg-[#12552e] text-white shrink-0 w-full sm:w-auto"
              >
                <CreditCard className="h-4 w-4 mr-1.5" />
                Record Payment
              </Button>
            )}
          </Card>

          {/* Credit Payments & Allocations */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Recorded Customer Payments ({payments.length})
            </h3>

            {payments.length === 0 ? (
              <Card className="p-6 text-center border-slate-200 bg-white text-xs text-slate-500">
                No credit collection payment vouchers recorded yet.
              </Card>
            ) : (
              <div className="space-y-2.5">
                {payments.map((pay) => (
                  <Card
                    key={pay.id}
                    className="p-4 border-slate-200 bg-white space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900">
                            {pay.paymentNumber}
                          </span>
                          <Badge
                            className={
                              pay.status === "REVERSED"
                                ? "bg-red-50 text-red-700 border border-red-200 text-[10px]"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]"
                            }
                          >
                            {pay.status === "REVERSED" ? "Reversed" : "Recorded"}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {formatDateIST(pay.paymentDate)} • {pay.paymentMethod}
                          {pay.transactionReference
                            ? ` • Ref: ${pay.transactionReference}`
                            : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-base font-bold text-[#176B3A] tabular-nums block">
                          {formatCurrency(pay.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedPayment(pay as unknown as ICustomerPayment)
                          }
                          className="text-[11px] font-semibold text-[#176B3A] hover:underline"
                        >
                          View Details
                        </button>
                      </div>
                    </div>

                    {/* Allocation Breakdown */}
                    <div className="rounded-md bg-slate-50 border border-slate-200 p-2.5 text-xs space-y-1">
                      <p className="font-semibold text-slate-700">
                        Invoice Allocations:
                      </p>
                      {pay.allocations.length > 0 ? (
                        pay.allocations.map((al, i) => (
                          <div
                            key={`${pay.id}-al-${i}`}
                            className="flex justify-between text-slate-700"
                          >
                            <Link
                              href={`/billing/${al.saleId}`}
                              className="font-medium text-[#176B3A] hover:underline"
                            >
                              {al.invoiceNumber}
                            </Link>
                            <span className="tabular-nums font-medium">
                              {formatCurrency(al.allocatedAmount)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="text-slate-500">
                          No specific invoice allocations
                        </p>
                      )}
                      {pay.unallocatedAmount > 0 && (
                        <div className="flex justify-between text-amber-700 pt-1 border-t border-slate-200">
                          <span>Unallocated Amount</span>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(pay.unallocatedAmount)}
                          </span>
                        </div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Counter Payments on Invoices */}
          {counterPayments.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Upfront Billing Counter Payments ({counterPayments.length})
              </h3>
              <Card className="overflow-hidden border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Date</th>
                        <th className="px-4 py-2.5 font-medium">
                          Related Invoice
                        </th>
                        <th className="px-4 py-2.5 font-medium">Method</th>
                        <th className="px-4 py-2.5 font-medium">Reference</th>
                        <th className="px-4 py-2.5 font-medium text-right">
                          Amount Paid
                        </th>
                        <th className="px-4 py-2.5 font-medium text-right">
                          Remaining Balance
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {counterPayments.map((cp) => (
                        <tr key={cp.id}>
                          <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                            {formatDateIST(cp.paymentDate)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Link
                              href={`/billing/${cp.saleId}`}
                              className="font-semibold text-[#176B3A] hover:underline"
                            >
                              {cp.invoiceNumber}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {cp.paymentMethod}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">
                            {cp.transactionReference || "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-[#176B3A] tabular-nums">
                            {formatCurrency(cp.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium text-slate-800 tabular-nums">
                            {formatCurrency(cp.remainingBalance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* TAB 4B: ADVANCE HISTORY */}
      {activeTab === "advance" && (
        <div className="space-y-4">
          <Card className="p-4 sm:p-5 border-emerald-200 bg-emerald-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 block">
                Available Advance
              </span>
              <span className="text-2xl font-bold text-[#176B3A] tabular-nums">
                {formatCurrency(summary.availableAdvance ?? 0)}
              </span>
              <span className="text-xs text-slate-600 block mt-0.5">
                Automatically adjusted against future product and rental bills.
                Separate from Outstanding Balance (
                <strong>{formatCurrency(summary.outstandingBalance)}</strong>).
              </span>
            </div>
            <Button
              type="button"
              onClick={() => setAdvanceOpen(true)}
              className="bg-[#176B3A] hover:bg-[#12552e] text-white shrink-0 w-full sm:w-auto"
            >
              <Wallet className="h-4 w-4 mr-1.5" />
              Receive Advance
            </Button>
          </Card>

          {advanceDeposits.length === 0 ? (
            <Card className="p-8 border-slate-200 bg-white">
              <EmptyState
                icon={<Wallet className="h-8 w-8 text-slate-400" />}
                title="No advance deposits recorded"
                description="Use Receive Advance to record a customer deposit before invoicing."
                action={
                  <Button
                    type="button"
                    onClick={() => setAdvanceOpen(true)}
                    className="bg-[#176B3A] hover:bg-[#12552e] text-white"
                  >
                    <Wallet className="h-4 w-4 mr-1.5" />
                    Receive Advance
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {advanceDeposits.map((adv) => (
                <Card
                  key={adv.id}
                  className="p-4 border-slate-200 bg-white space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900">
                          {adv.paymentNumber}
                        </span>
                        <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                          {adv.remainingAdvanceAmount > 0
                            ? "Available"
                            : "Fully Used"}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatDateIST(adv.paymentDate)} • {adv.paymentMethod}
                        {adv.transactionReference
                          ? ` • Ref: ${adv.transactionReference}`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <span className="text-base font-bold text-[#176B3A] tabular-nums block">
                        {formatCurrency(adv.amount)}
                      </span>
                      <span className="text-slate-600">
                        {(adv.settledOutstandingAmount || 0) > 0 && (
                          <>
                            Settled Due:{" "}
                            <strong>
                              {formatCurrency(adv.settledOutstandingAmount || 0)}
                            </strong>{" "}
                            •{" "}
                          </>
                        )}
                        Used: <strong>{formatCurrency(adv.amountUsed)}</strong>{" "}
                        • Remaining:{" "}
                        <strong className="text-[#176B3A]">
                          {formatCurrency(adv.remainingAdvanceAmount)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {adv.allocations && adv.allocations.length > 0 && (
                    <div className="rounded-md bg-amber-50/70 border border-amber-200 p-2.5 text-xs space-y-1">
                      <p className="font-semibold text-amber-900">
                        Settled Existing Outstanding Invoices:
                      </p>
                      {adv.allocations.map((al, idx) => (
                        <div
                          key={`${adv.id}-al-${idx}`}
                          className="flex items-center justify-between text-amber-950"
                        >
                          <Link
                            href={`/billing/${al.saleId}`}
                            className="font-medium text-[#176B3A] hover:underline"
                          >
                            {al.invoiceNumber}
                          </Link>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(al.allocatedAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {adv.advanceUsage.length > 0 && (
                    <div className="rounded-md bg-slate-50 border border-slate-200 p-2.5 text-xs space-y-1">
                      <p className="font-semibold text-slate-700">
                        Applied to Invoices:
                      </p>
                      {adv.advanceUsage.map((u, idx) => (
                        <div
                          key={`${adv.id}-u-${idx}`}
                          className="flex items-center justify-between text-slate-700"
                        >
                          <div>
                            <Link
                              href={`/billing/${u.saleId}`}
                              className="font-medium text-[#176B3A] hover:underline"
                            >
                              {u.invoiceNumber}
                            </Link>
                            <span className="text-slate-500 ml-2">
                              ({formatDateIST(u.usedAt || u.invoiceDate)})
                            </span>
                          </div>
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(u.amountUsed)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {adv.notes && (
                    <p className="text-xs text-slate-600">{adv.notes}</p>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: COMPLETE ACTIVITY TIMELINE */}
      {activeTab === "activity" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "PURCHASE", label: "Purchases" },
                { key: "RENTAL", label: "Rentals" },
                { key: "PAYMENT", label: "Payments" },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setActivityFilter(chip.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  activityFilter === chip.key
                    ? "bg-[#176B3A] text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {filteredTimeline.length === 0 ? (
            <Card className="p-8 border-slate-200 bg-white">
              <EmptyState
                icon={<Clock className="h-8 w-8 text-slate-400" />}
                title="No activity found"
                description="No matching activity events for the selected filter."
              />
            </Card>
          ) : (
            <div className="space-y-2.5">
              {filteredTimeline.map((act) => {
                const matchedRental = act.rentalId
                  ? rentals.find((r) => (r._id || r.id) === act.rentalId)
                  : undefined;

                return (
                  <Card
                    key={act.id}
                    className="p-3.5 sm:p-4 border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          className={
                            act.category === "PURCHASE"
                              ? "bg-blue-50 text-blue-700 border border-blue-200 text-[10px]"
                              : act.category === "RENTAL"
                                ? "bg-amber-50 text-amber-700 border border-amber-200 text-[10px]"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]"
                          }
                        >
                          {act.type.replace("_", " ")}
                        </Badge>
                        <span className="text-xs text-slate-500">
                          {formatDateIST(act.timestamp)}{" "}
                          {formatTimeIST(act.timestamp)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">
                        {act.title}
                      </p>
                      <p className="text-xs text-slate-600">
                        {act.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      {act.amount !== undefined && (
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          {formatCurrency(act.amount)}
                        </span>
                      )}
                      {act.linkHref ? (
                        <Link
                          href={act.linkHref}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 h-8 text-xs font-semibold text-[#176B3A] hover:bg-emerald-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Open
                        </Link>
                      ) : matchedRental ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setAgreementRental(matchedRental)}
                          className="h-8 text-xs"
                        >
                          <FileText className="h-3.5 w-3.5 mr-1" />
                          Agreement
                        </Button>
                      ) : null}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Dialogs */}
      <CustomerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        customer={customer}
        onSuccess={() => loadProfile()}
      />

      <RecordRepaymentDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        customerId={customer._id || customer.id || id}
        customerName={customer.name}
        customerPhone={customer.phone}
        currentOutstanding={summary.outstandingBalance}
        onSuccess={() => loadProfile()}
      />

      <ReceiveAdvanceDialog
        open={advanceOpen}
        onOpenChange={setAdvanceOpen}
        customerId={customer._id || customer.id || id}
        customerName={customer.name}
        customerPhone={customer.phone}
        currentAdvance={summary.availableAdvance ?? 0}
        currentOutstanding={summary.outstandingBalance}
        onSuccess={() => loadProfile()}
      />

      {selectedPayment && (
        <PaymentDetailsDialog
          open={Boolean(selectedPayment)}
          onOpenChange={(open) => {
            if (!open) setSelectedPayment(null);
          }}
          payment={selectedPayment}
        />
      )}

      <RentalAgreementDialog
        rental={agreementRental}
        shop={shop}
        onClose={() => setAgreementRental(null)}
      />
    </div>
  );
}
