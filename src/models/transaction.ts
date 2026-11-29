export type Transaction = {
  id: string;
  invoiceNumber: string;
  items: TransactionItem[];
  subtotal: number;
  total: number;
  paymentMethod: 'cash' | 'qris';
  paidAmount: number;
  changeAmount: number;
  userId: string;
  userName: string;
  createdAt: string;
};

export type TransactionItem = {
  productId: string;
  productName: string;
  price: number;
  quantity: number;
  subtotal: number;
};

export const MAX_TRANSACTION_AMOUNT = 2_147_483_647;

export type CashCheckoutRequest = {
  idempotencyKey: string;
  paymentMethod: 'cash';
  paidAmount: number;
  items: { productId: string; quantity: number; expectedPrice: number }[];
};

export type CashCheckoutReceipt = Pick<
  Transaction,
  'id' | 'invoiceNumber' | 'paymentMethod' | 'total' | 'paidAmount' | 'changeAmount'
>;

export type CheckoutConflict =
  | { code: 'PRICE_CHANGED'; products: { productId: string; price: number }[] }
  | { code: 'INSUFFICIENT_STOCK'; products: { productId: string; availableStock: number }[] }
  | { code: 'PRODUCT_UNAVAILABLE'; productIds: string[] }
  | { code: 'IDEMPOTENCY_CONFLICT'; transaction: CashCheckoutReceipt };
