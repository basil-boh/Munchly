import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, type ReactNode } from 'react';
import {
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
    type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useCart, type CartItem } from '@/contexts/CartContext';

const PAGE_BG = '#FFF8F6';
const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const APP_ORANGE = ui.listingStar;
const SUMMARY_BG = '#F8EBE7';
const CARD_SOFT = '#FEF1ED';
const BORDER_SOFT = 'rgba(224, 192, 181, 0.2)';

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

type SellerGroup = {
  sellerId: string;
  sellerName: string | null;
  storeName: string | null;
  items: CartItem[];
  subtotalCents: number;
};

function groupBySeller(items: CartItem[]): SellerGroup[] {
  const map = new Map<string, SellerGroup>();
  for (const item of items) {
    let group = map.get(item.sellerId);
    if (!group) {
      group = {
        sellerId: item.sellerId,
        sellerName: item.sellerName,
        storeName: item.storeName,
        items: [],
        subtotalCents: 0,
      };
      map.set(item.sellerId, group);
    }
    group.items.push(item);
    group.subtotalCents += item.priceCents * item.quantity;
  }
  return Array.from(map.values());
}

function BackButtonChrome({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
}) {
  const useNativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  if (useNativeGlass) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, styles.backGlassFallback]}>{children}</View>;
}

function QuantityControl({
  quantity,
  onIncrease,
  onDecrease,
}: {
  quantity: number;
  onIncrease: () => void;
  onDecrease: () => void;
}) {
  return (
    <View style={styles.qtyRow}>
      <Pressable
        onPress={onDecrease}
        accessibilityRole="button"
        accessibilityLabel="Decrease quantity"
        style={({ pressed }) => [styles.qtyBtn, pressed && styles.qtyBtnPressed]}>
        <Ionicons name="remove" size={16} color={ACCENT} />
      </Pressable>
      <Text style={styles.qtyValue}>{quantity}</Text>
      <Pressable
        onPress={onIncrease}
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        style={({ pressed }) => [styles.qtyBtn, pressed && styles.qtyBtnPressed]}>
        <Ionicons name="add" size={16} color={ACCENT} />
      </Pressable>
    </View>
  );
}

function CartItemRow({
  item,
  onIncrease,
  onDecrease,
  onRemove,
}: {
  item: CartItem;
  onIncrease: () => void;
  onDecrease: () => void;
  onRemove: () => void;
}) {
  const lineTotal = item.priceCents * item.quantity;
  return (
    <View style={styles.itemRow}>
      {item.imageUrl ? (
        <Image source={{ uri: item.imageUrl }} style={styles.itemThumb} contentFit="cover" />
      ) : (
        <View style={[styles.itemThumb, styles.itemThumbPlaceholder]} />
      )}
      <View style={styles.itemBody}>
        <Text style={styles.itemTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.itemUnitPrice}>
          {formatSgd(item.priceCents)} each
        </Text>
        <View style={styles.itemActions}>
          <QuantityControl
            quantity={item.quantity}
            onIncrease={onIncrease}
            onDecrease={onDecrease}
          />
          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel="Remove item"
            hitSlop={8}
            style={styles.removeBtn}>
            <Ionicons name="trash-outline" size={16} color="#B45309" />
          </Pressable>
        </View>
      </View>
      <Text style={styles.lineTotal}>{formatSgd(lineTotal)}</Text>
    </View>
  );
}

