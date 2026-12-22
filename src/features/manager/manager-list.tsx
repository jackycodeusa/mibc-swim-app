import { Section } from '@/components/basics';
import { DataTable } from '@/components/data-table';
import { ThemedText } from '@/components/themed-text';
import { getManagers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { ResetPassword } from '@/features/members/reset-password';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';

/** Manager: everyone with a manager account, under the instructors. */
export function ManagerList() {
  const me = useSession()?.accountId;
  const { data: managers, error } = useData(() => getManagers());
  return (
    <Section title="Managers">
      {!managers && error && <LoadError what="Managers" error={error} />}
      <DataTable
        label="Managers"
        rows={managers ?? []}
        rowKey={(m) => m.accountId}
        rowName={(m) => m.name}
        columns={[
          { title: 'Manager', flex: 1.5, cell: (m) => m.name },
          { title: 'Title', cell: (m) => m.title },
          { title: 'Member ID', cell: (m) => m.memberId },
          { title: 'Email', flex: 1.5, cell: (m) => m.email },
          {
            title: 'Status',
            width: 140,
            corner: true,
            cell: (m) => (m.accountId === me ? <Tag label="You" tone="neutral" /> : m.needsSetup && <Tag label="Setup not finished" tone="waiting" />),
          },
        ]}
        detail={(m) =>
          m.accountId === me ? (
            <ThemedText type="small" themeColor="textSecondary">
              Change your own password in Settings.
            </ThemedText>
          ) : (
            <ResetPassword accountId={m.accountId} name={m.name} />
          )
        }
      />
    </Section>
  );
}
