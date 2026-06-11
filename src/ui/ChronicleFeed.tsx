import { useStore } from '../store';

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
            <span className="entry-turn">{entry.turn}</span>
            <span>{entry.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
