import type { PieceKind, Trait, Color } from './types';
import { pick } from './rng';

const MALE = [
  'Aldric', 'Godric', 'Roderic', 'Baldwin', 'Tristão', 'Gawain', 'Edmar',
  'Leoric', 'Cedric', 'Osric', 'Branimir', 'Duarte', 'Heitor', 'Lourenço',
  'Vasco', 'Nuno', 'Garcia', 'Ramiro', 'Sancho', 'Teobaldo', 'Ulrico',
  'Valdemar', 'Gustavo', 'Bertrando', 'Conrado', 'Anselmo',
];

const FEMALE = [
  'Yseult', 'Mathilde', 'Élide', 'Brunilda', 'Constança', 'Berengária',
  'Urraca', 'Teresa', 'Mafalda', 'Sancha', 'Aldonça', 'Beatriz',
];

const ORIGINS = [
  'de Borgonha', 'de Aragão', 'de Coimbra', 'da Marca Norte', 'de Antióquia',
  'do Vale Sombrio', 'de Castela', 'da Torre Cinzenta', 'de Avis',
  'do Monte Frio', 'das Astúrias', 'de Provença', 'do Bosque Velho',
  'da Fronteira', 'de Leão', 'do Pântano',
];

const TRAIT_EPITHETS: Record<Trait, string[]> = {
  fiel: ['o Constante', 'a Rocha', 'o Devoto', 'o Inabalável'],
  ambicioso: ['o Faminto', 'o Escalador', 'o Sedento', 'o Pretendente'],
  invejoso: ['o Amargo', 'o Olho-Torto', 'o Ressentido', 'o Sombrio'],
  covarde: ['o Cauteloso', 'o Pálido', 'o Trêmulo', 'o Esquivo'],
};

const KIND_TITLES: Record<PieceKind, string> = {
  pawn: 'Soldado',
  knight: 'Sir',
  bishop: 'Frei',
  rook: 'Castelão',
  queen: 'Rainha',
  king: 'Rei',
};

export interface Identity {
  name: string;
  title: string;
}

export function generateIdentity(
  rng: () => number,
  kind: PieceKind,
  _color: Color,
  trait: Trait | null,
): Identity {
  if (kind === 'king') {
    const name = pick(rng, MALE);
    return { name, title: `Rei ${name} ${pick(rng, ORIGINS)}` };
  }
  if (kind === 'queen') {
    const name = pick(rng, FEMALE);
    return { name, title: `Rainha ${name} ${pick(rng, ORIGINS)}` };
  }
  const name = rng() < 0.2 ? pick(rng, FEMALE) : pick(rng, MALE);
  const epithetPool = trait ? TRAIT_EPITHETS[trait] : null;
  // Half the pieces carry their trait as epithet, the rest carry an origin
  const suffix =
    epithetPool && rng() < 0.5 ? pick(rng, epithetPool) : pick(rng, ORIGINS);
  const feminine = FEMALE.includes(name);
  let suffixAdj = suffix;
  if (feminine && suffix.startsWith('o ')) suffixAdj = 'a ' + suffix.slice(2);
  return { name, title: `${KIND_TITLES[kind]} ${name}, ${suffixAdj}` };
}
