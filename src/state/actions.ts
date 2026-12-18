/** Small actions shared by several screens. */
import { formatTime, relativeDayLabel } from '@/domain/dates';
import type { Recommendation } from '@/domain/recommend';
import { haptic } from '@/services/haptics';
import { useApp } from './store';
import { toast } from './toast';

export async function addToCalendar(
  recommendation: Pick<Recommendation, 'template' | 'startMs' | 'endMs'>,
  options: { reminderMin?: number | null; quiet?: boolean } = {},
): Promise<void> {
  const app = useApp.getState();
  haptic('success');
  const item = await app.scheduleWorkout({
    template: recommendation.template,
    startMs: recommendation.startMs,
    endMs: recommendation.endMs,
    reminderMin: options.reminderMin !== undefined ? options.reminderMin : app.prefs.calendar.reminderMin,
  });
  if (options.quiet) return;
  const when = `${relativeDayLabel(item.date)} ${formatTime(item.startMs)}`;
  if (item.calendar?.source === 'google') toast(`Added to Google Calendar: ${when}.`, { tone: 'success' });
  else if (item.calendar?.source === 'demo') toast(`Added to the demo calendar: ${when}.`, { tone: 'success' });
  else toast(`Planned for ${when}. It goes into Google Calendar when you refresh the connection.`, { tone: 'info', duration: 5000 });
}

