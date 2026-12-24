import type { Trial } from '@/lib/types';
import { downloadIcs, googleCalendarUrl } from '@/lib/calendar';

/** "Add to calendar: Google Calendar · .ics". Renders nothing once both reminders are past. */
export function CalendarLinks({ trial, label = 'Add to calendar:' }: { trial: Trial; label?: string }) {
  const google = googleCalendarUrl(trial);
  if (!google || trial.decision) return null;
  return (
    <span class="cal" data-testid="calendar-links">
      {label}{' '}
      <a class="cal-link" href={google} target="_blank" rel="noopener noreferrer">
        Google Calendar
      </a>
      {' · '}
      <button type="button" class="cal-link" onClick={() => downloadIcs([trial])}>
        .ics file
      </button>
    </span>
  );
}
