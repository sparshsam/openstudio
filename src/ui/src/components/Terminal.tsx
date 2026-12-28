import { useEffect, useRef } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

export function TerminalView({ sessionId, live }: { sessionId: string; live: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const term = new XTerm({
      convertEol: true,
      cursorBlink: live,
      disableStdin: !live,
      fontFamily: "'Geist Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
      fontSize: 12,
      lineHeight: 1.35,
      scrollback: 5000,
      theme: { background: '#0d0d0d', foreground: '#e5e5e5', cursor: '#B45309', selectionBackground: 'rgba(180,83,9,0.35)' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    try {
      fit.fit();
    } catch {
      /* container may be hidden */
    }
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/v1/terminals/${encodeURIComponent(sessionId)}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type?: string; data?: string; message?: string };
        if (msg.type === 'history') {
          term.clear();
          term.write(msg.data ?? '');
        } else if (msg.type === 'data') {
          term.write(msg.data ?? '');
        } else if (msg.type === 'error') {
          term.writeln(`\r\n[terminal error] ${msg.message ?? 'unknown'}`);
        }
      } catch {
        /* ignore malformed frame */
      }
    };
    const inputSub = term.onData((data) => {
      if (live && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });
    const sendResize = () => {
      try {
        fit.fit();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
        }
      } catch {
        /* ignore */
      }
    };
    const observer = new ResizeObserver(() => sendResize());
    observer.observe(el);
    const onOpen = () => sendResize();
    ws.addEventListener('open', onOpen);
    return () => {
      observer.disconnect();
      ws.removeEventListener('open', onOpen);
      inputSub.dispose();
      ws.close();
      term.dispose();
    };
  }, [sessionId, live]);

  return <div className="terminal-wrap" ref={containerRef} role="region" aria-label="Live process stream" />;
}
