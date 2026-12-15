import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type PressableProps, type TextInputProps, type TextProps, type ViewStyle, type StyleProp } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, radius, space } from '../theme';
import { useApp } from '../lib/app-state';

type Weight = 'regular' | 'medium' | 'semibold';

export function T({ weight = 'regular', size = 15, color = colors.ink, style, ...p }: TextProps & { weight?: Weight; size?: number; color?: string }) {
  const { locale } = useApp();
  return <Text {...p} style={[{ fontFamily: fonts[locale][weight], fontSize: size, color, textAlign: 'auto', writingDirection: 'auto' }, style]} />;
}

export function Screen({ children, scroll = true, padded = true, style }: { children: React.ReactNode; scroll?: boolean; padded?: boolean; style?: StyleProp<ViewStyle> }) {
  const inner = <View style={[padded && { padding: space(5) }, { gap: space(4) }, style]}>{children}</View>;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: space(10) }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <View style={{ gap: space(1), marginBottom: space(1) }}>
      <T weight="semibold" size={22} accessibilityRole="header">{children}</T>
      {sub ? <T size={14} color={colors.muted}>{sub}</T> : null}
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', loading, disabled, style, ...p }: PressableProps & { title: string; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; loading?: boolean; style?: StyleProp<ViewStyle> }) {
  const v = {
    primary: { bg: colors.primary, fg: '#fff', border: colors.primary },
    secondary: { bg: colors.surface, fg: colors.ink, border: colors.lineStrong },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
    danger: { bg: colors.surface, fg: colors.danger, border: colors.danger },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}
      {...p}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : <T weight="medium" size={15} color={v.fg}>{title}</T>}
    </Pressable>
  );
}

export function Input({ label, hint, error, style, ...p }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const { locale } = useApp();
  return (
    <View style={{ gap: space(1.5) }}>
      <T weight="medium" size={13}>{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.subtle}
        style={[s.input, { fontFamily: fonts[locale].regular, borderColor: error ? colors.danger : colors.lineStrong }, style]}
        {...p}
      />
      {error ? <T size={12} color={colors.danger} accessibilityRole="alert">{error}</T> : hint ? <T size={12} color={colors.muted}>{hint}</T> : null}
    </View>
  );
}

export function Panel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.panel, style]}>{children}</View>;
}

export function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <View style={s.row}>
      <T size={14} color={colors.muted}>{label}</T>
      {typeof value === 'string' ? <T size={14} weight="medium">{value}</T> : value}
    </View>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'primary' | 'warning' | 'danger' | 'solid' }) {
  const c = {
    neutral: [colors.canvas, colors.muted],
    primary: [colors.soft, colors.primary],
    warning: [colors.warningSoft, colors.warning],
    danger: [colors.dangerSoft, colors.danger],
    solid: [colors.primary, '#fff'],
  }[tone];
  return (
    <View style={{ backgroundColor: c[0], borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <T size={12} weight="medium" color={c[1]}>{label}</T>
    </View>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space(10), gap: space(2) }}>
      <T weight="medium">{title}</T>
      {hint ? <T size={13} color={colors.muted} style={{ textAlign: 'center' }}>{hint}</T> : null}
      {action}
    </View>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useApp();
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: space(3), gap: space(2) }}>
      <T size={14} color={colors.danger}>{message}</T>
      {onRetry ? <Button variant="danger" title={t.common.retry} onPress={onRetry} /> : null}
    </View>
  );
}

export function Loading() {
  return <View style={{ paddingVertical: space(10), alignItems: 'center' }}><ActivityIndicator color={colors.primary} /></View>;
}

export const s = StyleSheet.create({
  btn: { height: 48, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(4) },
  input: { height: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space(3), backgroundColor: colors.surface, fontSize: 16, color: colors.ink, textAlign: 'auto' as any },
  panel: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
