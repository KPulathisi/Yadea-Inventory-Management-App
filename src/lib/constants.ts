export const SHOP_NAME = process.env.NEXT_PUBLIC_SHOP_NAME || "Yadea Inventory";
export const TIME_ZONE = "Asia/Colombo";
export const DEFAULT_DISCOUNT_PCT = 30;

/** Private Supabase Storage bucket for product photos (see migration 20261201000000). */
export const PRODUCT_IMAGE_BUCKET = "product-images";
/** Storage keys look like "<product uuid>/<uuid>.jpg". Anything else is rejected. */
export const PRODUCT_IMAGE_KEY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;

/** Photos are streamed through the app's own signed-in route, never a public Storage URL. */
export function productImageUrl(path: string | null | undefined) {
  return path ? `/product-image/${path}` : null;
}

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
