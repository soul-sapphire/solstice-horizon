import type { ElementType, ReactionType } from '../core/Types';

export interface ReactionOutcome {
  finalDamage: number;
  reaction: ReactionType | null;
  bonusDamage: number;
  nextAura: ElementType | null;
  swirledElement: ElementType | null;
  primaryElement: ElementType | null;
  secondaryElement: ElementType | null;
}

export const REACTION_COLORS: Record<ReactionType, string> = {
  Vaporize: '#ffad5c',
  'Electro-Charged': '#9b8aff',
  Overloaded: '#ff5286',
  Swirl: '#6effcb',
};

export function resolveElementalHit(
  currentAura: ElementType | null,
  incomingElement: ElementType | null,
  baseDamage: number,
): ReactionOutcome {
  if (!incomingElement) {
    return {
      finalDamage: Math.round(baseDamage),
      reaction: null,
      bonusDamage: 0,
      nextAura: currentAura,
      swirledElement: null,
      primaryElement: null,
      secondaryElement: null,
    };
  }

  if (!currentAura) {
    return {
      finalDamage: Math.round(baseDamage),
      reaction: null,
      bonusDamage: 0,
      nextAura: incomingElement,
      swirledElement: null,
      primaryElement: null,
      secondaryElement: null,
    };
  }

  if (currentAura === incomingElement) {
    return {
      finalDamage: Math.round(baseDamage),
      reaction: null,
      bonusDamage: 0,
      nextAura: incomingElement,
      swirledElement: null,
      primaryElement: null,
      secondaryElement: null,
    };
  }

  const pair = new Set<ElementType>([currentAura, incomingElement]);

  // Vaporize: Pyro + Hydro
  if (pair.has('pyro') && pair.has('hydro')) {
    const multiplier = incomingElement === 'pyro' ? 1.85 : 1.55;
    const total = Math.round(baseDamage * multiplier);
    return {
      finalDamage: total,
      reaction: 'Vaporize',
      bonusDamage: Math.max(20, total - Math.round(baseDamage)),
      nextAura: null,
      swirledElement: null,
      primaryElement: currentAura,
      secondaryElement: incomingElement,
    };
  }

  // Electro-Charged: Hydro + Electro
  if (pair.has('hydro') && pair.has('electro')) {
    const bonus = Math.round(baseDamage * 0.55 + 65);
    return {
      finalDamage: Math.round(baseDamage),
      reaction: 'Electro-Charged',
      bonusDamage: bonus,
      nextAura: 'electro',
      swirledElement: null,
      primaryElement: currentAura,
      secondaryElement: incomingElement,
    };
  }

  // Overloaded: Pyro + Electro
  if (pair.has('pyro') && pair.has('electro')) {
    const bonus = Math.round(baseDamage * 0.85 + 110);
    return {
      finalDamage: Math.round(baseDamage),
      reaction: 'Overloaded',
      bonusDamage: bonus,
      nextAura: null,
      swirledElement: null,
      primaryElement: currentAura,
      secondaryElement: incomingElement,
    };
  }

  // Swirl: Anemo + (Pyro | Hydro | Electro)
  if (pair.has('anemo')) {
    const swirled = currentAura === 'anemo' ? incomingElement : currentAura;
    const bonus = Math.round(baseDamage * 0.65 + 75);
    return {
      finalDamage: Math.round(baseDamage),
      reaction: 'Swirl',
      bonusDamage: bonus,
      nextAura: null,
      swirledElement: swirled,
      primaryElement: currentAura,
      secondaryElement: incomingElement,
    };
  }

  return {
    finalDamage: Math.round(baseDamage),
    reaction: null,
    bonusDamage: 0,
    nextAura: incomingElement,
    swirledElement: null,
    primaryElement: null,
    secondaryElement: null,
  };
}
