import React from 'react'
import {createRoot} from 'react-dom/client'
import './style.css'
import App from './App'
import {Environment} from '../wailsjs/runtime/runtime'

const container = document.getElementById('root')

const root = createRoot(container!)

async function renderApp() {
    try {
        const environment = await Environment()
        document.documentElement.classList.toggle('platform-macos', environment.platform === 'darwin')
    } catch {
        // Keep browser-only development usable when the Wails runtime is unavailable.
    }

    root.render(
        <React.StrictMode>
            <App/>
        </React.StrictMode>
    )
}

void renderApp()
