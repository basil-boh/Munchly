import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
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

const BG = '#FAF9F8';
const HISTORY_BG = '#FCF9F8';
const INK = '#303333';
const MUTED = '#5D605F';
const BORDER = '#EEEEED';
const CARD = '#FFFFFF';
const BENTO_BG = '#FEF1ED';
const BENTO_BORDER = 'rgba(224, 192, 181, 0.15)';
const METRIC_LABEL = '#58423A';
const METRIC_INK = '#201A18';
const METRIC_ACCENT = '#A93702';
/** Primary buttons (CTAs). */
const BUTTON = '#F26B38';

const HIST_INK = '#201A18';
const HIST_BODY = '#58423A';
const HIST_BODY_MUTED = 'rgba(88, 66, 58, 0.6)';
const HIST_BODY_FAINT = 'rgba(88, 66, 58, 0.4)';
const HIST_ACCENT = '#A93702';
const HIST_BORDER_SOFT = 'rgba(224, 192, 181, 0.15)';
const HIST_BORDER_ROW = 'rgba(224, 192, 181, 0.1)';
const HIST_FILTER_BG = '#F8EBE7';
const HIST_GREEN_BADGE_BG = '#DCFCE7';
const HIST_GREEN_BADGE_TEXT = '#15803D';
const HIST_RED_BADGE_BG = '#FFDAD6';
const HIST_RED_BADGE_TEXT = '#BA1A1A';
const HIST_TOP_PILL_BG = '#DDE1D5';
const HIST_TOP_PILL_TEXT = '#5F645A';

/** Revenue card fill (solid via gradient). */
const REVENUE_GRADIENT = ['#F26B38', '#F26B38'] as const;

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const ORDER_TABS = [
  { key: 'active' as const, label: 'Active' },
  { key: 'ready' as const, label: 'Ready' },
  { key: 'history' as const, label: 'History' },
];

const HIST_AVATAR_URIS = {
  eleanor:
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=128&h=128&fit=crop&crop=face',
  julian:
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=128&h=128&fit=crop&crop=face',
  sourdough:
    'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?w=128&h=128&fit=crop',
};

type OrderTab = (typeof ORDER_TABS)[number]['key'];

