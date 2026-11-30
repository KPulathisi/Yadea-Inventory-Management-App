export const SHOP_NAME = process.env.NEXT_PUBLIC_SHOP_NAME || "Yadea Inventory";
export const TIME_ZONE = "Asia/Colombo";
export const DEFAULT_DISCOUNT_PCT = 30;

export const CATEGORIES = [
  { value: "bike", label: "Bike" },
  { value: "spare_part", label: "Spare part" },
  { value: "accessory", label: "Accessory" },
] as const;
export type Category = (typeof CATEGORIES)[number]["value"];

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

export const INCOME_CATEGORIES = [
  "Service / repair",
  "Registration fees",
  "Commission",
  "Other income",
];

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Electricity",
  "Water",
  "Salaries",
  "Transport",
  "Telephone / internet",
  "Repairs & maintenance",
  "Marketing",
  "Bank charges",
  "Taxes",
  "Other expense",
];

export function categoryLabel(value: string) {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export function paymentLabel(value: string) {
  return PAYMENT_METHODS.find((p) => p.value === value)?.label ?? value;
}
