import { useLocation } from "react-router";
import { rodaOfPath } from "../lib/rodaNav.ts";
import { useApp } from "../state/app.ts";
import { HomeSidebar } from "./HomeSidebar.tsx";
import { Sidebar } from "./Sidebar.tsx";
import { UserPanel, VoicePanel } from "./UserPanel.tsx";

/**
 * Coluna ao lado do trilho (só no computador): as salas da roda aberta, ou o Início e as conversas;
 * embaixo, a chamada em andamento e você.
 */
export function SideColumn() {
  const path = useLocation().pathname;
  const rodaId = useApp((s) => {
    const id = rodaOfPath(path, s.channels);
    return id && s.rodas[id] ? id : null;
  });
  return (
    <aside className="sidebar side-column" aria-label={rodaId ? "Salas e você" : "Início e você"}>
      {rodaId ? <Sidebar key={rodaId} rodaId={rodaId} /> : <HomeSidebar />}
      <VoicePanel />
      <UserPanel />
    </aside>
  );
}
