import { and, eq } from "drizzle-orm";
import { associationCalendarMembers, associationCalendars } from "@mailflare/plugin-sdk/host/db/schema";
import { isMissingTableError } from "@mailflare/plugin-sdk/host/lib/database-errors";
import { actorSeesAllAssociationCalendars, isMeetingOfficer, type AssociationActor } from "./meeting-permissions";

export type { AssociationActor };
export { actorSeesAllAssociationCalendars, calendarRoleCanManage, isMeetingOfficer } from "./meeting-permissions";
export type AssociationCalendarRole = "view" | "edit" | "manage";

export async function listAssociationCalendarsForUser(db: ReturnType<typeof import("@mailflare/plugin-sdk/host/db").getDb>, user: AssociationActor) {
	try {
		const calendars = await db.select().from(associationCalendars);
		if (actorSeesAllAssociationCalendars(user)) return calendars;
		const memberships = await db.select().from(associationCalendarMembers).where(eq(associationCalendarMembers.userId, user.id));
		const ids = new Set(memberships.map((row) => row.calendarId));
		return calendars.filter((calendar) => ids.has(calendar.id) || calendar.ownerUserId === user.id);
	} catch (error) {
		if (isMissingTableError(error)) return [];
		throw error;
	}
}

export async function associationCalendarRole(db: ReturnType<typeof import("@mailflare/plugin-sdk/host/db").getDb>, user: AssociationActor, calendarId: string): Promise<AssociationCalendarRole | null> {
	if (user.role === "admin") return "manage";
	try {
		const [calendar] = await db.select().from(associationCalendars).where(eq(associationCalendars.id, calendarId)).limit(1);
		if (!calendar) return null;
		if (isMeetingOfficer(user) || calendar.ownerUserId === user.id) return "manage";
		const [member] = await db.select().from(associationCalendarMembers).where(and(eq(associationCalendarMembers.calendarId, calendarId), eq(associationCalendarMembers.userId, user.id))).limit(1);
		return (member?.role as AssociationCalendarRole | undefined) ?? null;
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
