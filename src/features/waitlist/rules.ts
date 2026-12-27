/**
 * The club's waitlist rules: who goes first depends on the kind of
 * membership. Each entry's membership number is checked against the club
 * member list, then the rule for that membership type decides its place.
 *
 * Order: entries that can join first, then lower priority numbers, then
 * whoever filled in the form first. Entries that can't join (for example a
 * type the club doesn't take on the waitlist) go last, with the reason.
 */
import type { ClubMember, MembershipRule, WaitlistEntry } from '@/types/booking';

/** The rule used when the number isn't on the member list or is inactive. */
export const NON_MEMBER = 'Non-member';

/** Starting rules. The manager changes them to match the club's own types. */
export const DEFAULT_RULES: MembershipRule[] = [
  { type: 'Family', priority: 1, canJoinWaitlist: true },
  { type: 'Individual', priority: 2, canJoinWaitlist: true },
  { type: 'Junior', priority: 2, canJoinWaitlist: true },
  { type: 'Social', priority: 3, canJoinWaitlist: true, note: 'After full members' },
  { type: NON_MEMBER, priority: 9, canJoinWaitlist: false, note: 'Members only' },
];

export interface RankedEntry {
  entry: WaitlistEntry;
  member?: ClubMember;
  /** The membership type the rule was picked by. */
  type: string;
  rule?: MembershipRule;
  canJoin: boolean;
  /** Plain-English reason the manager sees, e.g. "Family member, priority 1". */
  reason: string;
  /** 1, 2, 3… for entries that can join; undefined for the rest. */
  place?: number;
}

const norm = (x?: string) => (x ?? '').trim().toUpperCase();

/** Which membership type an entry counts as, and the member row if found. */
function membershipOf(entry: WaitlistEntry, members: Map<string, ClubMember>): { member?: ClubMember; type: string; why?: string } {
  const id = norm(entry.memberId);
  if (!id) return { type: NON_MEMBER, why: 'No membership number on the form' };
  const member = members.get(id);
  if (!member) return { type: NON_MEMBER, why: `#${id} isn’t on the member list` };
  if (member.status !== 'active') return { member, type: NON_MEMBER, why: `#${id} is inactive` };
  return { member, type: member.membershipType?.trim() || 'Member' };
}

/** Apply the rules to the waiting entries (removed and placed ones are left out). */
export function rankWaitlist(entries: WaitlistEntry[], members: ClubMember[], rules: MembershipRule[]): RankedEntry[] {
  const byNumber = new Map(members.map((m) => [norm(m.memberId), m]));
  const ruleFor = (type: string) => rules.find((r) => r.type.trim().toLowerCase() === type.toLowerCase());
  const ranked = entries
    .filter((e) => e.status === 'waiting' || e.status === 'offered')
    .map((entry): RankedEntry => {
      const { member, type, why } = membershipOf(entry, byNumber);
      const rule = ruleFor(type);
      const canJoin = rule ? rule.canJoinWaitlist : type !== NON_MEMBER;
      const label = type === NON_MEMBER ? 'Not a member' : `${type} member`;
      const reason = [why ?? label, rule ? (canJoin ? `priority ${rule.priority}` : rule.note || 'can’t join the waitlist') : canJoin ? 'no rule for this type' : 'members only']
        .filter(Boolean)
        .join(', ');
      return { entry, member, type, rule, canJoin, reason };
    })
    .sort(
      (a, b) =>
        Number(b.canJoin) - Number(a.canJoin) ||
        (a.rule?.priority ?? 99) - (b.rule?.priority ?? 99) ||
        a.entry.submittedAt.localeCompare(b.entry.submittedAt),
    );
  let place = 0;
  for (const r of ranked) if (r.canJoin) r.place = ++place;
  return ranked;
}

/** Tidy the rules a manager typed: names trimmed, no blanks or repeats, priority 1 to 99. */
export function cleanRules(rules: MembershipRule[]): MembershipRule[] {
  const seen = new Set<string>();
  const out: MembershipRule[] = [];
  for (const r of rules) {
    const type = r.type.trim();
    if (!type || seen.has(type.toLowerCase())) continue;
    seen.add(type.toLowerCase());
    const priority = Math.min(99, Math.max(1, Math.round(Number(r.priority) || 1)));
    out.push({ type, priority, canJoinWaitlist: !!r.canJoinWaitlist, note: r.note?.trim() || undefined });
  }
  if (!out.length) throw new Error('Add at least one membership type.');
  return out;
}
