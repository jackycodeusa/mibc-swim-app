import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { Box, BoxGrid } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { BACKEND, getLiveRecordLinks, syncGoogle } from '@/data/api';
import { useData } from '@/data/use-data';
import { useTheme } from '@/hooks/use-theme';

import { downloadRecordsWorkbook } from './export';
import { isDevHint, isUnavailable, plainError } from './load-error';

const PLAIN = 'That didn’t work. Try again.';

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
            : isDevHint(r.message)
              ? plainError(new Error(r.message), 'Google sync isn’t set up yet. Contact support to turn it on.')
              : (r.message ?? 'Google sync isn’t set up yet.'),
        );
      }
    } catch (e) {
      setError(plainError(e, PLAIN));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <BoxGrid min={320}>
      <Box>
        <ThemedText type="small" themeColor="textSecondary">
          Excel export of lessons, slips, families and instructors.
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
        {/* The live Excel link needs the shared database; with sample data, Download Excel is the way. */}
        {BACKEND === 'supabase' && <LiveLinks />}
        {message && <ThemedText type="small">{message}</ThemedText>}
        {error && (
          <View role="alert" style={styles.problem}>
            <ThemedText type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
            {!busy && (
              <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => setError(undefined)}>
                Dismiss
              </ThemedText>
            )}
          </View>
        )}
      </Box>
    </BoxGrid>
  );
}

/**
 * The live Excel link: Excel connects to it once (Data > Get Data > From
 * Web), then Refresh All pulls the newest roster, lessons and billing. New
 * instructors and families show up as new rows by themselves.
 */
function LiveLinks() {
  const { data: links } = useData(() => getLiveRecordLinks());
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);
  // The live link is extra: if it can't load, the Download button above still works, so say nothing.
  if (!links) return null;
  if (!links.excelUrl) {
    // A setup note for developers (which SQL file to run) goes to the console; staff get a plain sentence.
    if (!links.message || isDevHint(links.message) || isUnavailable(links.message)) {
      if (links.message) plainError(new Error(links.message), '');
      return null;
    }
    return (
      <ThemedText type="small" themeColor="textSecondary">
        {links.message}
      </ThemedText>
    );
  }
  const url = links.excelUrl;
  async function copy() {
    if (Platform.OS === 'web' && navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      await Share.share({ message: url });
    }
  }
  return (
    <View style={{ gap: Spacing.two }}>
      <ThemedText type="smallBold">Live Excel sheet</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Always has the newest roster, lessons and billing. Share it only with staff.
      </ThemedText>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Button title={copied ? 'Copied' : Platform.OS === 'web' ? 'Copy live Excel link' : 'Share live Excel link'} variant="secondary" onPress={copy} />
        </View>
        {links.googleSheetUrl && (
          <View style={styles.grow}>
            <Button title="Open the Google Sheet" variant="secondary" onPress={() => Linking.openURL(links.googleSheetUrl!)} />
          </View>
        )}
      </View>
      <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => setHelp(!help)}>
        {help ? 'Hide steps' : 'How to connect Excel'}
      </ThemedText>
      {help && (
        <ThemedText type="small">
          1. In Excel, open a blank workbook.{'\n'}2. Data → Get Data → From Other Sources → From Web, paste the link, OK.{'\n'}3. Tick
          the tabs you want (Roster, Lessons, Member billing…) and click Load.{'\n'}4. Data → Refresh All whenever you want the latest.
          To refresh on open: Data → Queries & Connections, right-click each query → Properties → Refresh data when opening the file.
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  problem: { gap: Spacing.one },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flexGrow: 0 },
});
