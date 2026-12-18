import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AppProvider } from './lib/store'
import { configured } from './lib/supabase'
import './styles.css'
import { installAutoCap } from './lib/autocap'

installAutoCap()

function NotConfigured() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <h2>Chưa cấu hình Supabase</h2>
        <p>Thiếu biến môi trường <code>VITE_SUPABASE_URL</code> và <code>VITE_SUPABASE_ANON_KEY</code>.</p>
        <p className="muted">Khi chạy trên máy: tạo tệp <code>.env</code> theo mẫu <code>.env.example</code>. Trên Vercel: Settings → Environment Variables, sau đó Redeploy.</p>
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {configured ? (
      <BrowserRouter>
        <AppProvider>
          <App />
        </AppProvider>
      </BrowserRouter>
    ) : <NotConfigured />}
  </React.StrictMode>,
)
