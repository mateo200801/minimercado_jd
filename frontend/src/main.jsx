import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Plataforma from './pages/Plataforma.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {['/plataforma', '/plataforma/'].includes(window.location.pathname) ? <Plataforma /> : <App />}
  </StrictMode>,
)
