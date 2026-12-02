export { archiveNo } from './utils';

export function hostOfUrl(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
