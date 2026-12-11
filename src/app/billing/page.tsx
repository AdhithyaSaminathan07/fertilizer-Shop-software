"use client";

import * as React from "react";
import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Receipt,
  ShoppingCart,
  Search,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  CreditCard,
  Banknote,
  Smartphone,
  BookOpenText,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Calendar,
  Filter,
  Eye,
  Ban,
  Clock,
  Layers,
  Sparkles,
  ArrowRight,
  RefreshCw,
  X,
  FileText,
  IndianRupee,
  ChevronDown,
  ChevronUp,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { QuickCustomerDialog } from "@/components/billing/quick-customer-dialog";
import { CancelSaleDialog } from "@/components/billing/cancel-sale-dialog";
import {
  DesktopCartRow,
  MobileCartCard,
  type BillingCartItem,
} from "@/components/billing/cart-item-row";
import { RentModeWorkspace } from "@/components/billing/rent-mode-workspace";
import { useToast } from "@/components/ui/toast";
import type { ICustomer } from "@/types/customer";
import type { IEquipmentRental } from "@/types/rental";
import type { ISale, SalePaymentMethod, ISalesDashboardKPIs } from "@/types/sale";

interface ProductOption {
  _id: string;
  name: string;
  sku: string;
  brand: string;
  primaryUnit: string;
  sellingPrice: number;
  currentStock: number;
  batches?: Array<{
    _id: string;
    batchNumber: string;
    quantity: number;
    expiryDate?: string;
    status: string;
  }>;
}

