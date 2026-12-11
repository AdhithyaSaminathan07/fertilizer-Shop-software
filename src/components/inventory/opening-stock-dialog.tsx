"use client";

import * as React from "react";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PRODUCT_UNITS, areUnitsCompatible } from "@/lib/units";
import type { ProductUnit } from "@/types/product";
import type { StockAdjustmentReason } from "@/types/inventory";

interface ProductOption {
  _id: string;
  name: string;
  sku: string;
  currentStock: number;
  purchasePrice: number;
  primaryUnit: ProductUnit;
  unitConversion?: {
    enabled: boolean;
    baseUnit?: ProductUnit;
    conversionRatio?: number;
  };
}

interface OpeningStockSuccessSummary {
  productName: string;
  addedQty: number;
  unit: ProductUnit;
  updatedStock: number;
}

interface OpeningStockDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (summary?: OpeningStockSuccessSummary) => void;
  initialProductId?: string;
}

const OPENING_REASONS: Array<{ value: StockAdjustmentReason; label: string }> = [
  { value: "OPENING_STOCK", label: "Opening Stock (Initial / Existing Shop Stock)" },
  { value: "PHYSICAL_CORRECTION", label: "Physical Count Addition" },
  { value: "DATA_CORRECTION", label: "Data Entry Correction" },
  { value: "OTHER", label: "Other Operational Reason" },
];

