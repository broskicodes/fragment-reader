// Fine pen lines for a small chapter ornament. The hatching follows the slopes.
export function Landscape() {
  return (
    <svg className="landscape" aria-hidden="true" viewBox="0 0 220 76" fill="none">
      <g stroke="var(--rust)" strokeWidth=".8" strokeLinecap="round">
        {Array.from({ length: 39 }, (_, i) => {
          const a = ((i * 4 + 14) * Math.PI) / 180,
            b = i % 4 === 0 ? 36 : i % 2 ? 28 : 31
          return (
            <path
              key={i}
              d={`M${115 + Math.cos(a) * 20} ${40 - Math.sin(a) * 20} L${115 + Math.cos(a) * b} ${40 - Math.sin(a) * b}`}
            />
          )
        })}
        <path d="M98 40a17 17 0 0 1 34 0" fill="var(--rust)" />
        {[34, 36, 38, 40].map((y, i) => (
          <path key={i} stroke="var(--paper)" d={`M95 ${y}h40`} />
        ))}
      </g>
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M9 57 24 53 30 49 39 47 55 38 62 38 69 33 76 30 79 26 84 28 95 36 101 38 112 43 119 40 127 39 134 37 141 32 151 35 159 42 164 42 172 47 181 47 196 55 210 58"
          fill="var(--paper)"
          strokeWidth="1.35"
        />
        <path
          d="M78 28 73 36 65 42 55 46 45 52M79 29 74 40 67 47M80 30 82 36 86 38 89 43 95 45M141 33 132 44 121 49M142 34 149 44 158 47 165 51M29 60 51 55 61 54 78 47 88 48 104 55 118 52 143 44 156 48 171 54 191 59M46 63 80 55 89 56 99 60 108 61 131 56 146 53 174 61M67 67 86 62 103 65 112 65 141 59 161 65M92 70l20-2 15-3 6 1"
          strokeWidth="1"
        />
        <g strokeWidth=".65">
          {Array.from({ length: 16 }, (_, i) => (
            <path key={i} d={`M${81 + 1.8 * i} ${29 + i * 1.5}l${5 + (i % 4)} ${8 - i * 0.32}`} />
          ))}
          {Array.from({ length: 14 }, (_, i) => (
            <path key={i} d={`M${141 + 1.78 * i} ${33.5 + i * 1.12}l${4 + (i % 3)} ${6 - i * 0.28}`} />
          ))}
          {Array.from({ length: 11 }, (_, i) => (
            <path key={i} d={`M${50 + i * 2.3} ${43 - i * 0.94}l-6 4`} />
          ))}
          <path d="M59 26h-9m5-3H36m18 6H32m15 3h-6M149 22h13m-8 3h27m-20 3h9M9 61h16m-4 3h15m-3 3h18m4 3h9m110-5h18m-13-3h25m-41 6h10M85 67h6m44 2h13" />
        </g>
        <path d="M60 15q4-1 6 2 1-4 6-5M48 20q3-1 5 1 1-3 4-3" />
      </g>
    </svg>
  )
}
