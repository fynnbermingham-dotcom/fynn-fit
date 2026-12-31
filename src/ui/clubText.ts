/** Words for what club rowing was like. */
import type { ClubFeedback, ClubPart } from '@/domain/types';

export const CLUB_PARTS: readonly { value: ClubPart; label: string }[] = [
  { value: 'water', label: 'On the water' },
  { value: 'erg', label: 'Erg' },
  { value: 'strength', label: 'Strength' },
  { value: 'yoga', label: 'Yoga' },
  { value: 'technique', label: 'Technique' },
  { value: 'steady', label: 'Long, steady' },
  { value: 'intervals', label: 'Intervals' },
  { value: 'race', label: 'Race' },
];

export const CLUB_WENT: readonly { value: NonNullable<ClubFeedback['went']>; label: string }[] = [
  { value: 'good', label: 'Well' },
  { value: 'okay', label: 'Okay' },
  { value: 'bad', label: 'Badly' },
];

/** Nothing filled in is stored as nothing. */
export function cleanClub(club: ClubFeedback): ClubFeedback | undefined {
  return club.went || club.parts?.length ? club : undefined;
}
