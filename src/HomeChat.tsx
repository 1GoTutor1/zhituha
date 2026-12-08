import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';

type ChatMessage = { id: number; nickname: string; body: string; created_at: string };
type ChatResponse = {
  error?: string;
  messages?: ChatMessage[];
  message?: ChatMessage | null;
  muted?: boolean;
  muted_until?: string | null;
  mute_reason?: string | null;
  retry_after?: number | null;
};
type TelegramWindow = Window & { Telegram?: { WebApp?: { initData?: string } } };

const MAX_MESSAGES = 500;
const CHAT_POLL_MS = 5_000;

export default function HomeChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mutedUntil, setMutedUntil] = useState<string | null>(null);
  const [muteReason, setMuteReason] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const firstLoadRef = useRef(true);

  const request = async (payload: Record<string, unknown>): Promise<ChatResponse> => {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        init_data: (window as TelegramWindow).Telegram?.WebApp?.initData || '',
      }),
    });
    const result = await response.json() as ChatResponse;
    if (!response.ok) {
      const error = new Error(result.error || 'Не удалось выполнить запрос чата') as Error & { details?: ChatResponse };
      error.details = result;
      throw error;
    }
    return result;
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (!active || pending || document.visibilityState === 'hidden') return;
      pending = true;
      if (firstLoadRef.current) setLoading(true);
      try {
        const result = await request({ action: 'history' });
        if (!active) return;
        setMessages(Array.isArray(result.messages) ? result.messages.slice(-MAX_MESSAGES) : []);
        setMuted(Boolean(result.muted));
        setMutedUntil(result.muted_until || null);
        setMuteReason(result.mute_reason || null);
        setLoadError('');
        firstLoadRef.current = false;
      } catch (error) {
        if (!active) return;
        const details = (error as Error & { details?: ChatResponse }).details;
        if (details?.muted) {
          setMuted(true);
          setMutedUntil(details.muted_until || null);
          setMuteReason(details.mute_reason || null);
        }
        setLoadError(error instanceof Error ? error.message : 'Не удалось загрузить чат');
      } finally {
        pending = false;
        if (active) setLoading(false);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), CHAT_POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [open]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || !nearBottomRef.current) return;
    list.scrollTop = list.scrollHeight;
  }, [messages]);

  const send = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending || muted) return;
    setSending(true);
    setNotice('');
    try {
      const result = await request({ action: 'send', message });
      if (result.message) {
        nearBottomRef.current = true;
        setMessages(previous => [...previous, result.message!].slice(-MAX_MESSAGES));
      }
      setDraft('');
    } catch (error) {
      const details = (error as Error & { details?: ChatResponse }).details;
      if (details?.muted) {
        setMuted(true);
        setMutedUntil(details.muted_until || null);
        setMuteReason(details.mute_reason || null);
      }
      const retry = Number(details?.retry_after || 0);
      setNotice(retry > 0 ? `${error instanceof Error ? error.message : 'Подожди'} · ${retry} сек.` : error instanceof Error ? error.message : 'Не удалось отправить сообщение');
    } finally {
      setSending(false);
    }
  };

  const formatTime = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="home-chat-widget">
      {open && <section className="home-chat-panel" aria-label="Общий чат игры">
        <header className="home-chat-header">
          <div><MessageCircle size={18} /><span><b>Общий чат</b><small>Последние {MAX_MESSAGES} сообщений</small></span></div>
          <button type="button" aria-label="Закрыть чат" onClick={() => setOpen(false)}><X size={19} /></button>
        </header>
        {muted && <div className="home-chat-muted" role="status">
          <b>Тебе выдали мут{mutedUntil ? ` до ${new Date(mutedUntil).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}` : ' навсегда'}</b>
          {muteReason && <span>{muteReason}</span>}
        </div>}
        <div
          className="home-chat-messages"
          ref={listRef}
          onScroll={event => {
            const element = event.currentTarget;
            nearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
          }}
          aria-live="polite"
        >
          {loading && messages.length === 0 && <p className="home-chat-empty">Загружаю сообщения…</p>}
          {!loading && messages.length === 0 && !loadError && <p className="home-chat-empty">Пока тихо. Напиши первым.</p>}
          {messages.map(message => <article className="home-chat-message" key={message.id}>
            <div><b>{message.nickname}</b><time>{formatTime(message.created_at)}</time></div>
            <p>{message.body}</p>
          </article>)}
          {loadError && <p className="home-chat-error" role="alert">{loadError}</p>}
        </div>
        <form className="home-chat-compose" onSubmit={send}>
          {notice && <p role="alert">{notice}</p>}
          <div>
            <textarea
              value={draft}
              onChange={event => { setDraft(event.target.value.slice(0, 280)); setNotice(''); }}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(event); }
              }}
              placeholder={muted ? 'Отправка недоступна' : 'Сообщение…'}
              aria-label="Сообщение в общий чат"
              maxLength={280}
              rows={2}
              disabled={muted || sending}
            />
            <button type="submit" aria-label="Отправить сообщение" disabled={muted || sending || !draft.trim()}><Send size={17} /></button>
          </div>
          <small>{draft.length}/280 · не чаще раза в 3 секунды</small>
        </form>
      </section>}
      <button className={'home-chat-toggle' + (open ? ' is-open' : '')} type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-label={open ? 'Свернуть чат' : 'Открыть общий чат'}>
        {open ? <X size={21} /> : <><MessageCircle size={21} /><span>Чат</span></>}
      </button>
    </div>
  );
}
