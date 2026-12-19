import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, type LucideIcon } from "lucide-react";
import ui from "./horizon-resources.module.css";

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <header className={ui.heading}><h1>{children}</h1>{action}</header>;
}

export function PanelTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className={ui.heading}><h2>{children}</h2>{action}</div>;
}

export function Jump({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className={ui.link}>{children}<ArrowUpRight size={15} aria-hidden /></Link>;
}

export function Entry({ icon: Icon, title, detail, value, href, tone = 0 }: {
  icon: LucideIcon; title: ReactNode; detail?: ReactNode; value?: ReactNode; href?: string; tone?: number;
}) {
  const contents = <>
    <span className={ui.symbol} data-tone={tone % 5}><Icon size={18} aria-hidden /></span>
    <span className={ui.label}><strong>{title}</strong>{detail != null && <small>{detail}</small>}</span>
    {value != null && <span className={ui.value}>{value}</span>}
    {href && <ChevronRight size={15} aria-hidden />}
  </>;
  return href ? <Link className={ui.entry} href={href}>{contents}</Link> : <span className={ui.entry}>{contents}</span>;
}

export function Summary({ items }: { items: [string, ReactNode][] }) {
  return <dl className={ui.summary}>{items.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
  )}</dl>;
}

export function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  const percent = max > 0 ? Math.min(100, Math.max(0, value * 100 / max)) : 0;
  return <div className={ui.meter} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
    <span style={{ width: percent + "%" }} />
  </div>;
}
