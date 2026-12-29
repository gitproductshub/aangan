'use client';

import { useState } from 'react';
import { HelpContent } from './HelpContent';
import { ReportProblem } from './ReportProblem';

/** The help page of every member. */
export function HelpPage() {
  const [report, setReport] = useState(false);
  return (
    <>
      <HelpContent page={null} onReport={() => setReport(true)} />
      {report ? <ReportProblem page="/app/help" onClose={() => setReport(false)} /> : null}
    </>
  );
}
