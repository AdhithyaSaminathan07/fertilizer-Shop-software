"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Wrench,
  Plus,
  Trash2,
  RotateCcw,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Calendar,
  Phone,
  User,
  FileText,
  Settings,
  Receipt,
  Search,
  X,
  Check,
  UserPlus,
  ShoppingCart,
  ArrowRight,
  Clock,
  CreditCard,
  Banknote,
  Smartphone,
  BookOpenText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { QuickCustomerDialog } from "@/components/billing/quick-customer-dialog";
import {
  getKolkataTodayYmd,
  toKolkataYmd,
  calculateRentalDaysSafe,
} from "@/lib/rental-date";
import {
  RentalAgreementDialog,
  type RentalShopDetails,
  getRentalItemsList,
  formatRentalDateIST,
  formatRentalCurrency,
} from "@/components/rentals/rental-agreement-dialog";
import type { ICustomer } from "@/types/customer";
import type { ISale, SalePaymentMethod } from "@/types/sale";
import type {
  IEquipmentRental,
  IRentalEquipment,
  EquipmentReturnCondition,
} from "@/types/rental";

interface SelectedRentalEquipmentItem {
  equipmentId: string;
  name: string;
  code?: string;
  dailyRate: string;
}

interface ReturnItemRowState {
  equipmentId: string;
  name: string;
  code?: string;
  dailyRate: number;
  returnDate: string;
  returnCondition: EquipmentReturnCondition;
}

type EquipmentAvailabilityFilter = "ALL" | "AVAILABLE" | "RENTED";

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

interface RentModeWorkspaceProps {
  onCreateBill?: (rental: IEquipmentRental) => void;
  onReturnComplete?: (sale: ISale | null, rental: IEquipmentRental) => void;
}

