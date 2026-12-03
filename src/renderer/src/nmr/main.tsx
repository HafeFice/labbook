// Sprache zuerst
import './spracheStart'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { NmrApp } from './NmrApp'
import './nmr.css'

createRoot(document.getElementById('nmr')!).render(
  <StrictMode>
    <NmrApp />
  </StrictMode>
)
