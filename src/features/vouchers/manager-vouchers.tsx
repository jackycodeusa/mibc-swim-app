import { useState } from 'react';
import { View } from 'react-native';

import { Button, List, ListRow, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { approveVoucher, getFamilies, getInstructors, getLessonRecords, getSwimmers, getVouchers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import type { LessonRecord, Voucher } from '@/types/booking';

import { Tag } from './tag';
import { downloadVoucher } from './voucher-excel';

const TWO_DAYS = 48 * 3600 * 1000;

/**
 * Manager: vouchers coaches turned in (approve, download for billing), lessons
 * still not signed 48 hours later, and signatures a parent reported.
 */
export function ManagerVouchers() {
  const { data: vouchers } = useData(() => getVouchers());
  const { data: records } = useData(() => getLessonRecords());
  const { data: instructors } = useData(() => getInstructors());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: families } = useData(() => getFamilies());
  const [now] = useState(() => Date.now());

  const coach = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Instructor';
  const swimmer = (x: LessonRecord) => swimmers?.find((s) => s.id === x.swimmerId);
  const parent = (x: LessonRecord) => families?.find((f) => f.id === x.familyId);
  const lateUnsigned = records?.filter((x) => !x.signedAt && now - new Date(x.filledAt).getTime() > TWO_DAYS) ?? [];
  const reported = records?.filter((x) => x.disputedAt) ?? [];

  return (
    <View style={{ gap: Spacing.four }}>
      <Section title="Vouchers" hint="Coaches turn in their signed lessons here. Approve, then download for billing.">
        <List empty="No vouchers turned in yet.">
          {(vouchers ?? []).map((v, i) => (
            <VoucherRow key={v.id} voucher={v} first={i === 0} coachName={coach(v.instructorId)} />
          ))}
        </List>
      </Section>

      {lateUnsigned.length > 0 && (
        <Section title={`Not signed after 48 hours (${lateUnsigned.length})`} hint="Like a missing slip. Follow up with the family.">
          <List>
            {lateUnsigned.map((x, i) => (
              <ListRow
                key={x.id}
                first={i === 0}
                title={`${swimmer(x)?.name ?? 'Swimmer'} · ${formatLongDate(x.lessonAt)}`}
                detail={`${coach(x.instructorId)} · Parent: ${parent(x)?.guardianName ?? ''}${parent(x)?.phone ? `, ${parent(x)?.phone}` : ''}`}
                right={<Tag label="Not signed" tone="waiting" />}
              />
            ))}
          </List>
        </Section>
      )}

      {reported.length > 0 && (
        <Section title={`Reported by parents (${reported.length})`} hint="Signed on the coach’s phone, and the parent said it wasn’t them.">
          <List>
            {reported.map((x, i) => (
              <ListRow
                key={x.id}
                first={i === 0}
                title={`${swimmer(x)?.name ?? 'Swimmer'} · ${formatLongDate(x.lessonAt)}`}
                detail={`${coach(x.instructorId)} · Signed as “${x.signedName}”${x.disputeReason ? ` · Parent says: ${x.disputeReason}` : ''}`}
                right={<Tag label="Reported" tone="problem" />}
              />
            ))}
          </List>
        </Section>
      )}
    </View>
  );
}

function VoucherRow({ voucher, first, coachName }: { voucher: Voucher; first: boolean; coachName: string }) {
  const theme = useTheme();
  const [busy, setBusy] = useState<'approve' | 'excel'>();
  const [error, setError] = useState<string>();

  async function run(kind: 'approve' | 'excel') {
    setBusy(kind);
    setError(undefined);
    try {
      if (kind === 'approve') await approveVoucher(voucher.id);
      else await downloadVoucher(voucher);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <ListRow
      first={first}
      title={`${coachName} · ${voucher.recordIds.length} signed lesson${voucher.recordIds.length === 1 ? '' : 's'}`}
      detail={`Turned in ${formatLongDate(voucher.turnedInAt)}${voucher.approvedAt ? ` · Approved ${formatLongDate(voucher.approvedAt)}` : ''}`}
      right={voucher.status === 'approved' ? <Tag label="Approved" tone="done" /> : <Tag label="To approve" tone="waiting" />}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.two }}>
        {voucher.status !== 'approved' && (
          <Button title={busy === 'approve' ? 'Approving…' : 'Approve'} disabled={!!busy} onPress={() => run('approve')} />
        )}
        <Button title={busy === 'excel' ? 'Making the file…' : 'Download for billing'} variant="secondary" disabled={!!busy} onPress={() => run('excel')} />
      </View>
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </ListRow>
  );
}
