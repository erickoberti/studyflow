import shell from "@/components/official-shell.module.css";
import visual from "@/components/resource-screens.module.css";
import { Entry, Jump, Meter, PageTitle, PanelTitle, Summary } from "@/components/horizon-resources";
import ui from "@/components/horizon-resources.module.css";
import { CalendarClock, CheckCircle2, Gauge, Lightbulb, Target } from "lucide-react";
import { SyllabusProgressManager } from "@/components/syllabus-progress-manager";
import { requireUser } from "@/lib/auth";
import { getPhaseFiveData } from "@/lib/phase-five-service";
import { resolveSyllabusStatus } from "@/lib/phase-five";
import { requireActiveStudyGuide } from "@/lib/study-guide";

export default async function PlanejamentoPage() {
  const user = await requireUser(); const guide = await requireActiveStudyGuide(user.id); const data = await getPhaseFiveData(user.id, guide.id); const { plan } = data;
  const disciplines = data.disciplines.map((discipline) => ({ id: discipline.id, name: discipline.name, subjects: discipline.subjects.map((subject) => ({ id: subject.id, name: subject.name, weight: subject.weight, status: resolveSyllabusStatus(subject.syllabusProgress?.status, subject.progress?.passages ?? 0) })) }));
  return <div className={`${shell.screen} ${visual.page} ${visual.planning} ${ui.screen} ${ui.stack}`}>
    <PageTitle action={<Jump href="/concurso">Concurso</Jump>}>Planejamento</PageTitle>
    <section className={ui.panel + " " + ui.stack}>
      <PanelTitle action={plan.examDate
        ? <span className={ui.chip}>Prova em {plan.examDate.toLocaleDateString("pt-BR", { timeZone: "UTC" })}</span>
        : <Jump href="/configuracoes#preferencias">Definir data da prova</Jump>}>Plano de estudo</PanelTitle>
      <Summary items={[["Dias restantes", plan.daysRemaining ?? "—"], ["Assuntos não iniciados", plan.remainingSubjects], ["Questões por semana", plan.weeklyQuestionsGoal]]} />
      <Meter label="Cobertura do edital" value={plan.coveredSubjects} max={plan.totalSubjects} />
      <p className={ui.caption}>{plan.coveredSubjects} de {plan.totalSubjects} assuntos estudados ({plan.coveragePercentage.toFixed(1)}%) · {plan.completedSubjects} concluídos · {plan.inProgressSubjects} em andamento</p>
    </section>
    <div className={ui.pair}>
      <section className={ui.panel + " " + ui.index}>
        <PanelTitle action={<Jump href="/editais">Edital</Jump>}>Próximas prioridades</PanelTitle>
        {data.recommendations.map((item, index) => <Entry key={item.subjectId} icon={Lightbulb} tone={index} title={item.subject}
          detail={<>{item.discipline} · {item.explanation}</>} value={"Score " + item.score.toFixed(0)} />)}
        {!data.recommendations.length && <p className={ui.caption}>Nenhum assunto ativo neste guia.</p>}
      </section>
      <section className={ui.panel + " " + ui.index}>
        <PanelTitle action={<Jump href="/metas">Metas</Jump>}>Ritmo do plano</PanelTitle>
        <Entry icon={CalendarClock} title="Carga semanal" detail={plan.sessionsPerWeek + " sessões"} value={(plan.minutesPerWeek / 60).toFixed(1) + " h"} />
        <Entry icon={Target} tone={1} title="Projeção até a prova" detail={plan.weeksRemaining ? plan.weeksRemaining + " semanas" : "Aguardando data"} value={plan.questionsUntilExam === null ? "—" : plan.questionsUntilExam + " questões"} />
        <Entry icon={Gauge} tone={2} title="Ritmo de cobertura" detail={plan.onTrack === null ? "Aguardando data" : plan.onTrack ? "Ritmo viável" : "Atenção ao prazo"} value={plan.subjectsPerWeek === null ? "—" : plan.subjectsPerWeek.toFixed(1) + "/sem"} />
        <Entry icon={CheckCircle2} tone={3} title="Pendentes de conclusão" value={plan.pendingCompletionSubjects} />
      </section>
    </div>
    <SyllabusProgressManager disciplines={disciplines} />
  </div>;
}