type CartItem = BillingCartItem;

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export default function BillingPage() {
  const router = useRouter();
  const toast = useToast();

  // Active Tab: "pos" | "history" | "analytics"
  const [activeTab, setActiveTab] = useState<"pos" | "history" | "analytics">("pos");
  const [billingMode, setBillingMode] = useState<"sale" | "rent">("sale");

  // -------------------------------------------------------------
  // POS COUNTER BILLING STATE
  // -------------------------------------------------------------
  const [productSearch, setProductSearch] = useState("");
  const [productsList, setProductsList] = useState<ProductOption[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const productSearchRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (productSearchRef.current && !productSearchRef.current.contains(e.target as Node)) {
        setProductDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const [invoiceDiscount, setInvoiceDiscount] = useState<number>(0);
  const [roundOff, setRoundOff] = useState<number>(0);

  // Customer Selection
  const [isWalkIn, setIsWalkIn] = useState(true);
  const [customerSearch, setCustomerSearch] = useState("");
  const [matchingCustomers, setMatchingCustomers] = useState<ICustomer[]>([]);
  const [searchingCustomers, setSearchingCustomers] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<ICustomer | null>(null);
  const [showQuickCustomerModal, setShowQuickCustomerModal] = useState(false);
  const [customerCollapsedMobile, setCustomerCollapsedMobile] = useState(true);

  // Payment Breakdown
  const [paymentMode, setPaymentMode] = useState<SalePaymentMethod>("CASH");
  const [splitCash, setSplitCash] = useState<number>(0);
  const [splitUpi, setSplitUpi] = useState<number>(0);
  const [upiReference, setUpiReference] = useState<string>("");
  const [splitCredit, setSplitCredit] = useState<number>(0);
  const [saleNotes, setSaleNotes] = useState<string>("");

  // Submission State
  const [submitting, setSubmitting] = useState(false);
  const [posError, setPosError] = useState("");
  const [posSuccessInvoice, setPosSuccessInvoice] = useState<ISale | null>(null);
  const [linkedRental, setLinkedRental] = useState<{
    id: string;
    rentalNumber: string;
    customerName: string;
    customerPhone?: string;
  } | null>(null);

  // -------------------------------------------------------------
  // SALES REGISTER / HISTORY STATE
  // -------------------------------------------------------------
  const [sales, setSales] = useState<ISale[]>([]);
  const [loadingSales, setLoadingSales] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("ALL");
  const [fromDateFilter, setFromDateFilter] = useState("");
  const [toDateFilter, setToDateFilter] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalSalesCount, setTotalSalesCount] = useState(0);

  // Cancellation State
  const [saleToCancel, setSaleToCancel] = useState<ISale | null>(null);

  // -------------------------------------------------------------
  // ANALYTICS / KPIS STATE
  // -------------------------------------------------------------
  const [dashboardKPIs, setDashboardKPIs] = useState<ISalesDashboardKPIs | null>(null);
  const [loadingKPIs, setLoadingKPIs] = useState(false);

  // Load products for counter billing
  const loadProducts = useCallback(async (queryStr = "") => {
    setLoadingProducts(true);
    try {
      const q = queryStr.trim();
      const url = q
        ? `/api/products?search=${encodeURIComponent(q)}&status=ACTIVE&includeBatches=true&limit=50`
        : "/api/products?limit=100&status=ACTIVE&includeBatches=true";
      const res = await fetch(url);
      const data = await res.json();
      if (res.ok && data.data) {
        const list = data.data.items || data.data.products || [];
        setProductsList(list);
      }
    } catch (err) {
      console.error("Failed to load products for billing:", err);
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  // Debounced counter search & initial load
  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts(productSearch);
    }, productSearch ? 250 : 0);
    return () => clearTimeout(timer);
  }, [productSearch, loadProducts]);

  // Search customers debounced
  useEffect(() => {
    if (isWalkIn || !customerSearch.trim() || customerSearch.trim().length < 2) {
      return;
    }

    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/customers?autocomplete=true&search=${encodeURIComponent(customerSearch.trim())}`
        );
        const data = await res.json();
        if (!ignore && res.ok && data.data?.customers) {
          setMatchingCustomers(data.data.customers);
        }
      } catch (err) {
        console.error("Failed to search customers:", err);
      }
    }, 250);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [customerSearch, isWalkIn]);

  // Load Sales History
  const fetchSalesHistory = useCallback(async () => {
    setLoadingSales(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(historyPage));
      params.set("limit", "15");
      if (historySearch.trim()) params.set("search", historySearch.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (paymentMethodFilter !== "ALL") params.set("paymentMethod", paymentMethodFilter);
      if (fromDateFilter) params.set("fromDate", fromDateFilter);
      if (toDateFilter) params.set("toDate", toDateFilter);

      const res = await fetch(`/api/sales?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.data) {
        setSales(data.data.sales || []);
        setTotalPages(data.data.pagination?.pages || 1);
        setTotalSalesCount(data.data.pagination?.total || 0);
      }
    } catch (err) {
      console.error("Failed to load sales history:", err);
    } finally {
      setLoadingSales(false);
    }
  }, [historyPage, historySearch, statusFilter, paymentMethodFilter, fromDateFilter, toDateFilter]);

  // Load KPIs
  const fetchKPIs = useCallback(async () => {
    setLoadingKPIs(true);
    try {
      const res = await fetch("/api/sales/dashboard");
      const data = await res.json();
      if (res.ok && data.data?.kpis) {
        setDashboardKPIs(data.data.kpis);
      }
    } catch (err) {
      console.error("Failed to load sales dashboard KPIs:", err);
    } finally {
      setLoadingKPIs(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    if (activeTab === "history") {
      (async () => {
        try {
          const params = new URLSearchParams();
          params.set("page", String(historyPage));
          params.set("limit", "15");
          if (historySearch.trim()) params.set("search", historySearch.trim());
          if (statusFilter !== "ALL") params.set("status", statusFilter);
          if (paymentMethodFilter !== "ALL") params.set("paymentMethod", paymentMethodFilter);
          if (fromDateFilter) params.set("fromDate", fromDateFilter);
          if (toDateFilter) params.set("toDate", toDateFilter);

          const res = await fetch(`/api/sales?${params.toString()}`);
          const data = await res.json();
          if (!ignore && res.ok && data.data) {
            setSales(data.data.sales || []);
            setTotalPages(data.data.pagination?.pages || 1);
            setTotalSalesCount(data.data.pagination?.total || 0);
          }
        } catch (err) {
          console.error("Failed to load sales history:", err);
        }
      })();
    } else if (activeTab === "analytics") {
      (async () => {
        try {
          const res = await fetch("/api/sales/dashboard");
          const data = await res.json();
          if (!ignore && res.ok && data.data?.kpis) {
            setDashboardKPIs(data.data.kpis);
          }
        } catch (err) {
          console.error("Failed to load sales dashboard KPIs:", err);
        }
      })();
    }

    return () => {
      ignore = true;
    };
  }, [activeTab, historyPage, historySearch, statusFilter, paymentMethodFilter, fromDateFilter, toDateFilter]);

  // -------------------------------------------------------------
  // CART FINANCIAL CALCULATIONS
  // -------------------------------------------------------------
  const { subtotal, totalDiscount, taxableAmount, totalGst, calculatedGrandTotal } =
    useMemo(() => {
      let sub = 0;
      let disc = 0;
      let tax = 0;
      let gst = 0;

      cart.forEach((item) => {
        const lineSub = round2(item.quantity * item.unitSellingPrice);
        let itemDisc = 0;
        if (item.discountType === "PERCENT") {
          itemDisc = round2((lineSub * item.discountValue) / 100);
        } else {
          itemDisc = round2(item.discountValue);
        }
        itemDisc = Math.min(itemDisc, lineSub);

        const lineTaxable = round2(lineSub - itemDisc);
        const lineGst = round2((lineTaxable * item.gstRate) / 100);

        sub = round2(sub + lineSub);
        disc = round2(disc + itemDisc);
        tax = round2(tax + lineTaxable);
        gst = round2(gst + lineGst);
      });

      const grand = round2(tax + gst - invoiceDiscount + roundOff);

      return {
        subtotal: sub,
        totalDiscount: round2(disc + invoiceDiscount),
        taxableAmount: tax,
        totalGst: gst,
        calculatedGrandTotal: Math.max(0, grand),
      };
    }, [cart, invoiceDiscount, roundOff]);

  // Derived effective payment amounts (after automatic customer advance adjustment)
  const customerAvailableAdvance = selectedCustomer
    ? round2(Number((selectedCustomer as any).advanceBalance ?? 0))
    : 0;
  const advanceApplied =
    customerAvailableAdvance > 0
      ? round2(Math.min(customerAvailableAdvance, calculatedGrandTotal))
      : 0;
  const remainingPayableAfterAdvance = round2(
    Math.max(0, calculatedGrandTotal - advanceApplied)
  );
  const remainingAdvanceAfterBill = round2(
    Math.max(0, customerAvailableAdvance - advanceApplied)
  );

  const cashAmount =
    remainingPayableAfterAdvance <= 0
      ? 0
      : paymentMode === "CASH"
      ? remainingPayableAfterAdvance
      : paymentMode === "SPLIT"
      ? splitCash
      : 0;
  const upiAmount =
    remainingPayableAfterAdvance <= 0
      ? 0
      : paymentMode === "UPI"
      ? remainingPayableAfterAdvance
      : paymentMode === "SPLIT"
      ? splitUpi
      : 0;
  const creditAmount =
    remainingPayableAfterAdvance <= 0
      ? 0
      : paymentMode === "CREDIT"
      ? remainingPayableAfterAdvance
      : paymentMode === "SPLIT"
      ? splitCredit
      : 0;

  const allocatedPaymentSum = round2(cashAmount + upiAmount + creditAmount);
  const paymentRemaining = round2(remainingPayableAfterAdvance - allocatedPaymentSum);
  const isPaymentBalanced = Math.abs(paymentRemaining) <= 0.01;

  // -------------------------------------------------------------
  // CART ACTIONS
  // -------------------------------------------------------------
  const addToCart = (product: ProductOption) => {
    setPosError("");
    setPosSuccessInvoice(null);

    const activeBatches = (product.batches || []).filter(
      (b) => b.status === "ACTIVE" && b.quantity > 0
    );

    setCart((prev) => {
      const existingIndex = prev.findIndex((i) => i.productId === product._id);
      if (existingIndex >= 0) {
        const item = prev[existingIndex];
        const newQty = item.quantity + 1;
        if (newQty > product.currentStock) {
          const msg = `Cannot add more than available stock (${product.currentStock}) for ${product.name}`;
          setPosError(msg);
          toast.warning(msg);
          return prev;
        }
        const updated = [...prev];
        updated[existingIndex] = { ...item, quantity: newQty };
        return updated;
      }

      if (product.currentStock <= 0) {
        const msg = `"${product.name}" is currently out of stock`;
        setPosError(msg);
        toast.warning(msg);
        return prev;
      }

      const initialBatch = activeBatches.length > 0 ? activeBatches[0] : undefined;

      const newItem: CartItem = {
        productId: product._id,
        name: product.name,
        sku: product.sku,
        brand: product.brand,
        primaryUnit: product.primaryUnit,
        currentStock: product.currentStock,
        batchId: initialBatch?._id,
        batchNumber: initialBatch?.batchNumber,
        availableBatches: activeBatches,
        quantity: 1,
        unit: product.primaryUnit,
        unitSellingPrice: product.sellingPrice,
        discountType: "FIXED",
        discountValue: 0,
        gstRate: 0,
      };

      return [...prev, newItem];
    });
  };

  const updateCartItemById = useCallback((productId: string, updates: Partial<CartItem>) => {
    setCart((prev) =>
      prev.map((current) => {
        if (current.productId !== productId) return current;
        const merged = { ...current, ...updates };
        if (current.itemType !== "RENTAL_SERVICE" && merged.quantity > merged.currentStock) {
          setPosError(
            `Requested quantity (${merged.quantity}) exceeds available stock (${merged.currentStock})`
          );
          merged.quantity = merged.currentStock;
        }
        if (merged.quantity <= 0) {
          merged.quantity = 0.1;
        }
        return merged;
      })
    );
  }, []);

  const removeFromCartById = useCallback((productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setInvoiceDiscount(0);
    setRoundOff(0);
    setSelectedCustomer(null);
    setIsWalkIn(true);
    setLinkedRental(null);
    setSaleNotes("");
    setPosError("");
    setPosSuccessInvoice(null);
  }, []);

  const prefillCartFromRental = useCallback(async (rental: IEquipmentRental) => {
    if (rental.status !== "RETURNED") {
      setPosError(`Rental ${rental.rentalNumber} must be returned before generating a bill.`);
      return;
    }
    if (rental.invoiceId && rental.invoiceStatus !== "CANCELLED") {
      setPosError(`Invoice ${rental.invoiceNumber} has already been created for ${rental.rentalNumber}.`);
      return;
    }

    const items =
      Array.isArray(rental.items) && rental.items.length > 0
        ? rental.items
        : [
            {
              equipmentId: rental.equipmentId || "",
              equipmentSnapshot: rental.equipmentSnapshot || { name: "Equipment" },
              dailyRate: rental.dailyRate || 0,
              rentalDays: rental.rentalDays || 1,
              returnDate: rental.returnDate,
              returnCondition: rental.returnCondition,
            },
          ];

    const prefilledCart: CartItem[] = items.map((it: any, idx: number) => {
      const days = Math.max(1, Number(it.rentalDays || rental.rentalDays || 1));
      return {
        itemType: "RENTAL_SERVICE",
        productId: `rental-${it.equipmentId || idx}-${idx}`,
        name: `${it.equipmentSnapshot?.name || "Equipment"} (Rental)`,
        sku: rental.rentalNumber,
        brand: "Equipment Rental",
        primaryUnit: "DAYS",
        currentStock: 999999,
        availableBatches: [],
        rentalDetails: {
          equipmentId: it.equipmentId || undefined,
          rentalDays: days,
          dailyRate: Number(it.dailyRate || 0),
          returnDate: it.returnDate || rental.returnDate,
          returnCondition: it.returnCondition || rental.returnCondition,
        },
        quantity: days,
        unit: "DAYS",
        unitSellingPrice: Number(it.dailyRate || 0),
        discountType: "FIXED",
        discountValue: 0,
        gstRate: 0,
      };
    });

    setBillingMode("sale");
    setActiveTab("pos");
    setPosError("");
    setPosSuccessInvoice(null);
    setCart(prefilledCart);
    setLinkedRental({
      id: rental.id || rental._id || "",
      rentalNumber: rental.rentalNumber,
      customerName: rental.customerName,
      customerPhone: rental.customerPhone,
    });
    setIsWalkIn(false);
    setSaleNotes(`Equipment Rental ${rental.rentalNumber}`);

    if (rental.customerPhone) {
      try {
        const cRes = await fetch(
          `/api/customers?search=${encodeURIComponent(rental.customerPhone)}&limit=5`
        );
        const cJson = await cRes.json().catch(() => null);
        const customers: ICustomer[] = cJson?.data?.customers || [];
        const cleanPhone = rental.customerPhone.replace(/[\s-]/g, "");
        const exact = customers.find(
          (c) => (c.phone || "").replace(/[\s-]/g, "") === cleanPhone
        );
        if (exact) {
          setSelectedCustomer(exact);
        }
      } catch {
        // Non-blocking customer lookup
      }
    }
  }, []);

  // Prefill POS counter when navigated from /rentals?rentalId=... or /billing?mode=rent
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get("mode");
    if (modeParam === "rent") {
      setActiveTab("pos");
      setBillingMode("rent");
    }
    const rentalId = params.get("rentalId");
    if (!rentalId) return;

    let ignore = false;
    async function loadRentalPrefill(id: string) {
      try {
        const res = await fetch(`/api/rentals/${id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || !json.success || !json.data?.rental || ignore) {
          if (!ignore) {
            setPosError(json.error || "Unable to load rental details for billing.");
          }
          return;
        }
        await prefillCartFromRental(json.data.rental);
      } catch (err: any) {
        if (!ignore) {
          setPosError(err?.message || "Failed to prefill rental bill");
        }
      }
    }

    loadRentalPrefill(rentalId);
    return () => {
      ignore = true;
    };
  }, [prefillCartFromRental]);

  // -------------------------------------------------------------
  // COMPLETE SALE / SUBMIT INVOICE
  // -------------------------------------------------------------
  const handleCompleteSale = async () => {
    setPosError("");

    if (cart.length === 0) {
      setPosError("Cart is empty. Please add products to issue an invoice.");
      return;
    }

    if (!isPaymentBalanced) {
      setPosError(
        `Payment breakdown (₹${allocatedPaymentSum.toFixed(2)}) must exactly match payable amount after advance (₹${remainingPayableAfterAdvance.toFixed(2)}). Difference: ₹${paymentRemaining.toFixed(2)}`
      );
      return;
    }

    if (creditAmount > 0 && !selectedCustomer && !(linkedRental?.customerName && linkedRental?.customerPhone)) {
      setPosError("Customer selection (with phone number) is mandatory when credit is extended");
      return;
    }

    // Verify stock availability before submission (skip rental service lines)
    for (const item of cart) {
      if (item.itemType === "RENTAL_SERVICE") continue;
      if (item.quantity > item.currentStock) {
        setPosError(
          `Cannot sell ${item.quantity} ${item.unit} of "${item.name}". Only ${item.currentStock} ${item.unit} available in stock.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        invoiceType: linkedRental ? "EQUIPMENT_RENTAL" : "PRODUCT",
        applyAdvance: true,
        rentalId: linkedRental?.id || undefined,
        customerId: selectedCustomer?._id || undefined,
        customerName: selectedCustomer
          ? selectedCustomer.name
          : linkedRental?.customerName || undefined,
        customerPhone: selectedCustomer
          ? selectedCustomer.phone
          : linkedRental?.customerPhone || undefined,
        customerVillage: selectedCustomer?.village || undefined,
        isWalkIn: isWalkIn && !selectedCustomer && !linkedRental,
        items: cart.map((item) =>
          item.itemType === "RENTAL_SERVICE"
            ? {
                itemType: "RENTAL_SERVICE" as const,
                name: item.name,
                sku: item.sku,
                rentalDetails: item.rentalDetails,
                quantity: item.quantity,
                unit: item.unit,
                unitSellingPrice: item.unitSellingPrice,
                discountType: item.discountType,
                discountValue: item.discountValue,
                gstRate: item.gstRate,
              }
            : {
                itemType: "PRODUCT" as const,
                productId: item.productId,
                batchId: item.batchId || undefined,
                quantity: item.quantity,
                unit: item.unit,
                unitSellingPrice: item.unitSellingPrice,
                discountType: item.discountType,
                discountValue: item.discountValue,
                gstRate: item.gstRate,
              }
        ),
        invoiceDiscount,
        roundOff,
        payment: {
          method: remainingPayableAfterAdvance <= 0 && advanceApplied > 0 ? "ADVANCE" : paymentMode,
          cashAmount,
          upiAmount,
          upiReference: upiReference.trim() || undefined,
          creditAmount,
          advanceApplied,
        },
        notes: saleNotes.trim() || undefined,
      };

      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || data.message || "Failed to complete sales invoice");
      }

      const created: ISale = data.data.sale;
      const wasRental = Boolean(linkedRental);
      clearCart();
      setPosSuccessInvoice(created);
      if (wasRental && typeof window !== "undefined") {
        router.replace("/billing");
      }
      toast.success(`Invoice #${created.invoiceNumber} issued (₹${created.grandTotal.toFixed(2)})`);
      loadProducts(productSearch);
    } catch (err: any) {
      const msg = err.message || "An error occurred while creating invoice";
      setPosError(msg);
      toast.error(msg);
      loadProducts(productSearch);
    } finally {
      setSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // INVOICE CANCELLATION
  // -------------------------------------------------------------
  const handleConfirmCancel = async (reason: string) => {
    if (!saleToCancel) return;

    const res = await fetch(`/api/sales/${saleToCancel._id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error?.message || data.message || "Failed to cancel invoice");
    }

    // Refresh history and stock
    toast.success(`Invoice #${saleToCancel.invoiceNumber} cancelled and stock restored.`);
    fetchSalesHistory();
    loadProducts(productSearch);
  };

  // Filter products for live counter search
  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return productsList.slice(0, 12);
    const q = productSearch.toLowerCase().trim();
    return productsList
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q))
      )
      .slice(0, 20);
  }, [productsList, productSearch]);

  return (
    <div className="space-y-5 pb-10 min-w-0">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Receipt className="w-6 h-6 text-emerald-600 shrink-0" />
            <span>Billing &amp; Invoicing</span>
          </h1>

          {/* Compact Sale / Rent Mode Selector */}
          <div
            role="group"
            aria-label="Billing Mode"
            className="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50/70 p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => {
                setBillingMode("sale");
                setActiveTab("pos");
              }}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${
                billingMode === "sale"
                  ? "bg-[#176B3A] text-white shadow-xs"
                  : "text-emerald-800 hover:bg-emerald-100/70"
              }`}
            >
              Sale
            </button>
            <button
              type="button"
              onClick={() => {
                setBillingMode("rent");
                setActiveTab("pos");
              }}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all flex items-center gap-1 ${
                billingMode === "rent"
                  ? "bg-[#176B3A] text-white shadow-xs"
                  : "text-emerald-800 hover:bg-emerald-100/70"
              }`}
            >
              <Wrench className="w-3 h-3" />
              Rent
            </button>
          </div>
        </div>

        {/* Tab Navigation Controls */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 w-full sm:w-auto overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("pos")}
            className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              activeTab === "pos"
                ? "bg-white text-emerald-800 shadow-xs font-bold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Counter PoS
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              activeTab === "history"
                ? "bg-white text-emerald-800 shadow-xs font-bold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Invoices Register
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("analytics")}
            className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              activeTab === "analytics"
                ? "bg-white text-emerald-800 shadow-xs font-bold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Daily Analytics
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: COUNTER BILLING (POS) — SALE OR RENT MODE */}
      {/* ========================================================================= */}
      {activeTab === "pos" && billingMode === "rent" && (
        <RentModeWorkspace onCreateBill={prefillCartFromRental} />
      )}

      {activeTab === "pos" && billingMode === "sale" && (
        <div className="space-y-6">
          {/* Success Banner if invoice just issued */}
          {posSuccessInvoice && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-900 shadow-xs">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0">
                  <h4 className="font-bold text-sm">
                    Invoice #{posSuccessInvoice.invoiceNumber} Issued Successfully!
                  </h4>
                  <p className="text-xs text-emerald-700 break-words">
                    Grand Total: ₹{posSuccessInvoice.grandTotal.toFixed(2)} | Method:{" "}
                    {posSuccessInvoice.payment.method} | Customer:{" "}
                    {posSuccessInvoice.customerSnapshot?.name}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {posSuccessInvoice.invoiceType === "EQUIPMENT_RENTAL" && (
                  <Link
                    href="/rentals"
                    className="px-3 py-1.5 text-xs font-semibold border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 rounded-lg"
                  >
                    Back to Rentals
                  </Link>
                )}
                <Link
                  href={`/billing/${posSuccessInvoice._id}`}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  View &amp; Print Bill
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPosSuccessInvoice(null)}
                  className="text-xs"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* Equipment Rental Billing Context Banner */}
          {linkedRental && (
            <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-900">
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-sm text-[#176B3A]">
                  Equipment Rental Invoice — {linkedRental.rentalNumber}
                </div>
                <p className="text-emerald-800">
                  Customer: <strong>{linkedRental.customerName}</strong>
                  {linkedRental.customerPhone ? ` (${linkedRental.customerPhone})` : ""} • Review rental lines, select payment method (Cash / UPI / Credit / Split), and issue invoice. No shop inventory will be deducted.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  clearCart();
                  router.replace("/billing");
                }}
                className="text-xs shrink-0"
              >
                Clear Rental
              </Button>
            </div>
          )}

          {/* POS Layout: Left Column (Product Search + Invoice Items), Right Column (Customer + Calculation + Payment) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
            {/* LEFT COLUMN: Simple Product Search & Invoice Items */}
            <div className="lg:col-span-8 space-y-4 min-w-0 w-full">
              {/* Simple Product Search Bar with Compact Dropdown */}
              <div ref={productSearchRef} className="relative">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-600 pointer-events-none" />
                  <Input
                    value={productSearch}
                    onFocus={() => {
                      if (productSearch.trim()) setProductDropdownOpen(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProductSearch(val);
                      setProductDropdownOpen(Boolean(val.trim()));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setProductDropdownOpen(false);
                    }}
                    placeholder="Search product by name, brand or SKU..."
                    className="pl-10 pr-9 h-10 bg-white border-slate-200 shadow-xs text-sm w-full"
                  />
                  {productSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setProductSearch("");
                        setProductDropdownOpen(false);
                      }}
                      aria-label="Clear product search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {productDropdownOpen && productSearch.trim() && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {loadingProducts ? (
                      <div className="py-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                        <span>Searching products...</span>
                      </div>
                    ) : filteredProducts.length === 0 ? (
                      <div className="py-4 px-3 text-center text-xs text-slate-500">
                        No matching products found for &ldquo;{productSearch.trim()}&rdquo;
                      </div>
                    ) : (
                      filteredProducts.map((p) => {
                        const inStock = p.currentStock > 0;
                        return (
                          <button
                            key={p._id}
                            type="button"
                            onClick={() => {
                              addToCart(p);
                              setProductSearch("");
                              setProductDropdownOpen(false);
                            }}
                            disabled={!inStock}
                            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                              inStock
                                ? "hover:bg-emerald-50/70 cursor-pointer"
                                : "bg-slate-50/70 opacity-60 cursor-not-allowed"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-xs sm:text-sm text-slate-900 truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {p.brand || "General"} &bull; {p.sku}
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="text-xs sm:text-sm font-bold text-emerald-800 tabular-nums">
                                ₹{p.sellingPrice.toFixed(2)}
                              </span>
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded font-medium tabular-nums ${
                                  inStock
                                    ? p.currentStock < 10
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-emerald-100 text-emerald-800"
                                    : "bg-rose-100 text-rose-700 font-semibold"
                                }`}
                              >
                                {inStock ? `${p.currentStock} ${p.primaryUnit}` : "Out of Stock"}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Live Cart Table */}
              <Card className="border-gray-200 shadow-sm w-full">
                <CardHeader className="pb-3 border-b border-gray-100 flex flex-row items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-emerald-600" />
                    <CardTitle className="text-sm font-semibold text-gray-800">
                      Invoice Items ({cart.length})
                    </CardTitle>
                  </div>
                  {cart.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={clearCart}
                      className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50 h-7 px-2"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" />
                      Clear Cart
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="p-0">
                  {cart.length === 0 ? (
                    <div className="py-12 text-center text-gray-400 space-y-2">
                      <ShoppingCart className="w-10 h-10 mx-auto text-gray-300 stroke-[1.5]" />
                      <p className="text-sm font-medium text-gray-500">No items added to bill yet</p>
                      <p className="text-xs text-gray-400">
                        Search and click on any product above to start billing
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Desktop Cart Table (scrollable horizontally inside card without page overflow) */}
                      <div className="hidden md:block w-full overflow-x-auto scroll-smooth">
                        <table className="w-full min-w-[780px] caption-bottom text-sm text-slate-800 border-collapse">
                          <TableHeader>
                            <TableRow className="bg-slate-50/80 text-[11px] text-slate-600">
                              <TableHead className="px-3 py-2.5 min-w-[200px] text-left">Product &amp; Batch</TableHead>
                              <TableHead className="px-2 py-2.5 min-w-[130px] text-center">Quantity</TableHead>
                              <TableHead className="px-2 py-2.5 min-w-[100px] text-right">Rate (₹)</TableHead>
                              <TableHead className="px-2 py-2.5 min-w-[116px] text-right">Discount</TableHead>
                              <TableHead className="px-2 py-2.5 min-w-[82px] text-right">GST</TableHead>
                              <TableHead className="px-3 py-2.5 min-w-[100px] text-right">Line Total</TableHead>
                              <TableHead className="px-2 py-2.5 min-w-[52px] text-right">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {cart.map((item) => (
                              <DesktopCartRow
                                key={item.productId}
                                item={item}
                                onUpdate={updateCartItemById}
                                onRemove={removeFromCartById}
                              />
                            ))}
                          </TableBody>
                        </table>
                      </div>

                      {/* Mobile Cart Cards */}
                      <div className="md:hidden divide-y divide-slate-100">
                        {cart.map((item) => (
                          <MobileCartCard
                            key={item.productId}
                            item={item}
                            onUpdate={updateCartItemById}
                            onRemove={removeFromCartById}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* RIGHT COLUMN: Unified Sticky Billing Panel (Customer + Calculation + Payment) */}
            <div className="lg:col-span-4 lg:sticky lg:top-2 min-w-0 w-full">
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
                {/* 1. Customer Details */}
                <div>
                  <div className="py-2 px-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomerCollapsedMobile((prev) => !prev)}
                      className="flex items-center gap-2 text-left min-w-0 lg:cursor-default"
                    >
                      <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-semibold text-slate-800">
                          Customer Details
                        </h3>
                        <span className="lg:hidden block text-[11px] font-medium text-emerald-700 truncate">
                          {selectedCustomer ? selectedCustomer.name : "Walk-in Buyer"}
                        </span>
                      </div>
                      <span className="lg:hidden text-slate-400 ml-1">
                        {customerCollapsedMobile ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronUp className="w-4 h-4" />
                        )}
                      </span>
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setShowQuickCustomerModal(true)}
                      className="text-xs h-7 px-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50 shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5 mr-1" />
                      + New
                    </Button>
                  </div>
                  <div
                    className={`p-3 space-y-2 ${
                      customerCollapsedMobile ? "hidden lg:block" : "block"
                    }`}
                  >
                    {/* Walk-in vs Registered Toggle */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setIsWalkIn(true);
                          setSelectedCustomer(null);
                          setCustomerSearch("");
                          if (paymentMode === "CREDIT") setPaymentMode("CASH");
                        }}
                        className={`flex-1 py-1 text-xs font-semibold rounded-md transition-all ${
                          isWalkIn && !selectedCustomer
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Walk-in Buyer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsWalkIn(false);
                        }}
                        className={`flex-1 py-1 text-xs font-semibold rounded-md transition-all ${
                          !isWalkIn || selectedCustomer
                            ? "bg-white text-emerald-800 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Registered Farmer
                      </button>
                    </div>

                    {/* Customer Search & Selected Customer View */}
                    {selectedCustomer ? (
                      <div className="px-2.5 py-1.5 bg-emerald-50/70 border border-emerald-200 rounded-lg relative pr-7">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomer(null)}
                          aria-label="Clear selected customer"
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <div className="font-semibold text-xs text-emerald-950 truncate">
                          {selectedCustomer.name}
                        </div>
                        <div className="text-[11px] text-emerald-800 flex flex-wrap items-center gap-x-2">
                          <span>{selectedCustomer.phone}</span>
                          {selectedCustomer.village && <span>&bull; {selectedCustomer.village}</span>}
                          <span className="font-semibold text-amber-800">
                            &bull; Outstanding: ₹{selectedCustomer.outstandingCredit.toFixed(2)}
                          </span>
                          {customerAvailableAdvance > 0 && (
                            <span className="font-semibold text-[#176B3A]">
                              &bull; Available Advance: ₹{customerAvailableAdvance.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : !isWalkIn ? (
                      <div className="relative">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                          <Input
                            value={customerSearch}
                            onChange={(e) => setCustomerSearch(e.target.value)}
                            placeholder="Search name or phone..."
                            className="pl-8 h-8 text-xs"
                          />
                        </div>

                        {searchingCustomers ? (
                          <div className="text-center py-1.5 text-xs text-slate-400">Searching...</div>
                        ) : matchingCustomers.length > 0 ? (
                          <div className="absolute z-20 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-40 overflow-y-auto mt-1 divide-y divide-slate-100">
                            {matchingCustomers.map((c) => (
                              <button
                                key={c._id}
                                type="button"
                                onClick={() => {
                                  setSelectedCustomer(c);
                                  setIsWalkIn(false);
                                  setMatchingCustomers([]);
                                  setCustomerSearch("");
                                }}
                                className="w-full text-left px-2.5 py-2 hover:bg-emerald-50 text-xs flex justify-between items-center gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">{c.name}</div>
                                  <div className="text-[10px] text-slate-500 truncate">
                                    {c.phone} {c.village && `\u2022 ${c.village}`}
                                  </div>
                                </div>
                                <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded shrink-0">
                                  Due: ₹{c.outstandingCredit.toFixed(2)}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : customerSearch.length >= 2 ? (
                          <div className="pt-1.5 text-center text-[11px] text-slate-400">
                            No farmer found. Click &quot;+ New&quot; above.
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* 2. Bill Calculation */}
                <div className="p-3 space-y-1.5 text-xs">
                  <div className="font-semibold text-xs sm:text-sm text-slate-800 pb-1">
                    Bill Calculation
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Items Subtotal</span>
                    <span className="font-semibold text-slate-900 tabular-nums">₹{subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Taxable Amount</span>
                    <span className="font-semibold text-slate-900 tabular-nums">₹{taxableAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Total GST</span>
                    <span className="font-semibold text-slate-900 tabular-nums">₹{totalGst.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600 pt-1 border-t border-slate-100">
                    <span>Bill Discount (₹)</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={invoiceDiscount}
                      onChange={(e) => setInvoiceDiscount(parseFloat(e.target.value) || 0)}
                      className="w-20 h-7 text-right text-xs font-semibold border border-slate-200 rounded px-2 tabular-nums"
                    />
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Round Off (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={roundOff}
                      onChange={(e) => setRoundOff(parseFloat(e.target.value) || 0)}
                      className="w-20 h-7 text-right text-xs font-semibold border border-slate-200 rounded px-2 tabular-nums"
                    />
                  </div>
                  <div className="mt-1 px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                    <span className="font-bold text-sm text-emerald-950">Grand Total</span>
                    <span className="text-lg font-extrabold text-emerald-800 tabular-nums">
                      ₹{calculatedGrandTotal.toFixed(2)}
                    </span>
                  </div>

                  {customerAvailableAdvance > 0 && (
                    <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-1 text-xs">
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Available Advance</span>
                        <span className="font-semibold text-[#176B3A] tabular-nums">
                          ₹{customerAvailableAdvance.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-emerald-800 font-semibold">
                        <span>Advance Applied</span>
                        <span className="tabular-nums">-₹{advanceApplied.toFixed(2)}</span>
                      </div>
                      <div className="flex items-center justify-between border-t border-emerald-200 pt-1 font-bold text-slate-900">
                        <span>Payable After Advance</span>
                        <span className="tabular-nums">
                          ₹{remainingPayableAfterAdvance.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Remaining Advance After Bill</span>
                        <span className="tabular-nums font-medium">
                          ₹{remainingAdvanceAfterBill.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Payment Settlement */}
                <div className="p-3 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-800">
                    <CreditCard className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Payment Settlement</span>
                  </div>
                  {remainingPayableAfterAdvance <= 0 && advanceApplied > 0 ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900 font-medium">
                      Covered in full by Available Advance (₹{advanceApplied.toFixed(2)}). No additional payment required.
                    </div>
                  ) : (
                  <>
                  {/* Payment Method Pills */}
                  <div className="grid grid-cols-4 gap-1 bg-gray-100 p-1 rounded-lg text-center text-xs">
                    <button
                      type="button"
                      onClick={() => setPaymentMode("CASH")}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        paymentMode === "CASH"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      Cash
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode("UPI")}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        paymentMode === "UPI"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      UPI
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isWalkIn && !selectedCustomer) {
                          setPosError("Select a registered farmer before issuing Credit bills");
                          return;
                        }
                        setPaymentMode("CREDIT");
                      }}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        paymentMode === "CREDIT"
                          ? "bg-amber-600 text-white shadow-sm"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      Credit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMode("SPLIT");
                        setSplitCash(remainingPayableAfterAdvance);
                        setSplitUpi(0);
                        setSplitCredit(0);
                      }}
                      className={`py-1.5 font-bold rounded-md transition-all ${
                        paymentMode === "SPLIT"
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      Split
                    </button>
                  </div>

                  {/* Payment Breakdown Inputs */}
                  <div className="space-y-2 pt-1 text-xs">
                    {(paymentMode === "CASH" || paymentMode === "SPLIT") && (
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-gray-700 font-medium">
                          <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                          Cash Amount:
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={cashAmount}
                          disabled={paymentMode === "CASH"}
                          onChange={(e) => setSplitCash(parseFloat(e.target.value) || 0)}
                          className="w-24 text-right text-xs font-semibold border border-gray-200 rounded px-1.5 py-1 bg-white"
                        />
                      </div>
                    )}

                    {(paymentMode === "UPI" || paymentMode === "SPLIT") && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-700 font-medium">
                            <Smartphone className="w-3.5 h-3.5 text-indigo-600" />
                            UPI Amount:
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={upiAmount}
                            disabled={paymentMode === "UPI"}
                            onChange={(e) => setSplitUpi(parseFloat(e.target.value) || 0)}
                            className="w-24 text-right text-xs font-semibold border border-gray-200 rounded px-1.5 py-1 bg-white"
                          />
                        </div>
                        <input
                          type="text"
                          value={upiReference}
                          onChange={(e) => setUpiReference(e.target.value)}
                          placeholder="UPI Reference / UTR (Optional)"
                          className="w-full text-xs border border-gray-200 rounded px-2 py-1 placeholder:text-gray-400"
                        />
                      </div>
                    )}

                    {(paymentMode === "CREDIT" || paymentMode === "SPLIT") && (
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-amber-800 font-medium">
                          <BookOpenText className="w-3.5 h-3.5 text-amber-600" />
                          Credit (Khata):
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={creditAmount}
                          disabled={paymentMode === "CREDIT"}
                          onChange={(e) => {
                            if (isWalkIn && !selectedCustomer) {
                              setPosError("Customer selection required for credit");
                              return;
                            }
                            setSplitCredit(parseFloat(e.target.value) || 0);
                          }}
                          className="w-24 text-right text-xs font-semibold border border-gray-200 rounded px-1.5 py-1 bg-white"
                        />
                      </div>
                    )}
                  </div>

                  {/* Live Settlement Balance Badge */}
                  <div
                    className={`p-2 rounded-lg text-xs font-semibold flex items-center justify-between ${
                      isPaymentBalanced
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-red-50 text-red-800 border border-red-200"
                    }`}
                  >
                    <span>Allocated: ₹{allocatedPaymentSum.toFixed(2)}</span>
                    <span>
                      {isPaymentBalanced
                        ? "✓ Fully Balanced"
                        : paymentRemaining > 0
                        ? `₹${paymentRemaining.toFixed(2)} Remaining`
                        : `₹${Math.abs(paymentRemaining).toFixed(2)} Over`}
                    </span>
                  </div>
                  </>
                  )}

                  {/* Validation Error Message */}
                  {posError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-1.5">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{posError}</span>
                    </div>
                  )}

                  {/* Big Checkout Action Button */}
                  <Button
                    type="button"
                    onClick={handleCompleteSale}
                    disabled={submitting || cart.length === 0 || !isPaymentBalanced}
                    className="w-full py-2.5 text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Generating Bill...
                      </>
                    ) : (
                      <>
                        <Receipt className="w-4 h-4" />
                        Complete Sale & Issue Bill
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: INVOICES & SALES REGISTER */}
      {/* ========================================================================= */}
      {activeTab === "history" && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <Card className="border-gray-200 shadow-sm">
            <CardContent className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                {/* Search */}
                <div className="relative md:col-span-2">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                  <Input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search by Invoice #, Customer or Phone..."
                    className="pl-9 text-xs"
                  />
                </div>

                {/* Status Filter */}
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="text-xs border border-gray-200 rounded-md px-2 py-1.5 bg-white text-gray-700"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>

                {/* Payment Method Filter */}
                <select
                  value={paymentMethodFilter}
                  onChange={(e) => {
                    setPaymentMethodFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="text-xs border border-gray-200 rounded-md px-2 py-1.5 bg-white text-gray-700"
                >
                  <option value="ALL">All Payment Methods</option>
                  <option value="CASH">Cash Only</option>
                  <option value="UPI">UPI Digital</option>
                  <option value="CREDIT">Khata Credit</option>
                  <option value="SPLIT">Split Payments</option>
                </select>

                {/* Refresh Button */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchSalesHistory}
                  disabled={loadingSales}
                  className="text-xs text-gray-700"
                >
                  <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loadingSales ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </div>

              {/* Date Filters */}
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-gray-100 text-xs">
                <span className="text-gray-500 font-medium flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  Date Range:
                </span>
                <input
                  type="date"
                  value={fromDateFilter}
                  onChange={(e) => {
                    setFromDateFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="border border-gray-200 rounded px-2 py-1 text-xs"
                />
                <span className="text-gray-400">to</span>
                <input
                  type="date"
                  value={toDateFilter}
                  onChange={(e) => {
                    setToDateFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="border border-gray-200 rounded px-2 py-1 text-xs"
                />
                {(fromDateFilter || toDateFilter || historySearch || statusFilter !== "ALL" || paymentMethodFilter !== "ALL") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFromDateFilter("");
                      setToDateFilter("");
                      setHistorySearch("");
                      setStatusFilter("ALL");
                      setPaymentMethodFilter("ALL");
                      setHistoryPage(1);
                    }}
                    className="text-xs text-red-600 hover:text-red-700 h-7 px-2"
                  >
                    Reset Filters
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Sales Register Table */}
          <Card className="border-gray-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-gray-100 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold text-gray-800">
                Invoices History ({totalSalesCount})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loadingSales ? (
                <div className="py-16 text-center text-gray-400 space-y-2">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto text-emerald-600" />
                  <p className="text-xs">Loading sales register...</p>
                </div>
              ) : sales.length === 0 ? (
                <div className="py-16 text-center text-gray-400 space-y-2">
                  <Receipt className="w-10 h-10 mx-auto text-gray-300 stroke-[1.5]" />
                  <p className="text-sm font-medium text-gray-500">No invoices found</p>
                  <p className="text-xs text-gray-400">Try adjusting your search terms or filters</p>
                </div>
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-gray-50/70 text-[11px] text-gray-600">
                        <TableHead>Invoice #</TableHead>
                        <TableHead>Date & Time</TableHead>
                        <TableHead>Customer</TableHead>
                        <TableHead className="text-center">Items</TableHead>
                        <TableHead className="text-right">Grand Total</TableHead>
                        <TableHead>Payment Mode</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sales.map((sale) => {
                        const isCancelled = sale.status === "CANCELLED";
                        return (
                          <TableRow key={sale._id} className="hover:bg-gray-50/50 text-xs">
                            <TableCell className="font-bold text-emerald-900">
                              <Link
                                href={`/billing/${sale._id}`}
                                className="hover:underline flex items-center gap-1"
                              >
                                {sale.invoiceNumber}
                              </Link>
                            </TableCell>
                            <TableCell className="text-gray-600">
                              {new Date(sale.invoiceDate).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}{" "}
                              <span className="text-[10px] text-gray-400">
                                {new Date(sale.invoiceDate).toLocaleTimeString("en-IN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </TableCell>
                            <TableCell>
                              <div className="font-semibold text-gray-900">
                                {sale.customerSnapshot?.name || "Walk-in Customer"}
                              </div>
                              {sale.customerSnapshot?.phone && (
                                <div className="text-[10px] text-gray-500">
                                  {sale.customerSnapshot.phone}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-center text-gray-700">
                              {sale.items.length}
                            </TableCell>
                            <TableCell className="text-right font-bold text-gray-900">
                              ₹{sale.grandTotal.toFixed(2)}
                            </TableCell>
                            <TableCell>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                                  sale.payment.method === "CASH"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : sale.payment.method === "UPI"
                                    ? "bg-indigo-100 text-indigo-800"
                                    : sale.payment.method === "CREDIT"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-purple-100 text-purple-800"
                                }`}
                              >
                                {sale.payment.method}
                              </span>
                              {sale.payment.creditAmount > 0 && (
                                <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                                  Credit: ₹{sale.payment.creditAmount.toFixed(2)}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                                  isCancelled
                                    ? "bg-red-100 text-red-800"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {sale.status}
                              </span>
                            </TableCell>
                            <TableCell className="text-right space-x-1">
                              <Link
                                href={`/billing/${sale._id}`}
                                className="inline-flex items-center px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 rounded"
                              >
                                <Eye className="w-3 h-3 mr-1" />
                                View
                              </Link>
                              {!isCancelled && (
                                <button
                                  type="button"
                                  onClick={() => setSaleToCancel(sale)}
                                  className="inline-flex items-center px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 rounded"
                                >
                                  <Ban className="w-3 h-3 mr-1" />
                                  Cancel
                                </button>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile Invoice Cards */}
                <div className="md:hidden divide-y divide-gray-100">
                  {sales.map((sale) => {
                    const isCancelled = sale.status === "CANCELLED";
                    return (
                      <div key={sale._id} className="p-3.5 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              href={`/billing/${sale._id}`}
                              className="font-bold text-sm text-emerald-900 hover:underline"
                            >
                              {sale.invoiceNumber}
                            </Link>
                            <div className="text-[11px] text-gray-500">
                              {new Date(sale.invoiceDate).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                              isCancelled
                                ? "bg-red-100 text-red-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {sale.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-gray-700">
                          <span className="font-medium truncate">
                            {sale.customerSnapshot?.name || "Walk-in Customer"}
                          </span>
                          <span className="font-bold text-sm text-gray-900">
                            ₹{sale.grandTotal.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-slate-100 text-slate-700">
                            {sale.payment.method} &bull; {sale.items.length} item(s)
                          </span>
                          <div className="flex items-center gap-2">
                            <Link
                              href={`/billing/${sale._id}`}
                              className="inline-flex items-center px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 rounded"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              View
                            </Link>
                            {!isCancelled && (
                              <button
                                type="button"
                                onClick={() => setSaleToCancel(sale)}
                                className="inline-flex items-center px-2.5 py-1 text-xs font-semibold text-red-600 bg-red-50 rounded"
                              >
                                <Ban className="w-3.5 h-3.5 mr-1" />
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between p-3 border-t border-gray-100 text-xs">
                  <span className="text-gray-500">
                    Page {historyPage} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={historyPage <= 1}
                      onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                      className="text-xs h-7 px-2"
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={historyPage >= totalPages}
                      onClick={() => setHistoryPage((p) => p + 1)}
                      className="text-xs h-7 px-2"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: DAILY SALES ANALYTICS & KPIS */}
      {/* ========================================================================= */}
      {activeTab === "analytics" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Card 1: Today's Total Sales */}
            <Card className="border-gray-200 shadow-sm bg-gradient-to-br from-emerald-50 to-white">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-emerald-800">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Today&apos;s Gross Sales
                  </span>
                  <Receipt className="w-5 h-5 text-emerald-600" />
                </div>
                <div className="text-2xl font-black text-emerald-950">
                  ₹{dashboardKPIs?.todaySalesAmount.toFixed(2) || "0.00"}
                </div>
                <div className="text-xs text-emerald-700 font-medium">
                  {dashboardKPIs?.todaySalesCount || 0} invoices issued today
                </div>
              </CardContent>
            </Card>

            {/* Card 2: Cash Collected */}
            <Card className="border-gray-200 shadow-sm bg-gradient-to-br from-green-50 to-white">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-green-800">
                  <span className="text-xs font-bold uppercase tracking-wider">Cash Collected</span>
                  <Banknote className="w-5 h-5 text-green-600" />
                </div>
                <div className="text-2xl font-black text-green-950">
                  ₹{dashboardKPIs?.todayCashAmount.toFixed(2) || "0.00"}
                </div>
                <div className="text-xs text-green-700 font-medium">Drawer cash received</div>
              </CardContent>
            </Card>

            {/* Card 3: UPI Collected */}
            <Card className="border-gray-200 shadow-sm bg-gradient-to-br from-blue-50 to-white">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-blue-800">
                  <span className="text-xs font-bold uppercase tracking-wider">UPI Digital Paid</span>
                  <Smartphone className="w-5 h-5 text-blue-600" />
                </div>
                <div className="text-2xl font-black text-blue-950">
                  ₹{dashboardKPIs?.todayUpiAmount.toFixed(2) || "0.00"}
                </div>
                <div className="text-xs text-blue-700 font-medium">Instant bank settlement</div>
              </CardContent>
            </Card>

            {/* Card 4: New Credit Extended Today */}
            <Card className="border-gray-200 shadow-sm bg-gradient-to-br from-amber-50 to-white">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-amber-800">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Today&apos;s Credit Given
                  </span>
                  <BookOpenText className="w-5 h-5 text-amber-600" />
                </div>
                <div className="text-2xl font-black text-amber-950">
                  ₹{dashboardKPIs?.todayCreditAmount.toFixed(2) || "0.00"}
                </div>
                <div className="text-xs text-amber-700 font-medium">Added to farmer khata</div>
              </CardContent>
            </Card>

            {/* Card 5: Total Shop Outstanding Credit */}
            <Card className="border-gray-200 shadow-sm bg-gradient-to-br from-red-50 to-white">
              <CardContent className="p-5 space-y-1">
                <div className="flex items-center justify-between text-red-800">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Total Customer Credit Due
                  </span>
                  <AlertCircle className="w-5 h-5 text-red-600" />
                </div>
                <div className="text-2xl font-black text-red-950">
                  ₹{dashboardKPIs?.totalOutstandingCredit.toFixed(2) || "0.00"}
                </div>
                <div className="text-xs text-red-700 font-medium">Total outstanding across all farmers</div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Quick Customer Dialog */}
      <QuickCustomerDialog
        open={showQuickCustomerModal}
        onClose={() => setShowQuickCustomerModal(false)}
        onCustomerCreated={(cust) => {
          setSelectedCustomer(cust);
          setIsWalkIn(false);
          toast.success(`Customer "${cust.name}" registered and selected.`);
        }}
      />

      {/* Cancellation Dialog */}
      {saleToCancel && (
        <CancelSaleDialog
          open={Boolean(saleToCancel)}
          invoiceNumber={saleToCancel.invoiceNumber}
          grandTotal={saleToCancel.grandTotal}
          creditAmount={saleToCancel.payment.creditAmount}
          onClose={() => setSaleToCancel(null)}
          onConfirm={handleConfirmCancel}
        />
      )}
    </div>
  );
}
