import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollView,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInUp,
  interpolate,
  interpolateColor,
  useAnimatedProps,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { ui } from '@/components/ui/theme';
import { markOnboardingSeen } from '@/lib/onboarding';

const INK = '#1C1917';
const BODY = '#57534E';
const MUTED = '#8B8682';
const ORANGE = ui.accent;
const EMBER = '#A93702';
const CREAM = '#FFF7F5';
const PEACH = '#F8EBE7';
const SAND = '#FEF1ED';

type SharedX = ReturnType<typeof useSharedValue<number>>;

const TITLES = [
  { eyebrow: 'For eaters', title: 'Discover home cooks', subtitle: 'Real meals from real people in your neighborhood.' },
  { eyebrow: 'Made simple', title: 'Order from your neighbors', subtitle: 'Browse, chat, schedule pickup — all in one place.' },
  { eyebrow: 'For cooks', title: 'Cook. Sell. Earn.', subtitle: 'Turn your signature dish into real income.' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollX = useSharedValue(0);
  const scrollRef = useRef<ScrollView>(null);

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });

  const goToPage = useCallback(
    (idx: number) => {
      scrollRef.current?.scrollTo({ x: idx * width, y: 0, animated: true });
    },
    [width],
  );

  const finish = useCallback(async () => {
    await markOnboardingSeen();
    router.replace('/(tabs)/(marketplace)' as never);
  }, [router]);

  const onCtaPress = useCallback(() => {
    if (activeIndex < 2) goToPage(activeIndex + 1);
    else void finish();
  }, [activeIndex, finish, goToPage]);

  const onSkip = useCallback(() => {
    void finish();
  }, [finish]);

  // Background interpolates between page-distinct top and bottom colors.
  const bgTopStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      scrollX.value,
      [0, width, width * 2],
      ['#FFE2D5', '#FFEBE3', '#FFF1E6'],
    ),
  }));
  const bgBottomStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      scrollX.value,
      [0, width, width * 2],
      [CREAM, PEACH, SAND],
    ),
  }));

  return (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, bgBottomStyle]} />
      <Animated.View style={[StyleSheet.absoluteFill, { height: height * 0.55 }, bgTopStyle]} />
      <LinearGradient
        colors={['rgba(242,107,56,0.18)', 'rgba(242,107,56,0)']}
        style={[StyleSheet.absoluteFill, { height: 360 }]}
        pointerEvents="none"
      />

      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={{ flex: 1 }} />
        {activeIndex < 2 ? (
          <Animated.View entering={FadeIn.duration(400)}>
            <Pressable
              onPress={onSkip}
              accessibilityRole="button"
              accessibilityLabel="Skip onboarding"
              hitSlop={12}
              style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.55 }]}>
              <Animated.Text style={styles.skipText}>Skip</Animated.Text>
            </Pressable>
          </Animated.View>
        ) : null}
      </View>

      <Animated.ScrollView
        ref={scrollRef as never}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
          setActiveIndex(idx);
        }}
        style={styles.scroll}>
        {/* Each page is full-width and laid out the same way at the macro
            level — illustration on top, text below — but the illustrations
            are completely different. */}
        <PageShell width={width} index={0} scrollX={scrollX} content={TITLES[0]}>
          <DiscoverScene scrollX={scrollX} screenWidth={width} />
        </PageShell>
        <PageShell width={width} index={1} scrollX={scrollX} content={TITLES[1]}>
          <ChatScene scrollX={scrollX} screenWidth={width} />
        </PageShell>
        <PageShell width={width} index={2} scrollX={scrollX} content={TITLES[2]}>
          <DashboardScene scrollX={scrollX} screenWidth={width} />
        </PageShell>
      </Animated.ScrollView>

      {/* Bottom — dot indicator + CTA */}
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
        <View style={styles.dots}>
          {[0, 1, 2].map((i) => (
            <Dot key={i} index={i} scrollX={scrollX} screenWidth={width} />
          ))}
        </View>

        <Animated.View entering={FadeInUp.delay(420).duration(420)}>
          <Pressable
            onPress={onCtaPress}
            accessibilityRole="button"
            accessibilityLabel={activeIndex < 2 ? 'Continue' : 'Get started'}
            style={({ pressed }) => [
              styles.cta,
              pressed && { opacity: 0.92, transform: [{ scale: 0.98 }] },
            ]}>
            <Animated.Text style={styles.ctaLabel}>
              {activeIndex < 2 ? 'Continue' : 'Get started'}
            </Animated.Text>
            <Ionicons
              name={activeIndex < 2 ? 'arrow-forward' : 'sparkles'}
              size={18}
              color="#FFFFFF"
              style={{ marginLeft: 8 }}
            />
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page shell — handles the scene area + the title block. Title cascades in
// based on swipe progress so it animates as the user scrolls toward this page.
// ─────────────────────────────────────────────────────────────────────────────

