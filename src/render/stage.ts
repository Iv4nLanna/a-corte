import {
  Application, Container, Graphics, Sprite, Text, Texture,
  type TextStyleOptions,
} from 'pixi.js';
import type { Color, GameEvent, GameState, Piece, PieceKind } from '../engine/types';
import { file, loyaltyStateOf, rank } from '../engine/types';
import { Tweens, easeInOutSine } from './tween';
import { fogTexture, marbleTexture, radialTexture } from './textures';

const SQ = 82;
const MARGIN = 52;
const BOARD = SQ * 8;
const SIZE = BOARD + MARGIN * 2;

const COLORS = {
  bg: 0x150d08,
  gold: 0xc9a227,
  goldLight: 0xf0d77b,
  goldDeep: 0x7a5c14,
  amber: 0xd8742a,
  red: 0xc22f3a,
  smoke: 0x6e5550,
  ivory: 0xf3e7c8,
  onyxStroke: 0xc0b0e0,
  candle: 0xffa94d,
};

// Aged cream marble with grey veins / dark walnut-porphyry with ember veins
const MARBLE_LIGHT: [[number, number, number], [number, number, number]] =
  [[212, 188, 142], [156, 134, 98]];
const MARBLE_DARK: [[number, number, number], [number, number, number]] =
  [[110, 74, 48], [58, 36, 22]];

/** lichess piece file ids, e.g. wK / bN */
const PIECE_ID: Record<PieceKind, string> = {
  king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P',
};
interface Particle {
  sprite: Sprite;
  vx: number; vy: number;
  life: number; maxLife: number;
  drag: number;
}

interface Mote {
  sprite: Sprite;
  speed: number;
  sway: number;
  phase: number;
}

interface PieceView {
  root: Container;
  aura: Sprite;
  pedestal: Graphics;
  glyph: Sprite;
  phase: number;
  smokeTimer: number;
  trailing: boolean;
}

