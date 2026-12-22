import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { BorderWidth, CardShadow, Spacing } from '@/constants/theme';
import { CANCEL_HOURS } from '@/constants/club';
import { dollars } from '@/features/payments/price';
import { FixedScheme } from '@/features/settings/appearance';
import {
  lessonPriceCents,
  type Family,
  type InstructorTier,
  type LessonLength,
  type LessonRecord,
  type LessonType,
  type Request,
  type Swimmer,
} from '@/types/booking';

/**
 * The club's paper slip ("MIBC Private Swimming Lesson, Billing & Timecard"),
 * drawn on screen so the instructor and the member sign the same thing they
 * used to sign on paper.
 *
 * Junior instructors use the light blue slip. The Aquatics Director and
 * Coordinator use the white slip, with their names as checkboxes. The paper
 * colors stay the same in dark mode, like a real slip.
 */

/** One "Member # / Last Name / Student First Name" line. The slip has two. */
export interface SlipMember {
  memberId: string;
  lastName: string;
  studentFirstName: string;
}

export interface SlipSignature {
  name: string;
  path: string;
  at: string;
  note?: string;
}

const STAFF = [
  { name: 'Stephanie Segovia', title: 'Aquatics Director', tier: 'director' as const },
  { name: 'Annie Moore', title: 'Aquatics Coordinator', tier: 'coordinator' as const },
];

export const CANCELLATION_POLICY =
  `To avoid being charged, participants must notify the instructor of any private lesson cancellations at least ${CANCEL_HOURS} hours in advance.`;

const INK = '#1F2A33'; // printed text
const PEN = '#1D3E8A'; // what was filled in, like blue pen
const LINE = '#6B7A84';

export function isStaffTier(tier?: InstructorTier) {
  return tier === 'director' || tier === 'coordinator';
}

export function slipColors(tier?: InstructorTier) {
  return isStaffTier(tier)
    ? { paper: '#FFFFFF', edge: '#D9DEE2', label: 'White slip' }
    : { paper: '#D3ECEE', edge: '#A9D2D6', label: 'Blue slip' };
}

/** "Pat Morgan" -> "Morgan" */
export function lastNameOf(fullName?: string) {
  const parts = (fullName ?? '').trim().split(/\s+/);
  return parts[parts.length - 1] ?? '';
}

/** "Ellie Morgan" -> "Ellie" */
export function firstNameOf(fullName?: string) {
  return (fullName ?? '').trim().split(/\s+/)[0] ?? '';
}

