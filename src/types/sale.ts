export type SalePaymentMethod = "CASH" | "UPI" | "CREDIT" | "SPLIT" | "ADVANCE";
export type SaleStatus = "COMPLETED" | "CANCELLED";
export type DiscountType = "PERCENT" | "FIXED";
export type SaleInvoiceType = "PRODUCT" | "EQUIPMENT_RENTAL";
export type SaleItemType = "PRODUCT" | "RENTAL_SERVICE";

export interface ISaleRentalDetails {
  equipmentId?: string;
  rentalDays: number;
  dailyRate: number;
  returnDate?: string | Date;
  returnCondition?: "GOOD" | "DAMAGED";
}

export interface ISaleItemSnapshot {
  name: string;
  sku: string;
  brand?: string;
  primaryUnit: string;
}

export interface ISaleItem {
  itemType?: SaleItemType;
  productId?: string;
  productSnapshot: ISaleItemSnapshot;
  batchId?: string;
  batchNumber?: string;
  expiryDate?: string | Date;
  rentalDetails?: ISaleRentalDetails;
  quantity: number;
  unit: string;
  unitSellingPrice: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  gstRate: number;
  taxableAmount: number;
  gstAmount: number;
  total: number;
}

export interface ISaleCustomerSnapshot {
  name: string;
  phone?: string;
  village?: string;
  address?: string;
  gstin?: string;
}

export interface ISalePayment {
  method: SalePaymentMethod;
  cashAmount: number;
  upiAmount: number;
  upiReference?: string;
  creditAmount: number;
  advanceApplied?: number;
  totalPaid: number;
}

export interface ISale {
  _id: string;
  invoiceNumber: string;
  invoiceDate: string | Date;
  invoiceType?: SaleInvoiceType;
  rentalId?: string;
  rentalNumber?: string;
  customerId?: string;
  customerSnapshot?: ISaleCustomerSnapshot;
  isWalkIn: boolean;
  items: ISaleItem[];
  subtotal: number;
  totalDiscount: number;
  taxableAmount: number;
  totalGst: number;
  invoiceDiscount: number;
  roundOff: number;
  grandTotal: number;
  payment: ISalePayment;
  outstandingAmount?: number;
  repaidAmount?: number;
  status: SaleStatus;
  notes?: string;
  cancelledAt?: string | Date;
  cancelledBy?: string;
  cancellationReason?: string;
  createdBy: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface ISaleCreateItemInput {
  itemType?: SaleItemType;
  productId?: string;
  name?: string;
  sku?: string;
  batchId?: string;
  rentalDetails?: ISaleRentalDetails;
  quantity: number;
  unit?: string;
  unitSellingPrice: number;
  discountType?: DiscountType;
  discountValue?: number;
  gstRate?: number;
}

export interface ISaleCreateInput {
  invoiceType?: SaleInvoiceType;
  rentalId?: string;
  applyAdvance?: boolean;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerVillage?: string;
  isWalkIn?: boolean;
  items: ISaleCreateItemInput[];
  invoiceDiscount?: number;
  roundOff?: number;
  payment: {
    method: SalePaymentMethod;
    cashAmount?: number;
    upiAmount?: number;
    upiReference?: string;
    creditAmount?: number;
  };
  notes?: string;
}

export interface ISalesFilterParams {
  search?: string;
  customerId?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  status?: string;
  productOnly?: boolean;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

export interface ISalesDashboardKPIs {
  todaySalesCount: number;
  todaySalesAmount: number;
  todayCashAmount: number;
  todayUpiAmount: number;
  todayCreditAmount: number;
  totalOutstandingCredit: number;
}

