import type { Color, GameState, Piece, Square } from './types';
import { file, rank, sq } from './types';

export interface Move {
  from: Square;
  to: Square;
  /** id of captured piece, if any (may sit on a different square for en passant) */
  captured: number;
  promotion: boolean;
  castle: 'king' | 'queen' | null;
  enPassant: boolean;
}

const KNIGHT_DELTAS = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING_DELTAS = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

export function pieceAt(state: GameState, s: Square): Piece | null {
  const id = state.board[s];
  return id >= 0 ? state.pieces[id] : null;
}

function slideTargets(state: GameState, p: Piece, dirs: number[][], out: Square[]) {
  const f0 = file(p.square);
  const r0 = rank(p.square);
  for (const [df, dr] of dirs) {
    let f = f0 + df;
    let r = r0 + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const t = sq(f, r);
      const occ = state.board[t];
      if (occ < 0) {
        out.push(t);
      } else {
        if (state.pieces[occ].color !== p.color) out.push(t);
        break;
      }
      f += df;
      r += dr;
    }
  }
}

function stepTargets(state: GameState, p: Piece, deltas: number[][], out: Square[]) {
  const f0 = file(p.square);
  const r0 = rank(p.square);
  for (const [df, dr] of deltas) {
    const f = f0 + df;
    const r = r0 + dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    const t = sq(f, r);
    const occ = state.board[t];
    if (occ < 0 || state.pieces[occ].color !== p.color) out.push(t);
  }
}

/** Is `square` attacked by any piece of `byColor`? */
export function isAttacked(state: GameState, square: Square, byColor: Color): boolean {
  const f0 = file(square);
  const r0 = rank(square);
  // Knights
  for (const [df, dr] of KNIGHT_DELTAS) {
    const f = f0 + df, r = r0 + dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    const p = pieceAt(state, sq(f, r));
    if (p && p.color === byColor && p.kind === 'knight') return true;
  }
  // Kings
  for (const [df, dr] of KING_DELTAS) {
    const f = f0 + df, r = r0 + dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    const p = pieceAt(state, sq(f, r));
    if (p && p.color === byColor && p.kind === 'king') return true;
  }
  // Pawns (a pawn of byColor attacks `square` if it sits one diagonal step "behind" it)
  const pawnDir = byColor === 'white' ? 1 : -1;
  for (const df of [-1, 1]) {
    const f = f0 + df, r = r0 - pawnDir;
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    const p = pieceAt(state, sq(f, r));
    if (p && p.color === byColor && p.kind === 'pawn') return true;
  }
  // Sliders
  for (const [df, dr] of BISHOP_DIRS) {
    let f = f0 + df, r = r0 + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const p = pieceAt(state, sq(f, r));
      if (p) {
        if (p.color === byColor && (p.kind === 'bishop' || p.kind === 'queen')) return true;
        break;
      }
      f += df; r += dr;
    }
  }
  for (const [df, dr] of ROOK_DIRS) {
    let f = f0 + df, r = r0 + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const p = pieceAt(state, sq(f, r));
      if (p) {
        if (p.color === byColor && (p.kind === 'rook' || p.kind === 'queen')) return true;
        break;
      }
      f += df; r += dr;
    }
  }
  return false;
}

export function kingOf(state: GameState, color: Color): Piece {
  const k = state.pieces.find((p) => p.alive && p.color === color && p.kind === 'king');
  if (!k) throw new Error(`no king for ${color}`);
  return k;
}

export function inCheck(state: GameState, color: Color): boolean {
  return isAttacked(state, kingOf(state, color).square, other(color));
}

