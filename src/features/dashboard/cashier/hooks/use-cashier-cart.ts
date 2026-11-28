import { useRef, useState } from 'react';
import type { Product } from '@/models/product';

type CartLine = {
  productId: Product['id'];
  name: Product['name'];
  unitPrice: Product['price'];
  stock: Product['stock'];
  quantity: number;
};

export function useCashierCart() {
  const [lines, setLines] = useState<CartLine[]>([]);
  // A scan can finish after another cart action, so use the latest lines for each change.
  const currentLines = useRef(lines);

  function updateLines(next: CartLine[]) {
    currentLines.current = next;
    setLines(next);
  }

  function addProduct(
    product: Pick<Product, 'id' | 'name' | 'price' | 'stock'>,
    source: 'catalog' | 'scan' = 'catalog',
  ) {
    const current = currentLines.current;
    const existing = current.find((line) => line.productId === product.id);
    if (!existing) {
      if (product.stock === 0) return false;
      updateLines([
        ...current,
        { productId: product.id, name: product.name, unitPrice: product.price, stock: product.stock, quantity: 1 },
      ]);
      return true;
    }

    // An exact scan reads fresh stock. Cached catalog data must preserve a lower known limit.
    const stock = source === 'scan' ? product.stock : Math.min(existing.stock, product.stock);
    const canAdd = existing.quantity < stock;
    if (canAdd || stock !== existing.stock) {
      const quantity = canAdd ? existing.quantity + 1 : existing.quantity;
      updateLines(current.map((line) => (line === existing ? { ...line, stock, quantity } : line)));
    }
    return canAdd;
  }

  function changeQuantity(productId: CartLine['productId'], getQuantity: (current: number) => number) {
    updateLines(
      currentLines.current.map((line) => {
        if (line.productId !== productId) return line;
        const requested = getQuantity(line.quantity);
        if (!Number.isSafeInteger(requested) || requested < 1) return line;
        // Keep reductions possible when a newer stock count is below the quantity already in the cart.
        const quantity = Math.min(requested, Math.max(line.stock, line.quantity));
        return quantity === line.quantity ? line : { ...line, quantity };
      }),
    );
  }

  function removeProduct(productId: CartLine['productId']) {
    updateLines(currentLines.current.filter((line) => line.productId !== productId));
  }

  function updatePrices(changes: { productId: string; price: number }[]) {
    const prices = new Map(changes.map(({ productId, price }) => [productId, price]));
    updateLines(
      currentLines.current.map((line) => ({ ...line, unitPrice: prices.get(line.productId) ?? line.unitPrice })),
    );
  }

  function updateStocks(changes: { productId: string; availableStock: number }[]) {
    const stocks = new Map(changes.map(({ productId, availableStock }) => [productId, availableStock]));
    updateLines(currentLines.current.map((line) => ({ ...line, stock: stocks.get(line.productId) ?? line.stock })));
  }

  const subtotalLines = lines.map((line) => ({ ...line, subtotal: line.unitPrice * line.quantity }));

  return {
    lines: subtotalLines,
    totalItems: lines.reduce((total, line) => total + line.quantity, 0),
    grandTotal: subtotalLines.reduce((total, line) => total + line.subtotal, 0),
    addProduct,
    increaseQuantity: (productId: CartLine['productId']) => changeQuantity(productId, (quantity) => quantity + 1),
    decreaseQuantity: (productId: CartLine['productId']) => changeQuantity(productId, (quantity) => quantity - 1),
    setQuantity: (productId: CartLine['productId'], quantity: number) => changeQuantity(productId, () => quantity),
    removeProduct,
    updatePrices,
    updateStocks,
    clear: () => updateLines([]),
  };
}
