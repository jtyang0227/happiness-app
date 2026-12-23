import type { Metadata } from 'next';
import { LegalSections, LegalShell } from '../../src/components/legal/LegalShell';
import { TERMS_SECTIONS } from '../../src/constants/legal';

export const metadata: Metadata = { title: 'Happiness 이용약관' };

export default function TermsPage() {
  return (
    <LegalShell title="Happiness 이용약관" current="/terms">
      <LegalSections sections={TERMS_SECTIONS} />
    </LegalShell>
  );
}
