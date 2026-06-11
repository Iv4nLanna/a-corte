import type {
  Action, Color, GameEvent, GameState, LoyaltyReason, Piece, PieceKind, Square, Trait,
} from './types';
import { file, rank, sq } from './types';
import {
  allLegalChessMoves, applyMoveMechanics, inCheck, isAttacked, legalChessMoves,
  other, pieceAt, type Move,
} from './chess';
import { createRng, pick } from './rng';
import { generateIdentity } from './names';

const TRAITS: Trait[] = ['fiel', 'ambicioso', 'invejoso', 'covarde'];

const BACK_RANK: PieceKind[] = [
  'rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook',
];

export function createGame(seed: number): GameState {
  const rng = createRng(seed);
  const pieces: Piece[] = [];
  const board = new Int16Array(64).fill(-1);

  const add = (kind: PieceKind, color: Color, square: Square) => {
    const trait = kind === 'king' ? null : pick(rng, TRAITS);
    const { name, title } = generateIdentity(rng, kind, color, trait);
    const p: Piece = {
      id: pieces.length, kind, color, square,
      loyalty: kind === 'king' ? 100 : 70,
      trait, name, title,
      vendettaTarget: null, lastMovedTurn: 0, doomed: false,
      alive: true, hasMoved: false,
    };
    pieces.push(p);
    board[square] = p.id;
  };

  for (let f = 0; f < 8; f++) add(BACK_RANK[f], 'white', sq(f, 0));
  for (let f = 0; f < 8; f++) add('pawn', 'white', sq(f, 1));
  for (let f = 0; f < 8; f++) add('pawn', 'black', sq(f, 6));
  for (let f = 0; f < 8; f++) add(BACK_RANK[f], 'black', sq(f, 7));

  const state: GameState = {
    pieces, board, turn: 'white', fullmove: 1,
    turnCount: { white: 0, black: 0 },
    castling: { whiteKing: true, whiteQueen: true, blackKing: true, blackQueen: true },
    enPassant: -1,
    bribeCooldown: { white: 0, black: 0 },
    result: null, seed,
  };
  // White's first turn starts immediately (no betrayals possible yet)
  state.turnCount.white = 1;
  return state;
}

function clampLoyalty(v: number): number {
  return Math.max(0, Math.min(100, v));
}

/** Apply a loyalty delta respecting the Fiel trait (halves losses, floor). */
function changeLoyalty(
  _state: GameState, events: GameEvent[], p: Piece, delta: number, reason: LoyaltyReason,
) {
  if (!p.alive || p.kind === 'king') return;
  let d = delta;
  if (d < 0 && p.trait === 'fiel') d = -Math.floor(-d / 2);
  if (d === 0) return;
  const before = p.loyalty;
  p.loyalty = clampLoyalty(p.loyalty + d);
  if (p.loyalty === before) return;
  if (p.loyalty >= 20) p.doomed = false; // rescued
  events.push({
    type: 'loyaltyChanged', pieceId: p.id, delta: p.loyalty - before, value: p.loyalty, reason,
  });
}

function neighborsOf(state: GameState, square: Square): Piece[] {
  const out: Piece[] = [];
  const f0 = file(square), r0 = rank(square);
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const f = f0 + df, r = r0 + dr;
      if (f < 0 || f > 7 || r < 0 || r > 7) continue;
      const p = pieceAt(state, sq(f, r));
      if (p) out.push(p);
    }
  }
  return out;
}

function isDefended(state: GameState, p: Piece): boolean {
  // A piece defends an ally if it would attack that square were the ally an enemy.
  // isAttacked by own color on own square works because attack patterns ignore the occupant.
  return isAttacked(state, p.square, p.color);
}

/**
 * Loyalty-legal moves: chess-legal minus squares an "inquieta" piece refuses.
 * Inquieta (loyalty 20-39) refuses to move onto squares attacked by the enemy.
 */
