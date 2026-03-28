import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfigBanner } from '@/components/ConfigBanner';
import { PrimaryButton, Screen } from '@/components/ui';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  createFamily,
  ensureUserProfile,
  fetchAttendees,
  fetchDishes,
  fetchListings,
  fetchMembers,
  fetchMyFamilies,
  fetchReactions,
  getOrCreateMenuNight,
  requireAuthedUserId,
  setAttendees,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { recommendedDishesForAttendees } from '@/lib/recommendations';
import type { DishReaction, Family, FamilyDish, FamilyMember, Listing } from '@/lib/types';

const c = {
  pageBg: '#FFF8F6',
  ink: '#201A18',
  body: '#58423A',
  /** Primary CTA orange — matches Add to cart, profile toggles, marketplace */
  rust: '#F26B38',
  toggleBg: '#FEF1ED',
  toggleBorder: 'rgba(224, 192, 181, 0.3)',
  ringOn: '#22C55E',
  dashed: 'rgba(242, 107, 56, 0.22)',
  pillMuted: '#DDE1D5',
  pillMutedText: '#5F645A',
} as const;

function localDateString(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadErrorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'object' && e !== null && 'message' in e) {
    const m = (e as { message: unknown }).message;
    if (typeof m === 'string' && m.trim()) return m;
  }
  try {
    const s = JSON.stringify(e);
    if (s && s !== '{}') return s;
  } catch {
    /* ignore */
  }
  return 'Try again';
}

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function memberInitial(name: string) {
  const t = name.trim();
  return t ? t.slice(0, 1).toUpperCase() : '?';
}

