import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/AppShell.css';
import './styles/Catalog.css';
import './styles/ProductCard.css';
import './styles/BottomSheet.css';
import './styles/ExpiryTab.css';
import './styles/Forms.css';
import './styles/DateInput.css';
import './styles/DesktopAdmin.css';
import './styles/PwaBanner.css';
import App from './App.jsx';

const googleFontsLink = document.getElementById('google-fonts-css');
if (googleFontsLink) {
  if (googleFontsLink.sheet) {
    googleFontsLink.media = 'all';
  } else {
    googleFontsLink.addEventListener(
      'load',
      () => {
        googleFontsLink.media = 'all';
      },
      { once: true }
    );
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);