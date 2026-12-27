import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  FadeIn,
  FadeInUp,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useGrowing, type Growing } from '@/components/grow';
import { useAnchor } from '@/components/anchor';
import { Backdrop } from '@/components/backdrop';
import { CloseButton } from '@/components/close-button';
import { useFieldLabel } from '@/components/field-label';
import { FOCUS_RING } from '@/components/focus-ring';
import { Icon } from '@/components/icons';
import { LiftBox } from '@/components/lift-box';
import { PressScale, SlidingHighlight, useFrames } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { GlassLayer } from '@/components/glass';
import { BorderWidth, font, Motion, Radius, Scale, Spacing } from '@/constants/theme';
import { useControlHeight, useDense } from '@/hooks/use-dense';
import { useShadows, useTheme } from '@/hooks/use-theme';

/**
 * The app's standard pickers and layouts, so every screen looks the same:
 * - Segmented: a few choices side by side in one bar (like Month / Week / Day).
 * - SelectMenu: a dropdown that opens a list with a search box, for longer lists.
 * - CheckBoxes: square tick boxes when more than one can be picked.
 * - SearchBox, and BoxGrid for laying out cards as same-size boxes.
 */

export interface Option<T extends string> {
  value: T;
  label: string;
  /** A second line under the label in a dropdown. */
  detail?: string;
}

/**
 * A few choices in one bar. The selected one slides over. When the bar is too
 * narrow for every label (a phone), the choices become plain radio buttons in
 * columns instead of cutting the words off.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
  stretch = true,
}: {
  options: readonly Option<T>[];
  value?: T;
  onChange: (next: T) => void;
  disabled?: boolean;
  /** Fill the width (default), or hug the labels. */
  stretch?: boolean;
}) {
  const theme = useTheme();
  const minHeight = useControlHeight() - Spacing.two;
  const { label: question } = useFieldLabel();
  const { frames, onLayoutAt } = useFrames(options.length);
  const [width, setWidth] = useState(0);
  const index = options.findIndex((o) => o.value === value);
  // About 8px per letter plus padding: wrap when the longest label won't fit its share.
  const longest = Math.max(0, ...options.map((o) => o.label.length));
  const needed = longest * 8.5 + Spacing.three * 2 + 6;
  const wrap = stretch && options.length > 2 && width > 0 && width / options.length < needed;

  if (wrap) {
    const cols = Math.max(2, Math.min(options.length === 4 ? 2 : 3, Math.floor(width / needed)));
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={question} style={styles.segmentGrid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <PressScale
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled }}
              aria-checked={on}
              disabled={disabled}
              onPress={() => onChange(o.value)}
              containerStyle={{ width: `${100 / cols}%` as `${number}%` }}
              style={({ hovered }) => [styles.choice, { minHeight: minHeight + Spacing.one }, hovered && { backgroundColor: theme.backgroundElement }]}>
              <RadioDot on={on} />
              <ThemedText type="small" style={styles.checkLabel}>
                {o.label}
              </ThemedText>
            </PressScale>
          );
        })}
      </View>
    );
  }

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={question}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segmented, { backgroundColor: theme.backgroundElement }, !stretch && { alignSelf: 'flex-start' }]}>
      {index >= 0 && (
        <SlidingHighlight frames={frames} index={index} style={[styles.segmentOn, { backgroundColor: theme.raised, borderColor: theme.inputBorder }]} />
      )}
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <View key={o.value} onLayout={onLayoutAt(i)} style={stretch && styles.segmentCell}>
            <PressScale
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled }}
              aria-checked={on}
              disabled={disabled}
              onPress={() => onChange(o.value)}
              style={[styles.segment, { minHeight }]}>
              <ThemedText
                type={on ? 'smallBold' : 'small'}
                themeColor={on ? 'text' : 'textSecondary'}
                numberOfLines={2}
                style={styles.segmentText}>
                {o.label}
              </ThemedText>
            </PressScale>
          </View>
        );
      })}
    </View>
  );
}

/**
 * An on/off switch with a round knob, in club navy.
 * Same look everywhere (the platform switch is teal on the web).
 */