export default function FamilyHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, configured } = useAuth();
  const [family, setFamily] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [dishes, setDishes] = useState<FamilyDish[]>([]);
  const [reactions, setReactions] = useState<DishReaction[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [nightId, setNightId] = useState<string | null>(null);
  const [attendeeIds, setAttendeeIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [showHomemade, setShowHomemade] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const loadGenerationRef = useRef(0);
  const lastLoadedKeyRef = useRef<string | null>(null);
  const familyRef = useRef<Family | null>(null);
  familyRef.current = family;

  const load = useCallback(async () => {
      if (!configured || !user) {
        setLoading(false);
        return;
      }
      const date = localDateString(new Date());
      const gen = ++loadGenerationRef.current;
      const showFullScreenLoader = !familyRef.current;
      if (showFullScreenLoader) {
        setLoading(true);
      }
      try {
        const { id: uid, email } = await requireAuthedUserId();
        await ensureUserProfile(uid, email?.split('@')[0] ?? user?.email?.split('@')[0] ?? 'You');

        let families = await fetchMyFamilies();
        if (families.length === 0) {
          const f = await createFamily('My family', uid);
          families = [f];
        }
        const f0 = families[0];
        const [m, d, r, listingRows] = await Promise.all([
          fetchMembers(f0.id),
          fetchDishes(f0.id),
          fetchReactions(f0.id),
          isSupabaseConfigured ? fetchListings().catch(() => [] as Listing[]) : Promise.resolve([] as Listing[]),
        ]);
        const night = await getOrCreateMenuNight(f0.id, date, uid);
        const att = await fetchAttendees(night.id);
        if (gen !== loadGenerationRef.current) return;

        setFamily(f0);
        setMembers(m);
        setDishes(d);
        setReactions(r);
        setListings(listingRows);
        setNightId(night.id);
        const safeAtt = Array.isArray(att) ? att : [];
        setAttendeeIds(safeAtt.length ? safeAtt : m.map((x) => x.id));
        lastLoadedKeyRef.current = `${f0.id}-${date}`;
      } catch (e) {
        if (gen !== loadGenerationRef.current) return;
        console.error('Family load failed', e);
        Alert.alert('Could not load family', loadErrorMessage(e));
      } finally {
        if (gen === loadGenerationRef.current) {
          setLoading(false);
        }
      }
  }, [configured, user]);

  useFocusEffect(
    useCallback(() => {
      if (!configured || !user) {
        lastLoadedKeyRef.current = null;
        return;
      }
      const fid = familyRef.current?.id ?? '';
      const today = localDateString(new Date());
      const key = `${fid}-${today}`;
      if (lastLoadedKeyRef.current === key && fid) {
        return;
      }
      void load();
    }, [configured, user, load])
  );

  const recommendedIds = useMemo(() => {
    const dishIds = dishes.map((d) => d.id);
    return recommendedDishesForAttendees(dishIds, reactions, attendeeIds);
  }, [dishes, reactions, attendeeIds]);

  const recommendedDishes = useMemo(
    () => dishes.filter((d) => recommendedIds.includes(d.id)),
    [dishes, recommendedIds]
  );

  const filteredRecommendedDishes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return recommendedDishes;
    return recommendedDishes.filter(
      (d) =>
        d.name.toLowerCase().includes(q) || (d.notes ? d.notes.toLowerCase().includes(q) : false)
    );
  }, [recommendedDishes, searchQuery]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return listings;
    return listings.filter(
      (l) =>
        l.title.toLowerCase().includes(q) ||
        (l.description ? l.description.toLowerCase().includes(q) : false)
    );
  }, [listings, searchQuery]);

  const dislikeDishNames = useMemo(() => {
    const names = new Set<string>();
    for (const r of reactions) {
      if (r.reaction !== 'dislike') continue;
      if (!attendeeIds.includes(r.member_id)) continue;
      const d = dishes.find((x) => x.id === r.dish_id);
      if (d) names.add(d.name);
    }
    return [...names].sort();
  }, [reactions, attendeeIds, dishes]);

  async function persistAttendees(next: string[]) {
    if (!nightId) return;
    setAttendeeIds(next);
    try {
      await setAttendees(nightId, next);
      void Haptics.selectionAsync();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again');
    }
  }

  function toggleMember(id: string) {
    const on = attendeeIds.includes(id);
    const next = on ? attendeeIds.filter((x) => x !== id) : [...attendeeIds, id];
    void persistAttendees(next);
  }

  const contentPad = {
    paddingTop: Math.max(insets.top, 12) + 8,
    paddingBottom: Math.max(insets.bottom, 24) + 24,
    paddingHorizontal: 24,
  };

  if (!configured) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
          <ConfigBanner />
        </View>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <View style={[styles.centered, { padding: 20 }]}>
          <Text style={styles.bodyText}>Sign in to plan meals and sync tastes for your household.</Text>
          <PrimaryButton onPress={() => router.push('/login')}>Sign in</PrimaryButton>
        </View>
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()} bg={c.pageBg}>
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={c.rust} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()} bg={c.pageBg}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, contentPad]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <Text style={styles.hearthMark}>Hearth</Text>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.85 }]}
            onPress={() => {
              void Haptics.selectionAsync();
              router.push('/family/dishes');
            }}
            accessibilityRole="button"
            accessibilityLabel="Add dish">
            <Ionicons name="add-circle-outline" size={28} color={c.rust} />
          </Pressable>
        </View>

        <View style={styles.heroBlock}>
          <Text style={styles.heroTitle}>Meal Planner</Text>
          <Text style={styles.heroSubtitle}>
            Curating the perfect dinner for your hearth. Based on who&apos;s at the table tonight.
          </Text>
        </View>

        <View style={styles.homemadeToggle}>
          <View style={styles.homemadeToggleTextCol}>
            <Text style={styles.homemadeLabel}>Homemade</Text>
            <Text style={styles.homemadeHint}>Family recipes vs marketplace orders</Text>
          </View>
          <Switch
            value={showHomemade}
            onValueChange={(v) => {
              void Haptics.selectionAsync();
              setShowHomemade(v);
            }}
            trackColor={{ false: 'rgba(216, 194, 187, 0.6)', true: c.rust }}
            thumbColor="#FFFFFF"
            ios_backgroundColor="rgba(216, 194, 187, 0.5)"
            accessibilityLabel="Homemade meals"
          />
        </View>

        <View style={styles.sectionGap}>
          <View style={styles.whosDiningTop}>
            <View style={styles.whosDiningTitleRow}>
              <View style={styles.whosIcon}>
                <Ionicons name="restaurant" size={16} color={c.rust} />
              </View>
              <Text style={styles.whosDiningTitle}>Who&apos;s dining</Text>
            </View>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                router.push('/family/members');
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Manage family members">
              <Text style={styles.manageLink}>Manage</Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.avatarScroll}
            keyboardShouldPersistTaps="handled">
            {members.map((m) => {
              const selected = attendeeIds.includes(m.id);
              return (
                <Pressable
                  key={m.id}
                  onPress={() => toggleMember(m.id)}
                  style={styles.avatarPress}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${m.display_name}, ${selected ? 'selected' : 'not selected'}`}>
                  <View style={[styles.memberAvatar, selected && styles.memberAvatarOn]}>
                    <Text style={styles.memberAvatarLetter}>{memberInitial(m.display_name)}</Text>
                  </View>
                </Pressable>
              );
            })}
            <Pressable
              style={styles.addMemberCircle}
              onPress={() => {
                void Haptics.selectionAsync();
                router.push('/family/members');
              }}
              accessibilityRole="button"
              accessibilityLabel="Add family member">
              <Ionicons name="add" size={22} color="rgba(224, 192, 181, 0.9)" />
            </Pressable>
          </ScrollView>
        </View>

        <View style={styles.sectionGap}>
          <View style={styles.mealRecHeaderBlock}>
            <View style={styles.mealRecTitleWrap}>
              <Ionicons name="sparkles" size={18} color={c.rust} style={{ marginRight: 8 }} />
              <Text style={styles.mealRecTitle}>Meal recommendations</Text>
            </View>
            <View style={styles.searchBarOuter}>
              <View style={styles.searchIconWrap} pointerEvents="none">
                <Ionicons name="search" size={18} color={ui.marketSearchIcon} />
              </View>
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search for local treasures..."
                placeholderTextColor={ui.marketSearchPlaceholder}
                accessibilityLabel="Search meal recommendations"
                style={[styles.searchInput, searchQuery.length > 0 ? styles.searchInputWithClear : null]}
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  style={styles.searchClearBtn}
                  onPress={() => setSearchQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}>
                  <Ionicons name="close" size={22} color={ui.marketSearchIcon} />
                </Pressable>
              ) : null}
            </View>
          </View>

          {dislikeDishNames.length > 0 ? (
            <View style={styles.dietaryCard}>
              <View style={styles.dietaryCardHeader}>
                <Ionicons name="nutrition" size={15} color={c.rust} />
                <Text style={styles.dietaryCardHeading}>Dietary snapshot</Text>
              </View>
              <View style={styles.dietaryPills}>
                {dislikeDishNames.map((name) => (
                  <View key={name} style={styles.dietaryPill}>
                    <View style={styles.dietaryDot} />
                    <Text style={styles.dietaryPillText} numberOfLines={1}>
                      Avoid {name}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {showHomemade ? (
            attendeeIds.length === 0 ? (
              <Text style={styles.emptyHint}>Select who is home to see safe homemade ideas.</Text>
            ) : recommendedDishes.length === 0 ? (
              <Text style={styles.emptyHint}>
                No dishes fit everyone tonight. Add dishes or adjust tastes in Tastes.
              </Text>
            ) : filteredRecommendedDishes.length === 0 ? (
              <Text style={styles.emptyHint}>No dishes match your search. Try a different name.</Text>
            ) : (
              <View style={styles.cardList}>
                {filteredRecommendedDishes.map((d) => (
                  <HomemadeDishCard key={d.id} dish={d} onManageDishes={() => router.push('/family/dishes')} />
                ))}
              </View>
            )
          ) : listings.length === 0 ? (
            <Text style={styles.emptyHint}>No marketplace listings yet. Try the Marketplace tab.</Text>
          ) : filteredListings.length === 0 ? (
            <Text style={styles.emptyHint}>No dishes match your search. Try a different title.</Text>
          ) : (
            <View style={styles.cardList}>
              {filteredListings.map((listing) => (
                <MarketplaceDishCard
                  key={listing.id}
                  listing={listing}
                  onPress={() =>
                    router.push({ pathname: '/listing/[id]', params: { id: listing.id } })
                  }
                />
              ))}
            </View>
          )}
        </View>

        <Pressable
          style={styles.tastesLink}
          onPress={() => router.push('/family/preferences')}
          accessibilityRole="button">
          <Text style={styles.tastesLinkText}>Tastes (likes / dislikes)</Text>
          <Ionicons name="chevron-forward" size={16} color={c.rust} />
        </Pressable>

        {family ? (
          <Text style={styles.householdMeta}>Household: {family.name}</Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function HomemadeDishCard({ dish, onManageDishes }: { dish: FamilyDish; onManageDishes: () => void }) {
  return (
    <View style={styles.homemadeCard}>
      <View style={styles.homemadeImageWrap}>
        {dish.image_url ? (
          <Image source={{ uri: dish.image_url }} style={styles.homemadeImage} contentFit="cover" />
        ) : (
          <View style={[styles.homemadeImage, styles.homemadeImagePlaceholder]}>
            <Ionicons name="image-outline" size={40} color={c.dashed} />
          </View>
        )}
        <View style={styles.homemadeBadge}>
          <Ionicons name="home" size={9} color="#FFFFFF" />
          <Text style={styles.homemadeBadgeText}>Homemade</Text>
        </View>
      </View>
      <View style={styles.homemadeCardBody}>
        <Text style={styles.cardTitle}>{dish.name}</Text>
        <View style={styles.cardMetaRow}>
          <Ionicons name="location-outline" size={12} color={c.body} />
          <Text style={styles.cardMetaText} numberOfLines={1}>
            Your kitchen
          </Text>
        </View>
        {dish.notes ? (
          <Text style={styles.cardDescription} numberOfLines={4}>
            {dish.notes}
          </Text>
        ) : (
          <Text style={styles.cardDescriptionMuted}>No notes yet — add them in Manage dishes.</Text>
        )}
        <Pressable
          style={({ pressed }) => [styles.viewRecipeBtn, pressed && { opacity: 0.92 }]}
          onPress={() => {
            void Haptics.selectionAsync();
            onManageDishes();
          }}
          accessibilityRole="button"
          accessibilityLabel="Manage dishes">
          <Ionicons name="book-outline" size={15} color={c.rust} />
          <Text style={styles.viewRecipeText}>View in Homemade Recipes</Text>
        </Pressable>
      </View>
    </View>
  );
}

function MarketplaceDishCard({ listing, onPress }: { listing: Listing; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.marketCard, pressed && { opacity: 0.97 }]}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="button">
      <View style={styles.marketImageWrap}>
        <Image source={{ uri: listing.image_url }} style={styles.marketImage} contentFit="cover" />
        <View style={styles.marketBadge}>
          <Text style={styles.marketBadgeText}>Order in</Text>
        </View>
      </View>
      <View style={styles.marketCardBody}>
        <View style={styles.marketTitleRow}>
          <View style={styles.marketTitleCol}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {listing.title}
            </Text>
            <View style={styles.cardMetaRow}>
              <Ionicons name="storefront-outline" size={12} color={c.body} />
              <Text style={styles.cardMetaText} numberOfLines={1}>
                {listing.seller?.display_name ?? listing.seller?.username ?? 'Local cook'}
              </Text>
            </View>
          </View>
          <Text style={styles.marketPrice}>{formatSgd(listing.price_cents)}</Text>
        </View>
        {listing.description ? (
          <Text style={styles.cardDescription} numberOfLines={3}>
            {listing.description}
          </Text>
        ) : null}
        <View style={styles.orderCta}>
          <Text style={styles.orderCtaText}>Order now</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: {
    gap: 40,
    maxWidth: 1280,
    width: '100%',
    alignSelf: 'center',
  },
  loaderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
  },
  centered: { flex: 1, justifyContent: 'center', gap: 16 },
  bodyText: { fontSize: 16, color: c.body, lineHeight: 24 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  hearthMark: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: c.rust,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  heroBlock: { gap: 8, width: '100%' },
  heroTitle: {
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.9,
    color: c.ink,
  },
  heroSubtitle: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '400',
    color: c.body,
    maxWidth: 512,
  },
  homemadeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    gap: 12,
    backgroundColor: c.toggleBg,
    borderWidth: 1,
    borderColor: c.toggleBorder,
    borderRadius: 16,
    width: '100%',
  },
  homemadeToggleTextCol: { flex: 1, minWidth: 0 },
  homemadeLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: c.ink,
  },
  homemadeHint: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: c.body,
    marginTop: 2,
    opacity: 0.9,
  },
  sectionGap: { gap: 24, width: '100%' },
  whosDiningTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  whosDiningTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  whosIcon: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whosDiningTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: c.ink,
  },
  manageLink: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: c.rust,
  },
  avatarScroll: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    paddingBottom: 8,
    paddingRight: 8,
  },
  avatarPress: { width: 64 },
  memberAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F8EBE7',
    borderWidth: 3,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarOn: {
    borderColor: c.ringOn,
  },
  memberAvatarLetter: {
    fontSize: 22,
    fontWeight: '800',
    color: c.ink,
  },
  addMemberCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#E0C0B5',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  mealRecHeaderBlock: {
    gap: 12,
    width: '100%',
  },
  mealRecTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    minWidth: 0,
  },
  searchBarOuter: {
    height: 56,
    alignSelf: 'stretch',
    borderRadius: 12,
    backgroundColor: ui.marketSearchBg,
    position: 'relative',
  },
  searchIconWrap: {
    position: 'absolute',
    left: 16,
    top: 0,
    bottom: 0,
    width: 18,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  searchClearBtn: {
    position: 'absolute',
    right: 10,
    top: 0,
    bottom: 0,
    width: 40,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  searchInput: {
    width: '100%',
    height: 56,
    paddingLeft: 48,
    paddingRight: 16,
    paddingTop: 17,
    paddingBottom: 17,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: ui.marketCardTitle,
    ...Platform.select({ android: { textAlignVertical: 'center' as const } }),
  },
  searchInputWithClear: {
    paddingRight: 48,
  },
  mealRecTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: c.ink,
    flex: 1,
  },
  dietaryCard: {
    padding: 20,
    gap: 12,
    backgroundColor: c.toggleBg,
    borderWidth: 1,
    borderColor: 'rgba(169, 55, 2, 0.1)',
    borderRadius: 16,
  },
  dietaryCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dietaryCardHeading: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: c.body,
  },
  dietaryPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dietaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: c.pillMuted,
    borderRadius: 9999,
    maxWidth: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  dietaryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.rust,
  },
  dietaryPillText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.55,
    textTransform: 'uppercase',
    color: c.pillMutedText,
    flex: 1,
  },
  emptyHint: {
    fontSize: 15,
    lineHeight: 22,
    color: c.body,
    opacity: 0.85,
  },
  cardList: { gap: 24, width: '100%' },
  homemadeCard: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: c.dashed,
    borderRadius: 16,
    backgroundColor: c.toggleBg,
    overflow: 'hidden',
  },
  homemadeImageWrap: {
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: 'hidden',
    marginHorizontal: 18,
    marginTop: 18,
    borderRadius: 12,
  },
  homemadeImage: {
    width: '100%',
    aspectRatio: 306 / 229.5,
    backgroundColor: '#FFF8F6',
  },
  homemadeImagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  homemadeBadge: {
    position: 'absolute',
    top: 16,
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: c.rust,
    borderRadius: 9999,
  },
  homemadeBadgeText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#FFFFFF',
  },
  homemadeCardBody: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 8,
  },
  cardTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: c.ink,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cardMetaText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: c.body,
    flex: 1,
  },
  cardDescription: {
    fontSize: 14,
    lineHeight: 23,
    color: c.body,
  },
  cardDescriptionMuted: {
    fontSize: 14,
    lineHeight: 23,
    color: c.body,
    opacity: 0.7,
  },
  viewRecipeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginTop: 8,
    backgroundColor: 'rgba(242, 107, 56, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(242, 107, 56, 0.35)',
    borderRadius: 8,
  },
  viewRecipeText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: c.rust,
  },
  marketCard: {
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(224, 192, 181, 0.25)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  marketImageWrap: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    overflow: 'hidden',
  },
  marketImage: {
    width: '100%',
    aspectRatio: 342 / 256.5,
    backgroundColor: ui.surface2,
  },
  marketBadge: {
    position: 'absolute',
    top: 16,
    left: 16,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 9999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  marketBadgeText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: c.rust,
  },
  marketCardBody: {
    padding: 16,
    gap: 10,
  },
  marketTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  marketTitleCol: { flex: 1, minWidth: 0, gap: 4 },
  marketPrice: {
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '700',
    color: c.rust,
  },
  orderCta: {
    backgroundColor: c.rust,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: c.rust,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 15,
    elevation: 4,
  },
  orderCtaText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  tastesLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  tastesLinkText: {
    fontSize: 15,
    fontWeight: '600',
    color: c.rust,
  },
  householdMeta: {
    fontSize: 12,
    color: ui.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
});
