import type { ComponentType } from "react";
import AuraAurora from "./AuraAurora.tsx";
import AuraBorboletas from "./AuraBorboletas.tsx";
import AuraFliperama from "./AuraFliperama.tsx";
import AuraGeada from "./AuraGeada.tsx";
import AuraHolograma from "./AuraHolograma.tsx";
import AuraMagma from "./AuraMagma.tsx";
import AuraOnda from "./AuraOnda.tsx";
import AuraSakura from "./AuraSakura.tsx";

/** Auras da loja (slot "deco"), pelo id do item no catálogo. Decorações antigas, só em CSS, não estão aqui. */
export const AURAS: Record<string, ComponentType> = {
  sakura: AuraSakura,
  geada: AuraGeada,
  magma: AuraMagma,
  "aurora-boreal": AuraAurora,
  onda: AuraOnda,
  holograma: AuraHolograma,
  borboletas: AuraBorboletas,
  fliperama: AuraFliperama,
};
