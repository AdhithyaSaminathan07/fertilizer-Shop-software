"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Plus, RefreshCw, Sparkles } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PRODUCT_UNITS } from "@/lib/units";
import type { ICategory, ProductUnit } from "@/types/product";

export interface InventoryAddProductSummary {
  productName: string;
  initialQuantity: number;
  unit: ProductUnit;
}

interface InventoryAddProductDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (summary: InventoryAddProductSummary) => void;
}

function InventoryAddProductDialogContent({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (summary: InventoryAddProductSummary) => void;
}) {
  const [categories, setCategories] = React.useState<ICategory[]>([]);
  const [loadingCategories, setLoadingCategories] = React.useState(true);
  const [refreshingCats, setRefreshingCats] = React.useState(false);

  const [name, setName] = React.useState("");
  const [brand, setBrand] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [primaryUnit, setPrimaryUnit] = React.useState<ProductUnit>("BAGS");
  const [sku, setSku] = React.useState("");
  const [purchasePrice, setPurchasePrice] = React.useState("");
  const [sellingPrice, setSellingPrice] = React.useState("");
  const [initialQuantity, setInitialQuantity] = React.useState("");
  const [batchNumber, setBatchNumber] = React.useState("");
  const [expiryDate, setExpiryDate] = React.useState("");

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [idempotencyKey] = React.useState(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `inv-prd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const fetchCategories = React.useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshingCats(true);
    try {
      const res = await fetch("/api/categories", { credentials: "same-origin" });
      const data = await res.json();
      if (data.success && data.data?.categories) {
        const activeCats = data.data.categories.filter((c: ICategory) => c.status === "ACTIVE");
        setCategories(activeCats);
        setCategoryId((prev) => {
          if (prev && activeCats.some((c: ICategory) => c._id === prev)) return prev;
          return activeCats.length > 0 ? activeCats[0]._id : "";
        });
      }
    } catch {
      // ignore transient dropdown error
    } finally {
      setLoadingCategories(false);
      if (showSpinner) setRefreshingCats(false);
    }
  }, []);

  React.useEffect(() => {
    fetchCategories(false);
  }, [fetchCategories]);

  const handleAutoGenerateSku = () => {
    const brandPrefix = (brand.trim() || "KASI")
      .slice(0, 3)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "K");
    const namePrefix = (name.trim() || "PRD")
      .slice(0, 3)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "P");
    const rand = Math.floor(1000 + Math.random() * 9000);
    setSku(`KASI-${brandPrefix}-${namePrefix}-${rand}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!name.trim() || name.trim().length < 2) {
      setError("Product name is required (at least 2 characters).");
      return;
    }
    if (!categoryId) {
      setError("Please select an active category.");
      return;
    }
    if (!primaryUnit) {
      setError("Unit is required.");
      return;
    }

    const numSell = parseFloat(sellingPrice);
    if (isNaN(numSell) || numSell < 0) {
      setError("A valid selling price (0 or greater) is required.");
      return;
    }

    const numBuy = purchasePrice.trim() ? parseFloat(purchasePrice) : 0;
    if (isNaN(numBuy) || numBuy < 0) {
      setError("Purchase price cannot be negative.");
      return;
    }

    const numQty = parseFloat(initialQuantity);
    if (isNaN(numQty) || numQty <= 0) {
      setError("Initial stock quantity is required and must be greater than 0.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: name.trim(),
          brand: brand.trim() || undefined,
          categoryId,
          primaryUnit,
          sku: sku.trim() ? sku.trim().toUpperCase() : undefined,
          purchasePrice: numBuy,
          sellingPrice: numSell,
          initialQuantity: numQty,
          batchNumber: batchNumber.trim() ? batchNumber.trim().toUpperCase() : undefined,
          expiryDate: expiryDate || undefined,
          idempotencyKey,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || "Failed to add product with stock");
      }

      onSuccess({
        productName: (json.data?.product?.name as string) || name.trim(),
        initialQuantity: numQty,
        unit: primaryUnit,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add product with stock");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Product Name <span className="text-rose-600">*</span>
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. IFFCO Nano Urea 500ml"
          required
          autoFocus
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Brand</label>
          <Input
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="e.g. IFFCO (optional)"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Category <span className="text-rose-600">*</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fetchCategories(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-700"
                title="Refresh categories"
              >
                <RefreshCw className={`h-3 w-3 ${refreshingCats ? "animate-spin" : ""}`} />
                Refresh
              </button>
              <Link
                href="/categories"
                target="_blank"
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 hover:underline"
              >
                <Plus className="h-3 w-3" />
                New
              </Link>
            </div>
          </div>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={loadingCategories}
            required
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50"
          >
            {loadingCategories && <option value="">Loading categories...</option>}
            {!loadingCategories && categories.length === 0 && (
              <option value="">No active categories found</option>
            )}
            {categories.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Unit <span className="text-rose-600">*</span>
          </label>
          <select
            value={primaryUnit}
            onChange={(e) => setPrimaryUnit(e.target.value as ProductUnit)}
            required
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            {PRODUCT_UNITS.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label} ({u.value})
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">SKU (Optional)</label>
            <button
              type="button"
              onClick={handleAutoGenerateSku}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
            >
              <Sparkles className="h-3 w-3" />
              Auto
            </button>
          </div>
          <Input
            value={sku}
            onChange={(e) => setSku(e.target.value.toUpperCase())}
            placeholder="Auto-generated if blank"
            className="font-mono uppercase"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Purchase Price (₹)
          </label>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={purchasePrice}
            onChange={(e) => setPurchasePrice(e.target.value)}
            placeholder="0.00 (optional)"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Selling Price (₹) <span className="text-rose-600">*</span>
          </label>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={sellingPrice}
            onChange={(e) => setSellingPrice(e.target.value)}
            placeholder="0.00"
            required
          />
        </div>
      </div>

      <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-3 space-y-3">
        <div className="text-xs font-semibold text-emerald-900">
          Initial Physical Stock (Atomic Opening Stock)
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Initial Quantity ({primaryUnit}) <span className="text-rose-600">*</span>
            </label>
            <Input
              type="number"
              step="any"
              min="0.01"
              value={initialQuantity}
              onChange={(e) => setInitialQuantity(e.target.value)}
              placeholder="e.g. 25"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Batch Number (Optional)
            </label>
            <Input
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value.toUpperCase())}
              placeholder="Auto if blank"
              className="font-mono uppercase"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Expiry Date (Optional)
            </label>
            <Input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={submitting || categories.length === 0}
          className="bg-emerald-600 text-white hover:bg-emerald-700"
        >
          {submitting ? "Saving..." : "Add Product & Stock"}
        </Button>
      </div>
    </form>
  );
}

export function InventoryAddProductDialog({
  open,
  onClose,
  onSuccess,
}: InventoryAddProductDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) onClose();
      }}
      title="Add Product with Initial Stock"
      description="Creates the catalogue product, initial batch, and OPENING_STOCK movement in one atomic step without creating a Purchase bill."
      maxWidth="lg"
    >
      <div className="max-h-[75vh] overflow-y-auto pr-1">
        {open && <InventoryAddProductDialogContent onClose={onClose} onSuccess={onSuccess} />}
      </div>
    </Dialog>
  );
}

