import styles from "@/components/vertical-syllabus.module.css";
import { ArrowRight, ChevronRight, FileText } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCycleTargets, serializeItem } from "@/lib/vertical-syllabus-service";
import { importanceSchema } from "@/lib/vertical-syllabus";
import { SyllabusEditor, SyllabusImport } from "@/components/vertical-syllabus";

export default async function EditaisPage({ searchParams }: { searchParams: Promise<{ edital?: string; guia?: string }> }) {
  const user = await requireUser();
  const { edital, guia } = await searchParams;
  const [guides, saved, currentUser] = await Promise.all([
    prisma.studyGuide.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.verticalSyllabus.findMany({
      where: { userId: user.id }, orderBy: { updatedAt: "desc" },
      select: { id: true, contest: true, role: true, year: true, revision: true, studyGuideId: true },
    }),
    prisma.user.findUnique({ where: { id: user.id }, select: { activeStudyGuideId: true } }),
  ]);
  if (!edital && guia === "ativo" && currentUser?.activeStudyGuideId) {
    const current = saved.filter(item => item.studyGuideId === currentUser.activeStudyGuideId);
    if (current.length === 1) redirect("/editais?edital=" + encodeURIComponent(current[0].id));
  }
  const syllabus = edital && typeof edital === "string" && edital.length <= 100
    ? await prisma.verticalSyllabus.findFirst({
        where: { userId: user.id, id: edital },
        select: {
          id: true, version: true, contest: true, agency: true, board: true, role: true, year: true,
          examDate: true, revision: true, studyGuideId: true, sourceName: true, warnings: true, importance: true,
          items: { orderBy: { manualOrder: "asc" } },
        },
      })
    : null;
  if (edital && !syllabus) notFound();
  const activeGuideId = currentUser?.activeStudyGuideId ?? "";
  const targets = syllabus?.studyGuideId ? await getCycleTargets(user.id, syllabus.studyGuideId) : [];

  return <div className={styles.screen}>
    <header>
      <div><h1>Edital Verticalizado</h1>
      <p>Compare os assuntos do edital com seu ciclo de estudos.</p></div>
      {(!syllabus || syllabus.studyGuideId === activeGuideId) && <Link href="/cadernos">Ver cadernos <ArrowRight size={15} /></Link>}
    </header>
    {syllabus ? <SyllabusEditor
      key={syllabus.id + ":" + syllabus.version}
      id={syllabus.id} version={syllabus.version}
      metadata={{
        contest: syllabus.contest, agency: syllabus.agency, board: syllabus.board, role: syllabus.role,
        year: syllabus.year, examDate: syllabus.examDate?.toISOString().slice(0, 10) ?? "",
        revision: syllabus.revision, studyGuideId: syllabus.studyGuideId ?? "",
      }}
      items={syllabus.items.map(serializeItem)} sourceName={syllabus.sourceName} warnings={syllabus.warnings}
      importance={importanceSchema.safeParse(syllabus.importance).data ?? []}
      guides={guides} targets={targets} saved={saved}
    /> : <>
      {saved.length > 0 && <section className={styles.panel}>
        <h2 className="text-lg font-semibold">Editais salvos</h2>
        <ul className="mt-3 divide-y">{saved.map(item => <li key={item.id}>
          <Link className={styles.entry} href={`/editais?edital=${item.id}`}>
            <FileText size={18} /><span><b>{item.contest}</b><small>{item.year}{item.role && ` · ${item.role}`}{item.revision && ` · ${item.revision}`}</small></span><ChevronRight size={16} />
          </Link>
        </li>)}</ul>
      </section>}
      <SyllabusImport guides={guides} activeGuideId={activeGuideId} />
    </>}
  </div>;
}
