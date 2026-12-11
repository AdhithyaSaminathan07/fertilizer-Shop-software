import mongoose, { Document, Model, Schema } from "mongoose";
import type { StockLocationStatus, StockLocationType } from "@/types/warehouse";

export interface IStockLocationDocument extends Document {
  name: string;
  code: string;
  type: StockLocationType;
  address?: string;
  contactPerson?: string;
  contactNumber?: string;
  capacity?: number;
  capacityUnit?: string;
  notes?: string;
  status: StockLocationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const StockLocationSchema = new Schema<IStockLocationDocument>(
  {
    name: {
      type: String,
      required: [true, "Location name is required"],
      trim: true,
      maxlength: 120,
    },
    code: {
      type: String,
      required: [true, "Unique location code is required"],
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 30,
      index: true,
    },
    type: {
      type: String,
      enum: ["RETAIL", "WAREHOUSE"],
      required: true,
      default: "WAREHOUSE",
    },
    address: { type: String, trim: true, maxlength: 300 },
    contactPerson: { type: String, trim: true, maxlength: 100 },
    contactNumber: { type: String, trim: true, maxlength: 20 },
    capacity: { type: Number, min: 0 },
    capacityUnit: { type: String, trim: true, uppercase: true, maxlength: 30 },
    notes: { type: String, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ["ACTIVE", "INACTIVE"],
      default: "ACTIVE",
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

// Enforce at most one RETAIL location at the database level
StockLocationSchema.index(
  { type: 1 },
  { unique: true, partialFilterExpression: { type: "RETAIL" } }
);

export const StockLocation: Model<IStockLocationDocument> =
  mongoose.models.StockLocation ||
  mongoose.model<IStockLocationDocument>("StockLocation", StockLocationSchema);

