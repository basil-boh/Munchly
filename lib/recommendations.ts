import type { DishReaction } from '@/lib/types';

/**
 * Dishes safe for everyone present: exclude if any attendee has reaction === 'dislike'.
 * Missing reaction for a member+dish counts as neutral (okay).
 */
export function recommendedDishesForAttendees(
  dishIds: string[],
  reactions: Pick<DishReaction, 'dish_id' | 'member_id' | 'reaction'>[],
  presentMemberIds: string[]
): string[] {
  if (presentMemberIds.length === 0) return [];
  const dislike = new Set<string>();
  for (const r of reactions) {
    if (r.reaction === 'dislike' && presentMemberIds.includes(r.member_id)) {
      dislike.add(r.dish_id);
    }
  }
  return dishIds.filter((id) => !dislike.has(id));
}
