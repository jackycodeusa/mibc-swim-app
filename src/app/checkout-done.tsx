import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { PageHeader, Screen } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';

/**
 * Where Stripe sends a family after checkout. On a phone the in-app browser
 * closes before this shows. On a computer it's the payment window: it closes
 * itself, and the app's own tab updates when the payment is confirmed.
 */
export default function CheckoutDone() {
  const { checkout } = useLocalSearchParams<{ checkout?: string }>();
  const paid = checkout === 'success';

  useEffect(() => {
    if (Platform.OS === 'web' && window.opener) {
      const t = setTimeout(() => window.close(), 2500);
      return () => clearTimeout(t);
    }
  }, []);

  return (
    <Screen>
      <PageHeader
        title={paid ? 'Payment received' : 'Payment cancelled'}
        subtitle={
          paid
            ? 'Thank you! Your lesson is being booked. You can close this window and go back to the app.'
            : 'No money was taken. Go back to the app to try again.'
        }
      />
      <ThemedText type="small" themeColor="textSecondary">
        Payments are handled securely by Stripe.
      </ThemedText>
    </Screen>
  );
}
