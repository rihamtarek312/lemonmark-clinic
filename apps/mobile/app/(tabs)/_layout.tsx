import { Tabs } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useApp } from '../../src/lib/app-state';
import { colors, fonts } from '../../src/theme';

export default function TabsLayout() {
  const { t, locale } = useApp();
  const icon = (name: keyof typeof Feather.glyphMap) => ({ color, size }: { color: string; size: number }) => <Feather name={name} color={color} size={size - 2} />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.subtle,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts[locale].medium, fontSize: 11 },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t.app.home, tabBarIcon: icon('home') }} />
      <Tabs.Screen name="appointments" options={{ title: t.app.appointments, tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="queue" options={{ title: t.app.queue, tabBarIcon: icon('list') }} />
      <Tabs.Screen name="records" options={{ title: t.app.records, tabBarIcon: icon('file-text') }} />
      <Tabs.Screen name="profile" options={{ title: t.app.profile, tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
