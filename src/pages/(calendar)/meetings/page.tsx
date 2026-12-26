"use client";

import { useEffect, useState } from "react";
import { Button, Input, PageHeader, Panel, Select, Textarea } from "@mailflare/plugin-sdk/host/design-system";
import { authFetch } from "@mailflare/plugin-sdk/host/lib/auth/client";
import { useLanguage } from "@mailflare/plugin-sdk/host/components/language-provider";
import { useCurrentUser } from "@mailflare/plugin-sdk/host/hooks/use-current-user";

type Calendar = { id: string; name: string; noticeDays: number };
type Meeting = { eventId: string; meetingType: string; agenda: string; noticeSentAt: string | null; minutesDueAt: string | null; packetItemId: string | null; minutesItemId: string | null; event: { title: string; startsAt: string } };
type Member = { userId: string; role: string; email: string; name: string };

export default function AssociationMeetingsPage() {
	const { t } = useLanguage();
	const user = useCurrentUser();
	const [calendars, setCalendars] = useState<Calendar[]>([]);
	const [meetings, setMeetings] = useState<Meeting[]>([]);
	const [members, setMembers] = useState<Member[]>([]);
	const [calendarId, setCalendarId] = useState("");
	const [title, setTitle] = useState("");
	const [startsAt, setStartsAt] = useState("");
	const [endsAt, setEndsAt] = useState("");
	const [meetingType, setMeetingType] = useState("open");
	const [agenda, setAgenda] = useState("");
	const [memberUserId, setMemberUserId] = useState("");
	const [memberRole, setMemberRole] = useState<"view" | "edit" | "manage">("view");
	const [error, setError] = useState<string | null>(null);

	async function load() {
		const [calendarResponse, meetingResponse] = await Promise.all([authFetch("/api/calendar/association"), authFetch("/api/calendar/meetings")]);
		if (calendarResponse.ok) {
			const data = await calendarResponse.json() as { calendars: Calendar[] };
			setCalendars(data.calendars ?? []);
			const nextId = calendarId || data.calendars[0]?.id || "";
			if (nextId) {
				setCalendarId(nextId);
				const membersResponse = await authFetch(`/api/calendar/association/${nextId}`);
				if (membersResponse.ok) setMembers(((await membersResponse.json()) as { members: Member[] }).members ?? []);
			}
		}
		if (meetingResponse.ok) {
			const data = await meetingResponse.json() as { meetings: Meeting[] };
			setMeetings(data.meetings ?? []);
		}
	}

	useEffect(() => {
		void Promise.all([authFetch("/api/calendar/association"), authFetch("/api/calendar/meetings")]).then(async ([calendarResponse, meetingResponse]) => {
			if (calendarResponse.ok) {
				const data = await calendarResponse.json() as { calendars: Calendar[] };
				setCalendars(data.calendars ?? []);
				const nextId = calendarId || data.calendars[0]?.id || "";
				if (nextId) {
					setCalendarId(nextId);
					const membersResponse = await authFetch(`/api/calendar/association/${nextId}`);
					if (membersResponse.ok) setMembers(((await membersResponse.json()) as { members: Member[] }).members ?? []);
				}
			}
			if (meetingResponse.ok) {
				const data = await meetingResponse.json() as { meetings: Meeting[] };
				setMeetings(data.meetings ?? []);
			}
		});
	}, [calendarId]);

	async function createCalendar() {
		await authFetch("/api/calendar/association", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: t("calendar.association") }) });
		await load();
	}

	async function createMeeting(event: React.FormEvent) {
		event.preventDefault();
		setError(null);
		const response = await authFetch("/api/calendar/meetings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ calendarId, title, startsAt, endsAt, meetingType, agenda }) });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.meetingFailed"));
		else await load();
	}

	async function patchMeeting(eventId: string, body: Record<string, unknown>) {
		const response = await authFetch(`/api/calendar/meetings/${eventId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.meetingFailed"));
		else await load();
	}

	async function addMember(event: React.FormEvent) {
		event.preventDefault();
		if (!calendarId || !memberUserId.trim()) return;
		await authFetch(`/api/calendar/association/${calendarId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: memberUserId.trim(), role: memberRole }) });
		setMemberUserId("");
		await load();
	}

	return (
		<div className="flex h-full min-h-0 flex-col md:pr-4">
			<div className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-t-3xl bg-surface">
			<div className="flex min-h-[4.25rem] shrink-0 items-center border-b border-line px-5 py-3">
				<h1 className="text-xl font-normal text-fg max-md:text-lg">{t("calendar.association")}</h1>
			</div>
			<div className="mx-auto w-full max-w-5xl space-y-6 px-5 py-6">
			<PageHeader title={t("calendar.association")} description={t("calendar.meetingsHelp")} className="mb-0 mt-0" />
			{calendars.length === 0 && user?.role === "admin" && <Button type="button" onClick={() => void createCalendar()}>{t("calendar.createAssociation")}</Button>}
			{user?.role === "admin" && calendarId && (
				<Panel className="space-y-2 p-4">
					<p className="font-medium text-fg">{t("calendar.members")}</p>
					{members.map((member) => <p key={member.userId} className="text-sm text-fg-muted">{member.name} · {member.email} · {member.role}</p>)}
					<form className="flex flex-wrap gap-2" onSubmit={(event) => void addMember(event)}>
						<Input value={memberUserId} onChange={(event) => setMemberUserId(event.target.value)} placeholder={t("drive.memberUserId")} />
						<Select value={memberRole} onChange={(event) => setMemberRole(event.target.value as typeof memberRole)}>
							<option value="view">{t("drive.roleView")}</option>
							<option value="edit">{t("drive.roleEdit")}</option>
							<option value="manage">{t("drive.roleManage")}</option>
						</Select>
						<Button type="submit">{t("drive.addMember")}</Button>
					</form>
				</Panel>
			)}
			<Panel className="space-y-3 p-4">
				<form className="grid gap-2" onSubmit={(event) => void createMeeting(event)}>
					<Select value={calendarId} onChange={(event) => setCalendarId(event.target.value)}>
						{calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
					</Select>
					<Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("calendar.meetingTitle")} />
					<Input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
					<Input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
					<Select value={meetingType} onChange={(event) => setMeetingType(event.target.value)}>
						<option value="open">{t("calendar.meetingOpen")}</option>
						<option value="executive">{t("calendar.meetingExecutive")}</option>
						<option value="emergency">{t("calendar.meetingEmergency")}</option>
						<option value="committee">{t("calendar.meetingCommittee")}</option>
					</Select>
					<Textarea value={agenda} onChange={(event) => setAgenda(event.target.value)} placeholder={t("calendar.agenda")} />
					{error && <p className="text-sm text-danger">{error}</p>}
					<Button type="submit">{t("calendar.createMeeting")}</Button>
				</form>
			</Panel>
			{meetings.map((meeting) => (
				<Panel key={meeting.eventId} className="space-y-2 p-4">
					<p className="font-medium text-fg">{meeting.event.title}</p>
					<p className="text-sm text-fg-muted">{meeting.meetingType} · {meeting.event.startsAt}</p>
					<p className="whitespace-pre-wrap text-sm">{meeting.agenda}</p>
					{meeting.minutesDueAt && <p className="text-sm text-fg-muted">{t("calendar.minutesDue")}: {meeting.minutesDueAt}</p>}
					{meeting.noticeSentAt && <p className="text-sm text-fg-muted">{t("calendar.noticeSent")}: {meeting.noticeSentAt}</p>}
					{meeting.packetItemId && <p className="text-sm"><a className="text-accent" href={`/drive/document/${meeting.packetItemId}`}>{t("calendar.packet")}</a></p>}
					{meeting.minutesItemId && <p className="text-sm"><a className="text-accent" href={`/drive/document/${meeting.minutesItemId}`}>{t("calendar.minutes")}</a></p>}
					<div className="flex flex-wrap gap-2">
						<Button type="button" onClick={() => void patchMeeting(meeting.eventId, { sendNotice: true })}>{t("calendar.sendNotice")}</Button>
						<Button type="button" onClick={() => void patchMeeting(meeting.eventId, { filePacket: true })}>{t("calendar.filePacket")}</Button>
						<Button type="button" onClick={() => void patchMeeting(meeting.eventId, { fileMinutes: true })}>{t("calendar.fileMinutes")}</Button>
					</div>
				</Panel>
			))}
			</div>
			</div>
		</div>
	);
}
