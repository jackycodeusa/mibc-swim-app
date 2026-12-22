import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Button, Card, Screen } from '@/components/basics';
import Animated from 'react-native-reanimated';

import { FadeInSoft, TabPanel } from '@/components/motion';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { signOut, useSession } from '@/features/auth/session';
import { pickAndSaveProfilePhoto, useProfilePhotos } from '@/features/profile/photo';
import { useTheme } from '@/hooks/use-theme';

export interface WizardStep {
  title: string;
  /** Names the part for a link that opens it directly: /setup?part=<id>. */
  id?: string;
  hint?: string;
  content: ReactNode;
  /** A problem to fix before moving on, in words for the person, or undefined. */
  check?: () => string | undefined;
}

/**
 * First-time setup, one step at a time: a progress bar, the step's fields,
 * and Back / Next. The last step's button saves everything.
 */
export function Wizard({
  intro,
  steps,
  finishLabel,
  onFinish,
}: {
  intro: string;
  steps: WizardStep[];
  finishLabel: string;
  onFinish: () => Promise<void>;
}) {
  const theme = useTheme();
  const session = useSession();
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<{ message: string; fromCheck: boolean }>();
  const [busy, setBusy] = useState(false);
  const step = steps[index];
  // Editing later, /setup?part=<id> opens the page scrolled to that part.
  const { part } = useLocalSearchParams<{ part?: string }>();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const jumpedAt = useRef<number>(undefined);
  const jumpTo = (y: number) => {
    // Follow the part while the page above it settles, then leave scrolling to the person.
    const now = Date.now();
    jumpedAt.current ??= now;
    if (now - jumpedAt.current < 1000) scrollRef.current?.scrollTo({ y: Math.max(0, y - Spacing.three), animated: false });
  };
  // A "fix this first" message goes away once it's fixed (e.g. the email got verified).
  const shownError = error?.fromCheck && step.check?.() !== error.message ? undefined : error?.message;
  const last = index === steps.length - 1;
  const firstTime = !!session?.needsSetup;

  // Web: the steps aren't separate pages, so the browser's Back button (or a
  // reload) would leave setup and lose everything typed. Ask first once past
  // the first step.
  useEffect(() => {
    if (Platform.OS !== 'web' || !firstTime || index === 0 || busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [firstTime, index, busy]);

  async function next() {
    const problem = step.check?.();
    setError(problem ? { message: problem, fromCheck: true } : undefined);
    if (problem) return;
    if (!last) {
      setIndex(index + 1);
      return;
    }
    setBusy(true);
    try {
      await onFinish();
    } catch (e) {
      setError({ message: (e as Error).message, fromCheck: false });
    } finally {
      setBusy(false);
    }
  }

  // Already set up: show every part on one page to change and save, not the first-time steps.
  if (session && !session.needsSetup) {
    const parts = steps.filter((x) => x.title !== 'Check and save');
    const saveAll = async () => {
      const problem = parts.map((x) => x.check?.()).find(Boolean);
      setError(problem ? { message: problem, fromCheck: false } : undefined);
      if (problem) return;
      setBusy(true);
      try {
        await onFinish();
      } catch (e) {
        setError({ message: (e as Error).message, fromCheck: false });
      } finally {
        setBusy(false);
      }
    };
    return (
      <Screen narrow scrollRef={scrollRef}>
        {parts.map((x) => (
          <Animated.View
            key={x.title}
            entering={FadeInSoft}
            style={styles.step}
            onLayout={part && x.id === part ? (e) => jumpTo(e.nativeEvent.layout.y) : undefined}>
            <View style={styles.stepHead}>
              <ThemedText style={styles.stepTitle}>{x.title}</ThemedText>
              {x.hint && <ThemedText themeColor="textSecondary">{x.hint}</ThemedText>}
            </View>
            {x.content}
          </Animated.View>
        ))}
        {error && (
          <ThemedText type="small" style={{ color: theme.danger }} accessibilityRole="alert">
            {error.message}
          </ThemedText>
        )}
        <Button title={busy ? 'Saving…' : 'Save changes'} disabled={busy} onPress={saveAll} />
      </Screen>
    );
  }

  return (
    <Screen narrow>
      {index === 0 && session?.needsSetup && <ThemedText themeColor="textSecondary">{intro}</ThemedText>}
      <View style={styles.progressWrap} accessibilityLabel={`Step ${index + 1} of ${steps.length}`}>
        <ThemedText type="small" themeColor="textSecondary">
          Step {index + 1} of {steps.length}
        </ThemedText>
        <View style={styles.bars}>
          {steps.map((s, i) => (
            <View
              key={s.title}
              style={[styles.bar, { backgroundColor: i <= index ? theme.tint : theme.backgroundSelected }]}
            />
          ))}
        </View>
      </View>

      <TabPanel index={index}>
        <View style={styles.step}>
          <View style={styles.stepHead}>
            <ThemedText style={styles.stepTitle}>{step.title}</ThemedText>
            {step.hint && <ThemedText themeColor="textSecondary">{step.hint}</ThemedText>}
          </View>
          {step.content}
        </View>
      </TabPanel>

      {shownError && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityRole="alert">
          {shownError}
        </ThemedText>
      )}
      <View style={styles.nav}>
        {index > 0 && (
          <View style={styles.navButton}>
            <Button
              title="Back"
              variant="secondary"
              disabled={busy}
              onPress={() => {
                setError(undefined);
                setIndex(index - 1);
              }}
            />
          </View>
        )}
        <View style={styles.navButton}>
          <Button title={busy ? 'Saving…' : last ? finishLabel : 'Next'} disabled={busy} onPress={next} />
        </View>
      </View>
      {session?.needsSetup && (
        <ThemedText type="linkPrimary" style={styles.signOut} onPress={signOut} accessibilityRole="button">
          Sign out and finish later
        </ThemedText>
      )}
    </Screen>
  );
}

/** A labelled text box. */
export function TextBox({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={label}
        {...props}
        style={[
          styles.input,
          props.multiline && styles.multiline,
          { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background },
          props.style,
        ]}
      />
      {hint && (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      )}
    </View>
  );
}

/** A label above any control (chips, steppers). */
export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      {children}
    </View>
  );
}

