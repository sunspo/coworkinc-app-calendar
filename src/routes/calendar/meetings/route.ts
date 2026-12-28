import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { associationCalendarRole, listAssociationCalendarsForUser } from "../../../system/lib/calendar/association-access";
import { calendarRoleCanManage } from "../../../system/lib/calendar/meeting-permissions";
import { mutationOriginError } from "../../../system/lib/calendar/meeting-route";
import { isMeetingType, meetingsService } from "../../../system/lib/calendar/meetings-service";
import { createAuditLog } from "@mailflare/plugin-sdk/host/lib/mailboxes/audit";

async function getHandler(request: Request) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:read");
	if (error) return error;
	const db = getDb(env);
	const calendars = await listAssociationCalendarsForUser(db, user);
	const allowed = new Set(calendars.map((calendar) => calendar.id));
	const roles = new Map<string, string | null>();
	for (const calendar of calendars) roles.set(calendar.id, await associationCalendarRole(db, user, calendar.id));
	const meetings = (await meetingsService.listMeetings(env)).filter((meeting) => allowed.has(meeting.calendarId)).map((meeting) => ({
		...meeting,
		canManage: calendarRoleCanManage(roles.get(meeting.calendarId)),
	}));
	const minutesDue = (await meetingsService.minutesDue(env)).filter((meeting) => allowed.has(meeting.calendarId));
	const canCreate = calendars.some((calendar) => calendarRoleCanManage(roles.get(calendar.id)));
	return NextResponse.json({ meetings, minutesDue, canCreate });
}

async function postHandler(request: Request) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	const originError = mutationOriginError(request);
	if (originError) return originError;
	const body = await request.json().catch(() => ({})) as { calendarId?: string; title?: string; startsAt?: string; endsAt?: string; meetingType?: string; agenda?: string; agendaItems?: Array<{ title?: string; details?: string }>; location?: string };
	if (!body.calendarId || !body.title || !body.startsAt || !body.endsAt) return NextResponse.json({ error: "Enter a calendar, title, and times" }, { status: 400 });
	const role = await associationCalendarRole(getDb(env), user, body.calendarId);
	if (!calendarRoleCanManage(role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	try {
		const created = await meetingsService.createMeeting(env, { calendarId: body.calendarId, title: body.title, startsAt: body.startsAt, endsAt: body.endsAt, meetingType: isMeetingType(body.meetingType) ? body.meetingType : undefined, agenda: body.agenda, agendaItems: body.agendaItems, location: body.location });
		await createAuditLog(env, { actorUserId: user.id, action: "calendar.meeting", metadata: created });
		return NextResponse.json(created, { status: 201 });
	} catch (err) {
		return NextResponse.json({ error: err instanceof Error ? err.message : "Could not create the meeting" }, { status: 400 });
	}
}

export const GET = appGate("app-calendar", getHandler);
export const POST = appGate("app-calendar", postHandler);
