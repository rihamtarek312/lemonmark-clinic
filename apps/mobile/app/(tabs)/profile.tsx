import { router } from 'expo-router';
import { Button, Panel, Row, Screen, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';

export default function Profile() {
  const { t, locale, clinic, pick, setLocale, signOut } = useApp();
  return (
    <Screen>
      <Title>{t.app.profile}</Title>
      <Panel>
        <Row label={t.patient.name} value={clinic?.patient?.fullName ?? '—'} />
        <Row label={t.patient.mrn} value={clinic?.patient?.mrn ?? '—'} />
        <Row label={locale === 'ar' ? 'العيادة' : 'Clinic'} value={pick(clinic?.name)} />
      </Panel>
      <Button variant="secondary" title={t.common.language} onPress={() => setLocale(locale === 'ar' ? 'en' : 'ar')} />
      <Button variant="secondary" title={t.app.privacy} disabled />
      <Button variant="secondary" title={t.app.support} disabled />
      <Button
        variant="danger"
        title={t.common.logout}
        onPress={async () => {
          await signOut();
          router.replace('/onboarding');
        }}
      />
    </Screen>
  );
}
