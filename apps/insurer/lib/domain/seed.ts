/**
 * The mock server's data, for both demo insurers.
 *
 * Ids match the other mocks so the same people and places appear everywhere:
 * members are `mem-<memberNumber>` with beneficiaries `<memberNumber>-0/1/2`
 * (patient, clinic and pharmacy mocks), establishments are the patient app's
 * network seed (apps/patient/src/api/mock/network.ts), and the paid claims
 * reuse the pharmacy counter's invoice numbers (DOC-4380, DOC-4391…).
 *
 * The claims are built to show every fraud signal the shared `detectFraud`
 * knows, so the alerts screen has a real case of each:
 *
 * | Signal               | Claims                 | Why                                         |
 * | -------------------- | ---------------------- | ------------------------------------------- |
 * | `multi_pharmacies`   | DOC-4410, DOC-4415     | same ordonnance at Port and Matam           |
 * | `doublon_ordonnance` | DOC-4418, DOC-4419     | same ordonnance twice at Dixinn             |
 * | `plafond_depasse`    | DOC-4421               | takes Diaby Ibrahim past 2 000 000 GNF      |
 * | `ecart_position`     | DOC-4416               | delivered 820 m from the address            |
 * | `frequence_anormale` | DOC-4418, DOC-4419, DOC-4410, DOC-4415 | 4 claims in 5 days          |
 *
 * Submission dates are spread (22, 18, 16, 13, 9, 8, 5, 4 and 0.5 days ago) so
 * the frequency rule fires on that one cluster only: no other 7-day window
 * holds more than three claims. DOC-4421 stays the latest, so it alone crosses
 * the ceiling. Everything from 22 days ago on falls in the same calendar month
 * as `now` = 25 November (the dashboard tests pin that), the two paid claims
 * in October.
 *
 * Handovers: courier scans at the door by default; DOC-4418/4419 used the
 * counter code at Dixinn, DOC-4421 the patient's QR at the Matoto counter, and
 * DOC-4415's scan was captured offline. DOC-4416 follows the Dixinn paediatric
 * voucher, DOC-4410/4415 the Kaloum cardiology voucher.
 *
 * Signals are flags for review; none of these claims is rejected for them.
 *
 * Pure TypeScript, and every date is relative to `now`, so tests pin it.
 */

import { issueVoucher } from '@doctoli/domain/care-voucher';
import { publicOrderId, type PharmacySummary } from '@doctoli/domain/dto';
import { addGnf, bps, gnf, splitCovered, type Bps } from '@doctoli/domain/money';
import type { PartnerEstablishment, WeeklyHours } from '@doctoli/domain/network';
import { fingerprint } from '@doctoli/domain/prescription-checks';
import type { QuoteLine } from '@doctoli/domain/quote';

import type {
  ClaimRecord,
  Company,
  HandoverKind,
  InsurerState,
  MemberRecord,
  ReimbursementBatch,
  RejectionCode,
  VoucherRecord,
} from '@/lib/domain/types';

const DAY_MS = 86_400_000;
const ANNUAL_CEILING = gnf(2_000_000);
const VALID_UNTIL = new Date('2027-12-31T23:59:59Z');

/* ----------------------------------------------------------------- network */

type Range = { open: string; close: string };

function week(weekday: Range[], saturday: Range[] = weekday, sunday: Range[] = []): WeeklyHours {
  return { 0: sunday, 1: weekday, 2: weekday, 3: weekday, 4: weekday, 5: weekday, 6: saturday };
}

const ALL_DAY: Range[] = [{ open: '00:00', close: '24:00' }];
const ALL_WEEK = week(ALL_DAY, ALL_DAY, ALL_DAY);

