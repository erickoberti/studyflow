import Link from "next/link";
import { ReviewStatus } from "@prisma/client";
import { ArrowRight, Bookmark, CalendarDays, Check, List, Play } from "lucide-react";
import { ReviewActions } from "@/components/review-actions";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { getDashboardData } from "@/lib/analytics";
import styles from "./review-screen.module.css";

const dateLabel = (date: Date) => new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", year: "numeric",
}).format(date);

type Query = { tab?: string; item?: string; view?: string; all?: string };
export default async function RevisaoPage({ searchParams }: { searchParams?: Promise<Query> }) {
  const params = await searchParams;
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const now = new Date();
  const where = { userId: user.id, studyGuideId: guide.id };
  const include = { subject: { include: { discipline: true, progress: true } } } as const;
  const [pending, completed, dashboard] = await Promise.all([
    prisma.reviewSchedule.findMany({ where: { ...where, status: ReviewStatus.PENDING }, include, orderBy: { dueAt: "asc" } }),
    prisma.reviewSchedule.findMany({ where: { ...where, status: ReviewStatus.COMPLETED }, include, orderBy: { completedAt: "desc" }, take: 30 }),
    getDashboardData(user.id, guide.id),
  ]);
  const next = pending;
  const groups = {
    today: next.filter(item => item.dueAt <= now),
    week: next.filter(item => item.dueAt > now),
    completed,
  };
  const tab = params?.tab === "week" || params?.tab === "completed" ? params.tab : "today";
  const labels = { today: "Hoje", week: "Programadas", completed: "Concluídas" };
  const calendar = params?.view === "calendar";
  const href = (to: string) => "/revisao?tab=" + to + (calendar ? "&view=calendar" : "");
  const items = groups[tab];
  const limit = params?.all === "1" || calendar || params?.item ? items.length : 10;
  return <div className={styles.page}>
    <header><h1>Revisões</h1><Link href="/erros"><Bookmark size={16}/>Meus erros</Link></header>
    <section className={styles.metrics} aria-label="Indicadores de revisão">
      {([["Hoje",groups.today.length,"inclui atrasadas"],["Programadas",groups.week.length,"ocorrências futuras"],
        ["Concluídas",completed.length,"últimas 30"],["Sequência",dashboard.totals.streakDays,"dias de estudo"]] as const).map(([label,value,detail]) =>
        <div key={label}><span>{label}</span><b>{value}</b><small>{detail}</small></div>)}
    </section>
    <section className={styles.agenda}>
      <header><h2>Agenda de revisão</h2><Link href="/semana">Semana <ArrowRight size={15}/></Link></header>
      <div className={styles.controls}>
        <nav aria-label="Período das revisões">{Object.entries(labels).map(([key, label]) =>
          <Link key={key} href={href(key)} aria-current={key === tab ? "page" : undefined}>{label}</Link>)}</nav>
        <Link href={"/revisao?tab="+tab+(calendar?"":"&view=calendar")}>
          {calendar ? <><List size={17}/>Lista</> : <><CalendarDays size={17}/>Calendário</>}
        </Link>
      </div>
      {!items.length && <div className={styles.empty}>
        <Check size={23}/><b>{tab === "today" ? "Tudo em dia" : "Nenhuma revisão neste período"}</b>
        {tab === "today" && groups.week.length > 0 && <Link href={href("week")}>Próxima revisão em {dateLabel(groups.week[0].dueAt)}</Link>}
      </div>}
      {items.slice(0,limit).map((item,index) => {
        const subject = item.subject;
        const progress = subject.progress;
        const when = tab === "completed" ? item.completedAt ?? item.dueAt : item.dueAt;
        const previous = items[index - 1];
        const prevDate = previous && (tab === "completed" ? previous.completedAt ?? previous.dueAt : previous.dueAt);
        return <article key={item.id}>
          {calendar && (!prevDate || dateLabel(prevDate) !== dateLabel(when)) && <h3>{dateLabel(when)}</h3>}
          <div className={styles.line}>
            <span className={styles.interval}>D+{item.intervalDays}</span>
            <details open={params?.item === item.id}>
              <summary>{subject.discipline.name} · {subject.name}</summary>
              <p>{progress?.wrong ?? 0} erros em {progress?.totalQuestions ?? 0} questões · Último estudo {progress?.lastStudiedAt ? dateLabel(progress.lastStudiedAt) : "sem registro"}</p>
              <p>{subject.notes || "Nenhuma anotação cadastrada."}</p>
              <Link href={"/base?tab=assuntos&editSubject="+subject.id}>Editar anotações</Link>
            </details>
            {tab === "completed" ? <span className={styles.done}><Check size={15}/>Concluída</span> :
              <Link className="sf-secondary" href={"/registro?novo=1&assunto="+encodeURIComponent(subject.id)+"&reviewId="+encodeURIComponent(item.id)}><Play size={15}/>Revisar</Link>}
          </div>
          <div className={styles.bottom}>
            <span>{dateLabel(when)} · {progress?.totalQuestions ? (progress.correct / progress.totalQuestions * 100).toFixed(0)+"% de acertos" : "Sem questões"}</span>
            {tab !== "completed" && <ReviewActions id={item.id}/>}
          </div>
        </article>;
      })}
      {items.length > 10 && !calendar && <Link href={href(tab)+(limit===10?"&all=1":"")}>{limit===10?"Ver todas":"Ver menos"}</Link>}
      <footer>Concluir uma revisão manualmente mantém os resultados atuais. Os próximos intervalos continuam agendados.</footer>
    </section>
    <Link className={styles.inbox} href="/erros"><Bookmark size={20}/><span>Ver erros registrados</span><ArrowRight size={17}/></Link>
    <footer>{dashboard.totals.overallPercentage.toFixed(1)}% de acertos no guia · <Link href="/planejamento">Ver planejamento</Link></footer>
  </div>;
}
