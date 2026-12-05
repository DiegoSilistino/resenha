import { useEffect } from "react";
import type { Channel } from "@resenha/shared";
import { useApp } from "../state/app.ts";
import { MuteButton } from "../components/MuteButton.tsx";
import { BackToRoda } from "../layout/BackToRoda.tsx";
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
  // saiu da sala: o tópico dela fecha
  useEffect(
    () => () => {
      if (useUi.getState().thread?.channelId === channel.id) useUi.getState().openThread(null);
    },
    [channel.id],
  );

  return (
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
          <SearchButton />
        </div>
      </header>
      <div className="chat-split">
        <ChatPanel channel={channel} />
        {threadRoot && <ThreadPanel key={threadRoot} channel={channel} rootId={threadRoot} />}
      </div>
    </main>
  );
}