/** A copy of the patient app's network seed (same ids, names, places and insurers). */
export function seedNetwork(): PartnerEstablishment[] {
  return [
    {
      id: 'est-hop-kaloum',
      kind: 'hopital',
      name: 'Hôpital Démo de Kaloum',
      commune: 'Kaloum',
      address: 'Avenue de la République, Kaloum',
      location: { latitude: 9.5096, longitude: -13.7128 },
      phone: '620 11 22 33',
      specialties: ['Médecine générale', 'Cardiologie', 'Urgences'],
      hours: ALL_WEEK,
      insurerIds: ['ins-mdc', 'ins-adk'],
    },
    {
      id: 'est-hop-dixinn',
      kind: 'hopital',
      name: 'Centre Hospitalier Démo de Dixinn',
      commune: 'Dixinn',
      address: 'Route du Niger, Dixinn',
      location: { latitude: 9.5455, longitude: -13.6749 },
      phone: '621 45 67 89',
      specialties: ['Pédiatrie', 'Gynécologie', 'Médecine générale'],
      hours: week([{ open: '07:30', close: '20:00' }], [{ open: '08:00', close: '14:00' }]),
      insurerIds: ['ins-mdc'],
    },
    {
      id: 'est-cli-ratoma',
      kind: 'clinique',
      name: 'Clinique Démo Ratoma',
      commune: 'Ratoma',
      address: 'Carrefour Hamdallaye, Ratoma',
      location: { latitude: 9.5872, longitude: -13.6431 },
      phone: '622 30 40 50',
      specialties: ['Gynécologie', 'Pédiatrie'],
      hours: week([{ open: '08:00', close: '19:00' }], [{ open: '09:00', close: '13:00' }]),
      insurerIds: ['ins-adk'],
    },
    {
      id: 'est-cli-matam',
      kind: 'clinique',
      name: 'Clinique Démo du Matam',
      commune: 'Matam',
      address: 'Marché Madina, Matam',
      location: { latitude: 9.5387, longitude: -13.6612 },
      phone: '623 10 20 30',
      specialties: ['Cardiologie', 'Médecine générale'],
      hours: week(
        [
          { open: '08:00', close: '12:30' },
          { open: '14:00', close: '18:00' },
        ],
        [],
      ),
      insurerIds: ['ins-mdc', 'ins-adk'],
    },
    {
      id: 'est-cli-matoto',
      kind: 'clinique',
      name: 'Polyclinique Démo de Matoto',
      commune: 'Matoto',
      address: 'Route de l’aéroport, Matoto',
      location: { latitude: 9.5781, longitude: -13.6105 },
      phone: '624 55 66 77',
      specialties: ['Médecine générale', 'Pédiatrie'],
      hours: week([{ open: '08:00', close: '20:00' }]),
      insurerIds: ['ins-mdc'],
    },
    {
      id: 'est-pha-kaloum',
      kind: 'pharmacie',
      name: 'Pharmacie Démo du Port',
      commune: 'Kaloum',
      address: 'Boulevard du Commerce, Kaloum',
      location: { latitude: 9.5142, longitude: -13.7061 },
      phone: '625 12 34 56',
      specialties: [],
      hours: week([{ open: '08:00', close: '21:00' }], [{ open: '09:00', close: '18:00' }]),
      insurerIds: ['ins-mdc', 'ins-adk'],
    },
    {
      id: 'est-pha-dixinn',
      kind: 'pharmacie',
      name: 'Pharmacie Démo de Dixinn',
      commune: 'Dixinn',
      address: 'Dixinn Port, Dixinn',
      location: { latitude: 9.5523, longitude: -13.6801 },
      phone: '626 98 76 54',
      specialties: [],
      hours: week([{ open: '08:00', close: '20:00' }]),
      insurerIds: ['ins-mdc'],
    },
    {
      id: 'est-pha-ratoma',
      kind: 'pharmacie',
      name: 'Pharmacie Démo de Kipé',
      commune: 'Ratoma',
      address: 'Kipé centre, Ratoma',
      location: { latitude: 9.6112, longitude: -13.6488 },
      phone: '627 21 43 65',
      specialties: [],
      hours: week([{ open: '20:00', close: '08:00' }], [{ open: '20:00', close: '08:00' }]),
      insurerIds: ['ins-adk'],
    },
    {
      id: 'est-pha-matam',
      kind: 'pharmacie',
      name: 'Pharmacie Démo de Matam',
      commune: 'Matam',
      address: 'Carrefour Matam, Matam',
      location: { latitude: 9.5341, longitude: -13.6556 },
      phone: '628 33 44 55',
      specialties: [],
      hours: ALL_WEEK,
      insurerIds: ['ins-mdc'],
    },
    {
      id: 'est-pha-matoto',
      kind: 'pharmacie',
      name: 'Pharmacie Démo de Matoto',
      commune: 'Matoto',
      address: 'Marché de Matoto, Matoto',
      location: { latitude: 9.5847, longitude: -13.5982 },
      phone: '629 66 77 88',
      specialties: [],
      hours: week([{ open: '08:00', close: '22:00' }], [{ open: '08:00', close: '22:00' }], [
        { open: '09:00', close: '13:00' },
      ]),
      insurerIds: ['ins-mdc', 'ins-adk'],
    },
  ];
}

