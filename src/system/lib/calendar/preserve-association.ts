import { and, eq, ne } from "drizzle-orm";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { associationCalendars, calendarEvents, calendarMeetings, users } from "@mailflare/plugin-sdk/host/db/schema";
import { isMissingTableError } from "@mailflare/plugin-sdk/host/lib/database-errors";

export async function preserveAssociationCalendars(env: CloudflareEnv, userId: string) {
	const db = getDb(env);
	try {
		const calendars = await db.select().from(associationCalendars).where(eq(associationCalendars.ownerUserId, userId));
		if (!calendars.length) return;
		const [successor] = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), ne(users.id, userId))).limit(1);
		if (!successor) return;
		await db.update(associationCalendars).set({ ownerUserId: successor.id }).where(eq(associationCalendars.ownerUserId, userId));
		const meetings = await db.select().from(calendarMeetings);
		for (const meeting of meetings.filter((row) => calendars.some((calendar) => calendar.id === row.calendarId))) {
			await db.update(calendarEvents).set({ userId: successor.id }).where(eq(calendarEvents.id, meeting.eventId));
		}
	} catch (error) {
		if (!isMissingTableError(error)) throw error;
	}
}
