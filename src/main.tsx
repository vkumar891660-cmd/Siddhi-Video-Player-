import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Purge legacy caches that may have held old sample video bundles
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((key) => {
          if (key === 'siddhi-video-player-v1' || key === 'siddhi-video-player-v2') {
            caches.delete(key).catch(() => {});
          }
        });
      }).catch(() => {});
    }

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
