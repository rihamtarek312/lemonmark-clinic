import { Redirect } from 'expo-router';
import { useApp } from '../src/lib/app-state';

/** Routing gate: onboarding → phone/OTP → join clinic → tabs. */
export default function Index() {
  const { signedIn, clinic } = useApp();
  if (!clinic && !signedIn) return <Redirect href="/onboarding" />;
  if (!signedIn) return <Redirect href="/(auth)/phone" />;
  if (!clinic) return <Redirect href="/(auth)/join" />;
  return <Redirect href="/(tabs)/home" />;
}
