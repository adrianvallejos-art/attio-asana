/**
 * Trainer definitions for the booking system.
 * Edit this file to add/remove/update trainers and their availability.
 *
 * availability.startHour / endHour: in the trainer's own timezone (24h format).
 * availability.weekdays: 0=Sun, 1=Mon, ..., 6=Sat
 */
export const trainers = [
  {
    id: 'trainer-1',
    name: 'Trainer Uno',
    title: 'Customer Success Manager',
    email: 'trainer1@atomchat.io',
    calendarId: 'trainer1@atomchat.io', // Google Calendar ID (usually = email)
    timezone: 'America/Mexico_City',
    avatar: null, // URL to photo, or null for initials fallback
    availability: {
      weekdays: [1, 2, 3, 4, 5], // Mon–Fri
      startHour: 9,
      endHour: 17,
    },
  },
  {
    id: 'trainer-2',
    name: 'Trainer Dos',
    title: 'Solutions Engineer',
    email: 'trainer2@atomchat.io',
    calendarId: 'trainer2@atomchat.io',
    timezone: 'America/Bogota',
    avatar: null,
    availability: {
      weekdays: [1, 2, 3, 4, 5],
      startHour: 8,
      endHour: 16,
    },
  },
];