/** The signed-in person's profile picture with a button to add or change it. Saves right away. */
export function PhotoPicker({ hint }: { hint: string }) {
  const theme = useTheme();
  const session = useSession();
  const photos = useProfilePhotos();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const photo = session ? photos[session.accountId] : undefined;

  async function pick() {
    setError(undefined);
    setBusy(true);
    try {
      await pickAndSaveProfilePhoto();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <View style={styles.photoRow}>
        <Avatar photo={photo} size={64} name={session?.displayName} label="Your profile picture" />
        <View style={styles.photoText}>
          <ThemedText type="smallBold">Profile picture</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {hint}
          </ThemedText>
          <ThemedText type="linkPrimary" onPress={busy ? undefined : pick} accessibilityRole="button">
            {busy ? 'Saving picture…' : photo ? 'Change picture' : 'Add a picture'}
          </ThemedText>
          {error && (
            <ThemedText role="alert" type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          )}
        </View>
      </View>
    </Card>
  );
}

/** A review line: "Label  value". */
export function ReviewLine({ label, value }: { label: string; value?: string }) {
  return (
    <View style={styles.reviewLine}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.reviewLabel}>
        {label}
      </ThemedText>
      <ThemedText type="small" style={styles.reviewValue}>
        {value?.trim() ? value : '—'}
      </ThemedText>
    </View>
  );
}

/** Whole number from a text box, or NaN. */
export const wholeNumber = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);

const styles = StyleSheet.create({
  progressWrap: { gap: Spacing.one },
  bars: { flexDirection: 'row', gap: Spacing.one },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  step: { gap: Spacing.three },
  stepHead: { gap: Spacing.one },
  stepTitle: { fontSize: 26, lineHeight: 32, fontWeight: 600, letterSpacing: -0.4 },
  nav: { flexDirection: 'row', gap: Spacing.two },
  navButton: { flex: 1 },
  signOut: { textAlign: 'center', fontSize: 14 },
  field: { gap: Spacing.one + Spacing.half },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 16,
    ...font(500),
  },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  photoText: { flex: 1, gap: Spacing.half },
  reviewLine: { flexDirection: 'row', gap: Spacing.two },
  reviewLabel: { width: 120 },
  reviewValue: { flex: 1 },
});
