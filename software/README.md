# TaskMaster PWA

A mobile-first, installable Progressive Web App (PWA) Task Manager designed for Android Chrome and modern browsers.

## Features
- **Core Task Management**: Add, edit, delete, and toggle completion status for tasks.
- **Filtering**: Easily switch between All, Active, and Completed tasks.
- **LocalStorage Persistence**: All tasks persist locally in your browser so your data remains intact across page refreshes and browser re-open sessions.
- **Offline App-Shell Caching**: Uses a Service Worker to cache core application assets for reliable offline loading.
- **Mobile-First Responsive UI**: Clean, accessible design optimized for touch screens and mobile devices.

## Local-Only Storage
TaskMaster operates entirely client-side. There is no backend server, account login, or cloud synchronization. Your tasks are stored securely within your browser's `localStorage` and never leave your device.

## Hosting over HTTPS & Android Chrome Installation
Because Progressive Web App installation standards require a secure context, hosting over HTTPS is necessary for the install prompt to appear.

### Steps to Install on Android Chrome:
1. **Host the `software/` directory** on any static web host with HTTPS enabled (e.g., GitHub Pages, Netlify, Vercel, or a local HTTPS development server).
2. **Open the live URL** in **Android Chrome**.
3. Tap the **Chrome menu** (three vertical dots in the top right corner).
4. Select **"Install app"** or **"Add to Home screen"**.
5. Confirm the prompt. TaskMaster will be installed as a standalone application on your Android device home screen.