/* --------------------------------------------------------------- companies */

export const SEED_COMPANIES: Company[] = [
  { id: 'ent-smd', insurerId: 'ins-mdc', name: 'Société Minière Démo', sector: 'Mines' },
  { id: 'ent-bdg', insurerId: 'ins-mdc', name: 'Banque Démo de Guinée', sector: 'Banque' },
  // Assurance Démo Kaloum's client: never visible from a Mutuelle Démo Conakry account.
  { id: 'ent-pad', insurerId: 'ins-adk', name: 'Port Autonome Démo', sector: 'Transport' },
];

/* ----------------------------------------------------------------- members */

function seedMembers(now: Date): MemberRecord[] {
  const daysAgo = (d: number) => new Date(now.getTime() - d * DAY_MS);
  return [
    {
      id: 'mem-MDC-2026-00417',
      insurerId: 'ins-mdc',
      insurerName: 'Mutuelle Démo Conakry',
      companyId: 'ent-smd',
      companyName: 'Société Minière Démo',
      policyNumber: 'MDC-2026-00417',
      memberNumber: 'MDC-2026-00417',
      validUntil: VALID_UNTIL,
      status: 'verifie',
      annualCeiling: ANNUAL_CEILING,
      // Consumption booked before the claims below (hospital stay earlier in the year).
      consumed: gnf(1_600_000),
      beneficiaries: [
        { id: 'MDC-2026-00417-0', fullName: 'Diaby Ibrahim', relation: 'titulaire', coverageRateBps: bps(8000) },
        { id: 'MDC-2026-00417-1', fullName: 'Mamadou Saliou Diallo', relation: 'conjoint', coverageRateBps: bps(8000) },
        { id: 'MDC-2026-00417-2', fullName: 'Aliou Diallo', relation: 'enfant', coverageRateBps: bps(5000) },
      ],
      enrolment: {
        source: 'photo',
        submittedAt: daysAgo(60),
        decidedAt: daysAgo(60),
        decidedBy: 'Ansoumane Djiguinee',
        reading: {
          lastName: 'Diaby',
          firstName: 'Ibrahim',
          insurerName: 'Mutuelle Démo Conakry',
          companyName: 'Société Minière Démo',
          memberNumber: 'MDC-2026-00417',
          validUntil: new Date('2027-06-30T00:00:00Z'),
          confidence: 'basse',
          lowConfidenceFields: ['memberNumber'],
        },
      },
    },
    {
      // Pending: the card was read cleanly.
      id: 'mem-MDC-2026-00533',
      insurerId: 'ins-mdc',
      insurerName: 'Mutuelle Démo Conakry',
      companyId: 'ent-bdg',
      companyName: 'Banque Démo de Guinée',
      policyNumber: 'MDC-2026-00533',
      memberNumber: 'MDC-2026-00533',
      validUntil: VALID_UNTIL,
      status: 'en_attente',
      annualCeiling: ANNUAL_CEILING,
      consumed: gnf(0),
      beneficiaries: [
        { id: 'MDC-2026-00533-0', fullName: 'Jean Claude Kolie', relation: 'titulaire', coverageRateBps: bps(8000) },
      ],
      enrolment: {
        source: 'photo',
        submittedAt: daysAgo(1),
        reading: {
          lastName: 'Kolie',
          firstName: 'Jean Claude',
          insurerName: 'Mutuelle Démo Conakry',
          companyName: 'Banque Démo de Guinée',
          memberNumber: 'MDC-2026-00533',
          validUntil: VALID_UNTIL,
          confidence: 'haute',
        },
      },
    },
    {
      // Pending: the reading is unsure of the number and the end date.
      id: 'mem-MDC-2026-00561',
      insurerId: 'ins-mdc',
      insurerName: 'Mutuelle Démo Conakry',
      companyId: 'ent-smd',
      companyName: 'Société Minière Démo',
      policyNumber: 'MDC-2026-00561',
      memberNumber: 'MDC-2026-00561',
      validUntil: VALID_UNTIL,
      status: 'en_attente',
      annualCeiling: ANNUAL_CEILING,
      consumed: gnf(0),
      beneficiaries: [
        { id: 'MDC-2026-00561-0', fullName: 'Sekou Keita', relation: 'titulaire', coverageRateBps: bps(8000) },
      ],
      enrolment: {
        source: 'photo',
        submittedAt: daysAgo(0.25),
        reading: {
          lastName: 'Keita',
          firstName: 'Sekou',
          insurerName: 'Mutuelle Démo Conakry',
          companyName: 'Société Minière Démo',
          memberNumber: 'MDC-2026-0056I',
          confidence: 'basse',
          lowConfidenceFields: ['memberNumber', 'validUntil'],
        },
      },
    },
    {
      // Another insurer's member (same as the clinic and pharmacy mocks): out of scope.
      id: 'mem-ADK-2026-00128',
      insurerId: 'ins-adk',
      insurerName: 'Assurance Démo Kaloum',
      companyId: 'ent-pad',
      companyName: 'Port Autonome Démo',
      policyNumber: 'ADK-2026-00128',
      memberNumber: 'ADK-2026-00128',
      validUntil: VALID_UNTIL,
      status: 'verifie',
      annualCeiling: ANNUAL_CEILING,
      consumed: gnf(0),
      beneficiaries: [
        { id: 'ADK-2026-00128-0', fullName: 'Sekou Keita', relation: 'titulaire', coverageRateBps: bps(7000) },
      ],
    },
  ];
}

