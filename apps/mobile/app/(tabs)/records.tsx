import { Empty, Screen, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';

/** Medical records arrive in Phase 3 (EMR); only clinician-approved items will ever be shown here. */
export default function Records() {
  const { t } = useApp();
  return (
    <Screen>
      <Title>{t.app.records}</Title>
      <Empty title={t.app.records} hint={t.app.recordsSoon} />
    </Screen>
  );
}
