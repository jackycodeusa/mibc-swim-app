import { useState } from 'react';
import { View } from 'react-native';

import { Button, EmptyState, Section } from '@/components/basics';
import { Box, BoxGrid, Fact } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { approveVoucher, getFamilies, getInstructors, getLessonRecords, getSwimmers, getVouchers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import type { LessonRecord, Voucher } from '@/types/booking';

import { pacificDate } from '../../../supabase/functions/_shared/records';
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
      <Section
        title="Instructor pay"
        hint="After each lesson the instructor and parent sign a lesson slip. Instructors turn in their signed slips here to get paid. Approve them, then download the list for payroll.">
        {vouchers && vouchers.length === 0 && (
          <EmptyState title="No signed slips turned in yet." hint="Slips appear here once an instructor turns them in." />
        )}
        <BoxGrid min={260}>
          {(vouchers ?? []).map((v) => (
            <Box key={v.id}>
              <VoucherRow voucher={v} coachName={coach(v.instructorId)} />
            </Box>
          ))}
        </BoxGrid>
      </Section>

      {lateUnsigned.length > 0 && (
        <Section title={`Not signed after 48 hours (${lateUnsigned.length})`} hint="Like a missing slip. Follow up with the family.">
          <BoxGrid min={260}>
            {lateUnsigned.map((x) => (
              <Box key={x.id}>
                <Tag label="Not signed" tone="waiting" />
                <ThemedText type="smallBold">{swimmer(x)?.name ?? 'Swimmer'}</ThemedText>
                <Fact label="Lesson" value={formatLongDate(x.lessonAt)} />
                <Fact label="Instructor" value={coach(x.instructorId)} />
                <Fact label="Parent" value={parent(x)?.guardianName} />
                <Fact label="Phone" value={parent(x)?.phone} />
              </Box>
            ))}
          </BoxGrid>
        </Section>
      )}

      {reported.length > 0 && (
        <Section title={`Reported by parents (${reported.length})`} hint="Signed on the coach’s phone, and the parent said it wasn’t them.">
          <BoxGrid min={260}>
            {reported.map((x) => (
              <Box key={x.id}>
                <Tag label="Reported" tone="problem" />
                <ThemedText type="smallBold">{swimmer(x)?.name ?? 'Swimmer'}</ThemedText>
                <Fact label="Lesson" value={formatLongDate(x.lessonAt)} />
                <Fact label="Instructor" value={coach(x.instructorId)} />
                <Fact label="Signed as" value={`“${x.signedName}”`} />
                <Fact label="Parent says" value={x.disputeReason} />
              </Box>
            ))}
          </BoxGrid>
        </Section>
      )}
    </View>
  );
}

function VoucherRow({ voucher, coachName }: { voucher: Voucher; coachName: string }) {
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
    <View style={{ gap: Spacing.two, flex: 1 }}>
      {voucher.status === 'approved' ? <Tag label="Approved" tone="done" /> : <Tag label="To approve" tone="waiting" />}
      <ThemedText type="smallBold">{coachName}</ThemedText>
      <Fact label="Signed slips" value={voucher.recordIds.length} />
      <Fact label="Turned in" value={pacificDate(voucher.turnedInAt)} />
      <Fact label="Approved" value={voucher.approvedAt ? pacificDate(voucher.approvedAt) : ''} />
      <View style={{ flex: 1 }} />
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
    </View>
  );
}
