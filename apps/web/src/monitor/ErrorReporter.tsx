'use client';

import { useEffect } from 'react';
import { startErrorReporting } from './clientErrors';

export default function ErrorReporter() {
  useEffect(startErrorReporting, []);
  return null;
}
