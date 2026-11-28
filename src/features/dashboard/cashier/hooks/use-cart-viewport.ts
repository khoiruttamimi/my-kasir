import { useLayoutEffect, useRef } from 'react';

// Leave room for the cart header, at least one row, the total, and the payment button.
const MIN_CART_HEIGHT = 300;

export function useCartViewport() {
  const cashierRef = useRef<HTMLElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const cashier = cashierRef.current;
    const toolbar = toolbarRef.current;
    const scrollport = cashier?.closest('main');
    if (!cashier || !toolbar || !scrollport) return;

    const viewport = window.visualViewport;
    const measure = () => {
      const { paddingTop, paddingBottom } = getComputedStyle(scrollport);
      const { marginBottom } = getComputedStyle(toolbar);
      const top =
        (parseFloat(paddingTop) || 0) + toolbar.getBoundingClientRect().height + (parseFloat(marginBottom) || 0);
      const scrollportTop = scrollport.getBoundingClientRect().top;
      const viewportBottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight;
      const height = Math.floor(
        Math.min(scrollport.clientHeight, viewportBottom - scrollportTop) - top - (parseFloat(paddingBottom) || 0),
      );

      cashier.style.setProperty('--cashier-cart-top', `${top}px`);
      if (height >= MIN_CART_HEIGHT) cashier.style.setProperty('--cashier-panel-height', `${height}px`);
      else cashier.style.removeProperty('--cashier-panel-height');
    };

    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(scrollport);
    observer?.observe(toolbar);
    window.addEventListener('resize', measure);
    viewport?.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      viewport?.removeEventListener('resize', measure);
    };
  }, []);

  return { cashierRef, toolbarRef };
}
