import { router, Stack } from 'expo-router';

import { Screen } from '@/components/basics';
import { HomeLink } from '@/components/home-link';
import { ThemedText } from '@/components/themed-text';
import { getFamily, getInstructor, getManagerProfile, getSwimmers, type SignedInAccount } from '@/data/api';
import { useData } from '@/data/use-data';
import { updateSession, useSession } from '@/features/auth/session';
import { FamilySetup } from '@/features/setup/family-setup';
import { InstructorSetup } from '@/features/setup/instructor-setup';
import { ManagerSetup } from '@/features/setup/manager-setup';
import { LoadError } from '@/features/records/load-error';

/**
 * First-time setup. A brand-new account lands here after signing in and can't
 * reach the rest of the app until it's done (see the root layout). Families add
 * the parent's details and their swimmers; instructors add their profile, who
 * they teach and their weekly availability; managers add their profile, plus
 * availability if they teach. Later, "Edit my profile" in the profile menu
 * opens the same screens to change it.
 */
export default function Setup() {
  const session = useSession();
  const role = session?.role;
  const id = session?.accountId ?? '';
  // Load once: the form keeps its own copy while it's being filled in.
  const { data, error } = useData(async () => {
    if (role === 'family') {
      const [family, swimmers] = await Promise.all([getFamily(id), getSwimmers({ familyId: id })]);
      return { family, swimmers };
    }
    if (role === 'instructor') return { instructor: await getInstructor(id) };
    if (role === 'manager') return { manager: (await getManagerProfile(id)) ?? null };
    return {};
  }, [role, id]);

  if (!session || !data) {
    return (
      <Screen narrow>
        {session && error ? (
          <LoadError what="Your profile" error={error} />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        )}
      </Screen>
    );
  }

  // First time: open the role's home. Editing later: go back to where they came from,
  // or home when there is nowhere to go back to (opened by a reload or a link).
  const firstTime = !!session.needsSetup;
  const onDone = (account: SignedInAccount) => {
    updateSession(account);
    if (firstTime) {
      // Wait a tick so the root layout has unlocked the role's screens.
      setTimeout(() => router.replace(`/${account.role}`), 0);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(`/${account.role}`);
    }
  };

  // Editing with no history (after a reload): the header has no back arrow, so offer the way home.
  const homeButton = !firstTime && !router.canGoBack() && (
    <Stack.Screen
      options={{
        headerLeft: () => <HomeLink to={`/${session.role}`} />,
      }}
    />
  );

  if (role === 'family' && data.family) {
    return (
      <>
        {homeButton}
        <FamilySetup family={data.family} swimmers={data.swimmers ?? []} onDone={onDone} />
      </>
    );
  }
  if (role === 'instructor' && data.instructor) {
    return (
      <>
        {homeButton}
        <InstructorSetup instructor={data.instructor} onDone={onDone} />
      </>
    );
  }
  if (role === 'manager' && data.manager !== undefined) {
    return (
      <>
        {homeButton}
        <ManagerSetup profile={data.manager ?? undefined} fallbackName={session.displayName} onDone={onDone} />
      </>
    );
  }
  return (
    <Screen narrow>
      <ThemedText>Your account isn’t linked to a family or instructor record yet. Ask a manager to check it.</ThemedText>
    </Screen>
  );
}
