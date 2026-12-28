"use client";

import { useEffect, useState } from "react";
import { Button, Input, PageHeader, Panel, Select, Textarea, confirmDestructive } from "@mailflare/plugin-sdk/host/design-system";
import { authFetch } from "@mailflare/plugin-sdk/host/lib/auth/client";
import { useLanguage } from "@mailflare/plugin-sdk/host/components/language-provider";
import { useCurrentUser } from "@mailflare/plugin-sdk/host/hooks/use-current-user";

type Calendar = { id: string; name: string; noticeDays: number };
type AgendaItem = { id: string; title: string; details: string };
type Meeting = {
	eventId: string;
	meetingType: string;
	agenda: string;
	agendaItems: AgendaItem[];
	noticeSentAt: string | null;
	minutesDueAt: string | null;
	packetItemId: string | null;
	minutesItemId: string | null;
	canManage?: boolean;
	event: { title: string; startsAt: string; endsAt: string; location: string };
};
type Member = { userId: string; role: string; email: string; name: string };

function toLocalInput(value: string) {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	const pad = (part: number) => String(part).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AssociationMeetingsPage() {
	const { t } = useLanguage();
	const user = useCurrentUser();
	const [calendars, setCalendars] = useState<Calendar[]>([]);
	const [meetings, setMeetings] = useState<Meeting[]>([]);
	const [members, setMembers] = useState<Member[]>([]);
	const [canCreate, setCanCreate] = useState(false);
	const [calendarId, setCalendarId] = useState("");
	const [title, setTitle] = useState("");
	const [startsAt, setStartsAt] = useState("");
	const [endsAt, setEndsAt] = useState("");
	const [location, setLocation] = useState("");
	const [meetingType, setMeetingType] = useState("open");
	const [agendaTitle, setAgendaTitle] = useState("");
	const [agendaDetails, setAgendaDetails] = useState("");
	const [draftItems, setDraftItems] = useState<Array<{ title: string; details: string }>>([]);
	const [memberUserId, setMemberUserId] = useState("");
	const [memberRole, setMemberRole] = useState<"view" | "edit" | "manage">("view");
	const [error, setError] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editTitle, setEditTitle] = useState("");
	const [editStartsAt, setEditStartsAt] = useState("");
	const [editEndsAt, setEditEndsAt] = useState("");
	const [editLocation, setEditLocation] = useState("");
	const [editType, setEditType] = useState("open");
	const [itemDrafts, setItemDrafts] = useState<Record<string, { title: string; details: string }>>({});
	const [newItemTitle, setNewItemTitle] = useState<Record<string, string>>({});
	const [newItemDetails, setNewItemDetails] = useState<Record<string, string>>({});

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
			const data = await meetingResponse.json() as { meetings: Meeting[]; canCreate?: boolean };
			setMeetings(data.meetings ?? []);
			setCanCreate(data.canCreate === true);
		}
	}

	useEffect(() => {
		void load();
	}, [calendarId]);

	async function createCalendar() {
		await authFetch("/api/calendar/association", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: t("calendar.association") }) });
		await load();
	}

	function addDraftItem() {
		if (!agendaTitle.trim()) return;
		setDraftItems((items) => [...items, { title: agendaTitle.trim(), details: agendaDetails.trim() }]);
		setAgendaTitle("");
		setAgendaDetails("");
	}

	async function createMeeting(event: React.FormEvent) {
		event.preventDefault();
		setError(null);
		const agendaItems = agendaTitle.trim() ? [...draftItems, { title: agendaTitle.trim(), details: agendaDetails.trim() }] : draftItems;
		const response = await authFetch("/api/calendar/meetings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ calendarId, title, startsAt, endsAt, location, meetingType, agendaItems }) });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.meetingFailed"));
		else {
			setTitle("");
			setStartsAt("");
			setEndsAt("");
			setLocation("");
			setDraftItems([]);
			setAgendaTitle("");
			setAgendaDetails("");
			await load();
		}
	}

	async function patchMeeting(eventId: string, body: Record<string, unknown>) {
		const response = await authFetch(`/api/calendar/meetings/${eventId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.meetingFailed"));
		else await load();
	}

	function startEdit(meeting: Meeting) {
		setEditingId(meeting.eventId);
		setEditTitle(meeting.event.title);
		setEditStartsAt(toLocalInput(meeting.event.startsAt));
		setEditEndsAt(toLocalInput(meeting.event.endsAt));
		setEditLocation(meeting.event.location ?? "");
		setEditType(meeting.meetingType);
		setItemDrafts(Object.fromEntries(meeting.agendaItems.map((item) => [item.id, { title: item.title, details: item.details }])));
	}

	async function saveMeeting(eventId: string) {
		await patchMeeting(eventId, { title: editTitle, startsAt: editStartsAt, endsAt: editEndsAt, location: editLocation, meetingType: editType });
		setEditingId(null);
	}

	async function deleteMeeting(eventId: string) {
		if (!await confirmDestructive("Delete this meeting?")) return;
		const response = await authFetch(`/api/calendar/meetings/${eventId}`, { method: "DELETE" });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.deleteFailed"));
		else await load();
	}

	async function saveAgendaItem(eventId: string, itemId: string) {
		const draft = itemDrafts[itemId];
		if (!draft) return;
		const response = await authFetch(`/api/calendar/meetings/${eventId}/agenda/${itemId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.meetingFailed"));
		else await load();
	}

	async function deleteAgendaItem(eventId: string, itemId: string) {
		if (!await confirmDestructive("Delete this agenda item?")) return;
		const response = await authFetch(`/api/calendar/meetings/${eventId}/agenda/${itemId}`, { method: "DELETE" });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.deleteFailed"));
		else await load();
	}

	async function addAgendaItem(eventId: string) {
		const titleValue = newItemTitle[eventId]?.trim() ?? "";
		if (!titleValue) return;
		const response = await authFetch(`/api/calendar/meetings/${eventId}/agenda`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: titleValue, details: newItemDetails[eventId] ?? "" }) });
		const data = await response.json().catch(() => ({})) as { error?: string };
		if (!response.ok) setError(data.error ?? t("calendar.meetingFailed"));
		else {
			setNewItemTitle((current) => ({ ...current, [eventId]: "" }));
			setNewItemDetails((current) => ({ ...current, [eventId]: "" }));
			await load();
		}
	}

	async function addMember(event: React.FormEvent) {
		event.preventDefault();
		if (!calendarId || !memberUserId.trim()) return;
		await authFetch(`/api/calendar/association/${calendarId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: memberUserId.trim(), role: memberRole }) });
		setMemberUserId("");
		await load();
	}

	const meetingTypes = (
		<>
			<option value="open">{t("calendar.meetingOpen")}</option>
			<option value="executive">{t("calendar.meetingExecutive")}</option>
			<option value="emergency">{t("calendar.meetingEmergency")}</option>
			<option value="committee">{t("calendar.meetingCommittee")}</option>
		</>
	);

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
			{canCreate && (
			<Panel className="space-y-3 p-4">
				<form className="grid gap-2" onSubmit={(event) => void createMeeting(event)}>
					<Select value={calendarId} onChange={(event) => setCalendarId(event.target.value)}>
						{calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}
					</Select>
					<Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("calendar.meetingTitle")} />
					<Input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
					<Input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
					<Input value={location} onChange={(event) => setLocation(event.target.value)} placeholder={t("calendar.location")} />
					<Select value={meetingType} onChange={(event) => setMeetingType(event.target.value)}>
						{meetingTypes}
					</Select>
					<p className="text-sm font-medium text-fg">{t("calendar.agenda")}</p>
					{draftItems.map((item, index) => (
						<div key={`${item.title}-${index}`} className="flex items-start justify-between gap-2 text-sm">
							<p>{index + 1}. {item.title}{item.details ? ` — ${item.details}` : ""}</p>
							<Button type="button" onClick={() => setDraftItems((items) => items.filter((_, itemIndex) => itemIndex !== index))}>{t("common.delete")}</Button>
						</div>
					))}
					<Input value={agendaTitle} onChange={(event) => setAgendaTitle(event.target.value)} placeholder={t("calendar.agenda")} />
					<Textarea value={agendaDetails} onChange={(event) => setAgendaDetails(event.target.value)} placeholder={t("calendar.agenda")} />
					<Button type="button" onClick={addDraftItem}>{t("common.save")}</Button>
					{error && <p className="text-sm text-danger">{error}</p>}
					<Button type="submit">{t("calendar.createMeeting")}</Button>
				</form>
			</Panel>
			)}
			{error && !canCreate && <p className="text-sm text-danger">{error}</p>}
			{meetings.map((meeting) => (
				<Panel key={meeting.eventId} className="space-y-2 p-4">
					{editingId === meeting.eventId ? (
						<div className="grid gap-2">
							<Input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} placeholder={t("calendar.meetingTitle")} />
							<Input type="datetime-local" value={editStartsAt} onChange={(event) => setEditStartsAt(event.target.value)} />
							<Input type="datetime-local" value={editEndsAt} onChange={(event) => setEditEndsAt(event.target.value)} />
							<Input value={editLocation} onChange={(event) => setEditLocation(event.target.value)} placeholder={t("calendar.location")} />
							<Select value={editType} onChange={(event) => setEditType(event.target.value)}>{meetingTypes}</Select>
							<div className="flex flex-wrap gap-2">
								<Button type="button" onClick={() => void saveMeeting(meeting.eventId)}>{t("common.save")}</Button>
								<Button type="button" onClick={() => setEditingId(null)}>{t("common.cancel")}</Button>
							</div>
						</div>
					) : (
						<>
							<p className="font-medium text-fg">{meeting.event.title}</p>
							<p className="text-sm text-fg-muted">{meeting.meetingType} · {meeting.event.startsAt}{meeting.event.location ? ` · ${meeting.event.location}` : ""}</p>
						</>
					)}
					<div className="space-y-2">
						<p className="text-sm font-medium text-fg">{t("calendar.agenda")}</p>
						{(meeting.agendaItems ?? []).map((item, index) => (
							<div key={item.id} className="space-y-1 rounded-xl border border-line p-3">
								{meeting.canManage ? (
									<>
										<Input value={itemDrafts[item.id]?.title ?? item.title} onChange={(event) => setItemDrafts((current) => ({ ...current, [item.id]: { title: event.target.value, details: current[item.id]?.details ?? item.details } }))} />
										<Textarea value={itemDrafts[item.id]?.details ?? item.details} onChange={(event) => setItemDrafts((current) => ({ ...current, [item.id]: { title: current[item.id]?.title ?? item.title, details: event.target.value } }))} />
										<div className="flex flex-wrap gap-2">
											<Button type="button" onClick={() => void saveAgendaItem(meeting.eventId, item.id)}>{t("common.save")}</Button>
											<Button type="button" onClick={() => void deleteAgendaItem(meeting.eventId, item.id)}>{t("common.delete")}</Button>
										</div>
									</>
								) : (
									<p className="whitespace-pre-wrap text-sm">{index + 1}. {item.title}{item.details ? `\n${item.details}` : ""}</p>
								)}
							</div>
						))}
						{meeting.canManage && (
							<div className="grid gap-2">
								<Input value={newItemTitle[meeting.eventId] ?? ""} onChange={(event) => setNewItemTitle((current) => ({ ...current, [meeting.eventId]: event.target.value }))} placeholder={t("calendar.agenda")} />
								<Textarea value={newItemDetails[meeting.eventId] ?? ""} onChange={(event) => setNewItemDetails((current) => ({ ...current, [meeting.eventId]: event.target.value }))} placeholder={t("calendar.agenda")} />
								<Button type="button" onClick={() => void addAgendaItem(meeting.eventId)}>{t("common.save")}</Button>
							</div>
						)}
					</div>
					{meeting.minutesDueAt && <p className="text-sm text-fg-muted">{t("calendar.minutesDue")}: {meeting.minutesDueAt}</p>}
					{meeting.noticeSentAt && <p className="text-sm text-fg-muted">{t("calendar.noticeSent")}: {meeting.noticeSentAt}</p>}
					{meeting.packetItemId && <p className="text-sm"><a className="text-accent" href={`/drive/document/${meeting.packetItemId}`}>{t("calendar.packet")}</a></p>}
					{meeting.minutesItemId && <p className="text-sm"><a className="text-accent" href={`/drive/document/${meeting.minutesItemId}`}>{t("calendar.minutes")}</a></p>}
					{meeting.canManage && (
					<div className="flex flex-wrap gap-2">
						<Button type="button" onClick={() => startEdit(meeting)}>{t("common.edit")}</Button>
						<Button type="button" onClick={() => void deleteMeeting(meeting.eventId)}>{t("common.delete")}</Button>
						<Button type="button" onClick={() => void patchMeeting(meeting.eventId, { sendNotice: true })}>{t("calendar.sendNotice")}</Button>
						<Button type="button" onClick={() => void patchMeeting(meeting.eventId, { filePacket: true })}>{t("calendar.filePacket")}</Button>
						<Button type="button" onClick={() => void patchMeeting(meeting.eventId, { fileMinutes: true })}>{t("calendar.fileMinutes")}</Button>
					</div>
					)}
				</Panel>
			))}
			</div>
			</div>
		</div>
	);
}
