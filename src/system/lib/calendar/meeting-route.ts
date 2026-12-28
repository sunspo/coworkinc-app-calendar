import { NextResponse } from "next/server";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { hasValidSessionMutationOrigin } from "@mailflare/plugin-sdk/host/lib/auth/origin";
import { associationCalendarRole } from "./association-access";
import { calendarRoleCanManage, type AssociationActor } from "./meeting-permissions";
import { meetingsService } from "./meetings-service";

export function mutationOriginError(request: Request) {
	if (!hasValidSessionMutationOrigin(request) && request.headers.get("Authorization") == null) {
		return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	}
	return null;
}

export async function loadMeetingAccess(env: CloudflareEnv, user: AssociationActor, eventId: string, need: "read" | "manage") {
	const meeting = await meetingsService.getMeeting(env, eventId);
	if (!meeting) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
	const role = await associationCalendarRole(getDb(env), user, meeting.calendarId);
	if (!role) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
	if (need === "manage" && !calendarRoleCanManage(role)) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
	return { meeting, role, canManage: calendarRoleCanManage(role) };
}

export function meetingWriteError(error: unknown) {
	const message = error instanceof Error ? error.message : "Could not save the meeting";
	const status = message === "Not found" || message === "Agenda item not found" ? 404 : 400;
	return NextResponse.json({ error: message }, { status });
}
