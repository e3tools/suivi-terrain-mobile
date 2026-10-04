import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { t } from '@/i18n';
import { colors, MIN_TOUCH, radius, space } from '@/theme/tokens';

export type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'primary';

const TONES: Record<Tone, { fg: string; bg: string; border: string }> = {
  good: { fg: colors.good, bg: colors.goodSoft, border: '#BFDDC7' },
  warn: { fg: colors.warn, bg: colors.warnSoft, border: '#EBD3A8' },
  bad: { fg: colors.bad, bg: colors.badSoft, border: '#F0C4BE' },
  neutral: { fg: colors.ink2, bg: colors.muted, border: colors.border },
  primary: { fg: colors.primary, bg: colors.primarySoft, border: '#BFD9D5' },
};

export function tone(t: Tone) {
  return TONES[t];
}

export function Txt({
  variant = 'body',
  style,
  ...rest
}: TextProps & { variant?: 'title' | 'heading' | 'body' | 'small' | 'label' | 'big' }) {
  return <Text style={[styles.text, styles[variant], style]} {...rest} />;
}

const MULTILINE_ROOM = 96;

/**
 * Page frame with a fixed footer for the primary action. The keyboard never covers the field being
 * typed in: the content scrolls the focused input above the keyboard, and the footer rides on top of
 * the keyboard so the primary action stays reachable.
 */
export function Screen({
  children,
  footer,
  header,
  scroll = true,
  tab = false,
}: {
  children: ReactNode;
  footer?: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  /** A tab's root screen: the tab bar sits below it and owns the bottom safe area. */
  tab?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  return (
    <SafeAreaView style={styles.screen} edges={tab ? ['top'] : ['top', 'bottom']}>
      {header}
      {scroll ? (
        <KeyboardAwareScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          // Scrolling follows the caret, which sits at the top of a multi-line box: leave room for
          // the whole box (110 pt) above the footer, not just its first line.
          bottomOffset={footerHeight + space.md + MULTILINE_ROOM}>
          {children}
        </KeyboardAwareScrollView>
      ) : (
        <View style={[styles.content, { flex: 1 }]}>{children}</View>
      )}
      {footer ? (
        // The safe area already pads the bottom; while the keyboard is up that inset is under it.
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
          <View style={styles.footer} onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}>
            {footer}
          </View>
        </KeyboardStickyView>
      ) : null}
    </SafeAreaView>
  );
}

export function Header({ title, subtitle, back = true }: { title: string; subtitle?: string; back?: boolean }) {
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.backButton}>
          <Icon name="chevronLeft" size={22} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <Txt variant="heading">{title}</Txt>
        {subtitle ? <Txt variant="small">{subtitle}</Txt> : null}
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionLabel({ children, right }: { children: string; right?: string }) {
  return (
    <View style={styles.sectionRow}>
      <Txt variant="label">{children}</Txt>
      {right ? <Txt variant="small">{right}</Txt> : null}
    </View>
  );
}

/** Status pill: colour, icon and word together, never colour alone. */
export function Pill({ label, toneName, icon }: { label: string; toneName: Tone; icon?: IconName }) {
  const c = TONES[toneName];
  return (
    <View style={[styles.pill, { backgroundColor: c.bg, borderColor: c.border }]}>
      {icon ? <Icon name={icon} size={14} color={c.fg} /> : null}
      <Text style={[styles.pillText, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

export function Banner({
  toneName,
  icon,
  title,
  body,
  onPress,
}: {
  toneName: Tone;
  icon: IconName;
  title?: string;
  body?: ReactNode;
  onPress?: () => void;
}) {
  const c = TONES[toneName];
  const content = (
    <View style={[styles.banner, { backgroundColor: c.bg, borderColor: c.border }]}>
      <Icon name={icon} size={22} color={c.fg} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={[styles.bannerTitle, { color: c.fg }]}>{title}</Text> : null}
        {typeof body === 'string' ? <Text style={[styles.bannerBody, { color: c.fg }]}>{body}</Text> : body}
      </View>
      {onPress ? <Icon name="chevronRight" size={18} color={c.fg} /> : null}
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {content}
    </Pressable>
  ) : (
    content
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  ...rest
}: PressableProps & {
  title: string;
  variant?: 'primary' | 'dark' | 'secondary' | 'link';
  loading?: boolean;
  icon?: IconName;
}) {
  const isDisabled = disabled || loading;
  const fg = variant === 'secondary' || variant === 'link' ? colors.ink : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[`button_${variant}`],
        (pressed || isDisabled) && { opacity: isDisabled ? 0.5 : 0.8 },
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={fg} /> : null}
          <Text
            style={[
              styles.buttonText,
              { color: fg },
              variant === 'link' && { textDecorationLine: 'underline', fontWeight: '500' },
            ]}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: space.sm }}>
      <Txt style={styles.fieldLabel}>
        {label} {hint ? <Text style={{ fontWeight: '400', color: colors.ink2 }}>{hint}</Text> : null}
      </Txt>
      <TextInput
        placeholderTextColor={colors.ink2}
        style={[styles.input, props.multiline && { minHeight: 88, textAlignVertical: 'top' }]}
        {...props}
      />
    </View>
  );
}

export function Choice<T extends string>({
  options,
  value,
  onChange,
  columns = false,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  columns?: boolean;
}) {
  return (
    <View style={[{ gap: space.sm }, columns && { flexDirection: 'row' }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.choice, columns && { flex: 1, justifyContent: 'center' }, selected && styles.choiceSelected]}>
            <View style={[styles.radio, selected && styles.radioSelected]}>
              {selected ? <View style={styles.radioDot} /> : null}
            </View>
            <Txt>{option.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Txt variant="small" style={styles.statLabel}>
        {label}
      </Txt>
      <Txt style={styles.statValue}>{value}</Txt>
    </View>
  );
}

export function CheckRow({ ok, text, warnTone = 'warn' }: { ok: boolean; text: string; warnTone?: Tone }) {
  const c = TONES[ok ? 'good' : warnTone];
  return (
    <View style={styles.checkRow}>
      <Icon name={ok ? 'check' : 'alert'} size={20} color={c.fg} />
      <Txt style={{ flex: 1, color: ok ? colors.ink : c.fg }}>{text}</Txt>
    </View>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.sm,
    gap: space.sm,
    backgroundColor: colors.page,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginLeft: -space.sm },
  text: { color: colors.ink },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  heading: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 20, color: colors.ink2 },
  label: { fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: colors.ink2 },
  big: { fontSize: 40, fontWeight: '700', lineHeight: 44 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  pillText: { fontSize: 13, fontWeight: '700' },
  banner: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, alignItems: 'flex-start' },
  bannerTitle: { fontSize: 16, fontWeight: '700' },
  bannerBody: { fontSize: 15, lineHeight: 21 },
  button: {
    minHeight: 54,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  button_primary: { backgroundColor: colors.primary },
  button_dark: { backgroundColor: colors.ink },
  button_secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  button_link: { minHeight: MIN_TOUCH, backgroundColor: 'transparent' },
  buttonText: { fontSize: 17, fontWeight: '700' },
  fieldLabel: { fontWeight: '700' },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.ink,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingHorizontal: space.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  choiceSelected: { borderColor: colors.primary, borderWidth: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.ink2, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: colors.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  stat: { flex: 1, backgroundColor: colors.page, borderRadius: radius.md, padding: space.md, gap: 2 },
  statLabel: { textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 12 },
  statValue: { fontSize: 18, fontWeight: '700' },
  checkRow: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.lg },
});