function OpeningStockDialogContent({
  onClose,
  onSuccess,
  initialProductId,
}: {
  onClose: () => void;
  onSuccess: (summary?: OpeningStockSuccessSummary) => void;
  initialProductId?: string;
}) {
  const [products, setProducts] = React.useState<ProductOption[]>([]);
  const [productId, setProductId] = React.useState(initialProductId || "");
  const [quantity, setQuantity] = React.useState("");
  const [unit, setUnit] = React.useState<ProductUnit>("BAGS");
  const [batchNumber, setBatchNumber] = React.useState("");
  const [expiryDate, setExpiryDate] = React.useState("");
  const [unitCost, setUnitCost] = React.useState("");
  const [reason, setReason] = React.useState<StockAdjustmentReason>("OPENING_STOCK");
  const [explanation, setExplanation] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [idempotencyKey] = React.useState(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `opening-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  React.useEffect(() => {
    let active = true;
    fetch("/api/products?limit=100&status=ACTIVE")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        const list: ProductOption[] = data?.data?.products || data?.data?.items || [];
        setProducts(list);
        if (list.length > 0) {
          const target = initialProductId
            ? list.find((p) => p._id === initialProductId) || list[0]
            : list[0];
          setProductId(target._id);
          setUnit(target.primaryUnit);
          setUnitCost(String(target.purchasePrice ?? 0));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialProductId]);

  const selectedProduct = products.find((p) => p._id === productId);

  const handleProductChange = (newId: string) => {
    setProductId(newId);
    const prod = products.find((p) => p._id === newId);
    if (prod) {
      setUnit(prod.primaryUnit);
      setUnitCost(String(prod.purchasePrice ?? 0));
    }
  };

  // Compatible units for selected product
  const compatibleUnits = React.useMemo(() => {
    if (!selectedProduct) return PRODUCT_UNITS;
    return PRODUCT_UNITS.filter((u) => {
      if (u.value === selectedProduct.primaryUnit) return true;
      if (
        selectedProduct.unitConversion?.enabled &&
        selectedProduct.unitConversion.baseUnit === u.value
      ) {
        return true;
      }
      if (
        (selectedProduct.primaryUnit === "KG" && u.value === "G") ||
        (selectedProduct.primaryUnit === "G" && u.value === "KG") ||
        (selectedProduct.primaryUnit === "L" && u.value === "ML") ||
        (selectedProduct.primaryUnit === "ML" && u.value === "L")
      ) {
        return true;
      }
      return areUnitsCompatible(selectedProduct.primaryUnit, u.value) && false;
    });
  }, [selectedProduct]);

  const numericQty = parseFloat(quantity) || 0;
  const numericCost = parseFloat(unitCost) || 0;

  const estimatedPrimaryQty = React.useMemo(() => {
    if (!selectedProduct || numericQty <= 0) return 0;
    if (unit === selectedProduct.primaryUnit) return numericQty;
    if (
      selectedProduct.unitConversion?.enabled &&
      selectedProduct.unitConversion.baseUnit === unit &&
      selectedProduct.unitConversion.conversionRatio &&
      selectedProduct.unitConversion.conversionRatio > 0
    ) {
      return Number((numericQty / selectedProduct.unitConversion.conversionRatio).toFixed(2));
    }
    if (selectedProduct.primaryUnit === "KG" && unit === "G") return Number((numericQty / 1000).toFixed(3));
    if (selectedProduct.primaryUnit === "G" && unit === "KG") return Number((numericQty * 1000).toFixed(2));
    if (selectedProduct.primaryUnit === "L" && unit === "ML") return Number((numericQty / 1000).toFixed(3));
    if (selectedProduct.primaryUnit === "ML" && unit === "L") return Number((numericQty * 1000).toFixed(2));
    return numericQty;
  }, [selectedProduct, numericQty, unit]);

  const estimatedValue = Number((estimatedPrimaryQty * numericCost).toFixed(2));
  const updatedAvailableQty = selectedProduct
    ? Number((selectedProduct.currentStock + estimatedPrimaryQty).toFixed(2))
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);

    if (!productId) {
      setError("Please select an active catalogue product.");
      return;
    }
    if (isNaN(numericQty) || numericQty <= 0) {
      setError("Quantity must be greater than 0.");
      return;
    }
    if (!batchNumber.trim()) {
      setError("Batch number is required.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/inventory/opening-stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          quantity: numericQty,
          unit,
          batchNumber: batchNumber.trim().toUpperCase(),
          expiryDate: expiryDate || undefined,
          unitCost: numericCost >= 0 ? numericCost : undefined,
          reason,
          explanation: explanation.trim() || undefined,
          idempotencyKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || "Failed to add opening stock");
      }

      onSuccess(
        selectedProduct
          ? {
              productName: selectedProduct.name,
              addedQty: estimatedPrimaryQty,
              unit: selectedProduct.primaryUnit,
              updatedStock: updatedAvailableQty,
            }
          : undefined
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add opening stock");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-md">
          {error}
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Select Active Catalogue Product *
        </label>
        <select
          value={productId}
          onChange={(e) => handleProductChange(e.target.value)}
          className="w-full text-sm border border-slate-300 rounded-md p-2 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          required
        >
          {products.length === 0 && <option value="">No active catalogue products found</option>}
          {products.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name} ({p.sku}) — Current: {p.currentStock} {p.primaryUnit}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Quantity *
          </label>
          <Input
            type="number"
            step="any"
            min="0.01"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="e.g. 50"
            className="text-sm"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Unit *
          </label>
          <select
            value={unit}
            onChange={(e) => setUnit(e.target.value as ProductUnit)}
            className="w-full text-sm border border-slate-300 rounded-md p-2 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          >
            {compatibleUnits.map((u) => (
              <option key={u.value} value={u.value}>
                {u.value} — {u.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedProduct && unit !== selectedProduct.primaryUnit && numericQty > 0 && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900">
          Converted to primary stock unit:{" "}
          <span className="font-bold">
            {estimatedPrimaryQty} {selectedProduct.primaryUnit}
          </span>
        </div>
      )}

      {selectedProduct && (
        <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
          <div>
            <span className="block text-[11px] text-slate-500">Current Available</span>
            <span className="font-semibold text-slate-800">
              {selectedProduct.currentStock.toLocaleString()} {selectedProduct.primaryUnit}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Adding Stock</span>
            <span className="font-semibold text-emerald-700">
              +{estimatedPrimaryQty.toLocaleString()} {selectedProduct.primaryUnit}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Updated Available</span>
            <span className="font-bold text-slate-900">
              {updatedAvailableQty.toLocaleString()} {selectedProduct.primaryUnit}
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Batch Number *
          </label>
          <Input
            type="text"
            value={batchNumber}
            onChange={(e) => setBatchNumber(e.target.value)}
            placeholder="e.g. OPN-2026-01"
            className="text-sm font-mono uppercase"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Expiry Date (if applicable)
          </label>
          <Input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Unit Purchase Cost (₹ / {selectedProduct?.primaryUnit || "Unit"})
          </label>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            placeholder="0.00"
            className="text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Reason *
          </label>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value as StockAdjustmentReason)}
            className="w-full text-sm border border-slate-300 rounded-md p-2 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          >
            {OPENING_REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {estimatedValue > 0 && (
        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 flex items-center justify-between">
          <span>Estimated Stock Valuation Impact (no Purchase invoice created):</span>
          <span className="font-bold text-slate-900">
            ₹{estimatedValue.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Audit Notes (Optional)
        </label>
        <textarea
          rows={2}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="e.g. Initial physical shop stock brought forward at go-live"
          className="w-full text-sm border border-slate-300 rounded-md p-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
        />
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
        <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={loading}
          className="bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          {loading ? "Saving..." : "Add Stock to Inventory"}
        </Button>
      </div>
    </form>
  );
}

export function OpeningStockDialog({
  open,
  onClose,
  onSuccess,
  initialProductId,
}: OpeningStockDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) onClose();
      }}
      title="Add Opening / Manual Stock"
      description="Add existing physical stock for an active catalogue product. Updates Inventory & Batches atomically without creating a Purchase invoice."
      maxWidth="md"
    >
      {open && (
        <OpeningStockDialogContent
          onClose={onClose}
          onSuccess={onSuccess}
          initialProductId={initialProductId}
        />
      )}
    </Dialog>
  );
}

