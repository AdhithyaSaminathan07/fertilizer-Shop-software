import mongoose, { Document, Model, Schema } from "mongoose";
import { StockAdjustmentReason, StockAdjustmentType } from "@/types/inventory";

export interface IStockAdjustmentDocument extends Document {
  adjustmentNumber: string;
  date: Date;
  productId: mongoose.Types.ObjectId;
  productSnapshot: {
    name: string;
    sku: string;
    primaryUnit: string;
  };
  batchId?: mongoose.Types.ObjectId;
  batchNumber?: string;
  type: StockAdjustmentType;
  previousQuantity: number;
  adjustmentQuantity: number;
  newQuantity: number;
  reason: StockAdjustmentReason;
  explanation: string;
  enteredQuantity?: number;
  enteredUnit?: string;
  unitCost?: number;
  totalValue?: number;
  expiryDate?: Date;
  locationId?: mongoose.Types.ObjectId;
  locationName?: string;
  sourceLocationId?: mongoose.Types.ObjectId;
  destinationLocationId?: mongoose.Types.ObjectId;
  transferId?: mongoose.Types.ObjectId;
  transferNumber?: string;
  idempotencyKey?: string;
  createdById: mongoose.Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const StockAdjustmentSchema = new Schema<IStockAdjustmentDocument>(
  {
    adjustmentNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    date: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: [true, "Product is required"],
      index: true,
    },
    productSnapshot: {
      name: { type: String, required: true },
      sku: { type: String, required: true },
      primaryUnit: { type: String, required: true },
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: "Batch",
      index: true,
    },
    batchNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    type: {
      type: String,
      enum: ["INCREASE", "DECREASE"],
      required: true,
      index: true,
    },
    previousQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    adjustmentQuantity: {
      type: Number,
      required: true,
      min: 0.0001,
    },
    newQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    reason: {
      type: String,
      enum: [
        "OPENING_STOCK",
        "PHYSICAL_CORRECTION",
        "DAMAGED_GOODS",
        "EXPIRED_GOODS",
        "STOCK_LOSS",
        "DATA_CORRECTION",
        "TRANSFER_DISPATCH",
        "TRANSFER_RECEIPT",
        "TRANSFER_DISCREPANCY",
        "PURCHASE_ONLY_TO_TRACKED_STOCK_CORRECTION",
        "OTHER",
      ],
      required: true,
      index: true,
    },
    enteredQuantity: {
      type: Number,
      min: 0.0001,
    },
    enteredUnit: {
      type: String,
      trim: true,
      uppercase: true,
    },
    unitCost: {
      type: Number,
      min: 0,
    },
    totalValue: {
      type: Number,
      min: 0,
    },
    expiryDate: {
      type: Date,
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
    sourceLocationId: {
      type: Schema.Types.ObjectId,
      ref: "StockLocation",
    },
    destinationLocationId: {
      type: Schema.Types.ObjectId,
      ref: "StockLocation",
    },
    transferId: {
      type: Schema.Types.ObjectId,
      ref: "StockTransfer",
    },
    transferNumber: {
      type: String,
      trim: true,
      uppercase: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    explanation: {
      type: String,
      required: [true, "Detailed explanation is mandatory"],
      trim: true,
    },
    createdById: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    createdByName: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: any) => {
        ret.id = ret._id.toString();
        ret.productId = ret.productId?.toString();
        if (ret.batchId) ret.batchId = ret.batchId.toString();
        if (ret.locationId) ret.locationId = ret.locationId.toString();
        if (ret.sourceLocationId) ret.sourceLocationId = ret.sourceLocationId.toString();
        if (ret.destinationLocationId) ret.destinationLocationId = ret.destinationLocationId.toString();
        if (ret.transferId) ret.transferId = ret.transferId.toString();
        ret.createdById = ret.createdById?.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const StockAdjustment: Model<IStockAdjustmentDocument> =
  mongoose.models.StockAdjustment ||
  mongoose.model<IStockAdjustmentDocument>("StockAdjustment", StockAdjustmentSchema);