function OrdersFilterChip({
  active,
  label,
  onPress,
  accessibilityLabel,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const useGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const inner = (
    <Pressable
      onPress={onPress}
      style={styles.filterChipPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}>
      <Text
        style={[styles.filterChipLabel, active ? styles.filterChipLabelActive : styles.filterChipLabelIdle]}
        numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  if (useGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme="light"
        tintColor={active ? ui.accent : '#ffffff'}
        style={styles.filterChipGlass}>
        {inner}
      </GlassView>
    );
  }

  return (
    <View style={[styles.filterChipFallback, active && styles.filterChipFallbackActive]}>{inner}</View>
  );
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

export default function ManageOrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [orderTab, setOrderTab] = useState<OrderTab>('ready');

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/sell/seller-dashboard');
  }, [router]);

  const scrollBg = orderTab === 'history' ? HISTORY_BG : BG;
  const contentGap = orderTab === 'history' ? 32 : 20;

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
              {
                zIndex: 1,
                fontSize: 18,
                letterSpacing: 0.35,
                fontWeight: '800',
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}>
            Manage Orders
          </Text>
          <View style={[styles.topNavSide, { zIndex: 1 }]} />
        </View>

        <ScrollView
          style={[styles.scrollOnGradient, { backgroundColor: scrollBg }]}
          contentContainerStyle={[
            orderTab === 'history' ? styles.scrollContentHistory : styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 28), gap: contentGap },
          ]}
          showsVerticalScrollIndicator={false}>
          <View style={styles.segmentRow}>
            {ORDER_TABS.map(({ key, label }) => (
              <OrdersFilterChip
                key={key}
                active={orderTab === key}
                label={label}
                onPress={() => setOrderTab(key)}
                accessibilityLabel={`Orders: ${label}`}
              />
            ))}
          </View>

          {orderTab === 'active' ? (
            <View style={styles.activePlaceholder}>
              <Ionicons name="flame-outline" size={40} color={METRIC_ACCENT} />
              <Text style={styles.activePlaceholderTitle}>In preparation</Text>
              <Text style={styles.activePlaceholderBody}>
                Orders being cooked or packed will show here.
              </Text>
            </View>
          ) : null}

          {orderTab === 'ready' ? (
            <>
              <View style={styles.metricsBento}>
                <View style={styles.metricTile}>
                  <View style={styles.metricLabelBlock}>
                    <Text style={styles.metricLabelText}>Waiting Pickup</Text>
                  </View>
                  <View style={styles.metricValueRow}>
                    <Text style={styles.metricValueNum}>12</Text>
                    <Ionicons name="trending-up" size={14} color={METRIC_ACCENT} />
                  </View>
                </View>
                <View style={styles.metricTile}>
                  <View style={styles.metricLabelBlock}>
                    <Text style={styles.metricLabelTextWide}>Awaiting Courier</Text>
                  </View>
                  <View style={styles.metricValueRow}>
                    <Text style={styles.metricValueNum}>04</Text>
                    <Ionicons name="caret-up" size={14} color={METRIC_ACCENT} />
                  </View>
                </View>
              </View>

              <Text style={styles.sectionHeading}>Waiting Pickup</Text>

              <View style={styles.orderCard}>
                <View style={[styles.orderTopRow, styles.orderTopRowTimeOnly]}>
                  <View style={styles.timeBadge}>
                    <Text style={styles.timeBadgeText}>08</Text>
                  </View>
                </View>
                <Text style={styles.customerName}>Sarah L.</Text>
                <Text style={styles.statusLine}>Waiting for Pickup</Text>
                <Text style={styles.orderId}>Order #8824</Text>

                <View style={styles.lineItems}>
                  <View style={styles.lineItem}>
                    <Text style={styles.lineQty}>2× Pandan Kuih Lapis</Text>
                    <Text style={styles.lineDesc}>Authentic Southeast Asian layers</Text>
                  </View>
                  <View style={styles.lineItem}>
                    <Text style={styles.lineQty}>1× Jar of Sambal</Text>
                    <Text style={styles.lineDesc}>Hand-ground house special</Text>
                  </View>
                </View>

                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Total Amount</Text>
                  <Text style={styles.totalValue}>$36.00</Text>
                </View>

                <Pressable style={styles.primaryBtn} accessibilityRole="button">
                  <Text style={styles.primaryBtnText}>Mark as Picked Up</Text>
                </Pressable>
              </View>

              <View style={styles.orderCard}>
                <View style={styles.orderRowHeader}>
                  <View style={styles.avatarSm}>
                    <Text style={styles.avatarSmText}>MC</Text>
                  </View>
                  <View style={styles.orderHeaderText}>
                    <Text style={styles.customerNameFlat}>Marcus Chen</Text>
                  </View>
                </View>
                <Text style={styles.statusLine}>Awaiting Courier</Text>
                <Text style={styles.orderId}>Order #8821</Text>

                <View style={styles.lineItems}>
                  <View style={styles.lineItem}>
                    <Text style={styles.lineQty}>1× Sourdough Bread</Text>
                    <Text style={styles.lineDesc}>Natural 24h cold fermentation</Text>
                  </View>
                </View>

                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Total Amount</Text>
                  <Text style={styles.totalValue}>$15.00</Text>
                </View>

                <Pressable style={styles.primaryBtn} accessibilityRole="button">
                  <Text style={styles.primaryBtnText}>Mark as Handed Over</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          {orderTab === 'history' ? (
            <>
              <View style={styles.histBentoWrap}>
                <View style={styles.histLifetimeCard}>
                  <View style={styles.histLifetimeTop}>
                    <Text style={styles.histLifetimeLabel}>Lifetime Performance</Text>
                    <View style={styles.histOrdersHeroRow}>
                      <Text style={styles.histOrdersHeroNum}>142</Text>
                      <Text style={styles.histOrdersHeroWord}>orders</Text>
                    </View>
                  </View>
                  <View style={styles.histLifetimeFooter}>
                    <View style={styles.histTopSellerPill}>
                      <Ionicons name="trending-up" size={10} color={HIST_INK} />
                      <Text style={styles.histTopSellerText}>Top 5% Seller</Text>
                    </View>
                    <Text style={styles.histVsMonth}>vs last month</Text>
                  </View>
                </View>

                <LinearGradient
                  colors={REVENUE_GRADIENT}
                  start={{ x: 0.15, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.histRevenueCard}>
                  <Text style={styles.histRevenueLabel}>Total Revenue</Text>
                  <View style={styles.histRevenueAmountBlock}>
                    <Text style={styles.histRevenueAmount}>$12,450.00</Text>
                  </View>
                  <View style={styles.histRevenueBadge}>
                    <Ionicons name="caret-up" size={10} color="#FFFFFF" />
                    <Text style={styles.histRevenueBadgeText}>+12% vs last month</Text>
                  </View>
                </LinearGradient>
              </View>

              <View style={styles.histFilterRow}>
                <View style={styles.histFilterLeft}>
                  <Pressable style={styles.histFilterPill} accessibilityRole="button">
                    <Text style={styles.histFilterPillText}>This month</Text>
                    <Ionicons name="chevron-down" size={14} color={HIST_INK} />
                  </Pressable>
                  <Pressable style={styles.histFilterPill} accessibilityRole="button">
                    <Text style={styles.histFilterPillText}>All time</Text>
                    <Ionicons name="calendar-outline" size={16} color={HIST_INK} />
                  </Pressable>
                </View>
                <Pressable style={styles.histClearRow} accessibilityRole="button">
                  <Ionicons name="options-outline" size={14} color={HIST_ACCENT} />
                  <Text style={styles.histClearText}>Clear all</Text>
                </Pressable>
              </View>

              <View style={styles.histListGap}>
                <View style={styles.histOrderCard}>
                  <View style={styles.histOrderMain}>
                    <View style={styles.histOrderRow}>
                      <Image
                        source={{ uri: HIST_AVATAR_URIS.eleanor }}
                        style={styles.histThumb}
                        contentFit="cover"
                      />
                      <View style={styles.histOrderBody}>
                        <View style={styles.histNameRow}>
                          <Text style={styles.histNameText} numberOfLines={2}>
                            Eleanor Shellstrop
                          </Text>
                          <View style={styles.histBadgeGreen}>
                            <Text style={styles.histBadgeGreenText}>Completed</Text>
                          </View>
                        </View>
                        <Text style={styles.histOrderSub} numberOfLines={1}>
                          2 items · Pickup completed
                        </Text>
                        <Text style={styles.histOrderMeta}>Oct 24, 2025 · 2:14 PM</Text>
                      </View>
                    </View>
                    <View style={styles.histOrderFooter}>
                      <Text style={styles.histPriceBold}>$42.00</Text>
                      <Pressable style={styles.histViewDetails} accessibilityRole="button">
                        <Text style={styles.histViewDetailsText}>View details</Text>
                        <Ionicons name="chevron-forward" size={10} color={HIST_ACCENT} />
                      </Pressable>
                    </View>
                  </View>
                </View>

                <View style={styles.histOrderCard}>
                  <View style={styles.histOrderMain}>
                    <View style={styles.histOrderRow}>
                      <View style={styles.histThumbDim}>
                        <Image
                          source={{ uri: HIST_AVATAR_URIS.julian }}
                          style={styles.histThumbInner}
                          contentFit="cover"
                        />
                      </View>
                      <View style={styles.histOrderBody}>
                        <View style={styles.histNameRow}>
                          <Text style={styles.histNameText}>Julian Black</Text>
                          <View style={styles.histBadgeRed}>
                            <Text style={styles.histBadgeRedText}>Cancelled</Text>
                          </View>
                        </View>
                        <Text style={styles.histOrderSubRed} numberOfLines={2}>
                          Payment refunded · Order cancelled by customer
                        </Text>
                        <Text style={styles.histOrderMeta}>Oct 22, 2025 · 9:03 AM</Text>
                      </View>
                    </View>
                    <View style={styles.histOrderFooter}>
                      <Text style={styles.histPriceStruck}>$28.50</Text>
                      <Pressable style={styles.histViewDetailsMuted} accessibilityRole="button">
                        <Text style={styles.histViewDetailsTextMuted}>View details</Text>
                        <Ionicons name="chevron-forward" size={10} color={HIST_BODY} />
                      </Pressable>
                    </View>
                  </View>
                </View>

                <View style={styles.histOrderCard}>
                  <View style={styles.histOrderMain}>
                    <View style={styles.histOrderRow}>
                      <Image
                        source={{ uri: HIST_AVATAR_URIS.sourdough }}
                        style={styles.histThumb}
                        contentFit="cover"
                      />
                      <View style={styles.histOrderBody}>
                        <View style={styles.histNameRow}>
                          <Text style={styles.histNameText} numberOfLines={2}>
                            River Valley Sourdough
                          </Text>
                          <View style={styles.histBadgeGreen}>
                            <Text style={styles.histBadgeGreenText}>Completed</Text>
                          </View>
                        </View>
                        <Text style={styles.histOrderSub} numberOfLines={1}>
                          1 item · Scheduled pickup
                        </Text>
                        <Text style={styles.histOrderMeta}>Oct 18, 2025 · 11:45 AM</Text>
                      </View>
                    </View>
                    <View style={styles.histOrderFooter}>
                      <Text style={styles.histPriceBold}>$18.00</Text>
                      <Pressable style={styles.histViewDetails} accessibilityRole="button">
                        <Text style={styles.histViewDetailsText}>View details</Text>
                        <Ionicons name="chevron-forward" size={10} color={HIST_ACCENT} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              </View>
            </>
          ) : null}
        </ScrollView>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gradientFill: {
    flex: 1,
  },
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
    lineHeight: 24,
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
  scrollOnGradient: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 20,
  },
  scrollContentHistory: {
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  segmentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  filterChipGlass: {
    maxWidth: 200,
    alignSelf: 'flex-start',
    borderRadius: 9999,
    overflow: 'hidden',
  },
  filterChipPress: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterChipLabel: {
    fontSize: 14,
    lineHeight: 20,
  },
  filterChipLabelActive: {
    fontWeight: '700',
    color: ui.accentText,
  },
  filterChipLabelIdle: {
    fontWeight: '500',
    color: ui.label,
  },
  filterChipFallback: {
    maxWidth: 200,
    alignSelf: 'flex-start',
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: ui.border,
    backgroundColor: ui.surface2,
    overflow: 'hidden',
  },
  filterChipFallbackActive: {
    borderColor: ui.accent,
    backgroundColor: ui.accent,
  },
  activePlaceholder: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 16,
    gap: 12,
  },
  activePlaceholderTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: INK,
  },
  activePlaceholderBody: {
    fontSize: 14,
    lineHeight: 22,
    color: MUTED,
    textAlign: 'center',
  },
  metricsBento: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 11,
    alignSelf: 'stretch',
    minHeight: 118,
  },
  metricTile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: BENTO_BG,
    borderWidth: 1,
    borderColor: BENTO_BORDER,
    borderRadius: 12,
    padding: 20,
    justifyContent: 'space-between',
    gap: 16,
  },
  metricLabelBlock: {
    paddingBottom: 8,
  },
  metricLabelText: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Regular', default: 'System' }),
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: METRIC_LABEL,
    fontWeight: '400',
  },
  metricLabelTextWide: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Regular', default: 'System' }),
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: METRIC_LABEL,
    fontWeight: '400',
    maxWidth: 121,
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  metricValueNum: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Bold', default: 'System' }),
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    color: METRIC_INK,
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.65,
    textTransform: 'uppercase',
    color: MUTED,
    marginTop: 4,
  },
  orderCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 12,
    shadowColor: '#303333',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  orderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: -4,
  },
  orderTopRowTimeOnly: {
    justifyContent: 'flex-end',
  },
  timeBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(169, 55, 2, 0.1)',
  },
  timeBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.listingAccent,
  },
  customerName: {
    fontSize: 18,
    fontWeight: '700',
    color: INK,
  },
  customerNameFlat: {
    fontSize: 17,
    fontWeight: '700',
    color: INK,
  },
  statusLine: {
    fontSize: 14,
    fontWeight: '500',
    color: ui.listingAccent,
  },
  orderId: {
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
  },
  orderRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarSm: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(169, 55, 2, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSmText: {
    fontSize: 15,
    fontWeight: '800',
    color: ui.listingAccent,
  },
  orderHeaderText: {
    flex: 1,
    justifyContent: 'center',
  },
  lineItems: {
    gap: 14,
    paddingTop: 4,
  },
  lineItem: {
    gap: 4,
  },
  lineQty: {
    fontSize: 15,
    fontWeight: '600',
    color: INK,
  },
  lineDesc: {
    fontSize: 13,
    lineHeight: 18,
    color: MUTED,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: MUTED,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.4,
  },
  primaryBtn: {
    marginTop: 4,
    backgroundColor: BUTTON,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFF7F5',
  },
  histBentoWrap: {
    gap: 24,
  },
  histLifetimeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 32,
    justifyContent: 'space-between',
    minHeight: 177,
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.04,
    shadowRadius: 32,
    elevation: 4,
  },
  histLifetimeTop: {
    gap: 4,
  },
  histLifetimeLabel: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-SemiBold', default: 'System' }),
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: HIST_BODY,
  },
  histOrdersHeroRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  histOrdersHeroNum: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.9,
    color: HIST_INK,
  },
  histOrdersHeroWord: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Medium', default: 'System' }),
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '500',
    color: HIST_BODY,
  },
  histLifetimeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 24,
    flexWrap: 'wrap',
  },
  histTopSellerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 12,
    backgroundColor: HIST_TOP_PILL_BG,
    borderRadius: 9999,
  },
  histTopSellerText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: HIST_TOP_PILL_TEXT,
  },
  histVsMonth: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: HIST_BODY,
  },
  histRevenueCard: {
    borderRadius: 12,
    padding: 32,
    gap: 4,
    minHeight: 160,
    shadowColor: '#F26B38',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 32,
    elevation: 6,
  },
  histRevenueLabel: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-SemiBold', default: 'System' }),
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: 'rgba(255, 255, 255, 0.8)',
  },
  histRevenueAmountBlock: {
    paddingBottom: 12,
  },
  histRevenueAmount: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.75,
    color: '#FFFFFF',
  },
  histRevenueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 4,
  },
  histRevenueBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  histFilterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 16,
    gap: 12,
    flexWrap: 'wrap',
  },
  histFilterLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    flex: 1,
  },
  histFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: HIST_FILTER_BG,
    borderWidth: 1,
    borderColor: HIST_BORDER_SOFT,
    borderRadius: 9999,
  },
  histFilterPillText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: HIST_INK,
  },
  histClearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 4,
  },
  histClearText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: HIST_ACCENT,
  },
  histListGap: {
    gap: 16,
  },
  histOrderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
  },
  histOrderMain: {
    gap: 24,
  },
  histOrderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  histThumb: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: HIST_FILTER_BG,
  },
  histThumbDim: {
    width: 64,
    height: 64,
    borderRadius: 8,
    overflow: 'hidden',
    opacity: 0.6,
    backgroundColor: '#FFFFFF',
  },
  histThumbInner: {
    width: 64,
    height: 64,
  },
  histOrderBody: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  histNameRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    flexWrap: 'wrap',
  },
  histNameText: {
    flex: 1,
    minWidth: 120,
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Bold', default: 'System' }),
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '700',
    color: HIST_INK,
  },
  histBadgeGreen: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    backgroundColor: HIST_GREEN_BADGE_BG,
    borderRadius: 4,
  },
  histBadgeGreenText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: HIST_GREEN_BADGE_TEXT,
  },
  histBadgeRed: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    backgroundColor: HIST_RED_BADGE_BG,
    borderRadius: 4,
  },
  histBadgeRedText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: HIST_RED_BADGE_TEXT,
  },
  histOrderSub: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: HIST_BODY,
  },
  histOrderSubRed: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: HIST_RED_BADGE_TEXT,
  },
  histOrderMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: HIST_BODY_MUTED,
  },
  histOrderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: HIST_BORDER_ROW,
  },
  histPriceBold: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '800',
    color: HIST_INK,
  },
  histPriceStruck: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '800',
    color: HIST_BODY_FAINT,
    textDecorationLine: 'line-through',
  },
  histViewDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  histViewDetailsText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: HIST_ACCENT,
  },
  histViewDetailsMuted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  histViewDetailsTextMuted: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: HIST_BODY,
  },
});
