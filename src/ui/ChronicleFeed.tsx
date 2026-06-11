import { useStore } from '../store';

const ROMAN: [number, string][] = [
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

function roman(n: number): string {
  let out = '';
  for (const [v, s] of ROMAN) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out || 'I';
}

export function ChronicleFeed() {
  const chronicle = useStore((s) => s.chronicle);

  return (
    <div className="chronicle">
      <h3>Crônica da Corte</h3>
      {chronicle.length === 0 && (
        <p className="hint">
          A pena do escriba aguarda. Cada glória, mágoa e punhalada será registrada aqui.
        </p>
      )}
      <ul>
        {chronicle.map((entry, i) => (
          <li key={chronicle.length - i} className={`entry ${entry.tone}`}>
            <span className="entry-turn">{roman(entry.turn)}</span>
            <span>{entry.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
