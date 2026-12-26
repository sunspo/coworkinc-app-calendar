import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { associationCalendarRole } from "../../../system/lib/calendar/association-access";
import { meetingsService } from "../../../system/lib/calendar/meetings-service";
import { createAuditLog } from "@mailflare/plugin-sdk/host/lib/mailboxes/audit";

async function getHandler(request: Request) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:read");
	if (error) return error;
	const calendars = await (await import("../../../system/lib/calendar/association-access")).listAssociationCalendarsForUser(getDb(env), user);
	const allowed = new Set(calendars.map((calendar) => calendar.id));
	const meetings = (await meetingsService.listUpcoming(env)).filter((meeting) => allowed.has(meeting.calendarId));
	const minutesDue = (await meetingsService.minutesDue(env)).filter((meeting) => allowed.has(meeting.calendarId));
	return NextResponse.json({ meetings, minutesDue });
}

async function postHandler(request: Request) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	const body = await request.json().catch(() => ({})) as { calendarId?: string; title?: string; startsAt?: string; endsAt?: string; meetingType?: "open" | "executive" | "emergency" | "committee"; agenda?: string; location?: string };
	if (!body.calendarId || !body.title || !body.startsAt || !body.endsAt) return NextResponse.json({ error: "Enter a calendar, title, and times" }, { status: 400 });
	const role = await associationCalendarRole(getDb(env), user, body.calendarId);
	if (role !== "edit" && role !== "manage") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	try {
		const created = await meetingsService.createMeeting(env, { calendarId: body.calendarId, title: body.title, startsAt: body.startsAt, endsAt: body.endsAt, meetingType: body.meetingType, agenda: body.agenda, location: body.location });
		await createAuditLog(env, { actorUserId: user.id, action: "calendar.meeting", metadata: created });
		return NextResponse.json(created, { status: 201 });
	} catch (err) {
		return NextResponse.json({ error: err instanceof Error ? err.message : "Could not create the meeting" }, { status: 400 });
	}
}

export const GET = appGate("app-calendar", getHandler);
export const POST = appGate("app-calendar", postHandler);
