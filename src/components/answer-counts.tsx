type Props = { correct: number; wrong: number; nouns?: boolean };

export function AnswerCounts({ correct, wrong, nouns = false }: Props) {
  const rightLabel = nouns ? "acerto" : "certa";
  const wrongLabel = nouns ? "erro" : "errada";
  return <>
    <span className="sf-right">{correct} {rightLabel}{correct !== 1 && "s"}</span>
    {" · "}
    <span className="sf-wrong">{wrong} {wrongLabel}{wrong !== 1 && "s"}</span>
  </>;
}
