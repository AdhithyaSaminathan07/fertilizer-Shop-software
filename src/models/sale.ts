import mongoose, { Document, Model, Schema } from "mongoose";
import {
  SalePaymentMethod,
  SaleStatus,
  DiscountType,
  SaleInvoiceType,
  SaleItemType,
} from "@/types/sale";

export interface ISaleDocument extends Document {
  invoiceNumber: string;
  invoiceDate: Date;
  invoiceType?: SaleInvoiceType;
  rentalId?: mongoose.Types.ObjectId;
  rentalNumber?: string;
  locationId?: mongoose.Types.ObjectId;
  locationName?: string;
  customerId?: mongoose.Types.ObjectId;
  customerSnapshot?: {
    name: string;
    phone?: string;
    village?: string;
    address?: string;
    gstin?: string;
  };
  isWalkIn: boolean;
  items: Array<{
    itemType?: SaleItemType;
    productId?: mongoose.Types.ObjectId;
    productSnapshot: {
      name: string;
      sku: string;
      brand?: string;
      primaryUnit: string;
    };
    batchId?: mongoose.Types.ObjectId;
    batchNumber?: string;
    expiryDate?: Date;
    rentalDetails?: {
      equipmentId?: mongoose.Types.ObjectId;
      rentalDays: number;
      dailyRate: number;
      returnDate?: Date;
      returnCondition?: "GOOD" | "DAMAGED";
    };
    quantity: number;
    primaryQuantityDeducted?: number;
    unit: string;
    unitSellingPrice: number;
    discountType: DiscountType;
    discountValue: number;
    discountAmount: number;
    gstRate: number;
    taxableAmount: number;
    gstAmount: number;
    total: number;
  }>;
  subtotal: number;
  totalDiscount: number;
  taxableAmount: number;
  totalGst: number;
  invoiceDiscount: number;
  roundOff: number;
  grandTotal: number;
  payment: {
    method: SalePaymentMethod;
    cashAmount: number;
    upiAmount: number;
    upiReference?: string;
    creditAmount: number;
    advanceApplied: number;
    totalPaid: number;
  };
  advanceSources?: Array<{
    paymentId: mongoose.Types.ObjectId;
    paymentNumber: string;
    amountUsed: number;
  }>;
  outstandingAmount: number;
  repaidAmount: number;
  status: SaleStatus;
  notes?: string;
  cancelledAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancellationReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SaleItemSchema = new Schema(
  {
    itemType: {
      type: String,
      enum: ["PRODUCT", "RENTAL_SERVICE"],
      default: "PRODUCT",
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
    },
    productSnapshot: {
      name: { type: String, required: true },
      sku: { type: String, required: true },
      brand: { type: String },
      primaryUnit: { type: String, required: true },
    },
    rentalDetails: {
      type: {
        equipmentId: { type: Schema.Types.ObjectId, ref: "RentalEquipment" },
        rentalDays: { type: Number, min: 1 },
        dailyRate: { type: Number, min: 0 },
        returnDate: { type: Date },
        returnCondition: { type: String, enum: ["GOOD", "DAMAGED"] },
      },
      default: undefined,
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: "Batch",
    },
    batchNumber: {
      type: String,
    },
    expiryDate: {
      type: Date,
    },
    batchAllocations: {
      type: [
        {
          batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true },
          batchNumber: { type: String },
          quantity: { type: Number, required: true, min: 0.001 },
        },
      ],
      default: undefined,
    },
    quantity: {
      type: Number,
      required: true,
      min: [0.001, "Quantity must be greater than zero"],
    },
    primaryQuantityDeducted: {
      type: Number,
      min: [0.001, "Primary quantity must be greater than zero"],
    },
    unit: {
      type: String,
      required: true,
    },
    unitSellingPrice: {
      type: Number,
      required: true,
      min: [0, "Selling price cannot be negative"],
    },
    discountType: {
      type: String,
      enum: ["PERCENT", "FIXED"],
      default: "FIXED",
    },
    discountValue: {
      type: Number,
      default: 0,
      min: [0, "Discount value cannot be negative"],
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: [0, "Discount amount cannot be negative"],
    },
    gstRate: {
      type: Number,
      default: 0,
      min: [0, "GST rate cannot be negative"],
    },
    taxableAmount: {
      type: Number,
      required: true,
    },
    gstAmount: {
      type: Number,
      required: true,
      default: 0,
    },
    total: {
      type: Number,
      required: true,
    },
  },
  { _id: false }
);

