import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('Missing root element')

// One mount keeps a single AudioContext. iPad Safari is unhappy if that context is created and closed twice.
createRoot(root).render(<App />)
