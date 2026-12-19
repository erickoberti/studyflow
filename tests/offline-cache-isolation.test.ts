import assert from "node:assert/strict";
import test from "node:test";
import {
  clearOfflineAccess,
  clearPendingOperations,
  createOfflineSession,
  deleteOfflineSession,
  getOfflineSnapshot,
  getOfflineSnapshotForEmail,
  hydrateOfflineSessionsFromServer,
  markSessionSynced,
  mergeServerSnapshot,
  setOfflineAccess,
  setOfflineSnapshot,
  updateOfflineSession,
} from "../src/lib/offline/store";
import type { OfflineSnapshot } from "../src/lib/offline/types";
import { acceptServerDeletionState, getSyncRuntimeState, refreshOfflineSnapshotFromServer, syncPendingOfflineSessions } from "../src/lib/offline/sync";
import { getOfflineDashboard } from "../src/lib/offline/analytics";
import { offlineSessionQueue } from "../src/lib/offline/active-session-queue";

function snapshot(id: string, email: string, name = id): OfflineSnapshot {
  return {
    version: 2,
    user: { id, email, name },
    guides: [],
    activeGuideId: null,
    settings: null,
    disciplines: [],
    subjects: [],
    cycleEntries: [],
    sessions: [],
    pendingOperations: [],
    lastSyncedAt: null,
  };
}

function bootstrap(guide: string) {
  const date = "2026-01-05T14:00:00.000Z";
  return {
    ...snapshot("user-a", "a@example.com"),
    activeGuideId: guide,
    cycleEntries: [{ guideId: guide, id: "c" + guide, serverId: "c" + guide, subjectId: "t" + guide, orderIndex: 1, active: true }],
    sessions: ["edit", "delete"].map((name) => ({
      id: name + guide, cycleEntryId: "c" + guide, subjectId: "t" + guide, scope: "CYCLE" as const,
      date, questions: 10, correct: 7, wrong: 3, estimatedMinutes: 10, percentage: 70, notes: null, createdAt: date, updatedAt: date,
    })),
  };
}

function setupOffline(t: import("node:test").TestContext) {
  const values = new Map<string, string>();
  const previousWindow = globalThis.window;
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  t.after(() => {
    globalThis.window = previousWindow;
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
    dispatchEvent: () => true,
  } as unknown as Window & typeof globalThis;
  t.mock.method(offlineSessionQueue, "getOperations", async () => []);
  t.mock.method(offlineSessionQueue, "getSession", async () => null);
  setOfflineAccess({ userId: "user-a", email: "a@example.com", name: "A", unlockedAt: "now" });
  hydrateOfflineSessionsFromServer(bootstrap("A"));
}

test("trocar de guia preserva criação, edição e exclusão sem contá-las nem enviá-las no outro guia", async (t) => {
  setupOffline(t);
  const input = { cycleEntryId: "cA", date: "2026-01-05", questions: 10, correct: 9, wrong: 1, estimatedMinutes: 10, notes: null };
  updateOfflineSession("editA", input);
  deleteOfflineSession("deleteA");
  const created = createOfflineSession(input);
  hydrateOfflineSessionsFromServer(bootstrap("B"));
  const other = getOfflineSnapshot();
  assert.equal(getOfflineDashboard(other).totals.totalQuestions, 20);
  assert.equal(other.sessions.filter((item) => item.guideId === "A").length, 3);
  const transport = t.mock.method(globalThis, "fetch", async () => Response.json(bootstrap("B")));
  await syncPendingOfflineSessions({ skipRefreshIfIdle: true });
  assert.equal(transport.mock.callCount(), 0);
  hydrateOfflineSessionsFromServer(bootstrap("A"));
  const back = getOfflineSnapshot();
  assert.equal(back.sessions.length, 3);
  assert.equal(back.sessions.find((item) => item.id === "editA")?.correct, 9);
  assert.equal(back.sessions.find((item) => item.id === "editA")?.syncStatus, "pending_update");
  assert.equal(back.sessions.find((item) => item.id === "deleteA")?.syncStatus, "pending_delete");
  assert.equal(back.sessions.find((item) => item.id === created.id)?.syncStatus, "pending_create");
});

test("503 e ID divergente preservam DELETE até a confirmação do mesmo registro", async (t) => {
  setupOffline(t);
  deleteOfflineSession("deleteA");
  const writes: string[] = [];
  const remote = bootstrap("A");
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    if (options.method === "GET") return Response.json(remote);
    writes.push(options.method + " " + JSON.parse(String(options.body)).id);
    if (writes.length === 1) return Response.json({ message: "temporário" }, { status: 503 });
    if (writes.length === 2) return Response.json({ ok: true, id: "outro" });
    remote.sessions = remote.sessions.filter((item) => item.id !== "deleteA");
    return Response.json({ ok: true, id: "deleteA" });
  });
  for (let i = 0; i < 2; i++) {
    await syncPendingOfflineSessions();
    assert.equal(getSyncRuntimeState(), "ERROR");
    const target = getOfflineSnapshot().sessions.find((item) => item.id === "deleteA");
    assert.equal(target?.syncStatus, "pending_delete");
    assert.ok(target?.syncError);
  }
  await syncPendingOfflineSessions();
  assert.deepEqual(writes, ["DELETE deleteA", "DELETE deleteA", "DELETE deleteA"]);
  assert.equal(getSyncRuntimeState(), "SUCCESS");
  assert.equal(getOfflineSnapshot().sessions.some((item) => item.id === "deleteA"), false);
});

