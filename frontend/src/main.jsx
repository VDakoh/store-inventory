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
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);