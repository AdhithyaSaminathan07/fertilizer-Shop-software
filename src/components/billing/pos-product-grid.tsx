"use client";

import * as React from "react";
import {
  Search,
  X,
  Package,
  Plus,
  Minus,
  Loader2,
  ShoppingBag,
  Check,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { BillingCartItem } from "./cart-item-row";

export interface PosProduct {
  _id: string;
  name: string;
  sku: string;
  brand: string;
  primaryUnit: string;
  sellingPrice: number;
  currentStock: number;
  minStockThreshold?: number;
  categoryId?: string;
  category?: {
    _id: string;
    name: string;
  };
  batches?: Array<{
    _id: string;
    batchNumber: string;
    quantity: number;
    expiryDate?: string;
    status: string;
  }>;
}

export interface PosCategory {
  _id: string;
  name: string;
}

interface PosProductGridProps {
  products: PosProduct[];
  categories: PosCategory[];
  loading: boolean;
  search: string;
  onSearchChange: (val: string) => void;
  selectedCategoryId: string;
  onSelectCategory: (categoryId: string) => void;
  cart: BillingCartItem[];
  onAddToCart: (product: PosProduct) => void;
  onUpdateCartItem: (productId: string, updates: Partial<BillingCartItem>) => void;
  onRemoveFromCart: (productId: string) => void;
}

export function PosProductGrid({
  products,
  categories,
  loading,
  search,
  onSearchChange,
  selectedCategoryId,
  onSelectCategory,
  cart,
  onAddToCart,
  onUpdateCartItem,
  onRemoveFromCart,
}: PosProductGridProps) {
  const filteredProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== "ALL") {
        const prodCatId = p.category?._id || p.categoryId || "";
        if (String(prodCatId) !== selectedCategoryId) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku || "").toLowerCase().includes(q) ||
        (p.brand || "").toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategoryId, search]);

  const cartByProductId = React.useMemo(() => {
    const map = new Map<string, BillingCartItem>();
    for (const item of cart) {
      map.set(item.productId, item);
    }
    return map;
  }, [cart]);

  return (
    <div className="space-y-3 min-w-0">
      {/* Prominent E-commerce Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#176B3A] pointer-events-none" />
        <Input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search seeds, fertilizers, pesticides by name, brand or SKU..."
          className="pl-10 pr-9 h-10 rounded-xl bg-white border-slate-200 shadow-2xs text-xs sm:text-sm w-full focus:border-[#176B3A]"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            aria-label="Clear product search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Category Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full py-0.5">
        <button
          type="button"
          onClick={() => onSelectCategory("ALL")}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
            selectedCategoryId === "ALL"
              ? "bg-[#176B3A] text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
          }`}
        >
          All Products
        </button>
        {categories.map((cat) => {
          const active = selectedCategoryId === cat._id;
          return (
            <button
              key={cat._id}
              type="button"
              onClick={() => onSelectCategory(cat._id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                active
                  ? "bg-[#176B3A] text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {/* Product Grid */}
      {loading && products.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2 bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-5 h-5 animate-spin text-[#176B3A]" />
          <span>Loading retail products...</span>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="py-10 px-4 text-center bg-white rounded-2xl border border-slate-200 space-y-1.5">
          <ShoppingBag className="w-7 h-7 mx-auto text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">No matching products</p>
          <p className="text-xs text-slate-500">
            Try clearing your search or selecting All Products.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
          {filteredProducts.map((product) => {
            const cartItem = cartByProductId.get(product._id);
            const qty = product.currentStock ?? 0;
            const threshold = product.minStockThreshold ?? 10;
            const isOut = qty <= 0;
            const isLow = qty > 0 && qty <= threshold;

            return (
              <div
                key={product._id}
                className={`group rounded-2xl border bg-white overflow-hidden shadow-2xs transition-all flex flex-col justify-between ${
                  cartItem
                    ? "border-[#176B3A]/50 ring-1 ring-[#176B3A]/15"
                    : "border-slate-200/90 hover:border-[#176B3A]/40 hover:shadow-sm"
                }`}
              >
                {/* Top Icon Placeholder & Status Badge */}
                <div className="relative h-20 sm:h-24 bg-gradient-to-br from-[#EAF5EE] to-[#F7F9F6] flex items-center justify-center border-b border-slate-100">
                  <div className="h-11 w-11 rounded-2xl bg-white/90 border border-emerald-100 shadow-2xs flex items-center justify-center text-[#176B3A]">
                    <Package className="w-5 h-5" />
                  </div>
                  <div className="absolute top-2 right-2">
                    {isOut ? (
                      <Badge variant="danger" size="sm">Out of Stock</Badge>
                    ) : isLow ? (
                      <Badge variant="warning" size="sm">Low Stock</Badge>
                    ) : (
                      <Badge variant="success" size="sm">In Stock</Badge>
                    )}
                  </div>
                  {cartItem && (
                    <div className="absolute top-2 left-2 h-5 px-1.5 rounded-full bg-[#176B3A] text-white text-[10px] font-bold inline-flex items-center gap-0.5 shadow-xs">
                      <Check className="w-2.5 h-2.5" />
                      {cartItem.quantity}
                    </div>
                  )}
                </div>

                {/* Product Details */}
                <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[10px] sm:text-[11px] font-medium text-slate-500 truncate">
                      {product.brand || "Generic"}
                      {product.category?.name ? ` • ${product.category.name}` : ""}
                    </p>
                    <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 leading-snug line-clamp-2 min-h-[2.2em]">
                      {product.name}
                    </h3>
                  </div>

                  <div className="space-y-2 pt-1">
                    <div className="flex items-baseline justify-between gap-1">
                      <div className="truncate">
                        <span className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums">
                          ₹{Number(product.sellingPrice || 0).toLocaleString("en-IN", {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        <span className="text-[10px] sm:text-[11px] text-slate-500 font-medium">
                          /{product.primaryUnit}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] sm:text-[11px] font-semibold tabular-nums shrink-0 ${
                          isOut
                            ? "text-rose-600"
                            : isLow
                            ? "text-amber-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {qty} {product.primaryUnit}
                      </span>
                    </div>

                    {/* Add / Live Stepper Button */}
                    {cartItem ? (
                      <div className="flex items-center justify-between gap-1 rounded-xl border border-[#176B3A] bg-[#EAF5EE] p-0.5 h-8 sm:h-9">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${product.name}`}
                          onClick={() => {
                            if (cartItem.quantity <= 1) {
                              onRemoveFromCart(product._id);
                            } else {
                              onUpdateCartItem(product._id, {
                                quantity: Math.max(1, Math.round((cartItem.quantity - 1) * 100) / 100),
                              });
                            }
                          }}
                          className="h-7 sm:h-8 w-8 rounded-lg bg-white text-[#176B3A] flex items-center justify-center hover:bg-emerald-50 shadow-2xs"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-bold text-[#176B3A] tabular-nums">
                          {cartItem.quantity} {product.primaryUnit}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${product.name}`}
                          disabled={cartItem.quantity >= qty}
                          onClick={() => onAddToCart(product)}
                          className="h-7 sm:h-8 w-8 rounded-lg bg-[#176B3A] text-white flex items-center justify-center hover:bg-[#12552e] disabled:opacity-40 shadow-2xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isOut}
                        onClick={() => onAddToCart(product)}
                        className={`w-full h-8 sm:h-9 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                          isOut
                            ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                            : "bg-[#176B3A] hover:bg-[#12552e] text-white shadow-2xs active:scale-[0.98]"
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isOut ? "Out of Stock" : "Add"}</span>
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
  );
}