test("404 e 409 aguardam consulta explícita, sem novos DELETE ou PUT, e preservam outras pendências", async (t) => {
  setupOffline(t);
  deleteOfflineSession("deleteA");
  deleteOfflineSession("editA");
  const remote = bootstrap("A");
  remote.sessions = remote.sessions.filter((item) => item.id === "editA");
  const writes: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    if (options.method === "GET") return Response.json({ ...remote, sessionsComplete: true, sessionsCount: 1 });
    const id = JSON.parse(String(options.body)).id;
    writes.push(options.method + " " + id);
    return Response.json({ message: "conflito" }, { status: id === "deleteA" ? 404 : 409 });
  });
  await syncPendingOfflineSessions();
  await syncPendingOfflineSessions();
  const pending = getOfflineSnapshot().sessions;
  const present = pending.find((item) => item.id === "editA")!;
  const missing = pending.find((item) => item.id === "deleteA")!;
  assert.ok(present.deleteNeedsReview && missing.deleteNeedsReview);
  assert.equal(await acceptServerDeletionState("user-a", present), true);
  assert.deepEqual(getOfflineSnapshot().sessions.find((item) => item.id === missing.id), missing);
  assert.equal(await acceptServerDeletionState("user-a", missing), false);
  assert.deepEqual(getOfflineSnapshot().sessions.map((item) => [item.id, item.syncStatus]), [["editA", "synced"]]);
  assert.deepEqual(writes.sort(), ["DELETE deleteA", "DELETE editA"]);
});

test("consulta recusa histórico incompleto, identidade incorreta e resposta após edição concorrente", async (t) => {
  setupOffline(t);
  deleteOfflineSession("deleteA");
  const local = getOfflineSnapshot();
  const item = local.sessions.find((row) => row.id === "deleteA")!;
  item.syncError = "falha";
  setOfflineSnapshot(local);
  const full = { ...bootstrap("A"), sessionsComplete: true, sessionsCount: 2 };
  let result: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json(result));
  for (result of [{ ...full, activeGuideId: "B" }, { ...full, user: { id: "user-b" } }, { ...full, sessionsComplete: false }, { ...full, sessions: [] }]) {
    await assert.rejects(acceptServerDeletionState("user-a", item));
    assert.deepEqual(getOfflineSnapshot().sessions.find((row) => row.id === item.id), item);
  }
  result = full;
  const resolving = acceptServerDeletionState("user-a", item);
  const blocked = assert.rejects(syncPendingOfflineSessions(), /Aguarde/);
  updateOfflineSession(item.id, { ...item, date: "2026-01-06" });
  await assert.rejects(resolving, /mudou/);
  await blocked;
  assert.equal(getOfflineSnapshot().sessions.find((row) => row.id === item.id)?.syncStatus, "pending_update");
});

