import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { LIMITS, type Roda } from "@resenha/shared";
import { api } from "../lib/api.ts";
import { toast } from "../state/toasts.ts";

/** "Gato Feliz.png" -> "gato_feliz": o nome sugerido quando a pessoa não digita um. */
export function emojiNameFromFile(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

/** Ajustes da roda > Emojis: quem cuida das salas põe e tira os emojis próprios (`:caramelo:`). */
export function EmojisTab({ roda }: { roda: Roda }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const full = roda.emojis.length >= LIMITS.rodaEmojisMax;

  async function add(image: File) {
    setBusy(true);
    try {
      await api.addRodaEmoji(roda.id, name.trim() || emojiNameFromFile(image.name), image);
      setName("");
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string, emojiName: string) {
    if (!confirm(`Tirar o :${emojiName}: da roda? Nas mensagens antigas ele vira texto.`)) return;
    try {
      await api.removeRodaEmoji(roda.id, id);
    } catch (err) {
      toast.fromError(err);
    }
  }

  return (
    <div className="form">
      <p className="muted small-note">
        Use nas salas desta roda escrevendo <code>:nome:</code> ou pelo botão de emoji da caixa de mensagem. Imagem ou GIF de até{" "}
        {LIMITS.rodaEmojiMaxBytes / 1024} KB; quadrada fica melhor. {roda.emojis.length} de {LIMITS.rodaEmojisMax}.
      </p>
      <div className="roda-emoji-add">
        <label className="field">
          <span>Nome</span>
          <input value={name} maxLength={32} placeholder="caramelo (vazio: nome do arquivo)" onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="button" className="btn btn-primary" disabled={busy || full} onClick={() => file.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" /> {busy ? "Enviando…" : "Escolher imagem"}
        </button>
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => {
            const image = e.target.files?.[0];
            e.target.value = "";
            if (image) void add(image);
          }}
        />
      </div>
      {roda.emojis.length > 0 && (
        <ul className="roda-emoji-list">
          {roda.emojis.map((e) => (
            <li key={e.id}>
              <img src={e.url} alt="" className="roda-emoji-preview" />
              <code>:{e.name}:</code>
              <button type="button" className="icon-btn" data-danger onClick={() => void remove(e.id, e.name)} aria-label={`Tirar :${e.name}:`}>
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