export function legalMoves(state: GameState, p: Piece): Move[] {
  const moves = legalChessMoves(state, p);
  if (p.kind === 'king' || p.loyalty >= 40) return moves;
  return moves.filter((m) => !isAttacked(state, m.to, other(p.color)));
}

/** Squares a piece refuses out of fear (for UI display). */
export function refusedMoves(state: GameState, p: Piece): Move[] {
  if (p.kind === 'king' || p.loyalty >= 40) return [];
  return legalChessMoves(state, p).filter((m) =>
    isAttacked(state, m.to, other(p.color)),
  );
}

export function canCourt(state: GameState, p: Piece): boolean {
  return p.alive && p.color === state.turn && p.kind !== 'king' &&
    state.result === null && !inCheck(state, state.turn);
}

export function canBribe(state: GameState, p: Piece): boolean {
  return p.alive && p.color !== state.turn && p.kind !== 'king' &&
    state.bribeCooldown[state.turn] === 0 &&
    state.result === null && !inCheck(state, state.turn);
}

function endOfTurn(state: GameState, events: GameEvent[]) {
  const mover = state.turn;
  // Abandoned: mover's pieces left attacked and undefended
  for (const p of state.pieces) {
    if (!p.alive || p.color !== mover || p.kind === 'king') continue;
    if (isAttacked(state, p.square, other(mover)) && !isDefended(state, p)) {
      changeLoyalty(state, events, p, -5, 'abandoned');
    }
  }
  // Forgotten: every 5 of the owner's turns without moving
  for (const p of state.pieces) {
    if (!p.alive || p.color !== mover || p.kind === 'king') continue;
    const idle = state.turnCount[mover] - p.lastMovedTurn;
    if (idle > 0 && idle % 5 === 0) changeLoyalty(state, events, p, -5, 'forgotten');
  }
}

function startOfTurn(state: GameState, events: GameEvent[]) {
  const color = state.turn;
  state.turnCount[color]++;
  if (state.bribeCooldown[color] > 0) state.bribeCooldown[color]--;

  // 1. Betrayals: pieces doomed on a previous turn and still disloyal flip now
  for (const p of state.pieces) {
    if (!p.alive || p.color !== color || p.kind === 'king') continue;
    if (p.doomed && p.loyalty < 20) {
      p.color = other(color);
      p.loyalty = 60;
      p.doomed = false;
      p.vendettaTarget = null;
      p.lastMovedTurn = state.turnCount[p.color];
      events.push({ type: 'betrayal', pieceId: p.id, newColor: p.color });
    }
  }

  // 2. Trait ticks for the player about to act
  for (const p of state.pieces) {
    if (!p.alive || p.color !== color || p.kind === 'king') continue;
    if (p.trait === 'covarde' && isAttacked(state, p.square, other(color))) {
      changeLoyalty(state, events, p, -5, 'fear');
    }
    if (p.trait === 'ambicioso') {
      const king = state.pieces.find((k) => k.alive && k.color === color && k.kind === 'king')!;
      const df = Math.abs(file(p.square) - file(king.square));
      const dr = Math.abs(rank(p.square) - rank(king.square));
      if (Math.max(df, dr) === 1) changeLoyalty(state, events, p, 5, 'favor');
    }
  }

  // 3. New dooms: warn pieces below 20 (they betray at the start of the NEXT owner turn,
  //    so the owner always gets one full turn to react)
  for (const p of state.pieces) {
    if (!p.alive || p.color !== color || p.kind === 'king') continue;
    if (p.loyalty < 20 && !p.doomed) {
      p.doomed = true;
      events.push({ type: 'betrayalWarning', pieceId: p.id });
    }
  }

  // 4. Game end: side to move has no legal moves
  const hasMoves = state.pieces.some(
    (p) => p.alive && p.color === color && legalMoves(state, p).length > 0,
  );
  if (!hasMoves) {
    // A court without fear left to give: fall back to chess-legal moves to define mate
    const anyChessMove = allLegalChessMoves(state, color).length > 0;
    const checked = inCheck(state, color);
    if (checked || !anyChessMove) {
      state.result = checked
        ? { type: 'checkmate', winner: other(color) }
        : { type: 'stalemate' };
      events.push({ type: 'gameOver', result: state.result });
      return;
    }
    // Pieces exist that COULD move but all refuse out of fear: treat as stalemate-like
    // only if courting is also impossible (court is always possible outside check), so no end.
  }
  if (inCheck(state, color)) events.push({ type: 'check', color });
}

