# Copilot Web Relay

ブラウザから GitHub Copilot CLI にアクセスできる Web アプリケーション。

## アーキテクチャ

```
Browser (React/xterm.js) ←→ WebSocket ←→ Backend (FastAPI) ←→ PTY ←→ Copilot CLI
```

## セットアップ

### Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

開発時は http://localhost:5173 でアクセスしてください。Vite が WebSocket リクエストをバックエンド（port 8000）にプロキシします。

### E2E テスト

```bash
cd e2e
npm install
npx playwright install chromium
npm test
```

## 使い方

1. バックエンドとフロントエンドを起動
2. ブラウザで http://localhost:5173 を開く
3. 接続状態が "connected"（緑色）になることを確認
4. "Start Session" をクリックして Copilot CLI セッションを開始
5. ターミナルに Copilot CLI の出力が表示される
6. ターミナルに直接入力して Copilot とやり取り
7. "Stop Session" で終了
