import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import type { LinkPreview } from "@resenha/shared";
import { api } from "../lib/api.ts";

// Cada link é consultado uma vez por sessão. Se falhar (sem rede, limite de pedidos), tenta de novo depois.
const cache = new Map<string, Promise<LinkPreview | null>>();
// O que já chegou fica à mão: reabrir a conversa desenha o cartão de primeira, sem ele surgir um instante depois.
const loaded = new Map<string, LinkPreview | null>();
// Altura de cada imagem já desenhada: ao reabrir, o espaço dela já vem reservado e a conversa não cresce.
const imageHeights = new Map<string, number>();

function previewOf(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = api
      .linkPreview(url)
      .then((r) => {
        loaded.set(url, r.preview);
        return r.preview;
      })
      .catch(() => {
        cache.delete(url);
        return null;
      });
    cache.set(url, p);
  }
  return p;
}

/** Prévia de um link embaixo da mensagem, como no Discord. Vídeo do YouTube toca aqui mesmo. */
export function LinkPreviewCard({ url }: { url: string }) {
  const [preview, setPreview] = useState<LinkPreview | null | undefined>(() => loaded.get(url));
  const [playing, setPlaying] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void previewOf(url).then((p) => live && setPreview(p));
    return () => {
      live = false;
    };
  }, [url]);

  if (!preview) return null;
  const image = imageFailed ? null : preview.image;
  const title = preview.title && (
    <a className="link-card-title" href={url} target="_blank" rel="noreferrer noopener">
      {preview.title}
    </a>
  );

  if (preview.youtubeId) {
    return (
      <div className="link-card">
        <span className="link-card-site">YouTube</span>
        {title}
        {playing ? (
          <iframe
            className="link-card-player"
            src={`https://www.youtube-nocookie.com/embed/${preview.youtubeId}?autoplay=1`}
            title={preview.title ?? "Vídeo do YouTube"}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <button type="button" className="link-card-video" onClick={() => setPlaying(true)} aria-label={`Assistir ${preview.title ?? "o vídeo"} aqui`}>
            {image && <PreviewImage src={image} onError={() => setImageFailed(true)} />}
            <span className="link-card-play" aria-hidden="true">
              <Play size={22} fill="currentColor" />
            </span>
          </button>
        )}
      </div>
    );
  }

  // link direto para uma imagem: só a imagem
  if (!preview.title && !preview.description) {
    return image ? (
      <a className="link-card-only-image" href={url} target="_blank" rel="noreferrer noopener">
        <PreviewImage src={image} onError={() => setImageFailed(true)} />
      </a>
    ) : null;
  }

  return (
    <div className="link-card">
      {preview.siteName && <span className="link-card-site">{preview.siteName}</span>}
      {title}
      {preview.description && <p className="link-card-desc">{preview.description}</p>}
      {image && (
        <a className="link-card-image" href={url} target="_blank" rel="noreferrer noopener" tabIndex={-1}>
          <PreviewImage src={image} onError={() => setImageFailed(true)} />
        </a>
      )}
    </div>
  );
}

/** Imagem do cartão: anota a altura ao carregar para, da próxima vez, nascer já ocupando o espaço dela. */
function PreviewImage({ src, onError }: { src: string; onError(): void }) {
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      style={{ minHeight: imageHeights.get(src) }}
      onLoad={(e) => {
        if (e.currentTarget.offsetHeight) imageHeights.set(src, e.currentTarget.offsetHeight);
      }}
      onError={onError}
    />
  );
}
