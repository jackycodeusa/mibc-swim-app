import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { Button, PageHeader, Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { useSession } from '@/features/auth/session';

/**
 * Where Stripe sends a family after checkout. On a phone the in-app browser
 * closes before this shows. On a computer it's the payment window: it closes
 * itself, and the app's own tab updates when the payment is confirmed.
 */
export default function CheckoutDone() {
  const { checkout } = useLocalSearchParams<{ checkout?: string }>();
  const session = useSession();
  const home = !session ? '/' : session.needsSetup ? '/setup' : (`/${session.role}` as const);
  const paid = checkout === 'success';
  const cancelled = checkout === 'cancel' || checkout === 'cancelled';

  useEffect(() => {
    if (Platform.OS === 'web' && window.opener) {
      const t = setTimeout(() => window.close(), 2500);
      return () => clearTimeout(t);
    }
  }, []);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Payment' }} />
      <PageHeader
        title={paid ? 'Payment received' : cancelled ? 'Payment cancelled' : 'Payment'}
        subtitle={
          paid
            ? 'Thank you! Your lesson is being booked. You can close this window and go back to the app.'
            : cancelled
              ? 'No money was taken. Go back to the app to try again.'
              : 'You can close this window and go back to the app. Your lessons show there once a payment goes through.'
        }
      />
      <ThemedText type="small" themeColor="textSecondary">
        Payments are handled securely by Stripe.
      </ThemedText>
      <Button title="Back to the app" onPress={() => router.replace(home)} />
    </Screen>
  );
}
