# A Corte — xadrez de lealdade e traição

Xadrez clássico onde as peças não são ferramentas: são **vassalos com vontade própria**.
Cada peça tem nome, personalidade e um nível de lealdade que reage ao modo como você
a trata. Descuide dos seus súditos e eles trocarão de bandeira.

## Rodando

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # engine: perft + regras de lealdade
```

Adicione `?demo` à URL para ver uma sequência automática de demonstração.

## Regras

Todo o xadrez clássico vale (xeque, mate, roque, en passant, promoção). Por cima:

### Lealdade (0–100, todas as peças exceto o rei)

| Evento                                        | Efeito |
| --------------------------------------------- | ------ |
| Capturar um inimigo (glória)                  | +20    |
| Consumar uma vendetta                         | +20 extra |
| Aliado em casa vizinha é capturado            | −10 (e jura vendetta contra o assassino) |
| Terminar o turno atacada e sem defesa         | −5     |
| Ficar 5 turnos sem se mover                   | −5     |

### Traços (1 por peça, sorteado e visível para ambos)

- **Fiel** — perde lealdade pela metade.
- **Ambicioso** — +5/turno adjacente ao rei; −5 quando um aliado é promovido.
- **Invejoso** — −10 sempre que um aliado captura.
- **Covarde** — −5 quando ameaçado no início do turno.

### Ações de corte (gastam o turno, no lugar de mover)

- **Agradar** — +15 de lealdade em uma peça sua.
- **Subornar** — −10 de lealdade em uma peça inimiga (disponível a cada 3 turnos).

### Estados

- **40–100 · Fiel** — obedece normalmente.
- **20–39 · Inquieta** — recusa-se a mover para casas atacadas (aura âmbar).
- **< 20 · Traidora** — você tem exatamente um turno de aviso (aura vermelha,
  fumaça); depois ela muda de cor **permanentemente** e serve o inimigo.

Tudo é determinístico e de informação perfeita: a única aleatoriedade é o sorteio
de nomes e traços na criação da partida (reproduzível pela seed).

## Arquitetura

- `src/engine/` — regras puras em TypeScript, zero dependências, 100% testável.
  Cada ação devolve eventos tipados; pronto para receber uma IA (minimax sobre
  `applyAction` + `cloneState`).
- `src/render/` — PixiJS (WebGL): auras, partículas, névoa, velas, parallax.
- `src/ui/` — React: painel da peça, feed da crônica, ações de corte.
- `src/audio/` — trilha procedural via WebAudio: drone, camada de tensão que
  cresce com a inquietação da corte, pulso de guerra na iminência de traição.

## Créditos

- Peças: conjunto **fantasy** de [Maurizio Monge](https://github.com/maurimo/chess-art)
  (licença MIT), nos renders distribuídos pelo [lichess](https://github.com/lichess-org/lila).
- Tipografia: [Cinzel, Cinzel Decorative e Cormorant Garamond](https://fonts.google.com)
  (SIL Open Font License).
- Mármore, pergaminho, moldura e partículas: gerados proceduralmente em código.