const sx = (s: number) => MARGIN + file(s) * SQ + SQ / 2;
const sy = (s: number) => MARGIN + (7 - rank(s)) * SQ + SQ / 2;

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
  private motes: Mote[] = [];
  private softTex!: Texture;
  private pieceTex = new Map<string, Texture>();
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
    await this.loadPieces();

    this.drawBoard();
    this.drawOrnateFrame();
    this.world.addChild(this.boardLayer, this.frameG, this.highlightG, this.piecesLayer, this.fxLayer, this.fogLayer);
    this.app.stage.addChild(this.world);
    this.addCandles();
    this.addFog();
    this.addMotes();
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

  /**
   * Fantasy set by Maurizio Monge (MIT), rendered by lichess. The SVGs style
   * themselves with internal <style> blocks, which Pixi's vector parser ignores —
   * so we let the browser rasterize them at high resolution instead.
   */
  private async loadPieces() {
    const RASTER = 256;
    const jobs: Promise<void>[] = [];
    for (const color of ['w', 'b']) {
      for (const id of Object.values(PIECE_ID)) {
        const key = color + id;
        jobs.push(
          fetch(`/pieces/${key}.svg`)
            .then((r) => r.text())
            .then(async (text) => {
              const sized = text.replace(
                '<svg ',
                `<svg width="${RASTER}" height="${RASTER}" `,
              );
              const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
              const img = new Image();
              img.src = url;
              await img.decode();
              this.pieceTex.set(key, Texture.from(img));
              URL.revokeObjectURL(url);
            }),
        );
      }
    }
    await Promise.all(jobs);
  }

  private texFor(p: Piece): Texture {
    return this.pieceTex.get((p.color === 'white' ? 'w' : 'b') + PIECE_ID[p.kind])!;
  }

  private drawBoard() {
    const texLight = marbleTexture(...MARBLE_LIGHT);
    const texDark = marbleTexture(...MARBLE_DARK, 128, 4.2);
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const dark = (f + r) % 2 === 0;
        const tile = new Sprite(dark ? texDark : texLight);
        tile.width = SQ;
        tile.height = SQ;
        tile.anchor.set(0.5);
        tile.angle = 90 * Math.floor(Math.random() * 4);
        tile.position.set(MARGIN + f * SQ + SQ / 2, MARGIN + (7 - r) * SQ + SQ / 2);
        // slight per-tile patina so the marble doesn't repeat visibly
        const v = 0.92 + Math.random() * 0.08;
        tile.tint = (Math.round(255 * v) << 16) | (Math.round(250 * v) << 8) | Math.round(240 * v);
        this.boardLayer.addChild(tile);
      }
    }
    // grout lines between tiles, like inlaid stone
    const grout = new Graphics();
    for (let i = 0; i <= 8; i++) {
      grout.moveTo(MARGIN + i * SQ, MARGIN).lineTo(MARGIN + i * SQ, MARGIN + BOARD);
      grout.moveTo(MARGIN, MARGIN + i * SQ).lineTo(MARGIN + BOARD, MARGIN + i * SQ);
    }
    grout.stroke({ color: 0x1a100a, width: 1.5, alpha: 0.8 });
    this.boardLayer.addChild(grout);

    const labelStyle: TextStyleOptions = {
      fontFamily: 'Cinzel, Georgia, serif', fontSize: 14, fill: COLORS.gold,
    };
    for (let f = 0; f < 8; f++) {
      const t = new Text({ text: 'abcdefgh'[f].toUpperCase(), style: labelStyle });
      t.anchor.set(0.5);
      t.position.set(MARGIN + f * SQ + SQ / 2, MARGIN + BOARD + 24);
      this.boardLayer.addChild(t);
    }
    for (let r = 0; r < 8; r++) {
      const t = new Text({ text: String(r + 1), style: labelStyle });
      t.anchor.set(0.5);
      t.position.set(MARGIN - 24, MARGIN + (7 - r) * SQ + SQ / 2);
      this.boardLayer.addChild(t);
    }
  }

  /** Gilded double frame with corner volutes and side medallions. */
  private drawOrnateFrame() {
    const g = new Graphics();
    const o = 10; // outer offset
    const i = 4; // inner offset
    // wide dark gold band
    g.rect(MARGIN - o - 5, MARGIN - o - 5, BOARD + 2 * (o + 5), BOARD + 2 * (o + 5))
      .stroke({ color: COLORS.goldDeep, width: 10, alpha: 0.95 });
    // bright fillet on each edge of the band
    g.rect(MARGIN - o - 10, MARGIN - o - 10, BOARD + 2 * (o + 10), BOARD + 2 * (o + 10))
      .stroke({ color: COLORS.goldLight, width: 1.6, alpha: 0.9 });
    g.rect(MARGIN - i, MARGIN - i, BOARD + 2 * i, BOARD + 2 * i)
      .stroke({ color: COLORS.goldLight, width: 1.6, alpha: 0.9 });

    // corner volutes: concentric arcs curling toward the board, one quadrant each
    const corners: [number, number, number, number, number][] = [
      [MARGIN - o - 5, MARGIN - o - 5, 1, 1, 0], // top-left curls right-down
      [MARGIN + BOARD + o + 5, MARGIN - o - 5, -1, 1, Math.PI / 2], // top-right: left-down
      [MARGIN + BOARD + o + 5, MARGIN + BOARD + o + 5, -1, -1, Math.PI], // bottom-right: left-up
      [MARGIN - o - 5, MARGIN + BOARD + o + 5, 1, -1, Math.PI * 1.5], // bottom-left: right-up
    ];
    for (const [cx, cy, dx, dy, a0] of corners) {
      for (const [r, w] of [[26, 2.4], [18, 1.6], [11, 1.2]] as const) {
        const ax = cx + dx * 2, ay = cy + dy * 2;
        // moveTo starts a fresh subpath — otherwise arc() draws a chord from the previous shape
        g.moveTo(ax + r * Math.cos(a0), ay + r * Math.sin(a0))
          .arc(ax, ay, r, a0, a0 + Math.PI / 2)
          .stroke({ color: COLORS.gold, width: w, alpha: 0.9 });
      }
      // small spiral bud at the corner
      g.circle(cx + dx * 13, cy + dy * 13, 3.4).fill({ color: COLORS.goldLight, alpha: 0.95 });
      g.circle(cx + dx * 13, cy + dy * 13, 6.5).stroke({ color: COLORS.gold, width: 1.2, alpha: 0.8 });
    }

    // side medallions: lozenge + dot at the middle of each edge
    const mids: [number, number][] = [
      [MARGIN + BOARD / 2, MARGIN - o - 5],
      [MARGIN + BOARD / 2, MARGIN + BOARD + o + 5],
      [MARGIN - o - 5, MARGIN + BOARD / 2],
      [MARGIN + BOARD + o + 5, MARGIN + BOARD / 2],
    ];
    for (const [mx, my] of mids) {
      g.poly([mx, my - 9, mx + 9, my, mx, my + 9, mx - 9, my])
        .fill({ color: 0x241608 })
        .stroke({ color: COLORS.goldLight, width: 1.5 });
      g.circle(mx, my, 2.6).fill(COLORS.gold);
    }
    this.boardLayer.addChild(g);
  }

  private addCandles() {
    const spots = [
      [MARGIN - 18, MARGIN - 18], [SIZE - MARGIN + 18, MARGIN - 18],
      [MARGIN - 18, SIZE - MARGIN + 18], [SIZE - MARGIN + 18, SIZE - MARGIN + 18],
    ];
    for (const [x, y] of spots) {
      const glow = new Sprite(this.softTex);
      glow.anchor.set(0.5);
      glow.position.set(x, y);
      glow.tint = COLORS.candle;
      glow.alpha = 0.22;
      glow.scale.set(1.5);
      glow.blendMode = 'add';
      this.app.stage.addChild(glow);
      this.candles.push(glow);
    }
    // a broad warm key light from above, like a high cathedral window
    const key = new Sprite(this.softTex);
    key.anchor.set(0.5, 0.3);
    key.position.set(SIZE / 2, 0);
    key.tint = 0xffd9a0;
    key.alpha = 0.1;
    key.scale.set(4.5, 3);
    key.blendMode = 'add';
    this.app.stage.addChild(key);
  }

  private addFog() {
    const tex = fogTexture();
    for (let i = 0; i < 4; i++) {
      const f = new Sprite(tex);
      f.anchor.set(0.5);
      f.position.set(Math.random() * SIZE, Math.random() * SIZE);
      f.alpha = 0.04 + Math.random() * 0.03;
      f.scale.set(1.6 + Math.random());
      f.tint = 0xc8b090;
      (f as Sprite & { vx?: number }).vx = 0.05 + Math.random() * 0.08;
      this.fogLayer.addChild(f);
    }
    this.fogLayer.eventMode = 'none';
  }

  /** Gold dust drifting through the light — cathedral air. */
  private addMotes() {
    for (let i = 0; i < 40; i++) {
      const s = new Sprite(this.softTex);
      s.anchor.set(0.5);
      s.position.set(Math.random() * SIZE, Math.random() * SIZE);
      s.tint = COLORS.goldLight;
      s.alpha = 0.05 + Math.random() * 0.2;
      s.scale.set(0.012 + Math.random() * 0.02);
      s.blendMode = 'add';
      this.fogLayer.addChild(s);
      this.motes.push({
        sprite: s,
        speed: 0.08 + Math.random() * 0.18,
        sway: 0.2 + Math.random() * 0.5,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private addVignette() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(128, 118, 60, 128, 128, 190);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.75, 'rgba(15,8,4,0.35)');
    g.addColorStop(1, 'rgba(8,4,2,0.78)');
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
    aura.scale.set(0.72);
    aura.blendMode = 'add';
    aura.position.y = 10;

    const pedestal = new Graphics();
    pedestal.ellipse(0, SQ * 0.34, SQ * 0.32, SQ * 0.1)
      .fill({ color: 0x000000, alpha: 0.45 })
      .stroke({ color: COLORS.goldDeep, width: 1.2, alpha: 0.6 });

    const glyph = new Sprite(this.texFor(p));
    glyph.anchor.set(0.5);
    glyph.width = SQ * 0.92;
    glyph.height = SQ * 0.92;
    glyph.position.y = -2;

    root.addChild(aura, pedestal, glyph);
    root.position.set(sx(p.square), sy(p.square));
    const v: PieceView = {
      root, aura, pedestal, glyph,
      phase: Math.random() * Math.PI * 2, smokeTimer: 0, trailing: false,
    };
    this.views.set(p.id, v);
    this.piecesLayer.addChild(root);
    return v;
  }

  /** Re-apply piece artwork and aura tint from engine state. */
  private refreshView(p: Piece) {
    const v = this.views.get(p.id);
    if (!v) return;
    v.glyph.texture = this.texFor(p);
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
          // swell red, then the new colors take the figure with a burst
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
          this.burst(v.root.position.x, v.root.position.y, COLORS.gold, 10, 1.4);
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
    }
  }

  setHighlights(h: Highlights) {
    const g = this.highlightG;
    g.clear();
    if (h.selected !== null) {
      g.rect(MARGIN + file(h.selected) * SQ + 2, MARGIN + (7 - rank(h.selected)) * SQ + 2, SQ - 4, SQ - 4)
        .stroke({ color: COLORS.goldLight, width: 2.5, alpha: 0.95 });
    }
    for (const s of h.moves) {
      g.circle(sx(s), sy(s), 9).fill({ color: COLORS.gold, alpha: 0.6 });
      g.circle(sx(s), sy(s), 12).stroke({ color: COLORS.goldDeep, width: 1.5, alpha: 0.7 });
    }
    for (const s of h.captures) {
      g.circle(sx(s), sy(s), SQ * 0.42).stroke({ color: COLORS.gold, width: 3, alpha: 0.8 });
    }
    for (const s of h.refused) {
      const x = sx(s), y = sy(s), d = 10;
      g.moveTo(x - d, y - d).lineTo(x + d, y + d)
        .moveTo(x + d, y - d).lineTo(x - d, y + d)
        .stroke({ color: COLORS.red, width: 3, alpha: 0.7 });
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
        const base = ls === 'traidora' ? 0.42 : ls === 'inquieta' ? 0.3 : 0.16;
        v.aura.alpha = base + Math.sin(t * speed + v.phase) * 0.09;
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
      if (f.vx === undefined) continue;
      f.position.x += f.vx * (dtMs / 16.7);
      if (f.position.x > SIZE + 200) f.position.x = -200;
    }

    // Gold dust rising through the light
    for (const m of this.motes) {
      m.sprite.position.y -= m.speed * (dtMs / 16.7);
      m.sprite.position.x += Math.sin(t * m.sway + m.phase) * 0.15;
      if (m.sprite.position.y < -10) {
        m.sprite.position.y = SIZE + 10;
        m.sprite.position.x = Math.random() * SIZE;
      }
    }

    // Candle flicker
    for (const c of this.candles) {
      c.alpha = 0.18 + Math.random() * 0.08;
    }
  }

  /** Tint the outer frame with the side to move. */
  setTurnFrame(turn: Color) {
    this.frameG.clear();
    this.frameG.rect(MARGIN - 26, MARGIN - 26, BOARD + 52, BOARD + 52)
      .stroke({
        color: turn === 'white' ? COLORS.ivory : COLORS.onyxStroke,
        width: 2, alpha: 0.4,
      });
  }

  destroy() {
    this.app.destroy(true, { children: true });
    this.views.clear();
    this.particles = [];
    this.motes = [];
  }
}