/* ------------------------------------------------------------------ claims */

type LineSpec = { cat: string; label: string; unitPrice: number; quantity: number; priorAuth?: boolean };

type ClaimSpec = {
  id: string;
  member: MemberRecord;
  beneficiary: 0 | 1 | 2;
  pharmacyId: string;
  lines: LineSpec[];
  prescriberId: string;
  prescribedDaysAgo: number;
  submittedDaysAgo: number;
  status: ClaimRecord['claimStatus'];
  courierId?: string;
  varianceMetres?: number;
  decidedDaysAgo?: number;
  decidedBy?: string;
  rejectionCode?: RejectionCode;
  batch?: { reference: string; paidDaysAgo: number };
  /** Not yet dispensed: no proof of delivery, no patient payment. */
  undelivered?: boolean;
  handover?: HandoverKind;
  offline?: boolean;
  voucherId?: string;
};

function pharmacySummary(network: PartnerEstablishment[], id: string): PharmacySummary {
  const e = network.find((n) => n.id === id);
  if (!e || e.kind !== 'pharmacie') throw new Error(`Unknown pharmacy ${id}`);
  return { id: e.id, name: e.name, location: e.location, addressDescription: e.address };
}

function buildClaim(spec: ClaimSpec, network: PartnerEstablishment[], now: Date): ClaimRecord {
  const at = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const beneficiary = spec.member.beneficiaries[spec.beneficiary]!;
  const rate: Bps = beneficiary.coverageRateBps;
  const lines: QuoteLine[] = spec.lines.map((l, i) => ({
    id: `l${i + 1}`,
    label: l.label,
    quantity: l.quantity,
    unitPrice: gnf(l.unitPrice),
    coverageRate: rate,
    ...(l.priorAuth ? { requiresPriorAuthorisation: true } : {}),
  }));
  const splits = lines.map((l) => splitCovered(gnf(l.unitPrice * l.quantity), l.coverageRate));
  const amountClaimed = addGnf(...splits.map((s) => s.insurer));
  const patientShare = addGnf(...splits.map((s) => s.patient));
  const pharmacy = pharmacySummary(network, spec.pharmacyId);
  const submittedAt = at(spec.submittedDaysAgo);

  return {
    id: publicOrderId(spec.id),
    insurerId: spec.member.insurerId,
    memberId: spec.member.id,
    beneficiaryId: beneficiary.id,
    companyId: spec.member.companyId,
    claimStatus: spec.status,
    pharmacy,
    prescriptionImageUris: [`mock://ordonnances/${spec.id}.jpg`],
    dispensedLines: lines,
    amountClaimed,
    ...(spec.status === 'validee' || spec.status === 'payee' ? { amountApproved: amountClaimed } : {}),
    ...(spec.rejectionCode ? { rejectionCode: spec.rejectionCode } : {}),
    member: {
      fullName: beneficiary.fullName,
      policyNumber: spec.member.policyNumber,
      memberNumber: spec.member.memberNumber,
    },
    patientPaymentProof: {
      reference: `MM-${spec.id.replace('DOC-', '')}`,
      amount: spec.undelivered ? gnf(0) : patientShare,
      confirmedAt: submittedAt,
    },
    ...(spec.undelivered
      ? {}
      : {
          handoverKind: spec.handover ?? 'scan_livraison',
          proofOfDelivery: {
            scannedAt: submittedAt,
            // At the door for a delivery, at the pharmacy for a counter handover.
            location:
              (spec.handover ?? 'scan_livraison') === 'scan_livraison'
                ? { latitude: pharmacy.location.latitude + 0.01, longitude: pharmacy.location.longitude + 0.01 }
                : { ...pharmacy.location },
            courierId: spec.courierId ?? 'crs-keita',
            capturedOffline: spec.offline ?? false,
            ...(spec.varianceMetres !== undefined
              ? { locationVariance: { metres: spec.varianceMetres } }
              : {}),
          },
        }),
    ...(spec.batch
      ? { reimbursementBatch: { reference: spec.batch.reference, paidAt: at(spec.batch.paidDaysAgo) } }
      : {}),
    prescriptionFingerprint: fingerprint({
      beneficiaryId: beneficiary.id,
      prescriberId: spec.prescriberId,
      issuedAt: at(spec.prescribedDaysAgo),
      lineIds: spec.lines.map((l) => l.cat),
    }),
    ...(spec.voucherId ? { voucherId: spec.voucherId } : {}),
    submittedAt,
    ...(spec.decidedDaysAgo !== undefined
      ? { decidedAt: at(spec.decidedDaysAgo), decidedBy: spec.decidedBy ?? 'Ansoumane Djiguinee' }
      : {}),
    // The server got these with the order; `toClaimView` never passes them on.
    patientPhone: spec.member.insurerId === 'ins-mdc' ? '621417000' : '620128000',
    deliveryAddress: {
      description: 'Kipé, derrière la station, portail bleu',
      pin: { latitude: 9.6101, longitude: -13.6472 },
    },
  };
}

