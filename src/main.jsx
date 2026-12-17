import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import App from './App'
import { NetworkManager } from './components/network/NetworkManager'
import { queryClient } from './lib/queryClient'
import './styles/global.css'
import './index.css'
import { reloadOnceForNewVersion } from './lib/chunkRecovery'

// Nouvelle version déployée pendant que l'onglet était ouvert : les anciens fichiers n'existent plus → on recharge une fois.
window.addEventListener('vite:preloadError', (e) => { if (reloadOnceForNewVersion()) e.preventDefault() })

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <NetworkManager />
      <Toaster
        position="top-right"
        gutter={10}
        containerStyle={{ top: 16, right: 16 }}
        toastOptions={{
          duration: 4000,
          style: {
            background: '#0B0B0D',
            color: '#FFFFFF',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 14,
            padding: '12px 16px',
            fontSize: 14,
            fontWeight: 500,
            lineHeight: '20px',
            letterSpacing: '-0.005em',
            maxWidth: 380,
            boxShadow: '0 12px 32px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.25)',
          },
          success: { duration: 3000, iconTheme: { primary: '#34D399', secondary: '#0B0B0D' } },
          error: { duration: 5000, iconTheme: { primary: '#F87171', secondary: '#0B0B0D' } },
        }}
      />
    </QueryClientProvider>
  </React.StrictMode>
window.__BUILD__ = '1797509843'
