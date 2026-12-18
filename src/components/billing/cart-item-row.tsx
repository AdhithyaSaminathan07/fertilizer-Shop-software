"use client";

import * as React from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { TableRow, TableCell } from "@/components/ui/table";

export interface BillingCartBatch {
  _id: string;
  batchNumber: string;
  quantity: number;
  expiryDate?: string;
  status: string;
}

export interface BillingCartItem {
  itemType?: "PRODUCT" | "RENTAL_SERVICE";
  productId: string;
  name: string;
  sku: string;
  brand: string;
  primaryUnit: string;
  currentStock: number;
  batchId?: string;
  batchNumber?: string;
  availableBatches: BillingCartBatch[];
  rentalDetails?: {
    equipmentId?: string;
    rentalDays: number;
    dailyRate: number;
    returnDate?: string;
    returnCondition?: "GOOD" | "DAMAGED";
  };
  quantity: number;
  unit: string;
  unitSellingPrice: number;
  discountType: "PERCENT" | "FIXED";
  discountValue: number;
  gstRate: number;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function computeLineTotal(item: BillingCartItem): number {
  const lineSub = round2(item.quantity * item.unitSellingPrice);
  const rawDisc =
    item.discountType === "PERCENT"
      ? round2((lineSub * item.discountValue) / 100)
      : round2(item.discountValue);
  const discAmt = Math.min(rawDisc, lineSub);
  const taxable = round2(lineSub - discAmt);
  const lineGst = round2((taxable * item.gstRate) / 100);
  return round2(taxable + lineGst);
}

interface CartRowProps {
  item: BillingCartItem;
  onUpdate: (productId: string, updates: Partial<BillingCartItem>) => void;
  onRemove: (productId: string) => void;
}

export const DesktopCartRow = React.memo(function DesktopCartRow({
  item,
  onUpdate,
  onRemove,
}: CartRowProps) {
  const lineTot = React.useMemo(() => computeLineTotal(item), [item]);

  return (
    <TableRow className="hover:bg-slate-50/70">
      <TableCell className="py-2.5 px-3 align-top">
        <div className="font-semibold text-xs text-slate-900 leading-snug">{item.name}</div>
        <div className="text-[11px] text-slate-500 mt-0.5">
          {item.itemType === "RENTAL_SERVICE"
            ? `${item.sku} • Equipment Rental (${item.quantity} ${item.quantity === 1 ? "day" : "days"} × ₹${item.unitSellingPrice}/day)`
            : `${item.sku} • Stock: ${item.currentStock} ${item.primaryUnit}`}
        </div>
        {item.availableBatches.length > 0 && (
          <select
            value={item.batchId || ""}
            onChange={(e) => {
              const b = item.availableBatches.find((x) => x._id === e.target.value);
              onUpdate(item.productId, {
                batchId: b?._id,
                batchNumber: b?.batchNumber,
              });
            }}
            className="mt-1.5 w-full max-w-[220px] text-[11px] border border-slate-200 rounded px-1.5 py-1 bg-slate-50 text-slate-700 focus:outline-none focus:border-emerald-500"
          >
            {item.availableBatches.map((b) => (
              <option key={b._id} value={b._id}>
                Batch: {b.batchNumber} ({b.quantity} left)
              </option>
            ))}
          </select>
        )}
      </TableCell>

      <TableCell className="py-2.5 px-2 align-middle">
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            aria-label={`Decrease quantity for ${item.name}`}
            onClick={() =>
              onUpdate(item.productId, {
                quantity: Math.max(0.1, round2(item.quantity - 1)),
              })
            }
            className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0"
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="number"
            step="any"
            value={item.quantity}
            onChange={(e) =>
              onUpdate(item.productId, {
                quantity: parseFloat(e.target.value) || 0,
              })
            }
            className="w-14 text-center text-xs font-semibold border border-slate-200 rounded h-7 px-1 tabular-nums focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            aria-label={`Increase quantity for ${item.name}`}
            onClick={() =>
              onUpdate(item.productId, {
                quantity: round2(item.quantity + 1),
              })
            }
            className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </TableCell>

      <TableCell className="py-2.5 px-2 align-middle text-right">
        <input
          type="number"
          step="0.01"
          value={item.unitSellingPrice}
          onChange={(e) =>
            onUpdate(item.productId, {
              unitSellingPrice: parseFloat(e.target.value) || 0,
            })
          }
          className="w-20 text-right text-xs font-semibold border border-slate-200 rounded h-7 px-1.5 tabular-nums focus:outline-none focus:border-emerald-500"
        />
      </TableCell>

      <TableCell className="py-2.5 px-2 align-middle text-right">
        <div className="flex items-center justify-end gap-1">
          <input
            type="number"
            step="any"
            value={item.discountValue}
            onChange={(e) =>
              onUpdate(item.productId, {
                discountValue: parseFloat(e.target.value) || 0,
              })
            }
            className="w-14 text-right text-xs border border-slate-200 rounded h-7 px-1.5 tabular-nums focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={() =>
              onUpdate(item.productId, {
                discountType: item.discountType === "PERCENT" ? "FIXED" : "PERCENT",
              })
            }
            className="h-7 px-1.5 text-[11px] rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold shrink-0"
          >
            {item.discountType === "PERCENT" ? "%" : "₹"}
          </button>
        </div>
      </TableCell>

      <TableCell className="py-2.5 px-2 align-middle text-right">
        <select
          value={item.gstRate}
          onChange={(e) =>
            onUpdate(item.productId, {
              gstRate: parseFloat(e.target.value) || 0,
            })
          }
          className="h-7 text-xs border border-slate-200 rounded px-1.5 bg-white focus:outline-none focus:border-emerald-500"
        >
          <option value="0">0%</option>
          <option value="5">5%</option>
          <option value="12">12%</option>
          <option value="18">18%</option>
          <option value="28">28%</option>
        </select>
      </TableCell>

      <TableCell className="py-2.5 px-3 align-middle text-right font-bold text-xs text-slate-900 whitespace-nowrap tabular-nums">
        ₹{lineTot.toFixed(2)}
      </TableCell>

      <TableCell className="py-2.5 px-2 align-middle text-right">
        <button
          type="button"
          onClick={() => onRemove(item.productId)}
          aria-label={`Remove ${item.name}`}
          className="text-slate-400 hover:text-rose-600 p-1.5 rounded hover:bg-rose-50 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </TableCell>
    </TableRow>
  );
});

