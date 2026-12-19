import shell from "@/components/official-shell.module.css";
import visual from "@/components/resource-screens.module.css";
import ui from "@/components/horizon-resources.module.css";
import { MockExamManager } from "@/components/mock-exam-manager";
import { requireUser } from "@/lib/auth";
import { getPhaseFiveData } from "@/lib/phase-five-service";
import { requireActiveStudyGuide } from "@/lib/study-guide";

export default async function SimuladosPage() {
  const user = await requireUser();
  const guide = await requireActiveStudyGuide(user.id);
  const data = await getPhaseFiveData(user.id, guide.id);
  const exams = data.exams.map((exam) => ({ id: exam.id, title: exam.title, takenAt: exam.takenAt.toISOString(), durationMinutes: exam.durationMinutes, totalQuestions: exam.totalQuestions, correct: exam.correct, wrong: exam.wrong, percentage: exam.percentage, notes: exam.notes, results: exam.results.map((result) => ({ id: result.id, questions: result.questions, correct: result.correct, percentage: result.percentage, discipline: { name: result.discipline?.name ?? result.disciplineName } })) }));
  return <div className={`${shell.screen} ${visual.page} ${visual.exams} ${ui.screen}`}>
    <MockExamManager disciplines={data.weightedDisciplines} exams={exams} />
  </div>;
}
