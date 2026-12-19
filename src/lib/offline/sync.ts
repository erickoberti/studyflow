"use client";

import {
  clearPendingOperations,
  getOfflineAccess,
  getOfflineSnapshot,
  hydrateOfflineSessionsFromServer,
  markSessionError,
  markSessionSynced,
  removeOfflineSession,
  setOfflineSnapshot,
} from "@/lib/offline/store";
import type { OfflineStudySession } from "@/lib/offline/types";
import { offlineSessionQueue, pruneCompletedOfflineOperations } from "@/lib/offline/active-session-queue";
import { readLegacySessionReceipt, readSessionOperationResponse, synchronizeOfflineSessionQueue } from "@/lib/offline/session-sync-engine";
import { confirmedStructuralOperationIds } from "@/lib/offline/structural-sync-result";

let syncPromise: Promise<void> | null = null;
let syncPromiseUserId: string | null = null;
let resolvingDeletion = false;
let reconciliationVersion = 0;
class DeleteConflict extends Error {}
const SYNC_RUNTIME_EVENT = "studyflow-sync-runtime";
export type SyncRuntimeState = "IDLE" | "SYNCING" | "SUCCESS" | "ERROR";
let syncRuntimeState: SyncRuntimeState = "IDLE";

function setSyncRuntimeState(state: SyncRuntimeState) { syncRuntimeState = state; if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SYNC_RUNTIME_EVENT, { detail: state })); }
export function getSyncRuntimeState() { return syncRuntimeState; }
export function subscribeSyncRuntime(listener: (state: SyncRuntimeState) => void) { if (typeof window === "undefined") return () => undefined; const handler = (event: Event) => listener((event as CustomEvent<SyncRuntimeState>).detail); window.addEventListener(SYNC_RUNTIME_EVENT, handler); return () => window.removeEventListener(SYNC_RUNTIME_EVENT, handler); }

function ensureSameAccount(userId: string) {
  if (getOfflineSnapshot().user?.id !== userId) {
    throw new Error("A conta mudou durante a sincronização offline.");
  }
}

