export type RentalEquipmentStatus = "ACTIVE" | "INACTIVE";
export type RentalEquipmentAvailability = "AVAILABLE" | "RENTED" | "DAMAGED";
export type EquipmentRentalStatus = "ACTIVE" | "RETURNED";
export type EquipmentReturnCondition = "GOOD" | "DAMAGED";

export interface IRentalEquipment {
  id: string;
  _id?: string;
  name: string;
  code?: string;
  dailyRate: number;
  status: RentalEquipmentStatus;
  availability: RentalEquipmentAvailability;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IRentalItem {
  equipmentId: string;
  equipmentSnapshot: {
    name: string;
    code?: string;
  };
  dailyRate: number;
  returnDate?: string;
  returnCondition?: EquipmentReturnCondition;
  rentalDays?: number;
  rentalAmount?: number;
}

export interface IEquipmentRental {
  id: string;
  _id?: string;
  rentalNumber: string;
  items: IRentalItem[];
  /** Legacy/compatibility fields (populated from first item or combined daily rate) */
  equipmentId?: string;
  equipmentSnapshot?: {
    name: string;
    code?: string;
  };
  customerName: string;
  customerPhone?: string;
  issueDate: string;
  /** Combined daily rate across all items in this rental */
  dailyRate: number;
  agreementAccepted: boolean;
  status: EquipmentRentalStatus;
  returnDate?: string;
  returnCondition?: EquipmentReturnCondition;
  rentalDays?: number;
  totalAmount?: number;
  amountReceived: number;
  balanceDue: number;
  invoiceId?: string;
  invoiceNumber?: string;
  invoiceStatus?: "COMPLETED" | "CANCELLED";
  invoiceTotalAmount?: number;
  invoiceTotalPaid?: number;
  invoiceOutstanding?: number;
  notes?: string;
  issuedByName?: string;
  returnedByName?: string;
  returnedAt?: string;
  createdAt: string;
  updatedAt: string;
}
