import type { GameState, Piece, Trait } from '../engine/types';
import { loyaltyStateOf, sqName } from '../engine/types';

const TRAIT_LABEL: Record<Trait, string> = {
  fiel: 'Fiel',
  ambicioso: 'Ambicioso',
  invejoso: 'Invejoso',
  covarde: 'Covarde',
};

const TRAIT_DESC: Record<Trait, string> = {
  fiel: 'Perde lealdade pela metade.',
  ambicioso: '+5 por turno junto ao rei; −5 quando outro é coroado.',
  invejoso: '−10 sempre que um aliado captura.',
  covarde: '−5 quando ameaçado no início do turno.',
};

const KIND_LABEL: Record<Piece['kind'], string> = {
  pawn: 'Peão', knight: 'Cavalo', bishop: 'Bispo',
  rook: 'Torre', queen: 'Rainha', king: 'Rei',
};

const STATE_LABEL = {
  fiel: { text: 'Fiel à coroa', cls: 'loyal' },
  inquieta: { text: 'Inquieta — recusa casas atacadas', cls: 'restless' },
  traidora: { text: 'TRAIÇÃO IMINENTE', cls: 'doomed' },
} as const;

interface Props {
  piece: Piece | null;
  game: GameState;
  canCourt: boolean;
  canBribe: boolean;
  onCourt: () => void;
  onBribe: () => void;
}

export function PiecePanel({ piece, game, canCourt, canBribe, onCourt, onBribe }: Props) {
  if (!piece || !piece.alive) {
    return (
      <div className="panel">
        <h3>A Corte observa</h3>
        <p className="hint">
          Selecione uma peça para conhecer seu nome, seu coração e seu preço.
        </p>
        <ul className="rules">
          <li><b>Mover</b>: clique na peça, depois no destino.</li>
          <li><b>Agradar</b> (+15): gasta o turno honrando um súdito seu.</li>
          <li><b>Subornar</b> (−10): gasta o turno corrompendo um inimigo.</li>
          <li>Lealdade &lt; 40: a peça <b>recusa</b> casas atacadas.</li>
          <li>Lealdade &lt; 20: a peça <b>trai</b> no turno seguinte.</li>
        </ul>
      </div>
    );
  }

  const ls = loyaltyStateOf(piece);
  const st = STATE_LABEL[ls];
  const isKing = piece.kind === 'king';
  const own = piece.color === game.turn;
  const cooldown = game.bribeCooldown[game.turn];
  const vendetta =
    piece.vendettaTarget !== null ? game.pieces[piece.vendettaTarget] : null;

  return (
    <div className="panel">
      <span className={`side-tag ${piece.color}`}>
        {piece.color === 'white' ? 'Corte Marfim' : 'Corte Ônix'}
      </span>
      <h3>{piece.title}</h3>
      <span className="panel-ornament" />
      <p className="kind">
        {KIND_LABEL[piece.kind]} em {sqName(piece.square)}
      </p>

      {!isKing && (
        <>
          <div className="loyalty">
            <div className="loyalty-head">
              <span>Lealdade</span>
              <span>{piece.loyalty}</span>
            </div>
            <div className="bar">
              <div className={`bar-fill ${st.cls}`} style={{ width: `${piece.loyalty}%` }} />
            </div>
            <p className={`state ${st.cls}`}>{st.text}</p>
            {piece.doomed && (
              <p className="doom-note">
                Trai no próximo turno da sua corte — agrade-a ou aceite a perda.
              </p>
            )}
          </div>

          {piece.trait && (
            <div className="trait">
              <span className={`trait-chip ${piece.trait}`}>{TRAIT_LABEL[piece.trait]}</span>
              <p>{TRAIT_DESC[piece.trait]}</p>
            </div>
          )}

          {vendetta && vendetta.alive && (
            <p className="vendetta">
              Jurou vingança contra <b>{vendetta.title}</b>.
            </p>
          )}

          <div className="actions">
            {own ? (
              <button disabled={!canCourt} onClick={onCourt} title="+15 de lealdade; gasta o turno">
                Agradar (+15)
              </button>
            ) : (
              <button
                disabled={!canBribe}
                onClick={onBribe}
                title="−10 de lealdade do inimigo; gasta o turno"
              >
                {cooldown > 0 ? `Subornar (aguarde ${cooldown})` : 'Subornar (−10)'}
              </button>
            )}
          </div>
        </>
      )}

      {isKing && <p className="hint">O rei não tem lealdade. Ele é a coroa.</p>}
    </div>
  );
}
