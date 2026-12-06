interface Props {
  size?: number;
}

/** Small glyphs for the Matches / Ranking / Predict tabs. Size is in px; colour comes from the text. */
export function ScheduleIcon({ size = 14 }: Props) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        d="M4 7h16M4 12h16M4 17h10"
      />
    </svg>
  );
}

export function RankingIcon({ size = 14 }: Props) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M4 13h4v7H4v-7Zm6-5h4v12h-4V8Zm6-4h4v16h-4V4Z"
      />
    </svg>
  );
}

export function PredictIcon({ size = 14 }: Props) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 17.5 9.5 12l3.5 3.5L20 8"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 8h5v5"
      />
    </svg>
  );
}

/** Funnel for the "only these teams" filter beside the highlight chips. */
export function FilterIcon({ size = 13 }: Props) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M4 5h16l-6.2 7.4V19l-3.6-2v-4.6L4 5Z"
      />
    </svg>
  );
}

/** Bars in a frame: opens the chart panel beside the list. */
export function ChartIcon({ size = 14 }: Props) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3.2" y="4.2" width="17.6" height="15.6" rx="2.4" />
        <path d="M7.2 15.6v-3.1M11.2 15.6V8.9M15.2 15.6v-4.6M19 15.6V10.6" strokeWidth="2" />
      </g>
    </svg>
  );
}

/** Two columns with a dividing rule: opens the compare view for the highlighted teams. */
export function CompareIcon({ size = 14 }: Props) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3.4" y="4.4" width="17.2" height="15.2" rx="2.2" />
        <path d="M12 5.6v12.8" strokeDasharray="2.2 2.4" />
        <path d="M6.4 9.6h2.8M6.4 12.6h2.8M6.4 15.6h2M14.8 9.6h2.8M14.8 12.6h2.8M14.8 15.6h2" />
      </g>
    </svg>
  );
}
