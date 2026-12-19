import Link from "next/link";
import { BookOpen, CalendarDays, CalendarRange, ChartNoAxesCombined, ChevronRight, ClipboardCheck, Compass, FileText, Flag, FolderKanban, History, ListChecks, Settings2, Target, Timer, type LucideIcon } from "lucide-react";
import styles from "./resources.module.css";

type Destination = [string, string, string, LucideIcon];
const sections: [string, Destination[]][] = [
  ["Organização", [
    ["/guias", "Guias", "Concursos e planos separados", FolderKanban],
    ["/base", "Matérias", "Disciplinas e assuntos", BookOpen],
    ["/planejamento", "Planejamento", "Rota até a prova", CalendarRange],
    ["/metas", "Metas", "Ritmo diário e semanal", Target],
  ]],
  ["Acompanhamento", [
    ["/simulados", "Simulados", "Resultados por prova", ClipboardCheck],
    ["/debug/ciclo?simular=200", "Verificar ciclo", "Sequência e carga horária", ListChecks],
    ["/registros", "Histórico", "Sessões e tempo estudado", History],
    ["/estatisticas", "Desempenho", "Estatísticas e evolução", ChartNoAxesCombined],
  ]],
  ["Referência e ajustes", [
    ["/concurso", "Concurso", "Prova e datas importantes", Flag],
    ["/configuracoes", "Configurações", "Aparência e preferências", Settings2],
    ["/editais", "Edital", "Tópicos e cobertura", FileText],
    ["/revisao", "Revisões", "Agenda de revisão", CalendarDays],
  ]],
  ["Estudo", [
    ["/registro", "Estudar", "Sessão do ciclo ou avulsa", Timer],
    ["/cadernos", "Cadernos", "Assuntos e referências", Compass],
  ]],
];

export default function MorePage() {
  return <div className={styles.page}>
    <h1>Mais recursos</h1>
    {sections.map(([title, links]) => <section key={title}>
      <h2>{title}</h2>
      <nav aria-label={title}>
        {links.map(([href, label, detail, Icon]) =>
          <Link key={href} href={href} prefetch={false}>
            <i><Icon aria-hidden size={19}/></i>
            <span><strong>{label}</strong><small>{detail}</small></span>
            <ChevronRight size={16} aria-hidden />
          </Link>)}
      </nav>
    </section>)}
  </div>;
}
