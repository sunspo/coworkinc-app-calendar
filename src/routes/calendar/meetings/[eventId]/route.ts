import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { calendarEvents, calendarMeetings } from "@mailflare/plugin-sdk/host/db/schema";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { hasValidSessionMutationOrigin } from "@mailflare/plugin-sdk/host/lib/auth/origin";
import { getService } from "@mailflare/plugin-sdk/host/lib/apps/registers";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { associationCalendarRole } from "../../../../system/lib/calendar/association-access";
import { meetingsService } from "../../../../system/lib/calendar/meetings-service";

type RecordsService = { fileDocument(env: unknown, input: { ownerUserId: string; parentId: string | null; name: string; html: string; folderClass?: "inspectable" | "board" | "withheld" }): Promise<{ id: string }> };
type NoticesService = { sendNotice(env: unknown, user: unknown, input: { kind: "individual" | "general"; subject: string; bodyHtml: string }): Promise<{ batchId: string }> };

async function patchHandler(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	if (!hasValidSessionMutationOrigin(request) && request.headers.get("Authorization") == null) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const { eventId } = await params;
	const db = getDb(env);
	const [meeting] = await db.select().from(calendarMeetings).where(eq(calendarMeetings.eventId, eventId)).limit(1);
	if (!meeting) return NextResponse.json({ error: "Not found" }, { status: 404 });
	const role = await associationCalendarRole(db, user, meeting.calendarId);
	if (role !== "edit" && role !== "manage") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	const [event] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, eventId)).limit(1);
	const body = await request.json().catch(() => ({})) as { agenda?: string; packetItemId?: string; minutesItemId?: string; noticeSent?: boolean; sendNotice?: boolean; filePacket?: boolean; fileMinutes?: boolean };
	const patch: Record<string, unknown> = {};
	if (typeof body.agenda === "string") patch.agenda = body.agenda;
	if (typeof body.packetItemId === "string") patch.packetItemId = body.packetItemId;
	if (typeof body.minutesItemId === "string") patch.minutesItemId = body.minutesItemId;
	if (body.sendNotice) {
		const notices = await getService<NoticesService>(env, "notices.v1");
		if (!notices) return NextResponse.json({ error: "Notices are not available" }, { status: 409 });
		const agenda = typeof body.agenda === "string" ? body.agenda : meeting.agenda;
		const html = `<p>${event?.title ?? "Board meeting"}</p><p>${event?.startsAt?.toISOString?.() ?? ""}</p><p>${event?.location ?? ""}</p><pre>${agenda}</pre>`;
		await notices.sendNotice(env, user, { kind: "general", subject: `Meeting notice: ${event?.title ?? "Board meeting"}`, bodyHtml: html });
		await meetingsService.markNoticeSent(env, eventId);
	}
	if (body.filePacket || body.fileMinutes) {
		const records = await getService<RecordsService>(env, "records.v1");
		if (!records) return NextResponse.json({ error: "Records drive is not available" }, { status: 409 });
		if (body.filePacket) {
			const filed = await records.fileDocument(env, { ownerUserId: user.id, parentId: null, name: `Packet: ${event?.title ?? "Meeting"}`, html: `<h1>Agenda</h1><pre>${meeting.agenda}</pre>`, folderClass: meeting.meetingType === "executive" ? "withheld" : "board" });
			patch.packetItemId = filed.id;
		}
		if (body.fileMinutes) {
			const filed = await records.fileDocument(env, { ownerUserId: user.id, parentId: null, name: `Minutes: ${event?.title ?? "Meeting"}`, html: `<h1>Minutes</h1><p>${event?.title ?? ""}</p>`, folderClass: meeting.meetingType === "executive" ? "withheld" : "inspectable" });
			patch.minutesItemId = filed.id;
		}
	}
	if (Object.keys(patch).length) await db.update(calendarMeetings).set(patch).where(eq(calendarMeetings.eventId, eventId));
	if (body.noticeSent) await meetingsService.markNoticeSent(env, eventId);
	return NextResponse.json({ ok: true });
}

export const PATCH = appGate("app-calendar", patchHandler);
