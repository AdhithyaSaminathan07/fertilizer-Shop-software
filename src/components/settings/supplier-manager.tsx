"use client";

import * as React from "react";
import { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import {
  Truck,
  Plus,
  Search,
  Edit2,
  Archive,
  Phone,
  Mail,
  MapPin,
  Building2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  ChevronRight,
  Filter,
  ClipboardList,
  CreditCard,
  Wallet,
} from "lucide-react";
import { RecordPaymentDialog } from "@/components/supplier-payments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import type { ISupplier, SupplierStatus } from "@/types/supplier";

export function SupplierManager() {
  const toast = useToast();
  const [suppliers, setSuppliers] = useState<ISupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<SupplierStatus | "ALL">("ACTIVE");
  const [refreshKey, setRefreshKey] = useState(0);

  // Summary stats
  const [stats, setStats] = useState({
    totalSuppliers: 0,
    activeSuppliers: 0,
    totalOutstanding: 0,
    totalGrossOutstanding: 0,
    totalAvailableAdvance: 0,
    totalNetPayable: 0,
  });

  // Dialog states
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<ISupplier | null>(null);
  const [paymentSupplier, setPaymentSupplier] = useState<ISupplier | null>(null);

  // Form states
  const [formName, setFormName] = useState("");
  const [formContactPerson, setFormContactPerson] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formGstin, setFormGstin] = useState("");
  const [formStreet, setFormStreet] = useState("");
  const [formCity, setFormCity] = useState("");
  const [formStateVal, setFormStateVal] = useState("Tamil Nadu");
  const [formPincode, setFormPincode] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formStatus, setFormStatus] = useState<SupplierStatus>("ACTIVE");
  const [formError, setFormError] = useState("");
  const [isPending, startTransition] = useTransition();

  // Load suppliers list
  useEffect(() => {
    let isMounted = true;
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (statusFilter !== "ALL") params.set("status", statusFilter);

    fetch(`/api/suppliers?${params.toString()}`, {
      credentials: "same-origin",
    })
      .then((res) => res.json())
      .then((data) => {
        if (isMounted) {
          if (data.success && data.data) {
            setSuppliers(data.data.suppliers || []);
            if (data.data.summary) {
              setStats(data.data.summary);
            }
          }
          setLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [search, statusFilter, refreshKey]);

  const resetForm = () => {
    setFormName("");
    setFormContactPerson("");
    setFormPhone("");
    setFormEmail("");
    setFormGstin("");
    setFormStreet("");
    setFormCity("");
    setFormStateVal("Tamil Nadu");
    setFormPincode("");
    setFormNotes("");
    setFormStatus("ACTIVE");
    setFormError("");
  };

  const handleOpenAdd = () => {
    resetForm();
    setIsAddOpen(true);
  };

  const handleOpenEdit = (sup: ISupplier) => {
    setSelectedSupplier(sup);
    setFormName(sup.name);
    setFormContactPerson(sup.contactPerson || "");
    setFormPhone(sup.phone);
    setFormEmail(sup.email || "");
    setFormGstin(sup.gstin || "");
    setFormStreet(sup.address?.street || "");
    setFormCity(sup.address?.city || "");
    setFormStateVal(sup.address?.state || "Tamil Nadu");
    setFormPincode(sup.address?.pincode || "");
    setFormNotes(sup.notes || "");
    setFormStatus(sup.status);
    setFormError("");
    setIsEditOpen(true);
  };

  const handleOpenArchive = (sup: ISupplier) => {
    setSelectedSupplier(sup);
    setFormError("");
    setIsArchiveOpen(true);
  };

  const handleSaveAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    startTransition(async () => {
      try {
        const payload = {
          name: formName,
          contactPerson: formContactPerson || undefined,
          phone: formPhone,
          email: formEmail || undefined,
          gstin: formGstin || undefined,
          address: {
            street: formStreet || undefined,
            city: formCity || undefined,
            state: formStateVal || undefined,
            pincode: formPincode || undefined,
          },
          notes: formNotes || undefined,
          status: formStatus,
        };

        const res = await fetch("/api/suppliers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          const msg = data.error || "Failed to create supplier";
          setFormError(msg);
          toast.error(msg);
          return;
        }

        setIsAddOpen(false);
        toast.success(`Supplier "${formName}" created.`);
        resetForm();
        setRefreshKey((k) => k + 1);
      } catch {
        setFormError("A network error occurred while creating the supplier");
      }
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;
    setFormError("");

    startTransition(async () => {
      try {
        const payload = {
          name: formName,
          contactPerson: formContactPerson || undefined,
          phone: formPhone,
          email: formEmail || undefined,
          gstin: formGstin || undefined,
          address: {
            street: formStreet || undefined,
            city: formCity || undefined,
            state: formStateVal || undefined,
            pincode: formPincode || undefined,
          },
          notes: formNotes || undefined,
          status: formStatus,
        };

        const res = await fetch(`/api/suppliers/${selectedSupplier.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          const msg = data.error || "Failed to update supplier";
          setFormError(msg);
          toast.error(msg);
          return;
        }

        setIsEditOpen(false);
        toast.success(`Supplier "${formName}" updated.`);
        resetForm();
        setRefreshKey((k) => k + 1);
      } catch {
        setFormError("A network error occurred while updating the supplier");
      }
    });
  };

  const handleConfirmArchive = async () => {
    if (!selectedSupplier) return;
    setFormError("");

    startTransition(async () => {
      try {
        const res = await fetch(`/api/suppliers/${selectedSupplier.id}`, {
          method: "DELETE",
          credentials: "same-origin",
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          const msg = data.error || "Failed to archive supplier";
          setFormError(msg);
          toast.error(msg);
          return;
        }

        const archivedName = selectedSupplier.name;
        setIsArchiveOpen(false);
        setSelectedSupplier(null);
        toast.success(`Supplier "${archivedName}" archived.`);
        setRefreshKey((k) => k + 1);
      } catch {
        setFormError("A network error occurred while archiving the supplier");
      }
    });
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
    }).format(amount || 0);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Suppliers
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Manage supplier profiles, invoice payables, advances, and payments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/purchases">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ClipboardList className="h-4 w-4" />
              <span>Purchase Orders</span>
            </Button>
          </Link>
          <Button
            onClick={() => setRefreshKey((k) => k + 1)}
            variant="outline"
            size="sm"
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button
            onClick={handleOpenAdd}
            variant="primary"
            size="sm"
            className="gap-1.5 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Add Supplier</span>
          </Button>
        </div>
      </div>

      {/* KPI Metric Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 lg:gap-3">
        {/* 1. Total Suppliers */}
        <Card className="border-slate-200/80 bg-white shadow-xs">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Suppliers
              </p>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <Building2 className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-1.5 text-lg font-bold text-slate-900 sm:text-xl">
              {stats.totalSuppliers}
            </p>
          </CardContent>
        </Card>

        {/* 2. Active Suppliers */}
        <Card className="border-slate-200/80 bg-white shadow-xs">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Active Suppliers
              </p>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Truck className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-1.5 text-lg font-bold text-emerald-700 sm:text-xl">
              {stats.activeSuppliers}
            </p>
          </CardContent>
        </Card>

        {/* 3. Gross Outstanding */}
        <Card className="border-amber-200/80 bg-white shadow-xs">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                Gross Outstanding
              </p>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <CreditCard className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-1.5 truncate text-base font-bold text-amber-700 sm:text-xl">
              {formatCurrency(stats.totalGrossOutstanding ?? stats.totalOutstanding)}
            </p>
          </CardContent>
        </Card>

        {/* 4. Available Supplier Advances */}
        <Card className="border-emerald-200/80 bg-white shadow-xs">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                Available Advances
              </p>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Wallet className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-1.5 truncate text-base font-bold text-emerald-700 sm:text-xl">
              {formatCurrency(stats.totalAvailableAdvance)}
            </p>
          </CardContent>
        </Card>

        {/* 5. Net Payable */}
        <Card className="col-span-2 border-slate-200/80 bg-white shadow-xs sm:col-span-1">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Net Payable
              </p>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-1.5 truncate text-base font-bold text-slate-900 sm:text-xl">
              {formatCurrency(stats.totalNetPayable)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <Card className="border-slate-200/80 bg-white shadow-xs">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by company name, contact, phone, or GSTIN..."
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {(["ACTIVE", "ALL", "INACTIVE", "ARCHIVED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    statusFilter === st
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st === "ALL" ? "All Suppliers" : st === "ACTIVE" ? "Active" : st === "INACTIVE" ? "Inactive" : "Archived"}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Suppliers Table & Mobile Cards */}
      {loading ? (
        <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col items-center gap-2">
            <RefreshCw className="h-6 w-6 animate-spin text-emerald-700" />
            <p className="text-sm font-medium text-slate-500">Loading suppliers...</p>
          </div>
        </div>
      ) : suppliers.length === 0 ? (
        <Card className="border-slate-200 bg-white">
          <CardContent className="py-12">
            <EmptyState
              icon={<Truck className="h-12 w-12 text-slate-300" />}
              title="No suppliers found"
              description={
                search
                  ? `No suppliers matched your search query "${search}". Try adjusting your filters.`
                  : "No supplier records found in this category. Register your first fertilizer or pesticide vendor."
              }
              action={
                <Button onClick={handleOpenAdd} variant="primary" size="sm" className="mt-4 gap-2">
                  <Plus className="h-4 w-4" />
                  <span>Register First Supplier</span>
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile & Tablet Card List (< lg) */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
            {suppliers.map((sup) => {
              const gross = Math.max(0, sup.outstandingBalance || 0);
              const adv = Math.max(0, sup.advanceBalance || 0);
              const netPayable = Math.max(0, gross - adv);
              const excessAdv = Math.max(0, adv - gross);

              return (
                <Card key={sup.id} className="border-slate-200 bg-white shadow-xs">
                  <CardContent className="p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link href={`/suppliers/${sup.id}`} className="block truncate font-semibold text-slate-900 hover:text-emerald-700">
                          {sup.name}
                        </Link>
                        {sup.contactPerson && (
                          <p className="truncate text-xs text-slate-500">{sup.contactPerson}</p>
                        )}
                      </div>
                      <Badge
                        variant={
                          sup.status === "ACTIVE"
                            ? "success"
                            : sup.status === "INACTIVE"
                            ? "neutral"
                            : "danger"
                        }
                        size="sm"
                      >
                        {sup.status}
                      </Badge>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <a href={`tel:${sup.phone}`} className="flex items-center gap-1 text-emerald-700 hover:underline">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        <span>{sup.phone}</span>
                      </a>
                      {sup.gstin && (
                        <span className="font-mono text-[11px] text-slate-600">{sup.gstin}</span>
                      )}
                      {sup.address?.city && (
                        <span className="flex items-center gap-1 text-slate-500">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {sup.address.city}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Gross Due
                        </p>
                        <p className="mt-0.5 truncate text-xs font-bold text-amber-700 sm:text-sm">
                          {formatCurrency(gross)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Advance
                        </p>
                        <p className="mt-0.5 truncate text-xs font-bold text-emerald-700 sm:text-sm">
                          {formatCurrency(adv)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Net Payable
                        </p>
                        <p className="mt-0.5 truncate text-xs font-bold text-slate-900 sm:text-sm">
                          {formatCurrency(netPayable)}
                        </p>
                      </div>
                    </div>

                    {excessAdv > 0 && (
                      <p className="mt-1.5 text-[11px] font-medium text-emerald-700">
                        Excess Advance: {formatCurrency(excessAdv)}
                      </p>
                    )}

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <div className="flex items-center gap-1.5">
                        <Link href={`/suppliers/${sup.id}`}>
                          <Button size="sm" variant="outline" className="h-8 gap-1 px-2.5 text-xs">
                            <span>View</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenEdit(sup)}
                          className="h-8 px-2.5 text-xs"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => setPaymentSupplier(sup)}
                        className="h-8 gap-1 px-2.5 text-xs"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Record Payment</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Desktop Table View (>= lg) */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80">
                  <TableHead className="font-semibold text-slate-700">Supplier</TableHead>
                  <TableHead className="font-semibold text-slate-700">Contact</TableHead>
                  <TableHead className="font-semibold text-slate-700">GSTIN / City</TableHead>
                  <TableHead className="text-right font-semibold text-slate-700">Gross Outstanding</TableHead>
                  <TableHead className="text-right font-semibold text-slate-700">Available Advance</TableHead>
                  <TableHead className="text-right font-semibold text-slate-700">Net Payable</TableHead>
                  <TableHead className="font-semibold text-slate-700">Status</TableHead>
                  <TableHead className="text-right font-semibold text-slate-700">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suppliers.map((sup) => {
                  const gross = Math.max(0, sup.outstandingBalance || 0);
                  const adv = Math.max(0, sup.advanceBalance || 0);
                  const netPayable = Math.max(0, gross - adv);
                  const excessAdv = Math.max(0, adv - gross);

                  return (
                    <TableRow key={sup.id} className="hover:bg-slate-50/60">
                      <TableCell>
                        <Link href={`/suppliers/${sup.id}`} className="group block">
                          <p className="font-semibold text-slate-900 group-hover:text-emerald-700">
                            {sup.name}
                          </p>
                          {sup.contactPerson && (
                            <p className="text-xs text-slate-500">{sup.contactPerson}</p>
                          )}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-medium text-slate-800">{sup.phone}</p>
                        {sup.email && (
                          <p className="text-xs text-slate-500">{sup.email}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        {sup.gstin ? (
                          <span className="font-mono text-xs font-semibold text-slate-800">
                            {sup.gstin}
                          </span>
                        ) : (
                          <span className="text-xs italic text-slate-400">Unregistered</span>
                        )}
                        {sup.address?.city && (
                          <p className="text-xs text-slate-500">
                            {sup.address.city}, {sup.address.state || "TN"}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="font-semibold text-amber-700">
                          {formatCurrency(gross)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="font-semibold text-emerald-700">
                          {formatCurrency(adv)}
                        </span>
                        {excessAdv > 0 && (
                          <p className="text-[11px] font-medium text-emerald-600">
                            Excess: {formatCurrency(excessAdv)}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="font-bold text-slate-900">
                          {formatCurrency(netPayable)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            sup.status === "ACTIVE"
                              ? "success"
                              : sup.status === "INACTIVE"
                              ? "neutral"
                              : "danger"
                          }
                          size="sm"
                        >
                          {sup.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link href={`/suppliers/${sup.id}`}>
                            <Button size="sm" variant="outline" className="h-8 gap-1 px-2.5 text-xs">
                              <span>View</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenEdit(sup)}
                            className="h-8 px-2 text-xs"
                            title="Edit Supplier"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => setPaymentSupplier(sup)}
                            className="h-8 gap-1 px-2.5 text-xs"
                            title="Record Supplier Payment"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Pay</span>
                          </Button>
                          {sup.status !== "ARCHIVED" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenArchive(sup)}
                              className="h-8 px-2 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              title="Archive Supplier"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {/* Add Supplier Modal */}
      <Dialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title="Add New Supplier"
        description="Register a new manufacturer, authorized dealer, or agricultural goods distributor."
      >
        <form onSubmit={handleSaveAdd} className="space-y-4">
          {formError && (
            <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Supplier Company Name *
              </label>
              <Input
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. IFFCO Limited / Coromandel International"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Contact Person Name
              </label>
              <Input
                value={formContactPerson}
                onChange={(e) => setFormContactPerson(e.target.value)}
                placeholder="e.g. K. Senthil Kumar"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Primary Phone Number *
              </label>
              <Input
                required
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="e.g. 9876543210"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <Input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="e.g. accounts@supplier.com"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                GSTIN (15 Digits)
              </label>
              <Input
                value={formGstin}
                onChange={(e) => setFormGstin(e.target.value.toUpperCase())}
                placeholder="e.g. 33AAAAA0000A1Z5"
                maxLength={15}
                className="font-mono uppercase"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Street / Area Address
              </label>
              <Input
                value={formStreet}
                onChange={(e) => setFormStreet(e.target.value)}
                placeholder="e.g. 144, Agri Market Complex, Bypass Road"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                City / Town
              </label>
              <Input
                value={formCity}
                onChange={(e) => setFormCity(e.target.value)}
                placeholder="e.g. Namakkal / Salem"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  State
                </label>
                <Input
                  value={formStateVal}
                  onChange={(e) => setFormStateVal(e.target.value)}
                  placeholder="Tamil Nadu"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pincode
                </label>
                <Input
                  value={formPincode}
                  onChange={(e) => setFormPincode(e.target.value)}
                  placeholder="637001"
                  maxLength={6}
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Notes & Terms
              </label>
              <Input
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="e.g. Net 30 payment terms; Authorized distributor for Urea"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isPending}
            >
              {isPending ? "Registering..." : "Create Supplier"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Edit Supplier Modal */}
      <Dialog
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        title="Edit Supplier Details"
        description={`Update registration information for ${selectedSupplier?.name}.`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          {formError && (
            <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Supplier Company Name *
              </label>
              <Input
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Contact Person Name
              </label>
              <Input
                value={formContactPerson}
                onChange={(e) => setFormContactPerson(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Phone Number *
              </label>
              <Input
                required
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <Input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                GSTIN (15 Digits)
              </label>
              <Input
                value={formGstin}
                onChange={(e) => setFormGstin(e.target.value.toUpperCase())}
                maxLength={15}
                className="font-mono uppercase"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Supplier Status
              </label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as SupplierStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Street Address
              </label>
              <Input
                value={formStreet}
                onChange={(e) => setFormStreet(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                City
              </label>
              <Input
                value={formCity}
                onChange={(e) => setFormCity(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  State
                </label>
                <Input
                  value={formStateVal}
                  onChange={(e) => setFormStateVal(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pincode
                </label>
                <Input
                  value={formPincode}
                  onChange={(e) => setFormPincode(e.target.value)}
                  maxLength={6}
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Notes
              </label>
              <Input
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsEditOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isPending}
            >
              {isPending ? "Updating..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Archive Supplier Confirmation Modal */}
      <Dialog
        open={isArchiveOpen}
        onOpenChange={setIsArchiveOpen}
        title="Archive Supplier"
        description={`Are you sure you want to archive ${selectedSupplier?.name}?`}
      >
        <div className="space-y-4">
          {formError && (
            <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            <p className="font-semibold">Important Archive Policy:</p>
            <p className="mt-1">
              Archiving hides the supplier from active purchase selection while preserving all historical order invoices.
              Suppliers with an outstanding payable balance cannot be archived until fully settled.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsArchiveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isPending}
              onClick={handleConfirmArchive}
            >
              {isPending ? "Archiving..." : "Confirm Archive"}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Record Supplier Payment Dialog */}
      {paymentSupplier && (
        <RecordPaymentDialog
          open={!!paymentSupplier}
          onOpenChange={(open) => {
            if (!open) setPaymentSupplier(null);
          }}
          supplierId={paymentSupplier.id}
          supplierName={paymentSupplier.name}
          availableAdvance={paymentSupplier.advanceBalance}
          onSuccess={() => {
            setRefreshKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