function PageShell({
  width,
  index,
  scrollX,
  content,
  children,
}: {
  width: number;
  index: number;
  scrollX: SharedX;
  content: { eyebrow: string; title: string; subtitle: string };
  children: React.ReactNode;
}) {
  const inputRange = [(index - 1) * width, index * width, (index + 1) * width];

  const eyebrowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollX.value, inputRange, [0, 1, 0], {
      extrapolateLeft: Extrapolation.CLAMP,
      extrapolateRight: Extrapolation.CLAMP,
    }),
    transform: [
      {
        translateY: interpolate(scrollX.value, inputRange, [16, 0, 16], {
          extrapolateLeft: Extrapolation.CLAMP,
          extrapolateRight: Extrapolation.CLAMP,
        }),
      },
    ],
  }));

  const titleStyle = useAnimatedStyle(() => {
    const ir = [
      (index - 0.85) * width,
      index * width,
      (index + 0.85) * width,
    ];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], {
        extrapolateLeft: Extrapolation.CLAMP,
        extrapolateRight: Extrapolation.CLAMP,
      }),
      transform: [
        {
          translateY: interpolate(scrollX.value, ir, [28, 0, 28], {
            extrapolateLeft: Extrapolation.CLAMP,
            extrapolateRight: Extrapolation.CLAMP,
          }),
        },
      ],
    };
  });

  const subtitleStyle = useAnimatedStyle(() => {
    const ir = [(index - 0.7) * width, index * width, (index + 0.7) * width];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], {
        extrapolateLeft: Extrapolation.CLAMP,
        extrapolateRight: Extrapolation.CLAMP,
      }),
      transform: [
        {
          translateY: interpolate(scrollX.value, ir, [20, 0, 20], {
            extrapolateLeft: Extrapolation.CLAMP,
            extrapolateRight: Extrapolation.CLAMP,
          }),
        },
      ],
    };
  });

  return (
    <View style={[styles.page, { width }]}>
      <View style={styles.sceneArea}>{children}</View>
      <View style={styles.textArea}>
        <Animated.Text style={[styles.eyebrow, eyebrowStyle]}>{content.eyebrow}</Animated.Text>
        <Animated.Text style={[styles.title, titleStyle]}>{content.title}</Animated.Text>
        <Animated.Text style={[styles.subtitle, subtitleStyle]}>{content.subtitle}</Animated.Text>
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Scene 1 — Discover. Three faux listing cards in a 3D stack, each card
// floating in independently. A pulsing location pin sits above the stack.
// ─────────────────────────────────────────────────────────────────────────────

const FAKE_LISTINGS = [
  { title: 'Pad Thai · Auntie Lin', price: '$8.50', distance: '0.4 km', tint: '#FFD7C2', accent: '#A93702' },
  { title: 'Nyonya Laksa · Mei', price: '$10', distance: '0.8 km', tint: '#FFE9C2', accent: '#B45309' },
  { title: 'Beef Rendang · Ahmad', price: '$12', distance: '1.1 km', tint: '#F8D7D7', accent: '#C2410C' },
];

function DiscoverScene({ scrollX, screenWidth }: { scrollX: SharedX; screenWidth: number }) {
  // Pulsing radar ring on the location pin
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.out(Easing.cubic) }),
      -1,
      false,
    );
  }, [pulse]);
  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 0.5, 1], [0.6, 0.2, 0]),
    transform: [{ scale: interpolate(pulse.value, [0, 1], [0.6, 2.4]) }],
  }));

  // Card 0 anim — write each one inline rather than via the helper to keep
  // the hook order stable (React rule).
  const c0 = useAnimatedStyle(() => {
    const ir = [-0.55 * screenWidth, 0, 0.55 * screenWidth];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { translateY: interpolate(scrollX.value, ir, [60, 0, -60], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
        { rotate: '-3deg' },
      ],
    };
  });
  const c1 = useAnimatedStyle(() => {
    const ir = [-0.5 * screenWidth, 0, 0.5 * screenWidth];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { translateY: interpolate(scrollX.value, ir, [80, 0, -40], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
        { rotate: '0deg' },
      ],
    };
  });
  const c2 = useAnimatedStyle(() => {
    const ir = [-0.45 * screenWidth, 0, 0.45 * screenWidth];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { translateY: interpolate(scrollX.value, ir, [100, 0, -20], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
        { rotate: '3deg' },
      ],
    };
  });

  return (
    <View style={styles.discoverScene}>
      {/* Pulsing pin in the corner */}
      <View style={styles.pinWrap}>
        <Animated.View style={[styles.pinRing, ringStyle]} />
        <View style={styles.pin}>
          <Ionicons name="location" size={20} color="#FFFFFF" />
        </View>
      </View>

      {/* Stacked cards */}
      <Animated.View style={[styles.fakeCard, { backgroundColor: '#FFFFFF', top: 18 }, c0]}>
        <FakeListingCardInner data={FAKE_LISTINGS[0]} />
      </Animated.View>
      <Animated.View style={[styles.fakeCard, { backgroundColor: '#FFFFFF', top: 78 }, c1]}>
        <FakeListingCardInner data={FAKE_LISTINGS[1]} />
      </Animated.View>
      <Animated.View style={[styles.fakeCard, { backgroundColor: '#FFFFFF', top: 138 }, c2]}>
        <FakeListingCardInner data={FAKE_LISTINGS[2]} />
      </Animated.View>
    </View>
  );
}

