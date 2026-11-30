import type { Category, PaymentMethod } from "./constants";

export type Product = {
  id: string;
  name: string;
  sku: string | null;
  category: Category;
  model: string | null;
  color: string | null;
  list_price: number;
  discount_pct: number;
  cost_price: number;
  selling_price: number;
  quantity: number;
  reorder_level: number;
  is_active: boolean;
  /** Storage key in the private product-images bucket, e.g. "<product id>/<uuid>.jpg" */
  image_path: string | null;
  created_at: string;
};

export type SaleItem = {
  id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  line_total: number;
  /** This line's share of the bill discount (line_total is already after it). */
  discount: number;
  chassis_no: string | null;
  motor_no: string | null;
  products: { name: string; sku: string | null; category: Category } | null;
};

export type Sale = {
  id: string;
  sale_date: string;
  customer_name: string | null;
  customer_phone: string | null;
  payment_method: PaymentMethod;
  note: string | null;
  /** Bill discount in Rs. (total is already after it). */
  discount: number;
  total: number;
  total_cost: number;
  created_at: string;
  sale_items: SaleItem[];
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

export type Purchase = {
  id: string;
  purchase_date: string;
  supplier: string | null;
  invoice_no: string | null;
  note: string | null;
  total_cost: number;
  created_at: string;
  purchase_items: PurchaseItem[];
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
