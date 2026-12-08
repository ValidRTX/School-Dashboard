import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import './index.css';
import Home from './pages/Home';
import Tv from './pages/Tv';
import Lehrer from './pages/Lehrer';
import Placeholder from './pages/Placeholder';
import Upload from './pages/Upload';
import Gruppe from './pages/Gruppe';
import Galerie from './pages/Galerie';
import Bericht from './pages/Bericht';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/tv" element={<Tv />} />
        <Route path="/lehrer" element={<Lehrer />} />
        <Route path="/upload" element={<Upload />} />
        <Route path="/gruppe/:id" element={<Gruppe />} />
        <Route path="/galerie" element={<Galerie />} />
        <Route path="/lehrer/bericht" element={<Bericht />} />
        <Route path="*" element={<Placeholder titel="Seite nicht gefunden" />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