const AMOX = { cat: 'cat-amox-500', label: 'Amoxicilline 500mg — boîte de 12', unitPrice: 45_000 };
const AMLO = { cat: 'cat-amlo-5', label: 'Amlodipine 5mg — boîte de 30', unitPrice: 52_000 };
const IBU = { cat: 'cat-ibu-400', label: 'Ibuprofène 400mg — boîte de 20', unitPrice: 18_000 };
const ARTE = { cat: 'cat-arte-20', label: 'Artéméther/Luméfantrine 20/120 — boîte de 24', unitPrice: 38_000 };
const PARA = { cat: 'cat-para-500', label: 'Paracétamol 500mg — boîte de 20', unitPrice: 12_000 };
const INSU = { cat: 'cat-insu-glar', label: 'Insuline glargine 100 UI/ml — stylo', unitPrice: 95_000 };
const ENOX = { cat: 'cat-enox-4000', label: 'Énoxaparine 4000 UI — 10 seringues', unitPrice: 85_000 };

function batchReference(paidAt: Date, seq: number): string {
  const day = paidAt.toISOString().slice(0, 10).replace(/-/g, '');
  return `BRD-${day}-${String(seq).padStart(3, '0')}`;
}

function seedClaims(members: MemberRecord[], network: PartnerEstablishment[], now: Date) {
  const diaby = members.find((m) => m.id === 'mem-MDC-2026-00417')!;
  const keitaAdk = members.find((m) => m.id === 'mem-ADK-2026-00128')!;
  const paidAt = new Date(now.getTime() - 30 * DAY_MS);
  const settled = batchReference(paidAt, 1);

  const specs: ClaimSpec[] = [
    // Settled last month in one bordereau to the Port pharmacy.
    { id: 'DOC-4380', member: diaby, beneficiary: 0, pharmacyId: 'est-pha-kaloum', lines: [{ ...AMOX, quantity: 1 }], prescriberId: 'est-cli-matam', prescribedDaysAgo: 41, submittedDaysAgo: 40, status: 'payee', decidedDaysAgo: 33, batch: { reference: settled, paidDaysAgo: 30 } },
    { id: 'DOC-4391', member: diaby, beneficiary: 1, pharmacyId: 'est-pha-kaloum', lines: [{ ...AMLO, quantity: 1 }], prescriberId: 'est-hop-kaloum', prescribedDaysAgo: 36, submittedDaysAgo: 35, status: 'payee', decidedDaysAgo: 32, batch: { reference: settled, paidDaysAgo: 30 } },
    // Rejected: ibuprofen is outside the guarantee.
    { id: 'DOC-4398', member: diaby, beneficiary: 0, pharmacyId: 'est-pha-dixinn', lines: [{ ...IBU, quantity: 2 }], prescriberId: 'est-cli-matam', prescribedDaysAgo: 23, submittedDaysAgo: 22, status: 'rejetee', decidedDaysAgo: 12, rejectionCode: 'hors_garantie' },
    // Validated, not yet settled: the next bordereau to the Port pharmacy.
    { id: 'DOC-4403', member: diaby, beneficiary: 1, pharmacyId: 'est-pha-kaloum', lines: [{ ...PARA, quantity: 1 }], prescriberId: 'est-hop-kaloum', prescribedDaysAgo: 19, submittedDaysAgo: 18, status: 'validee', decidedDaysAgo: 10 },
    { id: 'DOC-4405', member: diaby, beneficiary: 0, pharmacyId: 'est-pha-kaloum', lines: [{ ...AMOX, quantity: 2 }], prescriberId: 'est-cli-matam', prescribedDaysAgo: 17, submittedDaysAgo: 16, status: 'validee', decidedDaysAgo: 3, decidedBy: 'Jean Claude Kolie' },
    // ecart_position: handed over 820 m from the registered address.
    { id: 'DOC-4416', member: diaby, beneficiary: 2, pharmacyId: 'est-pha-matam', lines: [{ ...ARTE, quantity: 1 }], prescriberId: 'est-hop-dixinn', prescribedDaysAgo: 14, submittedDaysAgo: 13, status: 'soumise', courierId: 'crs-diallo', varianceMetres: 820, voucherId: 'bon-MDC-2026-00417-2' },
    // doublon_ordonnance: one ordonnance billed twice by the same pharmacy.
    { id: 'DOC-4418', member: diaby, beneficiary: 0, pharmacyId: 'est-pha-dixinn', lines: [{ ...PARA, quantity: 3 }], prescriberId: 'est-hop-dixinn', prescribedDaysAgo: 10, submittedDaysAgo: 9, status: 'soumise', handover: 'code_comptoir', courierId: 'cpt-pha-dixinn' },
    { id: 'DOC-4419', member: diaby, beneficiary: 0, pharmacyId: 'est-pha-dixinn', lines: [{ ...PARA, quantity: 3 }], prescriberId: 'est-hop-dixinn', prescribedDaysAgo: 10, submittedDaysAgo: 8, status: 'soumise', handover: 'code_comptoir', courierId: 'cpt-pha-dixinn' },
    // multi_pharmacies: one ordonnance at two pharmacies.
    { id: 'DOC-4410', member: diaby, beneficiary: 1, pharmacyId: 'est-pha-kaloum', lines: [{ ...AMLO, quantity: 1 }], prescriberId: 'est-hop-kaloum', prescribedDaysAgo: 6, submittedDaysAgo: 5, status: 'soumise', voucherId: 'bon-MDC-2026-00417-3' },
    { id: 'DOC-4415', member: diaby, beneficiary: 1, pharmacyId: 'est-pha-matam', lines: [{ ...AMLO, quantity: 1 }], prescriberId: 'est-hop-kaloum', prescribedDaysAgo: 6, submittedDaysAgo: 4, status: 'soumise', courierId: 'crs-diallo', offline: true, voucherId: 'bon-MDC-2026-00417-3' },
    // plafond_depasse: this one takes the member past the annual ceiling.
    { id: 'DOC-4421', member: diaby, beneficiary: 0, pharmacyId: 'est-pha-matoto', lines: [{ ...INSU, quantity: 2 }], prescriberId: 'est-hop-kaloum', prescribedDaysAgo: 1, submittedDaysAgo: 0.5, status: 'soumise', handover: 'qr', courierId: 'cpt-pha-matoto' },
    // Awaiting accord préalable on the enoxaparin line; not dispensed yet.
    { id: 'DOC-4423', member: diaby, beneficiary: 0, pharmacyId: 'est-pha-kaloum', lines: [{ ...PARA, quantity: 1 }, { ...ENOX, quantity: 1, priorAuth: true }], prescriberId: 'est-hop-kaloum', prescribedDaysAgo: 0.2, submittedDaysAgo: 0.1, status: 'a_soumettre', undelivered: true },
    // Another insurer's claim: never visible from a Mutuelle Démo Conakry account.
    { id: 'DOC-4412', member: keitaAdk, beneficiary: 0, pharmacyId: 'est-pha-ratoma', lines: [{ ...AMOX, quantity: 1 }], prescriberId: 'est-cli-ratoma', prescribedDaysAgo: 2, submittedDaysAgo: 1, status: 'soumise' },
  ];

  const claims = specs.map((s) => buildClaim(s, network, now));
  const settledClaims = claims.filter((c) => c.reimbursementBatch?.reference === settled);
  const batches: ReimbursementBatch[] = [
    {
      reference: settled,
      insurerId: 'ins-mdc',
      payeeId: 'est-pha-kaloum',
      payeeKind: 'pharmacie',
      payeeName: 'Pharmacie Démo du Port',
      claimIds: settledClaims.map((c) => c.id),
      total: addGnf(...settledClaims.map((c) => c.amountApproved ?? c.amountClaimed)),
      paidAt,
      generatedBy: 'Jean Claude Kolie',
    },
  ];
  return { claims, batches };
}

