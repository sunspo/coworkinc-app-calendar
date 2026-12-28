export type AgendaItem = { id: string; title: string; details: string };

type StoredAgenda = { v: 1; items: AgendaItem[] };

function asItem(value: unknown, index: number): AgendaItem | null {
	if (!value || typeof value !== "object") return null;
	const row = value as { id?: unknown; title?: unknown; details?: unknown };
	const title = typeof row.title === "string" ? row.title.trim() : "";
	if (!title) return null;
	const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : `legacy-${index + 1}`;
	const details = typeof row.details === "string" ? row.details : "";
	return { id, title, details };
}

/** Reads structured agenda JSON, or turns a legacy free-text agenda into items. */
export function parseAgenda(raw: string | null | undefined): AgendaItem[] {
	const text = (raw ?? "").trim();
	if (!text) return [];
	if (text.startsWith("{")) {
		try {
			const parsed = JSON.parse(text) as StoredAgenda;
			if (parsed && Array.isArray(parsed.items)) {
				return parsed.items.flatMap((item, index) => {
					const next = asItem(item, index);
					return next ? [next] : [];
				});
			}
		} catch {
			/* fall through to legacy text */
		}
	}
	const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
	if (lines.length <= 1) return [{ id: "legacy-1", title: text, details: "" }];
	return lines.map((line, index) => ({ id: `legacy-${index + 1}`, title: line.replace(/^\d+\.\s*/, ""), details: "" }));
}

export function serializeAgenda(items: AgendaItem[]): string {
	return JSON.stringify({ v: 1, items: items.map((item) => ({ id: item.id, title: item.title.trim(), details: item.details ?? "" })) } satisfies StoredAgenda);
}

export function formatAgendaText(raw: string | null | undefined): string {
	return parseAgenda(raw).map((item, index) => {
		const head = `${index + 1}. ${item.title}`;
		return item.details.trim() ? `${head}\n${item.details.trim()}` : head;
	}).join("\n\n");
}

export function agendaFromInput(input: { agenda?: string; agendaItems?: Array<{ title?: string; details?: string }> }, newId: () => string): AgendaItem[] {
	if (Array.isArray(input.agendaItems)) {
		return input.agendaItems.flatMap((item) => {
			const title = item.title?.trim() ?? "";
			return title ? [{ id: newId(), title, details: item.details?.trim() ?? "" }] : [];
		});
	}
	return parseAgenda(input.agenda).map((item) => ({ ...item, id: item.id.startsWith("legacy-") ? newId() : item.id }));
}

export function escapeHtml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
