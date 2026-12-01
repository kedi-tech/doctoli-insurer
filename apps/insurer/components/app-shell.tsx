'use client';

import {
  AlertTriangle,
  Building2,
  FileCheck2,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Network,
  ReceiptText,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Avatar, AvatarFallback } from '@doctoli/console-ui/avatar';
import { Button } from '@doctoli/console-ui/button';
import { navItems, type NavKey } from '@/lib/domain/access';
import { roleLabel } from '@/lib/domain/permissions';
import { useSession } from '@/lib/session';
import { useStore } from '@/lib/store';
import { cn } from '@doctoli/console-ui/utils';

const ICONS: Record<NavKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  members: Users,
  authorisations: KeyRound,
  claims: ReceiptText,
  alerts: AlertTriangle,
  batches: FileCheck2,
  network: Network,
  companies: Building2,
};

/**
 * The portal frame: a 240px rail, a docked header naming the insurer every
 * list is scoped to, content on the right.
 *
 * Every screen is listed for both roles. For an agent, the two whose actions
 * are reserved to the administrator (Bordereaux, Réseau) carry a lock and the
 * words "Lecture seule": the agent may read them, the mock API refuses the
 * writes. Not hidden, because an agent still has to answer a pharmacy asking
 * when it will be paid.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, signOut } = useSession();
  const { authorisationRows, claimRows, alerts, members } = useStore();
  const account = session?.account;
  const insurer = session?.insurer;
  if (!account) return null;

  const counts: Partial<Record<NavKey, number>> = {
    members: members.filter((m) => m.status === 'en_attente').length,
    authorisations: authorisationRows.length,
    claims: claimRows.filter((c) => c.status === 'soumise').length,
    alerts: alerts.open.reduce((n, g) => n + g.count, 0),
  };
  const items = navItems(account.role).map((item) => ({
    ...item,
    icon: ICONS[item.key],
    count: counts[item.key] ?? 0,
  }));
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex min-h-screen">
      <aside className="bg-card border-border p-gutter gap-stack-md fixed inset-y-0 left-0 z-50 hidden w-[240px] shrink-0 flex-col border-r md:flex print:hidden">
        <div className="mb-stack-sm flex items-center gap-3 px-3 py-4">
          <div className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
            <ShieldCheck className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-headline-md text-primary leading-none font-bold">DÔCTÔLI</p>
            <p className="text-label-xs text-muted-foreground mt-1 truncate">Portail assureur</p>
          </div>
        </div>

        <nav className="flex flex-col gap-1">
          {items.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                title={item.readOnly ? 'Lecture seule : actions réservées à l’administrateur assureur' : undefined}
                className={cn(
                  'text-label-md flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors duration-200',
                  active
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'text-muted-foreground hover:bg-surface-container-high hover:text-foreground',
                )}
              >
                <item.icon className="size-[18px] shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.readOnly && (
                  <span className="text-label-xs flex items-center gap-1 font-normal">
                    <Lock className="size-3" aria-hidden />
                    <span className="sr-only">Lecture seule</span>
                  </span>
                )}
                {item.count > 0 && (
                  <span
                    className={cn(
                      'tabular text-label-xs flex h-5 min-w-5 items-center justify-center rounded-full px-1.5',
                      active
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-surface-container-high text-on-surface-variant',
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-border mt-auto flex flex-col gap-2 rounded-lg border p-3">
          <div className="flex items-center gap-3">
            <Avatar className="size-9">
              <AvatarFallback className="bg-primary-fixed text-on-primary-fixed text-label-md font-bold">
                {initials(account.name)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="text-body-sm truncate font-semibold">{account.name}</p>
              <p className="text-label-xs text-muted-foreground truncate font-normal">
                {roleLabel(account.role)}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" className="justify-start" onClick={signOut}>
            <LogOut className="size-4" />
            Quitter la session
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:ml-[240px] print:ml-0">
        <header className="bg-surface/85 border-border px-container-margin sticky top-0 z-40 flex h-16 items-center justify-between gap-4 border-b backdrop-blur-md print:hidden">
          <p className="text-body-md text-muted-foreground flex min-w-0 items-center gap-2">
            <ShieldCheck className="size-4 shrink-0" />
            <span className="truncate">{insurer?.name}</span>
          </p>
          <div className="gap-stack-md flex items-center">
            <span className="text-label-xs bg-surface-container-high text-on-surface-variant hidden rounded-full px-2 py-0.5 sm:inline">
              {roleLabel(account.role)}
            </span>
            <Avatar className="size-9">
              <AvatarFallback className="bg-primary-fixed text-on-primary-fixed text-label-md font-bold">
                {initials(account.name)}
              </AvatarFallback>
            </Avatar>
            <Button
              variant="ghost"
              size="icon"
              onClick={signOut}
              aria-label="Quitter la session"
              className="md:hidden"
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </header>

        {/* On a narrow screen the rail becomes a scrollable strip of links. */}
        <nav className="bg-card border-border flex gap-1 overflow-x-auto border-b px-2 py-2 md:hidden print:hidden">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className={cn(
                'text-label-xs flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5',
                isActive(item.href) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
              )}
            >
              <item.icon className="size-4" />
              {item.label}
              {item.readOnly && <Lock className="size-3" aria-label="Lecture seule" />}
            </Link>
          ))}
        </nav>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

/** "Jean Claude Kolie" -> "JCK"; "Ansoumane Djiguinee" -> "AD". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return parts
    .slice(0, 3)
    .map((p) => p[0]!)
    .join('')
    .toUpperCase();
}
