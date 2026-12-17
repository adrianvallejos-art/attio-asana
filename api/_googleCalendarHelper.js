import { google } from 'googleapis';

function getOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('[GCal] Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REFRESH_TOKEN');
  }

  const auth = new google.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  return auth;
}

/**
 * Query free/busy intervals for one or more calendar IDs.
 * Returns a map: { calendarId: [{ start, end }, ...] }
 */
export async function getFreeBusy(calendarIds, timeMin, timeMax) {
  const auth = getOAuthClient();
  const calendar = google.calendar({ version: 'v3', auth });

  const res = await calendar.freebusy.query({
    requestBody: {
      timeMin: timeMin instanceof Date ? timeMin.toISOString() : timeMin,
      timeMax: timeMax instanceof Date ? timeMax.toISOString() : timeMax,
      items: calendarIds.map((id) => ({ id })),
    },
  });

  const calendars = res.data.calendars || {};
  const result = {};
  for (const [id, data] of Object.entries(calendars)) {
    result[id] = (data.busy || []).map((b) => ({
      start: new Date(b.start),
      end: new Date(b.end),
    }));
  }
  return result;
}

/**
 * Create a Google Calendar event and invite all attendees.
 * Returns the created event object (includes htmlLink).
 */
export async function createCalendarEvent({
  summary,
  description,
  startISO,
  endISO,
  attendees,
  organizerCalendarId = 'primary',
}) {
  const auth = getOAuthClient();
  const calendar = google.calendar({ version: 'v3', auth });

  const res = await calendar.events.insert({
    calendarId: organizerCalendarId,
    sendUpdates: 'all', // sends email invitations to all attendees
    requestBody: {
      summary,
      description,
      start: { dateTime: startISO },
      end: { dateTime: endISO },
      attendees: attendees.map((email) => ({ email })),
      conferenceData: {
        createRequest: {
          requestId: `booking-${Date.now()}`,
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      },
    },
    conferenceDataVersion: 1,
  });

  return res.data;
}
