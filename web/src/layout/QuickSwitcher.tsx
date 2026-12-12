import { useMemo, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { Hash, Search } from "lucide-react";
import { Avatar } from "../components/Avatar.tsx";
import { Modal } from "../components/Modal.tsx";
import { prefetchMessages } from "../chat/prefetch.ts";
import { quickItems, searchQuick, type QuickItem } from "../lib/quickSwitch.ts";
import { openConversationWith } from "../lib/social.ts";
import { ConversationAvatar } from "../pages/ConversationsPage.tsx";
import { useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { useUi } from "../state/ui.ts";
import { joinVoice } from "../voice/controller.ts";
import { RodaBadge, VoiceBars } from "./Sidebar.tsx";

const KIND_LABEL: Record<QuickItem["kind"], string> = {
  roda: "roda",
  sala: "sala",
  voz: "voz",
  conversa: "conversa",
  pessoa: "amigo",
};

/** Ctrl+K: ir para qualquer roda, sala, conversa ou amigo digitando o começo do nome. */
export function QuickSwitcher() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const app = useApp();
  const rodaOrder = useSettings((s) => s.rodaOrder);
  const lastRoomByRoda = useSettings((s) => s.lastRoomByRoda);
  const all = useMemo(() => quickItems(app, rodaOrder, lastRoomByRoda), [app, rodaOrder, lastRoomByRoda]);
  const results = searchQuick(all, query);
  const sel = Math.min(picked, Math.max(results.length - 1, 0));
  const close = () => useUi.getState().setQuickOpen(false);
  const raw = query.trim();
  const heading = !raw
    ? "novidades e conversas"
    : raw.startsWith("#")
      ? "salas"
      : raw.startsWith("@")
        ? "amigos e conversas"
        : raw.startsWith("!")
          ? "rodas"
          : "resultados";

  function open(item: QuickItem) {
    close();
    if (item.kind === "pessoa") return void openConversationWith([item.id], navigate);
    if (item.href) void navigate(item.href);
    if (item.kind === "voz") void joinVoice(item.id);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length === 0) return;
      const next = (sel + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length;
      setPicked(next);
      const item = results[next]!;
      if (item.kind === "sala" || item.kind === "conversa") prefetchMessages(item.id);
    } else if (e.key === "Enter" && results[sel]) {
      e.preventDefault();
      open(results[sel]);
    }
  }

  return (
    <Modal title="Ir para" bare onClose={close}>
      <div className="quick">
        <label className="quick-field">
          <Search size={20} aria-hidden="true" />
          <span className="sr-only">Ir para uma roda, sala, conversa ou amigo</span>
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPicked(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Ir para uma roda, sala ou amigo"
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="quick-results"
            aria-activedescendant={results[sel] ? `quick-${results[sel].kind}-${results[sel].id}` : undefined}
          />
          <kbd className="quick-kbd">Esc</kbd>
        </label>
        <div className="quick-head">
          <span className="mono-label">{heading}</span>
          <span className="quick-filters">
            {(["#", "@", "!"] as const).map((p) => (
              <button
                key={p}
                type="button"
                className="quick-filter"
                aria-pressed={raw.startsWith(p)}
                onClick={() => {
                  setQuery(raw.startsWith(p) ? "" : p);
                  setPicked(0);
                }}
              >
                {p} {p === "#" ? "salas" : p === "@" ? "amigos" : "rodas"}
              </button>
            ))}
          </span>
        </div>
        <ul id="quick-results" className="quick-list" role="listbox" aria-label="Resultados">
          {results.length === 0 && <li className="quick-empty">Nada com “{raw}”. Tente só o começo do nome.</li>}
          {results.map((item, i) => (
            <li
              key={`${item.kind}-${item.id}`}
              id={`quick-${item.kind}-${item.id}`}
              role="option"
              aria-selected={i === sel}
              className="quick-item"
              onMouseEnter={() => setPicked(i)}
              onMouseDown={(e) => e.preventDefault()} // o foco fica no campo
              onClick={() => open(item)}
            >
              <QuickIcon item={item} />
              <span className="quick-names">
                <span className="quick-label">{item.label}</span>
                <span className="quick-sub">{item.sub}</span>
              </span>
              {item.unread > 0 && <span className="mention-badge">{item.unread > 99 ? "99+" : item.unread}</span>}
              <span className="mono-label">{KIND_LABEL[item.kind]}</span>
            </li>
          ))}
        </ul>
        <footer className="quick-foot mono-label">
          <span>↑ ↓ escolher</span>
          <span>Enter abrir</span>
          <span>Esc fechar</span>
          <span className="quick-foot-tip">Ctrl+/ todos os atalhos</span>
        </footer>
      </div>
    </Modal>
  );
}

function QuickIcon({ item }: { item: QuickItem }) {
  const roda = useApp((s) => (item.kind === "roda" ? s.rodas[item.id] : undefined));
  const conversation = useApp((s) => (item.kind === "conversa" ? s.conversations[item.id] : undefined));
  const user = useApp((s) => (item.kind === "pessoa" ? s.users[item.id] : undefined));
  const online = useApp((s) => !!s.online[item.id]);
  const inCall = useApp((s) => (s.voice[item.id]?.length ?? 0) > 0);
  if (roda) return <RodaBadge roda={roda} size={32} />;
  if (conversation) return <ConversationAvatar conversation={conversation} size={32} />;
  if (user) return <Avatar user={user} size={32} online={online} />;
  return <span className="quick-tile">{item.kind === "voz" ? <VoiceBars on={inCall} /> : <Hash size={16} />}</span>;
}
