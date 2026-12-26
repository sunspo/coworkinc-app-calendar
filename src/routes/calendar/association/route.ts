import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { associationCalendarMembers, associationCalendars } from "@mailflare/plugin-sdk/host/db/schema";
import { newId } from "@mailflare/plugin-sdk/host/lib/ids";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { hasValidSessionMutationOrigin } from "@mailflare/plugin-sdk/host/lib/auth/origin";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { listAssociationCalendarsForUser } from "../../../system/lib/calendar/association-access";
import { isMissingTableError } from "@mailflare/plugin-sdk/host/lib/database-errors";

async function getHandler(request: Request) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:read");
	if (error) return error;
	try {
		return NextResponse.json({ calendars: await listAssociationCalendarsForUser(getDb(env), user) });
	} catch (err) {
		if (isMissingTableError(err)) return NextResponse.json({ calendars: [] });
		throw err;
	}
}

async function postHandler(request: Request) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	if (!hasValidSessionMutationOrigin(request) && request.headers.get("Authorization") == null) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	if (user.role !== "admin") return NextResponse.json({ error: "Only an administrator can create an association calendar" }, { status: 403 });
	const body = await request.json().catch(() => ({})) as { name?: string; noticeDays?: number };
	if (!body.name?.trim()) return NextResponse.json({ error: "Enter a calendar name" }, { status: 400 });
	const id = newId("acl");
	const db = getDb(env);
	await db.insert(associationCalendars).values({ id, name: body.name.trim(), ownerUserId: user.id, noticeDays: Math.max(4, body.noticeDays ?? 4), createdAt: new Date() });
	await db.insert(associationCalendarMembers).values({ id: newId("acm"), calendarId: id, userId: user.id, role: "manage" });
	return NextResponse.json({ id }, { status: 201 });
}

export const GET = appGate("app-calendar", getHandler);
export const POST = appGate("app-calendar", postHandler);