/** Pseudo-legal moves for one piece (no king-safety filtering). */
export function pseudoMoves(state: GameState, p: Piece): Move[] {
  const out: Move[] = [];
  const targets: Square[] = [];
  const mk = (to: Square, extra?: Partial<Move>): Move => ({
    from: p.square,
    to,
    captured: state.board[to],
    promotion: false,
    castle: null,
    enPassant: false,
    ...extra,
  });

  switch (p.kind) {
    case 'knight':
      stepTargets(state, p, KNIGHT_DELTAS, targets);
      for (const t of targets) out.push(mk(t));
      break;
    case 'bishop':
      slideTargets(state, p, BISHOP_DIRS, targets);
      for (const t of targets) out.push(mk(t));
      break;
    case 'rook':
      slideTargets(state, p, ROOK_DIRS, targets);
      for (const t of targets) out.push(mk(t));
      break;
    case 'queen':
      slideTargets(state, p, [...BISHOP_DIRS, ...ROOK_DIRS], targets);
      for (const t of targets) out.push(mk(t));
      break;
    case 'king': {
      stepTargets(state, p, KING_DELTAS, targets);
      for (const t of targets) out.push(mk(t));
      // Castling
      const home = p.color === 'white' ? 0 : 7;
      if (p.square === sq(4, home) && !inCheck(state, p.color)) {
        const enemy = other(p.color);
        const rights = state.castling;
        const kingside = p.color === 'white' ? rights.whiteKing : rights.blackKing;
        const queenside = p.color === 'white' ? rights.whiteQueen : rights.blackQueen;
        if (
          kingside &&
          state.board[sq(5, home)] < 0 && state.board[sq(6, home)] < 0 &&
          !isAttacked(state, sq(5, home), enemy) && !isAttacked(state, sq(6, home), enemy)
        ) {
          out.push(mk(sq(6, home), { castle: 'king', captured: -1 }));
        }
        if (
          queenside &&
          state.board[sq(3, home)] < 0 && state.board[sq(2, home)] < 0 && state.board[sq(1, home)] < 0 &&
          !isAttacked(state, sq(3, home), enemy) && !isAttacked(state, sq(2, home), enemy)
        ) {
          out.push(mk(sq(2, home), { castle: 'queen', captured: -1 }));
        }
      }
      break;
    }
    case 'pawn': {
      const dir = p.color === 'white' ? 1 : -1;
      const startRank = p.color === 'white' ? 1 : 6;
      const promoRank = p.color === 'white' ? 7 : 0;
      const f0 = file(p.square);
      const r0 = rank(p.square);
      const oneUp = r0 + dir;
      if (oneUp >= 0 && oneUp <= 7) {
        const t = sq(f0, oneUp);
        if (state.board[t] < 0) {
          out.push(mk(t, { captured: -1, promotion: oneUp === promoRank }));
          if (r0 === startRank) {
            const t2 = sq(f0, r0 + 2 * dir);
            if (state.board[t2] < 0) out.push(mk(t2, { captured: -1 }));
          }
        }
        for (const df of [-1, 1]) {
          const f = f0 + df;
          if (f < 0 || f > 7) continue;
          const t = sq(f, oneUp);
          const occ = state.board[t];
          if (occ >= 0 && state.pieces[occ].color !== p.color) {
            out.push(mk(t, { promotion: oneUp === promoRank }));
          } else if (t === state.enPassant) {
            const victimSq = sq(f, r0);
            out.push(mk(t, { captured: state.board[victimSq], enPassant: true }));
          }
        }
      }
      break;
    }
  }
  return out;
}

/** Apply only the board-mechanical part of a move (no loyalty). Mutates state. */
export function applyMoveMechanics(state: GameState, move: Move): void {
  const p = pieceAt(state, move.from)!;
  // Capture
  if (move.captured >= 0) {
    const victim = state.pieces[move.captured];
    victim.alive = false;
    state.board[victim.square] = -1;
    victim.square = -1 as Square;
  }
  // Move piece
  state.board[move.from] = -1;
  state.board[move.to] = p.id;
  p.square = move.to;
  p.hasMoved = true;
  // Castling rook hop
  if (move.castle) {
    const home = p.color === 'white' ? 0 : 7;
    const rookFrom = move.castle === 'king' ? sq(7, home) : sq(0, home);
    const rookTo = move.castle === 'king' ? sq(5, home) : sq(3, home);
    const rook = pieceAt(state, rookFrom)!;
    state.board[rookFrom] = -1;
    state.board[rookTo] = rook.id;
    rook.square = rookTo;
    rook.hasMoved = true;
  }
  // Promotion (auto-queen)
  if (move.promotion) p.kind = 'queen';

  // Castling rights bookkeeping
  const c = state.castling;
  if (p.kind === 'king' || move.castle) {
    if (p.color === 'white') { c.whiteKing = false; c.whiteQueen = false; }
    else { c.blackKing = false; c.blackQueen = false; }
  }
  for (const s of [move.from, move.to]) {
    if (s === sq(0, 0)) c.whiteQueen = false;
    if (s === sq(7, 0)) c.whiteKing = false;
    if (s === sq(0, 7)) c.blackQueen = false;
    if (s === sq(7, 7)) c.blackKing = false;
  }
  // En passant target
  state.enPassant = -1;
  if (p.kind === 'pawn' && Math.abs(rank(move.to) - rank(move.from)) === 2) {
    state.enPassant = sq(file(move.from), (rank(move.from) + rank(move.to)) / 2);
  }
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    pieces: state.pieces.map((p) => ({ ...p })),
    board: new Int16Array(state.board),
    castling: { ...state.castling },
    turnCount: { ...state.turnCount },
    bribeCooldown: { ...state.bribeCooldown },
  };
}

/** Legal chess moves for a piece: pseudo-legal minus self-check. Ignores loyalty. */
export function legalChessMoves(state: GameState, p: Piece): Move[] {
  return pseudoMoves(state, p).filter((m) => {
    const next = cloneState(state);
    applyMoveMechanics(next, m);
    return !inCheck(next, p.color);
  });
}

export function allLegalChessMoves(state: GameState, color: Color): Move[] {
  const out: Move[] = [];
  for (const p of state.pieces) {
    if (p.alive && p.color === color) out.push(...legalChessMoves(state, p));
  }
  return out;
}
