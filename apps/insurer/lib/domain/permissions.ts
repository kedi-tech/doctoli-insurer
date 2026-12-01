/**
 * What an insurer staff account may do.
 *
 * Both roles see the same portfolio: a claims agent cannot decide on a claim
 * they are not allowed to read. The role gates the two acts that commit the
 * insurer beyond a single file — paying a pharmacy (a bordereau) and changing
 * the care network — and those belong to the administrator.
 *
 * Checked in the mock API (lib/domain/mock-api.ts), not in a screen, so a
 * button added later cannot route around it. Refusals are French because the
 * portal shows them as they are.
 */

export const InsurerRole = { AGENT: 'agent_sinistres', ADMIN: 'admin_assureur' } as const;

export type InsurerRole = (typeof InsurerRole)[keyof typeof InsurerRole];

export type Permission = { allowed: true } | { allowed: false; reason: string };

const ALLOWED: Permission = { allowed: true };
const ADMIN_ONLY: Permission = { allowed: false, reason: 'Réservé à l’administrateur assureur.' };
const UNKNOWN_ROLE: Permission = { allowed: false, reason: 'Rôle inconnu : action refusée.' };

function isRole(role: unknown): role is InsurerRole {
  return role === InsurerRole.AGENT || role === InsurerRole.ADMIN;
}

/** Validate or reject a pharmacy claim. Both roles. */
export function canDecide(role: InsurerRole): Permission {
  return isRole(role) ? ALLOWED : UNKNOWN_ROLE;
}

/** Generate a bordereau and pay a pharmacy. Administrator only. */
export function canSettle(role: InsurerRole): Permission {
  if (!isRole(role)) return UNKNOWN_ROLE;
  return role === InsurerRole.ADMIN ? ALLOWED : ADMIN_ONLY;
}

/** Add, suspend or remove an establishment from the care network. Administrator only. */
export function canManageNetwork(role: InsurerRole): Permission {
  if (!isRole(role)) return UNKNOWN_ROLE;
  return role === InsurerRole.ADMIN ? ALLOWED : ADMIN_ONLY;
}

/** Verify or refuse an enrolment, decide an accord préalable. Both roles. */
export function canVerifyRights(role: InsurerRole): Permission {
  return isRole(role) ? ALLOWED : UNKNOWN_ROLE;
}

export function roleLabel(role: InsurerRole): string {
  return role === InsurerRole.ADMIN ? 'Administrateur assureur' : 'Agent de sinistres';
}