const SalePaymentSchema = new Schema(
  {
    method: {
      type: String,
      enum: ["CASH", "UPI", "CREDIT", "SPLIT", "ADVANCE"],
      required: true,
      index: true,
    },
    cashAmount: {
      type: Number,
      default: 0,
      min: [0, "Cash amount cannot be negative"],
    },
    upiAmount: {
      type: Number,
      default: 0,
      min: [0, "UPI amount cannot be negative"],
    },
    upiReference: {
      type: String,
      trim: true,
    },
    creditAmount: {
      type: Number,
      default: 0,
      min: [0, "Credit amount cannot be negative"],
    },
    advanceApplied: {
      type: Number,
      default: 0,
      min: [0, "Advance applied cannot be negative"],
    },
    totalPaid: {
      type: Number,
      default: 0,
      min: [0, "Total paid cannot be negative"],
    },
  },
  { _id: false }
);

const SaleSchema = new Schema<ISaleDocument>(
  {
    invoiceNumber: {
      type: String,
      required: [true, "Invoice number is required"],
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    invoiceDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    invoiceType: {
      type: String,
      enum: ["PRODUCT", "EQUIPMENT_RENTAL"],
      default: "PRODUCT",
      index: true,
    },
    rentalId: {
      type: Schema.Types.ObjectId,
      ref: "EquipmentRental",
      index: true,
    },
    rentalNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    locationId: {
      type: Schema.Types.ObjectId,
      ref: "StockLocation",
      index: true,
    },
    locationName: {
      type: String,
      trim: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      index: true,
    },
    customerSnapshot: {
      name: { type: String, required: true },
      phone: { type: String },
      village: { type: String },
      address: { type: String },
      gstin: { type: String },
    },
    isWalkIn: {
      type: Boolean,
      default: false,
      index: true,
    },
    items: {
      type: [SaleItemSchema],
      required: [true, "Sale must contain at least one item"],
      validate: {
        validator: (v: any[]) => Array.isArray(v) && v.length > 0,
        message: "Invoice must have at least one product item",
      },
    },
    subtotal: {
      type: Number,
      required: true,
    },
    totalDiscount: {
      type: Number,
      default: 0,
    },
    taxableAmount: {
      type: Number,
      required: true,
    },
    totalGst: {
      type: Number,
      default: 0,
    },
    invoiceDiscount: {
      type: Number,
      default: 0,
    },
    roundOff: {
      type: Number,
      default: 0,
    },
    grandTotal: {
      type: Number,
      required: true,
      index: true,
    },
    payment: {
      type: SalePaymentSchema,
      required: true,
    },
    advanceSources: {
      type: [
        {
          paymentId: {
            type: Schema.Types.ObjectId,
            ref: "CustomerPayment",
            required: true,
          },
          paymentNumber: { type: String, required: true, trim: true },
          amountUsed: { type: Number, required: true, min: 0.01 },
        },
      ],
      default: [],
    },
    outstandingAmount: {
      type: Number,
      default: 0,
      min: [0, "Outstanding amount cannot be negative"],
      index: true,
    },
    repaidAmount: {
      type: Number,
      default: 0,
      min: [0, "Repaid amount cannot be negative"],
    },
    status: {
      type: String,
      enum: ["COMPLETED", "CANCELLED"],
      default: "COMPLETED",
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, "Notes cannot exceed 1000 characters"],
    },
    cancelledAt: {
      type: Date,
    },
    cancelledBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    cancellationReason: {
      type: String,
      trim: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: any) => {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Compound indexes for searching and filtering
SaleSchema.index({ invoiceDate: -1, status: 1 });
SaleSchema.index({ customerId: 1, invoiceDate: -1 });

export const Sale: Model<ISaleDocument> =
  mongoose.models.Sale || mongoose.model<ISaleDocument>("Sale", SaleSchema);

