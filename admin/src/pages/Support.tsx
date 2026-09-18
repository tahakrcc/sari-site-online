import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useEffect, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';

export function Support() {
  const threadPage = usePaginatedQuery(api.support.allThreadsPaged, {}, { initialNumItems: 30 });
  const threads = threadPage.results;
  const [selected, setSelected] = useState<Id<'supportThreads'>>();
  const thread = useQuery(api.support.getThread, selected ? { threadId: selected } : 'skip');
  const send = useMutation(api.support.sendMessage);
  const closeThread = useMutation(api.support.closeThread);
  const markRead = useMutation(api.support.markRead);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (selected) void markRead({ threadId: selected });
  }, [selected, markRead]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!thread || thread.status === 'closed') return;
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    try {
      await send({ threadId: thread._id, text: value });
      setText('');
    } finally {
      setBusy(false);
    }
  };

  const close = async () => {
    if (!thread || thread.status === 'closed') return;
    if (!window.confirm('Bu destek talebi kapatılsın mı?')) return;
    setBusy(true);
    try {
      await closeThread({ threadId: thread._id });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="split">
      <section className="card">
        <h2>Destek Talepleri</h2>
        {threads.map((item) => (
          <button key={item.id} className="list-row" onClick={() => setSelected(item.id)}>
            <strong>{item.playerName}{item.status === 'closed' ? ' · KAPATILDI' : ''}</strong>
            <span>{item.lastMessage?.text ?? 'Mesaj yok'}{item.unreadCount ? ` · ${item.unreadCount} yeni` : ''}</span>
          </button>
        ))}
        {threadPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => threadPage.loadMore(30)}>Daha fazla yükle</button> : null}
        {threadPage.status === 'LoadingMore' ? <p className="muted">Daha fazla talep yükleniyor…</p> : null}
      </section>
      <section className="card">
        <h2>{thread?.playerName ?? 'Bir talep seç'}</h2>
        <div className="messages">
          {thread?.messages.map((message) => (
            <div key={message.id} className={message.senderRole === 'admin' ? 'message mine' : 'message'}>{message.text}</div>
          ))}
        </div>
        {thread?.status === 'closed' ? (
          <p><strong>Bu talep kapatıldı.</strong> Geçmiş mesajlar yönetici panelinde saklanır.</p>
        ) : thread ? (
          <form onSubmit={submit}>
            <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={500} placeholder="Yanıtını yaz" />
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn primary" type="submit" disabled={busy || !text.trim()}>Yanıtla</button>
              <button className="btn" type="button" disabled={busy} onClick={close}>Talebi Kapat</button>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
