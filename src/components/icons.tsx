import type { LucideIcon } from 'lucide-react-native';
import ArchiveRestore from 'lucide-react-native/icons/archive-restore';
import ArrowLeftRight from 'lucide-react-native/icons/arrow-left-right';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import Award from 'lucide-react-native/icons/award';
import Bell from 'lucide-react-native/icons/bell';
import BookUser from 'lucide-react-native/icons/book-user';
import Calendar from 'lucide-react-native/icons/calendar';
import CalendarPlus from 'lucide-react-native/icons/calendar-plus';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import Eye from 'lucide-react-native/icons/eye';
import EyeOff from 'lucide-react-native/icons/eye-off';
import Pause from 'lucide-react-native/icons/pause';
import Play from 'lucide-react-native/icons/play';
import Plus from 'lucide-react-native/icons/plus';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import FileCheck from 'lucide-react-native/icons/file-check';
import FilePenLine from 'lucide-react-native/icons/file-pen-line';
import FilePlus from 'lucide-react-native/icons/file-plus';
import FlaskConical from 'lucide-react-native/icons/flask-conical';
import History from 'lucide-react-native/icons/history';
import House from 'lucide-react-native/icons/house';
import IdCard from 'lucide-react-native/icons/id-card';
import Inbox from 'lucide-react-native/icons/inbox';
import ListOrdered from 'lucide-react-native/icons/list-ordered';
import LogOut from 'lucide-react-native/icons/log-out';
import MessageSquare from 'lucide-react-native/icons/message-square';
import PanelLeft from 'lucide-react-native/icons/panel-left';
import ReceiptText from 'lucide-react-native/icons/receipt-text';
import Repeat from 'lucide-react-native/icons/repeat';
import Search from 'lucide-react-native/icons/search';
import Send from 'lucide-react-native/icons/send';
import Settings from 'lucide-react-native/icons/settings';
import Sheet from 'lucide-react-native/icons/sheet';
import Signature from 'lucide-react-native/icons/signature';
import User from 'lucide-react-native/icons/user';
import Users from 'lucide-react-native/icons/users';
import Wallet from 'lucide-react-native/icons/wallet';
import Waves from 'lucide-react-native/icons/waves';
import X from 'lucide-react-native/icons/x';

/**
 * The app's icons, all from Lucide (lucide.dev). Each is imported by path
 * because Metro doesn't tree-shake: importing from the package root would
 * bundle every icon Lucide has.
 */
const ICONS = {
  account: ReceiptText,
  award: Award,
  bell: Bell,
  calendar: Calendar,
  'calendar-plus': CalendarPlus,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'arrow-right': ArrowRight,
  alert: CircleAlert,
  eye: Eye,
  'eye-off': EyeOff,
  pause: Pause,
  play: Play,
  plus: Plus,
  'chevron-right': ChevronRight,
  close: X,
  decided: CircleCheck,
  directory: BookUser,
  feedback: MessageSquare,
  history: History,
  home: House,
  'id-card': IdCard,
  inbox: Inbox,
  logout: LogOut,
  offer: Send,
  panel: PanelLeft,
  people: Users,
  person: User,
  repeat: Repeat,
  restore: ArchiveRestore,
  search: Search,
  settings: Settings,
  sign: Signature,
  'slip-new': FilePlus,
  'slip-saved': FilePenLine,
  'slip-sent': FileCheck,
  spreadsheet: Sheet,
  swap: ArrowLeftRight,
  'test-data': FlaskConical,
  waitlist: ListOrdered,
  wallet: Wallet,
  waves: Waves,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, color, strokeWidth = 1.75 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  const Glyph = ICONS[name];
  return <Glyph size={size} color={color} strokeWidth={strokeWidth} />;
}
