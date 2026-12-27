import { useState } from 'react';
import { View } from 'react-native';

import { Button, ButtonRow, EmptyState, Section } from '@/components/basics';
import { RecordBoxes } from '@/components/record-boxes';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { approveVoucher, getInstructors, getLessonRecords, getVouchers } from '@/data/api';
import { UNSIGNED_AFTER_MS } from '@/data/api-types';
import { useFamilyLookup, useSwimmerLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { useTheme } from '@/hooks/use-theme';
import type { LessonRecord, Voucher } from '@/types/booking';

import { pacificDate } from '../../../supabase/functions/_shared/records';
import { Tag } from './tag';
import { downloadVoucher } from './voucher-excel';

/**
 * Manager: vouchers coaches turned in (approve, download for billing), lessons
 * still not signed 48 hours later, and signatures a parent reported.
 */
export function ManagerVouchers() {
  const [limit, setLimit] = useState(60);
  const { data: vouchers } = useData(() => getVouchers({ limit }), [limit]);
  const { data: records } = useData(() => getLessonRecords({ toFollowUp: true }));
  const { data: instructors } = useData(() => getInstructors());
  const swimmerOf = useSwimmerLookup();
  const familyOf = useFamilyLookup();
  const [now] = useState(() => Date.now());

  const coach = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Instructor';
  const swimmer = (x: LessonRecord) => swimmerOf(x.swimmerId);
  const parent = (x: LessonRecord) => familyOf(x.familyId);
  const lateUnsigned = records?.filter((x) => !x.signedAt && now - new Date(x.filledAt).getTime() > UNSIGNED_AFTER_MS) ?? [];
  const reported = records?.filter((x) => x.disputedAt) ?? [];

  return (
    <View style={{ gap: Spacing.four }}>
      <Section hint="Approve turned-in slips, then download them for payroll.">
        {vouchers && vouchers.length === 0 && (
          <EmptyState title="No signed slips turned in yet." hint="Slips appear here once an instructor turns them in." />
        )}
        {!!vouchers?.length && (
          <RecordBoxes
            label="Slips turned in"
            rows={vouchers}
            onMore={vouchers.length === limit ? () => setLimit(limit * 2) : undefined}
            rowKey={(v) => v.id}
            rowName={(v) => coach(v.instructorId)}
            fields={[
              { title: 'Instructor', cell: (v) => coach(v.instructorId) },
              { title: 'Signed slips', cell: (v) => v.recordIds.length },
              { title: 'Turned in', cell: (v) => pacificDate(v.turnedInAt) },
              { title: 'Approved', cell: (v) => (v.approvedAt ? pacificDate(v.approvedAt) : '') },
              {
                title: 'Status',
                corner: true,
                cell: (v) => (v.status === 'approved' ? <Tag label="Approved" tone="done" /> : <Tag label="To approve" tone="waiting" />),
              },
              { title: 'Actions', foot: true, cell: (v) => <VoucherActions voucher={v} coachName={coach(v.instructorId)} /> },
            ]}
          />
        )}
      </Section>

      {lateUnsigned.length > 0 && (
        <Section title="Not signed after 48 hours" hint="Follow up with the family.">
          <RecordBoxes
            label="Slips not signed after 48 hours"
            rows={lateUnsigned}
            rowKey={(x) => x.id}
            rowName={(x) => swimmer(x)?.name ?? 'Swimmer'}
            fields={[
              { title: 'Swimmer', cell: (x) => swimmer(x)?.name ?? 'Swimmer' },
              { title: 'Lesson', cell: (x) => formatLongDate(x.lessonAt) },
              { title: 'Instructor', cell: (x) => coach(x.instructorId) },
              { title: 'Parent', cell: (x) => parent(x)?.guardianName },
              { title: 'Phone', cell: (x) => parent(x)?.phone },
            ]}
          />
        </Section>
      )}

      {reported.length > 0 && (
        <Section title="Reported by parents" hint="Signed on the instructor’s phone, and the parent said it wasn’t them.">
          <RecordBoxes
            label="Slips reported by parents"
            rows={reported}
            rowKey={(x) => x.id}
            rowName={(x) => swimmer(x)?.name ?? 'Swimmer'}
            fields={[
              { title: 'Swimmer', cell: (x) => swimmer(x)?.name ?? 'Swimmer' },
              { title: 'Lesson', cell: (x) => formatLongDate(x.lessonAt) },
              { title: 'Instructor', cell: (x) => coach(x.instructorId) },
              { title: 'Signed as', cell: (x) => `“${x.signedName}”` },
              { title: 'Parent says', cell: (x) => x.disputeReason },
            ]}
          />
        </Section>
      )}
    </View>
  );
}

function VoucherActions({ voucher, coachName }: { voucher: Voucher; coachName: string }) {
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
    <View style={{ gap: Spacing.one }}>
      <ButtonRow>
        {voucher.status !== 'approved' && (
          <Button title={busy === 'approve' ? 'Approving…' : 'Approve'} disabled={!!busy} onPress={() => run('approve')} />
        )}
        <Button
          title={busy === 'excel' ? 'Saving…' : 'Download'}
          variant="secondary"
          accessibilityLabel={`Download for billing: ${coachName}`}
          disabled={!!busy}
          onPress={() => run('excel')}
        />
      </ButtonRow>
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}
