import "./feature-preview.css";

const illustrations = {
  schedule: (
    <>
      <rect x="84" y="36" width="120" height="94" rx="13" fill="var(--art-shadow)" />
      <rect x="84" y="32" width="120" height="92" rx="13" fill="var(--art-light)" />
      <path d="M84 45a13 13 0 0 1 13-13h94a13 13 0 0 1 13 13v14H84Z" fill="var(--art-color)" />
      <path d="M112 25v18m65-18v18" stroke="var(--art-ink)" strokeWidth="7" strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((day) => (
        <rect
          key={day}
          x={98 + (day % 4) * 24}
          y={70 + Math.floor(day / 4) * 22}
          width="16"
          height="14"
          rx="3"
          fill={day === 2 ? "var(--art-color)" : "var(--art-shadow)"}
          opacity={day === 2 ? 1 : 0.4}
          data-preview-motion={day === 2 ? "" : undefined}
        />
      ))}
      <g className="art-follow-up" data-preview-motion>
        <circle cx="209" cy="108" r="28" fill="var(--art-ink)" />
        <circle cx="209" cy="108" r="22" fill="var(--art-color)" />
        <path
          d="M209 95v13l9 5"
          fill="none"
          stroke="var(--art-ink)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </>
  ),
  team: (
    <>
      <path
        className="art-branches"
        d="M150 64v14m0 0H99a10 10 0 0 0-10 10v8m61-18h51a10 10 0 0 1 10 10v8"
        pathLength="1"
        fill="none"
        stroke="var(--art-color)"
        strokeWidth="3"
        data-preview-motion
      />
      {[
        [150, 47],
        [89, 114],
        [211, 114],
      ].map(([x, y], index) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <g className={index ? "art-follow-up" : undefined} data-preview-motion>
            <circle cy="4" r="27" fill="var(--art-shadow)" />
            <circle r="27" fill={index ? "var(--art-light)" : "var(--art-color)"} />
            <circle cy="-7" r="7" fill="var(--art-ink)" />
            <path
              d="M-14 12a14 11 0 0 1 28 0v2h-28Z"
              fill="var(--art-ink)"
            />
          </g>
        </g>
      ))}
    </>
  ),
  seats: (
    <>
      <path d="M66 45c39-16 94-16 133 0" fill="none" stroke="var(--art-light)" strokeWidth="5" strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5].map((seat) => {
        const selected = seat === 4;
        const x = 76 + (seat % 3) * 48;
        const y = 56 + Math.floor(seat / 3) * 38;
        return (
          <g key={seat} transform={`translate(${x} ${y})`}>
            <g data-preview-motion={selected ? "" : undefined}>
              <rect x="4" width="28" height="22" rx="7" fill={selected ? "var(--art-color)" : "var(--art-light)"} />
              <path
                d="M2 15a4 4 0 0 1 8 0v6h16v-6a4 4 0 0 1 8 0v12a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4Z"
                fill={selected ? "var(--art-accent)" : "var(--art-shadow)"}
              />
            </g>
          </g>
        );
      })}
      <g className="art-follow-up" data-preview-motion>
        <circle cx="223" cy="105" r="21" fill="var(--art-color)" />
        <path
          d="m214 105 6 6 11-13"
          fill="none"
          stroke="var(--art-ink)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </>
  ),
  access: (
    <>
      <path
        d="M150 23c18 10 37 16 57 19v25c0 31-20 56-57 72-37-16-57-41-57-72V42c20-3 39-9 57-19Z"
        fill="var(--art-shadow)"
      />
      <path
        d="M150 22c17 9 33 15 51 18v24c0 28-17 51-51 66-34-15-51-38-51-66V40c18-3 34-9 51-18Z"
        fill="var(--art-color)"
      />
      <path
        d="M150 33c13 7 26 11 40 14v17c0 23-14 43-40 56-26-13-40-33-40-56V47c14-3 27-7 40-14Z"
        fill="var(--art-light)"
      />
      <path d="M139 73V64a11 11 0 0 1 22 0v9" fill="none" stroke="var(--art-ink)" strokeWidth="5" />
      <rect x="130" y="70" width="40" height="30" rx="7" fill="var(--art-ink)" />
      <path d="M150 82v7" stroke="var(--art-light)" strokeWidth="4" strokeLinecap="round" />
      <g className="art-follow-up" data-preview-motion>
        <circle cx="202" cy="104" r="24" fill="var(--art-ink)" />
        <circle cx="202" cy="104" r="19" fill="var(--art-accent)" />
        <path
          d="m195 104 5 5 9-11"
          fill="none"
          stroke="var(--art-ink)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </>
  ),
  chat: (
    <>
      <path
        d="M142 33h81a15 15 0 0 1 15 15v24a15 15 0 0 1-15 15h-8l-1 15-19-15h-53a15 15 0 0 1-15-15V48a15 15 0 0 1 15-15Z"
        fill="var(--art-light)"
      />
      <path d="M149 53h60m-60 13h40" stroke="var(--art-shadow)" strokeWidth="5" strokeLinecap="round" />
      <g className="art-follow-up" data-preview-motion>
        <path
          d="M76 73h79a15 15 0 0 1 15 15v22a15 15 0 0 1-15 15h-48l-23 14v-14h-8a15 15 0 0 1-15-15V88a15 15 0 0 1 15-15Z"
          fill="var(--art-color)"
        />
        {[96, 116, 136].map((x) => (
          <circle key={x} cx={x} cy="99" r="4.5" fill="var(--art-ink)" />
        ))}
      </g>
    </>
  ),
};

export default function FeaturePreview({
  kind,
}: {
  kind: keyof typeof illustrations;
}) {
  return (
    <div
      className={`feature-preview feature-preview-${kind}`}
      data-ui="feature-preview"
      aria-hidden="true"
    >
      <svg viewBox="0 0 300 160" focusable="false">
        <circle cx="150" cy="80" r="68" fill="var(--art-field)" />
        <ellipse
          cx="150"
          cy="80"
          rx="106"
          ry="48"
          fill="none"
          stroke="var(--art-light)"
          strokeOpacity=".15"
          transform="rotate(-12 150 80)"
        />
        {illustrations[kind]}
      </svg>
    </div>
  );
}
