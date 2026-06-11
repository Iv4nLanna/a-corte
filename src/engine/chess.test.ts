import { describe, expect, it } from 'vitest';
import { createGame } from './game';
import { allLegalChessMoves, applyMoveMechanics, cloneState } from './chess';
import type { Color, GameState } from './types';

/** Classic perft: counts move-tree leaves. Validates movegen against known values. */
function perft(state: GameState, color: Color, depth: number): number {
  if (depth === 0) return 1;
  const moves = allLegalChessMoves(state, color);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const m of moves) {
    const next = cloneState(state);
    applyMoveMechanics(next, m);
    nodes += perft(next, color === 'white' ? 'black' : 'white', depth - 1);
  }
  return nodes;
}

describe('chess move generation (perft from initial position)', () => {
  // Known values: https://www.chessprogramming.org/Perft_Results
  it('depth 1 = 20', () => {
    expect(perft(createGame(1), 'white', 1)).toBe(20);
  });
  it('depth 2 = 400', () => {
    expect(perft(createGame(1), 'white', 2)).toBe(400);
  });
  it('depth 3 = 8902', () => {
    expect(perft(createGame(1), 'white', 3)).toBe(8902);
  });
  it('depth 4 = 197281', () => {
    expect(perft(createGame(1), 'white', 4)).toBe(197281);
  });
});
