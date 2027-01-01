import { useEffect, useRef, useState, type FormEvent } from "react";

const UNLOCK_CODE = "VELUM-4408";
const STORE_KEY = "nimbus-night-glass";
type EventRow = { t: number; kind: "down" | "up" | "click"; key: string };
type Macro = { id: string; name: string; events: EventRow[] };
type Turn = { role: "user" | "assistant"; content: string };
type Limit = "none" | "medium" | "high";
type DeleteResult = { name: string; ok: boolean; error?: string };
type DeleteResponse = { cancelled?: boolean; error?: string; results: DeleteResult[] };
type UninstallResponse = { ok: boolean; cancelled?: boolean; error?: string };
type Data = {
  macros: Macro[];
  aiCode: string;
  aiLimit: Limit;
  aiUsed: number;
  messages: Turn[];
};

declare global {
  interface Window {
    nimbusDesktop: {
      onDeleteResult: (callback: (result: DeleteResponse) => void) => () => void;
      uninstall: () => Promise<UninstallResponse>;
    };
  }
}

const emptyMacro = (): Macro => ({ id: crypto.randomUUID(), name: "Macro", events: [] });

function loadData(): Data {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
    const macros = Array.isArray(saved.macros) ? saved.macros : [];
    return {
      macros: macros.length ? macros : [{ id: "macro-1", name: "Macro 1", events: [] }],
      aiCode: typeof saved.aiCode === "string" ? saved.aiCode : "",
      aiLimit: ["none", "medium", "high"].includes(saved.aiLimit) ? saved.aiLimit : "none",
      aiUsed: Number.isFinite(saved.aiUsed) ? saved.aiUsed : 0,
      messages: Array.isArray(saved.messages) ? saved.messages : []
    };
  } catch {
    return { macros: [{ id: "macro-1", name: "Macro 1", events: [] }], aiCode: "", aiLimit: "none", aiUsed: 0, messages: [] };
  }
}

