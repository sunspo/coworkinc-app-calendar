import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "mailflare-association-meetings-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	stdin: {
		contents: `
			export { parseAgenda, serializeAgenda, formatAgendaText, agendaFromInput } from "./src/system/lib/calendar/agenda.ts";
			export { isMeetingOfficer, calendarRoleCanManage, actorSeesAllAssociationCalendars } from "./src/system/lib/calendar/meeting-permissions.ts";
		`,
		resolveDir: root,
		sourcefile: "association-meetings-test-entry.js",
	},
	outfile: join(outDir, "meetings.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	logLevel: "silent",
});

const { parseAgenda, serializeAgenda, formatAgendaText, agendaFromInput, isMeetingOfficer, calendarRoleCanManage, actorSeesAllAssociationCalendars } = await import(pathToFileURL(join(outDir, "meetings.mjs")).href);

test("legacy agenda text becomes items and formats as a numbered notice", () => {
	const items = parseAgenda("Call to order\nApprove minutes");
	assert.equal(items.length, 2);
	assert.equal(items[0].title, "Call to order");
	assert.equal(formatAgendaText("Call to order\nApprove minutes"), "1. Call to order\n\n2. Approve minutes");
});

test("structured agenda JSON round-trips each item", () => {
	const stored = serializeAgenda([{ id: "agi_1", title: "Budget", details: "Reserve study" }]);
	assert.deepEqual(parseAgenda(stored), [{ id: "agi_1", title: "Budget", details: "Reserve study" }]);
	assert.equal(formatAgendaText(stored), "1. Budget\nReserve study");
});

test("create input keeps each agenda item", () => {
	let n = 0;
	const items = agendaFromInput({ agendaItems: [{ title: "Open session" }, { title: "  " }, { title: "Adjourn", details: "Next month" }] }, () => `agi_${++n}`);
	assert.deepEqual(items, [
		{ id: "agi_1", title: "Open session", details: "" },
		{ id: "agi_2", title: "Adjourn", details: "Next month" },
	]);
});

test("board, officer, and manager association roles can manage meetings", () => {
	assert.equal(isMeetingOfficer({ id: "1", role: "user", associationRole: "board" }), true);
	assert.equal(isMeetingOfficer({ id: "1", role: "user", associationRole: "officer" }), true);
	assert.equal(isMeetingOfficer({ id: "1", role: "user", associationRole: "manager" }), true);
	assert.equal(isMeetingOfficer({ id: "1", role: "user", associationRole: "member_inspect" }), false);
	assert.equal(isMeetingOfficer({ id: "1", role: "user", associationRole: "none" }), false);
	assert.equal(actorSeesAllAssociationCalendars({ id: "1", role: "admin" }), true);
	assert.equal(actorSeesAllAssociationCalendars({ id: "1", role: "user", associationRole: "board" }), true);
	assert.equal(actorSeesAllAssociationCalendars({ id: "1", role: "user", associationRole: "member_inspect" }), false);
});

test("calendar edit and manage still grant meeting management", () => {
	assert.equal(calendarRoleCanManage("edit"), true);
	assert.equal(calendarRoleCanManage("manage"), true);
	assert.equal(calendarRoleCanManage("view"), false);
	assert.equal(calendarRoleCanManage(null), false);
});
