import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Small line icons for the sidebar, drawn with SVG so they look the same on
 * iPhone and web. All share a 24 x 24 box and a 1.8 stroke.
 */
export type IconName =
  | 'home'
  | 'calendar'
  | 'repeat'
  | 'plus'
  | 'slip-new'
  | 'slip-saved'
  | 'slip-sent'
  | 'wallet'
  | 'inbox'
  | 'check'
  | 'tick'
  | 'people'
  | 'person'
  | 'swimmer'
  | 'history'
  | 'pen'
  | 'gift'
  | 'chart'
  | 'gear'
  | 'logout'
  | 'bell'
  | 'swap'
  | 'star'
  | 'note'
  | 'id-card'
  | 'receipt'
  | 'search'
  | 'chevron-down'
  | 'list'
  | 'sun'
  | 'trophy'
  | 'close';

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: string }) {
  const s = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {PATHS[name](s)}
    </Svg>
  );
}

type Stroke = { stroke: string; strokeWidth: number; strokeLinecap: 'round'; strokeLinejoin: 'round'; fill: string };

const PATHS: Record<IconName, (s: Stroke) => React.ReactNode> = {
  home: (s) => <Path {...s} d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  calendar: (s) => (
    <>
      <Rect {...s} x={4} y={5.5} width={16} height={14.5} rx={2.5} />
      <Path {...s} d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  repeat: (s) => <Path {...s} d="M17 4.5 19.5 7 17 9.5M19.5 7H8a3.5 3.5 0 0 0-3.5 3.5V12M7 19.5 4.5 17 7 14.5M4.5 17H16a3.5 3.5 0 0 0 3.5-3.5V12" />,
  plus: (s) => (
    <>
      <Circle {...s} cx={12} cy={12} r={8.5} />
      <Path {...s} d="M12 8v8M8 12h8" />
    </>
  ),
  'slip-new': (s) => <Path {...s} d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13.5 3.5V9H19M12 12.5v5M9.5 15h5" />,
  'slip-saved': (s) => <Path {...s} d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13.5 3.5V9H19M8.5 13h7M8.5 16.5h4.5" />,
  'slip-sent': (s) => <Path {...s} d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13.5 3.5V9H19M9 14.5l2 2 4-4.5" />,
  wallet: (s) => (
    <>
      <Rect {...s} x={3.5} y={6} width={17} height={13} rx={2.5} />
      <Path {...s} d="M3.5 9.5h17M15.5 14h2" />
    </>
  ),
  inbox: (s) => <Path {...s} d="M4 13.5 6.5 5.5h11l2.5 8V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18zM4 13.5h4.5l1 2h5l1-2H20" />,
  check: (s) => (
    <>
      <Circle {...s} cx={12} cy={12} r={8.5} />
      <Path {...s} d="m8.5 12.2 2.4 2.4 4.6-5" />
    </>
  ),
  tick: (s) => <Path {...s} strokeWidth={2.6} d="m5.5 12.5 4.2 4.2 8.8-9.4" />,
  people: (s) => (
    <>
      <Circle {...s} cx={9} cy={8.5} r={3} />
      <Path {...s} d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.4c1.6.7 2.6 2.3 3 4.6" />
    </>
  ),
  person: (s) => (
    <>
      <Circle {...s} cx={12} cy={8.5} r={3.5} />
      <Path {...s} d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" />
    </>
  ),
  swimmer: (s) => (
    <>
      <Circle {...s} cx={16.5} cy={6.5} r={2} />
      <Path {...s} d="m6 12 4.5-3.5 3 2.5L11 13M3 16.5c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1M3 20c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1" />
    </>
  ),
  history: (s) => <Path {...s} d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9M12 8v4.2l2.8 1.8" />,
  pen: (s) => <Path {...s} d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17zM14 8l3 3M13 20h7" />,
  gift: (s) => (
    <>
      <Rect {...s} x={4} y={9} width={16} height={11} rx={1.5} />
      <Path {...s} d="M3 9h18M12 9v11M12 9c-1.5-4-5.5-4-5.5-1.5S12 9 12 9s5.5-.5 5.5-1.5S13.5 5 12 9" />
    </>
  ),
  chart: (s) => <Path {...s} d="M4.5 19.5h15M7 16v-4M11 16V8M15 16v-6M19 16V5" />,
  gear: (s) => (
    <>
      <Circle {...s} cx={12} cy={12} r={3} />
      <Path
        {...s}
        d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6"
      />
    </>
  ),
  bell: (s) => <Path {...s} d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0" />,
  swap: (s) => <Path {...s} d="M16 3.5 19.5 7 16 10.5M19.5 7h-12M8 13.5 4.5 17 8 20.5M4.5 17h12" />,
  star: (s) => <Path {...s} d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" />,
  note: (s) => <Path {...s} d="M5.5 4.5h13a1 1 0 0 1 1 1v9l-5 5h-9a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM19.5 14.5h-5v5M8.5 9h7M8.5 12.5h4" />,
  'id-card': (s) => (
    <>
      <Rect {...s} x={3.5} y={5.5} width={17} height={13} rx={2} />
      <Circle {...s} cx={9} cy={11} r={2} />
      <Path {...s} d="M6 15.5c.5-1.4 1.6-2 3-2s2.5.6 3 2M14.5 10h3M14.5 13h3" />
    </>
  ),
  receipt: (s) => <Path {...s} d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3zM9 8h6M9 11.5h6M9 15h3.5" />,
  search: (s) => <Path {...s} d="M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15 15l4.5 4.5" />,
  list: (s) => <Path {...s} d="M9 6.5h10.5M9 12h10.5M9 17.5h10.5M4.5 6.5h1M4.5 12h1M4.5 17.5h1" />,
  sun: (s) => (
    <>
      <Circle {...s} cx={12} cy={12} r={4} />
      <Path {...s} d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  trophy: (s) => <Path {...s} d="M8 4.5h8v5a4 4 0 0 1-8 0zM8 6.5H5v1.5a3 3 0 0 0 3 3M16 6.5h3v1.5a3 3 0 0 1-3 3M12 13.5v3.5M8.5 20h7M9.5 17h5v3h-5z" />,
  'chevron-down': (s) => <Path {...s} d="M6.5 9.5 12 15l5.5-5.5" />,
  close: (s) => <Path {...s} d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  logout: (s) => <Path {...s} d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M14.5 8l4 4-4 4M18.5 12H9.5" />,
};
