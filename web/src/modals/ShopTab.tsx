import { createElement, useEffect, useState, type CSSProperties } from "react";
import { Coins } from "lucide-react";
import {
  BUNDLE_DISCOUNT,
  bundlePrice,
  COINS,
  dailyCoins,
  SHOP_BUNDLES,
  SHOP_ITEMS,
  shopItem,
  type ShopBundle,
  type ShopItem,
  type ShopSlot,
} from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { CARD_SCENES } from "../components/cards/index.ts";
import { Nick } from "../components/Nick.tsx";
import { api } from "../lib/api.ts";
import { useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";

export const SECTIONS: { slot: ShopSlot; title: string; hint: string }[] = [
  { slot: "deco", title: "Decoração do avatar", hint: "Uma aura animada em volta da sua foto, em todo lugar." },
  { slot: "nickFx", title: "Efeito no nick", hint: "Seu nome se mexe e brilha nas mensagens e nas listas." },
  { slot: "cardFx", title: "Efeito no cartão", hint: "Um cenário animado no seu cartão de perfil." },
];

const OFF = `${Math.round(BUNDLE_DISCOUNT * 100)}%`;

/** Cena animada do cartão (as novas) ou o efeito antigo só de CSS, pelo data-card-fx. */
function CardScene({ id }: { id: string }) {
  const scene = CARD_SCENES[id];
  return scene ? createElement(scene) : null;
}

/** Loja: moedas ganhas por aparecer, por ficar em call, por mensagem e por convite viram extras animados do perfil. */
export function ShopTab() {
  const me = useApp((s) => s.me);
  const wallet = useApp((s) => s.wallet);
  const [busy, setBusy] = useState<string | null>(null);
  // abriu a Loja: some o "Novo" das moedas e da aba (volta quando entrar item novo no catálogo)
  useEffect(() => useSettings.getState().set({ shopSeen: SHOP_ITEMS.length }), []);
  if (!me) return null;

  async function buy(item: ShopItem) {
    setBusy(item.id);
    try {
      useApp.getState().setWallet((await api.buyItem(item.id)).wallet);
      toast.info(`${item.name} é seu! Já pode usar.`);
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(null);
    }
  }

  async function buyBundle(bundle: ShopBundle) {
    setBusy(bundle.id);
    try {
      useApp.getState().setWallet((await api.buyBundle(bundle.id)).wallet);
      toast.info(`${bundle.name} é seu! Escolha as peças abaixo para usar.`);
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(null);
    }
  }

  async function wear(item: ShopItem, on: boolean) {
    if (!me) return;
    setBusy(item.id);
    try {
      useApp.getState().setMe((await api.updateMe({ look: { ...me.look, [item.slot]: on ? item.id : null } })).me);
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="form shop">
      <div className="shop-balance">
        <Coins size={22} aria-hidden="true" />
        <strong>{wallet.coins}</strong>
        <span>{wallet.coins === 1 ? "moeda" : "moedas"}</span>
      </div>
      <ul className="small-note muted">
        <li>
          +{COINS.daily} por dia ao entrar, e +{COINS.perStreakDay} a mais a cada dia seguido (até{" "}
          {dailyCoins(COINS.streakMaxDays)} por dia)
        </li>
        <li>
          +{COINS.perVoiceMinute} por minuto em call com mais alguém (até {COINS.voiceDailyMax} por dia)
        </li>
        <li>
          +{COINS.perMessage} por mensagem enviada (até {COINS.messageDailyMax} por dia)
        </li>
        <li>+{COINS.invite} quando alguém cria conta pelo seu convite</li>
      </ul>
      <p className="small-note muted">Molduras, degradê, fontes e capa continuam grátis no Perfil.</p>

      <fieldset className="field">
        <legend>Conjuntos</legend>
        <small>
          Aura, nick e cartão do mesmo tema saem {OFF} mais baratos juntos. Já tem uma peça? O desconto vale para o que falta.
        </small>
        <ul className="shop-bundles">
          {SHOP_BUNDLES.map((bundle) => {
            const { missing, full, price } = bundlePrice(bundle, wallet.items);
            const complete = missing.length === 0;
            const partial = !complete && missing.length < bundle.items.length;
            // prévia com todas as peças do conjunto vestidas de uma vez
            const look = { ...me.look };
            for (const id of bundle.items) {
              const item = shopItem(id);
              if (item) look[item.slot] = item.id;
            }
            const preview = { ...me, look };
            return (
              <li key={bundle.id} className="shop-bundle" data-complete={complete || undefined}>
                <span
                  className="shop-bundle-preview"
                  data-card-fx={look.cardFx ?? undefined}
                  style={{ "--pa": "var(--accent)" } as CSSProperties}
                  aria-hidden="true"
                >
                  {look.cardFx && <CardScene id={look.cardFx} />}
                  <Avatar user={preview} size={48} />
                  <Nick user={preview} />
                </span>
                <span className="shop-bundle-row">
                  <span className="shop-name">{bundle.name}</span>
                  {!complete && <span className="shop-off">−{OFF}</span>}
                </span>
                <span className="shop-bundle-row">
                  {complete ? (
                    <span className="small-note muted">Você tem todas as peças</span>
                  ) : (
                    <>
                      <span className="shop-bundle-price">
                        <s>{full}</s>
                        <strong>{price}</strong>
                        <span className="muted">{partial ? "pelo que falta" : "moedas"}</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-small btn-primary"
                        disabled={busy !== null || wallet.coins < price}
                        onClick={() => void buyBundle(bundle)}
                        aria-label={`${partial ? "Completar" : "Comprar"} ${bundle.name} por ${price} moedas`}
                      >
                        <Coins size={14} aria-hidden="true" /> {partial ? "Completar" : "Comprar"}
                      </button>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {SECTIONS.map((section) => (
        <fieldset key={section.slot} className="field">
          <legend>{section.title}</legend>
          <small>{section.hint}</small>
          <ul className="shop-grid">
            {SHOP_ITEMS.filter((i) => i.slot === section.slot).map((item) => {
              const owned = wallet.items.includes(item.id);
              const worn = me.look[item.slot] === item.id;
              const preview = { ...me, look: { ...me.look, [item.slot]: item.id } };
              return (
                <li key={item.id} className="shop-item" data-worn={worn || undefined}>
                  <span className="shop-preview" aria-hidden="true">
                    {item.slot === "deco" && <Avatar user={preview} size={52} />}
                    {item.slot === "nickFx" && <Nick user={preview} />}
                    {item.slot === "cardFx" && (
                      <span className="shop-card-swatch" data-card-fx={item.id} style={{ "--pa": "var(--accent)" } as CSSProperties}>
                        <CardScene id={item.id} />
                      </span>
                    )}
                  </span>
                  <span className="shop-name">{item.name}</span>
                  {!owned ? (
                    <button
                      type="button"
                      className="btn btn-small btn-primary"
                      disabled={busy !== null || wallet.coins < item.price}
                      onClick={() => void buy(item)}
                      aria-label={`Comprar ${item.name} por ${item.price} moedas`}
                    >
                      <Coins size={14} aria-hidden="true" /> {item.price}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`btn btn-small ${worn ? "btn-ghost" : "btn-outline"}`}
                      disabled={busy !== null}
                      onClick={() => void wear(item, !worn)}
                    >
                      {worn ? "Tirar" : "Usar"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}