async function syncActiveSessionOperations(userId: string, studyGuideId: string) {
  const result = await synchronizeOfflineSessionQueue({ storage: offlineSessionQueue, userId, studyGuideId, assertAccount: () => ensureSameAccount(userId), transport: async (operation) => {
    const response = await fetch("/api/offline/session-operations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(operation) });
    return readSessionOperationResponse(response);
  } });
  ensureSameAccount(userId);
  await pruneCompletedOfflineOperations(offlineSessionQueue, userId, studyGuideId);
  return result;
}

export async function refreshOfflineSnapshotFromServer() {
  const version = reconciliationVersion;
  const userId = getOfflineAccess()?.userId;
  const response = await fetch("/api/offline/bootstrap", {
    method: "GET",
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Não foi possível atualizar o cache offline.");
  }

  const payload = await response.json();
  if (version !== reconciliationVersion) return;
  if (!userId || getOfflineAccess()?.userId !== userId || payload?.user?.id !== userId) {
    throw new Error("A conta mudou durante a sincronização offline.");
  }
  hydrateOfflineSessionsFromServer(payload);
}

function checkDeletion(userId: string, target: OfflineStudySession) {
  const snapshot = getOfflineSnapshot();
  const current = snapshot.sessions.find((item) => item.id === target.id);
  if (!userId || snapshot.user?.id !== userId || !target.guideId || snapshot.activeGuideId !== target.guideId ||
      !target.serverId || !current?.syncError || current.syncStatus !== "pending_delete" ||
      current.guideId !== target.guideId || current.serverId !== target.serverId ||
      current.updatedAt !== target.updatedAt || current.syncError !== target.syncError) {
    throw new Error("A conta, o guia ou a pendência mudou. Confira o registro novamente.");
  }
  return snapshot;
}

export async function acceptServerDeletionState(userId: string, target: OfflineStudySession) {
  if (syncPromise || resolvingDeletion) throw new Error("Aguarde a sincronização atual e tente novamente.");
  checkDeletion(userId, target);
  resolvingDeletion = true;
  try {
    const response = await fetch("/api/offline/bootstrap", { method: "GET", cache: "no-store" });
    if (response.status !== 200 || response.redirected) throw new Error("Não foi possível consultar o servidor.");
    const data = await response.json();
    const snapshot = checkDeletion(userId, target);
    const rows = data?.sessions;
    if (data?.user?.id !== userId || typeof data.user.email !== "string" ||
        data.user.email.trim().toLowerCase() !== snapshot.user?.email?.trim().toLowerCase() ||
        data.activeGuideId !== target.guideId || data.sessionsComplete !== true || !Array.isArray(rows) ||
        data.sessionsCount !== rows.length || rows.some((row) => typeof row?.id !== "string" || !row.id) ||
        new Set(rows.map((row) => row.id)).size !== rows.length) {
      throw new Error("O servidor não confirmou a conta, o guia e o histórico completo.");
    }
    const remote = rows.find((row) => row.id === target.serverId);
    if (remote && (![remote.questions, remote.correct, remote.wrong, remote.estimatedMinutes, remote.percentage].every(Number.isFinite) ||
        ![remote.date, remote.createdAt, remote.updatedAt].every((value) => typeof value === "string" && Number.isFinite(Date.parse(value))) ||
        !["CYCLE", "GENERAL", "SUBJECT"].includes(remote.scope) ||
        (remote.guideId !== undefined && remote.guideId !== target.guideId))) {
      throw new Error("O servidor devolveu um registro incompleto.");
    }
    // Only reconcile the selected row. Other hidden deletions and unsent edits stay intact.
    const sessions = snapshot.sessions.filter((item) => item.id !== target.id);
    if (remote) sessions.push({ ...remote, guideId: target.guideId, serverId: remote.id, syncStatus: "synced", syncError: null });
    reconciliationVersion++;
    setOfflineSnapshot({ ...snapshot, sessions });
    return Boolean(remote);
  } finally {
    resolvingDeletion = false;
  }
}

async function syncStructureOperations(userId: string) {
  ensureSameAccount(userId);
  const snapshot = getOfflineSnapshot();
  if (snapshot.pendingOperations.length === 0) return;

  const response = await fetch("/api/offline/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, operations: snapshot.pendingOperations }),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message ?? "Falha ao sincronizar alterações estruturais.");
  }

  const result = await response.json().catch(() => null);
  ensureSameAccount(userId);
  const confirmedIds = confirmedStructuralOperationIds(snapshot.pendingOperations, result, userId);
  if (confirmedIds.length) clearPendingOperations(confirmedIds);
  if (confirmedIds.length !== snapshot.pendingOperations.length) throw new Error("Algumas alterações estruturais não foram confirmadas e continuam pendentes.");
  await refreshOfflineSnapshotFromServer();
}

async function syncSingleSession(session: ReturnType<typeof getOfflineSnapshot>["sessions"][number], snapshot: ReturnType<typeof getOfflineSnapshot>, userId: string) {
  ensureSameAccount(userId);
  // Legacy failures with a remote ID could be either an edit or a deletion.
  if (session.syncStatus === "error" && session.serverId) {
    throw new Error("Confirme a edição ou exclusão deste registro antigo antes de reenviar.");
  }
  if (session.syncStatus === "pending_delete") {
    if (!session.serverId) {
      removeOfflineSession(session);
      return;
    }

    const response = await fetch("/api/study-sessions", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: session.serverId }),
    });

    const data = await response.json().catch(() => null);
    if (response.status === 404 || response.status === 409) {
      throw new DeleteConflict(data?.message || "Exclusão não confirmada. Confira a versão do servidor.");
    }
    if (response.status !== 200 || data?.ok !== true || (data.id !== undefined && data.id !== session.serverId)) {
      throw new Error(data?.message ?? "Falha ao excluir registro no servidor.");
    }

    ensureSameAccount(userId);
    removeOfflineSession(session);
    return;
  }

  const activeGuide = snapshot.guides.find((item) => item.id === session.guideId);
  const guideId = activeGuide?.serverId ?? activeGuide?.id;
  if (!guideId || !session.id) throw new Error("Confira o guia de origem deste registro.");
  const context = { userId, studyGuideId: guideId, operationId: "legacy-session:" + session.id };
  async function send(payload: object) {
    // An older server cannot accidentally process a create without its idempotency key.
    const response = await fetch("/api/study-sessions", {
      method: session.serverId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(session.serverId ? payload : { offlineCreate: context, payload }),
    });
    const id = await readLegacySessionReceipt(response, { ...context, serverId: session.serverId });
    ensureSameAccount(userId);
    return markSessionSynced(session.id, id, session) !== "synced";
  }

  if (session.scope === "GENERAL") {
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(session.date));
    const payload = session.serverId
      ? { scope: "GENERAL", id: session.serverId, date, questions: session.questions, correct: session.correct, wrong: session.wrong, estimatedMinutes: session.estimatedMinutes, notes: session.notes }
      : { scope: "GENERAL", studyGuideId: guideId, date, time: "12:00", correct: session.correct, wrong: session.wrong, estimatedMinutes: session.estimatedMinutes, difficulty: "Média", notes: session.notes };
    return send(payload);
  }

  const legacyEntry = snapshot.cycleEntries.find((entry) => entry.id === session.cycleEntryId || entry.serverId === session.cycleEntryId);
  const legacySubject = snapshot.subjects.find((subject) => subject.id === session.subjectId || subject.serverId === session.subjectId)
    ?? (session.scope === "SUBJECT" ? null : legacyEntry ? snapshot.subjects.find((subject) => subject.id === legacyEntry.subjectId) : null);
  if (!legacySubject?.serverId) throw new Error("O registro offline legado não possui um assunto sincronizado e foi preservado neste dispositivo.");
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(session.date));
  if (session.scope === "SUBJECT" && !session.serverId) {
    const discipline = snapshot.disciplines.find((item) => item.id === legacySubject.disciplineId);
    const guide = snapshot.guides.find((item) => item.id === snapshot.activeGuideId);
    if (!discipline?.serverId || !guide?.serverId) throw new Error("O registro avulso aguarda sincronização da disciplina e do guia.");
    return send({ studyGuideId: guide.serverId, disciplineId: discipline.serverId, subjectId: legacySubject.serverId, date: day, time: "12:00", correct: session.correct, wrong: session.wrong, estimatedMinutes: session.estimatedMinutes, activityType: session.activityType ?? "QUESTIONS", difficulty: "Média", notes: session.notes });
  }
  const payload = {
    id: session.serverId ?? undefined,
    cycleEntryId: session.scope === "SUBJECT" ? null : session.cycleEntryId,
    subjectId: legacySubject.serverId,
    date: day,
    questions: session.questions,
    correct: session.correct,
    wrong: session.wrong,
    estimatedMinutes: session.estimatedMinutes,
    activityType: session.activityType ?? "QUESTIONS",
    notes: session.notes,
  };

  return send(payload);
}

