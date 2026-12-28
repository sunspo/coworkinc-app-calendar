import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { associationCalendars, calendarEvents, calendarMeetings } from "@mailflare/plugin-sdk/host/db/schema";
import { newId } from "@mailflare/plugin-sdk/host/lib/ids";
import { isMissingTableError } from "@mailflare/plugin-sdk/host/lib/database-errors";
import { noticeDaysFor } from "./association-access";
import { agendaFromInput, formatAgendaText, parseAgenda, serializeAgenda, type AgendaItem } from "./agenda";

export const MEETING_TYPES = ["open", "executive", "emergency", "committee"] as const;
export type MeetingType = (typeof MEETING_TYPES)[number];

export function isMeetingType(value: unknown): value is MeetingType {
	return typeof value === "string" && (MEETING_TYPES as readonly string[]).includes(value);
}

function minutesDueAtFor(meetingType: MeetingType, endsAt: Date) {
	return meetingType === "executive" ? null : new Date(endsAt.getTime() + 30 * 24 * 60 * 60_000);
}

function assertNoticeWindow(meetingType: MeetingType, startsAt: Date, noticeDays: number, agendaItems: AgendaItem[]) {
	if (Number.isNaN(startsAt.getTime())) throw new Error("Enter a valid meeting start");
	if (meetingType !== "emergency" && startsAt.getTime() > Date.now() && startsAt.getTime() - Date.now() < noticeDaysFor(meetingType, noticeDays) * 24 * 60 * 60_000) {
		throw new Error(`Board meeting notice requires ${noticeDaysFor(meetingType, noticeDays)} days`);
	}
	if (meetingType !== "emergency" && agendaItems.length === 0) throw new Error("An agenda is required on the meeting notice");
}

async function meetingWithEvent(env: CloudflareEnv, eventId: string) {
	const db = getDb(env);
	const [meeting] = await db.select().from(calendarMeetings).where(eq(calendarMeetings.eventId, eventId)).limit(1);
	if (!meeting) return null;
	const [event] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, eventId)).limit(1);
	if (!event) return null;
	const agendaItems = parseAgenda(meeting.agenda);
	return { ...meeting, agenda: formatAgendaText(meeting.agenda), agendaItems, event };
}

async function writeAgenda(env: CloudflareEnv, eventId: string, items: AgendaItem[]) {
	const db = getDb(env);
	const stored = serializeAgenda(items);
	await db.update(calendarMeetings).set({ agenda: stored }).where(eq(calendarMeetings.eventId, eventId));
	await db.update(calendarEvents).set({ description: formatAgendaText(stored) }).where(eq(calendarEvents.id, eventId));
	return items;
}

