export type AssociationActor = { id: string; role: string; associationRole?: string | null };

/** Board, officer, and manager offices run association meetings. Matches Mailflare `isOfficerAssociationRole`. */
export function isMeetingOfficer(user: AssociationActor): boolean {
	return user.associationRole === "board" || user.associationRole === "officer" || user.associationRole === "manager";
}

export function calendarRoleCanManage(role: string | null | undefined): boolean {
	return role === "edit" || role === "manage";
}

export function actorSeesAllAssociationCalendars(user: AssociationActor): boolean {
	return user.role === "admin" || isMeetingOfficer(user);
}
