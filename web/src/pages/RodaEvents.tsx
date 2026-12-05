import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Hash, Trash2, Volume2 } from "lucide-react";
import { LIMITS, type Roda, type RodaEvent } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { Modal } from "../components/Modal.tsx";
import { api } from "../lib/api.ts";
import { displayNameOf, useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Hoje, 21:00", "Amanhã, 19:30", "sex., 12/12, 21:00"; depois do começo, "Acontecendo agora". */
export function eventWhen(startsAt: number, now = Date.now()): string {
  if (startsAt <= now) return "Acontecendo agora";
  const d = new Date(startsAt);
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date(now).toDateString()) return `Hoje, ${time}`;
  if (d.toDateString() === new Date(now + DAY_MS).toDateString()) return `Amanhã, ${time}`;
  return `${d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}, ${time}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Sugestão do formulário: a próxima hora cheia, no fuso de quem marca. */
function nextHour(): { date: string; time: string } {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:00` };
}

/** Eventos da roda ("sexta 21h, filme"), na página dela: quem escreve na roda marca; na hora, quem disse "Vou" é avisado. */
export function RodaEvents({ roda, canPlan, canManage }: { roda: Roda; canPlan: boolean; canManage: boolean }) {
  const [creating, setCreating] = useState(false);
  if (roda.events.length === 0 && !canPlan) return null;
  return (
    <section className="page-section" aria-labelledby="roda-events">
      <div className="section-head">
        <h2 id="roda-events" className="section-title">
          Eventos
        </h2>
        <span className="mono-label">{roda.events.length}</span>
        {canPlan && (
          <button type="button" className="btn btn-small btn-outline section-action" onClick={() => setCreating(true)}>
            + Marcar
          </button>
        )}
      </div>
      {roda.events.length > 0 ? (
        <ul className="event-list">
          {roda.events.map((e) => (
            <EventCard key={e.id} roda={roda} event={e} canManage={canManage} />
          ))}
        </ul>
      ) : (
        <p className="empty-card">Nenhum evento marcado. Que tal o filme de sexta ou a próxima ranked?</p>
      )}
      {creating && <NewEventModal roda={roda} onClose={() => setCreating(false)} />}
    </section>
  );
}

function EventCard({ roda, event, canManage }: { roda: Roda; event: RodaEvent; canManage: boolean }) {
  const meId = useApp((s) => (s.me ? s.me.id : null));
  const users = useApp((s) => s.users);
  const channel = useApp((s) => (event.channelId ? s.channels.find((c) => c.id === event.channelId) : undefined));
  const going = !!meId && event.goingIds.includes(meId);
  const live = event.startsAt <= Date.now();
  const who = event.goingIds.map((id) => displayNameOf(users, id)).join(", ");

  async function toggleGoing() {
    try {
      await api.setEventGoing(roda.id, event.id, !going);
    } catch (err) {
      toast.fromError(err);
    }
  }

  async function remove() {
    if (!confirm(`Desmarcar "${event.title}"? Quem disse que ia não vai mais receber o aviso.`)) return;
    try {
      await api.deleteEvent(roda.id, event.id);
    } catch (err) {
      toast.fromError(err);
    }
  }

  return (
    <li className="event-card" data-live={live || undefined}>
      <span className="event-when">{eventWhen(event.startsAt)}</span>
      <strong className="event-title">{event.title}</strong>
      {event.description && <p className="event-desc">{event.description}</p>}
      <div className="event-foot">
        {channel && (
          <Link to={`/c/${channel.id}`} className="event-room">
            {channel.kind === "voice" ? <Volume2 size={14} aria-hidden="true" /> : <Hash size={14} aria-hidden="true" />}
            {channel.name}
          </Link>
        )}
        <span className="event-going" title={who}>
          <span className="event-faces">
            {event.goingIds.slice(0, 5).map((id) => (
              <Avatar key={id} user={users[id]} size={22} plain />
            ))}
          </span>
          {event.goingIds.length} {event.goingIds.length === 1 ? "vai" : "vão"}
        </span>
        <button type="button" className={`btn btn-small ${going ? "btn-primary" : "btn-outline"}`} aria-pressed={going} onClick={() => void toggleGoing()}>
          {going ? "Vou ✓" : "Vou"}
        </button>
        {(event.createdBy === meId || canManage) && (
          <button type="button" className="icon-btn" data-danger onClick={() => void remove()} aria-label={`Desmarcar ${event.title}`} title="Desmarcar">
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </li>
  );
}

function NewEventModal({ roda, onClose }: { roda: Roda; onClose(): void }) {
  const allChannels = useApp((s) => s.channels);
  const rooms = allChannels.filter((c) => c.rodaId === roda.id);
  const [start] = useState(nextHour);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [channelId, setChannelId] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const startsAt = new Date(`${date}T${time}`).getTime(); // sem fuso no texto: vale o horário de quem marca
    if (Number.isNaN(startsAt)) return toast.error("Escolha o dia e a hora.");
    setBusy(true);
    try {
      await api.createEvent(roda.id, { title: title.trim(), description: description.trim(), startsAt, channelId: channelId || null });
      toast.info("Evento marcado. Na hora, quem disse “Vou” recebe o aviso.");
      onClose();
    } catch (err) {
      toast.fromError(err);
      setBusy(false);
    }
  }

  return (
    <Modal title="Marcar evento" onClose={onClose}>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>O quê</span>
          <input autoFocus required value={title} maxLength={LIMITS.eventTitleMax} placeholder="ex.: Filme de sexta" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="event-when-fields">
          <label className="field">
            <span>Dia</span>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Hora</span>
            <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Onde (opcional)</span>
          <select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
            <option value="">Sem sala</option>
            {rooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.kind === "voice" ? "🔊" : "#"} {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Detalhes (opcional)</span>
          <textarea rows={3} value={description} maxLength={LIMITS.eventDescriptionMax} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <button className="btn btn-primary" disabled={busy || !title.trim()}>
          Marcar
        </button>
      </form>
    </Modal>
  );
}
