'use client';

import { createContext, useContext } from 'react';

export const DashboardCashierContext = createContext<{
  userName: string | null | undefined;
  focusMode: boolean;
  toggleFocusMode: () => void;
} | null>(null);
export const useDashboardCashier = () => useContext(DashboardCashierContext);