test("pendência geral antiga aguarda identificação do guia pelo ID remoto", async (t) => {
  setupOffline(t);
  const local = getOfflineSnapshot();
  local.guides = ["A", "B"].map((id) => ({ id, serverId: id, name: id, description: null, icon: "book", color: "#fff" }));
  local.activeGuideId = "B";
  const item = local.sessions[0];
  delete item.guideId;
  Object.assign(item, { scope: "GENERAL", cycleEntryId: null, subjectId: null, syncStatus: "pending_update" });
  setOfflineSnapshot(local);
  const transport = t.mock.method(globalThis, "fetch", async () => Response.json(bootstrap("B")));
  await syncPendingOfflineSessions({ skipRefreshIfIdle: true });
  assert.equal(transport.mock.callCount(), 0);
  assert.equal(getOfflineSnapshot().sessions[0].guideId, null);
  hydrateOfflineSessionsFromServer(bootstrap("A"));
  assert.equal(getOfflineSnapshot().sessions.find((row) => row.id === item.id)?.guideId, "A");
});

test("falha antiga sem intenção conhecida fica pendente até nova escolha explícita", async (t) => {
  setupOffline(t);
  const legacy = getOfflineSnapshot();
  const target = legacy.sessions[0];
  delete target.guideId;
  target.syncStatus = "error";
  setOfflineSnapshot(legacy);
  const transport = t.mock.method(globalThis, "fetch", async () => Response.json(bootstrap("A")));
  await syncPendingOfflineSessions();
  assert.equal(transport.mock.callCount(), 1);
  assert.equal(transport.mock.calls[0].arguments[1]?.method, "GET");
  const restored = getOfflineSnapshot().sessions.find((item) => item.id === target.id);
  assert.equal(restored?.guideId, "A");
  assert.equal(restored?.syncStatus, "error");
  assert.match(restored?.syncError ?? "", /edição ou exclusão/);
});

test("bootstrap iniciado por outra conta não substitui o cache atual mesmo com resposta da conta nova", async (t) => {
  setupOffline(t);
  t.mock.method(globalThis, "fetch", async () => {
    setOfflineAccess({ userId: "user-b", email: "b@example.com", name: "B", unlockedAt: "now" });
    setOfflineSnapshot(snapshot("user-b", "b@example.com", "Atual"));
    return Response.json(snapshot("user-b", "b@example.com", "Atrasado"));
  });
  await assert.rejects(refreshOfflineSnapshotFromServer(), /conta mudou/);
  assert.equal(getOfflineSnapshot().user?.name, "Atual");
});

