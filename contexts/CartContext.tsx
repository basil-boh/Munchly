import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/lib/toast';
import type { Listing } from '@/lib/types';

const CART_STORAGE_KEY = '@munchly/cart';
const LEGACY_CART_STORAGE_KEY = '@kindra/cart';

export type CartItem = {
  listingId: string;
  quantity: number;
  title: string;
  priceCents: number;
  imageUrl: string | null;
  sellerId: string;
  sellerName: string | null;
  storeName: string | null;
  listingType: 'active' | 'preorder';
};

type CartContextType = {
  items: CartItem[];
  addItem: (listing: Listing, quantity?: number) => void;
  removeItem: (listingId: string) => void;
  updateQuantity: (listingId: string, quantity: number) => void;
  clearCart: () => void;
  clearSellerItems: (sellerId: string) => void;
  itemCount: number;
  totalCents: number;
};

const CartContext = createContext<CartContextType>({
  items: [],
  addItem: () => {},
  removeItem: () => {},
  updateQuantity: () => {},
  clearCart: () => {},
  clearSellerItems: () => {},
  itemCount: 0,
  totalCents: 0,
});

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(CART_STORAGE_KEY)
      .then((raw) =>
        raw != null
          ? raw
          : AsyncStorage.getItem(LEGACY_CART_STORAGE_KEY).then((legacy) => {
              if (legacy != null) {
                void AsyncStorage.setItem(CART_STORAGE_KEY, legacy);
                void AsyncStorage.removeItem(LEGACY_CART_STORAGE_KEY);
              }
              return legacy;
            }),
      )
      .then((raw) => {
        if (raw) {
          try {
            setItems(JSON.parse(raw));
          } catch {
            /* corrupt data — start fresh */
          }
        }
      })
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items)).catch(() => {});
  }, [items, loaded]);

  const addItem = useCallback((listing: Listing, quantity = 1) => {
    if (user?.id && listing.seller_id === user.id) {
      toast.info({ title: 'Your listing', message: 'You can’t purchase your own listing.' });
      return;
    }
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.listingId === listing.id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + quantity };
        return updated;
      }
      return [
        ...prev,
        {
          listingId: listing.id,
          quantity,
          title: listing.title,
          priceCents: listing.price_cents,
          imageUrl: (listing.image_urls?.[0] ?? listing.image_url) ?? null,
          sellerId: listing.seller_id,
          sellerName: listing.seller?.display_name ?? listing.seller?.username ?? null,
          storeName: listing.seller?.store?.name ?? null,
          listingType: listing.listing_type ?? 'active',
        },
      ];
    });
  }, [user?.id]);

  const removeItem = useCallback((listingId: string) => {
    setItems((prev) => prev.filter((i) => i.listingId !== listingId));
  }, []);

  const updateQuantity = useCallback((listingId: string, quantity: number) => {
    if (quantity < 1) return;
    setItems((prev) =>
      prev.map((i) => (i.listingId === listingId ? { ...i, quantity } : i)),
    );
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const clearSellerItems = useCallback((sellerId: string) => {
    setItems((prev) => prev.filter((i) => i.sellerId !== sellerId));
  }, []);

  const itemCount = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items],
  );

  const totalCents = useMemo(
    () => items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0),
    [items],
  );

  const value = useMemo(
    () => ({
      items,
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
      clearSellerItems,
      itemCount,
      totalCents,
    }),
    [items, addItem, removeItem, updateQuantity, clearCart, clearSellerItems, itemCount, totalCents],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  return useContext(CartContext);
}
