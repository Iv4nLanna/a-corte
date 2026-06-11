import type { GameEvent, GameState, Piece } from './types';
import { sqName } from './types';

export interface ChronicleEntry {
  turn: number;
  text: string;
  tone: 'neutral' | 'glory' | 'grief' | 'warning' | 'betrayal' | 'gameOver';
}

function colorLabel(c: Piece['color']): string {
  return c === 'white' ? 'Marfim' : 'Ônix';
}

/** Turns engine events into PT-BR court chronicle entries. Skips low-signal events. */
export function narrate(state: GameState, events: GameEvent[]): ChronicleEntry[] {
  const out: ChronicleEntry[] = [];
  const turn = state.fullmove;
  const piece = (id: number) => state.pieces[id];
  const push = (text: string, tone: ChronicleEntry['tone'] = 'neutral') =>
    out.push({ turn, text, tone });

  for (const e of events) {
    switch (e.type) {
      case 'captured': {
        const v = piece(e.pieceId);
        const k = piece(e.byId);
        push(`${k.title} abateu ${v.title} em ${sqName(e.at)}.`, 'grief');
        break;
      }
      case 'promoted': {
        const p = piece(e.pieceId);
        push(`${p.name} alcançou a última fileira e tomou a coroa de rainha. A corte murmura: "o Usurpador".`, 'glory');
        break;
      }
      case 'loyaltyChanged': {
        const p = piece(e.pieceId);
        switch (e.reason) {
          case 'glory':
            push(`A glória sorri para ${p.name} (+${e.delta} lealdade).`, 'glory');
            break;
          case 'vendetta':
            break; // narrated by vendettaFulfilled
          case 'friendFell':
            push(`${p.name} viu um companheiro cair ao seu lado. Não esquecerá (${e.delta}).`, 'grief');
            break;
          case 'abandoned':
            push(`${p.name} foi deixado sob ameaça, sem ninguém em sua defesa (${e.delta}).`, 'grief');
            break;
          case 'forgotten':
            push(`${p.name} apodrece esquecido em seu posto (${e.delta}).`, 'grief');
            break;
          case 'envy':
            push(`A inveja corrói ${p.name} diante da glória alheia (${e.delta}).`, 'grief');
            break;
          case 'fear':
            push(`${p.name} treme sob a sombra das lâminas inimigas (${e.delta}).`, 'grief');
            break;
          case 'favor':
            push(`${p.name} aquece-se à luz do trono (+${e.delta}).`, 'glory');
            break;
          case 'overlooked':
            push(`${p.name} rói-se por dentro: a coroa foi para outro (${e.delta}).`, 'grief');
            break;
          case 'courted':
          case 'bribed':
            break; // narrated by courted/bribed events
        }
        break;
      }
      case 'vendettaSworn':
        push(`${piece(e.pieceId).name} jurou vingança contra ${piece(e.targetId).title}.`, 'warning');
        break;
      case 'vendettaFulfilled':
        push(`Vingança consumada: ${piece(e.pieceId).name} cobrou o sangue devido. A corte se curva (+20).`, 'glory');
        break;
      case 'betrayalWarning': {
        const p = piece(e.pieceId);
        push(`${p.title} conspira nas sombras. Mais um turno de descaso e trocará de bandeira.`, 'warning');
        break;
      }
      case 'betrayal': {
        const p = piece(e.pieceId);
        push(`TRAIÇÃO! ${p.title} virou a casaca e agora serve à corte ${colorLabel(e.newColor)}.`, 'betrayal');
        break;
      }
      case 'courted': {
        const p = piece(e.pieceId);
        push(`A coroa cobriu ${p.name} de honrarias (+15 lealdade).`, 'glory');
        break;
      }
      case 'bribed': {
        const p = piece(e.pieceId);
        push(`Ouro ${colorLabel(e.byColor)} encontrou o bolso de ${p.title} (−10 lealdade).`, 'warning');
        break;
      }
      case 'check':
        push(`O rei ${colorLabel(e.color)} está em xeque!`, 'warning');
        break;
      case 'gameOver':
        if (e.result.type === 'checkmate') {
          push(`XEQUE-MATE. A corte ${colorLabel(e.result.winner)} reina absoluta.`, 'gameOver');
        } else {
          push(`Empate. Duas cortes exauridas, nenhuma coroa vencedora.`, 'gameOver');
        }
        break;
      case 'moved':
        break; // movement itself is not chronicle-worthy
    }
  }
  return out;
}