test("cache offline permanece isolado entre contas, logout e nova sincronização", () => {
  const values = new Map<string, string>();
  const previousWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    },
    dispatchEvent: () => true,
  } as unknown as Window & typeof globalThis;

  try {
    setOfflineAccess({ email: "a@example.com", userId: "user-a", name: "A", unlockedAt: "now" });
    setOfflineSnapshot(snapshot("user-a", "a@example.com"));
    assert.equal(getOfflineSnapshot().user?.id, "user-a");

    clearOfflineAccess();
    assert.equal(getOfflineSnapshot().user, null);

    setOfflineAccess({ email: "b@example.com", userId: "user-b", name: "B", unlockedAt: "now" });
    assert.equal(getOfflineSnapshot().user, null);
    assert.throws(() => mergeServerSnapshot(snapshot("user-a", "a@example.com")));
    setOfflineSnapshot(snapshot("user-b", "b@example.com"));
    assert.equal(getOfflineSnapshot().user?.id, "user-b");

    setOfflineAccess({ email: "a@example.com", userId: "user-a", name: "A", unlockedAt: "again" });
    assert.equal(getOfflineSnapshot().user?.id, "user-a");

    const pending = snapshot("user-a", "a@example.com");
    pending.pendingOperations = [{ id: "op-a", entity: "guide", action: "update", payload: {}, createdAt: "now" }, { id: "op-pending", entity: "guide", action: "update", payload: {}, createdAt: "later" }];
    setOfflineSnapshot(pending);
    const changed = snapshot("user-a", "a@example.com", "A atualizada");
    changed.guides = [{ id: "guide-new", serverId: "guide-new", name: "Novo", icon: "book", color: "#fff", description: null }];
    mergeServerSnapshot(changed);
    assert.equal(getOfflineSnapshot().user?.name, "A atualizada");
    assert.equal(getOfflineSnapshot().pendingOperations.length, 2);
    clearPendingOperations(["op-a"]);
    assert.deepEqual(getOfflineSnapshot().pendingOperations.map((operation) => operation.id), ["op-pending"]);
    clearPendingOperations(["op-pending"]);
    mergeServerSnapshot(changed);
    assert.equal(getOfflineSnapshot().guides[0]?.id, "guide-new");
    assert.equal(getOfflineSnapshotForEmail("b@example.com").user?.id, "user-b");
  } finally {
    globalThis.window = previousWindow;
  }
});

test("nova conta com o mesmo e-mail não recebe o snapshot da conta antiga", () => {
  const values = new Map<string, string>();
  const previousWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    },
    dispatchEvent: () => true,
  } as unknown as Window & typeof globalThis;

  try {
    setOfflineAccess({ email: "same@example.com", userId: "old-id", name: "Antiga", unlockedAt: "now" });
    setOfflineSnapshot(snapshot("old-id", "same@example.com"));
    setOfflineAccess({ email: "same@example.com", userId: "new-id", name: "Nova", unlockedAt: "later" });
    assert.equal(getOfflineSnapshot().user, null);
    mergeServerSnapshot(snapshot("new-id", "same@example.com"));
    assert.equal(getOfflineSnapshot().user?.id, "new-id");
    assert.ok(values.has("studyflow-offline-snapshot:old-id"));
    assert.ok(values.has("studyflow-offline-snapshot:new-id"));
  } finally {
    globalThis.window = previousWindow;
  }
});

test("snapshot legado migra apenas para a conta correspondente", () => {
  const legacy = snapshot("user-a", "a@example.com");
  legacy.guides = [{ id: "guide", serverId: "guide", name: "Antigo", icon: "book", color: "#fff" } as OfflineSnapshot["guides"][number]];
  const values = new Map<string, string>([["studyflow-offline-snapshot", JSON.stringify(legacy)]]);
  const previousWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    },
    dispatchEvent: () => true,
  } as unknown as Window & typeof globalThis;

  try {
    assert.equal(getOfflineSnapshotForEmail("b@example.com").user, null);
    assert.ok(values.has("studyflow-offline-snapshot"));
    assert.equal(getOfflineSnapshotForEmail("A@example.com").user?.id, "user-a");
    assert.equal(getOfflineSnapshotForEmail("A@example.com").guides[0].description, null);
    assert.equal(values.has("studyflow-offline-snapshot"), false);
    assert.ok(values.has("studyflow-offline-snapshot:user-a"));
  } finally {
    globalThis.window = previousWindow;
  }
});