function CheckoutCta({ onPress, itemCount }: { onPress: () => void; itemCount: number }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Checkout"
      style={({ pressed }) => [styles.ctaOuter, pressed && styles.ctaOuterPressed]}>
      <View style={styles.ctaInner}>
        <View style={styles.ctaTextBlock}>
          <Text style={styles.ctaTitle}>Checkout</Text>
          <Text style={styles.ctaCaption}>
            {itemCount} {itemCount === 1 ? 'item' : 'items'} — delivery & payment next
          </Text>
        </View>
        <View style={styles.ctaIconBadge}>
          <Ionicons name="bag-check-outline" size={22} color="#FFFFFF" />
        </View>
      </View>
    </Pressable>
  );
}

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { items, updateQuantity, removeItem, itemCount, totalCents } = useCart();

  const sellerGroups = useMemo(() => groupBySeller(items), [items]);
  const hasMultipleSellers = sellerGroups.length > 1;

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  const goToCheckout = useCallback(() => {
    router.push('/checkout');
  }, [router]);

  const handleIncrease = useCallback(
    (listingId: string, currentQty: number) => {
      updateQuantity(listingId, currentQty + 1);
    },
    [updateQuantity],
  );

  const handleDecrease = useCallback(
    (listingId: string, currentQty: number) => {
      if (currentQty <= 1) {
        removeItem(listingId);
      } else {
        updateQuantity(listingId, currentQty - 1);
      }
    },
    [updateQuantity, removeItem],
  );

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <LinearGradient
        colors={MARKET_HERO_GRADIENT_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.gradientFill, { paddingTop: insets.top }]}>
        <View
          style={[
            styles.topNav,
            {
              paddingLeft: Math.max(insets.left, 8),
              paddingRight: Math.max(insets.right, 8),
            },
          ]}>
          <View style={[styles.topNavSide, { zIndex: 1 }]}>
            <BackButtonChrome style={styles.glassBackButton}>
              <Pressable
                onPress={onBackFallback}
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={12}
                style={styles.backHit}>
                <Ionicons name="chevron-back" size={26} color={ui.listingAccent} />
              </Pressable>
            </BackButtonChrome>
          </View>
          <Text
            style={[
              styles.topNavTitle,
              { zIndex: 1, fontSize: 20, letterSpacing: 0.5, fontWeight: '800' },
            ]}
            numberOfLines={1}>
            Cart{itemCount > 0 ? ` (${itemCount})` : ''}
          </Text>
          <View style={[styles.topNavSide, { zIndex: 1 }]} />
        </View>

        <View style={styles.pageWrap}>
          <LinearGradient
            colors={['rgba(254, 241, 237, 0)', 'rgba(254, 241, 237, 0.5)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.rightDecoration}
            pointerEvents="none"
          />

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 40) },
            ]}
            showsVerticalScrollIndicator={false}>
            {items.length === 0 ? (
              <>
                <View style={styles.introBlock}>
                  <Text style={styles.subtitle}>
                    Add something from the marketplace to get started.
                  </Text>
                </View>
                <View style={styles.emptyCard}>
                  <View style={styles.emptyHero}>
                    <Ionicons name="cart-outline" size={40} color={ACCENT} />
                    <Text style={styles.emptyTitle}>Your cart is empty</Text>
                    <Text style={styles.emptySub}>
                      Browse local makers and tap Add to cart on a listing you love.
                    </Text>
                  </View>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                    accessibilityRole="button"
                    accessibilityLabel="Browse marketplace">
                    <Text style={styles.secondaryBtnText}>Browse marketplace</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <View style={styles.introBlock}>
                  <Text style={styles.subtitle}>
                    Review your items, then continue to delivery and payment.
                  </Text>
                </View>

                {sellerGroups.map((group) => (
                  <View key={group.sellerId} style={styles.summaryCard}>
                    {hasMultipleSellers && (
                      <View style={styles.sellerHeader}>
                        <Ionicons name="storefront-outline" size={16} color={ACCENT} />
                        <Text style={styles.sellerHeaderText}>
                          {group.storeName ?? group.sellerName ?? 'Seller'}
                        </Text>
                      </View>
                    )}

                    {group.items.map((item) => (
                      <CartItemRow
                        key={item.listingId}
                        item={item}
                        onIncrease={() => handleIncrease(item.listingId, item.quantity)}
                        onDecrease={() => handleDecrease(item.listingId, item.quantity)}
                        onRemove={() => removeItem(item.listingId)}
                      />
                    ))}

                    {hasMultipleSellers && (
                      <View style={styles.groupSubtotalRow}>
                        <Text style={styles.groupSubtotalLabel}>Subtotal</Text>
                        <Text style={styles.groupSubtotalValue}>
                          {formatSgd(group.subtotalCents)}
                        </Text>
                      </View>
                    )}
                  </View>
                ))}

                <View style={styles.totalCard}>
                  <View style={styles.subtotalRow}>
                    <Text style={styles.subtotalLabel}>Cart total</Text>
                    <Text style={styles.subtotalValue}>{formatSgd(totalCents)}</Text>
                  </View>
                  <Text style={styles.hint}>
                    Shipping, taxes, and payment are on the next step.
                  </Text>
                  {hasMultipleSellers && (
                    <View style={styles.noteBox}>
                      <Ionicons name="information-circle-outline" size={18} color={ACCENT} />
                      <Text style={styles.noteText}>
                        Items from different sellers will be processed as separate orders.
                      </Text>
                    </View>
                  )}
                </View>

                <CheckoutCta onPress={goToCheckout} itemCount={itemCount} />
              </>
            )}
          </ScrollView>
        </View>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gradientFill: { flex: 1 },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 6,
    gap: 4,
  },
  topNavSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavTitle: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  glassBackButton: {
    width: GLASS_BACK_SIZE,
    height: GLASS_BACK_SIZE,
    borderRadius: GLASS_BACK_RADIUS,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backGlassFallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  backHit: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pageWrap: { flex: 1, backgroundColor: PAGE_BG, overflow: 'hidden' },
  rightDecoration: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 130,
    zIndex: 0,
  },
  scroll: { flex: 1, zIndex: 1 },
  scrollContent: { paddingHorizontal: 24, paddingTop: 24, gap: 24 },
  introBlock: { gap: 8 },
  subtitle: { fontSize: 16, lineHeight: 24, fontWeight: '400', color: BODY },

  // ── Seller group card ──
  summaryCard: {
    backgroundColor: SUMMARY_BG,
    borderRadius: 16,
    padding: 24,
    gap: 20,
  },
  sellerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: BORDER_SOFT,
  },
  sellerHeaderText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: INK,
  },

  // ── Cart item row ──
  itemRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  itemThumb: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: CARD_SOFT,
  },
  itemThumbPlaceholder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BORDER_SOFT,
  },
  itemBody: { flex: 1, minWidth: 0, gap: 4 },
  itemTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: INK },
  itemUnitPrice: { fontSize: 13, lineHeight: 18, color: BODY },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  lineTotal: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: ACCENT,
    marginTop: 2,
  },
  removeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FDE68A',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // ── Quantity control ──
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(169, 55, 2, 0.2)',
  },
  qtyBtn: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  qtyBtnPressed: { backgroundColor: CARD_SOFT },
  qtyValue: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: INK,
    backgroundColor: CARD_SOFT,
    paddingVertical: 6,
  },

  // ── Group subtotal ──
  groupSubtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BORDER_SOFT,
  },
  groupSubtotalLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: BODY,
  },
  groupSubtotalValue: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: INK,
  },

  // ── Cart total ──
  totalCard: {
    backgroundColor: SUMMARY_BG,
    borderRadius: 16,
    padding: 24,
    gap: 12,
  },
  subtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subtotalLabel: { fontSize: 18, lineHeight: 26, fontWeight: '700', color: INK },
  subtotalValue: { fontSize: 18, lineHeight: 26, fontWeight: '800', color: INK },
  hint: { fontSize: 14, lineHeight: 20, color: BODY },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
  },
  noteText: { flex: 1, fontSize: 12, lineHeight: 20, color: BODY },

  // ── Checkout CTA ──
  ctaOuter: {
    alignSelf: 'stretch',
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: APP_ORANGE,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.35,
        shadowRadius: 20,
      },
      android: { elevation: 8 },
    }),
  },
  ctaOuterPressed: { opacity: 0.94, transform: [{ scale: 0.985 }] },
  ctaInner: {
    backgroundColor: APP_ORANGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingLeft: 20,
    paddingRight: 14,
    minHeight: 72,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  ctaTextBlock: { flex: 1, minWidth: 0, paddingRight: 12, gap: 2 },
  ctaTitle: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: '#FFFFFF',
  },
  ctaCaption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.88)',
  },
  ctaIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Empty state ──
  emptyCard: {
    backgroundColor: SUMMARY_BG,
    borderRadius: 16,
    padding: 32,
    gap: 16,
    alignItems: 'stretch',
    width: '100%',
  },
  emptyHero: { alignItems: 'center', gap: 12, width: '100%' },
  emptyTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    color: INK,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  secondaryBtn: {
    marginTop: 4,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: ACCENT,
  },
  secondaryBtnText: { fontSize: 16, fontWeight: '700', color: ACCENT },
});
