import type { Metadata } from 'next';
import { LegalSections, LegalShell } from '../../src/components/legal/LegalShell';
import { PRIVACY_SECTIONS } from '../../src/constants/legal';

export const metadata: Metadata = { title: 'Happiness 개인정보처리방침' };

export default function PrivacyPage() {
  return (
    <LegalShell title="Happiness 개인정보처리방침" current="/privacy">
      <LegalSections sections={PRIVACY_SECTIONS} />
    </LegalShell>
  );
}
