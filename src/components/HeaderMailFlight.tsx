interface HeaderMailFlightProps {
  tone?: 'g' | 'i';
}

interface FlightLane {
  id: string;
  top: string;
  duration: string;
  delay: string;
  kind: 'plane' | 'mail';
  accent: 'primary' | 'secondary';
  scale: number;
  trailWidth: number;
  peakOpacity: number;
}

const FLIGHT_LANES: FlightLane[] = [
  {
    id: 'lane-1',
    top: '14%',
    duration: '12s',
    delay: '-2.4s',
    kind: 'plane',
    accent: 'primary',
    scale: 1.05,
    trailWidth: 56,
    peakOpacity: 0.24,
  },
  {
    id: 'lane-2',
    top: '36%',
    duration: '15.5s',
    delay: '-8.2s',
    kind: 'mail',
    accent: 'secondary',
    scale: 0.9,
    trailWidth: 42,
    peakOpacity: 0.18,
  },
  {
    id: 'lane-3',
    top: '56%',
    duration: '10.5s',
    delay: '-5.1s',
    kind: 'plane',
    accent: 'primary',
    scale: 0.95,
    trailWidth: 52,
    peakOpacity: 0.22,
  },
  {
    id: 'lane-4',
    top: '76%',
    duration: '14s',
    delay: '-11.4s',
    kind: 'plane',
    accent: 'secondary',
    scale: 0.85,
    trailWidth: 44,
    peakOpacity: 0.19,
  },
  {
    id: 'lane-5',
    top: '26%',
    duration: '17s',
    delay: '-13.6s',
    kind: 'mail',
    accent: 'primary',
    scale: 0.82,
    trailWidth: 36,
    peakOpacity: 0.16,
  },
];

function PaperPlaneIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 12L3 4.5l4.2 7.5L3 19.5 22 12Z" />
      <path d="M7.2 12H22" />
    </svg>
  );
}

function FlyingEnvelopeIcon() {
  return (
    <svg
      width="22"
      height="18"
      viewBox="0 0 22 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="18" height="14" rx="2.5" />
      <path d="M2.8 3.2L11 9.6l8.2-6.4" />
    </svg>
  );
}

export function HeaderMailFlight({ tone = 'g' }: HeaderMailFlightProps) {
  const primaryColor = tone === 'i' ? 'var(--indigo)' : 'var(--green)';
  const secondaryColor = tone === 'i' ? 'var(--green)' : 'var(--indigo)';

  return (
    <div
      aria-hidden="true"
      className="fg-mail-flight-stage pointer-events-none select-none absolute inset-0 overflow-hidden"
    >
      {/* Subtle dashed air-current tracks across the header */}
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1200 150"
        preserveAspectRatio="none"
      >
        <path
          d="M -20 34 Q 300 16, 600 38 T 1220 28"
          fill="none"
          stroke={primaryColor}
          strokeWidth="1.25"
          strokeDasharray="4 10"
          className="fg-mail-track opacity-[0.16] dark:opacity-[0.18]"
        />
        <path
          d="M -20 84 Q 320 102, 640 76 T 1220 88"
          fill="none"
          stroke={secondaryColor}
          strokeWidth="1.2"
          strokeDasharray="3 11"
          className="fg-mail-track-slow opacity-[0.13] dark:opacity-[0.15]"
        />
        <path
          d="M -20 124 Q 280 112, 580 130 T 1220 118"
          fill="none"
          stroke={primaryColor}
          strokeWidth="1.15"
          strokeDasharray="4 12"
          className="fg-mail-track opacity-[0.12] dark:opacity-[0.14]"
        />
      </svg>

      {/* Low-opacity flying paper planes & mail envelopes gliding left to right */}
      {FLIGHT_LANES.map((lane) => {
        const strokeColor = lane.accent === 'primary' ? primaryColor : secondaryColor;
        return (
          <div
            key={lane.id}
            className="fg-mail-carrier absolute left-0 flex items-center"
            style={
              {
                top: lane.top,
                color: strokeColor,
                animationDuration: lane.duration,
                animationDelay: lane.delay,
                '--carrier-opacity': lane.peakOpacity,
                '--carrier-scale': lane.scale,
              } as React.CSSProperties
            }
          >
            {/* Dashed slipstream wake trailing behind the flying icon */}
            <svg
              width={lane.trailWidth}
              height="8"
              viewBox={`0 0 ${lane.trailWidth} 8`}
              className="mr-1.5 shrink-0 opacity-65"
              aria-hidden="true"
            >
              <line
                x1="0"
                y1="4"
                x2={lane.trailWidth}
                y2="4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeDasharray="3 6"
              />
            </svg>
            <span className="inline-flex items-center justify-center">
              {lane.kind === 'plane' ? <PaperPlaneIcon /> : <FlyingEnvelopeIcon />}
            </span>
          </div>
        );
      })}
    </div>
  );
}
