"use client";

import * as React from "react";
import Link from "next/link";
import {
  Package,
  Plus,
  RefreshCw,
  Search,
  MoreVertical,
  Eye,
  Edit3,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog } from "@/components/ui/dialog";
import { Dropdown } from "@/components/ui/dropdown";
import { AddProductDialog } from "@/components/products/add-product-dialog";
import { InventoryAddProductDialog } from "@/components/inventory/inventory-add-product-dialog";
import { useToast } from "@/components/ui/toast";
import type { IProduct } from "@/types/product";

interface RawApiProduct extends Omit<IProduct, "categoryId"> {
  categoryId: string | { _id: string; name: string; slug?: string; status?: string };
}

function normalizeProduct(raw: RawApiProduct): IProduct {
  const catObj = typeof raw.categoryId === "object" && raw.categoryId !== null ? raw.categoryId : null;
  return {
    ...raw,
    categoryId: catObj ? catObj._id : String(raw.categoryId || ""),
    category: catObj
      ? {
          _id: catObj._id,
          name: catObj.name,
        }
      : raw.category,
  };
}

export default function InventoryPage() {
  const toast = useToast();
  const [products, setProducts] = React.useState<IProduct[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState("");
  const [stockFilter, setStockFilter] = React.useState<"ALL" | "LOW_STOCK" | "OUT_OF_STOCK">("ALL");
  const [refreshTrigger, setRefreshTrigger] = React.useState(0);

  const [addProductOpen, setAddProductOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState<IProduct | null>(null);
  const [permanentDeleteProduct, setPermanentDeleteProduct] = React.useState<IProduct | null>(null);
  const [permanentDeleting, setPermanentDeleting] = React.useState(false);
  const [permanentDeleteError, setPermanentDeleteError] = React.useState<string | null>(null);

  const [canWrite, setCanWrite] = React.useState(true);
  const [canDelete, setCanDelete] = React.useState(true);

  React.useEffect(() => {
    let ignore = false;
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (ignore || !json?.data?.user) return;
        const user = json.data.user as { role?: string; permissions?: string[] };
        const perms = user.permissions || [];
        const isOwner = user.role === "OWNER";
        setCanWrite(isOwner || perms.includes("inventory:write"));
        setCanDelete(isOwner || perms.includes("inventory:delete"));
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, []);

  React.useEffect(() => {
    let ignore = false;
    async function loadProducts() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("limit", "100");
        params.set("status", "ACTIVE");
        if (search.trim()) params.set("search", search.trim());

        const res = await fetch(`/api/products?${params.toString()}`, {
          credentials: "same-origin",
        });
        const json = await res.json();
        if (!ignore && res.ok) {
          const list: RawApiProduct[] = json.data?.products || json.data?.items || [];
          setProducts(list.map(normalizeProduct));
          setError(null);
        } else if (!ignore) {
          setError(json.error?.message || json.message || "Failed to load inventory products");
        }
      } catch (err) {
        if (!ignore) {
          setError(err instanceof Error ? err.message : "Failed to load inventory products");
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadProducts();
    return () => {
      ignore = true;
    };
  }, [search, refreshTrigger]);

  const filteredProducts = React.useMemo(() => {
    if (stockFilter === "ALL") return products;
    return products.filter((p) => {
      const qty = p.currentStock ?? 0;
      const threshold = p.minStockThreshold ?? 10;
      if (stockFilter === "OUT_OF_STOCK") return qty <= 0;
      return qty > 0 && qty <= threshold;
    });
  }, [products, stockFilter]);

  const handlePermanentDeleteConfirm = async () => {
    if (!permanentDeleteProduct || permanentDeleting) return;
    setPermanentDeleting(true);
    setPermanentDeleteError(null);
    try {
      const res = await fetch(`/api/products/${permanentDeleteProduct._id}?permanent=true`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.error || json.message || "Failed to delete product");
      }
      const deletedName = permanentDeleteProduct.name;
      setPermanentDeleteProduct(null);
      toast.success(`Product "${deletedName}" was permanently deleted.`);
      setRefreshTrigger((prev) => prev + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete product";
      setPermanentDeleteError(msg);
      toast.error(msg);
    } finally {
      setPermanentDeleting(false);
    }
  };

  return (
    <div className="space-y-2.5 sm:space-y-5 min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 sm:pb-3 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Package className="h-5 w-5 sm:h-6 sm:w-6 text-emerald-600 shrink-0" />
            <span>Inventory</span>
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-slate-500 mt-0.5">
            Live Inventory stock available for customer billing (Godown stock is managed separately under Warehouse)
          </p>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshTrigger((prev) => prev + 1)}
            disabled={loading}
            className="h-8 px-2.5 sm:h-9 sm:px-3 gap-1.5 text-xs"
            title="Refresh inventory"
          >
            <RefreshCw className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          {canWrite && (
            <Button
              size="sm"
              onClick={() => setAddProductOpen(true)}
              className="h-8 px-2.5 sm:h-9 sm:px-3 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
            >
              <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Add Product</span>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 sm:p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs sm:text-sm">
          {error}
        </div>
      )}

      {/* Single Inventory Product Table (Desktop) & Cards (Mobile) */}
      <div className="md:bg-white md:border md:border-slate-200 md:rounded-lg md:shadow-sm md:overflow-hidden">
        <div className="pb-2 md:p-4 md:border-b md:border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2 md:gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto min-w-0">
            <div className="relative w-full sm:w-64 lg:w-72 shrink-0">
              <Search className="h-3.5 w-3.5 sm:h-4 sm:w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product, brand, or SKU..."
                className="pl-8 sm:pl-9 h-8 sm:h-9 text-xs sm:text-sm w-full bg-white"
              />
            </div>

            {/* Stock Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter by stock status"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full py-0.5"
            >
              {(
                [
                  { key: "ALL", label: "All Products" },
                  { key: "LOW_STOCK", label: "Low Stock" },
                  { key: "OUT_OF_STOCK", label: "Out of Stock" },
                ] as const
              ).map((tab) => {
                const active = stockFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStockFilter(tab.key)}
                    className={`px-2.5 sm:px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors min-h-[30px] shrink-0 ${
                      active
                        ? "bg-[#176B3A] text-white shadow-2xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <span className="text-[11px] sm:text-xs text-slate-500 shrink-0">
            Showing {filteredProducts.length} product(s)
          </span>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4 font-semibold text-left">Product</th>
                <th className="py-3 px-4 font-semibold text-left">Brand</th>
                <th className="py-3 px-4 font-semibold text-left">Category</th>
                <th className="py-3 px-4 font-semibold text-right">Available Quantity</th>
                <th className="py-3 px-4 font-semibold text-right">Purchase Price</th>
                <th className="py-3 px-4 font-semibold text-right">Selling Price</th>
                <th className="py-3 px-4 font-semibold text-center">Stock Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="p-4">
                      <Skeleton className="h-8 w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500 text-sm">
                    {search || stockFilter !== "ALL"
                      ? "No inventory products match your filter."
                      : "No products in inventory yet. Click Add Product to get started."}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const qty = p.currentStock ?? 0;
                  const threshold = p.minStockThreshold ?? 10;
                  const isOut = qty <= 0;
                  const isLow = qty > 0 && qty <= threshold;

                  const menuItems = [
                    {
                      id: `view-${p._id}`,
                      label: "View Details",
                      icon: <Eye className="h-3.5 w-3.5" />,
                      onClick: () => {
                        window.location.href = `/products/${p._id}`;
                      },
                    },
                    ...(canWrite
                      ? [
                          {
                            id: `edit-${p._id}`,
                            label: "Edit Product",
                            icon: <Edit3 className="h-3.5 w-3.5" />,
                            onClick: () => setEditingProduct(p),
                          },
                        ]
                      : []),
                    ...(canDelete
                      ? [
                          "divider" as const,
                          {
                            id: `delete-${p._id}`,
                            label: "Delete Product",
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            destructive: true,
                            onClick: () => {
                              setPermanentDeleteError(null);
                              setPermanentDeleteProduct(p);
                            },
                          },
                        ]
                      : []),
                  ];

                  return (
                    <tr key={p._id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 align-middle">
                        <Link
                          href={`/products/${p._id}`}
                          className="font-semibold text-slate-900 hover:text-emerald-700 block"
                        >
                          {p.name}
                        </Link>
                        <span className="font-mono text-[11px] text-slate-400">{p.sku}</span>
                      </td>
                      <td className="py-3 px-4 align-middle text-slate-700">
                        {p.brand || "General"}
                      </td>
                      <td className="py-3 px-4 align-middle text-slate-700">
                        {p.category?.name || "—"}
                      </td>
                      <td className="py-3 px-4 align-middle text-right font-bold text-slate-900 whitespace-nowrap tabular-nums">
                        {qty.toLocaleString()} {p.primaryUnit}
                      </td>
                      <td className="py-3 px-4 align-middle text-right text-slate-700 whitespace-nowrap tabular-nums">
                        ₹
                        {(p.purchasePrice ?? 0).toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-3 px-4 align-middle text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                        ₹
                        {(p.sellingPrice ?? 0).toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-3 px-4 align-middle text-center whitespace-nowrap">
                        {isOut ? (
                          <Badge variant="danger">Out of Stock</Badge>
                        ) : isLow ? (
                          <Badge variant="warning">Low Stock</Badge>
                        ) : (
                          <Badge variant="success">In Stock</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 align-middle text-right">
                        <Dropdown
                          align="right"
                          trigger={
                            <button
                              type="button"
                              aria-label={`Actions for ${p.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                          }
                          items={menuItems}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-1.5 sm:space-y-2.5">
          {loading ? (
            <div className="space-y-1.5 sm:space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-lg" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-8 px-4 text-center text-slate-500 text-xs bg-white rounded-lg border border-slate-200">
              {search || stockFilter !== "ALL"
                ? "No inventory products match your filter."
                : "No products in inventory yet. Tap Add Product to get started."}
            </div>
          ) : (
            filteredProducts.map((p) => {
              const qty = p.currentStock ?? 0;
              const threshold = p.minStockThreshold ?? 10;
              const isOut = qty <= 0;
              const isLow = qty > 0 && qty <= threshold;

              return (
                <div
                  key={p._id}
                  className="rounded-lg border border-slate-200/90 bg-white px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 space-y-1 sm:space-y-1.5 shadow-2xs"
                >
                  {/* Row 1: Name + Stock Status Badge, SKU underneath */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/products/${p._id}`}
                        className="font-semibold text-[13px] sm:text-sm leading-tight text-slate-900 hover:text-emerald-700 block truncate"
                      >
                        {p.name}
                      </Link>
                      <p className="font-mono text-[11px] leading-tight text-slate-400 truncate">
                        {p.sku}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {isOut ? (
                        <Badge variant="danger" size="sm">Out of Stock</Badge>
                      ) : isLow ? (
                        <Badge variant="warning" size="sm">Low Stock</Badge>
                      ) : (
                        <Badge variant="success" size="sm">In Stock</Badge>
                      )}
                    </div>
                  </div>

                  {/* Row 2: Compact 2-column metadata (Brand / Category, Qty / Price) */}
                  <div className="grid grid-cols-2 gap-x-2.5 gap-y-0.5 sm:gap-x-3 sm:gap-y-1 text-xs">
                    <div className="min-w-0 truncate">
                      <span className="text-[11px] text-slate-500">Brand: </span>
                      <span className="font-medium text-slate-800">
                        {p.brand || "General"}
                      </span>
                    </div>
                    <div className="min-w-0 truncate">
                      <span className="text-[11px] text-slate-500">Cat: </span>
                      <span className="font-medium text-slate-800">
                        {p.category?.name || "—"}
                      </span>
                    </div>
                    <div className="min-w-0 truncate">
                      <span className="text-[11px] text-slate-500">Qty: </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {qty.toLocaleString()} {p.primaryUnit}
                      </span>
                    </div>
                    <div className="min-w-0 truncate">
                      <span className="text-[11px] text-slate-500">Price: </span>
                      <span className="font-semibold text-emerald-700 tabular-nums">
                        ₹
                        {(p.sellingPrice ?? 0).toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  </div>

                  {/* Row 3: Compact single-row actions */}
                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                    <Link href={`/products/${p._id}`}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 sm:h-8 px-2 sm:px-2.5 text-[11px] sm:text-xs gap-1"
                      >
                        <Eye className="h-3 w-3" />
                        View
                      </Button>
                    </Link>
                    {canWrite && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingProduct(p)}
                        className="h-7 sm:h-8 px-2 sm:px-2.5 text-[11px] sm:text-xs gap-1"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPermanentDeleteError(null);
                          setPermanentDeleteProduct(p);
                        }}
                        className="h-7 sm:h-8 px-2 sm:px-2.5 text-[11px] sm:text-xs gap-1 border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Add Product + Initial Stock Modal */}
      <InventoryAddProductDialog
        open={addProductOpen}
        onClose={() => setAddProductOpen(false)}
        onSuccess={(summary) => {
          toast.success(
            `Added "${summary.productName}" with initial stock of ${summary.initialQuantity} ${summary.unit}.`
          );
          setRefreshTrigger((prev) => prev + 1);
        }}
      />

      {/* Edit Product Modal (details & pricing only; preserves physical stock) */}
      <AddProductDialog
        open={Boolean(editingProduct)}
        product={editingProduct}
        onClose={() => setEditingProduct(null)}
        onSuccess={(updated) => {
          setEditingProduct(null);
          toast.success(`Updated product details for "${updated.name}".`);
          setRefreshTrigger((prev) => prev + 1);
        }}
      />

      {/* Permanent Delete Confirmation Modal */}
      <Dialog
        open={Boolean(permanentDeleteProduct)}
        onOpenChange={(val) => {
          if (!val && !permanentDeleting) setPermanentDeleteProduct(null);
        }}
        title="Delete Product Permanently"
        maxWidth="sm"
      >
        {permanentDeleteProduct && (
          <div className="space-y-4">
            {permanentDeleteError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-md">
                {permanentDeleteError}
              </div>
            )}
            <div className="flex items-start gap-3 p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-900">
              <Trash2 className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p className="font-semibold">
                  Are you sure you want to permanently delete &apos;{permanentDeleteProduct.name}&apos;?
                </p>
                <p className="text-rose-800">
                  This action cannot be undone. Permanent deletion is only allowed when the product has no sales, purchases, batches, stock movements, or other records.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPermanentDeleteProduct(null)}
                disabled={permanentDeleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handlePermanentDeleteConfirm}
                disabled={permanentDeleting}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                {permanentDeleting ? "Deleting..." : "Delete Permanently"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
