import './strings.js'
import { createRoot } from 'react-dom/client'
import '@neon/neon.css'
import './ev/ev.css'
import DataViewer from './DataViewer.jsx'

// data viewer is one NEON page (DataViewer.jsx): pick a .root, see it as ROOT or as events.
createRoot(document.getElementById('root')).render(<DataViewer />)
