import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { PageTitle, Summary, Jump } from "@/components/horizon-resources";
import s from "./errors.module.css";

export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ assunto?: string; pagina?: string }> }) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const query = await searchParams;
  const scope = { userId: user.id, studyGuideId: guide.id };
  const subject = query.assunto ? await prisma.subject.findFirst({
    where: { ...scope, id: query.assunto }, select: { name: true, discipline: { select: { name: true } } },
  }) : null;
  const where = { ...scope, wrong: { gt: 0 }, subjectId: query.assunto || undefined };
  const [stats, schedule] = await Promise.all([
    prisma.studySession.aggregate({ where, _sum: { wrong: true }, _count: true }),
    prisma.dailyGoalSettings.findFirst({ where: scope, select: { timeZone: true } }),
  ]);
  const pages = Math.max(1, Math.ceil(stats._count / 20));
  const page = Math.max(1, Math.min(pages, Math.trunc(Number(query.pagina)) || 1));
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: schedule?.timeZone ?? "America/Sao_Paulo", dateStyle: "medium" });
  const sessions = await prisma.studySession.findMany({
    where, orderBy: [{ date: "desc" }, { id: "desc" }], take: 20, skip: (page - 1) * 20,
    select: { id: true, subjectId: true, date: true, questions: true, wrong: true, scope: true,
      subjectNameSnapshot: true, disciplineNameSnapshot: true, subject: { select: { name: true, discipline: { select: { name: true } } } } },
  });
  const href = (n: number) => "/erros?pagina=" + n + (query.assunto ? "&assunto=" + encodeURIComponent(query.assunto) : "");
  return <div className={s.page}>
    <PageTitle action={<Jump href="/cadernos">Cadernos</Jump>}>Meus erros</PageTitle>
    {query.assunto && <div className={s.row}><strong>{subject ? subject.discipline.name + " · " + subject.name : "Assunto indisponível neste guia"}</strong><Link href="/erros">Ver todos</Link></div>}
    <section className={s.paper}>
      <Summary items={[["Questões erradas", <span key="wrong" className="sf-wrong">{stats._sum.wrong ?? 0}</span>], ["Sessões com erros", stats._count]]} />
      <p>O histórico informa quantas questões você errou em cada sessão. Ele não identifica as questões individuais.</p>
    </section>
    <section className={s.paper}>
      <h2>Por sessão</h2>
      {sessions.map(item => {
        const discipline = item.disciplineNameSnapshot ?? item.subject?.discipline.name ?? "Estudo";
        const topic = item.scope === "GENERAL" ? "Revisão geral" : item.subjectNameSnapshot ?? item.subject?.name ?? "Sessão anterior";
        return <article key={item.id}>
          <div><strong>{topic}</strong><p>{discipline} · {date.format(item.date)}</p></div>
          <b>{item.wrong} de {item.questions} {item.wrong === 1 ? "errada" : "erradas"}</b>
          <Link href={item.subjectId ? "/registros?assunto=" + encodeURIComponent(item.subjectId) : "/registros"}>Histórico <ArrowRight size={15}/></Link>
        </article>;
      })}
      {!sessions.length && <p>Nenhum erro registrado nesta seleção.</p>}
      {pages > 1 && <nav className={s.row} aria-label="Páginas de erros">
        {page > 1 && <Link href={href(page - 1)}>Anterior</Link>}
        <span>{page} de {pages}</span>
        {page < pages && <Link href={href(page + 1)}>Próxima</Link>}
      </nav>}
    </section>
  </div>;
}
