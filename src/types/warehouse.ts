export type StockLocationType = "RETAIL" | "WAREHOUSE";
export type StockLocationStatus = "ACTIVE" | "INACTIVE";

export interface IStockLocation {
  _id: string;
  id?: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface IWarehouseStock {
  _id: string;
  id?: string;
  locationId: string;
  productId: string;
  batchId: string;
  quantity: number;
  inTransitQuantity: number;
  unit: string;
  createdAt: string;
  updatedAt: string;
}

export type StockTransferStatus =
  | "DRAFT"
  | "APPROVED"
  | "DISPATCHED"
  | "PARTIALLY_RECEIVED"
  | "RECEIVED"
  | "CANCELLED";

export type TransferDiscrepancyType = "NONE" | "SHORTAGE" | "EXCESS" | "DAMAGED";

export interface IStockTransferItem {
  productId: string;
  productSnapshot: {
    name: string;
    sku: string;
    primaryUnit: string;
  };
  batchId: string;
  batchNumber: string;
  unit: string;
  unitCost: number;
  expiryDate?: string;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  discrepancyQty: number;
  discrepancyType: TransferDiscrepancyType;
  discrepancyResolved: boolean;
  discrepancyNotes?: string;
}

export interface IStockTransferAuditEntry {
  action: string;
  actorId: string;
  actorName: string;
  timestamp: string;
  notes?: string;
}

export interface IStockTransfer {
  _id: string;
  id?: string;
  transferNumber: string;
  sourceLocationId: string;
  sourceLocationSnapshot: {
    name: string;
    code: string;
    type: StockLocationType;
  };
  destinationLocationId: string;
  destinationLocationSnapshot: {
    name: string;
    code: string;
    type: StockLocationType;
  };
  transferDate: string;
  status: StockTransferStatus;
  items: IStockTransferItem[];
  notes?: string;
  createdById: string;
  createdByName: string;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  dispatchedById?: string;
  dispatchedByName?: string;
  dispatchedAt?: string;
  receivedById?: string;
  receivedByName?: string;
  receivedAt?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancelledAt?: string;
  cancelReason?: string;
  auditHistory: IStockTransferAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

