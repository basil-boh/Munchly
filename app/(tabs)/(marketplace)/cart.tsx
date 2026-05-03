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

const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const CARD_BORDER = 'rgba(32, 26, 24, 0.14)';
const THUMB_BG = '#F3F2F0';

/** Full-bleed behind scroll — same shell as profile (`profile/index.tsx`): cream → white. */
const CART_PAGE_GRADIENT = [ui.marketHeroFrom, ui.marketLightBg, ui.marketLightBg] as const;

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
        <Ionicons name="remove" size={16} color={ui.listingAccent} />
      </Pressable>
      <Text style={styles.qtyValue}>{quantity}</Text>
      <Pressable
        onPress={onIncrease}
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        style={({ pressed }) => [styles.qtyBtn, pressed && styles.qtyBtnPressed]}>
        <Ionicons name="add" size={16} color={ui.listingAccent} />
      </Pressable>
    </View>
  );
}

function CartItemRow({
  item,
  onIncrease,
  onDecrease,
  onRemove,
  isLastInGroup,
}: {
  item: CartItem;
  onIncrease: () => void;
  onDecrease: () => void;
  onRemove: () => void;
  isLastInGroup?: boolean;
}) {
  const lineTotal = item.priceCents * item.quantity;
  return (
    <View style={[styles.itemRow, !isLastInGroup && styles.itemRowDivider]}>
      {item.imageUrl ? (
        <Image source={{ uri: item.imageUrl }} style={styles.itemThumb} contentFit="cover" />
      ) : (
        <View style={[styles.itemThumb, styles.itemThumbPlaceholder]} />
      )}
      <View style={styles.itemBody}>
        <View style={styles.itemTopLine}>
          <Text style={styles.itemTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel="Remove item"
            hitSlop={10}
            style={({ pressed }) => [styles.removeBtn, pressed && { opacity: 0.55 }]}>
            <Ionicons name="close" size={18} color={ui.textMuted} />
          </Pressable>
        </View>
        <Text style={styles.itemUnitPrice}>
          {formatSgd(item.priceCents)} each
        </Text>
        <View style={styles.itemFooter}>
          <QuantityControl
            quantity={item.quantity}
            onIncrease={onIncrease}
            onDecrease={onDecrease}
          />
          <Text style={styles.lineTotal}>{formatSgd(lineTotal)}</Text>
        </View>
      </View>
    </View>
  );
}

function CheckoutCta({
  onPress,
  itemCount,
  totalCents,
}: {
  onPress: () => void;
  itemCount: number;
  totalCents: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Checkout — ${formatSgd(totalCents)}`}
      style={({ pressed }) => [styles.ctaOuter, pressed && styles.ctaOuterPressed]}>
      <View style={styles.ctaInner}>
        <View style={styles.ctaTextBlock}>
          <Text style={styles.ctaTitle}>Checkout</Text>
          <Text style={styles.ctaCaption}>
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </Text>
        </View>
        <View style={styles.ctaTotalBlock}>
          <Text style={styles.ctaTotal}>{formatSgd(totalCents)}</Text>
          <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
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
    <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <LinearGradient
          colors={CART_PAGE_GRADIENT}
          locations={[0, 0.38, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          pointerEvents="none"
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.pageForeground}>
          <View
            style={[
              styles.heroBand,
              {
                paddingTop: insets.top + 6,
                paddingLeft: Math.max(insets.left, 8),
                paddingRight: Math.max(insets.right, 8),
              },
            ]}>
            <View style={styles.topNav}>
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
                  { zIndex: 1, fontSize: 18, letterSpacing: -0.2, fontWeight: '700' },
                ]}
                numberOfLines={1}>
                Cart{itemCount > 0 ? ` (${itemCount})` : ''}
              </Text>
              <View style={[styles.topNavSide, { zIndex: 1 }]} />
            </View>
          </View>

          <View style={styles.pageWrap}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 40) },
            ]}
            showsVerticalScrollIndicator={false}>
            {items.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyHero}>
                  <Ionicons name="cart-outline" size={40} color={ui.brandEmberRed} />
                  <Text style={styles.emptyTitle}>Your cart is empty</Text>
                  <Text style={styles.emptySub}>
                    Browse local makers and tap Add to cart on a listing you love.
                  </Text>
                </View>
                <Pressable
                  style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.85 }]}
                  onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                  accessibilityRole="button"
                  accessibilityLabel="Browse marketplace">
                  <Text style={styles.secondaryBtnText}>Browse marketplace</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {sellerGroups.map((group) => (
                  <View key={group.sellerId} style={styles.summaryCard}>
                    {hasMultipleSellers && (
                      <View style={styles.sellerHeader}>
                        <Ionicons name="storefront-outline" size={16} color={ui.listingAccent} />
                        <Text style={styles.sellerHeaderText}>
                          {group.storeName ?? group.sellerName ?? 'Seller'}
                        </Text>
                      </View>
                    )}

                    {group.items.map((item, idx) => (
                      <CartItemRow
                        key={item.listingId}
                        item={item}
                        isLastInGroup={idx === group.items.length - 1}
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

                <View style={styles.summaryBlock}>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Subtotal</Text>
                    <Text style={styles.summaryValue}>{formatSgd(totalCents)}</Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Shipping &amp; fees</Text>
                    <Text style={styles.summaryValueMuted}>Calculated at checkout</Text>
                  </View>
                  <View style={styles.summaryDivider} />
                  <View style={styles.summaryRow}>
                    <Text style={styles.totalLabel}>Total</Text>
                    <Text style={styles.totalValue}>{formatSgd(totalCents)}</Text>
                  </View>
                  {hasMultipleSellers && (
                    <View style={styles.noteBox}>
                      <Ionicons name="information-circle-outline" size={16} color={ui.brandEmberRed} />
                      <Text style={styles.noteText}>
                        Items from different sellers are processed as separate orders.
                      </Text>
                    </View>
                  )}
                </View>

                <CheckoutCta
                  onPress={goToCheckout}
                  itemCount={itemCount}
                  totalCents={totalCents}
                />
              </>
            )}
          </ScrollView>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageRoot: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  pageForeground: {
    flex: 1,
    zIndex: 1,
  },
  heroBand: {
    paddingBottom: 8,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 4,
    gap: 4,
    minHeight: 44,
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
  pageWrap: { flex: 1, backgroundColor: 'transparent' },
  scroll: { flex: 1, backgroundColor: 'transparent' },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
  },
  // ── Seller group card ──
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 16,
    borderWidth: 1,
    borderColor: CARD_BORDER,
  },
  sellerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 12,
    marginBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ui.border,
  },
  sellerHeaderText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: INK,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },

  // ── Cart item row ──
  itemRow: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'flex-start',
  },
  itemRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ui.border,
    paddingBottom: 16,
    marginBottom: 16,
  },
  itemThumb: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: THUMB_BG,
  },
  itemThumbPlaceholder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
  },
  itemBody: { flex: 1, minWidth: 0, gap: 4 },
  itemTopLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  itemTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: INK,
  },
  itemUnitPrice: { fontSize: 13, lineHeight: 18, color: BODY },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  lineTotal: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
    color: INK,
    minWidth: 64,
    textAlign: 'right',
    letterSpacing: -0.2,
  },
  removeBtn: {
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: -4,
    marginRight: -4,
  },

  // ── Quantity control ──
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
    backgroundColor: '#FFFFFF',
  },
  qtyBtn: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyBtnPressed: { backgroundColor: ui.surface2 },
  qtyValue: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: INK,
    paddingVertical: 6,
  },

  // ── Group subtotal ──
  groupSubtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.border,
  },
  groupSubtotalLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: BODY,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  groupSubtotalValue: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: INK,
  },

  // ── Order summary breakdown ──
  summaryBlock: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: CARD_BORDER,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  summaryLabel: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: BODY },
  summaryValue: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: INK },
  summaryValueMuted: { fontSize: 13, lineHeight: 20, fontWeight: '500', color: BODY },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: ui.border,
    marginVertical: 2,
  },
  totalLabel: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  totalValue: { fontSize: 22, lineHeight: 26, fontWeight: '800', color: INK, letterSpacing: -0.4 },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    backgroundColor: ui.brandPeachMist,
    borderRadius: 10,
    marginTop: 4,
  },
  noteText: { flex: 1, fontSize: 12, lineHeight: 18, color: ui.brandEmberRed, fontWeight: '600' },

  // ── Checkout CTA ──
  ctaOuter: {
    alignSelf: 'stretch',
    borderRadius: 14,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: ui.accent,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.24,
        shadowRadius: 14,
      },
      android: { elevation: 6 },
    }),
  },
  ctaOuterPressed: { opacity: 0.94, transform: [{ scale: 0.985 }] },
  ctaInner: {
    backgroundColor: ui.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 20,
    minHeight: 60,
  },
  ctaTextBlock: { flex: 1, minWidth: 0, paddingRight: 12, gap: 2 },
  ctaTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '800',
    letterSpacing: -0.2,
    color: '#FFFFFF',
  },
  ctaCaption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.82)',
  },
  ctaTotalBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ctaTotal: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },

  // ── Empty state ──
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 28,
    gap: 18,
    alignItems: 'stretch',
    width: '100%',
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 14,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  emptyHero: { alignItems: 'center', gap: 14, width: '100%' },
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
