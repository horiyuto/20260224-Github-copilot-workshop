import { useEffect, useRef, useState, useCallback } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import './App.css';

type SessionState = 'stopped' | 'running' | 'error';
type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

function App() {
  const termRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [sessionState, setSessionState] = useState<SessionState>('stopped');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');

  // WebSocket 接続
  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    setConnectionStatus('connecting');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current === ws) {
        setConnectionStatus('connected');
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'output') {
          terminalRef.current?.write(msg.payload);
        } else if (msg.type === 'status') {
          // サーバーからの status メッセージに基づいて UI 状態を更新
          if (msg.state === 'running') {
            setSessionState('running');
          } else if (msg.state === 'stopped') {
            setSessionState('stopped');
          } else if (msg.state === 'error') {
            setSessionState('error');
            terminalRef.current?.write(`\r\n\x1b[31m[Error] ${msg.payload}\x1b[0m\r\n`);
          }
        }
      } catch (e) {
        console.error('Failed to parse message:', e);
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        setConnectionStatus('disconnected');
        setSessionState('stopped');
        wsRef.current = null;
      }
    };

    ws.onerror = () => {
      if (wsRef.current === ws) {
        setConnectionStatus('disconnected');
        wsRef.current = null;
      }
    };
  }, []);

  // ターミナル初期化
  useEffect(() => {
    if (!termRef.current) return;

    const terminal = new Terminal({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: "'Cascadia Code', 'Fira Code', 'Consolas', monospace",
      theme: {
        background: '#1e1e1e',
        foreground: '#d4d4d4',
        cursor: '#d4d4d4',
      },
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(termRef.current);
    fitAddon.fit();

    terminalRef.current = terminal;
    fitAddonRef.current = fitAddon;

    // ターミナル入力 → WebSocket
    terminal.onData((data) => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', payload: data }));
      }
    });

    // リサイズ対応
    const handleResize = () => {
      fitAddon.fit();
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'resize',
          cols: terminal.cols,
          rows: terminal.rows,
        }));
      }
    };
    window.addEventListener('resize', handleResize);

    // WebSocket 接続開始
    connect();

    return () => {
      window.removeEventListener('resize', handleResize);
      terminal.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
      const ws = wsRef.current;
      if (ws) {
        wsRef.current = null;
        ws.close();
      }
    };
  }, [connect]);

  // セッション開始
  const startSession = () => {
    const ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) return;
    const terminal = terminalRef.current;
    ws.send(JSON.stringify({
      type: 'session',
      action: 'start',
      cols: terminal?.cols ?? 120,
      rows: terminal?.rows ?? 40,
    }));
    // 注意: sessionState は楽観的に更新しない。サーバーからの status メッセージを待つ
  };

  // セッション停止
  const stopSession = () => {
    const ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'session', action: 'stop' }));
  };

  // 接続状態インジケータの色
  const statusColor = {
    disconnected: '#f44336',
    connecting: '#ff9800',
    connected: '#4caf50',
  }[connectionStatus];

  return (
    <div className="app">
      <div className="toolbar">
        <div className="toolbar-left">
          <h1 className="title">Copilot Web Relay</h1>
          <span className="status-indicator" style={{ backgroundColor: statusColor }} />
          <span className="status-text">{connectionStatus}</span>
        </div>
        <div className="toolbar-right">
          {sessionState !== 'running' ? (
            <button
              className="btn btn-start"
              onClick={startSession}
              disabled={connectionStatus !== 'connected'}
            >
              Start Session
            </button>
          ) : (
            <button className="btn btn-stop" onClick={stopSession}>
              Stop Session
            </button>
          )}
        </div>
      </div>
      <div className="terminal-container" ref={termRef} />
    </div>
  );
}

export default App;
