import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getEnv } from "@mailflare/plugin-sdk/host/lib/cloudflare";
import { getDb } from "@mailflare/plugin-sdk/host/db";
import { associationCalendarMembers, users } from "@mailflare/plugin-sdk/host/db/schema";
import { newId } from "@mailflare/plugin-sdk/host/lib/ids";
import { authorizeCalendarRequest } from "@mailflare/plugin-sdk/host/lib/calendar/api-auth";
import { appGate } from "@mailflare/plugin-sdk/host/lib/apps/gate";
import { associationCalendarRole } from "../../../../system/lib/calendar/association-access";

async function getHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:read");
	if (error) return error;
	const { id } = await params;
	const db = getDb(env);
	if (!(await associationCalendarRole(db, user, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
	const members = await db.select({ id: associationCalendarMembers.id, userId: associationCalendarMembers.userId, role: associationCalendarMembers.role, email: users.email, name: users.name }).from(associationCalendarMembers).innerJoin(users, eq(users.id, associationCalendarMembers.userId)).where(eq(associationCalendarMembers.calendarId, id));
	return NextResponse.json({ members });
}

async function postHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	if (user.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	const { id } = await params;
	const body = await request.json().catch(() => ({})) as { userId?: string; role?: "view" | "edit" | "manage" };
	if (!body.userId || !body.role) return NextResponse.json({ error: "Choose an account and a role" }, { status: 400 });
	await getDb(env).insert(associationCalendarMembers).values({ id: newId("acm"), calendarId: id, userId: body.userId, role: body.role }).onConflictDoUpdate({
		target: [associationCalendarMembers.calendarId, associationCalendarMembers.userId],
		set: { role: body.role },
	});
	return NextResponse.json({ ok: true });
}

async function deleteHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const env = getEnv();
	const { user, error } = await authorizeCalendarRequest(env, request, "calendar:write");
	if (error) return error;
	if (user.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	const { id } = await params;
	const userId = new URL(request.url).searchParams.get("userId");
	if (!userId) return NextResponse.json({ error: "Account is required" }, { status: 400 });
	await getDb(env).delete(associationCalendarMembers).where(and(eq(associationCalendarMembers.calendarId, id), eq(associationCalendarMembers.userId, userId)));
	return NextResponse.json({ ok: true });
}

export const GET = appGate("app-calendar", getHandler);
export const POST = appGate("app-calendar", postHandler);
export const DELETE = appGate("app-calendar", deleteHandler);
