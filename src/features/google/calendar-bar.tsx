import * as Linking from 'expo-linking';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/basics';
import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { syncGoogle } from '@/data/api';
import { useTheme } from '@/hooks/use-theme';

const CALENDAR_ID = process.env.EXPO_PUBLIC_GOOGLE_CALENDAR_ID;

/**
 * The club's Google Calendar, above the manager's calendar: every booked
 * lesson is copied there by the google-sync function after each change.
 * "Sync now" pushes everything right away; "Open" shows the calendar itself.
 */
export function GoogleCalendarBar() {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  async function sync() {
    setBusy(true);
    setMessage(undefined);
    try {
      const r = await syncGoogle();
      setMessage(
        r.configured
          ? `Google Calendar is up to date. ${r.calendarEvents ?? 0} event${r.calendarEvents === 1 ? '' : 's'} changed.`
          : (r.message ?? 'Google Calendar isn’t connected yet. Add the Google keys in Supabase to turn it on.'),
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.bar, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
      <View style={styles.text}>
        <View style={styles.title}>
          <Icon name="calendar" size={18} color={theme.link} />
          <ThemedText type="smallBold">Google Calendar</ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          Every booked lesson is copied to the club’s Google Calendar, with the instructor, swimmer and family.
        </ThemedText>
        {message && <ThemedText type="small">{message}</ThemedText>}
      </View>
      <View style={styles.buttons}>
        <Button title={busy ? 'Syncing…' : 'Sync now'} variant="secondary" disabled={busy} onPress={sync} />
        {CALENDAR_ID && (
          <Button
            title="Open Google Calendar"
            variant="secondary"
            onPress={() => Linking.openURL(`https://calendar.google.com/calendar/embed?src=${encodeURIComponent(CALENDAR_ID)}`)}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Radius.card,
    padding: Spacing.three,
  },
  text: { flexGrow: 1, flexBasis: 280, gap: Spacing.half },
  title: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
