import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { startCheckout, type AppSettings } from '@/data/api';

export type CheckoutOutcome = 'booked' | 'paid' | 'opened' | 'cancelled';

/**
 * Phone: open Stripe's secure checkout in an in-app browser sheet. When the
 * family finishes, Stripe sends them back to mibcswim://checkout-done and the
 * sheet closes. The lesson books a moment later, when Stripe confirms.
 */
export async function openCheckout(requestId: string, _mode: AppSettings['paymentsMode']): Promise<CheckoutOutcome> {
  const returnUrl = Linking.createURL('checkout-done');
  const res = await startCheckout(requestId, returnUrl);
  if (res.kind === 'confirmed') return 'booked';
  const result = await WebBrowser.openAuthSessionAsync(res.url, returnUrl);
  if (result.type === 'success' && result.url.includes('checkout=success')) return 'paid';
  return 'cancelled';
}