export async function syncPendingOfflineSessions(options: { skipRefreshIfIdle?: boolean } = {}): Promise<void> {
  if (resolvingDeletion) throw new Error("Aguarde a consulta da exclusão pendente.");
  const userId = getOfflineSnapshot().user?.id;
  if (!userId) throw new Error("Entre em uma conta sincronizada antes de sincronizar dados offline.");
  if (syncPromise) {
    if (syncPromiseUserId === userId) return syncPromise;
    return syncPromise.catch(() => undefined).then(() => syncPendingOfflineSessions(options));
  }

  syncPromiseUserId = userId;
  let rerunForLocalEdit = false;

  syncPromise = (async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }

    setSyncRuntimeState("SYNCING");

    await syncStructureOperations(userId);

    ensureSameAccount(userId);
    const snapshot = getOfflineSnapshot();
    const activeResult = snapshot.user?.id && snapshot.activeGuideId ? await syncActiveSessionOperations(snapshot.user.id, snapshot.activeGuideId) : null;
    ensureSameAccount(userId);
    const pending = snapshot.sessions
      .filter((session) => session.syncStatus !== "synced" && session.guideId && session.guideId === snapshot.activeGuideId)
      .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());

    let hasErrors = Boolean(activeResult && (activeResult.conflicts.length || activeResult.failed.length || activeResult.blocked.length));
    for (const session of pending) {
      if (session.syncStatus === "pending_delete" && session.deleteNeedsReview) {
        hasErrors = true;
        continue;
      }
      try {
        rerunForLocalEdit = Boolean(await syncSingleSession(session, snapshot, userId)) || rerunForLocalEdit;
      } catch (error) {
        ensureSameAccount(userId);
        hasErrors = true;
        markSessionError(
          session,
          error instanceof Error ? error.message : "Não foi possível sincronizar agora.",
          error instanceof DeleteConflict,
        );
      }
    }

    ensureSameAccount(userId);
    if (!options.skipRefreshIfIdle || pending.length || activeResult?.completed.length || hasErrors) {
      await refreshOfflineSnapshotFromServer();
    }
    setSyncRuntimeState(hasErrors ? "ERROR" : "SUCCESS");
  })().catch((error) => {
    setSyncRuntimeState("ERROR");
    throw error;
  }).finally(() => {
    syncPromise = null;
    syncPromiseUserId = null;
    if (rerunForLocalEdit && getOfflineSnapshot().user?.id === userId) {
      queueMicrotask(() => { syncPendingOfflineSessions().catch(() => undefined); });
    }
  });

  return syncPromise;
}
