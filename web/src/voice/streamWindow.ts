/**
 * Tela de alguém numa janela própria. Só no app do Windows: ele deixa o site abrir as janelas
 * "resenha-tela:*" (veja desktop/main.cjs). A janela é do próprio site (about:blank): o <video> é
 * posto daqui, e ela fecha sozinha quando a tela some (parou de transmitir, de assistir ou saiu da chamada).
 */
import type { ElementInfo, RemoteVideoTrack } from "livekit-client";
import { useVoice } from "./state.ts";

/** Janelas abertas, por quem transmite. */
const open = new Map<string, Window>();

export function popOutScreen(id: string, track: RemoteVideoTrack, title: string): void {
  const existing = open.get(id);
  if (existing && !existing.closed) return existing.focus();
  const w = window.open("", `resenha-tela:${id}`, "popup,width=1280,height=720");
  if (!w) return;
  const doc = w.document;
  doc.title = title;
  doc.body.style.cssText = "margin:0;background:#000;overflow:hidden";
  const video = doc.createElement("video");
  video.style.cssText = "display:block;width:100vw;height:100vh;object-fit:contain";
  video.muted = true; // o som da tela continua na chamada, com o volume escolhido lá
  video.title = "Duplo clique: tela cheia";
  video.ondblclick = () => void (doc.fullscreenElement ? doc.exitFullscreen() : video.requestFullscreen()).catch(() => undefined);
  doc.body.append(video);

  // O LiveKit só manda o vídeo enquanto um <video> dele está à vista, e mede isso na janela principal.
  // Esta conta como "imagem na imagem": segue chegando com a principal minimizada ou noutra sala,
  // e o tamanho dela escolhe a qualidade.
  const resize = () => info.handleResize?.();
  const info: ElementInfo = {
    element: video,
    width: () => video.clientWidth,
    height: () => video.clientHeight,
    visible: true,
    pictureInPicture: true,
    visibilityChangedAt: 0,
    observe: () => w.addEventListener("resize", resize),
    stopObserving: () => w.removeEventListener("resize", resize),
  };
  track.observeElementInfo(info);
  track.attach(video); // o detach do mesmo <video> também para o info
  open.set(id, w);
  w.addEventListener("pagehide", () => {
    track.detach(video);
    open.delete(id);
  });
}

useVoice.subscribe((s) => {
  for (const [id, w] of open) if (!s.watching[id]) w.close();
});
// a principal recarregou (ex.: "Atualizar"): o vídeo daqui morre junto, a janela também
window.addEventListener("pagehide", () => open.forEach((w) => w.close()));
