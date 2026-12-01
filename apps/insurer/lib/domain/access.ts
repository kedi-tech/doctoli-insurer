/**
 * The portal's navigation, per role.
 *
 * Decision: every screen is visible to both roles. An agent who cannot see
 * the bordereaux cannot answer a pharmacy asking "when am I paid?", so hiding
 * them only moves the question to somebody else's desk. Instead, the two
 * screens whose actions are administrator-only (Bordereaux: generating a
 * settlement; Réseau: managing establishments) are marked read-only for an
 * agent. The actions themselves are refused by the mock API (`canSettle`,
 * `canManageNetwork`), so the marker is information, not the protection.
 */

import { canManageNetwork, canSettle, type InsurerRole, type Permission } from '@/lib/domain/permissions';

export type NavKey =
  | 'dashboard'
  | 'members'
  | 'authorisations'
  | 'claims'
  | 'alerts'
  | 'batches'
  | 'network'
  | 'companies';

export type NavItem = { key: NavKey; href: string; label: string; readOnly: boolean };

const ITEMS: { key: NavKey; href: string; label: string; write?: (role: InsurerRole) => Permission }[] = [
  { key: 'dashboard', href: '/', label: 'Tableau de bord' },
  { key: 'members', href: '/assures', label: 'Assurés' },
  { key: 'authorisations', href: '/autorisations', label: 'Autorisations' },
  { key: 'claims', href: '/reclamations', label: 'Réclamations' },
  { key: 'alerts', href: '/alertes', label: 'Alertes' },
  { key: 'batches', href: '/bordereaux', label: 'Bordereaux', write: canSettle },
  { key: 'network', href: '/reseau', label: 'Réseau', write: canManageNetwork },
  { key: 'companies', href: '/entreprises', label: 'Entreprises' },
];

export function navItems(role: InsurerRole): NavItem[] {
  return ITEMS.map(({ key, href, label, write }) => ({
    key,
    href,
    label,
    readOnly: write ? !write(role).allowed : false,
  }));
}
