import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import './theme.css'
import { useLanguage } from './lib/uiLanguage.js'

function LanguageRoot() {
  useLanguage()
  return <App />
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LanguageRoot />
  </React.StrictMode>,
)
