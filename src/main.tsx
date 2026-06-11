import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// No StrictMode: its dev double-mount tears down the async Pixi Application mid-init.
createRoot(document.getElementById('root')!).render(<App />);
