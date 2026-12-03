'use client';

import { createContext, useContext } from 'react';
import { useShopStore } from '@/store';
import type { Category, Shop } from '@/types';

export interface ShopData {
  currentShop: Shop | null;
  categories: Category[];
}

export const ShopContext = createContext<ShopData | null>(null);

// The shop of the current storefront page. Inside the storefront it comes from
// the page's own provider, so it is there on the first render, also on the
// server. Outside the storefront (account pages) it is the shop last visited.
export function useShop(): ShopData {
  const provided = useContext(ShopContext);
  const currentShop = useShopStore((state) => state.currentShop);
  const categories = useShopStore((state) => state.categories);
  return provided ?? { currentShop, categories };
}
