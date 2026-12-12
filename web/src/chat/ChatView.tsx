import { useEffect } from "react";
import { Users } from "lucide-react";
import type { Channel } from "@resenha/shared";
import { useApp } from "../state/app.ts";
import { MuteButton } from "../components/MuteButton.tsx";
import { BackToRoda } from "../layout/BackToRoda.tsx";
import { MemberList } from "../layout/MemberList.tsx";
import { useSettings } from "../state/settings.ts";
import { SearchButton } from "../search/SearchButton.tsx";
import { useUi } from "../state/ui.ts";
import { ChatPanel } from "./ChatPanel.tsx";
import { PinsButton } from "./PinnedMessages.tsx";
import { ThreadPanel } from "./ThreadPanel.tsx";

export function ChatView({ channel }: { channel: Channel }) {
  const rodaName = useApp((s) => (channel.rodaId ? s.rodas[channel.rodaId]?.name : undefined)) ?? "";
  useEffect(() => {
    useUi.getState().setPageTitle(`#${channel.name}`);
  }, [channel.name]);
  const threadRoot = useUi((s) => (s.thread?.channelId === channel.id ? s.thread.rootId : null));
  const membersOpen = useSettings((s) => s.membersOpen);
  // saiu da sala: o tópico dela fecha
  useEffect(
    () => () => {
      if (useUi.getState().thread?.channelId === channel.id) useUi.getState().openThread(null);
    },
    [channel.id],
  );

  return (
    <>
      <main className="main chat">
        <header className="main-header">
          <BackToRoda to={channel.rodaId ? `/r/${channel.rodaId}` : "/rodas"} />
          <div className="main-titles">
            <h1 className="main-title"># {channel.name}</h1>
            <span className="main-sub">{rodaName}</span>
          </div>
          <div className="header-actions">
            <MuteButton id={channel.id} name={`#${channel.name}`} levels />
            <PinsButton channel={channel} />
            {channel.rodaId && (
              <button
                type="button"
                className="icon-btn header-action members-toggle"
                aria-pressed={membersOpen}
                onClick={() => useSettings.getState().set({ membersOpen: !membersOpen })}
                aria-label={membersOpen ? "Esconder quem está na roda" : "Mostrar quem está na roda"}
                title={membersOpen ? "Esconder membros" : "Mostrar membros"}
              >
                <Users size={20} />
              </button>
            )}
            <SearchButton />
          </div>
        </header>
        <div className="chat-split">
          <ChatPanel channel={channel} />
          {threadRoot && <ThreadPanel key={threadRoot} channel={channel} rootId={threadRoot} />}
        </div>
      </main>
      {/* com um tópico aberto, a lista sai para a conversa não ficar espremida */}
      {channel.rodaId && membersOpen && !threadRoot && <MemberList rodaId={channel.rodaId} column />}
    </>
  );
}