function FakeListingCardInner({ data }: { data: typeof FAKE_LISTINGS[number] }) {
  return (
    <View style={styles.fakeCardRow}>
      <View style={[styles.fakeThumb, { backgroundColor: data.tint }]}>
        <Ionicons name="restaurant" size={20} color={data.accent} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.fakeRow}>
          <Animated.Text style={styles.fakeTitle} numberOfLines={1}>
            {data.title}
          </Animated.Text>
        </View>
        <View style={styles.fakeRow}>
          <Animated.Text style={[styles.fakePrice, { color: data.accent }]}>{data.price}</Animated.Text>
          <Animated.Text style={styles.fakeMuted}>· {data.distance}</Animated.Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color="rgba(28,25,23,0.25)" />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Scene 2 — Chat conversation. Bubbles arrive one by one via scroll progress,
// mimicking a "type → reply → confirm order" flow.
// ─────────────────────────────────────────────────────────────────────────────

function ChatScene({ scrollX, screenWidth }: { scrollX: SharedX; screenWidth: number }) {
  const center = screenWidth;

  const b1 = useAnimatedStyle(() => {
    const ir = [center - screenWidth * 0.55, center, center + screenWidth * 0.5];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { translateX: interpolate(scrollX.value, ir, [-30, 0, -30], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
      ],
    };
  });
  const b2 = useAnimatedStyle(() => {
    const ir = [center - screenWidth * 0.45, center, center + screenWidth * 0.5];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { translateX: interpolate(scrollX.value, ir, [30, 0, 30], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
      ],
    };
  });
  const b3 = useAnimatedStyle(() => {
    const ir = [center - screenWidth * 0.35, center, center + screenWidth * 0.5];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { translateX: interpolate(scrollX.value, ir, [-30, 0, -30], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
      ],
    };
  });
  const order = useAnimatedStyle(() => {
    const ir = [center - screenWidth * 0.25, center, center + screenWidth * 0.5];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { scale: interpolate(scrollX.value, ir, [0.8, 1, 0.8], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
      ],
    };
  });

  return (
    <View style={styles.chatScene}>
      <Animated.View style={[styles.bubble, styles.bubbleIn, b1]}>
        <Animated.Text style={styles.bubbleInText}>Got more pad thai today?</Animated.Text>
      </Animated.View>
      <Animated.View style={[styles.bubble, styles.bubbleOut, b2]}>
        <Animated.Text style={styles.bubbleOutText}>Yes! 6 left, pickup at 6pm 🍜</Animated.Text>
      </Animated.View>
      <Animated.View style={[styles.bubble, styles.bubbleIn, b3]}>
        <Animated.Text style={styles.bubbleInText}>Adding 2 to my cart</Animated.Text>
      </Animated.View>

      <Animated.View style={[styles.orderCard, order]}>
        <View style={styles.orderCheckCircle}>
          <Ionicons name="checkmark" size={16} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Animated.Text style={styles.orderCardTitle}>Order #1247</Animated.Text>
          <Animated.Text style={styles.orderCardSub}>Confirmed · pickup 6:00 pm</Animated.Text>
        </View>
        <Animated.Text style={styles.orderCardPrice}>$24.50</Animated.Text>
      </Animated.View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Scene 3 — Seller dashboard. Big revenue number ticks up, animated bar chart,
// and three colored buyer-avatar dots that pop in.
// ─────────────────────────────────────────────────────────────────────────────

// Chart geometry — 7 data points with deliberately sporadic ups and downs so
// the "earnings" line reads as live, real revenue (not a marketing graph).
// The curve uses a Catmull-Rom spline so it passes exactly through every
// data point — that lets the dots sit on the line.
const CHART_VALUES = [50, 85, 25, 70, 40, 90, 60];
const CHART_W = 260;
const CHART_H = 84;
const CHART_PAD_Y = 6;

function chartCoords(width: number) {
  const max = Math.max(...CHART_VALUES);
  return CHART_VALUES.map((v, i) => ({
    x: (i / (CHART_VALUES.length - 1)) * width,
    y: CHART_H - CHART_PAD_Y - (v / max) * (CHART_H - CHART_PAD_Y * 2),
  }));
}

/** Catmull-Rom spline expressed as cubic Béziers. The curve interpolates
 *  through every input point exactly, which is what we want so the data dots
 *  visually sit on the line. */
function smoothLinePath(coords: { x: number; y: number }[]) {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x},${coords[0].y}`;
  let d = `M ${coords[0].x},${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i - 1] ?? coords[i];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[i + 2] ?? coords[i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function smoothAreaPath(coords: { x: number; y: number }[]) {
  const line = smoothLinePath(coords);
  return `${line} L ${coords[coords.length - 1].x},${CHART_H} L ${coords[0].x},${CHART_H} Z`;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function DashboardScene({ scrollX, screenWidth }: { scrollX: SharedX; screenWidth: number }) {
  const [revenueTarget, setRevenueTarget] = useState(0);
  const triggered = useRef(false);

  // Trigger the count-up the first time this page becomes the active one.
  useEffect(() => {
    const id = setInterval(() => {
      const t = scrollX.value;
      if (!triggered.current && t >= screenWidth * 1.5) {
        triggered.current = true;
        setRevenueTarget(124750);
      }
      if (triggered.current && t < screenWidth * 1.2) {
        triggered.current = false;
        setRevenueTarget(0);
      }
    }, 100);
    return () => clearInterval(id);
  }, [scrollX, screenWidth]);

  const cardAnim = useAnimatedStyle(() => {
    const ir = [screenWidth * 1.4, screenWidth * 2, screenWidth * 2.6];
    return {
      opacity: interpolate(scrollX.value, ir, [0, 1, 0], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
      transform: [
        { translateY: interpolate(scrollX.value, ir, [40, 0, -40], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }) },
      ],
    };
  });

  return (
    <View style={styles.dashScene}>
      <Animated.View style={[styles.dashCard, cardAnim]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Animated.Text style={styles.dashEyebrow}>THIS MONTH</Animated.Text>
          <View style={styles.dashLiveDot} />
        </View>
        <AnimatedNumber
          value={revenueTarget}
          format="sgdCents"
          duration={1100}
          style={styles.dashRevenue}
        />

        {/* Animated area chart */}
        <View style={styles.chartWrap}>
          <AreaChart scrollX={scrollX} screenWidth={screenWidth} />
        </View>

        <View style={styles.dashStatsRow}>
          <View style={styles.dashStatPill}>
            <Ionicons name="bag-handle" size={12} color={ORANGE} />
            <Animated.Text style={styles.dashStatText}>12 orders</Animated.Text>
          </View>
          <View style={styles.dashStatPill}>
            <Ionicons name="people" size={12} color={ORANGE} />
            <Animated.Text style={styles.dashStatText}>9 buyers</Animated.Text>
          </View>
          <View style={styles.dashStatPill}>
            <Ionicons name="star" size={12} color={'#F59E0B'} />
            <Animated.Text style={styles.dashStatText}>4.9</Animated.Text>
          </View>
        </View>

        {/* Buyer avatars */}
        <View style={styles.avatarRow}>
          {[
            { color: '#F26B38', initial: 'L' },
            { color: '#A93702', initial: 'M' },
            { color: '#B45309', initial: 'A' },
            { color: '#C2410C', initial: 'J' },
          ].map((a, i) => (
            <Avatar key={i} index={i} avatar={a} scrollX={scrollX} screenWidth={screenWidth} />
          ))}
          <View style={[styles.avatar, { backgroundColor: '#FFFFFF', borderColor: '#FFE2D5', borderWidth: 1 }]}>
            <Animated.Text style={styles.avatarMore}>+5</Animated.Text>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/** Smooth area-chart with scroll-driven line drawing. The stroke length is
 *  interpolated to the path's "drawn" portion as the user swipes into page 3.
 *  Filled area below fades in alongside; data-point dots scale in sequentially. */
function AreaChart({ scrollX, screenWidth }: { scrollX: SharedX; screenWidth: number }) {
  const coords = chartCoords(CHART_W);
  const linePath = smoothLinePath(coords);
  const areaPath = smoothAreaPath(coords);
  // Conservative upper bound for path length — actual length is roughly
  // sqrt(W² + H²) * 1.2 ≈ 320 for our 260×84 chart, so 600 is plenty.
  const PATH_LENGTH = 600;

  // 0 → 1 as user scrolls into the page (between scrollX = 1.4×W and 2×W).
  const lineProps = useAnimatedProps(() => {
    const p = interpolate(
      scrollX.value,
      [screenWidth * 1.4, screenWidth * 2],
      [0, 1],
      { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP },
    );
    return { strokeDashoffset: PATH_LENGTH * (1 - p) };
  });

  const areaProps = useAnimatedProps(() => {
    const p = interpolate(
      scrollX.value,
      [screenWidth * 1.55, screenWidth * 2],
      [0, 1],
      { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP },
    );
    return { opacity: p };
  });

  return (
    <Svg width="100%" height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none">
      <Defs>
        <SvgLinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={ORANGE} stopOpacity="0.32" />
          <Stop offset="1" stopColor={ORANGE} stopOpacity="0" />
        </SvgLinearGradient>
      </Defs>
      <AnimatedPath
        d={areaPath}
        fill="url(#areaGrad)"
        animatedProps={areaProps}
      />
      <AnimatedPath
        d={linePath}
        stroke={ORANGE}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={`${PATH_LENGTH} ${PATH_LENGTH}`}
        animatedProps={lineProps}
      />
      {coords.map((c, i) => (
        <ChartDot
          key={i}
          index={i}
          x={c.x}
          y={c.y}
          scrollX={scrollX}
          screenWidth={screenWidth}
          highlight={i === coords.length - 1}
        />
      ))}
    </Svg>
  );
}

function ChartDot({
  index,
  x,
  y,
  scrollX,
  screenWidth,
  highlight,
}: {
  index: number;
  x: number;
  y: number;
  scrollX: SharedX;
  screenWidth: number;
  highlight?: boolean;
}) {
  const animProps = useAnimatedProps(() => {
    const start = screenWidth * 1.55 + index * (screenWidth * 0.025);
    const end = start + screenWidth * 0.18;
    const p = interpolate(scrollX.value, [start, end], [0, 1], {
      extrapolateLeft: Extrapolation.CLAMP,
      extrapolateRight: Extrapolation.CLAMP,
    });
    return {
      r: highlight ? 4.5 * p : 3 * p,
      opacity: p,
    };
  });
  return (
    <AnimatedCircle
      cx={x}
      cy={y}
      fill="#FFFFFF"
      stroke={ORANGE}
      strokeWidth={highlight ? 3 : 2}
      animatedProps={animProps}
    />
  );
}

function Avatar({ index, avatar, scrollX, screenWidth }: { index: number; avatar: { color: string; initial: string }; scrollX: SharedX; screenWidth: number }) {
  const animStyle = useAnimatedStyle(() => {
    const start = screenWidth * 1.65 + index * (screenWidth * 0.04);
    const end = screenWidth * 2;
    const opacity = interpolate(scrollX.value, [start, end], [0, 1], {
      extrapolateLeft: Extrapolation.CLAMP,
      extrapolateRight: Extrapolation.CLAMP,
    });
    const scale = interpolate(scrollX.value, [start, end], [0.5, 1], {
      extrapolateLeft: Extrapolation.CLAMP,
      extrapolateRight: Extrapolation.CLAMP,
    });
    return { opacity, transform: [{ scale }] };
  });
  return (
    <Animated.View style={[styles.avatar, { backgroundColor: avatar.color, marginLeft: index === 0 ? 0 : -8 }, animStyle]}>
      <Animated.Text style={styles.avatarInitial}>{avatar.initial}</Animated.Text>
    </Animated.View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Indicator + shared styles
// ─────────────────────────────────────────────────────────────────────────────

function Dot({ index, scrollX, screenWidth }: { index: number; scrollX: SharedX; screenWidth: number }) {
  const ir = [(index - 1) * screenWidth, index * screenWidth, (index + 1) * screenWidth];
  const animStyle = useAnimatedStyle(() => ({
    width: interpolate(scrollX.value, ir, [8, 28, 8], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
    opacity: interpolate(scrollX.value, ir, [0.35, 1, 0.35], { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP }),
  }));
  return <Animated.View style={[styles.dot, animStyle]} />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 8,
    minHeight: 44,
  },
  skipBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '600',
    color: MUTED,
    letterSpacing: -0.1,
  },
  scroll: { flex: 1 },
  page: {
    flex: 1,
    paddingHorizontal: 28,
  },

  sceneArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
  },
  textArea: {
    paddingBottom: 28,
    alignItems: 'flex-start',
    width: '100%',
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    color: ORANGE,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.7,
    color: INK,
  },
  subtitle: {
    marginTop: 12,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    color: BODY,
    maxWidth: '90%',
  },

  // ── Scene 1: discover ─────────────────────────────────────────────────────
  discoverScene: {
    width: '100%',
    height: 280,
    position: 'relative',
  },
  pinWrap: {
    position: 'absolute',
    top: -10,
    right: 8,
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  pinRing: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: ORANGE,
  },
  pin: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: EMBER,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  fakeCard: {
    position: 'absolute',
    left: 12,
    right: 12,
    height: 76,
    borderRadius: 16,
    paddingHorizontal: 14,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  fakeCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fakeThumb: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fakeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fakeTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.1,
  },
  fakePrice: {
    fontSize: 13,
    fontWeight: '700',
  },
  fakeMuted: {
    fontSize: 12,
    fontWeight: '500',
    color: MUTED,
  },

  // ── Scene 2: chat ─────────────────────────────────────────────────────────
  chatScene: {
    width: '100%',
    height: 280,
    paddingHorizontal: 4,
    justifyContent: 'flex-end',
    gap: 10,
  },
  bubble: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    maxWidth: '78%',
  },
  bubbleIn: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1ECE7',
    borderBottomLeftRadius: 6,
  },
  bubbleOut: {
    alignSelf: 'flex-end',
    backgroundColor: ORANGE,
    borderBottomRightRadius: 6,
  },
  bubbleInText: {
    fontSize: 14,
    color: INK,
    fontWeight: '500',
  },
  bubbleOutText: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  orderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  orderCheckCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#15803D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.1,
  },
  orderCardSub: {
    marginTop: 2,
    fontSize: 12,
    color: BODY,
    fontWeight: '500',
  },
  orderCardPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.2,
  },

  // ── Scene 3: dashboard ────────────────────────────────────────────────────
  dashScene: {
    width: '100%',
    height: 280,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dashCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 18,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 8,
  },
  dashEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: MUTED,
    letterSpacing: 1.4,
  },
  dashLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#15803D',
  },
  dashRevenue: {
    marginTop: 6,
    fontSize: 30,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.8,
    padding: 0,
  },
  chartWrap: {
    marginTop: 16,
    width: '100%',
    height: CHART_H,
  },
  dashStatsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    flexWrap: 'wrap',
  },
  dashStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#FFF7F5',
    borderRadius: 8,
  },
  dashStatText: {
    fontSize: 12,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.1,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarInitial: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  avatarMore: {
    fontSize: 10,
    fontWeight: '800',
    color: ORANGE,
  },

  // ── Bottom: dots + CTA ────────────────────────────────────────────────────
  bottom: {
    paddingHorizontal: 24,
    paddingTop: 12,
    gap: 22,
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
    alignSelf: 'center',
  },
  dot: {
    height: 8,
    borderRadius: 4,
    backgroundColor: ORANGE,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 16,
    backgroundColor: ORANGE,
    shadowColor: ORANGE,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    elevation: 8,
  },
  ctaLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.1,
  },
});
