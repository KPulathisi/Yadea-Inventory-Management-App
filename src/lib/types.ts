import type { Category, PaymentMethod, PaymentPart, ServiceCode } from "./constants";

export type Product = {
  id: string;
  name: string;
  /** Part number / SKU */
  sku: string | null;
  category: Category;
  /** MRP at the last purchase (the default for the next purchase). */
  list_price: number;
  /** Supplier discount at the last purchase. */
  discount_pct: number;
  /** Weighted average buying cost, maintained by purchases. */
  cost_price: number;
  /** What customers pay for the part on a job (editable per job). */
  selling_price: number;
  quantity: number;
  reorder_level: number;
  is_active: boolean;
  /** Storage key in the private product-images bucket, e.g. "<product id>/<uuid>.jpg" */
  image_path: string | null;
  created_at: string;
};

export type ServiceType = {
  code: ServiceCode;
  name: string;
  price: number;
  sort: number;
};

export type BikeModel = { id: string; name: string };

export type ShopSettings = {
  purchaseDiscountPct: number;
  /** Money in hand at the start of `openingBalanceDate`. */
  openingBalance: number;
  /** Day the opening balance applies from; null until it is set in Settings. */
  openingBalanceDate: string | null;
  services: ServiceType[];
  bikeModels: BikeModel[];
};

export type JobPart = {
  id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  /** Buying cost per unit, snapshotted when the job is completed (0 while open). */
  unit_cost: number;
  line_total: number;
  /** Given free under warranty: the customer pays nothing, the cost is ours. */
  is_warranty: boolean;
  products: Pick<Product, "name" | "sku" | "category" | "image_path" | "quantity" | "selling_price"> | null;
};

export type JobStatus = "open" | "completed";

export type Job = {
  id: string;
  job_no: number;
  job_date: string;
  status: JobStatus;
  completed_date: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  vehicle_no: string | null;
  bike_model: string | null;
  mileage: number | null;
  service_code: ServiceCode | null;
  service_fee: number;
  repair_description: string | null;
  repair_fee: number;
  discount: number;
  parts_total: number;
  parts_cost: number;
  warranty_cost: number;
  total: number;
  advance: number;
  advance_method: PaymentMethod | null;
  /** Set when the advance was paid with more than one method. */
  advance_split: PaymentPart[] | null;
  advance_date: string | null;
  payment_method: PaymentMethod;
  /** Set when the balance was paid with more than one method. */
  payment_split: PaymentPart[] | null;
  note: string | null;
  created_at: string;
  job_parts: JobPart[];
};

export type PurchaseItem = {
  id: string;
  product_id: string;
  quantity: number;
  list_price: number;
  discount_pct: number;
  unit_cost: number;
  line_total: number;
  products: { name: string; sku: string | null; category: Category } | null;
};

/** Money paid to a supplier for a purchase. A purchase can be paid in parts. */
export type PurchasePayment = {
  id: string;
  pay_date: string;
  amount: number;
  method: PaymentMethod;
  /** Set when the payment was made with more than one method. */
  split: PaymentPart[] | null;
  note: string | null;
  created_at: string;
};

/** "received": the stock is in. "ordered": an advance may be paid, the stock is not here yet. */
export type PurchaseStatus = "ordered" | "received";

export type Purchase = {
  id: string;
  /** The day the purchase was made (or ordered, for an advance). */
  purchase_date: string;
  status: PurchaseStatus;
  /** The day the stock came in; null while ordered. */
  received_date: string | null;
  supplier: string | null;
  invoice_no: string | null;
  note: string | null;
  total_cost: number;
  created_at: string;
  purchase_items: PurchaseItem[];
  purchase_payments: PurchasePayment[];
};

export type Transaction = {
  id: string;
  txn_date: string;
  type: "income" | "expense";
  category: string;
  amount: number;
  payment_method: PaymentMethod;
  description: string | null;
  created_at: string;
};

export type ActionResult = { ok: true; id?: string; warning?: string } | { ok: false; error: string };

export type BankDeposit = {
  id: string;
  deposit_date: string;
  /** HH:MM:SS */
  deposit_time: string;
  amount: number;
  note: string | null;
  created_at: string;
};
