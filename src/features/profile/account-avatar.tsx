import type { ComponentProps } from 'react';

import { Avatar } from '@/components/avatar';
import { usePhotoLookup } from '@/data/lookup';

/** Someone's profile picture, by account id. In a long list, only the pictures on screen are loaded. */
export function AccountAvatar({ accountId, photo, ...avatar }: { accountId: string } & ComponentProps<typeof Avatar>) {
  const photoOf = usePhotoLookup();
  return <Avatar {...avatar} photo={photoOf(accountId) ?? photo} />;
}
