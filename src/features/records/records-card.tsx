import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { BACKEND, syncGoogle } from '@/data/api';
import { useTheme } from '@/hooks/use-theme';

import { downloadRecordsWorkbook } from './export';

/**
 * Manager: one place for the club's records. "Download Excel" makes a fresh
 * workbook from the live data (so new people are always in it). The Google
 * Calendar and Google Sheet update by themselves after every change.
 */
export function RecordsCard() {
  const theme = useTheme();
  const [busy, setBusy] = useState<'excel' | 'google'>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function run(kind: 'excel' | 'google') {
    setBusy(kind);
    setError(undefined);
    setMessage(undefined);
    try {
      if (kind === 'excel') {
        setMessage(`Saved ${await downloadRecordsWorkbook()}`);
      } else {
        const r = await syncGoogle();
        setMessage(
          r.configured
            ? `Up to date. ${r.calendarEvents ?? 0} calendar event${r.calendarEvents === 1 ? '' : 's'} changed${
                r.sheetRows !== undefined ? `, ${r.sheetRows} sheet rows written` : ''
              }.`
            : (r.message ?? 'Google sync isn’t set up yet.'),
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Card>
        <ThemedText type="small" themeColor="textSecondary">
          {BACKEND === 'supabase'
            ? 'Lessons, signed lesson records, families, swimmers and instructors. The club’s Google Calendar and Sheet update by themselves after every change.'
            : 'Lessons, signed lesson records, families, swimmers and instructors, in one Excel file.'}
        </ThemedText>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Button title={busy === 'excel' ? 'Making the file…' : 'Download Excel'} disabled={!!busy} onPress={() => run('excel')} />
          </View>
          {BACKEND === 'supabase' && (
            <View style={styles.grow}>
              <Button
                title={busy === 'google' ? 'Syncing…' : 'Sync Google now'}
                variant="secondary"
                disabled={!!busy}
                onPress={() => run('google')}
              />
            </View>
          )}
        </View>
        {message && <ThemedText type="small">{message}</ThemedText>}
        {error && (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flexGrow: 1, flexBasis: 160 },
});