test("resposta atrasada mantém assunto e data editados no snapshot local", () => {
  const values = new Map<string, string>();
  const previousWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    },
    dispatchEvent: () => true,
  } as unknown as Window & typeof globalThis;
  try {
    setOfflineAccess({ email: "a@example.com", userId: "user-a", name: "A", unlockedAt: "now" });
    const local = snapshot("user-a", "a@example.com");
    local.sessions = [{ id: "local", serverId: null, cycleEntryId: "entry", subjectId: "subject-old", scope: "SUBJECT", date: "2026-09-28T15:00:00.000Z", questions: 10, correct: 8, wrong: 2, percentage: 80, estimatedMinutes: 30, notes: null, createdAt: "2026-09-28T10:00:00.000Z", updatedAt: "2026-09-28T10:00:00.000Z", syncStatus: "pending_create", syncError: null }];
    setOfflineSnapshot(local);
    updateOfflineSession("local", { cycleEntryId: "entry", subjectId: "subject-new", scope: "SUBJECT", date: "2026-09-30", questions: 10, correct: 8, wrong: 2, estimatedMinutes: 30, notes: null });
    markSessionSynced("local", "server", local.sessions[0]);
    assert.equal(getOfflineSnapshot().sessions[0].syncStatus, "pending_update");
    const remote = snapshot("user-a", "a@example.com");
    remote.sessions = [{ ...local.sessions[0], id: "server", serverId: "server", subjectId: "subject-old", date: "2026-09-28T15:00:00.000Z", syncStatus: "synced" }];
    mergeServerSnapshot(remote);
    assert.equal(getOfflineSnapshot().sessions[0].subjectId, "subject-new");
    assert.equal(getOfflineSnapshot().sessions[0].date, "2026-09-30T15:00:00.000Z");
    assert.equal(getOfflineSnapshotForEmail("a@example.com").sessions[0].syncStatus, "pending_update");
    deleteOfflineSession("local");
    assert.equal(getOfflineSnapshot().sessions[0].syncStatus, "pending_delete");
    assert.equal(getOfflineSnapshot().sessions[0].serverId, "server");
  } finally {
    globalThis.window = previousWindow;
  }
});

test("sincronização iniciada em A não limpa pendências de B após troca de conta", async () => {
  const values = new Map<string, string>();
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const previousCustomEvent = globalThis.CustomEvent;
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    },
    dispatchEvent: () => true,
  } as unknown as Window & typeof globalThis;
  globalThis.CustomEvent = class<T> extends Event {
    detail: T;
    constructor(type: string, options: CustomEventInit<T>) { super(type); this.detail = options.detail as T; }
  } as unknown as typeof CustomEvent;

  let releaseResponse: (() => void) | undefined;
  const responseReady = new Promise<void>((resolve) => { releaseResponse = resolve; });
  let requestStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { requestStarted = resolve; });
  globalThis.fetch = (async () => {
    requestStarted?.();
    await responseReady;
    return Response.json({ ok: true });
  }) as typeof fetch;

  try {
    const accountA = snapshot("user-a", "a@example.com");
    accountA.pendingOperations = [{ id: "op-a", entity: "guide", action: "update", payload: {}, createdAt: "now" }];
    setOfflineAccess({ email: "a@example.com", userId: "user-a", name: "A", unlockedAt: "now" });
    setOfflineSnapshot(accountA);
    const syncing = syncPendingOfflineSessions();
    await started;

    const accountB = snapshot("user-b", "b@example.com");
    accountB.pendingOperations = [{ id: "op-b", entity: "guide", action: "update", payload: {}, createdAt: "now" }];
    setOfflineAccess({ email: "b@example.com", userId: "user-b", name: "B", unlockedAt: "now" });
    setOfflineSnapshot(accountB);
    releaseResponse?.();

    await assert.rejects(syncing, /conta mudou/);
    assert.equal(getOfflineSnapshot().pendingOperations[0]?.id, "op-b");
  } finally {
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
    globalThis.CustomEvent = previousCustomEvent;
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