/* ---------------------------------------------------------------- vouchers */

function seedVouchers(members: MemberRecord[], now: Date): VoucherRecord[] {
  const diaby = members.find((m) => m.id === 'mem-MDC-2026-00417')!;
  const keitaAdk = members.find((m) => m.id === 'mem-ADK-2026-00128')!;
  const at = (days: number) => new Date(now.getTime() - days * DAY_MS);
  // Same ids, places and acts as the patient app's two demo vouchers.
  return [
    issueVoucher({
      member: diaby,
      beneficiaryId: 'MDC-2026-00417-0',
      establishmentId: 'est-cli-matam',
      act: 'Consultation de médecine générale',
      tariff: gnf(25_000),
      now,
      id: 'bon-MDC-2026-00417-1',
    }),
    {
      ...issueVoucher({
        member: diaby,
        beneficiaryId: 'MDC-2026-00417-2',
        establishmentId: 'est-hop-dixinn',
        act: 'Consultation pédiatrique',
        tariff: gnf(40_000),
        now: at(14),
        id: 'bon-MDC-2026-00417-2',
      }),
      status: 'utilise',
    },
    {
      ...issueVoucher({
        member: diaby,
        beneficiaryId: 'MDC-2026-00417-1',
        establishmentId: 'est-hop-kaloum',
        act: 'Consultation de cardiologie',
        tariff: gnf(60_000),
        now: at(6),
        id: 'bon-MDC-2026-00417-3',
      }),
      status: 'utilise',
      // Validated by the administrator, so the establishment bordereau has content.
      // The Dixinn voucher above is used but still awaits a decision.
      amountApproved: gnf(48_000),
      decidedAt: at(2),
      decidedBy: 'Jean Claude Kolie',
    },
    issueVoucher({
      member: keitaAdk,
      beneficiaryId: 'ADK-2026-00128-0',
      establishmentId: 'est-cli-ratoma',
      act: 'Consultation de gynécologie',
      tariff: gnf(30_000),
      now: at(2),
      id: 'bon-ADK-2026-00128-1',
    }),
  ];
}

/** Every insurer's data, as the server would hold it. Cut down with `scopeState`. */
export function seedWorld(now: Date = new Date()): InsurerState {
  const network = seedNetwork();
  const members = seedMembers(now);
  const { claims, batches } = seedClaims(members, network, now);
  return {
    members,
    companies: SEED_COMPANIES.map((c) => ({ ...c })),
    claims,
    vouchers: seedVouchers(members, now),
    network,
    batches,
    alertReviews: [],
  };
}
