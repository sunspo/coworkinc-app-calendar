import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { calendarMeetings } from "@mailflare/plugin-sdk/host/db/schema";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { getService } from "@mailflare/plugin-sdk/host/lib/apps/registers";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { createAuditLog } from "@mailflare/plugin-sdk/host/lib/mailboxes/audit";
import { escapeHtml, formatAgendaText } from "../../../../system/lib/calendar/agenda";
import { loadMeetingAccess, meetingWriteError, mutationOriginError } from "../../../../system/lib/calendar/meeting-route";
import { isMeetingType, meetingsService } from "../../../../system/lib/calendar/meetings-service";

type RecordsService = { fileDocument(env: unknown, input: { ownerUserId: string; parentId: string | null; name: string; html: string; folderClass?: "inspectable" | "board" | "withheld" }): Promise<{ id: string }> };
type NoticesService = { sendNotice(env: unknown, user: unknown, input: { kind: "individual" | "general"; subject: string; bodyHtml: string }): Promise<{ batchId: string }> };

async function getHandler(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:read");
	if (error) return error;
	const { eventId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "read");
	if ("error" in access && access.error) return access.error;
	return NextResponse.json({ meeting: { ...access.meeting, canManage: access.canManage } });
}

async function patchHandler(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	const originError = mutationOriginError(request);
	if (originError) return originError;
	const { eventId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "manage");
	if ("error" in access && access.error) return access.error;
	const meeting = access.meeting!;
	const body = await request.json().catch(() => ({})) as {
		title?: string; startsAt?: string; endsAt?: string; location?: string; meetingType?: string;
		agenda?: string; agendaItems?: Array<{ title?: string; details?: string }>;
		packetItemId?: string; minutesItemId?: string; noticeSent?: boolean; sendNotice?: boolean; filePacket?: boolean; fileMinutes?: boolean;
	};
	try {
		if (body.sendNotice) {
			const notices = await getService<NoticesService>(env, "notices.v1");
			if (!notices) return NextResponse.json({ error: "Notices are not available" }, { status: 409 });
			const agenda = typeof body.agenda === "string" ? formatAgendaText(body.agenda) : meeting.agenda;
			const html = `<p>${escapeHtml(meeting.event.title)}</p><p>${escapeHtml(meeting.event.startsAt.toISOString())}</p><p>${escapeHtml(meeting.event.location ?? "")}</p><pre>${escapeHtml(agenda)}</pre>`;
			await notices.sendNotice(env, user, { kind: "general", subject: `Meeting notice: ${meeting.event.title}`, bodyHtml: html });
			await meetingsService.markNoticeSent(env, eventId);
		}
		const patch: { packetItemId?: string; minutesItemId?: string } = {};
		if (typeof body.packetItemId === "string") patch.packetItemId = body.packetItemId;
		if (typeof body.minutesItemId === "string") patch.minutesItemId = body.minutesItemId;
		if (body.filePacket || body.fileMinutes) {
			const records = await getService<RecordsService>(env, "records.v1");
			if (!records) return NextResponse.json({ error: "Records drive is not available" }, { status: 409 });
			if (body.filePacket) {
				const filed = await records.fileDocument(env, { ownerUserId: user.id, parentId: null, name: `Packet: ${meeting.event.title}`, html: `<h1>Agenda</h1><pre>${escapeHtml(meeting.agenda)}</pre>`, folderClass: meeting.meetingType === "executive" ? "withheld" : "board" });
				patch.packetItemId = filed.id;
			}
			if (body.fileMinutes) {
				const filed = await records.fileDocument(env, { ownerUserId: user.id, parentId: null, name: `Minutes: ${meeting.event.title}`, html: `<h1>Minutes</h1><p>${escapeHtml(meeting.event.title)}</p>`, folderClass: meeting.meetingType === "executive" ? "withheld" : "inspectable" });
				patch.minutesItemId = filed.id;
			}
		}
		const wantsMeetingEdit = body.title !== undefined || body.startsAt !== undefined || body.endsAt !== undefined || body.location !== undefined || body.meetingType !== undefined || body.agenda !== undefined || body.agendaItems !== undefined;
		if (wantsMeetingEdit) {
			await meetingsService.updateMeeting(env, eventId, {
				title: body.title,
				startsAt: body.startsAt,
				endsAt: body.endsAt,
				location: body.location,
				meetingType: isMeetingType(body.meetingType) ? body.meetingType : undefined,
				agenda: body.agenda,
				agendaItems: body.agendaItems,
				...patch,
			});
		} else if (Object.keys(patch).length) {
			await getDb(env).update(calendarMeetings).set(patch).where(eq(calendarMeetings.eventId, eventId));
		}
		if (body.noticeSent) await meetingsService.markNoticeSent(env, eventId);
		await createAuditLog(env, { actorUserId: user.id, action: "calendar.meeting", metadata: { eventId, updated: true } });
		const updated = await meetingsService.getMeeting(env, eventId);
		return NextResponse.json({ ok: true, meeting: updated });
	} catch (err) {
		return meetingWriteError(err);
	}
}

async function deleteHandler(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	const originError = mutationOriginError(request);
	if (originError) return originError;
	const { eventId } = await params;
	const access = await loadMeetingAccess(env, user, eventId, "manage");
	if ("error" in access && access.error) return access.error;
	try {
		await meetingsService.deleteMeeting(env, eventId);
		await createAuditLog(env, { actorUserId: user.id, action: "calendar.meeting", metadata: { eventId, deleted: true } });
		return NextResponse.json({ ok: true });
	} catch (err) {
		return meetingWriteError(err);
	}
}

export const GET = appGate("app-calendar", getHandler);
export const PATCH = appGate("app-calendar", patchHandler);
export const DELETE = appGate("app-calendar", deleteHandler);
