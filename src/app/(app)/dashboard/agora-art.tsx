import Link from "next/link";
import styles from "./agora.module.css";

const trees = [
  [540, 223, 151], [511, 221, 102], [489, 225, 125], [475, 238, 88],
  [448, 241, 65], [433, 244, 40], [414, 253, 56], [393, 259, 45],
  [469, 258, 106], [210, 276, 84], [247, 277, 53], [227, 271, 102],
];

export function Landscape({ className }: { className?: string } = {}) {
  return (
    <svg className={className ?? styles.landscape} viewBox="0 0 540 275" preserveAspectRatio="xMaxYMid slice" aria-hidden>
      <defs>
        <linearGradient id="agora-sky" x2="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".64" stopColor="var(--horizon)" />
        </linearGradient>
        <linearGradient id="agora-lake" x2="0" y2="1">
          <stop stopColor="var(--horizon)" />
          <stop offset="1" stopColor="var(--river)" />
        </linearGradient>
      </defs>
      <rect width="540" height="275" fill="url(#agora-sky)" />
      <g className={styles.stars} fill="white" opacity=".74">
        {Array.from({ length: 34 }, (_, i) =>
          <circle key={i} cx={70 + i * 197 % 458} cy={7 + i * i * 31 % 96} r={.6 + i % 3 * .35} />)}
      </g>
      <circle cx="365" cy="87" r="61" fill="#ffd89d" opacity=".09" />
      <circle cx="365" cy="87" r="46" fill="#ffeab2" opacity=".14" />
      <circle cx="365" cy="87" r="35" fill="var(--orb)" />
      <path d="M0 145L140 134L256 77L278 86L291 83L351 119L412 87L455 105L506 72L540 77V205H0" fill="var(--distant)" />
      <path d="M0 155L139 102L207 112L258 142L294 138L340 151L404 129L461 113L485 101L540 84V208H0" fill="var(--ridge)" />
      <path d="M0 140Q140 129 235 158L322 174L410 167L540 116V208H0" fill="var(--mid)" />
      <path d="M0 174H540V275H0Z" fill="url(#agora-lake)" />
      <path d="M0 133Q150 119 221 159L341 188L218 194Q158 204 272 219L382 232L204 240L240 275H0Z" fill="var(--near)" />
      <path d="M540 135Q469 154 450 169L393 181L488 190L540 192M540 178L480 196L371 210L480 214L540 201" fill="var(--near)" />
      <g stroke="var(--orb)" opacity=".72" strokeLinecap="round">
        {Array.from({ length: 19 }, (_, i) =>
          <path key={i} d={`M${354 + Math.sin(i * 4) * 9} ${177 + i * 2.5}h${10 + i * 7 % 21}`} />)}
      </g>
      <g fill="var(--fir)">
        <path d="M540 198Q490 207 454 229L374 251L318 275H540Z" />
        {trees.map(([x, y, height]) => (
          <path key={x} transform={`translate(${x} ${y}) scale(${height / 100})`}
            d="M-2 0v-14h-22l12-17h-8l12-17h-8l11-20h-6L0-100l11 32H5l11 20H8l12 17h-8l12 17H2V0Z" />
        ))}
        <path d="M0 225Q170 201 294 275H0Z" />
      </g>
      <path d="M256 56q8-3 13 4 3-8 12-8m4-15q5-2 8 3 2-6 8-7m1 36q5-2 9 4 2-6 7-6" fill="none" stroke="var(--txt)" strokeWidth="1.6" opacity=".75" />
    </svg>
  );
}

type DialProps = {
  position?: number;
  count: number;
  round: number;
  totalRounds?: number;
};

export function CycleDial({ position, count, round, totalRounds }: DialProps) {
  const step = 360 / Math.max(1, count);
  const gap = Math.min(2, step / 4);
  const valid = position !== undefined && position > 0 && position <= count;
  const turn = `volta ${round}${totalRounds ? `/${totalRounds}` : ""}`;
  const label = valid ? `Posição ${position}/${count} · ${turn}` : `Ver ciclo · ${turn}`;
  return (
    <Link href="/ciclo" className={styles.dial} aria-label={label} title={label}>
      <svg viewBox="0 0 200 200" aria-hidden>
        <circle cx="100" cy="100" r="92" fill="var(--cardbg)" />
        <circle cx="100" cy="100" r="84" pathLength="360" fill="none" stroke="var(--tone)"
          strokeWidth="15" strokeDasharray={`${step - gap} ${gap}`} transform={`rotate(${-90 + gap / 2} 100 100)`} opacity=".44" />
        {valid && <g transform={`rotate(${-90 + (position - 1) * step} 100 100)`}>
          <circle cx="100" cy="100" r="84" pathLength="360" fill="none" stroke="var(--brand)"
            strokeWidth="20" strokeDasharray={`${step - gap} ${360 - step + gap}`} transform={`rotate(${gap / 2} 100 100)`} />
          <circle cx="166" cy="100" r="4" fill="currentColor" transform={`rotate(${step / 2} 100 100)`} />
        </g>}
      </svg>
      <span><strong>{valid ? <>{position}<small> / {count}</small></> : "Ciclo"}</strong>{turn}</span>
    </Link>
  );
}
