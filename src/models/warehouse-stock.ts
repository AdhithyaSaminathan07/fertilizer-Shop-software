import mongoose, { Document, Model, Schema } from "mongoose";

export interface IWarehouseStockDocument extends Document {
  locationId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  batchId: mongoose.Types.ObjectId;
  quantity: number;
  inTransitQuantity: number;
  unit: string;
  createdAt: Date;
  updatedAt: Date;
}

const WarehouseStockSchema = new Schema<IWarehouseStockDocument>(
  {
    locationId: {
      type: Schema.Types.ObjectId,
      ref: "StockLocation",
      required: true,
      index: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true,
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: "Batch",
      required: true,
      index: true,
    },
    quantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    inTransitQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    unit: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: any) => {
        ret.id = ret._id.toString();
        ret.locationId = ret.locationId?.toString();
        ret.productId = ret.productId?.toString();
        ret.batchId = ret.batchId?.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Authoritative uniqueness: one stock balance record per location + batch
WarehouseStockSchema.index({ locationId: 1, batchId: 1 }, { unique: true });
WarehouseStockSchema.index({ locationId: 1, productId: 1 });

export const WarehouseStock: Model<IWarehouseStockDocument> =
  mongoose.models.WarehouseStock ||
  mongoose.model<IWarehouseStockDocument>("WarehouseStock", WarehouseStockSchema);

