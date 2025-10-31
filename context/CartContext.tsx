'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from "react";
import { useDiscount } from "@/context/DiscountContext";

const normalizeCartItem = (it: any): CartItem => ({
  id: Number(it?.id),
  name: String(it?.name ?? ""),
  price: Number(it?.price ?? 0),
  image: String(it?.image ?? ""),
  size: it?.size,
  postponed: Boolean(it?.postponed) || false,
  quantity: Number(it?.quantity ?? 1),
});

interface CartItem {
  id: number;
  name: string;
  price: number;
  image: string;
  size?: string | number;
  postponed?: boolean;
  quantity?: number;

  finalPrice?: number;
  priceAfterDiscount?: number;
  discountPrice?: number;
  salePrice?: number;
  origPrice?: number;
  originalPrice?: number;
  basePrice?: number;
  oldPrice?: number;
  discountPercent?: number;
  discount?: number;
  images?: string[];
}

interface CartContextType {
  cartItems: CartItem[];
  addToCart: (item: CartItem) => void;
  removeFromCart: (index: number) => void;
  discount: number;
  applyDiscount: (percent: number) => void;
  resetDiscount: () => void;
  togglePostponed: (id: number) => void;
  getActiveTotalAmount: () => number;
  getActiveItems: () => CartItem[];
  setCartItems: React.Dispatch<React.SetStateAction<CartItem[]>>;
  getActiveCount: () => number;
  postponedItems: number[];
  setPostponedItems: React.Dispatch<React.SetStateAction<number[]>>;
  updateQuantity: (id: number, size?: string | number, qty?: number) => void;
  clearCart: () => void;
  discountedTotal: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [postponedItems, setPostponedItems] = useState<number[]>([]);

  const discountCtx = useDiscount();
  const externalDiscount = discountCtx?.discount ?? 0;
  const externalApply = discountCtx?.applyDiscount;
  const externalReset = discountCtx?.resetDiscount;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = localStorage.getItem("cart");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setCartItems(parsed.map(normalizeCartItem));
      }
    } catch {
      // ignore malformed storage
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("postponedItems", JSON.stringify(postponedItems));
  }, [postponedItems]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("postponedItems");
      if (stored) {
        setPostponedItems(JSON.parse(stored));
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("cart", JSON.stringify(cartItems));
    }
  }, [cartItems]);


  const addToCart = (item: CartItem) => {
    setCartItems((prev) => {
      const idx = prev.findIndex(
        (ci) => ci.id === item.id && String(ci.size ?? "") === String(item.size ?? "")
      );
      if (idx >= 0) {
        const next = [...prev];
        const existing = next[idx];
        next[idx] = {
          ...existing,
          postponed: false,
          quantity: (existing.quantity ?? 1) + (item.quantity ?? 1) || 1,
        };
        return next;
      }
      return [...prev, { ...item, postponed: false, quantity: item.quantity ?? 1 }];
    });
  };

  const removeFromCart = (index: number) => {
    setCartItems((prev) => prev.filter((_, i) => i !== index));
  };

  const updateQuantity = (id: number, size?: string | number, qty?: number) => {
    setCartItems((prev) =>
      prev.map((it) => {
        const same = it.id === id && String(it.size ?? "") === String(size ?? "");
        if (!same) return it;
        const nextQty = Math.max(1, Number(qty ?? it.quantity ?? 1));
        return { ...it, quantity: nextQty };
      })
    );
  };

  const applyDiscount = (percent: number) => {
    // delegate to global discount context if present
    try {
      externalApply?.(percent);
    } catch (e) {
      // ignore if external apply not available
    }
    // keep localStorage in sync for other parts of the app
    if (typeof window !== 'undefined') localStorage.setItem('discount', percent.toString());
  };

  const resetDiscount = () => {
    try {
      externalReset?.();
    } catch (e) {}
    if (typeof window !== 'undefined') {
      localStorage.removeItem('discount');
      localStorage.removeItem('promoCode');
    }
  };

  const clearCart = () => {
    setCartItems([]);
    if (typeof window !== "undefined") {
      localStorage.removeItem("cart");
    }
  };

  const togglePostponed = (id: number) => {
    setPostponedItems((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const getActiveItems = () => {
    return cartItems.filter((item) => !postponedItems.includes(item.id));
  };

  const getUnitPrice = (it: any) => {
    const n = (v: any) => {
      const numVal = Number(v);
      return Number.isFinite(numVal) ? numVal : NaN;
    };

    const final = n(it?.finalPrice ?? it?.priceAfterDiscount ?? it?.discountPrice ?? it?.salePrice ?? it?.price);
    if (Number.isFinite(final)) return final;

    const orig = n(it?.origPrice ?? it?.originalPrice ?? it?.basePrice ?? it?.oldPrice);
    const perc = n(it?.discountPercent ?? it?.discount);
    if (Number.isFinite(orig) && Number.isFinite(perc) && perc > 0) {
      return Math.round((orig * (100 - perc)) / 100);
    }

    const raw = n(it?.price);
    if (Number.isFinite(raw)) return raw;
    if (Number.isFinite(orig)) return orig;
    return 0;
  };

  const getActiveTotalAmount = () => {
    const subtotal = cartItems
      .filter((item) => !postponedItems.includes(item.id))
      .reduce((sum, item) => {
        const unit = getUnitPrice(item);
        const qty = Number(item.quantity ?? 1);
        return sum + unit * qty;
      }, 0);

    const discountValue = externalDiscount ?? 0;
    const discounted = discountValue > 0 ? subtotal * (1 - discountValue / 100) : subtotal;
    return Math.max(0, +discounted.toFixed(2));
  };

  const getActiveCount = () => {
    return cartItems
      .filter((item) => !postponedItems.includes(item.id))
      .reduce((n, item) => n + (item.quantity ?? 1), 0);
  };

  const discountedTotal = getActiveTotalAmount();

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        removeFromCart,
        discount: externalDiscount,
        applyDiscount,
        resetDiscount,
        togglePostponed,
        getActiveTotalAmount,
        setCartItems,
        getActiveItems,
        getActiveCount,
        postponedItems,
        setPostponedItems,
        updateQuantity,
        clearCart,
        discountedTotal,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

const useCart = (): CartContextType => {
  const context = useContext(CartContext);
  if (!context)
    throw new Error("useCart must be used within CartProvider");
  return context;
};

export { useCart };