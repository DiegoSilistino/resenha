import type { ComponentType } from "react";
import CardAurora from "./CardAurora.tsx";
import CardBorboletas from "./CardBorboletas.tsx";
import CardGeada from "./CardGeada.tsx";
import CardHolograma from "./CardHolograma.tsx";
import CardMagma from "./CardMagma.tsx";
import CardSakura from "./CardSakura.tsx";

/** Cenas de cartão da loja (slot "cardFx"), pelo id do item. Efeitos antigos, só em CSS, não estão aqui. */
export const CARD_SCENES: Record<string, ComponentType> = {
  "cena-sakura": CardSakura,
  "cena-magma": CardMagma,
  "cena-geada": CardGeada,
  "cena-holograma": CardHolograma,
  "cena-aurora": CardAurora,
  "cena-borboletas": CardBorboletas,
};
