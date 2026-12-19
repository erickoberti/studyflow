import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { prisma } from "@/lib/prisma";
import { getCycleProgram } from "@/lib/programmed-cycle-service";
import { TecReference } from "@/components/study-ui";
import { Collection } from "./collection";
import styles from "./collection.module.css";

export default async function CadernosPage({ searchParams }: { searchParams: Promise<{ assunto?: string }> }) {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const { assunto } = await searchParams;
  const where = { userId: user.id, studyGuideId: guide.id };
  const [subjects, totals, program] = await Promise.all([
    prisma.subject.findMany({
      where, orderBy: [{ discipline: { name: "asc" } }, { sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, groupName: true, active: true, tecReference: true, discipline: { select: { name: true, active: true } } },
    }),
    prisma.studySession.groupBy({ by: ["subjectId"], where, _sum: { correct: true, questions: true, wrong: true }, _count: { _all: true } }),
    getCycleProgram(user.id, guide.id),
  ]);
  const stats = new Map(totals.map(item => [item.subjectId, item]));
  const books = subjects.map((subject, index) => {
    const stat = stats.get(subject.id);
    const positions = program?.items.filter(item => item.subjectId === subject.id) ?? [];
    const sources = positions.filter(p => p.tecTopic || p.tecDiscipline || p.tecUrl);
    return {
      id: subject.id, name: subject.name, group: subject.groupName, discipline: subject.discipline.name,
      index: index + 1, active: subject.active && subject.discipline.active,
      visits: stat?._count._all ?? 0, questions: stat?._sum.questions ?? 0,
      correct: stat?._sum.correct ?? 0, wrong: stat?._sum.wrong ?? 0,
      search: [subject.tecReference, ...sources.flatMap(p => [p.tecTopic, p.tecDiscipline])].join(" "),
      references: <>
        {subject.tecReference && <TecReference reference={{ legacy: subject.tecReference }} />}
        {sources.map(p => <TecReference key={p.id} reference={{ topic: p.tecTopic, discipline: p.tecDiscipline, url: p.tecUrl, status: p.tecStatus }}>
          <span>Volta {p.roundNumber} · posição {p.entry.orderIndex}</span>
        </TecReference>)}
        {!subject.tecReference && !sources.length && <p>Sem referência do TEC. <Link href="/base">Gerenciar assuntos</Link></p>}
      </>,
    };
  });
  const selected = typeof assunto === "string" ? assunto : "";
  return <div className={styles.screen}>
    <header><div><h1>Cadernos</h1><p>{guide.name} · {books.length} assuntos{program && " · volta " + program.currentRound}</p></div>
      <Link href="/editais?guia=ativo">Ver edital <ArrowRight size={15} /></Link></header>
    {books.length ? <Collection key={guide.id + ":" + selected} books={books} selected={selected} /> :
      <section><h2>Este guia ainda não tem assuntos</h2><Link className="sf-secondary mt-3" href="/base">Cadastrar assuntos</Link></section>}
  </div>;
}
