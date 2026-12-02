type MessageCallback = (payload: any) => void;
type StatusCallback = (connected: boolean) => void;

interface StompFrame {
  command: string;
  headers: Record<string, string>;
  body: string;
}

const getWsUrl = (): string => {
  const configured = import.meta.env.VITE_WS_URL;
  if (configured) return configured;

  const apiBase = import.meta.env.VITE_API_BASE_URL;
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const cleaned = apiBase.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
    return cleaned.replace(/^http/i, 'ws') + '/ws';
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
};

class SupportSocketService {
  private ws: WebSocket | null = null;
  private isConnected = false;
  private isConnecting = false;
  private forcedClose = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = 5000;
  private subCounter = 0;
  private subscriptions = new Map<
    string,
    { destination: string; callback: MessageCallback }
  >();
  private statusListeners = new Set<StatusCallback>();

  private notifyStatus(connected: boolean) {
    this.statusListeners.forEach((cb) => cb(connected));
  }

  private serializeFrame(
    command: string,
    headers: Record<string, string>,
    body = ''
  ): string {
    let frame = `${command}\n`;
    for (const [key, value] of Object.entries(headers)) {
      frame += `${key}:${value}\n`;
    }
    frame += `\n${body}\x00`;
    return frame;
  }

  private parseFrames(data: string): StompFrame[] {
    const frames: StompFrame[] = [];
    for (const raw of data.split('\x00')) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const lines = trimmed.split('\n');
      const command = lines[0].trim();
      if (!command) continue;

      const headers: Record<string, string> = {};
      let i = 1;
      while (i < lines.length && lines[i].trim() !== '') {
        const line = lines[i];
        const idx = line.indexOf(':');
        if (idx !== -1) {
          headers[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
        i++;
      }
      const body = lines.slice(i + 1).join('\n').trim();
      frames.push({ command, headers, body });
    }
    return frames;
  }

  public onStatusChange(cb: StatusCallback): () => void {
    this.statusListeners.add(cb);
    cb(this.isConnected);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  public connect(): void {
    const token = localStorage.getItem('uyol_access_token');
    if (!token || this.isConnected || this.isConnecting) return;

    this.forcedClose = false;
    this.isConnecting = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    try {
      const wsUrl = `${getWsUrl()}?token=${encodeURIComponent(token)}`;
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        const connectFrame = this.serializeFrame('CONNECT', {
          'accept-version': '1.1,1.2',
          'heart-beat': '15000,15000',
          Authorization: `Bearer ${token}`,
        });
        this.ws?.send(connectFrame);
      };

      this.ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        const frames = this.parseFrames(event.data);
        for (const frame of frames) {
          if (frame.command === 'CONNECTED') {
            this.isConnected = true;
            this.isConnecting = false;
            this.reconnectDelay = 5000;
            this.notifyStatus(true);
            this.subscriptions.forEach((sub, id) => {
              this.sendSubscribe(id, sub.destination);
            });
          } else if (frame.command === 'MESSAGE') {
            const subId = frame.headers.subscription;
            const sub = subId ? this.subscriptions.get(subId) : undefined;
            if (sub) {
              try {
                sub.callback(JSON.parse(frame.body));
              } catch {
                sub.callback(frame.body);
              }
            }
          }
        }
      };

      this.ws.onerror = () => {
        // Handled cleanly by onclose reconnect backoff
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.isConnecting = false;
        this.notifyStatus(false);

        if (!this.forcedClose && this.subscriptions.size > 0) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, 30000);
            this.connect();
          }, this.reconnectDelay);
        }
      };
    } catch {
      this.isConnecting = false;
      this.notifyStatus(false);
    }
  }

  public disconnect(): void {
    this.forcedClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore close error
      }
      this.ws = null;
    }
    this.isConnected = false;
    this.isConnecting = false;
    this.notifyStatus(false);
  }

  private sendSubscribe(id: string, destination: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      this.serializeFrame('SUBSCRIBE', {
        id,
        destination,
        ack: 'auto',
      })
    );
  }

  public subscribe(destination: string, callback: MessageCallback): string {
    const id = `admin-sub-${this.subCounter++}`;
    this.subscriptions.set(id, { destination, callback });
    if (this.isConnected) {
      this.sendSubscribe(id, destination);
    }
    return id;
  }

  public unsubscribe(id?: string | null): void {
    if (!id || !this.subscriptions.has(id)) return;
    if (this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(this.serializeFrame('UNSUBSCRIBE', { id }));
    }
    this.subscriptions.delete(id);
  }
}

export const supportSocket = new SupportSocketService();
