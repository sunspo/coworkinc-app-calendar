import { and, eq } from "drizzle-orm";
import { associationCalendarMembers, associationCalendars } from "@mailflare/plugin-sdk/host/db/schema";
import { isMissingTableError } from "@mailflare/plugin-sdk/host/lib/database-errors";

export async function listAssociationCalendarsForUser(db: ReturnType<typeof import("@mailflare/plugin-sdk/host/db").getDb>, user: { id: string; role: string }) {
	try {
		const calendars = await db.select().from(associationCalendars);
		if (user.role === "admin") return calendars;
		const memberships = await db.select().from(associationCalendarMembers).where(eq(associationCalendarMembers.userId, user.id));
		const ids = new Set(memberships.map((row) => row.calendarId));
		return calendars.filter((calendar) => ids.has(calendar.id) || calendar.ownerUserId === user.id);
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

export async function associationCalendarRole(db: ReturnType<typeof import("@mailflare/plugin-sdk/host/db").getDb>, user: { id: string; role: string }, calendarId: string) {
	if (user.role === "admin") return "manage" as const;
	try {
		const [calendar] = await db.select().from(associationCalendars).where(eq(associationCalendars.id, calendarId)).limit(1);
		if (!calendar) return null;
		if (calendar.ownerUserId === user.id) return "manage" as const;
		const [member] = await db.select().from(associationCalendarMembers).where(and(eq(associationCalendarMembers.calendarId, calendarId), eq(associationCalendarMembers.userId, user.id))).limit(1);
		return member?.role ?? null;
	} catch (error) {
		if (isMissingTableError(error)) return null;
		throw error;
	}
}

export function noticeDaysFor(meetingType: "open" | "executive" | "emergency" | "committee", calendarNoticeDays: number) {
	if (meetingType === "emergency") return 0;
	if (meetingType === "executive") return Math.max(2, calendarNoticeDays >= 4 ? 2 : calendarNoticeDays);
	return Math.max(4, calendarNoticeDays);
}
