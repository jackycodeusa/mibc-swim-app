import { WEB_BASE } from '@/constants/web-base';
import { startCheckout, type AppSettings } from '@/data/api';

export type CheckoutOutcome = 'booked' | 'paid' | 'opened' | 'cancelled';

/**
 * Computer: open Stripe's secure checkout in a new window, so this tab stays
 * signed in. The window is opened right away (browsers block pop-ups opened
 * later), then pointed at Stripe once the checkout page is ready. This page
 * updates by itself when Stripe confirms the payment.
 */
export async function openCheckout(requestId: string, mode: AppSettings['paymentsMode']): Promise<CheckoutOutcome> {
  const popup = mode === 'sample' ? null : window.open('', 'mibc-checkout', 'width=520,height=780');
  try {
    const res = await startCheckout(requestId, `${window.location.origin}${WEB_BASE}/checkout-done`);
    if (res.kind === 'confirmed') {
      popup?.close();
      return 'booked';
    }
    if (popup) popup.location.href = res.url;
    else window.open(res.url, '_blank');
    return 'opened';
  } catch (e) {
    popup?.close();
    throw e;
  }
}
