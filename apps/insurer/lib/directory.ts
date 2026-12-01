/**
 * Who may sign in to the insurer portal, and which insurer each of them works for.
 *
 * The account is a member of the insurer's staff, never the insurer as such: a
 * claims agent and an administrator sign in with their own number and land on
 * their own insurer's portfolio. Which insurer they look at is a property of
 * the account, not a choice in the UI — an agent at Mutuelle Démo Conakry
 * cannot reach Assurance Démo Kaloum's members by any route this app offers.
 *
 * Companies (entreprises souscriptrices) have no account here at all: they are
 * data inside the portal, never users of it.
 *
 * Stands in for the staff registry the real API will own. Insurer ids match the
 * patient, clinic and pharmacy mocks (`ins-mdc`, `ins-adk`).
 */

import { InsurerRole } from '@/lib/domain/permissions';

export type Insurer = { id: string; name: string };

export const INSURERS: Insurer[] = [
  { id: 'ins-mdc', name: 'Mutuelle Démo Conakry' },
  { id: 'ins-adk', name: 'Assurance Démo Kaloum' },
];

export type StaffAccount = {
  id: string;
  /** The credential: possession of this SIM is what proves identity. */
  phone: string;
  name: string;
  role: InsurerRole;
  /** The one insurer this account works for; every list is scoped to it. */
  insurerId: string;
};

export const STAFF: StaffAccount[] = [
  {
    id: 'stf-djiguinee',
    phone: '622331100',
    name: 'Ansoumane Djiguinee',
    role: InsurerRole.AGENT,
    insurerId: 'ins-mdc',
  },
  {
    id: 'stf-kolie',
    phone: '655442211',
    name: 'Jean Claude Kolie',
    role: InsurerRole.ADMIN,
    insurerId: 'ins-mdc',
  },
];

export function insurerById(id: string): Insurer | undefined {
  return INSURERS.find((insurer) => insurer.id === id);
}

/** Undefined for a number nobody registered: the sign-in screen says so plainly. */
export function findStaffByPhone(phone: string): StaffAccount | undefined {
  return STAFF.find((account) => account.phone === phone);
}

export function findStaffById(id: string): StaffAccount | undefined {
  return STAFF.find((account) => account.id === id);
}
