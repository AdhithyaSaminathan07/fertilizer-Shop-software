"use client";

import React from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { IEquipmentRental, IRentalItem } from "@/types/rental";

export interface RentalShopDetails {
  shopName: string;
  proprietorName?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export function getRentalItemsList(rental: IEquipmentRental): IRentalItem[] {
  if (Array.isArray(rental.items) && rental.items.length > 0) {
    return rental.items;
  }
  return [
    {
      equipmentId: rental.equipmentId || "",
      equipmentSnapshot: rental.equipmentSnapshot || { name: "Equipment" },
      dailyRate: rental.dailyRate || 0,
      returnDate: rental.returnDate,
      returnCondition: rental.returnCondition,
      rentalDays: rental.rentalDays,
      rentalAmount: rental.totalAmount,
    },
  ];
}

export function formatRentalDateIST(value?: string | Date | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function formatRentalCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

interface RentalAgreementDialogProps {
  rental: IEquipmentRental | null;
  shop: RentalShopDetails;
  onClose: () => void;
}

export function RentalAgreementDialog({
  rental,
  shop,
  onClose,
}: RentalAgreementDialogProps) {
  const shopAddressLine = [shop.address, shop.city, shop.state, shop.pincode]
    .filter(Boolean)
    .join(", ");

  return (
    <Dialog
      open={Boolean(rental)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Equipment Rental Agreement"
      maxWidth="md"
      footer={
        <div className="flex justify-end gap-2 print:hidden">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            onClick={() => window.print()}
            className="bg-[#176B3A] hover:bg-[#12552e] text-white"
          >
            <Printer className="h-4 w-4 mr-1.5" />
            Print Agreement
          </Button>
        </div>
      }
    >
      {rental && (
        <div id="rental-agreement-print" className="space-y-4 text-sm">
          <div className="text-center border-b border-slate-200 pb-3">
            <h3 className="text-lg font-bold text-[#176B3A]">
              {shop.shopName}
            </h3>
            {shopAddressLine && (
              <p className="text-xs text-slate-600">{shopAddressLine}</p>
            )}
            {shop.phone && (
              <p className="text-xs text-slate-600">Phone: {shop.phone}</p>
            )}
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-700 mt-2">
              Equipment Rental Receipt &amp; Agreement
            </p>
          </div>

          <div className="grid grid-cols-2 gap-y-2 text-xs border-b border-slate-200 pb-3">
            <div>
              <span className="text-slate-500">Rental Number:</span>
              <p className="font-semibold text-slate-900">
                {rental.rentalNumber}
              </p>
            </div>
            <div className="text-right">
              <span className="text-slate-500">Issue Date:</span>
              <p className="font-semibold text-slate-900">
                {formatRentalDateIST(rental.issueDate)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Customer Name:</span>
              <p className="font-semibold text-slate-900">
                {rental.customerName}
              </p>
            </div>
            <div className="text-right">
              <span className="text-slate-500">Customer Phone:</span>
              <p className="font-semibold text-slate-900">
                {rental.customerPhone || "—"}
              </p>
            </div>
          </div>

          <div className="border border-slate-200 rounded-md overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">
                    Equipment
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    Daily Rate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {getRentalItemsList(rental).map((it, i) => (
                  <tr key={`${it.equipmentId}-ag-${i}`}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {it.equipmentSnapshot.name}
                      {it.equipmentSnapshot.code && (
                        <span className="text-slate-500 font-normal ml-1">
                          ({it.equipmentSnapshot.code})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-900">
                      {formatRentalCurrency(it.dailyRate)} / day
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                <tr>
                  <td className="px-3 py-2">Combined Daily Rate</td>
                  <td className="px-3 py-2 text-right text-[#176B3A]">
                    {formatRentalCurrency(rental.dailyRate)} / day
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {rental.status === "RETURNED" && (
            <div className="grid grid-cols-2 gap-y-1.5 text-xs bg-slate-50 rounded-md p-2.5 border border-slate-200">
              <div>
                Returned On:{" "}
                <strong>{formatRentalDateIST(rental.returnDate)}</strong>
              </div>
              <div className="text-right">
                Total:{" "}
                <strong>
                  {formatRentalCurrency(rental.totalAmount ?? 0)}
                </strong>
              </div>
              {rental.invoiceNumber && (
                <>
                  <div>
                    Invoice: <strong>{rental.invoiceNumber}</strong>
                  </div>
                  <div className="text-right">
                    Paid:{" "}
                    <strong>
                      {formatRentalCurrency(rental.invoiceTotalPaid ?? 0)}
                    </strong>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="rounded-md bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed">
            <strong>Customer Acknowledgement:</strong> I confirm receipt of all
            listed equipment in working condition. I agree to return the
            equipment in good condition and pay the daily rental charges as
            listed above until the date of return (minimum 1 day per item).
          </div>

          <div className="grid grid-cols-2 gap-6 pt-6 text-xs text-slate-600">
            <div>
              <div className="border-t border-slate-400 pt-1.5 text-center">
                Customer Signature
              </div>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-1.5 text-center">
                Shop Representative Signature
              </div>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}