export function Toggle({
  value,
  onChange,
  disabled,
  accessibilityLabel,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <PressScale
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      aria-disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.toggleHit, disabled && { opacity: 0.5 }]}>
      <ToggleTrack on={value} />
    </PressScale>
  );
}

/**
 * Just the look of a Toggle, for a row that is itself the button. The knob
 * stretches a little as it slides across, then settles (no motion when the
 * person has asked for reduced motion).
 */
export function ToggleTrack({ on }: { on: boolean }) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    p.value = reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: 220 });
  }, [on, reduce, p]);
  const knob = useAnimatedStyle(() => ({
    transform: [
      { translateX: p.value * 18 },
      { scaleX: interpolate(p.value, [0, 0.5, 1], [1, 1.3, 1]) },
      { scaleY: interpolate(p.value, [0, 0.5, 1], [1, 0.86, 1]) },
    ],
  }));
  return (
    <View style={[styles.toggle, { backgroundColor: on ? theme.tint : theme.inputBorder, borderColor: on ? theme.tint : theme.inputBorder }]}>
      <Animated.View style={[styles.knob, knob]} />
    </View>
  );
}

/** A square tick box. */
export function TickBox({ on, size = 20 }: { on: boolean; size?: number }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.tick,
        { width: size, height: size, borderColor: on ? theme.tint : theme.inputBorder, backgroundColor: on ? theme.tint : 'transparent' },
      ]}>
      {on && <Icon name="check" size={size - 5} strokeWidth={3} color={theme.onTint} />}
    </View>
  );
}

/** A round button for one of several. */
export function RadioDot({ on }: { on: boolean }) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    p.set(reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: Motion.menu }));
  }, [on, reduce, p]);
  const dot = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ scale: 0.4 + p.get() * 0.6 }] }));
  return (
    <View style={[styles.radio, { borderColor: on ? theme.tint : theme.inputBorder }]}>
      <Animated.View style={[styles.radioDot, { backgroundColor: theme.tint }, dot]} />
    </View>
  );
}

/** Narrowest a tick box gets before the row drops to fewer columns. */
const CHECK_MIN = 160;

/** Tick boxes for picking several from a short list: a box and its label in even columns, with no frame around each. */
export function CheckBoxes<T extends string>({
  options,
  values,
  onChange,
  disabled,
}: {
  options: readonly Option<T>[];
  values: T[];
  onChange: (toggled: T) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const minHeight = useControlHeight();
  const { label: question } = useFieldLabel();
  // Whole columns of equal boxes, so a last one on its own line isn't stretched across.
  const [width, setWidth] = useState(0);
  const cols = Math.max(1, Math.min(options.length, Math.floor((width + Spacing.two) / (CHECK_MIN + Spacing.two))));
  const cell = width ? { width: Math.floor((width + Spacing.two - Spacing.two * (cols - 1)) / cols) } : styles.checkCell;
  return (
    <View role="group" aria-label={question} style={styles.checkGrid} onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
      {options.map((o) => {
        const on = values.includes(o.value);
        return (
          <PressScale
            key={o.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled }}
            aria-checked={on}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            containerStyle={cell}
            style={({ hovered }) => [styles.choice, { minHeight }, hovered && { backgroundColor: theme.backgroundElement }]}>
            <TickBox on={on} />
            <ThemedText type="small" style={styles.checkLabel}>
              {o.label}
            </ThemedText>
          </PressScale>
        );
      })}
    </View>
  );
}

/** A list longer than this gets a search box. */
const SEARCH_FROM = 7;

/** Narrowest a dropdown's list gets. */
const MENU_MIN = 240;

/** Widest a search box gets. */
export const SEARCH_WIDTH = 480;