export const meetingsService = {
	async createMeeting(env: CloudflareEnv, input: { calendarId: string; title: string; startsAt: string; endsAt: string; meetingType?: MeetingType; agenda?: string; agendaItems?: Array<{ title?: string; details?: string }>; location?: string }) {
		const db = getDb(env);
		const [calendar] = await db.select().from(associationCalendars).where(eq(associationCalendars.id, input.calendarId)).limit(1);
		if (!calendar) throw new Error("Association calendar not found");
		const meetingType = input.meetingType && isMeetingType(input.meetingType) ? input.meetingType : "open";
		const startsAt = new Date(input.startsAt);
		const endsAt = new Date(input.endsAt);
		if (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) throw new Error("Enter a title and valid event times");
		const agendaItems = agendaFromInput(input, () => newId("agi"));
		assertNoticeWindow(meetingType, startsAt, calendar.noticeDays, agendaItems);
		const eventId = newId("evt");
		const storedAgenda = serializeAgenda(agendaItems);
		await db.insert(calendarEvents).values({
			id: eventId, userId: calendar.ownerUserId, title: input.title, description: formatAgendaText(storedAgenda), location: input.location ?? "",
			startsAt, endsAt, color: "blue", repeat: "none",
		});
		const minutesDueAt = minutesDueAtFor(meetingType, endsAt);
		await db.insert(calendarMeetings).values({ eventId, calendarId: calendar.id, meetingType, agenda: storedAgenda, minutesDueAt });
		return { eventId, minutesDueAt };
	},
	async listUpcoming(env: CloudflareEnv, from = new Date(), to = new Date(Date.now() + 60 * 24 * 60 * 60_000)) {
		try {
			const db = getDb(env);
			const meetings = await db.select().from(calendarMeetings);
			const events = await db.select().from(calendarEvents).where(and(gte(calendarEvents.startsAt, from), lte(calendarEvents.startsAt, to)));
			return meetings.flatMap((meeting) => {
				const event = events.find((row) => row.id === meeting.eventId);
				return event ? [{ ...meeting, agenda: formatAgendaText(meeting.agenda), agendaItems: parseAgenda(meeting.agenda), event }] : [];
			});
		} catch (error) {
			if (isMissingTableError(error)) return [];
			throw error;
		}
	},
	async listMeetings(env: CloudflareEnv) {
		try {
			const db = getDb(env);
			const meetings = await db.select().from(calendarMeetings);
			const events = await db.select().from(calendarEvents);
			return meetings.flatMap((meeting) => {
				const event = events.find((row) => row.id === meeting.eventId);
				return event ? [{ ...meeting, agenda: formatAgendaText(meeting.agenda), agendaItems: parseAgenda(meeting.agenda), event }] : [];
			}).sort((a, b) => a.event.startsAt.getTime() - b.event.startsAt.getTime());
		} catch (error) {
			if (isMissingTableError(error)) return [];
			throw error;
		}
	},
	async getMeeting(env: CloudflareEnv, eventId: string) {
		try {
			return await meetingWithEvent(env, eventId);
		} catch (error) {
			if (isMissingTableError(error)) return null;
			throw error;
		}
	},
	async updateMeeting(env: CloudflareEnv, eventId: string, input: { title?: string; startsAt?: string; endsAt?: string; location?: string; meetingType?: MeetingType; agenda?: string; agendaItems?: Array<{ title?: string; details?: string }>; packetItemId?: string; minutesItemId?: string }) {
		const db = getDb(env);
		const current = await meetingWithEvent(env, eventId);
		if (!current) throw new Error("Not found");
		const [calendar] = await db.select().from(associationCalendars).where(eq(associationCalendars.id, current.calendarId)).limit(1);
		if (!calendar) throw new Error("Association calendar not found");
		const meetingType = input.meetingType && isMeetingType(input.meetingType) ? input.meetingType : current.meetingType as MeetingType;
		const startsAt = input.startsAt ? new Date(input.startsAt) : current.event.startsAt;
		const endsAt = input.endsAt ? new Date(input.endsAt) : current.event.endsAt;
		if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) throw new Error("Enter a title and valid event times");
		const agendaItems = input.agendaItems !== undefined || typeof input.agenda === "string" ? agendaFromInput(input, () => newId("agi")) : current.agendaItems;
		if (input.startsAt || input.meetingType) assertNoticeWindow(meetingType, startsAt, calendar.noticeDays, agendaItems);
		else if (meetingType !== "emergency" && agendaItems.length === 0) throw new Error("An agenda is required on the meeting notice");
		const title = input.title?.trim() || current.event.title;
		const location = typeof input.location === "string" ? input.location : current.event.location;
		const storedAgenda = serializeAgenda(agendaItems);
		await db.update(calendarEvents).set({ title, location, startsAt, endsAt, description: formatAgendaText(storedAgenda) }).where(eq(calendarEvents.id, eventId));
		await db.update(calendarMeetings).set({
			meetingType,
			agenda: storedAgenda,
			minutesDueAt: minutesDueAtFor(meetingType, endsAt),
			...(typeof input.packetItemId === "string" ? { packetItemId: input.packetItemId } : {}),
			...(typeof input.minutesItemId === "string" ? { minutesItemId: input.minutesItemId } : {}),
		}).where(eq(calendarMeetings.eventId, eventId));
		return meetingWithEvent(env, eventId);
	},
	async deleteMeeting(env: CloudflareEnv, eventId: string) {
		const db = getDb(env);
		const current = await meetingWithEvent(env, eventId);
		if (!current) throw new Error("Not found");
		await db.delete(calendarMeetings).where(eq(calendarMeetings.eventId, eventId));
		await db.delete(calendarEvents).where(eq(calendarEvents.id, eventId));
		return { ok: true };
	},
	async addAgendaItem(env: CloudflareEnv, eventId: string, input: { title?: string; details?: string }) {
		const current = await meetingWithEvent(env, eventId);
		if (!current) throw new Error("Not found");
		const title = input.title?.trim() ?? "";
		if (!title) throw new Error("Enter an agenda item");
		const item = { id: newId("agi"), title, details: input.details?.trim() ?? "" };
		await writeAgenda(env, eventId, [...current.agendaItems, item]);
		return item;
	},
	async updateAgendaItem(env: CloudflareEnv, eventId: string, itemId: string, input: { title?: string; details?: string }) {
		const current = await meetingWithEvent(env, eventId);
		if (!current) throw new Error("Not found");
		const index = current.agendaItems.findIndex((item) => item.id === itemId);
		if (index < 0) throw new Error("Agenda item not found");
		const title = typeof input.title === "string" ? input.title.trim() : current.agendaItems[index].title;
		if (!title) throw new Error("Enter an agenda item");
		const next = current.agendaItems.map((item, itemIndex) => itemIndex === index ? { ...item, title, details: typeof input.details === "string" ? input.details : item.details } : item);
		await writeAgenda(env, eventId, next);
		return next[index];
	},
	async deleteAgendaItem(env: CloudflareEnv, eventId: string, itemId: string) {
		const current = await meetingWithEvent(env, eventId);
		if (!current) throw new Error("Not found");
		if (!current.agendaItems.some((item) => item.id === itemId)) throw new Error("Agenda item not found");
		const next = current.agendaItems.filter((item) => item.id !== itemId);
		if (current.meetingType !== "emergency" && next.length === 0) throw new Error("An agenda is required on the meeting notice");
		await writeAgenda(env, eventId, next);
		return { ok: true };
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
