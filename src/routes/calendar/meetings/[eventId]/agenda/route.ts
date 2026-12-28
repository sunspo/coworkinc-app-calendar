import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { createAuditLog } from "@mailflare/plugin-sdk/host/lib/mailboxes/audit";
import { loadMeetingAccess, meetingWriteError, mutationOriginError } from "../../../../../system/lib/calendar/meeting-route";
import { meetingsService } from "../../../../../system/lib/calendar/meetings-service";

async function getHandler(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:read");
	if (error) return error;
	const { eventId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "read");
	if ("error" in access && access.error) return access.error;
	return NextResponse.json({ agendaItems: access.meeting!.agendaItems, canManage: access.canManage });
}

async function postHandler(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	const originError = mutationOriginError(request);
	if (originError) return originError;
	const { eventId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "manage");
	if ("error" in access && access.error) return access.error;
	const body = await request.json().catch(() => ({})) as { title?: string; details?: string };
	try {
		const item = await meetingsService.addAgendaItem(env, eventId, body);
		await createAuditLog(env, { actorUserId: user.id, action: "calendar.meeting", metadata: { eventId, agendaItemId: item.id, created: true } });
		return NextResponse.json({ item }, { status: 201 });
	} catch (err) {
		return meetingWriteError(err);
	}
}

export const GET = appGate("app-calendar", getHandler);
export const POST = appGate("app-calendar", postHandler);