export const MobileCartCard = React.memo(function MobileCartCard({
  item,
  onUpdate,
  onRemove,
}: CartRowProps) {
  const lineTot = React.useMemo(() => computeLineTotal(item), [item]);

  return (
    <div className="p-2.5 space-y-1.5 bg-white">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-[13px] text-slate-900 leading-snug break-words">
            {item.name}
          </div>
          <div className="text-[11px] text-slate-500">
            {item.itemType === "RENTAL_SERVICE"
              ? `${item.sku} • Equipment Rental (${item.quantity}d × ₹${item.unitSellingPrice}/day)`
              : `${item.sku} • Stock: ${item.currentStock} ${item.primaryUnit}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRemove(item.productId)}
          aria-label={`Remove ${item.name}`}
          className="text-slate-400 hover:text-rose-600 p-1 rounded-md hover:bg-rose-50 shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {item.availableBatches.length > 0 && (
        <select
          value={item.batchId || ""}
          onChange={(e) => {
            const b = item.availableBatches.find((x) => x._id === e.target.value);
            onUpdate(item.productId, {
              batchId: b?._id,
              batchNumber: b?.batchNumber,
            });
          }}
          className="w-full text-xs border border-slate-200 rounded-md px-2 py-1.5 bg-slate-50 text-slate-700"
        >
          {item.availableBatches.map((b) => (
            <option key={b._id} value={b._id}>
              Batch: {b.batchNumber} ({b.quantity} left)
            </option>
          ))}
        </select>
      )}

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">
            Qty ({item.primaryUnit})
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Decrease quantity for ${item.name}`}
              onClick={() =>
                onUpdate(item.productId, {
                  quantity: Math.max(0.1, round2(item.quantity - 1)),
                })
              }
              className="w-8 h-8 rounded border border-slate-200 flex items-center justify-center text-slate-600 shrink-0"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="number"
              step="any"
              value={item.quantity}
              onChange={(e) =>
                onUpdate(item.productId, {
                  quantity: parseFloat(e.target.value) || 0,
                })
              }
              className="w-full min-w-0 text-center text-xs font-semibold border border-slate-200 rounded h-8 tabular-nums"
            />
            <button
              type="button"
              aria-label={`Increase quantity for ${item.name}`}
              onClick={() =>
                onUpdate(item.productId, {
                  quantity: round2(item.quantity + 1),
                })
              }
              className="w-8 h-8 rounded border border-slate-200 flex items-center justify-center text-slate-600 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-500 mb-1">Rate (₹)</label>
          <input
            type="number"
            step="0.01"
            value={item.unitSellingPrice}
            onChange={(e) =>
              onUpdate(item.productId, {
                unitSellingPrice: parseFloat(e.target.value) || 0,
              })
            }
            className="w-full text-right text-xs font-semibold border border-slate-200 rounded px-2 h-8 tabular-nums"
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-500 mb-1">Discount</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              step="any"
              value={item.discountValue}
              onChange={(e) =>
                onUpdate(item.productId, {
                  discountValue: parseFloat(e.target.value) || 0,
                })
              }
              className="w-full min-w-0 text-right text-xs border border-slate-200 rounded px-2 h-8 tabular-nums"
            />
            <button
              type="button"
              onClick={() =>
                onUpdate(item.productId, {
                  discountType: item.discountType === "PERCENT" ? "FIXED" : "PERCENT",
                })
              }
              className="h-8 px-2.5 text-xs rounded bg-slate-100 text-slate-700 font-semibold shrink-0"
            >
              {item.discountType === "PERCENT" ? "%" : "₹"}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-500 mb-1">GST %</label>
          <select
            value={item.gstRate}
            onChange={(e) =>
              onUpdate(item.productId, {
                gstRate: parseFloat(e.target.value) || 0,
              })
            }
            className="w-full h-8 text-xs border border-slate-200 rounded px-2 bg-white"
          >
            <option value="0">0%</option>
            <option value="5">5%</option>
            <option value="12">12%</option>
            <option value="18">18%</option>
            <option value="28">28%</option>
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
        <span className="text-slate-500 font-medium">Line Total</span>
        <span className="font-bold text-sm text-emerald-800 tabular-nums">
          ₹{lineTot.toFixed(2)}
        </span>
      </div>
    </div>
  );
});

