'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export interface CartItem {
  productId: string;
  variantId: string;
  slug: string;
  title: string;
  size: string;
  color: string;
  imageUrl: string;
  priceInPaise: number;
  weightGrams: number;
  quantity: number;
  maxStock: number;
}

interface CartContextValue {
  items: CartItem[];
  isDrawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  addItem: (item: Omit<CartItem, 'quantity'>, qty?: number) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  removeItem: (variantId: string) => void;
  clearCart: () => void;
  totalItems: number;
  subtotalPaise: number;
  totalWeightGrams: number;
  hydrated: boolean;
}

const STORAGE_KEY = 'kurtikatha_cart_v2';
const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isDrawerOpen, setDrawerOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setItems(
            parsed.filter(
              (entry): entry is CartItem =>
                Boolean(
                  entry &&
                    typeof entry.productId === 'string' &&
                    typeof entry.variantId === 'string' &&
                    typeof entry.priceInPaise === 'number' &&
                    typeof entry.quantity === 'number' &&
                    entry.quantity > 0
                )
            )
          );
        }
      }
    } catch {
      // Ignore corrupt local storage
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota errors
    }
  }, [items, hydrated]);

  const addItem = useCallback((item: Omit<CartItem, 'quantity'>, qty = 1) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.variantId === item.variantId);
      if (idx > -1) {
        const updated = [...prev];
        const existing = updated[idx]!;
        const nextQty = Math.min(item.maxStock, existing.quantity + qty);
        updated[idx] = { ...existing, quantity: Math.max(1, nextQty) };
        return updated;
      }
      return [...prev, { ...item, quantity: Math.min(item.maxStock, Math.max(1, qty)) }];
    });
  }, []);

  const updateQuantity = useCallback((variantId: string, quantity: number) => {
    setItems((prev) => {
      if (quantity <= 0) {
        return prev.filter((i) => i.variantId !== variantId);
      }
      return prev.map((i) =>
        i.variantId === variantId
          ? { ...i, quantity: Math.min(i.maxStock, quantity) }
          : i
      );
    });
  }, []);

  const removeItem = useCallback((variantId: string) => {
    setItems((prev) => prev.filter((i) => i.variantId !== variantId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const totalItems = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  const subtotalPaise = useMemo(
    () => items.reduce((sum, i) => sum + i.priceInPaise * i.quantity, 0),
    [items]
  );

  const totalWeightGrams = useMemo(
    () => items.reduce((sum, i) => sum + (i.weightGrams || 350) * i.quantity, 0),
    [items]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      isDrawerOpen,
      setDrawerOpen,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      totalItems,
      subtotalPaise,
      totalWeightGrams,
      hydrated,
    }),
    [
      items,
      isDrawerOpen,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      totalItems,
      subtotalPaise,
      totalWeightGrams,
      hydrated,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
