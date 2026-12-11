"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { IInventoryOverview } from "@/types/inventory";

interface WarehouseStockTableProps {
  products?: IInventoryOverview["products"];
  loading?: boolean;
  title?: string;
  subtitle?: string;
  showReorderLink?: boolean;
}

/**
 * Shared product-wise warehouse stock table displaying available quantities,
 * primary units, active batch counts, stock status, and valuation.
 */
export function WarehouseStockTable({
  products = [],
  loading = false,
  title = "Product-wise Warehouse Stock",
  subtitle = "Authoritative available stock derived from active catalogue products and batch records",
  showReorderLink = true,
}: WarehouseStockTableProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        {showReorderLink && (
          <Link
            href="/inventory/low-stock"
            className="text-xs text-emerald-600 hover:text-emerald-700 font-medium inline-flex items-center gap-1"
          >
            Reorder settings <ArrowUpRight className="h-3 w-3" />
          </Link>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Product &amp; SKU</th>
              <th className="py-2.5 px-4 font-semibold text-right">Available Quantity</th>
              <th className="py-2.5 px-4 font-semibold">Primary Unit</th>
              <th className="py-2.5 px-4 font-semibold text-center">Batches</th>
              <th className="py-2.5 px-4 font-semibold text-center">Stock Status</th>
              <th className="py-2.5 px-4 font-semibold text-right">Valuation (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="p-4">
                  <Skeleton className="h-16 w-full" />
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  No active products in catalog yet.
                </td>
              </tr>
            ) : (
              products.map((prod) => (
                <tr key={prod.productId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <Link
                      href={`/products/${prod.productId}`}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {prod.name}
                    </Link>
                    <div className="font-mono text-[11px] text-slate-400">{prod.sku}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-slate-900">
                    {prod.currentStock.toLocaleString()} {prod.primaryUnit}
                  </td>
                  <td className="py-3 px-4 text-slate-600 font-medium">{prod.primaryUnit}</td>
                  <td className="py-3 px-4 text-center">
                    <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                      {prod.batchCount}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    {prod.stockStatus === "OUT_OF_STOCK" ? (
                      <span className="inline-block px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                        Out of Stock
                      </span>
                    ) : prod.stockStatus === "LOW_STOCK" ? (
                      <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                        Low Stock
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                        In Stock
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-slate-800">
                    ₹
                    {prod.valuation.toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

