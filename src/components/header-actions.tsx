import { View } from 'react-native';

import { ProfileMenu } from '@/components/profile-menu';
import { NotificationBell } from '@/features/notifications/bell';

/** Top right of every signed-in view: the notification bell and the account menu. */
export function HeaderActions({ onHero = false }: { /** On a hero's navy water, so the bell turns white. */ onHero?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <NotificationBell onHero={onHero} />
      <ProfileMenu />
    </View>
  );
}