export function App() {
  const [data, setData] = useState<Data>(loadData);
  const [section, setSection] = useState<"macro" | "nimbus" | "settings" | "files">("macro");
  const [activeId, setActiveId] = useState(data.macros[0]?.id ?? "");
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const [elapsed, setElapsed] = useState(0);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [uninstallNotice, setUninstallNotice] = useState("");
  const eventsRef = useRef<EventRow[]>([]);
  const startRef = useRef(0);
  const playRef = useRef(0);
  const active = data.macros.find((macro) => macro.id === activeId) ?? data.macros[0];
  const unlocked = data.aiCode.trim().length > 0;
  const cap = !unlocked ? 8 : data.aiLimit === "high" ? 3 : data.aiLimit === "medium" ? 8 : null;

  useEffect(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  }, [data]);

  useEffect(() => {
    if (!recording) return;
    startRef.current = performance.now();
    eventsRef.current = [];
    setElapsed(0);
    const captureKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        stopRecording();
        return;
      }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      const key = event.key === " " ? "Space" : event.key.length === 1 ? event.key.toUpperCase() : event.key;
      appendEvent({ t: Math.round(performance.now() - startRef.current), kind: event.type === "keyup" ? "up" : "down", key });
    };
    const clock = window.setInterval(() => setElapsed(Math.round(performance.now() - startRef.current)), 100);
    window.addEventListener("keydown", captureKey, true);
    window.addEventListener("keyup", captureKey, true);
    return () => {
      window.clearInterval(clock);
      window.removeEventListener("keydown", captureKey, true);
      window.removeEventListener("keyup", captureKey, true);
    };
  }, [recording]);

  useEffect(() => {
    if (!playing || !active?.events.length || recording) return;
    const events = active.events;
    let index = 0;
    let origin = performance.now();
    const tick = () => {
      const time = performance.now() - origin;
      while (index < events.length && events[index].t <= time) {
        setCursor(index);
        index += 1;
      }
      setElapsed(Math.round(Math.min(time, events[events.length - 1].t)));
      if (index < events.length) {
        playRef.current = window.requestAnimationFrame(tick);
      } else if (loop) {
        index = 0;
        origin = performance.now();
        setCursor(-1);
        playRef.current = window.requestAnimationFrame(tick);
      } else {
        setPlaying(false);
      }
    };
    playRef.current = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(playRef.current);
  }, [playing, active?.id, active?.events, loop, recording]);

  function appendEvent(event: EventRow) {
    eventsRef.current = [...eventsRef.current, event].slice(-400);
    setCursor(eventsRef.current.length - 1);
    setElapsed(event.t);
  }

  function stopRecording() {
    setRecording(false);
    if (!active) return;
    setData((current) => ({
      ...current,
      macros: current.macros.map((macro) => macro.id === active.id ? { ...macro, events: eventsRef.current } : macro)
    }));
  }

  function addMacro() {
    const macro = { ...emptyMacro(), name: `Macro ${data.macros.length + 1}` };
    setData({ ...data, macros: [...data.macros, macro] });
    setActiveId(macro.id);
    setCursor(-1);
  }

  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const turns = [...data.messages, { role: "user" as const, content: text }].slice(-20);
    setData((current) => ({ ...current, messages: turns }));
    setDraft("");
    if (text.toUpperCase() === UNLOCK_CODE) {
      setData((current) => ({
        ...current,
        aiCode: text,
        messages: [...turns, { role: "assistant", content: "Usage limit removed. Settings is on the side." }]
      }));
      setNotice("Unlimited");
    } else {
      setNotice("Nimbus chat requires the original server deployment and its private XAI_API_KEY. This standalone app keeps that key out of the download.");
    }
  }

  async function uninstall() {
    setUninstallNotice("");
    if (!window.nimbusDesktop) {
      setUninstallNotice("Uninstall is available only in the installed desktop app.");
      return;
    }
    try {
      const result = await window.nimbusDesktop.uninstall();
      if (result.cancelled) return;
      if (!result.ok) setUninstallNotice(result.error ?? "Nimbus could not be uninstalled.");
    } catch (error) {
      setUninstallNotice(error instanceof Error ? error.message : "Nimbus could not be uninstalled.");
    }
  }

  const menu: Array<["macro" | "nimbus" | "settings" | "files", string]> = [
    ["macro", "⌨  Macro"],
    ["nimbus", "✦  Nimbus"],
    ["files", "▱  Delete files"],
    ...(unlocked ? [["settings", "⚙  Settings"] as ["settings", string]] : [])
  ];

  return (
    <main className="app-shell">
      <header className="titlebar">
        <div className="lights"><i /><i /><i /></div>
        <span className="title"><b>✦</b> Nimbus</span>
        <span className="version">v1.5</span>
      </header>
      <div className="workspace">
        <nav aria-label="App menu">
          {menu.map(([id, label]) => <button key={id} className={section === id ? "selected" : ""} onClick={() => setSection(id)}>{label}</button>)}
          <button className="nav-uninstall" onClick={() => void uninstall()}>Uninstall app</button>
          {uninstallNotice && <p className="nav-error" role="status">{uninstallNotice}</p>}
        </nav>
        <section className="pane">
          {section === "files" ? (
            <FileCleanupPane />
          ) : section === "macro" ? (
            <>
              <p className="eyebrow">Macro</p>
              <h1>Record the inputs.</h1>
              <p className="muted">Keys and clicks are stored on the selected tab, then played back in this window.</p>
              <div className="macro-layout">
                <div className="macro-tabs">
                  {data.macros.map((macro) => <button key={macro.id} className={active?.id === macro.id ? "selected" : ""} onClick={() => { if (recording) stopRecording(); setActiveId(macro.id); }}>{macro.name}</button>)}
                  <button className="add-macro" onClick={addMacro}>＋ New macro</button>
                </div>
                {active ? (
                  <div className="macro-content">
                    <label className="muted" htmlFor="macro-name">Name</label>
                    <input id="macro-name" value={active.name} maxLength={32} onChange={(e) => setData({ ...data, macros: data.macros.map((m) => m.id === active.id ? { ...m, name: e.target.value } : m) })} />
                    <div className="actions">
                      <button className={recording ? "danger" : "primary"} onClick={() => recording ? stopRecording() : setRecording(true)}>{recording ? "Stop" : "Record"}</button>
                      <button disabled={!active.events.length || recording} onClick={() => { setPlaying((v) => !v); setCursor(0); }}>{playing ? "Stop play" : "Play"}</button>
                      <button className={loop ? "selected" : ""} onClick={() => setLoop(!loop)}>{loop ? "Loop on" : "Loop"}</button>
                      <button onClick={() => { setData({ ...data, macros: data.macros.filter((m) => m.id !== active.id) }); setActiveId(data.macros.find((m) => m.id !== active.id)?.id ?? ""); }}>Delete</button>
                    </div>
                    <p className="muted status">{recording ? "Recording" : playing ? "Playing" : "Idle"} · {(elapsed / 1000).toFixed(1)}s · {recording ? eventsRef.current.length : active.events.length} steps</p>
                    <button className="capture-pad" onContextMenu={(e) => e.preventDefault()} onMouseDown={(e) => recording && appendEvent({ t: Math.round(performance.now() - startRef.current), kind: "click", key: e.button === 2 ? "Mouse2" : "Mouse1" })}>{recording ? "Click to record the mouse" : "Capture pad"}</button>
                    <ol className="event-list">
                      {(recording ? eventsRef.current : active.events).map((row, i) => <li key={`${row.t}-${i}`} className={cursor === i ? "current" : ""}><span>{(row.t / 1000).toFixed(2)}s</span><span>{row.kind}</span><span>{row.key}</span></li>)}
                    </ol>
                    <p className="footnote">Playback is visual only. It does not control other apps or games.</p>
                  </div>
                ) : <p className="muted">No macros yet. Add one on the side.</p>}
              </div>
            </>
          ) : section === "settings" ? (
            <>
              <p className="eyebrow">Settings</p>
              <h1>Usage restriction.</h1>
              <p className="muted">Pick how many Nimbus replies you can send. Changing this starts the count over.</p>
              <div className="settings-options">
                {(["none", "medium", "high"] as Limit[]).map((limit) => <button key={limit} className={data.aiLimit === limit ? "selected" : ""} onClick={() => setData({ ...data, aiLimit: limit, aiUsed: 0 })}><span>{limit === "high" ? "Super high" : limit[0].toUpperCase() + limit.slice(1)}</span><span className="muted">{limit === "none" ? "No message cap" : `${limit === "high" ? 3 : 8} messages`}</span></button>)}
              </div>
            </>
          ) : (
            <>
              <p className="eyebrow">Nimbus</p>
              <div className="chat-heading"><h1>Ask Nimbus.</h1><span>{cap === null ? "Unlimited" : `${Math.max(0, cap - data.aiUsed)} of ${cap} left`}</span></div>
              <p className="muted">Send the usage code in this chat to remove the limit.</p>
              <div className="messages">
                {!data.messages.length && <p className="muted">Each reply uses one free message until the code is in the chat.</p>}
                {data.messages.map((turn, i) => <p key={i} className={`message ${turn.role}`}>{turn.content}</p>)}
              </div>
              {notice && <p className="notice" role="status">{notice}</p>}
              <form className="chat-form" onSubmit={sendMessage}>
                <input aria-label="Message" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={800} placeholder="Message Nimbus or send your usage code" />
                <button className="primary" disabled={!draft.trim()}>Send</button>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function FileCleanupPane() {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [results, setResults] = useState<DeleteResult[]>([]);

  useEffect(() => {
    if (!window.nimbusDesktop) return;
    return window.nimbusDesktop.onDeleteResult((response) => {
      setBusy(false);
      if (response.error) {
        setStatus(response.error);
        return;
      }
      setResults(response.results);
      if (response.cancelled) {
        setStatus("Cancelled. No files were deleted.");
      } else {
        const deleted = response.results.filter((result) => result.ok).length;
        const skipped = response.results.length - deleted;
        setStatus(`${deleted} file${deleted === 1 ? "" : "s"} deleted permanently${skipped ? `; ${skipped} skipped or failed` : ""}.`);
      }
    });
  }, []);

  function markPending(files: FileList | File[]) {
    if (files.length === 0 || busy) return;
    if (!window.nimbusDesktop) {
      setStatus("File deletion is available in the installed desktop app.");
      return;
    }
    setBusy(true);
    setStatus("Review the system confirmation dialog before any files are deleted.");
    setResults([]);
  }

  return (
    <div>
      <p className="eyebrow">File cleanup</p>
      <h1>Delete files.</h1>
      <p className="muted">Drop up to 50 files here. Nimbus asks before permanently deleting each batch. Folders and symbolic links are skipped.</p>
      <label
        className={`dropzone ${dragging ? "dragging" : ""} ${busy ? "busy" : ""}`}
        htmlFor="files-to-delete"
        data-file-dropzone
        onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          markPending(event.dataTransfer.files);
        }}
      >
        <input
          id="files-to-delete"
          className="file-picker"
          type="file"
          multiple
          disabled={busy}
          onChange={(event) => {
            markPending(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
          }}
        />
        <span className="drop-icon" aria-hidden="true">↓</span>
        <strong>{busy ? "Waiting for confirmation…" : dragging ? "Release to review files" : "Drop files to delete"}</strong>
        <span className="muted">or click to choose files</span>
      </label>
      <p className="cleanup-warning">Permanent deletion cannot be undone. Nimbus does not delete folders.</p>
      {status && <p className="cleanup-status" role="status">{status}</p>}
      {results.length > 0 && (
        <ul className="cleanup-results">
          {results.map((result, index) => (
            <li key={`${result.name}-${index}`} className={result.ok ? "deleted" : "failed"}>
              <span>{result.name}</span>
              <span>{result.ok ? "Deleted" : result.error}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
