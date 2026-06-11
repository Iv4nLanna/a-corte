export type Color = 'white' | 'black';
export type PieceKind = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
export type Trait = 'fiel' | 'ambicioso' | 'invejoso' | 'covarde';

/** Square index 0..63: 0 = a1, 7 = h1, 56 = a8, 63 = h8 */
export type Square = number;

export type LoyaltyState = 'fiel' | 'inquieta' | 'traidora';

export interface Piece {
  id: number;
  kind: PieceKind;
  color: Color;
  square: Square;
  /** 0..100; kings have no loyalty (always 100, immutable) */
  loyalty: number;
  trait: Trait | null; // king has no trait
  name: string;
  title: string;
  /** id of the enemy piece this one swore vendetta against */
  vendettaTarget: number | null;
  /** fullmove number when this piece last moved (for idleness) */
  lastMovedTurn: number;
  /** marked at start of owner's turn when loyalty < 20; betrays at start of next owner turn */
  doomed: boolean;
  alive: boolean;
  hasMoved: boolean;
}

export interface CastlingRights {
  whiteKing: boolean;
  whiteQueen: boolean;
  blackKing: boolean;
  blackQueen: boolean;
}

export interface GameState {
  pieces: Piece[];
  /** board[square] = piece id or -1 */
  board: Int16Array;
  turn: Color;
  /** increments after black moves */
  fullmove: number;
  /** per-color turn counter (number of turns that color has started) */
  turnCount: { white: number; black: number };
  castling: CastlingRights;
  enPassant: Square | -1;
  /** turns remaining until bribe available again, per color */
  bribeCooldown: { white: number; black: number };
  result: GameResult | null;
  seed: number;
}

export type GameResult =
  | { type: 'checkmate'; winner: Color }
  | { type: 'stalemate' };

export type Action =
  | { type: 'move'; from: Square; to: Square }
  | { type: 'court'; pieceId: number } // Agradar: +15 own piece
  | { type: 'bribe'; pieceId: number }; // Subornar: -10 enemy piece

export type GameEvent =
  | { type: 'moved'; pieceId: number; from: Square; to: Square; castle?: 'king' | 'queen' }
  | { type: 'captured'; pieceId: number; byId: number; at: Square }
  | { type: 'promoted'; pieceId: number; at: Square }
  | { type: 'loyaltyChanged'; pieceId: number; delta: number; value: number; reason: LoyaltyReason }
  | { type: 'vendettaSworn'; pieceId: number; targetId: number }
  | { type: 'vendettaFulfilled'; pieceId: number; targetId: number }
  | { type: 'betrayalWarning'; pieceId: number }
  | { type: 'betrayal'; pieceId: number; newColor: Color }
  | { type: 'courted'; pieceId: number }
  | { type: 'bribed'; pieceId: number; byColor: Color }
  | { type: 'check'; color: Color }
  | { type: 'gameOver'; result: GameResult };

export type LoyaltyReason =
  | 'glory' // captured an enemy: +20
  | 'vendetta' // captured vendetta target: +20 extra
  | 'friendFell' // adjacent ally captured: -10
  | 'abandoned' // ended turn attacked & undefended: -5
  | 'forgotten' // 5 turns without moving: -5
  | 'envy' // invejoso: ally captured something: -10
  | 'fear' // covarde: threatened at start of turn: -5
  | 'favor' // ambicioso adjacent to king: +5
  | 'overlooked' // ambicioso: an ally was promoted: -5
  | 'courted' // Agradar: +15
  | 'bribed'; // Subornar: -10

export const file = (sq: Square) => sq % 8;
export const rank = (sq: Square) => Math.floor(sq / 8);
export const sq = (f: number, r: number): Square => r * 8 + f;
export const sqName = (s: Square) => 'abcdefgh'[file(s)] + (rank(s) + 1);

export function loyaltyStateOf(p: Piece): LoyaltyState {
  if (p.kind === 'king') return 'fiel';
  if (p.loyalty < 20) return 'traidora';
  if (p.loyalty < 40) return 'inquieta';
  return 'fiel';
}
