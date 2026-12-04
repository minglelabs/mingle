import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import './styles.css';

// No StrictMode: its double mount would build the whole 3D world twice.
createRoot(document.getElementById('root')!).render(<App />);
