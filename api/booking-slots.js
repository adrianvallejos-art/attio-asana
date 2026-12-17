/**
 * GET /api/booking-slots
 * Query params: trainerId, date (YYYY-MM-DD), duration (minutes: 30|60|90)
 *
 * Returns available UTC timestamps for the requested trainer/date/duration,
 * excluding slots that overlap with existing calendar events.
 */
import { trainers } from '../config/trainers.js';
import { getFreeBusy } from './_googleCalendarHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { trainerId, date, duration } = req.query;

  if (!trainerId || !date || !duration) {
    return res.status(400).json({ error: 'Missing required params: trainerId, date, duration' });
  }

  const durationMins = parseInt(duration, 10);
  if (![30, 60, 90].includes(durationMins)) {
    return res.status(400).json({ error: 'duration must be 30, 60, or 90' });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  }

  const trainer = trainers.find((t) => t.id === trainerId);
  if (!trainer) {
    return res.status(404).json({ error: `Trainer "${trainerId}" not found` });
  }

  // Check if this date is an available weekday for the trainer (using their timezone)
  const dayIndex = getDayIndexInTimezone(date, trainer.timezone);
  if (!trainer.availability.weekdays.includes(dayIndex)) {
    return res.status(200).json({
      trainer: pick(trainer),
      date,
      duration: durationMins,
      slots: [],
    });
  }

  const { startHour, endHour } = trainer.availability;
  const dayStartUTC = localHourToUTC(date, startHour, trainer.timezone);
  const dayEndUTC = localHourToUTC(date, endHour, trainer.timezone);

  // Fetch busy slots from Google Calendar
  let busySlots = [];
  try {
    const freeBusy = await getFreeBusy(
      [trainer.calendarId],
      dayStartUTC.toISOString(),
      dayEndUTC.toISOString()
    );
    busySlots = freeBusy[trainer.calendarId] || [];
  } catch (err) {
    console.error('[booking-slots] getFreeBusy error:', err.message);
    // Continue without conflict-checking rather than blocking all bookings
  }

  // Generate candidate slots every `durationMins` within the workday
  const slots = [];
  let cursor = new Date(dayStartUTC);

  while (cursor < dayEndUTC) {
    const slotEnd = new Date(cursor.getTime() + durationMins * 60 * 1000);
    if (slotEnd > dayEndUTC) break;

    const overlaps = busySlots.some((b) => cursor < b.end && slotEnd > b.start);
    if (!overlaps) slots.push(cursor.toISOString());

    cursor = slotEnd;
  }

  return res.status(200).json({
    trainer: pick(trainer),
    date,
    duration: durationMins,
    slots,
  });
}

/** Returns public trainer info (no internal fields) */
function pick(trainer) {
  return { id: trainer.id, name: trainer.name, title: trainer.title, timezone: trainer.timezone };
}

/**
 * Returns day-of-week index (0=Sun … 6=Sat) for a YYYY-MM-DD date
 * interpreted in the given IANA timezone.
 */
function getDayIndexInTimezone(dateStr, timezone) {
  // Use noon UTC so that timezone shifts don't cross the day boundary
  const noon = new Date(`${dateStr}T12:00:00Z`);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' })
    .formatToParts(noon);
  const short = parts.find((p) => p.type === 'weekday')?.value;
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(short);
}

/**
 * Convert a local hour (e.g. 9 = 09:00) on a given date in an IANA timezone to a UTC Date.
 * Handles DST correctly by correcting from an approximation.
 */
function localHourToUTC(dateStr, hour, timezone) {
  // Start with the date at midnight UTC + desired hour as a first approximation
  const approx = new Date(`${dateStr}T${String(hour).padStart(2, '0')}:00:00Z`);

  // Get what local time this UTC instant actually represents in the target timezone
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(approx).map((p) => [p.type, p.value]));
  const localH = Number(parts.hour);
  const localM = Number(parts.minute);

  // Compute correction: we want `hour:00` local but we're at `localH:localM` local
  const diffMs = ((hour - localH) * 60 - localM) * 60 * 1000;
  return new Date(approx.getTime() + diffMs);
}
