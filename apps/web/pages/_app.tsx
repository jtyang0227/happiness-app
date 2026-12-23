import type { AppProps } from 'next/app';
import ErrorReporter from '../src/monitor/ErrorReporter';
import '../src/styles/global.css';

export default function HappinessApp({ Component, pageProps }: AppProps) {
  return (
    <>
      <ErrorReporter />
      <Component {...pageProps} />
    </>
  );
}
