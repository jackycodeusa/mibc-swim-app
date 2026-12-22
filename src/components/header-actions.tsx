import { View } from 'react-native';

import { ProfileMenu } from '@/components/profile-menu';
import { Spacing } from '@/constants/theme';
import { NotificationBell } from '@/features/notifications/bell';
import { useDense } from '@/hooks/use-dense';

/** Top right of every signed-in view: the notification bell and the account menu. */
export function HeaderActions() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: useDense() ? Spacing.three : 0 }}>
      <NotificationBell />
      <ProfileMenu />
    </View>
  );
}