export function LessonSlip({
  tier,
  date,
  members,
  lessonType = 'private',
  lengthMinutes,
  instructorName,
  notes,
  instructorSignature,
  memberSignature,
  instructorSignHere,
  memberSignHere,
}: {
  tier?: InstructorTier;
  /** The lesson's start, "2027-01-15T16:00:00". */
  date: string;
  members: SlipMember[];
  lessonType?: LessonType;
  lengthMinutes: LessonLength;
  instructorName?: string;
  notes?: string;
  instructorSignature?: SlipSignature;
  memberSignature?: SlipSignature;
  /** Shown in place of the instructor's signature while it's unsigned (e.g. a signature pad). */
  instructorSignHere?: ReactNode;
  /** Shown in place of the member's signature while it's unsigned. */
  memberSignHere?: ReactNode;
}) {
  const staff = isStaffTier(tier);
  const colors = slipColors(tier);
  const rows: (SlipMember | undefined)[] = [members[0], members[1]];
  const length = lengthMinutes === 60 ? '1 hour' : '½ hour';
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  const dateText = `${m}/${d}/${String(y).slice(2)}`;

  return (
    <FixedScheme value="light">
      <View
        style={[styles.paper, { backgroundColor: colors.paper, borderColor: colors.edge }]}
        accessibilityLabel={`${colors.label}: MIBC Private Swimming Lesson, Billing and Timecard`}>
        <View style={styles.head}>
          <Logo />
          <View style={styles.headText}>
            <Text style={styles.title}>MIBC Private Swimming Lesson</Text>
            <Text style={styles.subtitle}>
              {staff ? 'Aquatics Director & Coordinator' : 'Junior Instructor'} - Billing & Timecard
            </Text>
          </View>
          <Blank label="Date" value={dateText} width={110} />
        </View>

        {rows.map((row, i) => (
          <View key={i} style={styles.memberRow}>
            <Blank label="Member #" value={row?.memberId} grow basis={150} />
            <Blank label="Last Name" value={row?.lastName} grow />
            <Blank label="Student First Name" value={row?.studentFirstName} grow />
          </View>
        ))}

        <View style={styles.prices}>
          {(['private', 'semi-private'] as const).map((type) => (
            <View key={type} style={styles.priceRow}>
              <Box checked={lessonType === type} />
              <Text style={[styles.ink, styles.priceName]}>{type === 'private' ? 'Private Lesson' : 'Semi-Private Lesson'}</Text>
              <Text style={[styles.ink, styles.priceLen]}>{length}</Text>
              <Text style={styles.ink}>{dollars(lessonPriceCents(tier, type, lengthMinutes))}/person (instructor rate)</Text>
            </View>
          ))}
        </View>

        {staff ? (
          <View style={styles.staff}>
            <Text style={[styles.ink, styles.bold]}>Instructor</Text>
            {STAFF.map((p) => (
              <View key={p.name} style={styles.priceRow}>
                <Box checked={p.name === instructorName || (!STAFF.some((x) => x.name === instructorName) && p.tier === tier)} />
                <Text style={styles.ink}>
                  {p.name}, {p.title}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Blank label="Instructor Name" value={instructorName} />
        )}

        <Blank label="Notes / Comments" value={notes} multiline />

        <Text style={[styles.ink, styles.policy]}>
          <Text style={styles.bold}>Cancellation Policy: </Text>
          {CANCELLATION_POLICY}
        </Text>

        <View style={styles.signatures}>
          <SignatureLine label="Instructor Signature" signature={instructorSignature} signHere={instructorSignHere} />
          <SignatureLine label="Member Signature" signature={memberSignature} signHere={memberSignHere} />
        </View>
      </View>
    </FixedScheme>
  );
}

/** A printed label with a line to write on, and what was filled in. */
function Blank({
  label,
  value,
  width,
  grow,
  basis,
  multiline,
}: {
  label: string;
  value?: string;
  width?: number;
  /** Share a row with other blanks. */
  grow?: boolean;
  basis?: number;
  multiline?: boolean;
}) {
  return (
    <View style={[styles.blank, width ? { width } : null, grow && styles.grow, basis ? { flexBasis: basis, flexGrow: 0.6 } : null]}>
      <Text style={styles.ink}>{label}</Text>
      <View style={styles.fill}>
        <Text style={styles.pen} numberOfLines={multiline ? undefined : 1}>
          {value || ' '}
        </Text>
      </View>
    </View>
  );
}

function Box({ checked }: { checked: boolean }) {
  return (
    <View style={styles.box} accessibilityRole="checkbox" accessibilityState={{ checked }} aria-checked={checked}>
      {checked && <Text style={styles.check}>✓</Text>}
    </View>
  );
}

function SignatureLine({ label, signature, signHere }: { label: string; signature?: SlipSignature; signHere?: ReactNode }) {
  return (
    <View style={styles.sigWrap}>
      <Text style={[styles.ink, styles.bold]}>{label}</Text>
      {signature ? (
        <View style={styles.signed}>
          <Svg width="100%" height="100%" viewBox="0 0 300 120" style={StyleSheet.absoluteFill}>
            <Path d={signature.path} stroke={PEN} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </View>
      ) : signHere ? (
        <View style={styles.signHere}>{signHere}</View>
      ) : (
        <View style={styles.signed} />
      )}
      <Text style={styles.sigMeta}>
        {signature
          ? `${signature.name}, ${new Date(signature.at).toLocaleString('en-US', {
              timeZone: 'America/Los_Angeles',
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}${signature.note ? `, ${signature.note}` : ''}`
          : signHere
            ? ' '
            : 'Not signed yet'}
      </Text>
    </View>
  );
}

/** The club's swirl mark, drawn simply. */
function Logo() {
  return (
    <Svg width={40} height={40} viewBox="0 0 40 40" accessibilityLabel="MIBC">
      <Circle cx={20} cy={20} r={19} fill="#3E8DB5" />
      <Path
        d="M20 9 C 29 9, 32 19, 26 25 C 21 30, 13 27, 13 21 C 13 16, 18 14, 21 16 C 24 18, 23 22, 20 22"
        stroke="#FFFFFF"
        strokeWidth={3.2}
        fill="none"
        strokeLinecap="round"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  paper: {
    borderWidth: 1,
    borderRadius: 6,
    padding: Spacing.three,
    gap: Spacing.two + Spacing.one,
    boxShadow: CardShadow,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  headText: { flex: 1, minWidth: 180 },
  title: { color: INK, fontSize: 17, fontWeight: '600' },
  subtitle: { color: INK, fontSize: 13, fontWeight: '600' },
  ink: { color: INK, fontSize: 13 },
  bold: { fontWeight: '600' },
  pen: { color: PEN, fontSize: 16, fontStyle: 'italic', paddingHorizontal: 4 },
  memberRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.one },
  blank: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  grow: { flexGrow: 1, flexBasis: 160 },
  fill: { flex: 1, borderBottomWidth: 1, borderBottomColor: LINE, minHeight: 22, justifyContent: 'flex-end' },
  prices: { gap: Spacing.one, paddingLeft: Spacing.two },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  priceName: { width: 130, flexShrink: 1 },
  priceLen: { width: 44 },
  box: {
    width: 18,
    height: 18,
    borderWidth: BorderWidth,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  check: { color: PEN, fontSize: 15, fontWeight: '600', lineHeight: 17 },
  staff: { gap: Spacing.one },
  policy: { lineHeight: 18 },
  signatures: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  sigWrap: { flexGrow: 1, flexBasis: 240, gap: 4 },
  signed: { width: '100%', maxWidth: 360, aspectRatio: 300 / 120, borderBottomWidth: 1, borderBottomColor: LINE },
  signHere: { width: '100%' },
  sigMeta: { color: LINE, fontSize: 12 },
});

/** What goes in the slip's Notes / Comments line: attendance, skills and the instructor's note. */
export function slipNotes(record: LessonRecord): string {
  if (record.attendance === 'no-show') return ['Did not come', record.notes].filter(Boolean).join('. ');
  return [record.skills.length ? `Worked on ${record.skills.join(', ')}` : '', record.notes].filter(Boolean).join('. ');
}

/** The two signatures saved on a record, in the slip's shape. */
export function slipSignatures(record: LessonRecord): { instructor?: SlipSignature; member?: SlipSignature } {
  return {
    instructor:
      record.instructorSignedAt && record.instructorSignaturePath
        ? { name: record.instructorSignedName ?? '', path: record.instructorSignaturePath, at: record.instructorSignedAt }
        : undefined,
    member:
      record.signedAt && record.signaturePath
        ? {
            name: record.signedName ?? '',
            path: record.signaturePath,
            at: record.signedAt,
            note: record.signedVia === 'in-person' ? 'signed at the pool' : 'signed in the family app',
          }
        : undefined,
  };
}

/** The slip's member lines for everyone in the lesson (two for a semi-private lesson). */
export function slipMembers(
  requests: Pick<Request, 'familyId' | 'swimmerId'>[],
  families: (Family | undefined)[],
  swimmers: Swimmer[],
): SlipMember[] {
  return requests.slice(0, 2).map((r) => {
    const family = families.find((f) => f?.id === r.familyId);
    return {
      memberId: family?.memberId ?? '',
      lastName: lastNameOf(family?.guardianName),
      studentFirstName: firstNameOf(swimmers.find((s) => s.id === r.swimmerId)?.name),
    };
  });
}
