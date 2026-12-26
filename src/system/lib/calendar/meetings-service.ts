import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { associationCalendars, calendarEvents, calendarMeetings } from "@mailflare/plugin-sdk/host/db/schema";
import { newId } from "@mailflare/plugin-sdk/host/lib/ids";
import { isMissingTableError } from "@mailflare/plugin-sdk/host/lib/database-errors";
import { noticeDaysFor } from "./association-access";

export const meetingsService = {
	async createMeeting(env: CloudflareEnv, input: { calendarId: string; title: string; startsAt: string; endsAt: string; meetingType?: "open" | "executive" | "emergency" | "committee"; agenda?: string; location?: string }) {
		const db = getDb(env);
		const [calendar] = await db.select().from(associationCalendars).where(eq(associationCalendars.id, input.calendarId)).limit(1);
		if (!calendar) throw new Error("Association calendar not found");
		const meetingType = input.meetingType ?? "open";
		const startsAt = new Date(input.startsAt);
		const endsAt = new Date(input.endsAt);
		const days = noticeDaysFor(meetingType, calendar.noticeDays);
		if (meetingType !== "emergency" && startsAt.getTime() - Date.now() < days * 24 * 60 * 60_000) {
			throw new Error(`Board meeting notice requires ${days} days`);
		}
		if (meetingType !== "emergency" && !input.agenda?.trim()) throw new Error("An agenda is required on the meeting notice");
		const eventId = newId("evt");
		await db.insert(calendarEvents).values({
			id: eventId, userId: calendar.ownerUserId, title: input.title, description: input.agenda ?? "", location: input.location ?? "",
			startsAt, endsAt, color: "blue", repeat: "none",
		});
		const minutesDueAt = meetingType === "executive" ? null : new Date(endsAt.getTime() + 30 * 24 * 60 * 60_000);
		await db.insert(calendarMeetings).values({ eventId, calendarId: calendar.id, meetingType, agenda: input.agenda ?? "", minutesDueAt });
		return { eventId, minutesDueAt };
	},
	async listUpcoming(env: CloudflareEnv, from = new Date(), to = new Date(Date.now() + 60 * 24 * 60 * 60_000)) {
		try {
			const db = getDb(env);
			const meetings = await db.select().from(calendarMeetings);
			const events = await db.select().from(calendarEvents).where(and(gte(calendarEvents.startsAt, from), lte(calendarEvents.startsAt, to)));
			return meetings.flatMap((meeting) => {
				const event = events.find((row) => row.id === meeting.eventId);
				return event ? [{ ...meeting, event }] : [];
			});
		} catch (error) {
			if (isMissingTableError(error)) return [];
			throw error;
		}
	},
	async minutesDue(env: CloudflareEnv, now = new Date()) {
		try {
			const rows = await getDb(env).select().from(calendarMeetings).where(and(isNull(calendarMeetings.minutesItemId), lte(calendarMeetings.minutesDueAt, new Date(now.getTime() + 30 * 24 * 60 * 60_000))));
			return rows.filter((row) => row.minutesDueAt);
		} catch (error) {
			if (isMissingTableError(error)) return [];
			throw error;
		}
	},
	async attachPacket(env: CloudflareEnv, eventId: string, packetItemId: string) {
		await getDb(env).update(calendarMeetings).set({ packetItemId }).where(eq(calendarMeetings.eventId, eventId));
	},
	async markNoticeSent(env: CloudflareEnv, eventId: string) {
		await getDb(env).update(calendarMeetings).set({ noticeSentAt: new Date() }).where(eq(calendarMeetings.eventId, eventId));
	},
};
