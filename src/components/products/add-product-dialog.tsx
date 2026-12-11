"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Plus, RefreshCw, Sparkles } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PRODUCT_UNITS } from "@/lib/units";
import type { ICategory, IProduct, ProductUnit } from "@/types/product";

interface AddProductDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (product: IProduct, mode: "create" | "edit") => void;
  product?: IProduct | null;
}

function AddProductDialogContent({
  onClose,
  onSuccess,
  product,
}: {
  onClose: () => void;
  onSuccess: (product: IProduct, mode: "create" | "edit") => void;
  product?: IProduct | null;
}) {
  const isEdit = Boolean(product);
  const [categories, setCategories] = React.useState<ICategory[]>([]);
  const [loadingCategories, setLoadingCategories] = React.useState(true);
  const [refreshingCats, setRefreshingCats] = React.useState(false);

  const [name, setName] = React.useState(product?.name || "");
  const [brand, setBrand] = React.useState(product?.brand || "");
  const [categoryId, setCategoryId] = React.useState(
    product?.categoryId || product?.category?._id || ""
  );
  const [primaryUnit, setPrimaryUnit] = React.useState<ProductUnit>(
    product?.primaryUnit || "BAGS"
  );
  const [sku, setSku] = React.useState(product?.sku || "");
  const [purchasePrice, setPurchasePrice] = React.useState(
    product ? String(product.purchasePrice ?? 0) : ""
  );
  const [sellingPrice, setSellingPrice] = React.useState(
    product ? String(product.sellingPrice ?? "") : ""
  );

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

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
      // ignore transient network error on dropdown load
    } finally {
      setLoadingCategories(false);
      if (showSpinner) setRefreshingCats(false);
    }
  }, []);

  React.useEffect(() => {
    let ignore = false;
    fetch("/api/categories", { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => {
        if (!ignore && data.success && data.data?.categories) {
          const activeCats = data.data.categories.filter((c: ICategory) => c.status === "ACTIVE");
          setCategories(activeCats);
          setCategoryId((prev) => {
            if (prev && activeCats.some((c: ICategory) => c._id === prev)) return prev;
            return activeCats.length > 0 ? activeCats[0]._id : "";
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoadingCategories(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  const handleAutoGenerateSku = () => {
    const brandPrefix = (brand.trim() || "KASI").slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, "K");
    const namePrefix = (name.trim() || "PRD").slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, "P");
    const rand = Math.floor(1000 + Math.random() * 9000);
    setSku(`KASI-${brandPrefix}-${namePrefix}-${rand}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        brand: brand.trim() || (isEdit ? "General" : undefined),
        categoryId,
        primaryUnit,
        sku: sku.trim() ? sku.trim().toUpperCase() : undefined,
        purchasePrice: numBuy,
        sellingPrice: numSell,
        ...(isEdit ? {} : { status: "ACTIVE" }),
      };

      const url = isEdit && product ? `/api/products/${product._id}` : "/api/products";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(
          data.error?.message ||
            data.error ||
            data.message ||
            (isEdit ? "Failed to update product." : "Failed to create product.")
        );
      }

      onSuccess(data.data.product, isEdit ? "edit" : "create");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while creating product.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {/* Product Name & Brand */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-800">
            Product Name <span className="text-rose-600">*</span>
          </label>
          <Input
            type="text"
            placeholder="e.g. Urea 46%, Coragen 60ml"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-10 text-sm"
            required
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
            <span>Brand</span>
            <span className="text-[11px] font-normal text-slate-400">Optional</span>
          </label>
          <Input
            type="text"
            placeholder="e.g. IFFCO, Bayer, FMC"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className="h-10 text-sm"
          />
        </div>
      </div>

      {/* Category & Unit */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-800">
              Category <span className="text-rose-600">*</span>
            </label>
            <button
              type="button"
              onClick={() => fetchCategories(true)}
              disabled={refreshingCats}
              className="text-[11px] text-[#176B3A] hover:underline flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${refreshingCats ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
          {loadingCategories ? (
            <div className="h-10 border border-slate-200 rounded-md px-3 flex items-center text-xs text-slate-400 bg-slate-50">
              Loading categories...
            </div>
          ) : categories.length === 0 ? (
            <div className="p-2 rounded-md border border-amber-200 bg-amber-50 text-xs text-amber-800">
              <p className="font-medium">No active categories</p>
              <Link
                href="/settings?tab=categories"
                className="text-[#176B3A] underline inline-flex items-center gap-1 text-[11px] mt-0.5"
              >
                <Plus className="w-3 h-3" /> Add in Settings
              </Link>
            </div>
          ) : (
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
              required
            >
              <option value="" disabled>
                Select category
              </option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-800">
            Unit <span className="text-rose-600">*</span>
          </label>
          <select
            value={primaryUnit}
            onChange={(e) => setPrimaryUnit(e.target.value as ProductUnit)}
            className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#176B3A]"
            required
          >
            {PRODUCT_UNITS.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label} ({u.value})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SKU */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-700">
            SKU / Item Code <span className="font-normal text-slate-400">(Optional — auto-generated if empty)</span>
          </label>
          <button
            type="button"
            onClick={handleAutoGenerateSku}
            className="text-[11px] font-medium text-[#176B3A] hover:underline flex items-center gap-0.5"
          >
            <Sparkles className="w-3 h-3" /> Auto
          </button>
        </div>
        <Input
          type="text"
          placeholder="Leave empty to auto-generate"
          value={sku}
          onChange={(e) => setSku(e.target.value)}
          className="h-10 text-sm font-mono uppercase"
        />
      </div>

      {/* Purchase Price & Selling Price */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
            <span>Purchase Price (₹)</span>
            <span className="text-[11px] font-normal text-slate-400">Optional</span>
          </label>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0.00"
            value={purchasePrice}
            onChange={(e) => setPurchasePrice(e.target.value)}
            className="h-10 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-800">
            Selling Price (₹) <span className="text-rose-600">*</span>
          </label>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0.00"
            value={sellingPrice}
            onChange={(e) => setSellingPrice(e.target.value)}
            className="h-10 text-sm font-semibold"
            required
          />
        </div>
      </div>

      {!isEdit && (
        <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-md px-3 py-2">
          Creates only the catalogue entry with <span className="font-semibold">0 initial stock</span>. Add physical stock later via{" "}
          <span className="font-semibold">Inventory &amp; Stock</span> or <span className="font-semibold">Purchase Register</span>.
        </p>
      )}

      <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2 pt-2 border-t border-slate-100">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={submitting}
          className="w-full sm:w-auto"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={submitting}
          className="w-full sm:w-auto bg-[#176B3A] hover:bg-[#12542D] text-white font-semibold"
        >
          {submitting ? (
            <span className="flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Saving...
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> {isEdit ? "Save Changes" : "Save Product"}
            </span>
          )}
        </Button>
      </div>
    </form>
  );
}

export function AddProductDialog({ open, onClose, onSuccess, product }: AddProductDialogProps) {
  const isEdit = Boolean(product);
  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) onClose();
      }}
      title={isEdit ? "Edit Product" : "Add New Product"}
      description={
        isEdit
          ? "Update product catalog details without modifying warehouse stock."
          : "Register a product in the central Product Catalog."
      }
      maxWidth="md"
      className="max-h-[90vh] overflow-y-auto"
    >
      {open && <AddProductDialogContent onClose={onClose} onSuccess={onSuccess} product={product} />}
    </Dialog>
  );
}
