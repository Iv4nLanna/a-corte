import {
  Application, Container, Graphics, Sprite, Text, Texture, type TextStyleOptions,
} from 'pixi.js';
import type { GameEvent, GameState, Piece } from '../engine/types';
import { file, loyaltyStateOf, rank } from '../engine/types';
import { Tweens, easeInOutSine } from './tween';
import { fogTexture, radialTexture } from './textures';

const SQ = 82;
const MARGIN = 44;
const BOARD = SQ * 8;
const SIZE = BOARD + MARGIN * 2;

const COLORS = {
  bg: 0x0d0b12,
  squareDark: 0x1b1626,
  squareLight: 0x262031,
  frame: 0x3a2f52,
  gold: 0xd9a93f,
  amber: 0xe0762f,
  red: 0xd8333f,
  smoke: 0x6e5560,
  ivory: 0xeadfc4,
  ivoryStroke: 0x6e5a32,
  onyx: 0x352b4a,
  onyxStroke: 0xb39ddb,
  candle: 0xffb45e,
};

const GLYPHS: Record<Piece['kind'], string> = {
  pawn: '♟', knight: '♞', bishop: '♝', rook: '♜', queen: '♛', king: '♚',
};

interface Particle {
  sprite: Sprite;
  vx: number; vy: number;
  life: number; maxLife: number;
  drag: number;
}

interface PieceView {
  root: Container;
  aura: Sprite;
  glyph: Text;
  phase: number;
  smokeTimer: number;
  trailing: boolean;
}

const sx = (s: number) => MARGIN + file(s) * SQ + SQ / 2;
const sy = (s: number) => MARGIN + (7 - rank(s)) * SQ + SQ / 2;

function glyphStyle(color: Piece['color']): TextStyleOptions {
  const ivory = color === 'white';
  return {
    fontFamily: 'Georgia, "Times New Roman", serif',
    fontSize: SQ * 0.76,
    fill: ivory ? COLORS.ivory : COLORS.onyx,
    stroke: { color: ivory ? COLORS.ivoryStroke : COLORS.onyxStroke, width: 2.5 },
    dropShadow: { color: 0x000000, blur: 6, distance: 3, alpha: 0.6, angle: Math.PI / 3 },
  };
}

export interface Highlights {
  selected: number | null;
  moves: number[];
  captures: number[];
  refused: number[];
}

export class GameStage {
  app = new Application();
  private world = new Container();
  private boardLayer = new Container();
  private highlightG = new Graphics();
  private piecesLayer = new Container();
  private fxLayer = new Container();
  private fogLayer = new Container();
  private views = new Map<number, PieceView>();
  private tweens = new Tweens();
  private particles: Particle[] = [];
  private softTex!: Texture;
  private time = 0;
  private mouseTarget = { x: 0, y: 0 };
  private candles: Sprite[] = [];
  private frameG = new Graphics();
  private state: GameState | null = null;

  onSquareTap: (square: number) => void = () => {};

  async init(mount: HTMLElement) {
    await this.app.init({
      width: SIZE, height: SIZE, background: COLORS.bg,
      antialias: true, resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
    });
    mount.appendChild(this.app.canvas);
    this.app.canvas.style.width = '100%';
    this.app.canvas.style.height = '100%';

    this.softTex = radialTexture();

    this.drawBoard();
    this.world.addChild(this.boardLayer, this.frameG, this.highlightG, this.piecesLayer, this.fxLayer, this.fogLayer);
    this.app.stage.addChild(this.world);
    this.addCandles();
    this.addFog();
    this.addVignette();

    this.app.stage.eventMode = 'static';
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on('pointertap', (e) => {
      const p = this.boardLayer.toLocal(e.global);
      const f = Math.floor((p.x - MARGIN) / SQ);
      const rr = 7 - Math.floor((p.y - MARGIN) / SQ);
      if (f >= 0 && f < 8 && rr >= 0 && rr < 8) this.onSquareTap(rr * 8 + f);
    });
    this.app.stage.on('pointermove', (e) => {
      const cx = e.global.x / SIZE - 0.5;
      const cy = e.global.y / SIZE - 0.5;
      this.mouseTarget = { x: -cx * 10, y: -cy * 10 };
    });

    this.app.ticker.add((t) => this.update(t.deltaMS));
  }

