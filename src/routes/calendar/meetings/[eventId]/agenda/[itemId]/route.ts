import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { createAuditLog } from "@mailflare/plugin-sdk/host/lib/mailboxes/audit";
import { loadMeetingAccess, meetingWriteError, mutationOriginError } from "../../../../../../system/lib/calendar/meeting-route";
import { meetingsService } from "../../../../../../system/lib/calendar/meetings-service";

async function getHandler(request: Request, { params }: { params: Promise<{ eventId: string; itemId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:read");
	if (error) return error;
	const { eventId, itemId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "read");
	if ("error" in access && access.error) return access.error;
	const item = access.meeting!.agendaItems.find((row) => row.id === itemId);
	if (!item) return NextResponse.json({ error: "Agenda item not found" }, { status: 404 });
	return NextResponse.json({ item, canManage: access.canManage });
}

async function patchHandler(request: Request, { params }: { params: Promise<{ eventId: string; itemId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	const originError = mutationOriginError(request);
	if (originError) return originError;
	const { eventId, itemId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "manage");
	if ("error" in access && access.error) return access.error;
	const body = await request.json().catch(() => ({})) as { title?: string; details?: string };
	try {
		const item = await meetingsService.updateAgendaItem(env, eventId, itemId, body);
		await createAuditLog(env, { actorUserId: user.id, action: "calendar.meeting", metadata: { eventId, agendaItemId: itemId, updated: true } });
		return NextResponse.json({ item });
	} catch (err) {
		return meetingWriteError(err);
	}
}

async function deleteHandler(request: Request, { params }: { params: Promise<{ eventId: string; itemId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	const originError = mutationOriginError(request);
	if (originError) return originError;
	const { eventId, itemId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "manage");
	if ("error" in access && access.error) return access.error;
	try {
		await meetingsService.deleteAgendaItem(env, eventId, itemId);
		await createAuditLog(env, { actorUserId: user.id, action: "calendar.meeting", metadata: { eventId, agendaItemId: itemId, deleted: true } });
		return NextResponse.json({ ok: true });
	} catch (err) {
		return meetingWriteError(err);
	}
}

export const GET = appGate("app-calendar", getHandler);
export const PATCH = appGate("app-calendar", patchHandler);
export const DELETE = appGate("app-calendar", deleteHandler);
