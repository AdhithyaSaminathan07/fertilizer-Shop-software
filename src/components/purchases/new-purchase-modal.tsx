"use client";

import * as React from "react";
import { useState, useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Building2,
  FileText,
  AlertCircle,
  CheckCircle2,
  Layers,
  CreditCard,
  Box,
  Clock,
  Check,
  Search,
  X,
  MapPin,
  Store,
  Warehouse,
  Split,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import type { ISupplier } from "@/types/supplier";
import type { IPurchase } from "@/types/purchase";

interface ProductOption {
  _id: string;
  name: string;
  sku?: string;
  brand: string;
  primaryUnit: string;
  purchasePrice?: number;
  currentStock?: number;
  status?: string;
  unitConversion?: {
    enabled: boolean;
    baseUnit: string;
    conversionRatio: number;
  };
}

interface CategoryOption {
  _id: string;
  name: string;
}

const PRODUCT_UNITS = [
  "BAGS",
  "KG",
  "G",
  "L",
  "ML",
  "PIECES",
  "BOXES",
  "BOTTLES",
  "CANS",
  "PACKETS",
];

interface FormBatch {
  batchNumber: string;
  manufacturingDate?: string;
  expiryDate?: string;
  quantity: number;
}

interface FormSplit {
  destinationLocationId: string;
  quantity: number;
}

interface FormItem {
  id: string;
  itemId?: string;
  receivedQty?: number;
  isManualProduct: boolean;
  productId: string;
  productName: string;
  brand: string;
  primaryUnit: string;
  sku?: string;
  saveToCatalogue: boolean;
  manualSellingPrice?: number;
  manualCategoryId?: string;
  orderedQty: number;
  unitPurchasePrice: number;
  discountAmount: number;
  taxRate: number;
  destinationLocationId?: string;
  isSplitDestination?: boolean;
  destinationSplits?: FormSplit[];
  batches: FormBatch[];
  showCatalogueSelector?: boolean;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function createDefaultItem(id: string): FormItem {
  return {
    id,
    isManualProduct: false,
    productId: "",
    productName: "",
    brand: "",
    primaryUnit: "BAGS",
    sku: "",
    saveToCatalogue: false,
    manualSellingPrice: undefined,
    manualCategoryId: "",
    orderedQty: 1,
    unitPurchasePrice: 0,
    discountAmount: 0,
    taxRate: 5,
    destinationLocationId: "",
    isSplitDestination: false,
    destinationSplits: [],
    batches: [{ batchNumber: "", quantity: 1 }],
    showCatalogueSelector: true,
  };
}

interface NewPurchaseModalProps {
  open: boolean;
  editPurchase?: IPurchase | null;
  onClose: () => void;
  onSuccess: (createdId?: string) => void;
}

function toYmd(val?: string | Date | null): string {
  if (!val) return new Date().toISOString().split("T")[0];
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().split("T")[0];
  return d.toISOString().split("T")[0];
}

function buildInitialItemsFromPurchase(purchase: IPurchase): FormItem[] {
  return (purchase.items || []).map((it, idx) => ({
    id: it.id || it._id || `item-edit-${idx}`,
    itemId: it.id || it._id,
    receivedQty: Number(it.receivedQty || 0),
    isManualProduct: Boolean(it.isManualProduct || !it.productId),
    productId: it.productId ? String(it.productId) : "",
    productName: it.productSnapshot?.name || "",
    brand: it.productSnapshot?.brand || "",
    primaryUnit: String(it.unit || it.productSnapshot?.primaryUnit || "BAGS"),
    sku: it.productSnapshot?.sku || "",
    saveToCatalogue: Boolean(it.saveToCatalogue),
    orderedQty: Number(it.orderedQty || 1),
    unitPurchasePrice: Number(it.unitPurchasePrice || 0),
    discountAmount: Number(it.discountAmount || 0),
    taxRate: Number(it.taxRate || 0),
    destinationLocationId: it.preferredDestinationLocationId
      ? String(it.preferredDestinationLocationId)
      : "",
    isSplitDestination: false,
    destinationSplits: [],
    batches:
      it.batches && it.batches.length > 0
        ? it.batches.map((b) => ({
            batchNumber: b.batchNumber || "",
            manufacturingDate: b.manufacturingDate ? toYmd(b.manufacturingDate) : undefined,
            expiryDate: b.expiryDate ? toYmd(b.expiryDate) : undefined,
            quantity: Number(b.quantity || 0),
          }))
        : [{ batchNumber: "", quantity: Number(it.orderedQty || 1) }],
    showCatalogueSelector: false,
  }));
}

function NewPurchaseModalContent({
  editPurchase,
  onClose,
  onSuccess,
}: {
  editPurchase?: IPurchase | null;
  onClose: () => void;
  onSuccess: (createdId?: string) => void;
}) {
  const toast = useToast();
  const isEditMode = Boolean(editPurchase);
  const isAmendMode = Boolean(
    editPurchase &&
      (editPurchase.status === "PARTIALLY_RECEIVED" || editPurchase.status === "RECEIVED")
  );
  const [amendReason, setAmendReason] = useState("");

  // Reference data
  const [suppliers, setSuppliers] = useState<ISupplier[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [productSearchByItem, setProductSearchByItem] = useState<Record<string, string>>({});
  const [searchingProducts, setSearchingProducts] = useState(false);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [stockLocations, setStockLocations] = useState<
    { id: string; name: string; code: string; type: string }[]
  >([]);
  const [destinationLocationId, setDestinationLocationId] = useState(() =>
    editPurchase?.preferredDestinationLocationId
      ? String(editPurchase.preferredDestinationLocationId)
      : ""
  );
  const [retailProvisioningError, setRetailProvisioningError] = useState("");
  const [dataLoading, setDataLoading] = useState(true);

  // Form states
  const [selectedSupplierId, setSelectedSupplierId] = useState(() =>
    editPurchase?.supplierId ? String(editPurchase.supplierId) : ""
  );
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState(
    () => editPurchase?.supplierInvoiceNumber || ""
  );
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState(() =>
    toYmd(editPurchase?.supplierInvoiceDate)
  );
  const [purchaseDate, setPurchaseDate] = useState(() =>
    toYmd(editPurchase?.purchaseDate)
  );
  const [amountPaid, setAmountPaid] = useState<number>(() =>
    Number(editPurchase?.amountPaid || 0)
  );
  const [paymentMethod, setPaymentMethod] = useState<
    "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE"
  >(() => editPurchase?.paymentMethod || "CASH");
  const [paymentReference, setPaymentReference] = useState(
    () => editPurchase?.paymentReference || ""
  );
  const [notes, setNotes] = useState(() => editPurchase?.notes || "");

  const [items, setItems] = useState<FormItem[]>(() =>
    editPurchase ? buildInitialItemsFromPurchase(editPurchase) : [createDefaultItem("item-1")]
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [supplierSearch, setSupplierSearch] = useState("");
  const [isSupplierDropdownOpen, setIsSupplierDropdownOpen] = useState(false);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `pur-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  // Prevent accidental Escape closure while submitting
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [submitting, onClose]);

  // Fetch active suppliers, products, and categories
  useEffect(() => {
    let ignore = false;
    async function loadData() {
      setDataLoading(true);
      try {
        const [supRes, prodRes, catRes] = await Promise.all([
          fetch("/api/suppliers?status=ACTIVE&limit=100", { credentials: "same-origin" }),
          fetch("/api/products?status=ACTIVE&limit=100", { credentials: "same-origin" }),
          fetch("/api/categories?status=ACTIVE&limit=100", { credentials: "same-origin" }),
        ]);

        if (ignore) return;

        if (supRes.status === 401 || prodRes.status === 401) {
          setErrorMessage("Your session is unauthenticated. Please sign in to record purchases.");
          return;
        }

        if (supRes.ok) {
          const supData = await supRes.json();
          if (supData.success && supData.data?.suppliers) {
            setSuppliers(supData.data.suppliers);
          }
        }

        if (prodRes.ok) {
          const prodData = await prodRes.json();
          if (prodData.success) {
            const loadedProducts = prodData.data?.items || prodData.data?.products || [];
            setProducts(loadedProducts);
          }
        }

        if (catRes.ok) {
          const catData = await catRes.json();
          if (catData.success && catData.data?.categories) {
            setCategories(catData.data.categories);
          }
        }

        const locRes = await fetch("/api/warehouse/locations?status=ACTIVE");
        if (locRes.ok && !ignore) {
          const locData = await locRes.json();
          if (locData.success && Array.isArray(locData.data?.locations)) {
            const normalized = locData.data.locations.map((l: any) => ({
              id: String(l.id || l._id || ""),
              name: l.name,
              code: l.code,
              type: l.type,
            }));
            setStockLocations(normalized);
            setRetailProvisioningError(locData.data?.retailProvisioningError || "");
            const preferred =
              normalized.find((l: any) => l.type === "WAREHOUSE") || normalized[0];
            if (preferred?.id) {
              setDestinationLocationId((prev) => prev || preferred.id);
            }
          }
        }
      } catch (err) {
        console.error("Failed to load reference data:", err);
      } finally {
        if (!ignore) setDataLoading(false);
      }
    }
    loadData();
    return () => {
      ignore = true;
    };
  }, []);

  const selectedSupplier = suppliers.find((s) => (s.id || s._id) === selectedSupplierId);

  function handleSetItemMode(itemId: string, mode: "EXISTING" | "NEW") {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        if (mode === "EXISTING") {
          return {
            ...item,
            isManualProduct: false,
            saveToCatalogue: false,
            showCatalogueSelector: !item.productId,
          };
        }
        return {
          ...item,
          isManualProduct: true,
          productId: "",
          sku: "",
          showCatalogueSelector: false,
        };
      })
    );
  }

  function handleProductSearchChange(itemId: string, term: string) {
    setProductSearchByItem((prev) => ({ ...prev, [itemId]: term }));
    const trimmed = term.trim();
    if (trimmed.length < 2) return;

    setSearchingProducts(true);
    fetch(
      `/api/products?status=ACTIVE&limit=50&search=${encodeURIComponent(trimmed)}`,
      { credentials: "same-origin" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((prodData) => {
        if (!prodData?.success) return;
        const found: ProductOption[] =
          prodData.data?.items || prodData.data?.products || [];
        if (found.length === 0) return;
        setProducts((prev) => {
          const map = new Map<string, ProductOption>();
          for (const p of prev) map.set(p._id, p);
          for (const p of found) map.set(p._id, p);
          return Array.from(map.values());
        });
      })
      .catch(() => {})
      .finally(() => setSearchingProducts(false));
  }

  function handleToggleCatalogueSelector(itemId: string) {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, showCatalogueSelector: !item.showCatalogueSelector }
          : item
      )
    );
  }

  function handleProductSelect(itemId: string, productId: string) {
    const prod = products.find((p) => p._id === productId);
    if (!prod) return;

    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          const newPrice =
            typeof prod.purchasePrice === "number" && prod.purchasePrice > 0
              ? prod.purchasePrice
              : item.unitPurchasePrice || 0;

          return {
            ...item,
            isManualProduct: false,
            productId: prod._id,
            productName: prod.name,
            brand: prod.brand || "",
            primaryUnit: prod.primaryUnit || "BAGS",
            sku: prod.sku || "",
            unitPurchasePrice: newPrice,
            saveToCatalogue: false,
            showCatalogueSelector: false,
            batches:
              item.batches.length === 1
                ? [{ ...item.batches[0], quantity: item.orderedQty }]
                : item.batches,
          };
        }
        return item;
      })
    );
  }

  function handleDisconnectCatalogue(itemId: string) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          return {
            ...item,
            productId: "",
            isManualProduct: true,
            sku: "",
            saveToCatalogue: false,
          };
        }
        return item;
      })
    );
  }

  function handleItemChange(itemId: string, field: keyof FormItem, value: any) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          if (field === "orderedQty") {
            const newQty = parseFloat(value) || 0;
            if (item.batches.length === 1) {
              return {
                ...item,
                orderedQty: newQty,
                batches: [{ ...item.batches[0], quantity: newQty }],
              };
            }
          }
          return {
            ...item,
            [field]: value,
          };
        }
        return item;
      })
    );
  }

  function handleAddItem() {
    const newId = `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    setItems((prev) => [...prev, createDefaultItem(newId)]);
  }

  function handleRemoveItem(itemId: string) {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  }

  function handleAddBatch(itemId: string) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          const allocated = item.batches.reduce((sum, b) => sum + (Number(b.quantity) || 0), 0);
          const remaining = Math.max(0, round2(item.orderedQty - allocated));
          const nextQty = remaining > 0 ? remaining : 1;

          return {
            ...item,
            batches: [...item.batches, { batchNumber: "", quantity: nextQty }],
          };
        }
        return item;
      })
    );
  }

  function handleRemoveBatch(itemId: string, batchIdx: number) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId && item.batches.length > 1) {
          return {
            ...item,
            batches: item.batches.filter((_, idx) => idx !== batchIdx),
          };
        }
        return item;
      })
    );
  }

  function handleBatchChange(
    itemId: string,
    batchIdx: number,
    field: keyof FormBatch,
    val: any
  ) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          const updatedBatches = item.batches.map((b, idx) =>
            idx === batchIdx ? { ...b, [field]: val } : b
          );
          return { ...item, batches: updatedBatches };
        }
        return item;
      })
    );
  }

  const itemCalculations = items.map((item) => {
    const gross = round2(item.orderedQty * item.unitPurchasePrice);
    const discount = Math.min(gross, round2(item.discountAmount || 0));
    const taxable = round2(gross - discount);
    const tax = round2(taxable * ((item.taxRate || 0) / 100));
    const lineTotal = round2(taxable + tax);
    return { gross, discount, taxable, tax, lineTotal };
  });

  const totals = itemCalculations.reduce(
    (acc, cur) => ({
      gross: round2(acc.gross + cur.gross),
      taxable: round2(acc.taxable + cur.taxable),
      discount: round2(acc.discount + cur.discount),
      tax: round2(acc.tax + cur.tax),
      grandTotal: round2(acc.grandTotal + cur.lineTotal),
    }),
    { gross: 0, taxable: 0, discount: 0, tax: 0, grandTotal: 0 }
  );

  const outstanding = Math.max(0, round2(totals.grandTotal - (amountPaid || 0)));

  function reportValidationError(message: string, elementId?: string, fieldKey?: string) {
    setErrorMessage(message);
    if (fieldKey) {
      setFieldErrors({ [fieldKey]: message });
    }
    if (elementId && typeof document !== "undefined") {
      const el = document.getElementById(elementId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus?.();
      }
    }
  }

  async function handleSubmit(receiveNow: boolean) {
    if (submitting) return;
    setErrorMessage("");
    setFieldErrors({});

    if (!selectedSupplierId) {
      setIsSupplierDropdownOpen(true);
      reportValidationError("Please select a registered supplier.", "supplier-select", "supplier");
      return;
    }

    if (!supplierInvoiceNumber.trim()) {
      reportValidationError(
        "Supplier invoice number is required.",
        "invoice-no-input",
        "invoiceNumber"
      );
      return;
    }

    if (!supplierInvoiceDate) {
      reportValidationError(
        "Supplier invoice date is required.",
        "invoice-date-input",
        "invoiceDate"
      );
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.isManualProduct && !it.productId) {
        reportValidationError(
          `Select an existing Inventory product or switch to 'New Product'.`,
          `prod-search-${it.id}`,
          `item-${it.id}-product`
        );
        return;
      }

      if (it.productId) {
        const matchedProd = products.find((p) => p._id === it.productId);
        if (
          matchedProd &&
          it.primaryUnit &&
          matchedProd.primaryUnit &&
          it.primaryUnit.toUpperCase() !== matchedProd.primaryUnit.toUpperCase()
        ) {
          reportValidationError(
            `Unit must be '${matchedProd.primaryUnit}' for this product.`,
            `prod-unit-${it.id}`,
            `item-${it.id}-unit`
          );
          return;
        }
      }

      if (!it.productName.trim() || it.productName.trim().length < 2) {
        reportValidationError(
          `Product name must be at least 2 characters.`,
          `prod-name-${it.id}`,
          `item-${it.id}-name`
        );
        return;
      }

      if (it.orderedQty <= 0) {
        reportValidationError(
          `Quantity must be greater than 0.`,
          `qty-${it.id}`,
          `item-${it.id}-qty`
        );
        return;
      }

      if (it.unitPurchasePrice < 0) {
        reportValidationError(
          `Cost price cannot be negative.`,
          `price-${it.id}`,
          `item-${it.id}-price`
        );
        return;
      }

      const hasAnyBatchNumber = it.batches.some((b) => b.batchNumber.trim() !== "");

      if (receiveNow) {
        let batchTotal = 0;
        for (let bIdx = 0; bIdx < it.batches.length; bIdx++) {
          const b = it.batches[bIdx];
          if (!b.batchNumber.trim()) {
            reportValidationError(
              `Batch number is required for immediate stock inward.`,
              `batch-no-${it.id}-${bIdx}`,
              `item-${it.id}-batch-${bIdx}`
            );
            return;
          }
          if (b.quantity <= 0) {
            reportValidationError(
              `Batch quantity must be greater than 0.`,
              `batch-qty-${it.id}-${bIdx}`,
              `item-${it.id}-batchqty-${bIdx}`
            );
            return;
          }
          if (b.manufacturingDate && b.expiryDate) {
            if (new Date(b.manufacturingDate) > new Date(b.expiryDate)) {
              reportValidationError(
                `Expiry date must be on or after manufacturing date.`,
                `batch-no-${it.id}-${bIdx}`,
                `item-${it.id}-batch-${bIdx}`
              );
              return;
            }
          }
          batchTotal = round2(batchTotal + b.quantity);
        }

        if (round2(batchTotal) !== round2(it.orderedQty)) {
          reportValidationError(
            `Batch quantities (${batchTotal}) must equal ordered quantity (${it.orderedQty}).`,
            `qty-${it.id}`,
            `item-${it.id}-qty`
          );
          return;
        }
      } else if (hasAnyBatchNumber) {
        let batchTotal = 0;
        for (let bIdx = 0; bIdx < it.batches.length; bIdx++) {
          const b = it.batches[bIdx];
          if (b.batchNumber.trim()) {
            if (b.quantity <= 0) {
              reportValidationError(
                `Batch quantity must be greater than 0.`,
                `batch-qty-${it.id}-${bIdx}`,
                `item-${it.id}-batchqty-${bIdx}`
              );
              return;
            }
            if (b.manufacturingDate && b.expiryDate) {
              if (new Date(b.manufacturingDate) > new Date(b.expiryDate)) {
                reportValidationError(
                  `Expiry date must be on or after manufacturing date.`,
                  `batch-no-${it.id}-${bIdx}`,
                  `item-${it.id}-batch-${bIdx}`
                );
                return;
              }
            }
            batchTotal = round2(batchTotal + b.quantity);
          }
        }
        if (round2(batchTotal) !== round2(it.orderedQty)) {
          reportValidationError(
            `Batch quantities (${batchTotal}) must equal ordered quantity (${it.orderedQty}).`,
            `qty-${it.id}`,
            `item-${it.id}-qty`
          );
          return;
        }
      }
      // Prevent immediate inward of purchase-only items without a catalogue product
      const isPurchaseOnlyLine = (it.isManualProduct || !it.productId) && !it.saveToCatalogue;
      if (receiveNow && isPurchaseOnlyLine) {
        reportValidationError(
          `Purchase-only item '${it.productName || `Line #${i + 1}`}' cannot be received into stock. Check 'Save to Catalogue' or save as Pending Receipt.`,
          `prod-${it.id}`,
          `item-${it.id}-product`
        );
        return;
      }

      // Destination validation for immediate inward
      if (receiveNow && stockLocations.length > 0 && !isPurchaseOnlyLine) {
        if (it.isSplitDestination) {
          const splits = it.destinationSplits || [];
          if (splits.length === 0) {
            reportValidationError(
              `Add at least one destination split.`,
              `qty-${it.id}`,
              `item-${it.id}-dest`
            );
            return;
          }
          let splitSum = 0;
          for (const s of splits) {
            if (!s.destinationLocationId) {
              reportValidationError(
                `Select a valid destination for all splits.`,
                `qty-${it.id}`,
                `item-${it.id}-dest`
              );
              return;
            }
            if (!s.quantity || s.quantity <= 0) {
              reportValidationError(
                `Split destination quantity must be greater than 0.`,
                `qty-${it.id}`,
                `item-${it.id}-dest`
              );
              return;
            }
            splitSum = round2(splitSum + Number(s.quantity));
          }
          if (Math.abs(splitSum - round2(it.orderedQty)) > 0.001) {
            reportValidationError(
              `Split quantities (${splitSum}) must equal line quantity (${it.orderedQty}).`,
              `qty-${it.id}`,
              `item-${it.id}-dest`
            );
            return;
          }
        } else {
          const effectiveLocId = it.destinationLocationId || destinationLocationId;
          if (!effectiveLocId) {
            reportValidationError(
              `Select a Stock Destination (Retail Inventory or Warehouse).`,
              `qty-${it.id}`,
              `item-${it.id}-dest`
            );
            return;
          }
        }
      }
    }

    setSubmitting(true);
    try {
      if (isEditMode && editPurchase) {
        if (isAmendMode && amendReason.trim().length < 5) {
          reportValidationError(
            "Please enter a reason for change (at least 5 characters) before saving.",
            "amend-reason-input",
            "amendReason"
          );
          setSubmitting(false);
          return;
        }
        for (const it of items) {
          if ((it.receivedQty || 0) > 0 && Number(it.orderedQty) < (it.receivedQty || 0)) {
            reportValidationError(
              `Ordered quantity for '${it.productName}' cannot be less than already received (${it.receivedQty} ${it.primaryUnit}).`
            );
            setSubmitting(false);
            return;
          }
        }

        const purchaseId = editPurchase.id || editPurchase._id;
        const mappedItems = items.map((it) => {
          const isManual = it.isManualProduct || !it.productId;
          const effectiveLocId = it.destinationLocationId || destinationLocationId;
          return {
            itemId: it.itemId,
            productId: isManual ? undefined : it.productId,
            isManualProduct: isManual,
            manualProductName: isManual ? it.productName.trim() : undefined,
            manualBrand: isManual ? it.brand.trim() || undefined : undefined,
            manualUnit: isManual ? it.primaryUnit.trim() || "BAGS" : undefined,
            manualSellingPrice:
              isManual && it.manualSellingPrice ? Number(it.manualSellingPrice) : undefined,
            manualCategoryId:
              isManual && it.manualCategoryId ? it.manualCategoryId : undefined,
            saveToCatalogue: Boolean(isManual && it.saveToCatalogue),
            orderedQty: Number(it.orderedQty),
            unitPurchasePrice: Number(it.unitPurchasePrice),
            discountAmount: Number(it.discountAmount || 0),
            taxRate: Number(it.taxRate || 0),
            destinationLocationId: effectiveLocId || undefined,
            batches: it.batches
              .filter((b) => b.batchNumber.trim())
              .map((b) => ({
                batchNumber: b.batchNumber.trim().toUpperCase(),
                manufacturingDate: b.manufacturingDate
                  ? new Date(b.manufacturingDate).toISOString()
                  : undefined,
                expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString() : undefined,
                quantity: Number(b.quantity),
              })),
          };
        });

        const endpoint = isAmendMode
          ? `/api/purchases/${purchaseId}/amend`
          : `/api/purchases/${purchaseId}`;
        const method = isAmendMode ? "POST" : "PATCH";
        const bodyPayload = isAmendMode
          ? {
              reason: amendReason.trim(),
              supplierInvoiceNumber: supplierInvoiceNumber.trim(),
              supplierInvoiceDate: new Date(supplierInvoiceDate).toISOString(),
              purchaseDate: purchaseDate ? new Date(purchaseDate).toISOString() : undefined,
              destinationLocationId: destinationLocationId || "",
              notes: notes.trim() || "",
              items: mappedItems,
            }
          : {
              supplierId: selectedSupplierId,
              supplierInvoiceNumber: supplierInvoiceNumber.trim(),
              supplierInvoiceDate: new Date(supplierInvoiceDate).toISOString(),
              purchaseDate: purchaseDate ? new Date(purchaseDate).toISOString() : undefined,
              destinationLocationId: destinationLocationId || "",
              amountPaid: editPurchase.status === "DRAFT" ? Number(amountPaid || 0) : undefined,
              notes: notes.trim() || "",
              items: mappedItems,
            };

        const res = await fetch(endpoint, {
          method,
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        });
        const data = await res.json();
        if (!res.ok) {
          const errorText =
            typeof data.error === "string"
              ? data.error
              : data.error?.message || data.message || "Failed to update purchase";
          throw new Error(errorText);
        }
        toast.success(
          isAmendMode ? "Purchase details updated." : "Purchase updated successfully."
        );
        onSuccess(purchaseId);
        return;
      }

      const payload = {
        supplierId: selectedSupplierId,
        supplierInvoiceNumber: supplierInvoiceNumber.trim(),
        supplierInvoiceDate: new Date(supplierInvoiceDate).toISOString(),
        purchaseDate: purchaseDate ? new Date(purchaseDate).toISOString() : undefined,
        status: receiveNow ? "RECEIVED" : "PENDING_RECEIPT",
        amountPaid: Number(amountPaid || 0),
        paymentMethod: amountPaid > 0 ? paymentMethod : undefined,
        paymentReference:
          amountPaid > 0 && paymentReference.trim() ? paymentReference.trim() : undefined,
        receiveNow,
        destinationLocationId: destinationLocationId || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey,
        items: items.map((it) => {
          const isManual = it.isManualProduct || !it.productId;
          const effectiveLocId = it.destinationLocationId || destinationLocationId;
          return {
            productId: isManual ? undefined : it.productId,
            isManualProduct: isManual,
            manualProductName: isManual ? it.productName.trim() : undefined,
            manualBrand: isManual ? it.brand.trim() || undefined : undefined,
            manualUnit: isManual ? it.primaryUnit.trim() || "BAGS" : undefined,
            manualSellingPrice:
              isManual && it.manualSellingPrice ? Number(it.manualSellingPrice) : undefined,
            manualCategoryId:
              isManual && it.manualCategoryId ? it.manualCategoryId : undefined,
            saveToCatalogue: Boolean(isManual && it.saveToCatalogue),
            orderedQty: Number(it.orderedQty),
            unitPurchasePrice: Number(it.unitPurchasePrice),
            discountAmount: Number(it.discountAmount || 0),
            taxRate: Number(it.taxRate || 0),
            destinationLocationId:
              !it.isSplitDestination &&
              !( (it.isManualProduct || !it.productId) && !it.saveToCatalogue ) &&
              effectiveLocId
                ? effectiveLocId
                : undefined,
            destinationSplits:
              receiveNow && it.isSplitDestination && it.destinationSplits
                ? it.destinationSplits.map((s) => ({
                    destinationLocationId: s.destinationLocationId,
                    quantity: Number(s.quantity),
                  }))
                : undefined,
            batches: it.batches
              .filter((b) => b.batchNumber.trim())
              .map((b) => ({
                batchNumber: b.batchNumber.trim().toUpperCase(),
                manufacturingDate: b.manufacturingDate
                  ? new Date(b.manufacturingDate).toISOString()
                  : undefined,
                expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString() : undefined,
                quantity: Number(b.quantity),
              })),
          };
        }),
      };

      const res = await fetch("/api/purchases", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        const errorText =
          typeof data.error === "string"
            ? data.error
            : data.error?.message || data.message || "Failed to record purchase entry";
        throw new Error(errorText);
      }

      const createdId = data.data?.purchase?._id || data.data?.purchase?.id;
      toast.success("Purchase bill recorded successfully.");
      onSuccess(createdId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to record purchase entry";
      setErrorMessage(msg);
      toast.error(msg);
      setSubmitting(false);
    }
  }

  const filteredSuppliers = suppliers.filter((s) => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      (s.phone || "").toLowerCase().includes(q) ||
      (s.gstin || "").toLowerCase().includes(q) ||
      (s.contactPerson || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 md:p-6">
      {/* Subtle Overlay */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />

      {/* Responsive Modal Container: Full-height sheet on mobile, centered dialog on tablet/desktop */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, y: 12 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-purchase-modal-title"
        className="relative z-10 flex flex-col w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:w-[95vw] lg:max-w-[960px] bg-white sm:rounded-2xl shadow-2xl border-0 sm:border sm:border-slate-200 overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:pt-0 sm:pb-0"
      >
        {/* Compact Sticky Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 border-b border-slate-200 bg-white">
          <div className="min-w-0 flex items-center gap-2">
            <h2
              id="new-purchase-modal-title"
              className="truncate text-sm sm:text-base font-bold text-slate-900 tracking-tight"
            >
              {isEditMode
                ? `Edit ${editPurchase?.purchaseNumber}`
                : "New Purchase Entry"}
            </h2>
            <span className="sm:hidden inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold font-mono text-[#176B3A] shrink-0">
              ₹{totals.grandTotal.toFixed(0)}
            </span>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors disabled:opacity-50 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 sm:px-5 py-2.5 sm:py-3 space-y-2.5 sm:space-y-3 bg-[#F7F9F6] overscroll-contain">
          {isEditMode && editPurchase && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-semibold text-emerald-900">
                  {isAmendMode
                    ? "Edit Purchase Details"
                    : `Editing ${editPurchase.status.replace(/_/g, " ")} Purchase`}
                </span>
                <span className="text-emerald-800 font-mono text-[11px]">
                  Rec: {editPurchase.receivedQty || 0} · Paid: ₹{(editPurchase.amountPaid || 0).toFixed(2)} · GRNs: {editPurchase.receipts?.length || 0}
                </span>
              </div>
              {isAmendMode && (
                <div>
                  <label htmlFor="amend-reason-input" className="block text-[11px] font-semibold text-emerald-900 mb-1">
                    Reason for Change * (min 5 characters)
                  </label>
                  <Input
                    id="amend-reason-input"
                    value={amendReason}
                    onChange={(e) => {
                      setAmendReason(e.target.value);
                      clearFieldError("amendReason");
                    }}
                    placeholder="Explain what is changing..."
                    className={`bg-white text-xs h-9 ${fieldErrors.amendReason ? "border-rose-500 ring-1 ring-rose-500" : ""}`}
                  />
                  {fieldErrors.amendReason && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600">{fieldErrors.amendReason}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {errorMessage && Object.keys(fieldErrors).length === 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-800 text-xs">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold">Unable to save purchase</p>
                <p className="mt-0.5 text-rose-700 break-words">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Section A: Purchase Details */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-3 sm:p-4 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#176B3A]" />
                Purchase Details
              </span>
              <Link
                href="/suppliers"
                className="text-[11px] sm:text-xs text-[#176B3A] hover:underline font-semibold shrink-0"
              >
                + Suppliers
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              {/* Searchable Supplier Dropdown */}
              <div className="lg:col-span-5 relative">
                <label
                  htmlFor="supplier-select"
                  className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                >
                  Supplier *
                </label>
                <button
                  id="supplier-select"
                  type="button"
                  disabled={dataLoading}
                  onClick={() => setIsSupplierDropdownOpen((v) => !v)}
                  className={`w-full h-9 px-2.5 rounded-lg border bg-white text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors ${
                    fieldErrors.supplier
                      ? "border-rose-500 ring-1 ring-rose-500 text-rose-900"
                      : "border-slate-200 text-slate-800 hover:border-slate-300"
                  }`}
                >
                  <span className="truncate">
                    {selectedSupplier
                      ? `${selectedSupplier.name} (${selectedSupplier.phone})`
                      : dataLoading
                      ? "Loading suppliers..."
                      : "Search or select supplier..."}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
                {fieldErrors.supplier && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600">{fieldErrors.supplier}</p>
                )}

                {isSupplierDropdownOpen && (
                  <div className="mt-1 rounded-xl border border-emerald-200 bg-white shadow-lg p-2 space-y-1.5 z-20 relative">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <Input
                        autoFocus
                        value={supplierSearch}
                        onChange={(e) => setSupplierSearch(e.target.value)}
                        placeholder="Search name, phone, or GSTIN..."
                        className="pl-8 h-8 text-xs bg-slate-50 border-slate-200"
                      />
                    </div>
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                      {filteredSuppliers.length === 0 ? (
                        <p className="p-2.5 text-center text-xs text-slate-500">No matching suppliers</p>
                      ) : (
                        filteredSuppliers.map((s) => {
                          const sId = s.id || s._id || "";
                          const active = sId === selectedSupplierId;
                          return (
                            <button
                              key={sId}
                              type="button"
                              onClick={() => {
                                setSelectedSupplierId(sId);
                                setIsSupplierDropdownOpen(false);
                                setSupplierSearch("");
                                clearFieldError("supplier");
                              }}
                              className={`w-full text-left px-2.5 py-2 text-xs flex items-center justify-between gap-2 rounded-md transition-colors ${
                                active
                                  ? "bg-emerald-50 text-[#176B3A] font-semibold"
                                  : "hover:bg-slate-50 text-slate-800"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold">{s.name}</p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {s.phone}
                                  {s.gstin ? ` · ${s.gstin}` : ""}
                                </p>
                              </div>
                              {active && <Check className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="invoice-no-input"
                  className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                >
                  Supplier Invoice # <span className="text-rose-600">*</span>
                </label>
                <Input
                  id="invoice-no-input"
                  placeholder="e.g. INV-881"
                  value={supplierInvoiceNumber}
                  onChange={(e) => {
                    setSupplierInvoiceNumber(e.target.value);
                    clearFieldError("invoiceNumber");
                  }}
                  className={`h-9 bg-white font-mono text-xs sm:text-sm ${
                    fieldErrors.invoiceNumber ? "border-rose-500 ring-1 ring-rose-500" : ""
                  }`}
                />
                {fieldErrors.invoiceNumber && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600">{fieldErrors.invoiceNumber}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 lg:col-span-4">
                <div>
                  <label
                    htmlFor="invoice-date-input"
                    className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                  >
                    Invoice Date *
                  </label>
                  <Input
                    id="invoice-date-input"
                    type="date"
                    value={supplierInvoiceDate}
                    onChange={(e) => {
                      setSupplierInvoiceDate(e.target.value);
                      clearFieldError("invoiceDate");
                    }}
                    className={`h-9 bg-white text-xs sm:text-sm ${
                      fieldErrors.invoiceDate ? "border-rose-500 ring-1 ring-rose-500" : ""
                    }`}
                  />
                  {fieldErrors.invoiceDate && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600">{fieldErrors.invoiceDate}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="purchase-date-input"
                    className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                  >
                    Purchase Date
                  </label>
                  <Input
                    id="purchase-date-input"
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="h-9 bg-white text-xs sm:text-sm"
                  />
                </div>
              </div>
            </div>

            {selectedSupplier && (
              <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="font-semibold text-slate-900">{selectedSupplier.name}</span>
                <span>{selectedSupplier.phone}</span>
                <span>{selectedSupplier.gstin || "Unregistered"}</span>
                {(selectedSupplier.advanceBalance || 0) > 0 && (
                  <span className="font-semibold text-emerald-700">
                    Adv: ₹{Number(selectedSupplier.advanceBalance).toFixed(2)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Section C: Stock Destination */}
          {stockLocations.length > 0 && (() => {
            const retailLoc = stockLocations.find((l) => l.type === "RETAIL");
            const warehouseLocs = stockLocations.filter((l) => l.type === "WAREHOUSE");
            const selectedLoc = stockLocations.find((l) => l.id === destinationLocationId);
            const isRetailSelected = selectedLoc?.type === "RETAIL";

            return (
              <div className="rounded-xl border border-emerald-200/90 bg-white p-3 sm:px-4 space-y-2 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#176B3A]" />
                    Stock Destination
                  </span>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="grid grid-cols-2 sm:inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 gap-1">
                      <button
                        type="button"
                        disabled={!retailLoc}
                        onClick={() => retailLoc && setDestinationLocationId(retailLoc.id)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                          isRetailSelected
                            ? "bg-[#176B3A] text-white shadow-2xs"
                            : "text-slate-600 hover:bg-white disabled:opacity-40"
                        }`}
                      >
                        <Store className="w-3.5 h-3.5" />
                        Retail Inventory
                      </button>
                      <button
                        type="button"
                        disabled={warehouseLocs.length === 0}
                        onClick={() => {
                          if (!isRetailSelected && selectedLoc?.type === "WAREHOUSE") return;
                          if (warehouseLocs[0]) setDestinationLocationId(warehouseLocs[0].id);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                          !isRetailSelected && selectedLoc?.type === "WAREHOUSE"
                            ? "bg-[#176B3A] text-white shadow-2xs"
                            : "text-slate-600 hover:bg-white disabled:opacity-40"
                        }`}
                      >
                        <Warehouse className="w-3.5 h-3.5" />
                        Warehouse
                      </button>
                    </div>
                    {!isRetailSelected && warehouseLocs.length > 0 && (
                      <select
                        value={destinationLocationId}
                        onChange={(e) => setDestinationLocationId(e.target.value)}
                        aria-label="Select destination warehouse"
                        className="h-9 px-2.5 rounded-lg border border-emerald-300 bg-white text-xs font-medium text-slate-800 sm:min-w-[200px]"
                      >
                        {warehouseLocs.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name} ({loc.code})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
                {retailProvisioningError && !retailLoc && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <span>{retailProvisioningError}</span>
                    <Link href="/settings" className="font-semibold text-[#176B3A] underline">
                      Open Settings &rarr;
                    </Link>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Section B: Products & Batches */}
          <div className="rounded-xl border border-slate-200/90 bg-white p-3 sm:p-4 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#176B3A]" />
                Products &amp; Batches ({items.length})
              </span>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleAddItem}
                leftIcon={<Plus className="w-3.5 h-3.5" />}
                className="h-8 text-xs px-2.5"
              >
                Add Product
              </Button>
            </div>

            <div className="space-y-2.5">
              {items.map((item, index) => {
                const calc = itemCalculations[index];
                const batchSum = item.batches.reduce((sum, b) => sum + (Number(b.quantity) || 0), 0);
                const isBatchFullyAllocated = round2(batchSum) === round2(item.orderedQty);
                const isBatchOverAllocated = round2(batchSum) > round2(item.orderedQty);

                const searchTerm = (productSearchByItem[item.id] || "").trim().toLowerCase();
                const matchingProducts = products.filter((p) => {
                  if (!searchTerm) return true;
                  return (
                    p.name.toLowerCase().includes(searchTerm) ||
                    (p.brand || "").toLowerCase().includes(searchTerm) ||
                    (p.sku || "").toLowerCase().includes(searchTerm)
                  );
                });
                const selectedProductObj = item.productId
                  ? products.find((p) => p._id === item.productId)
                  : undefined;
                const duplicateHintProduct =
                  item.isManualProduct && item.productName.trim().length >= 2
                    ? products.find(
                        (p) =>
                          p.name.trim().toLowerCase() === item.productName.trim().toLowerCase() &&
                          (!item.brand.trim() ||
                            (p.brand || "").trim().toLowerCase() === item.brand.trim().toLowerCase())
                      )
                    : undefined;

                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                  >
                    {/* Compact Card Header */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#176B3A] text-[11px] font-bold flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {item.productName || `Product #${index + 1}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(item.receivedQty || 0) === 0 && (
                          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                            <button
                              type="button"
                              onClick={() => handleSetItemMode(item.id, "EXISTING")}
                              className={`px-2 py-0.5 rounded transition-colors ${
                                !item.isManualProduct
                                  ? "bg-[#176B3A] text-white"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              Existing
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetItemMode(item.id, "NEW")}
                              className={`px-2 py-0.5 rounded transition-colors ${
                                item.isManualProduct
                                  ? "bg-slate-800 text-white"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              New
                            </button>
                          </div>
                        )}
                        {(item.receivedQty || 0) > 0 && (
                          <Badge variant="success" size="sm">
                            Rec: {item.receivedQty}
                          </Badge>
                        )}
                        {items.length > 1 && (item.receivedQty || 0) === 0 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                            title="Remove Product"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Existing Product Search */}
                    {!item.isManualProduct && (!item.productId || item.showCatalogueSelector) && (
                      <div className={`p-2.5 bg-emerald-50/70 border rounded-lg space-y-2 ${
                        fieldErrors[`item-${item.id}-product`] ? "border-rose-400" : "border-emerald-200"
                      }`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="relative flex-1">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <Input
                              id={`prod-search-${item.id}`}
                              value={productSearchByItem[item.id] || ""}
                              onChange={(e) => {
                                handleProductSearchChange(item.id, e.target.value);
                                clearFieldError(`item-${item.id}-product`);
                              }}
                              placeholder="Search product name, brand, or SKU..."
                              className="pl-8 h-8 bg-white border-emerald-300 text-xs"
                            />
                          </div>
                          {item.productId && (
                            <button
                              type="button"
                              onClick={() => handleToggleCatalogueSelector(item.id)}
                              className="text-[11px] text-slate-600 hover:text-slate-900 underline font-medium shrink-0"
                            >
                              Done
                            </button>
                          )}
                        </div>
                        {fieldErrors[`item-${item.id}-product`] && (
                          <p className="text-[11px] font-medium text-rose-600">
                            {fieldErrors[`item-${item.id}-product`]}
                          </p>
                        )}

                        <div className="max-h-40 overflow-y-auto rounded-lg border border-emerald-200 bg-white divide-y divide-slate-100">
                          {searchingProducts ? (
                            <div className="p-2.5 text-xs text-slate-500 text-center">Searching...</div>
                          ) : matchingProducts.length === 0 ? (
                            <div className="p-2.5 text-xs text-slate-500 text-center">
                              No match. Switch to <strong>New</strong> above to enter manually.
                            </div>
                          ) : (
                            matchingProducts.slice(0, 50).map((p) => {
                              const isSelected = p._id === item.productId;
                              return (
                                <button
                                  key={p._id}
                                  type="button"
                                  onClick={() => {
                                    handleProductSelect(item.id, p._id);
                                    clearFieldError(`item-${item.id}-product`);
                                  }}
                                  className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                                    isSelected
                                      ? "bg-emerald-50 text-[#176B3A] font-semibold"
                                      : "hover:bg-slate-50 text-slate-800"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold truncate">{p.name}</div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      {p.brand || "Generic"}
                                      {p.sku ? ` · ${p.sku}` : ""} · {p.primaryUnit}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        (p.currentStock ?? 0) <= 0 ? "text-amber-700" : "text-emerald-700"
                                      }`}
                                    >
                                      {p.currentStock ?? 0} {p.primaryUnit}
                                    </span>
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {/* Linked Existing Product Compact Summary */}
                    {!item.isManualProduct && item.productId && (
                      <div className="px-2.5 py-1.5 bg-emerald-50/90 border border-emerald-200 rounded-lg flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex items-center gap-1.5 text-emerald-950">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#176B3A] shrink-0" />
                          <span className="truncate">
                            <strong>{item.productName}</strong>
                            {item.brand ? ` (${item.brand})` : ""} · {item.primaryUnit}
                            {selectedProductObj !== undefined
                              ? ` · Stock: ${selectedProductObj.currentStock ?? 0}`
                              : ""}
                          </span>
                        </div>
                        {(item.receivedQty || 0) === 0 && (
                          <button
                            type="button"
                            onClick={() => handleToggleCatalogueSelector(item.id)}
                            className="text-[11px] text-[#176B3A] hover:underline font-semibold shrink-0"
                          >
                            Change
                          </button>
                        )}
                      </div>
                    )}

                    {/* New Product Fields (only shown when entering a new product) */}
                    {(item.isManualProduct || !item.productId) && (
                      <div className="space-y-2">
                        {duplicateHintProduct && (
                          <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-2 text-xs text-amber-900">
                            <span className="truncate">
                              Exists: <strong>{duplicateHintProduct.name}</strong>
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleProductSelect(item.id, duplicateHintProduct._id)}
                              className="h-7 text-[11px] border-amber-300 bg-white text-amber-900 shrink-0"
                            >
                              Use Existing
                            </Button>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <div className="sm:col-span-6">
                            <label
                              htmlFor={`prod-name-${item.id}`}
                              className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1"
                            >
                              Product Name *
                            </label>
                            <Input
                              id={`prod-name-${item.id}`}
                              placeholder="Enter product name"
                              value={item.productName}
                              onChange={(e) => {
                                handleItemChange(item.id, "productName", e.target.value);
                                clearFieldError(`item-${item.id}-name`);
                              }}
                              className={`h-9 bg-white text-xs sm:text-sm ${
                                fieldErrors[`item-${item.id}-name`] ? "border-rose-500 ring-1 ring-rose-500" : ""
                              }`}
                            />
                            {fieldErrors[`item-${item.id}-name`] && (
                              <p className="mt-1 text-[11px] font-medium text-rose-600">
                                {fieldErrors[`item-${item.id}-name`]}
                              </p>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2 sm:col-span-6">
                            <div>
                              <label
                                htmlFor={`prod-brand-${item.id}`}
                                className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1"
                              >
                                Brand
                              </label>
                              <Input
                                id={`prod-brand-${item.id}`}
                                placeholder="Optional"
                                value={item.brand}
                                onChange={(e) => handleItemChange(item.id, "brand", e.target.value)}
                                className="h-9 bg-white text-xs sm:text-sm"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`prod-unit-${item.id}`}
                                className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1"
                              >
                                Unit *
                              </label>
                              <input
                                id={`prod-unit-${item.id}`}
                                list={`units-list-${item.id}`}
                                type="text"
                                placeholder="BAGS"
                                value={item.primaryUnit}
                                onChange={(e) => {
                                  handleItemChange(item.id, "primaryUnit", e.target.value.toUpperCase());
                                  clearFieldError(`item-${item.id}-unit`);
                                }}
                                className={`w-full h-9 px-2.5 rounded-lg border text-xs sm:text-sm bg-white text-slate-800 font-medium uppercase focus:outline-none focus:ring-2 focus:ring-[#176B3A] ${
                                  fieldErrors[`item-${item.id}-unit`] ? "border-rose-500" : "border-slate-200"
                                }`}
                              />
                              <datalist id={`units-list-${item.id}`}>
                                {PRODUCT_UNITS.map((u) => (
                                  <option key={u} value={u} />
                                ))}
                              </datalist>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-white rounded-lg border border-slate-200 text-xs">
                          <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={item.saveToCatalogue}
                              onChange={(e) => {
                                handleItemChange(item.id, "saveToCatalogue", e.target.checked);
                                clearFieldError(`item-${item.id}-product`);
                              }}
                              className="w-4 h-4 text-[#176B3A] rounded border-slate-300 focus:ring-[#176B3A]"
                            />
                            <span className="font-semibold text-slate-800">Save to Inventory Catalogue</span>
                          </label>
                          <span className="text-[11px] text-slate-500">
                            {item.saveToCatalogue ? "Tracked stock" : "Purchase-only"}
                          </span>
                        </div>

                        {item.saveToCatalogue && (
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={item.manualCategoryId || ""}
                              onChange={(e) =>
                                handleItemChange(item.id, "manualCategoryId", e.target.value)
                              }
                              className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                            >
                              <option value="">Category (Auto)</option>
                              {categories.map((c) => (
                                <option key={c._id} value={c._id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder={`Selling ₹ (def ${item.unitPurchasePrice || 0})`}
                              value={item.manualSellingPrice || ""}
                              onChange={(e) =>
                                handleItemChange(
                                  item.id,
                                  "manualSellingPrice",
                                  parseFloat(e.target.value) || undefined
                                )
                              }
                              className="h-8 text-xs bg-white"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Qty, Cost Price, Discount, GST (2x2 on mobile, 4-col on sm+) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label
                          htmlFor={`qty-${item.id}`}
                          className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                        >
                          Qty ({item.primaryUnit || "UNIT"}) *
                        </label>
                        <Input
                          id={`qty-${item.id}`}
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.orderedQty}
                          onChange={(e) => {
                            handleItemChange(item.id, "orderedQty", parseFloat(e.target.value) || 0);
                            clearFieldError(`item-${item.id}-qty`);
                          }}
                          className={`h-9 bg-white text-xs sm:text-sm ${
                            fieldErrors[`item-${item.id}-qty`] ? "border-rose-500 ring-1 ring-rose-500" : ""
                          }`}
                        />
                        {fieldErrors[`item-${item.id}-qty`] && (
                          <p className="mt-1 text-[11px] font-medium text-rose-600">
                            {fieldErrors[`item-${item.id}-qty`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`price-${item.id}`}
                          className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                        >
                          Rate (₹) *
                        </label>
                        <Input
                          id={`price-${item.id}`}
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={(item.receivedQty || 0) > 0}
                          value={item.unitPurchasePrice}
                          onChange={(e) => {
                            handleItemChange(
                              item.id,
                              "unitPurchasePrice",
                              parseFloat(e.target.value) || 0
                            );
                            clearFieldError(`item-${item.id}-price`);
                          }}
                          className={`h-9 bg-white text-xs sm:text-sm disabled:bg-slate-100 disabled:text-slate-500 ${
                            fieldErrors[`item-${item.id}-price`] ? "border-rose-500 ring-1 ring-rose-500" : ""
                          }`}
                        />
                        {fieldErrors[`item-${item.id}-price`] && (
                          <p className="mt-1 text-[11px] font-medium text-rose-600">
                            {fieldErrors[`item-${item.id}-price`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`disc-${item.id}`}
                          className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                        >
                          Discount (₹)
                        </label>
                        <Input
                          id={`disc-${item.id}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.discountAmount}
                          onChange={(e) =>
                            handleItemChange(
                              item.id,
                              "discountAmount",
                              parseFloat(e.target.value) || 0
                            )
                          }
                          className="h-9 bg-white text-xs sm:text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`tax-${item.id}`}
                          className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                        >
                          GST %
                        </label>
                        <select
                          id={`tax-${item.id}`}
                          value={item.taxRate}
                          onChange={(e) =>
                            handleItemChange(item.id, "taxRate", parseFloat(e.target.value) || 0)
                          }
                          aria-label="GST Rate"
                          className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
                        >
                          <option value="0">0% (Nil)</option>
                          <option value="5">5% GST</option>
                          <option value="12">12% GST</option>
                          <option value="18">18% GST</option>
                          <option value="28">28% GST</option>
                        </select>
                      </div>
                    </div>

                    {/* Compact Batch & Expiry */}
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Box className="w-3.5 h-3.5 text-[#176B3A]" />
                          <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Batch ({item.batches.length})
                          </span>
                          {isBatchFullyAllocated ? (
                            <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold px-1.5 py-0.5 rounded-full">
                              {batchSum}/{item.orderedQty}
                            </span>
                          ) : (
                            <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-200 font-semibold px-1.5 py-0.5 rounded-full">
                              {isBatchOverAllocated
                                ? `+${round2(batchSum - item.orderedQty)}`
                                : `Rem ${round2(item.orderedQty - batchSum)}`}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddBatch(item.id)}
                          className="text-[11px] font-semibold text-[#176B3A] hover:underline"
                        >
                          + Split Batch
                        </button>
                      </div>

                      <div className="space-y-2">
                        {item.batches.map((batch, bIdx) => {
                          const hasDateError =
                            batch.manufacturingDate &&
                            batch.expiryDate &&
                            new Date(batch.manufacturingDate) > new Date(batch.expiryDate);

                          return (
                            <div key={bIdx} className="space-y-1.5">
                              <div className="grid grid-cols-12 gap-1.5 items-center">
                                <div className="col-span-7 sm:col-span-4">
                                  <Input
                                    id={`batch-no-${item.id}-${bIdx}`}
                                    placeholder="Batch # (e.g. B-101)"
                                    value={batch.batchNumber}
                                    onChange={(e) => {
                                      handleBatchChange(item.id, bIdx, "batchNumber", e.target.value);
                                      clearFieldError(`item-${item.id}-batch-${bIdx}`);
                                    }}
                                    className={`h-8 text-xs font-mono uppercase bg-slate-50 ${
                                      fieldErrors[`item-${item.id}-batch-${bIdx}`]
                                        ? "border-rose-500 ring-1 ring-rose-500"
                                        : ""
                                    }`}
                                  />
                                </div>
                                <div className="col-span-5 sm:col-span-2 flex items-center gap-1">
                                  <Input
                                    id={`batch-qty-${item.id}-${bIdx}`}
                                    type="number"
                                    min="0.01"
                                    step="any"
                                    placeholder="Qty"
                                    value={batch.quantity}
                                    onChange={(e) => {
                                      handleBatchChange(
                                        item.id,
                                        bIdx,
                                        "quantity",
                                        parseFloat(e.target.value) || 0
                                      );
                                      clearFieldError(`item-${item.id}-batchqty-${bIdx}`);
                                    }}
                                    className={`h-8 text-xs bg-slate-50 ${
                                      fieldErrors[`item-${item.id}-batchqty-${bIdx}`]
                                        ? "border-rose-500 ring-1 ring-rose-500"
                                        : ""
                                    }`}
                                  />
                                  {item.batches.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveBatch(item.id, bIdx)}
                                      className="text-slate-400 hover:text-rose-600 p-1 shrink-0"
                                      title="Remove Batch"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <div className="col-span-6 sm:col-span-3">
                                  <Input
                                    type="date"
                                    aria-label="Manufacturing Date"
                                    title="Manufacturing Date"
                                    value={batch.manufacturingDate || ""}
                                    onChange={(e) =>
                                      handleBatchChange(
                                        item.id,
                                        bIdx,
                                        "manufacturingDate",
                                        e.target.value
                                      )
                                    }
                                    className="h-8 text-[11px] bg-slate-50"
                                  />
                                </div>
                                <div className="col-span-6 sm:col-span-3">
                                  <Input
                                    type="date"
                                    aria-label="Expiry Date"
                                    title="Expiry Date"
                                    value={batch.expiryDate || ""}
                                    onChange={(e) =>
                                      handleBatchChange(item.id, bIdx, "expiryDate", e.target.value)
                                    }
                                    className="h-8 text-[11px] bg-slate-50"
                                  />
                                </div>
                              </div>
                              {(fieldErrors[`item-${item.id}-batch-${bIdx}`] ||
                                fieldErrors[`item-${item.id}-batchqty-${bIdx}`] ||
                                hasDateError) && (
                                <p className="text-[11px] text-rose-600 font-medium">
                                  {fieldErrors[`item-${item.id}-batch-${bIdx}`] ||
                                    fieldErrors[`item-${item.id}-batchqty-${bIdx}`] ||
                                    "Expiry date must be on or after manufacturing date."}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Per-Line Stock Destination & Split Control */}
                    {stockLocations.length > 0 && (() => {
                      const isPurchaseOnlyLine =
                        (item.isManualProduct || !item.productId) && !item.saveToCatalogue;
                      if (isPurchaseOnlyLine) {
                        return (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-900">
                            <strong>Purchase-Only:</strong> Supplier accounting only (no stock inward).
                          </div>
                        );
                      }

                      const retailLoc = stockLocations.find((l) => l.type === "RETAIL");
                      const warehouseLocs = stockLocations.filter((l) => l.type === "WAREHOUSE");
                      const defaultLoc = stockLocations.find((l) => l.id === destinationLocationId);
                      const lineSplits = item.destinationSplits || [];
                      const splitAllocated = round2(
                        lineSplits.reduce((s, sp) => s + Number(sp.quantity || 0), 0)
                      );
                      const splitMatched = Math.abs(splitAllocated - round2(item.orderedQty)) <= 0.001;

                      return (
                        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            {!item.isSplitDestination ? (
                              <select
                                value={item.destinationLocationId || ""}
                                onChange={(e) => {
                                  handleItemChange(item.id, "destinationLocationId", e.target.value);
                                  clearFieldError(`item-${item.id}-dest`);
                                }}
                                aria-label="Line stock destination"
                                className="flex-1 min-w-0 h-8 px-2 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-800"
                              >
                                <option value="">
                                  Default ({defaultLoc ? defaultLoc.name : "Select"})
                                </option>
                                {retailLoc && (
                                  <option value={retailLoc.id}>
                                    Retail — {retailLoc.name}
                                  </option>
                                )}
                                {warehouseLocs.map((loc) => (
                                  <option key={loc.id} value={loc.id}>
                                    Warehouse — {loc.name} ({loc.code})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs font-semibold text-slate-700">
                                Split Destination ({splitAllocated}/{item.orderedQty})
                              </span>
                            )}
                            <Button
                              type="button"
                              variant={item.isSplitDestination ? "primary" : "outline"}
                              size="sm"
                              className="h-8 text-xs gap-1 shrink-0"
                              onClick={() => {
                                if (item.isSplitDestination) {
                                  handleItemChange(item.id, "isSplitDestination", false);
                                } else {
                                  const firstLoc =
                                    item.destinationLocationId ||
                                    destinationLocationId ||
                                    stockLocations[0]?.id ||
                                    "";
                                  const secondLoc =
                                    stockLocations.find((l) => l.id !== firstLoc)?.id || firstLoc;
                                  const half = round2(item.orderedQty / 2);
                                  const rest = round2(item.orderedQty - half);
                                  setItems((prev) =>
                                    prev.map((it) =>
                                      it.id === item.id
                                        ? {
                                            ...it,
                                            isSplitDestination: true,
                                            destinationSplits:
                                              firstLoc !== secondLoc && item.orderedQty > 1
                                                ? [
                                                    { destinationLocationId: firstLoc, quantity: half },
                                                    { destinationLocationId: secondLoc, quantity: rest },
                                                  ]
                                                : [
                                                    {
                                                      destinationLocationId: firstLoc,
                                                      quantity: item.orderedQty,
                                                    },
                                                  ],
                                          }
                                        : it
                                    )
                                  );
                                }
                              }}
                            >
                              <Split className="w-3.5 h-3.5" />
                              {item.isSplitDestination ? "Single" : "Split"}
                            </Button>
                          </div>

                          {fieldErrors[`item-${item.id}-dest`] && (
                            <p className="text-[11px] font-medium text-rose-600">
                              {fieldErrors[`item-${item.id}-dest`]}
                            </p>
                          )}

                          {item.isSplitDestination && (
                            <div className="space-y-1.5 pt-1.5 border-t border-slate-100">
                              {lineSplits.map((split, sIdx) => (
                                <div key={sIdx} className="flex items-center gap-1.5">
                                  <select
                                    value={split.destinationLocationId}
                                    onChange={(e) => {
                                      const nextVal = e.target.value;
                                      setItems((prev) =>
                                        prev.map((it) =>
                                          it.id === item.id
                                            ? {
                                                ...it,
                                                destinationSplits: (it.destinationSplits || []).map(
                                                  (sp, i) =>
                                                    i === sIdx
                                                      ? { ...sp, destinationLocationId: nextVal }
                                                      : sp
                                                ),
                                              }
                                            : it
                                        )
                                      );
                                    }}
                                    className="flex-1 min-w-0 h-8 px-2 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-800"
                                  >
                                    {retailLoc && (
                                      <option value={retailLoc.id}>Retail — {retailLoc.name}</option>
                                    )}
                                    {warehouseLocs.map((loc) => (
                                      <option key={loc.id} value={loc.id}>
                                        Warehouse — {loc.name} ({loc.code})
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="number"
                                    min="0.001"
                                    step="any"
                                    value={split.quantity}
                                    onChange={(e) => {
                                      const qtyVal = Number(e.target.value);
                                      setItems((prev) =>
                                        prev.map((it) =>
                                          it.id === item.id
                                            ? {
                                                ...it,
                                                destinationSplits: (it.destinationSplits || []).map(
                                                  (sp, i) =>
                                                    i === sIdx ? { ...sp, quantity: qtyVal } : sp
                                                ),
                                              }
                                            : it
                                        )
                                      );
                                    }}
                                    className="w-20 h-8 px-2 rounded-md border border-slate-200 bg-slate-50 text-xs font-mono text-right text-slate-800"
                                  />
                                  {lineSplits.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setItems((prev) =>
                                          prev.map((it) =>
                                            it.id === item.id
                                              ? {
                                                  ...it,
                                                  destinationSplits: (
                                                    it.destinationSplits || []
                                                  ).filter((_, i) => i !== sIdx),
                                                }
                                              : it
                                          )
                                        );
                                      }}
                                      className="p-1 text-rose-500 hover:bg-rose-50 rounded shrink-0"
                                      aria-label="Remove split destination"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <div className="flex items-center justify-between pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const remaining = Math.max(
                                      0,
                                      round2(item.orderedQty - splitAllocated)
                                    );
                                    const nextLoc =
                                      stockLocations.find(
                                        (l) =>
                                          !lineSplits.some(
                                            (sp) => sp.destinationLocationId === l.id
                                          )
                                      )?.id ||
                                      destinationLocationId ||
                                      stockLocations[0]?.id ||
                                      "";
                                    setItems((prev) =>
                                      prev.map((it) =>
                                        it.id === item.id
                                          ? {
                                              ...it,
                                              destinationSplits: [
                                                ...(it.destinationSplits || []),
                                                {
                                                  destinationLocationId: nextLoc,
                                                  quantity: remaining > 0 ? remaining : 1,
                                                },
                                              ],
                                            }
                                          : it
                                      )
                                    );
                                  }}
                                  className="text-[11px] font-semibold text-[#176B3A] hover:underline inline-flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" /> Add Location
                                </button>
                                <Badge variant={splitMatched ? "success" : "warning"} size="sm">
                                  {splitAllocated} / {item.orderedQty} {item.primaryUnit}
                                </Badge>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Compact Line Total Row */}
                    <div className="pt-1.5 border-t border-slate-200/70 flex items-center justify-between text-[11px] text-slate-600">
                      <span>
                        Taxable ₹{calc.taxable.toFixed(2)} · GST {item.taxRate}% (₹{calc.tax.toFixed(2)})
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        Total: ₹{calc.lineTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddItem}
              className="w-full py-2 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/40 text-xs font-semibold text-[#176B3A] hover:bg-emerald-50 transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another Product
            </button>
          </div>

          {/* Section D: Purchase Summary & Payment */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5 sm:gap-3">
            <div className="lg:col-span-2 rounded-xl border border-slate-200/90 bg-white p-3 sm:p-4 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#176B3A]" />
                  Payment &amp; Notes
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setAmountPaid(totals.grandTotal)}
                    className="px-2 py-0.5 rounded bg-emerald-50 text-[#176B3A] font-semibold hover:bg-emerald-100"
                  >
                    Pay Full
                  </button>
                  {amountPaid > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAmountPaid(0);
                        setPaymentReference("");
                      }}
                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="amount-paid-input"
                    className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                  >
                    Amount Paid (₹)
                  </label>
                  <Input
                    id="amount-paid-input"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={amountPaid || ""}
                    onChange={(e) => setAmountPaid(parseFloat(e.target.value) || 0)}
                    className="h-9 bg-white font-mono text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="internal-notes-input"
                    className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                  >
                    Notes (Optional)
                  </label>
                  <Input
                    id="internal-notes-input"
                    placeholder="Vehicle #, Transport, etc."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="h-9 bg-white text-xs sm:text-sm"
                  />
                </div>
              </div>

              {amountPaid > totals.grandTotal && (
                <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2 text-xs text-amber-800">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Supplier Advance: <strong>₹{(amountPaid - totals.grandTotal).toFixed(2)}</strong>
                  </span>
                </div>
              )}

              {amountPaid > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                  <div>
                    <label
                      htmlFor="payment-method-select"
                      className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                    >
                      Payment Method *
                    </label>
                    <select
                      id="payment-method-select"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as any)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm text-slate-800"
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="payment-ref-input"
                      className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1"
                    >
                      Reference / UTR #
                    </label>
                    <Input
                      id="payment-ref-input"
                      placeholder={
                        paymentMethod === "UPI"
                          ? "UPI Ref / UTR #"
                          : paymentMethod === "BANK_TRANSFER"
                          ? "NEFT / RTGS UTR #"
                          : paymentMethod === "CHEQUE"
                          ? "Cheque #"
                          : "Voucher # (optional)"
                      }
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      className="h-9 bg-white text-xs sm:text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-white p-3 sm:p-4 space-y-1.5 text-xs shadow-2xs">
              <p className="text-xs sm:text-sm font-bold text-slate-900 pb-1.5 border-b border-slate-100">
                Purchase Summary
              </p>
              <div className="flex justify-between text-slate-600 pt-1">
                <span>Subtotal</span>
                <span className="font-mono">₹{totals.gross.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono text-emerald-700">-₹{totals.discount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>GST</span>
                <span className="font-mono">₹{totals.tax.toFixed(2)}</span>
              </div>
              <div className="border-t border-slate-200 pt-1.5 flex justify-between font-bold text-sm text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono text-[#176B3A]">₹{totals.grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Amount Paid</span>
                <span className="font-mono text-emerald-700">
                  {amountPaid > 0 ? `-₹${amountPaid.toFixed(2)}` : "₹0.00"}
                </span>
              </div>
              {amountPaid > totals.grandTotal && (
                <div className="flex justify-between font-semibold text-amber-700">
                  <span>Supplier Advance</span>
                  <span className="font-mono">+₹{(amountPaid - totals.grandTotal).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-rose-700">
                <span>Outstanding</span>
                <span className="font-mono">₹{outstanding.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Action Bar */}
        <div className="shrink-0 px-3 sm:px-5 py-2.5 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Grand Total
              </p>
              <p className="text-sm sm:text-base font-bold font-mono text-[#176B3A]">
                ₹{totals.grandTotal.toFixed(2)}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={onClose}
              className="sm:hidden h-8 px-3 text-xs"
            >
              Cancel
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={onClose}
              className="hidden sm:inline-flex"
            >
              Cancel
            </Button>
            {isEditMode ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={submitting}
                onClick={() => handleSubmit(false)}
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                className="w-full sm:w-auto justify-center"
              >
                Save Changes
              </Button>
            ) : (
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => handleSubmit(false)}
                  leftIcon={<Clock className="w-3.5 h-3.5" />}
                  className="w-full sm:w-auto justify-center text-xs px-2 sm:px-3"
                >
                  Save as Pending Receipt
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={submitting}
                  onClick={() => handleSubmit(true)}
                  leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                  className="w-full sm:w-auto justify-center text-xs px-2 sm:px-3"
                >
                  Receive Goods Now
                </Button>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export function NewPurchaseModal({ open, editPurchase, onClose, onSuccess }: NewPurchaseModalProps) {
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <NewPurchaseModalContent
          key={editPurchase ? editPurchase.id || editPurchase._id : "new-purchase"}
          editPurchase={editPurchase}
          onClose={onClose}
          onSuccess={onSuccess}
        />
      )}
    </AnimatePresence>
  );
}

