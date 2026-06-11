import { useEffect, useRef, useState } from 'react';
import { GameStage } from './render/stage';
import { Soundscape } from './audio/soundscape';
import { useStore } from './store';
import { applyAction, canBribe, canCourt, legalMoves, refusedMoves } from './engine/game';
import { narrate } from './engine/chronicle';
import { pieceAt } from './engine/chess';
import type { Action, GameEvent } from './engine/types';
import { loyaltyStateOf } from './engine/types';
import { PiecePanel } from './ui/PiecePanel';
import { ChronicleFeed } from './ui/ChronicleFeed';

const sound = new Soundscape();

function playSounds(events: GameEvent[]) {
  let moved = false;
  for (const e of events) {
    switch (e.type) {
      case 'moved': if (!moved) { sound.move(); moved = true; } break;
      case 'captured': sound.capture(); break;
      case 'courted': sound.court(); break;
      case 'bribed': sound.bribe(); break;
      case 'betrayalWarning': sound.warning(); break;
      case 'betrayal': sound.betrayal(); break;
      case 'gameOver': sound.gameOver(); break;
      default: break;
    }
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<GameStage | null>(null);
  const [ready, setReady] = useState(false);
  const game = useStore((s) => s.game);
  const version = useStore((s) => s.version);
  const selectedId = useStore((s) => s.selectedId);
  const muted = useStore((s) => s.muted);
  void version; // re-render trigger: engine mutates `game` in place

  function refreshHighlights(id: number | null) {
    const { game } = useStore.getState();
    const stage = stageRef.current!;
    if (id === null) {
      stage.setHighlights({ selected: null, moves: [], captures: [], refused: [] });
      return;
    }
    const p = game.pieces[id];
    if (!p.alive) return;
    if (p.color !== game.turn) {
      stage.setHighlights({ selected: p.square, moves: [], captures: [], refused: [] });
      return;
    }
    const moves = legalMoves(game, p);
    stage.setHighlights({
      selected: p.square,
      moves: moves.filter((m) => m.captured < 0).map((m) => m.to),
      captures: moves.filter((m) => m.captured >= 0).map((m) => m.to),
      refused: refusedMoves(game, p).map((m) => m.to),
    });
  }

  function act(action: Action) {
    const { game, bump, addChronicle, select } = useStore.getState();
    if (game.result) return;
    let events: GameEvent[];
    try {
      events = applyAction(game, action);
    } catch {
      return; // the UI should never offer an illegal action; never crash on a click
    }
    addChronicle(narrate(game, events));
    bump();
    select(null);
    const stage = stageRef.current!;
    stage.play(game, events);
    stage.setTurnFrame(game.turn);
    stage.setHighlights({ selected: null, moves: [], captures: [], refused: [] });
    playSounds(events);
    const unrest = game.pieces.filter(
      (p) => p.alive && p.kind !== 'king' && loyaltyStateOf(p) === 'inquieta',
    ).length;
    const doom = game.pieces.some((p) => p.alive && (p.doomed || loyaltyStateOf(p) === 'traidora'));
    sound.setMood(unrest, doom);
  }

  // Mount Pixi once
  useEffect(() => {
    const stage = new GameStage();
    stageRef.current = stage;
    let alive = true;
    void stage.init(mountRef.current!).then(() => {
      if (!alive) return;
      stage.sync(useStore.getState().game);
      stage.setTurnFrame(useStore.getState().game.turn);
      stage.onSquareTap = (square) => {
        const { game, selectedId, select } = useStore.getState();
        if (game.result) return;
        const clicked = pieceAt(game, square);
        const selected = selectedId !== null ? game.pieces[selectedId] : null;
        if (selected && selected.alive && selected.color === game.turn) {
          const mv = legalMoves(game, selected).find((m) => m.to === square);
          if (mv) {
            act({ type: 'move', from: mv.from, to: mv.to });
            return;
          }
        }
        select(clicked ? clicked.id : null);
        refreshHighlights(clicked ? clicked.id : null);
      };
      setReady(true);
      // Demo mode (?demo): plays a short scripted sequence so the visuals can be
      // verified headlessly — capture, recapture, then all three aura states.
      if (location.search.includes('demo')) {
        const mv = (from: number, to: number) => act({ type: 'move', from, to });
        setTimeout(() => mv(12, 28), 800); // e4
        setTimeout(() => mv(51, 35), 1600); // d5
        setTimeout(() => mv(28, 35), 2400); // exd5
        setTimeout(() => mv(59, 35), 3200); // Qxd5
        setTimeout(() => {
          const { game, bump } = useStore.getState();
          const at = (s: number) => game.pieces.find((p) => p.alive && p.square === s);
          const knight = at(57); // black b8
          if (knight) knight.loyalty = 30;
          const pawn = at(53); // black f7
          if (pawn) { pawn.loyalty = 15; pawn.doomed = true; }
          const wknight = at(6); // white g1
          if (wknight) wknight.loyalty = 25;
          bump();
          stage.sync(game);
        }, 4200);
      }
    });
    const wake = () => sound.start();
    window.addEventListener('pointerdown', wake);
    return () => {
      alive = false;
      window.removeEventListener('pointerdown', wake);
      stage.destroy();
      stageRef.current = null;
    };
     
  }, []);

  // Resync stage when a new game replaces the state object
  useEffect(() => {
    if (!ready) return;
    const stage = stageRef.current!;
    stage.sync(game);
    stage.setTurnFrame(game.turn);
    stage.setHighlights({ selected: null, moves: [], captures: [], refused: [] });
  }, [game, ready]);

  const selected = selectedId !== null ? game.pieces[selectedId] : null;
  const turnLabel = game.turn === 'white' ? 'Corte Marfim' : 'Corte Ônix';
  const result = game.result;

  return (
    <div className="layout">
      <header className="header">
        <div className="brand">
          <h1>A CORTE</h1>
          <span className="subtitle">xadrez de lealdade e traição</span>
        </div>
        <div className="header-right">
          <span className={`turn-chip ${game.turn}`}>{turnLabel}</span>
          <button
            className="ghost"
            onClick={() => {
              sound.setMuted(!muted);
              useStore.getState().setMuted(!muted);
            }}
          >
            {muted ? 'Som: off' : 'Som: on'}
          </button>
          <button className="ghost" onClick={() => useStore.getState().newGame()}>
            Nova partida
          </button>
        </div>
      </header>

      <main className="main">
        <aside className="left">
          <ChronicleFeed />
        </aside>

        <div className="board-wrap">
          <div ref={mountRef} className="board-mount" />
          {result && (
            <div className="overlay">
              <div className="overlay-card">
                <h2>
                  {result.type === 'checkmate'
                    ? `Xeque-mate — ${result.winner === 'white' ? 'Corte Marfim' : 'Corte Ônix'} reina`
                    : 'Empate — duas cortes exauridas'}
                </h2>
                <button onClick={() => useStore.getState().newGame()}>Nova partida</button>
              </div>
            </div>
          )}
        </div>

        <aside className="right">
          <PiecePanel
            piece={selected}
            game={game}
            canCourt={selected ? canCourt(game, selected) : false}
            canBribe={selected ? canBribe(game, selected) : false}
            onCourt={() => selected && act({ type: 'court', pieceId: selected.id })}
            onBribe={() => selected && act({ type: 'bribe', pieceId: selected.id })}
          />
        </aside>
      </main>
    </div>
  );
}