function applyCaptureEffects(state: GameState, events: GameEvent[], capturer: Piece, victim: Piece, at: Square) {
  events.push({ type: 'captured', pieceId: victim.id, byId: capturer.id, at });

  // Glory for the capturer
  changeLoyalty(state, events, capturer, 20, 'glory');

  // Vendetta fulfilled
  if (capturer.vendettaTarget === victim.id) {
    changeLoyalty(state, events, capturer, 20, 'vendetta');
    events.push({ type: 'vendettaFulfilled', pieceId: capturer.id, targetId: victim.id });
    capturer.vendettaTarget = null;
  }

  // Grief + vendetta for the victim's neighbors (its allies)
  for (const n of neighborsOf(state, at)) {
    if (n.color === victim.color && n.kind !== 'king' && n.alive) {
      changeLoyalty(state, events, n, -10, 'friendFell');
      if (n.vendettaTarget === null) {
        n.vendettaTarget = capturer.id;
        events.push({ type: 'vendettaSworn', pieceId: n.id, targetId: capturer.id });
      }
    }
  }

  // Envy among the capturer's allies
  for (const a of state.pieces) {
    if (a.alive && a.id !== capturer.id && a.color === capturer.color && a.trait === 'invejoso') {
      changeLoyalty(state, events, a, -10, 'envy');
    }
  }

  // Anyone who had sworn vendetta against the victim loses the target
  for (const a of state.pieces) {
    if (a.vendettaTarget === victim.id) a.vendettaTarget = null;
  }
}

export function applyAction(state: GameState, action: Action): GameEvent[] {
  if (state.result) throw new Error('game over');
  const events: GameEvent[] = [];
  const mover = state.turn;

  if (action.type === 'move') {
    const p = pieceAt(state, action.from);
    if (!p || p.color !== mover) throw new Error('not your piece');
    const move = legalMoves(state, p).find((m) => m.to === action.to);
    if (!move) throw new Error('illegal move');

    const victim = move.captured >= 0 ? state.pieces[move.captured] : null;
    const victimSquare = victim ? victim.square : -1;
    applyMoveMechanics(state, move);
    p.lastMovedTurn = state.turnCount[mover];
    events.push({
      type: 'moved', pieceId: p.id, from: move.from, to: move.to,
      castle: move.castle ?? undefined,
    });
    if (victim) applyCaptureEffects(state, events, p, victim, victimSquare as Square);
    if (move.promotion) {
      events.push({ type: 'promoted', pieceId: p.id, at: move.to });
      for (const a of state.pieces) {
        if (a.alive && a.id !== p.id && a.color === p.color && a.trait === 'ambicioso') {
          changeLoyalty(state, events, a, -5, 'overlooked');
        }
      }
    }
  } else if (action.type === 'court') {
    const p = state.pieces[action.pieceId];
    if (!canCourt(state, p)) throw new Error('cannot court');
    changeLoyalty(state, events, p, 15, 'courted');
    events.push({ type: 'courted', pieceId: p.id });
    state.enPassant = -1;
  } else {
    const p = state.pieces[action.pieceId];
    if (!canBribe(state, p)) throw new Error('cannot bribe');
    changeLoyalty(state, events, p, -10, 'bribed');
    events.push({ type: 'bribed', pieceId: p.id, byColor: mover });
    state.bribeCooldown[mover] = 3;
    state.enPassant = -1;
  }

  endOfTurn(state, events);

  if (mover === 'black') state.fullmove++;
  state.turn = other(mover);
  startOfTurn(state, events);

  return events;
}

export { cloneState } from './chess';
