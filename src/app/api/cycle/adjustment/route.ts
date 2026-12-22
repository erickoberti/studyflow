import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { authOptions } from "@/lib/auth";
import { getActiveStudyGuideForUser } from "@/lib/study-guide";
import { adjustCycle, adjustmentSchema, AdjustmentConflict } from "@/lib/cycle-adjustment";

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ message: "Entre novamente." }, { status: 401 });
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || URL.parse(origin)?.host !== host || !request.headers.get("content-type")?.startsWith("application/json"))
    return Response.json({ message: "Origem inválida." }, { status: 403 });
  const input = adjustmentSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ message: "Ajuste inválido." }, { status: 400 });
  const guide = await getActiveStudyGuideForUser(session.user.id);
  if (!guide) return Response.json({ message: "Selecione um guia." }, { status: 409 });
  try {
    await adjustCycle(session.user.id, guide.id, input.data);
  } catch (error) {
    return Response.json({ message: error instanceof AdjustmentConflict ? error.message :
      "Não foi possível confirmar. Atualize a página e confira a posição." }, { status: 409 });
  }
  for (const path of ["/ciclo", "/ciclo/configuracao", "/registro", "/dashboard", "/registros"]) revalidatePath(path);
  return Response.json({ ok: true });
}