  private drawBoard() {
    const g = new Graphics();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const dark = (f + r) % 2 === 0;
        g.rect(MARGIN + f * SQ, MARGIN + (7 - r) * SQ, SQ, SQ)
          .fill(dark ? COLORS.squareDark : COLORS.squareLight);
      }
    }
    g.rect(MARGIN - 3, MARGIN - 3, BOARD + 6, BOARD + 6).stroke({ color: COLORS.frame, width: 3 });
    this.boardLayer.addChild(g);

    const labelStyle: TextStyleOptions = {
      fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x5c5273,
    };
    for (let f = 0; f < 8; f++) {
      const t = new Text({ text: 'abcdefgh'[f], style: labelStyle });
      t.anchor.set(0.5);
      t.position.set(MARGIN + f * SQ + SQ / 2, MARGIN + BOARD + 18);
      this.boardLayer.addChild(t);
    }
    for (let r = 0; r < 8; r++) {
      const t = new Text({ text: String(r + 1), style: labelStyle });
      t.anchor.set(0.5);
      t.position.set(MARGIN - 18, MARGIN + (7 - r) * SQ + SQ / 2);
      this.boardLayer.addChild(t);
    }
  }

  private addCandles() {
    const spots = [
      [MARGIN - 14, MARGIN - 14], [SIZE - MARGIN + 14, MARGIN - 14],
      [MARGIN - 14, SIZE - MARGIN + 14], [SIZE - MARGIN + 14, SIZE - MARGIN + 14],
    ];
    for (const [x, y] of spots) {
      const glow = new Sprite(this.softTex);
      glow.anchor.set(0.5);
      glow.position.set(x, y);
      glow.tint = COLORS.candle;
      glow.alpha = 0.16;
      glow.scale.set(1.1);
      glow.blendMode = 'add';
      this.app.stage.addChild(glow);
      this.candles.push(glow);
    }
  }

  private addFog() {
    const tex = fogTexture();
    for (let i = 0; i < 5; i++) {
      const f = new Sprite(tex);
      f.anchor.set(0.5);
      f.position.set(Math.random() * SIZE, Math.random() * SIZE);
      f.alpha = 0.05 + Math.random() * 0.04;
      f.scale.set(1.6 + Math.random());
      f.tint = 0x9b8fb8;
      (f as Sprite & { vx?: number }).vx = 0.06 + Math.random() * 0.1;
      this.fogLayer.addChild(f);
    }
    this.fogLayer.eventMode = 'none';
  }

  private addVignette() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(128, 128, 70, 128, 128, 185);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const v = new Sprite(Texture.from(canvas));
    v.width = SIZE; v.height = SIZE;
    v.eventMode = 'none';
    this.app.stage.addChild(v);
  }

  /** Hard sync: place every living piece, no animation. */
  sync(state: GameState) {
    this.state = state;
    for (const p of state.pieces) {
      let v = this.views.get(p.id);
      if (!v && p.alive) v = this.createView(p);
      if (!v) continue;
      if (!p.alive) {
        v.root.visible = false;
        continue;
      }
      v.root.visible = true;
      v.root.position.set(sx(p.square), sy(p.square));
      this.refreshView(p);
    }
  }

  private createView(p: Piece): PieceView {
    const root = new Container();
    const aura = new Sprite(this.softTex);
    aura.anchor.set(0.5);
    aura.scale.set(0.62);
    aura.blendMode = 'add';
    const glyph = new Text({ text: GLYPHS[p.kind], style: glyphStyle(p.color) });
    glyph.anchor.set(0.5, 0.58);
    root.addChild(aura, glyph);
    root.position.set(sx(p.square), sy(p.square));
    const v: PieceView = {
      root, aura, glyph, phase: Math.random() * Math.PI * 2, smokeTimer: 0, trailing: false,
    };
    this.views.set(p.id, v);
    this.piecesLayer.addChild(root);
    return v;
  }

  /** Re-apply glyph char/colors and aura tint from engine state. */
  private refreshView(p: Piece) {
    const v = this.views.get(p.id);
    if (!v) return;
    v.glyph.text = GLYPHS[p.kind];
    v.glyph.style = glyphStyle(p.color);
    if (p.kind === 'king') {
      v.aura.tint = COLORS.gold;
      return;
    }
    const ls = loyaltyStateOf(p);
    v.aura.tint = ls === 'fiel' ? COLORS.gold : ls === 'inquieta' ? COLORS.amber : COLORS.red;
  }

  /** Animate a batch of events from one action. */
  play(state: GameState, events: GameEvent[]) {
    this.state = state;
    let delay = 0;
    for (const e of events) {
      switch (e.type) {
        case 'moved': {
          const v = this.views.get(e.pieceId)!;
          v.trailing = true;
          this.tweens.go(v.root.position, { x: sx(e.to), y: sy(e.to) }, 380, undefined, () => {
            v.trailing = false;
          });
          if (e.castle && this.state) {
            const home = rank(e.to) === 0 ? 0 : 7;
            const rookTo = e.castle === 'king' ? home * 8 + 5 : home * 8 + 3;
            const rook = this.state.pieces.find(
              (q) => q.alive && q.kind === 'rook' && q.square === rookTo,
            );
            if (rook) {
              const rv = this.views.get(rook.id)!;
              this.tweens.go(rv.root.position, { x: sx(rookTo), y: sy(rookTo) }, 380);
            }
          }
          break;
        }
        case 'captured': {
          const v = this.views.get(e.pieceId)!;
          const x = sx(e.at), y = sy(e.at);
          this.tweens.go(v.root.scale, { x: 0.25, y: 0.25 }, 420);
          this.tweens.go(v.root, { alpha: 0 }, 420, undefined, () => {
            v.root.visible = false;
            v.root.alpha = 1;
            v.root.scale.set(1);
          });
          this.burst(x, y, COLORS.red, 14, 2.4);
          this.burst(x, y, COLORS.smoke, 8, 1.2);
          break;
        }
        case 'promoted': {
          const p = state.pieces[e.pieceId];
          this.refreshView(p);
          this.burst(sx(e.at), sy(e.at), COLORS.gold, 22, 2.8);
          break;
        }
        case 'betrayal': {
          const p = state.pieces[e.pieceId];
          const v = this.views.get(e.pieceId)!;
          const x = v.root.position.x, y = v.root.position.y;
          // swell red, then the new colors take the silhouette with a burst
          this.tweens.go(v.root.scale, { x: 1.25, y: 1.25 }, 500, easeInOutSine, () => {
            this.refreshView(p);
            this.burst(x, y, p.color === 'white' ? COLORS.ivory : COLORS.onyxStroke, 26, 2.6);
            this.burst(x, y, COLORS.red, 12, 1.6);
            this.tweens.go(v.root.scale, { x: 1, y: 1 }, 350);
          });
          this.burst(x, y, COLORS.red, 18, 2.0);
          break;
        }
        case 'courted': {
          const p = state.pieces[e.pieceId];
          const v = this.views.get(e.pieceId)!;
          this.burst(v.root.position.x, v.root.position.y, COLORS.gold, 16, 2.0);
          this.refreshView(p);
          break;
        }
        case 'bribed': {
          const p = state.pieces[e.pieceId];
          const v = this.views.get(e.pieceId)!;
          this.burst(v.root.position.x, v.root.position.y, 0xc9b037, 10, 1.4);
          this.burst(v.root.position.x, v.root.position.y, COLORS.smoke, 6, 1.0);
          this.refreshView(p);
          break;
        }
        case 'loyaltyChanged': {
          this.refreshView(state.pieces[e.pieceId]);
          break;
        }
        default:
          break;
      }
      delay += 0;
    }
    void delay;
  }

  setHighlights(h: Highlights) {
    const g = this.highlightG;
    g.clear();
    if (h.selected !== null) {
      g.rect(MARGIN + file(h.selected) * SQ + 2, MARGIN + (7 - rank(h.selected)) * SQ + 2, SQ - 4, SQ - 4)
        .stroke({ color: COLORS.gold, width: 2.5, alpha: 0.9 });
    }
    for (const s of h.moves) {
      g.circle(sx(s), sy(s), 9).fill({ color: COLORS.gold, alpha: 0.55 });
    }
    for (const s of h.captures) {
      g.circle(sx(s), sy(s), SQ * 0.42).stroke({ color: COLORS.gold, width: 3, alpha: 0.7 });
    }
    for (const s of h.refused) {
      const x = sx(s), y = sy(s), d = 10;
      g.moveTo(x - d, y - d).lineTo(x + d, y + d)
        .moveTo(x + d, y - d).lineTo(x - d, y + d)
        .stroke({ color: COLORS.red, width: 3, alpha: 0.65 });
    }
  }

  private burst(x: number, y: number, tint: number, n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      const s = new Sprite(this.softTex);
      s.anchor.set(0.5);
      s.position.set(x, y);
      s.tint = tint;
      s.blendMode = 'add';
      s.scale.set(0.05 + Math.random() * 0.09);
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.9);
      this.fxLayer.addChild(s);
      this.particles.push({
        sprite: s, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0, maxLife: 500 + Math.random() * 500, drag: 0.94,
      });
    }
  }

  private smoke(x: number, y: number) {
    const s = new Sprite(this.softTex);
    s.anchor.set(0.5);
    s.position.set(x + (Math.random() - 0.5) * 14, y);
    s.tint = COLORS.smoke;
    s.alpha = 0.5;
    s.scale.set(0.07 + Math.random() * 0.06);
    this.fxLayer.addChild(s);
    this.particles.push({
      sprite: s, vx: (Math.random() - 0.5) * 0.3, vy: -0.5 - Math.random() * 0.4,
      life: 0, maxLife: 900 + Math.random() * 500, drag: 0.995,
    });
  }

  private update(dtMs: number) {
    this.time += dtMs;
    this.tweens.update(dtMs);
    const t = this.time / 1000;

    // Parallax drift toward mouse
    this.world.position.x += (this.mouseTarget.x - this.world.position.x) * 0.04;
    this.world.position.y += (this.mouseTarget.y - this.world.position.y) * 0.04;

    // Pieces: aura pulse, unrest posture, doom smoke
    if (this.state) {
      for (const p of this.state.pieces) {
        const v = this.views.get(p.id);
        if (!v || !p.alive) continue;
        const ls = p.kind === 'king' ? 'fiel' : loyaltyStateOf(p);
        const speed = ls === 'traidora' ? 7 : ls === 'inquieta' ? 3.2 : 1.4;
        const base = ls === 'traidora' ? 0.5 : ls === 'inquieta' ? 0.4 : 0.3;
        v.aura.alpha = base + Math.sin(t * speed + v.phase) * 0.13;
        if (ls === 'inquieta') {
          v.glyph.rotation = Math.sin(t * 2.4 + v.phase) * 0.05;
          v.glyph.position.x = 0;
        } else if (ls === 'traidora') {
          v.glyph.rotation = Math.sin(t * 18 + v.phase) * 0.025;
          v.glyph.position.x = (Math.random() - 0.5) * 2.2;
          v.smokeTimer += dtMs;
          if (v.smokeTimer > 200) {
            v.smokeTimer = 0;
            this.smoke(v.root.position.x, v.root.position.y - 12);
          }
        } else {
          v.glyph.rotation = 0;
          v.glyph.position.x = 0;
        }
        if (v.trailing && Math.random() < 0.5) {
          const tr = new Sprite(this.softTex);
          tr.anchor.set(0.5);
          tr.position.copyFrom(v.root.position);
          tr.tint = v.aura.tint;
          tr.alpha = 0.35;
          tr.blendMode = 'add';
          tr.scale.set(0.12);
          this.fxLayer.addChild(tr);
          this.particles.push({ sprite: tr, vx: 0, vy: 0, life: 0, maxLife: 350, drag: 1 });
        }
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pa = this.particles[i];
      pa.life += dtMs;
      pa.sprite.position.x += pa.vx * (dtMs / 16.7);
      pa.sprite.position.y += pa.vy * (dtMs / 16.7);
      pa.vx *= pa.drag;
      pa.vy *= pa.drag;
      const k = pa.life / pa.maxLife;
      pa.sprite.alpha = Math.max(0, (1 - k)) * 0.7;
      if (k >= 1) {
        pa.sprite.destroy();
        this.particles.splice(i, 1);
      }
    }

    // Fog drift
    for (const f of this.fogLayer.children as (Sprite & { vx?: number })[]) {
      f.position.x += (f.vx ?? 0.08) * (dtMs / 16.7);
      if (f.position.x > SIZE + 200) f.position.x = -200;
    }

    // Candle flicker
    for (const c of this.candles) {
      c.alpha = 0.13 + Math.random() * 0.06;
    }
  }

  /** Tint the outer frame with the side to move. */
  setTurnFrame(turn: 'white' | 'black') {
    this.frameG.clear();
    this.frameG.rect(MARGIN - 8, MARGIN - 8, BOARD + 16, BOARD + 16)
      .stroke({ color: turn === 'white' ? COLORS.ivory : COLORS.onyxStroke, width: 2, alpha: 0.45 });
  }

  destroy() {
    this.app.destroy(true, { children: true });
    this.views.clear();
    this.particles = [];
  }
}