/** A search box with a magnifier icon. */
export function SearchBox({
  value,
  onChange,
  placeholder = 'Search',
  autoFocus,
  fill,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** As wide as what it's in, for the top of a dropdown. */
  fill?: boolean;
}) {
  const theme = useTheme();
  const dense = useDense();
  const minHeight = useControlHeight();
  return (
    <View {...FOCUS_RING} style={[styles.search, fill && styles.searchFill, { minHeight }, { borderColor: theme.inputBorder, backgroundColor: theme.background }]}>
      <Icon name="search" size={18} color={theme.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        autoCorrect={false}
        style={[styles.searchInput, dense && styles.dense, { color: theme.text }]}
      />
      {!!value && (
        <CloseButton label="Clear search" size={16} onPress={() => onChange('')} />
      )}
    </View>
  );
}

/** Does an item match the words typed in a search box? Every word must appear somewhere. */
export function matchesSearch(query: string, ...fields: (string | number | undefined | null)[]) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = fields.filter((f) => f !== undefined && f !== null).join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
}

/**
 * A dropdown: a box showing the choice, which opens a list with a search box.
 * One choice (`value`) or several (`values`, with tick boxes and a Done button).
 */
export function SelectMenu<T extends string>({
  options,
  value,
  values,
  onChange,
  placeholder = 'Choose…',
  title,
  disabled,
  searchPlaceholder,
  compact,
}: {
  options: readonly Option<T>[];
  value?: T;
  values?: T[];
  onChange: (next: T) => void;
  placeholder?: string;
  /** Heading of the open list. */
  title?: string;
  disabled?: boolean;
  searchPlaceholder?: string;
  /** Less padding, for a short value like a time in a tight row. */
  compact?: boolean;
}) {
  const theme = useTheme();
  const shadows = useShadows();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { label: question, hintId } = useFieldLabel();
  const name = title ?? question;
  const dense = useDense();
  const minHeight = useControlHeight();
  const multi = !!values;
  const picked = multi ? options.filter((o) => values.includes(o.value)) : options.filter((o) => o.value === value);
  const shown = options.filter((o) => matchesSearch(query, o.label, o.detail));
  const summary =
    picked.length === 0 ? placeholder : picked.length <= 2 ? picked.map((o) => o.label).join(', ') : `${picked.length} selected`;

  const { ref, measure, style: position } = useAnchor(MENU_MIN);
  /** On a computer the list hangs from its box like any dropdown. A phone gets a sheet with a title over a dimmed page. */
  const hangs = !!position;
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  // Web: a list with no search box opens on the current choice, ready for the arrow keys.
  const list = useRef<ComponentRef<typeof View>>(null);
  const searches = options.length > SEARCH_FROM;
  useEffect(() => {
    if (Platform.OS !== 'web' || !open || searches) return;
    const t = setTimeout(() => {
      const box = list.current as unknown as HTMLElement | null;
      (box?.querySelector<HTMLElement>('[aria-checked="true"]') ?? box?.querySelector<HTMLElement>('[aria-checked]'))?.focus();
    }, 30);
    return () => clearTimeout(t);
  }, [open, searches]);

  return (
    <>
      <View ref={ref}>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={name ? `${name}: ${summary}` : summary}
          {...({ 'aria-haspopup': 'dialog', 'aria-describedby': hintId } as object)}
          disabled={disabled}
          onPress={() => {
            measure();
            setOpen(true);
          }}
          aria-expanded={open}
          style={({ hovered }) => [
            styles.field,
            compact && styles.fieldCompact,
            { minHeight },
            { borderColor: open ? theme.link : hovered ? theme.textSecondary : theme.inputBorder, backgroundColor: theme.background },
            disabled && { opacity: 0.5 },
          ]}>
          <ThemedText numberOfLines={1} style={[styles.fieldText, dense && styles.dense]} themeColor={picked.length ? 'text' : 'textSecondary'}>
            {summary}
          </ThemedText>
          <Icon name="chevron-down" size={18} color={theme.textSecondary} />
        </PressScale>
      </View>

      <Modal visible={open} transparent animationType={hangs ? 'none' : 'fade'} onRequestClose={close} aria-label={name ?? placeholder}>
        <View style={[styles.backdrop, !hangs && { backgroundColor: theme.scrim }]}>
          {/* Tapping outside the list closes it. A sibling, not a parent, so taps inside the list (its search box) don't close it. */}
          <Backdrop onPress={close} />
          <Animated.View
            entering={FadeInUp.duration(Motion.menu).withInitialValues({ transform: [{ translateY: -Spacing.one }] })}
            style={[styles.sheet, { borderColor: theme.glassBorder, boxShadow: shadows.floating }, position, hangs && styles.menu]}>
            <GlassLayer />
            {!hangs && (
              <View style={styles.sheetHead}>
                <ThemedText type="smallBold" style={{ flex: 1 }}>
                  {name ?? placeholder}
                </ThemedText>
                <CloseButton onPress={close} />
              </View>
            )}
            {searches && (
              <View style={[styles.sheetSearch, hangs && styles.menuSearch]}>
                <SearchBox fill value={query} onChange={setQuery} placeholder={searchPlaceholder ?? 'Search'} autoFocus />
              </View>
            )}
            <ScrollView role={multi ? 'group' : 'radiogroup'} aria-label={name ?? placeholder} style={styles.sheetList} contentContainerStyle={styles.sheetOptions} keyboardShouldPersistTaps="handled">
              {shown.length === 0 && (
                <ThemedText role="status" type="small" themeColor="textSecondary" style={styles.sheetEmpty}>
                  Nothing matches “{query}”.
                </ThemedText>
              )}
              <View ref={list}>
              {shown.map((o) => {
                const on = multi ? values.includes(o.value) : o.value === value;
                return (
                    <PressScale
                      key={o.value}
                      accessibilityRole={multi ? 'checkbox' : 'radio'}
                      accessibilityState={{ checked: on }}
                      aria-checked={on}
                      onPress={() => {
                        onChange(o.value);
                        if (!multi) close();
                      }}
                      style={({ hovered }) => [
                        styles.option,
                        { minHeight },
                        (hovered || on) && { backgroundColor: on ? theme.tintSoft : theme.backgroundElement },
                      ]}>
                      {multi && <TickBox on={on} />}
                      <View style={{ flex: 1 }}>
                        <ThemedText type="small" style={on && font(500)}>{o.label}</ThemedText>
                        {!!o.detail && (
                          <ThemedText type="small" themeColor="textSecondary">
                            {o.detail}
                          </ThemedText>
                        )}
                      </View>
                      {!multi && on && <Icon name="check" color={theme.link} />}
                    </PressScale>
                );
              })}
              </View>
            </ScrollView>
            {multi && (
              <View style={[styles.sheetFoot, { borderTopColor: theme.backgroundSelected }]}>
                <PressScale
                  accessibilityRole="button"
                  onPress={close}
                  style={[styles.done, { backgroundColor: theme.tint }]}>
                  <ThemedText type="smallBold" style={{ color: theme.onTint }}>
                    Done
                  </ThemedText>
                </PressScale>
              </View>
            )}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

/** Widest a box in a BoxGrid gets, so one on its own never becomes a bar across the page. */
const BOX_MAX = 440;

/**
 * Lays cards out as same-size boxes: as many columns as fit (each at least
 * `min` wide), every box in a row the same height, the last row not stretched.
 */
export function BoxGrid({
  children,
  min = 250,
  minHeight,
  label,
  hug,
  grow,
  onMore,
}: {
  children: ReactNode;
  min?: number;
  minHeight?: number;
  /** Announces the boxes as a list to screen readers, by this name if it isn't empty. */
  label?: string;
  /** Let each box keep its own height. */
  hug?: boolean;
  /** Set when the children are already only the ones to draw. */
  grow?: Growing;
  /** There's more on the server: called when the end is near. */
  onMore?: () => void;
}) {
  const [width, setWidth] = useState(0);
  const gap = Spacing.three;
  const cols = width ? Math.max(1, Math.floor((width + gap) / (min + gap))) : 1;
  const cell = width ? Math.min(BOX_MAX, (width - gap * (cols - 1)) / cols) : undefined;
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean) as ReactNode[];
  const own = useGrowing(grow ? 0 : items.length, grow ? undefined : onMore);
  const { attach, onLayout: onGrew } = grow ?? own;
  const list = label !== undefined;
  return (
    <View
      ref={attach}
      role={list ? 'list' : undefined}
      aria-label={label || undefined}
      style={[styles.grid, hug && { alignItems: 'flex-start' }]}
      onLayout={(e: LayoutChangeEvent) => {
        setWidth(Math.floor(e.nativeEvent.layout.width));
        onGrew();
      }}>
      {(grow ? items : items.slice(0, own.count)).map((child, i) => (
        <Animated.View
          key={(child as { key?: string }).key ?? i}
          role={list ? 'listitem' : undefined}
          entering={FadeIn.duration(Motion.menu)}
          style={[styles.gridCell, cell ? { width: cell } : { width: '100%', maxWidth: BOX_MAX }, minHeight ? { minHeight } : undefined]}>
          {child}
        </Animated.View>
      ))}
    </View>
  );
}

/** A card that fills its BoxGrid cell. Lifts under the mouse when given onPress. */
export function Box({ children, onPress, highlight }: { children: ReactNode; onPress?: () => void; highlight?: string }) {
  return (
    <LiftBox onPress={onPress} containerStyle={{ flexGrow: 1 }} style={[styles.box, !!highlight && { borderColor: highlight, borderWidth: 2 }]}>
      {children}
    </LiftBox>
  );
}

/** A label above a value, on its own line (instead of joining facts with dots). */
export function Fact({ label, value }: { label: string; value?: string | number }) {
  if (value === undefined || value === '') return null;
  return (
    <View style={styles.fact}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.factLabel} numberOfLines={1}>
        {label}
      </ThemedText>
      <ThemedText type="small" style={styles.factValue}>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: { flexDirection: 'row', padding: Spacing.one, borderRadius: Radius.button + Spacing.one, maxWidth: '100%' },
  segmentCell: { flex: 1 },
  /** The outline is what tells the chosen one apart at 3:1, as WCAG asks of controls. */
  segmentOn: { borderRadius: Radius.button, borderWidth: BorderWidth },
  segment: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: { textAlign: 'center' },
  segmentGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -Spacing.two },
  /** One radio button or tick box with its label. Its hover patch reaches past the text, so the box itself lines up with the field above. */
  choice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.small, paddingHorizontal: Spacing.two, paddingVertical: Spacing.one },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  toggleHit: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  toggle: { width: 44, height: 26, borderRadius: 13, borderWidth: 1, padding: 2, justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#ffffff', boxShadow: '0px 1px 2px rgba(16, 24, 40, 0.2)' },
  tick: { borderWidth: 1.5, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  checkGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.two, marginHorizontal: -Spacing.two },
  checkCell: { flexGrow: 1, flexBasis: CHECK_MIN },
  checkLabel: { flexShrink: 1 },
  search: {
    width: '100%',
    maxWidth: SEARCH_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: BorderWidth,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
  },
  searchFill: { maxWidth: '100%' },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: Spacing.two, ...Scale.body, ...font(400), outlineStyle: 'none' } as object,
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: BorderWidth,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
  },
  fieldCompact: { paddingHorizontal: Spacing.two, gap: Spacing.one },
  fieldText: { flex: 1, ...Scale.body },
  /** 16px stops iPhone Safari zooming in on a focused input; a computer doesn't need it. */
  dense: { ...Scale.small, paddingVertical: 0 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  sheet: {
    width: 440,
    maxWidth: '100%',
    maxHeight: '80%',
    borderRadius: Radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', padding: Spacing.three, paddingBottom: Spacing.two },
  sheetSearch: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  sheetList: { flexGrow: 0 },
  sheetOptions: { padding: Spacing.two },
  menu: { borderRadius: Radius.input + Spacing.one },
  menuSearch: { padding: Spacing.two, paddingBottom: 0 },
  sheetEmpty: { padding: Spacing.three },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Radius.small,
  },
  sheetFoot: { padding: Spacing.three, borderTopWidth: 1 },
  done: { borderRadius: Radius.button, paddingVertical: Spacing.two, alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, alignItems: 'stretch' },
  gridCell: { flexDirection: 'column' },
  box: { padding: Spacing.four },
  fact: { flexDirection: 'row', gap: Spacing.three, paddingVertical: 0 },
  // The label keeps its column however long the value is, and a long email wraps instead of pushing it.
  factLabel: { width: 96, flexShrink: 0 },
  factValue: { flex: 1, minWidth: 0, fontWeight: 500 },
});
