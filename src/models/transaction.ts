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

export type CheckoutRequest = {
  idempotencyKey: string;
  items: { productId: string; quantity: number; expectedPrice: number }[];
} & ({ paymentMethod: 'cash'; paidAmount: number } | { paymentMethod: 'qris'; paidAmount?: never });

export type CheckoutReceipt = Pick<
  Transaction,
  'id' | 'invoiceNumber' | 'paymentMethod' | 'total' | 'paidAmount' | 'changeAmount'
>;

export type CheckoutConflict =
  | { code: 'PRICE_CHANGED'; products: { productId: string; price: number }[] }
  | { code: 'INSUFFICIENT_STOCK'; products: { productId: string; availableStock: number }[] }
  | { code: 'PRODUCT_UNAVAILABLE'; productIds: string[] }
  | { code: 'IDEMPOTENCY_CONFLICT'; transaction: CheckoutReceipt };