export function RentModeWorkspace({
  onReturnComplete,
}: RentModeWorkspaceProps) {
  const toast = useToast();

  const [equipment, setEquipment] = useState<IRentalEquipment[]>([]);
  const [activeRentals, setActiveRentals] = useState<IEquipmentRental[]>([]);
  const [shop, setShop] = useState<RentalShopDetails>({
    shopName: "KASI Agri Agencies",
  });
  const [loading, setLoading] = useState(true);

  // Discovery Search & Filter
  const [equipmentSearch, setEquipmentSearch] = useState("");
  const [availabilityFilter, setAvailabilityFilter] =
    useState<EquipmentAvailabilityFilter>("ALL");

  // Rental Cart & Checkout State
  const [selectedItems, setSelectedItems] = useState<
    SelectedRentalEquipmentItem[]
  >([]);
  const [mobileRentalSheetOpen, setMobileRentalSheetOpen] = useState(false);

  // Customer Details State
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [matchingCustomers, setMatchingCustomers] = useState<ICustomer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<ICustomer | null>(
    null
  );
  const [showQuickCustomerModal, setShowQuickCustomerModal] = useState(false);

  // Rental Issue State
  const [issueDate, setIssueDate] = useState(() => getKolkataTodayYmd());
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [lastIssuedRental, setLastIssuedRental] =
    useState<IEquipmentRental | null>(null);

  // Return Equipment Dialog State
  const [returningRental, setReturningRental] =
    useState<IEquipmentRental | null>(null);
  const [returnItemRows, setReturnItemRows] = useState<ReturnItemRowState[]>(
    []
  );
  const [returnNotes, setReturnNotes] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);

  // Return Payment State (matches Sales Billing)
  const [returnCustomer, setReturnCustomer] = useState<ICustomer | null>(null);
  const [returnPaymentMode, setReturnPaymentMode] =
    useState<SalePaymentMethod>("CASH");
  const [returnSplitAllocations, setReturnSplitAllocations] = useState<
    Array<{ method: "CASH" | "UPI" | "CREDIT"; amount: number | "" }>
  >([]);
  const [returnUpiRef, setReturnUpiRef] = useState("");

  // Agreement Dialog State
  const [agreementRental, setAgreementRental] =
    useState<IEquipmentRental | null>(null);

  const loadRentData = useCallback(async () => {
    setLoading(true);
    try {
      const [eqRes, rntRes, setRes] = await Promise.all([
        fetch("/api/rental-equipment", { cache: "no-store" }),
        fetch("/api/rentals?status=ACTIVE", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);

      const [eqJson, rntJson, setJson] = await Promise.all([
        eqRes.json(),
        rntRes.json(),
        setRes.json().catch(() => null),
      ]);

      if (eqRes.ok && eqJson?.success) {
        setEquipment(eqJson.data?.equipment || []);
      }
      if (rntRes.ok && rntJson?.success) {
        setActiveRentals(rntJson.data?.rentals || []);
      }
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
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to load rental data",
        "Error"
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadRentData();
  }, [loadRentData]);

  // Debounced customer autocomplete
  useEffect(() => {
    const q = customerSearch.trim();
    if (q.length < 2) {
      setMatchingCustomers([]);
      return;
    }

    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/customers?autocomplete=true&search=${encodeURIComponent(q)}`
        );
        const data = await res.json();
        if (!ignore && res.ok && data.data?.customers) {
          setMatchingCustomers(data.data.customers);
        }
      } catch {
        // Ignore transient search error
      }
    }, 250);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [customerSearch]);

  const activeEquipmentList = useMemo(
    () => equipment.filter((item) => item.status === "ACTIVE"),
    [equipment]
  );

  const availableEquipment = useMemo(
    () =>
      activeEquipmentList.filter((item) => item.availability === "AVAILABLE"),
    [activeEquipmentList]
  );

  const filteredEquipment = useMemo(() => {
    const q = equipmentSearch.trim().toLowerCase();
    return activeEquipmentList.filter((item) => {
      if (
        availabilityFilter === "AVAILABLE" &&
        item.availability !== "AVAILABLE"
      ) {
        return false;
      }
      if (availabilityFilter === "RENTED" && item.availability !== "RENTED") {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.code || "").toLowerCase().includes(q) ||
        (item.notes || "").toLowerCase().includes(q)
      );
    });
  }, [activeEquipmentList, availabilityFilter, equipmentSearch]);

  const selectedIds = useMemo(
    () => new Set(selectedItems.map((item) => item.equipmentId)),
    [selectedItems]
  );

  const combinedDailyTotal = useMemo(
    () =>
      Math.round(
        selectedItems.reduce((sum, it) => {
          const parsed = Number(it.dailyRate);
          return sum + (Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
        }, 0) * 100
      ) / 100,
    [selectedItems]
  );

  const addEquipmentToCart = (item: IRentalEquipment) => {
    const id = item._id || item.id;
    if (item.status !== "ACTIVE" || item.availability !== "AVAILABLE") return;
    setIssueError(null);
    setSelectedItems((prev) => {
      if (prev.some((x) => x.equipmentId === id)) return prev;
      return [
        ...prev,
        {
          equipmentId: id,
          name: item.name,
          code: item.code,
          dailyRate: String(item.dailyRate),
        },
      ];
    });
  };

  const removeEquipmentFromCart = (equipmentId: string) => {
    setIssueError(null);
    setSelectedItems((prev) =>
      prev.filter((item) => item.equipmentId !== equipmentId)
    );
  };

  const clearRentalCart = () => {
    setIssueError(null);
    setSelectedItems([]);
  };

  const updateEquipmentRate = (equipmentId: string, value: string) => {
    setIssueError(null);
    setSelectedItems((prev) =>
      prev.map((item) =>
        item.equipmentId === equipmentId ? { ...item, dailyRate: value } : item
      )
    );
  };

  const handleSelectExistingCustomer = (cust: ICustomer) => {
    setSelectedCustomer(cust);
    setCustomerName(cust.name);
    setCustomerPhone(cust.phone || "");
    setCustomerSearch("");
    setMatchingCustomers([]);
    setIssueError(null);
  };

  const handleIssueRental = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (issuing) return;

    const trimmedName = customerName.trim();
    if (!trimmedName) {
      setIssueError("Customer name is required.");
      return;
    }

    if (selectedItems.length === 0) {
      setIssueError("Please select at least one available equipment item.");
      return;
    }

    const seen = new Set<string>();
    const payloadItems: { equipmentId: string; dailyRate: number }[] = [];
    for (const row of selectedItems) {
      if (seen.has(row.equipmentId)) {
        setIssueError("Duplicate equipment cannot be selected in one rental.");
        return;
      }
      seen.add(row.equipmentId);
      const parsedRate = Number(row.dailyRate);
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        setIssueError(
          "Every selected equipment item must have a daily rate greater than 0."
        );
        return;
      }
      payloadItems.push({
        equipmentId: row.equipmentId,
        dailyRate: parsedRate,
      });
    }

    if (!agreementAccepted) {
      setIssueError(
        "Please confirm the customer responsibility agreement checkbox."
      );
      return;
    }

    setIssueError(null);
    setIssuing(true);
    try {
      const res = await fetch("/api/rentals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: trimmedName,
          customerPhone: customerPhone.trim(),
          issueDate,
          items: payloadItems,
          agreementAccepted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to issue rental");
      }

      const created: IEquipmentRental = json.data.rental;
      setLastIssuedRental(created);
      setCustomerName("");
      setCustomerPhone("");
      setSelectedCustomer(null);
      setCustomerSearch("");
      setIssueDate(getKolkataTodayYmd());
      setSelectedItems([]);
      setAgreementAccepted(false);
      setMobileRentalSheetOpen(false);

      toast.success(
        `${created.rentalNumber} issued (${payloadItems.length} ${
          payloadItems.length === 1 ? "item" : "items"
        }) to ${created.customerName}.`,
        "Rental issued"
      );
      await loadRentData();
    } catch (error) {
      setIssueError(
        error instanceof Error ? error.message : "Failed to issue rental"
      );
    } finally {
      setIssuing(false);
    }
  };

  const openReturnDialog = async (rental: IEquipmentRental) => {
    const today = getKolkataTodayYmd();
    const items = getRentalItemsList(rental);
    const initialRows: ReturnItemRowState[] = items.map((item) => ({
      equipmentId: item.equipmentId,
      name: item.equipmentSnapshot.name,
      code: item.equipmentSnapshot.code,
      dailyRate: item.dailyRate,
      returnDate: today,
      returnCondition: "GOOD",
    }));

    setReturningRental(rental);
    setReturnItemRows(initialRows);
    setReturnNotes("");
    setReturnError(null);
    setReturnCustomer(null);
    setReturnPaymentMode("CASH");
    setReturnSplitAllocations([]);
    setReturnUpiRef("");

    // Auto-lookup matching customer for Advance / Credit support
    const query = (rental.customerPhone || rental.customerName || "").trim();
    if (query) {
      try {
        const res = await fetch(
          `/api/customers?autocomplete=true&search=${encodeURIComponent(query)}`
        );
        const json = await res.json().catch(() => null);
        const list: ICustomer[] = json?.data?.customers || [];
        const cleanPhone = (rental.customerPhone || "").replace(/[\s-]/g, "");
        const matched =
          (cleanPhone
            ? list.find((c) => (c.phone || "").replace(/[\s-]/g, "") === cleanPhone)
            : undefined) ||
          list.find(
            (c) =>
              c.name.trim().toLowerCase() ===
              rental.customerName.trim().toLowerCase()
          );
        if (matched) {
          setReturnCustomer(matched);
        }
      } catch {
        // Non-blocking lookup
      }
    }
  };

  const returnCalculatedRows = useMemo(() => {
    if (!returningRental) return [];
    return returnItemRows.map((row) => {
      const { days } = calculateRentalDaysSafe(
        returningRental.issueDate,
        row.returnDate
      );
      const amount = Math.round(days * row.dailyRate * 100) / 100;
      return {
        ...row,
        rentalDays: days,
        rentalAmount: amount,
      };
    });
  }, [returningRental, returnItemRows]);

  const returnGrandTotal = useMemo(
    () =>
      Math.round(
        returnCalculatedRows.reduce((sum, r) => sum + r.rentalAmount, 0) * 100
      ) / 100,
    [returnCalculatedRows]
  );

  const anyDamagedInReturn = useMemo(
    () => returnItemRows.some((r) => r.returnCondition === "DAMAGED"),
    [returnItemRows]
  );

  // Derived Return Payment & Advance Calculations (matches Sales Billing)
  const returnCustomerAdvance = returnCustomer
    ? round2(Number((returnCustomer as any).advanceBalance ?? 0))
    : 0;
  const returnAdvanceApplied =
    returnCustomerAdvance > 0
      ? round2(Math.min(returnCustomerAdvance, returnGrandTotal))
      : 0;
  const returnPayableAfterAdvance = round2(
    Math.max(0, returnGrandTotal - returnAdvanceApplied)
  );
  const returnCashAmount =
    returnPayableAfterAdvance <= 0
      ? 0
      : returnPaymentMode === "CASH"
      ? returnPayableAfterAdvance
      : returnPaymentMode === "SPLIT"
      ? round2(
          Number(
            returnSplitAllocations.find((a) => a.method === "CASH")?.amount || 0
          )
        )
      : 0;
  const returnUpiAmount =
    returnPayableAfterAdvance <= 0
      ? 0
      : returnPaymentMode === "UPI"
      ? returnPayableAfterAdvance
      : returnPaymentMode === "SPLIT"
      ? round2(
          Number(
            returnSplitAllocations.find((a) => a.method === "UPI")?.amount || 0
          )
        )
      : 0;
  const returnCreditAmount =
    returnPayableAfterAdvance <= 0
      ? 0
      : returnPaymentMode === "CREDIT"
      ? returnPayableAfterAdvance
      : returnPaymentMode === "SPLIT"
      ? round2(
          Number(
            returnSplitAllocations.find((a) => a.method === "CREDIT")?.amount ||
              0
          )
        )
      : 0;

  const returnAllocatedSum = round2(
    returnCashAmount + returnUpiAmount + returnCreditAmount
  );
  const returnPaymentRemaining = round2(
    returnPayableAfterAdvance - returnAllocatedSum
  );
  const isReturnPaymentBalanced =
    returnPayableAfterAdvance <= 0
      ? true
      : returnPaymentMode === "SPLIT"
      ? returnSplitAllocations.length > 0 &&
        Math.abs(returnPaymentRemaining) <= 0.01
      : Math.abs(returnPaymentRemaining) <= 0.01;

  const returnAmountPaidNow = round2(
    returnCashAmount + returnUpiAmount + returnAdvanceApplied
  );
  const returnPaymentStatusLabel =
    returnGrandTotal <= 0
      ? "Paid"
      : returnAdvanceApplied >= returnGrandTotal - 0.01 &&
        returnCashAmount + returnUpiAmount === 0
      ? "Advance Settled"
      : returnCreditAmount <= 0.01
      ? "Paid"
      : returnAmountPaidNow > 0
      ? "Partially Paid"
      : "Credit";

  const hasIdentifiableReturnCustomer = Boolean(
    returnCustomer ||
      (returningRental?.customerPhone &&
        returningRental.customerPhone.trim().length > 0)
  );

  const handleAddReturnSplitMethod = (method: "CASH" | "UPI" | "CREDIT") => {
    setReturnError(null);
    if (method === "CREDIT" && !hasIdentifiableReturnCustomer) {
      setReturnError(
        "Link or register a customer with phone before adding Credit."
      );
      return;
    }
    setReturnSplitAllocations((prev) => {
      if (prev.some((a) => a.method === method)) return prev;
      const currentSum = round2(
        prev.reduce((sum, a) => sum + Number(a.amount || 0), 0)
      );
      const suggested = Math.max(
        0,
        round2(returnGrandTotal - returnAdvanceApplied - currentSum)
      );
      return [...prev, { method, amount: suggested }];
    });
  };

  const handleUpdateReturnSplitAmount = (
    method: "CASH" | "UPI" | "CREDIT",
    rawValue: string
  ) => {
    setReturnError(null);
    if (rawValue === "") {
      setReturnSplitAllocations((prev) =>
        prev.map((a) => (a.method === method ? { ...a, amount: "" } : a))
      );
      return;
    }
    const parsed = parseFloat(rawValue);
    const safeAmount = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    setReturnSplitAllocations((prev) =>
      prev.map((a) => (a.method === method ? { ...a, amount: safeAmount } : a))
    );
  };

  const handleRemoveReturnSplitMethod = (
    method: "CASH" | "UPI" | "CREDIT"
  ) => {
    setReturnError(null);
    setReturnSplitAllocations((prev) => prev.filter((a) => a.method !== method));
    if (method === "UPI") {
      setReturnUpiRef("");
    }
  };

  const handleReturnItemChange = (
    equipmentId: string,
    patch: Partial<Pick<ReturnItemRowState, "returnDate" | "returnCondition">>
  ) => {
    setReturnItemRows((prev) =>
      prev.map((row) =>
        row.equipmentId === equipmentId ? { ...row, ...patch } : row
      )
    );
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningRental || returning) return;

    const issueStr = toKolkataYmd(returningRental.issueDate);
    for (const row of returnItemRows) {
      if (!row.returnDate || row.returnDate < issueStr) {
        setReturnError(
          `Return date for ${row.name} cannot be earlier than issue date.`
        );
        return;
      }
    }

    if (!isReturnPaymentBalanced) {
      setReturnError(
        `Payment breakdown (₹${returnAllocatedSum.toFixed(
          2
        )}) must match payable amount (₹${returnPayableAfterAdvance.toFixed(2)}).`
      );
      return;
    }

    if (returnCreditAmount > 0 && !hasIdentifiableReturnCustomer) {
      setReturnError(
        "Link or register a customer with phone before issuing Credit."
      );
      return;
    }

    setReturnError(null);
    setReturning(true);
    try {
      const rentalId = returningRental._id || returningRental.id;
      const effectiveMethod: SalePaymentMethod =
        returnPayableAfterAdvance <= 0 && returnAdvanceApplied > 0
          ? "ADVANCE"
          : returnPaymentMode;

      const res = await fetch(`/api/rentals/${rentalId}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: returnItemRows.map((row) => ({
            equipmentId: row.equipmentId,
            returnDate: row.returnDate,
            returnCondition: row.returnCondition,
          })),
          amountReceived: 0,
          notes: returnNotes.trim(),
          customerId: returnCustomer?._id || undefined,
          payment: {
            method: effectiveMethod,
            cashAmount: returnCashAmount,
            upiAmount: returnUpiAmount,
            upiReference: returnUpiRef.trim() || undefined,
            creditAmount: returnCreditAmount,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to process equipment return");
      }

      const returnedDoc: IEquipmentRental = json.data.rental;
      const createdSale: ISale | null = json.data.sale || null;

      toast.success(
        anyDamagedInReturn
          ? `${returningRental.rentalNumber} returned & billed. Damaged item(s) marked inactive.`
          : `${returningRental.rentalNumber} returned & invoice issued.`,
        "Return & Payment Complete"
      );
      setReturningRental(null);
      await loadRentData();
      if (onReturnComplete) {
        onReturnComplete(createdSale, returnedDoc);
      }
    } catch (error) {
      setReturnError(
        error instanceof Error ? error.message : "Failed to return equipment"
      );
    } finally {
      setReturning(false);
    }
  };

  const renderRentalCartAndCheckout = (inPopup: boolean) => (
    <div className="space-y-3">
      {/* 1. Rental Cart */}
      <Card className="border-slate-200 shadow-xs overflow-hidden bg-white">
        <CardHeader className="py-2 px-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Wrench className="w-4 h-4 text-[#176B3A]" />
            <CardTitle className="text-xs sm:text-sm font-semibold text-slate-800">
              Rental Cart ({selectedItems.length})
            </CardTitle>
          </div>
          {selectedItems.length > 0 && !inPopup && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearRentalCart}
              className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-7 px-2"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" />
              Clear
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {selectedItems.length === 0 ? (
            <div className="py-5 px-3 text-center text-slate-400 flex flex-col items-center gap-1">
              <Wrench className="w-5 h-5 text-slate-300" />
              <p className="text-xs font-medium text-slate-500">
                No equipment selected. Tap Add on any available item.
              </p>
            </div>
          ) : (
            <div
              className={`divide-y divide-slate-100 ${
                inPopup ? "" : "max-h-[260px] overflow-y-auto"
              }`}
            >
              {selectedItems.map((item) => (
                <div
                  key={item.equipmentId}
                  className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {item.code ? `Code: ${item.code} • ` : ""}Qty: 1 unit
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400">₹</span>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        aria-label={`Daily rate for ${item.name}`}
                        value={item.dailyRate}
                        onChange={(e) =>
                          updateEquipmentRate(item.equipmentId, e.target.value)
                        }
                        className="w-20 h-7 text-right text-xs font-semibold border border-slate-200 rounded-md px-1.5 bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                      />
                      <span className="text-[10px] text-slate-400">/d</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeEquipmentFromCart(item.equipmentId)}
                      aria-label={`Remove ${item.name}`}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Customer + Rental Details + Summary */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs divide-y divide-slate-100">
        {/* Customer Details */}
        <div className="p-2.5 sm:p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-800">
              <User className="w-4 h-4 text-[#176B3A]" />
              <span>Customer Details</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowQuickCustomerModal(true)}
              className="text-xs h-7 px-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5 mr-1" />
              New
            </Button>
          </div>

          {/* Existing Customer Quick Search */}
          {selectedCustomer ? (
            <div className="px-2.5 py-1.5 bg-emerald-50/70 border border-emerald-200 rounded-lg flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-emerald-950 truncate">
                  {selectedCustomer.name}
                </div>
                <div className="text-[11px] text-emerald-800 truncate">
                  {selectedCustomer.phone}
                  {selectedCustomer.village ? ` • ${selectedCustomer.village}` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                aria-label="Unlink selected customer"
                className="text-slate-400 hover:text-slate-600 p-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search existing customer (name/phone)..."
                className="pl-8 h-8 text-xs"
              />
              {matchingCustomers.length > 0 && (
                <div className="absolute z-20 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-36 overflow-y-auto mt-1 divide-y divide-slate-100">
                  {matchingCustomers.map((c) => (
                    <button
                      key={c._id}
                      type="button"
                      onClick={() => handleSelectExistingCustomer(c)}
                      className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 text-xs flex justify-between items-center gap-2"
                    >
                      <span className="font-semibold text-slate-900 truncate">
                        {c.name}
                      </span>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {c.phone}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">
                Customer Name <span className="text-rose-500">*</span>
              </label>
              <Input
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  if (selectedCustomer && e.target.value !== selectedCustomer.name) {
                    setSelectedCustomer(null);
                  }
                }}
                placeholder="Enter customer name"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600">
                Phone (Optional)
              </label>
              <Input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Mobile number"
                className="h-8 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Rental Details & Summary */}
        <div className="p-2.5 sm:p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-xs sm:text-sm text-slate-800 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#176B3A]" />
              Rental Summary
            </span>
            <input
              type="date"
              aria-label="Issue Date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="h-7 text-xs font-medium border border-slate-200 rounded-md px-2 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            />
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-slate-600">
              <span>Selected Equipment</span>
              <span className="font-semibold text-slate-900">
                {selectedItems.length} {selectedItems.length === 1 ? "item" : "items"}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Combined Daily Rate</span>
              <span className="font-bold text-[#176B3A] tabular-nums">
                {formatRentalCurrency(combinedDailyTotal)} / day
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Rental Duration</span>
              <span className="font-medium text-slate-800">
                Calendar Days (Min. 1 day)
              </span>
            </div>
            <div className="border-t border-emerald-200/80 pt-1.5 flex items-center justify-between">
              <span className="font-bold text-emerald-950">
                Estimated (Day 1)
              </span>
              <span className="text-base font-extrabold text-[#176B3A] tabular-nums">
                {formatRentalCurrency(combinedDailyTotal)}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 flex items-start gap-1.5 leading-snug">
            <Clock className="w-3.5 h-3.5 text-[#176B3A] shrink-0 mt-0.5" />
            <span>
              Final rental charges are calculated on return based on calendar
              days from Issue Date to Return Date.
            </span>
          </p>

          <label className="inline-flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer select-none pt-0.5">
            <input
              type="checkbox"
              checked={agreementAccepted}
              onChange={(e) => setAgreementAccepted(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#176B3A] focus:ring-[#176B3A]"
            />
            <span>
              Customer accepts responsibility for returning all listed equipment
              in good condition and paying daily charges until return.
            </span>
          </label>

          {!inPopup && (
            <>
              {issueError && (
                <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
                  {issueError}
                </div>
              )}

              <Button
                type="button"
                onClick={() => handleIssueRental()}
                disabled={
                  issuing ||
                  availableEquipment.length === 0 ||
                  selectedItems.length === 0
                }
                className="w-full py-2.5 text-sm font-bold bg-[#176B3A] hover:bg-[#12552e] text-white rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
              >
                {issuing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Issuing Rental...
                  </>
                ) : (
                  <>
                    <Wrench className="w-4 h-4" />
                    Issue Rental
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">

      {/* Last Issued Rental Quick Print Banner */}
      {lastIssuedRental && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="text-xs text-emerald-900">
            <span className="font-semibold">
              Issued {lastIssuedRental.rentalNumber}
            </span>{" "}
            ({getRentalItemsList(lastIssuedRental).length}{" "}
            {getRentalItemsList(lastIssuedRental).length === 1
              ? "item"
              : "items"}
            ) to {lastIssuedRental.customerName} — Combined{" "}
            {formatRentalCurrency(lastIssuedRental.dailyRate)}/day.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAgreementRental(lastIssuedRental)}
              className="border-emerald-300 bg-white text-[#176B3A] hover:bg-emerald-50"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" />
              Print Agreement
            </Button>
            <button
              type="button"
              onClick={() => setLastIssuedRental(null)}
              aria-label="Dismiss issued banner"
              className="p-1 text-emerald-700 hover:bg-emerald-100 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Rental POS Layout: Left Equipment Grid, Right Rental Cart & Checkout on md+ */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 lg:gap-4 items-start">
        {/* LEFT COLUMN: Equipment Discovery */}
        <div className="md:col-span-7 lg:col-span-8 min-w-0 w-full space-y-3">
          {/* Search + Rental History Link */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#176B3A] pointer-events-none" />
              <Input
                value={equipmentSearch}
                onChange={(e) => setEquipmentSearch(e.target.value)}
                placeholder="Search rental equipment by name or code..."
                className="pl-10 pr-9 h-10 rounded-xl bg-white border-slate-200 shadow-2xs text-xs sm:text-sm w-full focus:border-[#176B3A]"
              />
              {equipmentSearch && (
                <button
                  type="button"
                  onClick={() => setEquipmentSearch("")}
                  aria-label="Clear equipment search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <Link
              href="/rentals"
              className="shrink-0 inline-flex items-center gap-1 px-3 h-10 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-xs font-semibold text-[#176B3A] transition-colors"
            >
              <span>History</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Availability Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full py-0.5">
            {(
              [
                { key: "ALL", label: `All (${activeEquipmentList.length})` },
                {
                  key: "AVAILABLE",
                  label: `Available (${availableEquipment.length})`,
                },
                {
                  key: "RENTED",
                  label: `Rented (${
                    activeEquipmentList.filter((e) => e.availability === "RENTED")
                      .length
                  })`,
                },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setAvailabilityFilter(chip.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                  availabilityFilter === chip.key
                    ? "bg-[#176B3A] text-white shadow-xs"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Equipment Grid */}
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-44 rounded-2xl" />
              ))}
            </div>
          ) : filteredEquipment.length === 0 ? (
            <div className="py-10 px-4 text-center bg-white rounded-2xl border border-slate-200 space-y-2">
              <Wrench className="w-7 h-7 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">
                {activeEquipmentList.length === 0
                  ? "No active rental equipment registered"
                  : "No matching equipment"}
              </p>
              <p className="text-xs text-slate-500">
                {activeEquipmentList.length === 0
                  ? "Register sprayers, drones, or tools in Settings to start renting."
                  : "Try clearing your search or switching availability filters."}
              </p>
              {activeEquipmentList.length === 0 && (
                <Link
                  href="/settings?section=equipment"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176B3A] hover:underline pt-1"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Manage Equipment in Settings
                </Link>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
              {filteredEquipment.map((item) => {
                const eqId = item._id || item.id;
                const isSelected = selectedIds.has(eqId);
                const isAvailable = item.availability === "AVAILABLE";
                const isRented = item.availability === "RENTED";

                return (
                  <div
                    key={eqId}
                    className={`rounded-2xl border bg-white overflow-hidden shadow-2xs transition-all flex flex-col justify-between ${
                      isSelected
                        ? "border-[#176B3A]/60 ring-1 ring-[#176B3A]/20"
                        : "border-slate-200 hover:border-slate-300 hover:shadow-sm"
                    }`}
                  >
                    {/* Visual Header */}
                    <div
                      className={`relative h-20 flex items-center justify-center border-b border-slate-100 ${
                        isAvailable
                          ? "bg-gradient-to-br from-[#EAF5EE] to-[#F7F9F6]"
                          : "bg-slate-100/80"
                      }`}
                    >
                      <Wrench
                        className={`w-7 h-7 ${
                          isAvailable ? "text-[#176B3A]" : "text-slate-400"
                        }`}
                      />
                      <span
                        className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          isAvailable
                            ? "bg-emerald-50 text-[#176B3A] border-emerald-200"
                            : isRented
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {isAvailable
                          ? "Available"
                          : isRented
                          ? "Rented"
                          : "Damaged"}
                      </span>
                    </div>

                    {/* Body */}
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                          {item.name}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {item.code ? `Code: ${item.code}` : "Rental Equipment"}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-sm sm:text-base font-extrabold text-[#176B3A] tabular-nums">
                            {formatRentalCurrency(item.dailyRate)}
                            <span className="text-[10px] font-medium text-slate-500">
                              /day
                            </span>
                          </span>
                        </div>

                        {isSelected ? (
                          <button
                            type="button"
                            onClick={() => removeEquipmentFromCart(eqId)}
                            className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-50 border border-[#176B3A]/40 text-[#176B3A] text-xs font-bold flex items-center justify-center gap-1 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Added</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!isAvailable}
                            onClick={() => addEquipmentToCart(item)}
                            className={`w-full py-1.5 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors ${
                              isAvailable
                                ? "bg-[#176B3A] hover:bg-[#12552e] text-white shadow-2xs"
                                : "bg-slate-100 text-slate-400 cursor-not-allowed"
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isAvailable ? "Add" : isRented ? "In Use" : "Unavailable"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (Tablet & Desktop): Rental Cart + Customer + Summary */}
        <div className="hidden md:block md:col-span-5 lg:col-span-4 md:sticky md:top-2 min-w-0 w-full">
          {renderRentalCartAndCheckout(false)}
        </div>
      </div>

      {/* Mobile Sticky Rental Cart Bar */}
      {selectedItems.length > 0 && !mobileRentalSheetOpen && (
        <div className="md:hidden fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] z-20">
          <button
            type="button"
            onClick={() => setMobileRentalSheetOpen(true)}
            className="w-full rounded-2xl bg-[#176B3A] text-white px-4 py-2.5 shadow-lg shadow-[#176B3A]/25 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingCart className="w-4 h-4" />
              </div>
              <div className="text-left min-w-0">
                <div className="text-xs font-bold leading-tight">
                  {selectedItems.length} equipment selected
                </div>
                <div className="text-[11px] text-emerald-100 tabular-nums">
                  {formatRentalCurrency(combinedDailyTotal)}/day
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold bg-white text-[#176B3A] px-3 py-1.5 rounded-xl shrink-0">
              Issue Rental <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      )}

      {/* Mobile Floating Rental Cart & Checkout Popup */}
      {mobileRentalSheetOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex items-end justify-center p-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+10px)]">
          <div
            onClick={() => setMobileRentalSheetOpen(false)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Rental Cart and Issue"
            className="relative z-10 flex flex-col w-full h-auto max-h-[85dvh] bg-[#F7F9F6] rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 bg-white border-b border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#EAF5EE] text-[#176B3A] flex items-center justify-center shrink-0">
                  <Wrench className="w-4 h-4" />
                </div>
                <span className="text-sm font-bold text-slate-900 truncate">
                  Rental Cart ({selectedItems.length})
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {selectedItems.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearRentalCart}
                    className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-8 px-2"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                    Clear
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileRentalSheetOpen(false)}
                  aria-label="Close rental cart"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5">
              {renderRentalCartAndCheckout(true)}
            </div>

            <div className="shrink-0 bg-white border-t border-slate-200 px-3.5 py-2.5 shadow-[0_-6px_20px_rgba(15,23,42,0.07)] space-y-2">
              {issueError && (
                <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
                  {issueError}
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">
                    Combined Daily Rate
                  </div>
                  <div className="text-lg font-black text-[#176B3A] tabular-nums leading-tight">
                    {formatRentalCurrency(combinedDailyTotal)}
                    <span className="text-xs font-semibold text-slate-500">/day</span>
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={() => handleIssueRental()}
                  disabled={
                    issuing ||
                    availableEquipment.length === 0 ||
                    selectedItems.length === 0
                  }
                  className="flex-1 max-w-[220px] py-2.5 h-11 text-xs font-bold bg-[#176B3A] hover:bg-[#12552e] text-white rounded-xl shadow-md shadow-[#176B3A]/20 flex items-center justify-center gap-1.5"
                >
                  {issuing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Issuing...
                    </>
                  ) : (
                    <>
                      <Wrench className="w-4 h-4" />
                      Issue Rental
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Rentals & Returns */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Active Rentals ({activeRentals.length})
          </h2>
          <Link
            href="/rentals"
            className="text-xs font-semibold text-[#176B3A] hover:underline"
          >
            Rental History →
          </Link>
        </div>

        {loading ? (
          <Card className="p-4 space-y-3 border-slate-200 bg-white">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </Card>
        ) : activeRentals.length === 0 ? (
          <Card className="p-5 text-center border-slate-200 bg-white text-xs sm:text-sm text-slate-500">
            No active rentals right now.
          </Card>
        ) : (
          <>
            {/* Tablet & Desktop Table */}
            <Card className="hidden md:block overflow-hidden border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Rental #</th>
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Issue Date</th>
                      <th className="px-4 py-3 font-medium">
                        Equipment &amp; Daily Rates
                      </th>
                      <th className="px-4 py-3 font-medium text-right">
                        Combined / Day
                      </th>
                      <th className="px-4 py-3 font-medium text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeRentals.map((r) => {
                      const rentalId = r._id || r.id;
                      const items = getRentalItemsList(r);
                      return (
                        <tr key={rentalId} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 font-semibold text-slate-900 align-top">
                            {r.rentalNumber}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="font-medium text-slate-900">
                              {r.customerName}
                            </div>
                            {r.customerPhone && (
                              <div className="text-xs text-slate-500">
                                {r.customerPhone}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600 align-top whitespace-nowrap">
                            {formatRentalDateIST(r.issueDate)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="space-y-1">
                              {items.map((it, i) => (
                                <div
                                  key={`${it.equipmentId}-${i}`}
                                  className="flex items-center justify-between gap-3 text-xs bg-slate-50 rounded px-2 py-1 border border-slate-100"
                                >
                                  <span className="font-medium text-slate-800">
                                    {it.equipmentSnapshot.name}
                                    {it.equipmentSnapshot.code && (
                                      <span className="text-slate-400 font-normal ml-1">
                                        ({it.equipmentSnapshot.code})
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-slate-700 font-medium whitespace-nowrap">
                                    {formatRentalCurrency(it.dailyRate)}/day
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-[#176B3A] align-top whitespace-nowrap">
                            {formatRentalCurrency(r.dailyRate)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setAgreementRental(r)}
                              >
                                <FileText className="h-3.5 w-3.5 mr-1" />
                                Agreement
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => openReturnDialog(r)}
                                className="bg-[#176B3A] hover:bg-[#12552e] text-white"
                              >
                                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                Return Equipment
                              </Button>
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
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {activeRentals.map((r) => {
                const rentalId = r._id || r.id;
                const items = getRentalItemsList(r);
                return (
                  <Card
                    key={rentalId}
                    className="p-3.5 border-slate-200 bg-white space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-slate-900">
                          {r.rentalNumber}
                        </p>
                        <p className="text-xs text-slate-500">
                          Issued {formatRentalDateIST(r.issueDate)}
                        </p>
                      </div>
                      <Badge className="bg-amber-50 text-amber-700 border border-amber-200">
                        {items.length} {items.length === 1 ? "Item" : "Items"}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        <span className="truncate font-medium text-slate-800">
                          {r.customerName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 justify-end">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        <span>{r.customerPhone || "—"}</span>
                      </div>
                    </div>

                    <div className="space-y-1 border-t border-slate-100 pt-2">
                      {items.map((it, i) => (
                        <div
                          key={`${it.equipmentId}-${i}`}
                          className="flex justify-between text-xs"
                        >
                          <span className="text-slate-700 font-medium">
                            {it.equipmentSnapshot.name}
                          </span>
                          <span className="text-slate-900 tabular-nums">
                            {formatRentalCurrency(it.dailyRate)}/day
                          </span>
                        </div>
                      ))}
                      <div className="flex justify-between text-xs font-bold text-[#176B3A] pt-1 border-t border-slate-100">
                        <span>Combined Daily Rate</span>
                        <span className="tabular-nums">
                          {formatRentalCurrency(r.dailyRate)}/day
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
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
                      <Button
                        type="button"
                        size="sm"
                        className="flex-1 bg-[#176B3A] hover:bg-[#12552e] text-white"
                        onClick={() => openReturnDialog(r)}
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Return
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Return Equipment Dialog */}
      <Dialog
        open={Boolean(returningRental)}
        onOpenChange={(open) => {
          if (!open && !returning) setReturningRental(null);
        }}
        title="Return Equipment"
        maxWidth="lg"
      >
        {returningRental && (
          <form onSubmit={handleConfirmReturn} className="space-y-4">
            {returnError && (
              <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {returnError}
              </div>
            )}

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <span className="text-slate-500 block">Rental Number</span>
                <span className="font-semibold text-slate-900">
                  {returningRental.rentalNumber}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Customer</span>
                <span className="font-medium text-slate-900">
                  {returningRental.customerName}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Issued On</span>
                <span className="font-medium text-slate-900 flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {formatRentalDateIST(returningRental.issueDate)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
              {returnCalculatedRows.map((row) => (
                <div
                  key={row.equipmentId}
                  className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {row.name}
                        {row.code && (
                          <span className="text-xs font-normal text-slate-500 ml-1">
                            ({row.code})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        Rate: {formatRentalCurrency(row.dailyRate)} / day
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-slate-500 block">
                        {row.rentalDays}{" "}
                        {row.rentalDays === 1 ? "day" : "days"}
                      </span>
                      <span className="text-sm font-bold text-[#176B3A]">
                        {formatRentalCurrency(row.rentalAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Return Date
                      </label>
                      <Input
                        type="date"
                        value={row.returnDate}
                        min={toKolkataYmd(returningRental.issueDate)}
                        onChange={(e) =>
                          handleReturnItemChange(row.equipmentId, {
                            returnDate: e.target.value,
                          })
                        }
                        required
                        className="h-9"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Condition
                      </label>
                      <select
                        value={row.returnCondition}
                        onChange={(e) =>
                          handleReturnItemChange(row.equipmentId, {
                            returnCondition: e.target
                              .value as EquipmentReturnCondition,
                          })
                        }
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                      >
                        <option value="GOOD">Good</option>
                        <option value="DAMAGED">Damaged</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {anyDamagedInReturn && (
              <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Items marked as Damaged will become unavailable and inactive
                  until manually reactivated in Settings.
                </span>
              </div>
            )}

            {/* Total Rental Charge & Customer Advance Preview */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-800 block">
                    Total Rental Charge ({returnCalculatedRows.length}{" "}
                    {returnCalculatedRows.length === 1 ? "item" : "items"})
                  </span>
                  {returnCustomer ? (
                    <span className="text-[11px] text-[#176B3A] font-medium">
                      Customer: {returnCustomer.name}
                      {returnCustomerAdvance > 0
                        ? ` • Avail. Advance: ₹${returnCustomerAdvance.toFixed(2)}`
                        : ""}
                    </span>
                  ) : !hasIdentifiableReturnCustomer ? (
                    <span className="text-[11px] text-amber-700">
                      No phone linked —{" "}
                      <button
                        type="button"
                        onClick={() => setShowQuickCustomerModal(true)}
                        className="underline font-semibold text-[#176B3A]"
                      >
                        + Register Customer
                      </button>{" "}
                      for Credit/Advance
                    </span>
                  ) : null}
                </div>
                <span className="text-lg font-extrabold text-[#176B3A] tabular-nums">
                  {formatRentalCurrency(returnGrandTotal)}
                </span>
              </div>

              {returnAdvanceApplied > 0 && (
                <div className="border-t border-emerald-200/80 pt-1.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between text-emerald-800 font-semibold">
                    <span>Advance Applied</span>
                    <span className="tabular-nums">
                      -₹{returnAdvanceApplied.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>Payable After Advance</span>
                    <span className="tabular-nums">
                      ₹{returnPayableAfterAdvance.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Integrated Payment Section (matches Sales Billing) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-800">
                  <CreditCard className="w-4 h-4 text-[#176B3A]" />
                  <span>Payment</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    returnPaymentStatusLabel === "Paid" ||
                    returnPaymentStatusLabel === "Advance Settled"
                      ? "bg-emerald-50 text-[#176B3A] border-emerald-200"
                      : returnPaymentStatusLabel === "Partially Paid"
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  {returnPaymentStatusLabel}
                </span>
              </div>

              {returnPayableAfterAdvance <= 0 && returnAdvanceApplied > 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900 font-medium">
                  Covered in full by Available Advance (₹
                  {returnAdvanceApplied.toFixed(2)}).
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-lg text-center text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setReturnError(null);
                        setReturnPaymentMode("CASH");
                      }}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        returnPaymentMode === "CASH"
                          ? "bg-[#176B3A] text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Cash
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReturnError(null);
                        setReturnPaymentMode("UPI");
                      }}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        returnPaymentMode === "UPI"
                          ? "bg-[#176B3A] text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      UPI
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!hasIdentifiableReturnCustomer) {
                          setReturnError(
                            "Link or register a customer with phone before issuing Credit."
                          );
                          return;
                        }
                        setReturnError(null);
                        setReturnPaymentMode("CREDIT");
                      }}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        returnPaymentMode === "CREDIT"
                          ? "bg-amber-600 text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Credit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReturnError(null);
                        setReturnPaymentMode("SPLIT");
                      }}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        returnPaymentMode === "SPLIT"
                          ? "bg-[#176B3A] text-white shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Split
                    </button>
                  </div>

                  {returnPaymentMode === "UPI" && (
                    <input
                      type="text"
                      value={returnUpiRef}
                      onChange={(e) => setReturnUpiRef(e.target.value)}
                      placeholder="UPI Reference / UTR (Optional)"
                      className="w-full text-xs border border-slate-200 rounded-md px-2.5 py-1.5 placeholder:text-slate-400"
                    />
                  )}

                  {returnPaymentMode === "SPLIT" && (
                    <div className="space-y-2 text-xs">
                      {(() => {
                        const availableMethods = (
                          [
                            { key: "CASH", label: "Cash", icon: Banknote },
                            { key: "UPI", label: "UPI", icon: Smartphone },
                            { key: "CREDIT", label: "Credit", icon: BookOpenText },
                          ] as const
                        ).filter(
                          (m) =>
                            !returnSplitAllocations.some(
                              (a) => a.method === m.key
                            )
                        );
                        if (availableMethods.length === 0) return null;
                        return (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-slate-500">
                              Add Method:
                            </span>
                            {availableMethods.map((m) => {
                              const Icon = m.icon;
                              return (
                                <button
                                  key={m.key}
                                  type="button"
                                  onClick={() =>
                                    handleAddReturnSplitMethod(m.key)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50/70 text-[#176B3A] font-semibold hover:bg-emerald-100 transition-colors"
                                >
                                  <Plus className="w-3 h-3" />
                                  <Icon className="w-3 h-3" />
                                  <span>{m.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })()}

                      {returnSplitAllocations.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-2 text-center text-[11px] text-slate-500">
                          Tap Cash, UPI, or Credit above to split payment.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {returnSplitAllocations.map((alloc) => {
                            const isCash = alloc.method === "CASH";
                            const isUpi = alloc.method === "UPI";
                            const label = isCash
                              ? "Cash"
                              : isUpi
                              ? "UPI"
                              : "Credit";
                            return (
                              <div
                                key={alloc.method}
                                className="rounded-lg border border-slate-200 bg-slate-50/60 p-2 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                                    {isCash ? (
                                      <Banknote className="w-3.5 h-3.5 text-[#176B3A]" />
                                    ) : isUpi ? (
                                      <Smartphone className="w-3.5 h-3.5 text-indigo-600" />
                                    ) : (
                                      <BookOpenText className="w-3.5 h-3.5 text-amber-600" />
                                    )}
                                    <span>{label}</span>
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] text-slate-400">
                                      ₹
                                    </span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      placeholder="0"
                                      aria-label={`${label} return split amount`}
                                      value={alloc.amount}
                                      onChange={(e) =>
                                        handleUpdateReturnSplitAmount(
                                          alloc.method,
                                          e.target.value
                                        )
                                      }
                                      className="w-24 text-right text-xs font-semibold border border-slate-200 rounded-md px-2 py-1 bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveReturnSplitMethod(
                                          alloc.method
                                        )
                                      }
                                      aria-label={`Remove ${label}`}
                                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                                {isUpi && (
                                  <input
                                    type="text"
                                    value={returnUpiRef}
                                    onChange={(e) =>
                                      setReturnUpiRef(e.target.value)
                                    }
                                    placeholder="UPI Reference / UTR (Optional)"
                                    className="w-full text-xs border border-slate-200 rounded-md px-2 py-1 bg-white placeholder:text-slate-400"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div
                        className={`p-2 rounded-lg text-xs font-semibold flex items-center justify-between ${
                          isReturnPaymentBalanced
                            ? "bg-emerald-50 text-[#176B3A] border border-emerald-200"
                            : returnPaymentRemaining > 0
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-rose-50 text-rose-800 border border-rose-200"
                        }`}
                      >
                        <span>
                          Allocated: ₹{returnAllocatedSum.toFixed(2)}
                        </span>
                        <span>
                          {isReturnPaymentBalanced
                            ? "✓ Balanced (₹0.00 left)"
                            : returnPaymentRemaining > 0
                            ? `Remaining: ₹${returnPaymentRemaining.toFixed(2)}`
                            : `Overpaid by ₹${Math.abs(
                                returnPaymentRemaining
                              ).toFixed(2)}`}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Payment Summary Strip */}
              <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-100 text-center text-[11px]">
                <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                  <span className="text-slate-500 block">Total Charge</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    ₹{returnGrandTotal.toFixed(2)}
                  </span>
                </div>
                <div className="rounded-lg bg-emerald-50/70 px-2 py-1.5">
                  <span className="text-slate-500 block">Amount Paid</span>
                  <span className="font-bold text-[#176B3A] tabular-nums">
                    ₹{returnAmountPaidNow.toFixed(2)}
                  </span>
                </div>
                <div className="rounded-lg bg-amber-50/70 px-2 py-1.5">
                  <span className="text-slate-500 block">Remaining Credit</span>
                  <span className="font-bold text-amber-800 tabular-nums">
                    ₹{returnCreditAmount.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">
                Notes
              </label>
              <textarea
                rows={2}
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="Optional return notes or damage details"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setReturningRental(null)}
                disabled={returning}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={returning || !isReturnPaymentBalanced}
                className="w-full sm:w-auto bg-[#176B3A] hover:bg-[#12552e] text-white font-bold"
              >
                {returning ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                )}
                Complete Return &amp; Payment
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <RentalAgreementDialog
        rental={agreementRental}
        shop={shop}
        onClose={() => setAgreementRental(null)}
      />

      <QuickCustomerDialog
        open={showQuickCustomerModal}
        onClose={() => setShowQuickCustomerModal(false)}
        onCustomerCreated={(cust) => {
          if (returningRental) {
            setReturnCustomer(cust);
            setReturnError(null);
          } else {
            handleSelectExistingCustomer(cust);
          }
          toast.success(`Customer "${cust.name}" registered and selected.`);
        }}
      />
    </div>
  );
}
