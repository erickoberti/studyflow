import { BookOpen, CalendarDays, Clock, Flag, Repeat2, Target } from "lucide-react";
import { Entry, Jump, PageTitle, PanelTitle } from "@/components/horizon-resources";
import ui from "@/components/horizon-resources.module.css";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireActiveStudyGuide } from "@/lib/study-guide";
import { getPhaseFiveData } from "@/lib/phase-five-service";

export default async function ConcursoPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const where = { userId: user.id, studyGuideId: guide.id };
  const [{ plan, disciplines }, info, positions] = await Promise.all([
    getPhaseFiveData(user.id, guide.id),
    prisma.studyGuideSettings.findFirst({ where, select: { organizer: true, role: true } }),
    prisma.cycleEntry.count({ where: { ...where, active: true } }),
  ]);

  return <div className={ui.screen + " " + ui.stack}>
    <PageTitle action={<Jump href="/guias">Guias</Jump>}>Concurso</PageTitle>
    <section className={ui.panel + " " + ui.stack}>
      <PanelTitle action={<Jump href="/guias?editar=1">Editar guia</Jump>}>{guide.name}</PanelTitle>
      {(info?.organizer || info?.role) && <p>{[info.role, info.organizer].filter(Boolean).join(" · ")}</p>}
      {guide.description && <p className={ui.caption}>{guide.description}</p>}
    </section>
    <div className={ui.pair}>
      <section className={ui.panel + " " + ui.index}>
        <PanelTitle action={<Jump href="/planejamento">Planejamento</Jump>}>Datas e plano</PanelTitle>
        <Entry icon={CalendarDays} title="Prova" detail={plan.examDate?.toLocaleDateString("pt-BR", { timeZone: "UTC" }) ?? "Definir data"} href="/configuracoes#preferencias" value={plan.daysRemaining ? plan.daysRemaining + " dias" : null} />
        <Entry icon={Repeat2} title="Ciclo" detail={positions + " posições ativas"} href="/ciclo" tone={1} />
        <Entry icon={Clock} title="Sessão planejada" detail={plan.questionsPerSession + " questões"} value={plan.sessionMinutes + " min"} tone={3} />
        <Entry icon={Target} title="Meta semanal" detail={plan.weeklyQuestionsGoal + " questões"} href="/metas" tone={2} />
        <Entry icon={Flag} title="Simulados" detail="Consultar resultados" href="/simulados" tone={4} />
      </section>
      <section className={ui.panel + " " + ui.index}>
        <PanelTitle action={<Jump href="/editais">Ver edital</Jump>}>Matérias do guia</PanelTitle>
        {disciplines.map((discipline, index) => <Entry key={discipline.id} icon={BookOpen} title={discipline.name} detail={discipline.subjects.length + " assuntos ativos"} href={"/base?discipline=" + discipline.id} tone={index}/>)}
        {!disciplines.length && <Entry icon={BookOpen} title="Cadastrar matérias" href="/base" />}
      </section>
    </div>
  </div>;
}
