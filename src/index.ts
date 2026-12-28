import { definePlugin, type CalendarServiceV1 } from "@mailflare/plugin-sdk";


/**
 * The Calendar app. Its handlers and screens live in this package (`./routes`, `./pages`); what it does when the system fires an
 * event or a timer is registered here. The system calls these only while the app is built, on and has what it requires.
 */
export default definePlugin({
	id: "app-calendar",
	version: "1.0.3-capri.3",
	mailflare: ">=0.5.0",
	name: "Calendar",
	description: "Calendar, invitations, feeds and reminders.",
	capabilities: [],
	registers: {
		tools: async () => (await import("./tools")).calendarTools,
		"app.badge": async (ctx) => (await import("./system/lib/calendar/badge")).waitingInvitationCount(ctx),
		"dav.areas": [{ area: "calendars", load: async () => (await import("./dav/area")).default }],
		// What other apps (Booking) may ask of Calendar.
		services: {
			"calendar.v1": {
				busyChecker: async (env, hostIds, from, to) => (await import("./system/lib/calendar/booking-service")).hostBusyChecker(env as CloudflareEnv, hostIds, from, to),
				bookEvents: async (env, event, guest, startsAt, endsAt) => (await import("./system/lib/calendar/booking-service")).createBookedCalendarEvents(env as CloudflareEnv, event, guest.name, guest.email, startsAt, endsAt, guest.otherEmails ?? [], guest.notes ?? ""),
				cancelBookedEvents: async (env, event, guest, startsAt, endsAt) => (await import("./system/lib/calendar/booking-service")).cancelBookedCalendarEvents(env as CloudflareEnv, event, guest.name, startsAt, endsAt),
			} satisfies CalendarServiceV1,
			"meetings.v1": {
				createMeeting: async (env, input) => (await import("./system/lib/calendar/meetings-service")).meetingsService.createMeeting(env as CloudflareEnv, input as never),
				listUpcoming: async (env) => (await import("./system/lib/calendar/meetings-service")).meetingsService.listUpcoming(env as CloudflareEnv),
				minutesDue: async (env) => (await import("./system/lib/calendar/meetings-service")).meetingsService.minutesDue(env as CloudflareEnv),
				attachPacket: async (env, eventId, packetItemId) => (await import("./system/lib/calendar/meetings-service")).meetingsService.attachPacket(env as CloudflareEnv, eventId as string, packetItemId as string),
				markNoticeSent: async (env, eventId) => (await import("./system/lib/calendar/meetings-service")).meetingsService.markNoticeSent(env as CloudflareEnv, eventId as string),
			},
		},
		"app.jobs": [
			{ id: "calendar-reminders", name: "Calendar reminders", schedule: "frequent", run: async ({ env, now }) => (await import("./system/lib/calendar/reminders")).runCalendarReminders(env as CloudflareEnv, now) },
		],
		"account.events": [
			{ id: "calendar-association", event: "user.deleted", handler: async ({ env, userId }) => (await import("./system/lib/calendar/preserve-association")).preserveAssociationCalendars(env as CloudflareEnv, userId) },
			{ id: "calendar-transfer", event: "user.transferred", handler: async ({ env, userId, toUserId }) => (await import("@mailflare/plugin-sdk/host/lib/accounts/app-cleanup")).transferCalendarData(env as CloudflareEnv, userId, toUserId!) },
		],
	},
});
