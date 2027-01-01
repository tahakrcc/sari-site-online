import { useState, type FormEvent } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';

const lira = (amount: number) => `${Math.round(amount).toLocaleString('tr-TR')} ₺`;
const bands = ['1 milyon ₺ ve altı', '1–3 milyon ₺', '3–5 milyon ₺', '5 milyon ₺ üzeri'];

export function SystemSeller() {
  const saved = useQuery(api.systemSeller.getSettings, {});
  const cases = useQuery(api.systemSeller.activeCases, {});
  const conversations = useQuery(api.systemSeller.conversations, {});
  const inspections = useQuery(api.systemSeller.pendingInspections, {});
  const history = usePaginatedQuery(api.systemSeller.actionsPaged, {}, { initialNumItems: 30 });
  const save = useMutation(api.systemSeller.saveSettings);
  const setMode = useMutation(api.systemSeller.setMode);
  const respondOffer = useMutation(api.offers.respond);
  const respondTrade = useMutation(api.tradeOffers.respond);
  const sendPreset = useMutation(api.messaging.sendPreset);
  const [draft, setDraft] = useState<typeof saved>(undefined);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [counterAmounts, setCounterAmounts] = useState<Record<string, string>>({});
  const [selectedConversation, setSelectedConversation] = useState<{ threadId: Id<'messageThreads'>; listingGameId: string } | null>(null);
  const messages = usePaginatedQuery(api.systemSeller.conversationDetail,
    selectedConversation ?? 'skip', { initialNumItems: 30 });
  if (!saved) return <p className="muted">Sistem Satıcısı yükleniyor…</p>;
  const settings = draft ?? saved;
  const patch = (changes: Partial<typeof saved>) => setDraft({ ...settings, ...changes });
  const setBand = (index: number, key: 'firstCounterPercent' | 'floorPercent' | 'maxLossPercent', value: number) =>
    patch({ bands: settings.bands.map((band, i) => i === index ? { ...band, [key]: value } : band) });
  const submit = (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setNotice('');
    void save({ settings }).then(() => { setDraft(undefined); setNotice('Ayarlar kaydedildi.'); })
      .catch(error => setNotice(error instanceof Error ? error.message : 'Ayarlar kaydedilemedi.'))
      .finally(() => setBusy(false));
  };
  const manual = async (listingGameId: string, run: () => Promise<unknown>) => {
    setBusy(true); setNotice('');
    try { await setMode({ listingGameId, mode: 'manual' }); await run(); setNotice('İşlem tamamlandı. Görüşme yönetici kontrolünde.'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'İşlem tamamlanamadı.'); }
    finally { setBusy(false); }
  };
  return <>
    <p className="muted">Sistem Pazarı ilanlarına gelen teklif, takas ve ekspertiz isteklerini yönetir. Yeni kurulmuş ayarlar kapalı ve deneme modunda başlar. İlan bazında devraldığınız görüşmeye bot yeniden müdahale etmez.</p>
    {notice && <div className="card" role="status">{notice}</div>}
    <form className="card form" onSubmit={submit}>
      <h2>Sistem Satıcısı ayarları</h2>
      <label className="checkline"><input type="checkbox" checked={settings.enabled} onChange={e => patch({ enabled: e.target.checked })} />Otomatik satıcı açık</label>
      <label className="checkline"><input type="checkbox" checked={settings.dryRun} onChange={e => patch({ dryRun: e.target.checked })} />Deneme modu (işlem yapmaz)</label>
      <label className="checkline"><input type="checkbox" checked={settings.autoInspection} onChange={e => patch({ autoInspection: e.target.checked })} />Ekspertiz isteğini yaklaşık 3 saniyede onayla</label>
      <label className="checkline"><input type="checkbox" checked={settings.tradeAutoAccept} onChange={e => patch({ tradeAutoAccept: e.target.checked })} />Uygun takası otomatik kabul et</label>
      <div className="row2">
        <label>En erken mesaj/teklif yanıtı (sn)<input type="number" min="0" step="1" value={settings.minimumReplySeconds} onChange={e => patch({ minimumReplySeconds: Number(e.target.value) })} /></label>
        <label>En geç mesaj/teklif yanıtı (sn)<input type="number" min="0" step="1" value={settings.maximumReplySeconds} onChange={e => patch({ maximumReplySeconds: Number(e.target.value) })} /></label>
        <label>Reddedilen teklif sonrası takip sayısı<input type="number" min="0" step="1" value={settings.followupLimit} onChange={e => patch({ followupLimit: Number(e.target.value) })} /></label>
      </div>
      <p className="muted">Örnek: 10 ve 30 girersen bot her yanıtı 10–30 saniye arasında zamanlar. 0 ve 0 girersen bekleme koymadan yanıtı sıraya alır. Takip sayısı 0 olursa reddedilen teklif için yeniden yazmaz; 2 olursa en fazla iki kez, altışar saat arayla yazar. En geç süre en erken süreden küçük olamaz.</p>
      <h3>Fiyat bantları</h3>
      <p className="muted">Bant, ilandaki fiyatla seçilir. İlk karşı teklif ilan fiyatından hesaplanır. Kabul tabanı; ilan fiyatı, piyasa değeri ve varsa son alış fiyatına göre hesaplanan üç sınırın en yükseğidir. Örnek: ilan ve piyasa değeri 1.000.000 ₺, ilk karşı teklif %90, en düşük kabul %85 ise bot 900.000 ₺ karşı teklif verir ve 850.000 ₺ altına inmez. Son alış 900.000 ₺ ve azami zarar %15 ise zarar tabanı 765.000 ₺ olur; yüksek olan 850.000 ₺ geçerlidir. İlk karşı teklif oranı en düşük kabul oranından küçük olamaz.</p>
      {settings.bands.map((band, i) => <div className="row2" key={i}>
        <strong>{bands[i]}</strong>
        <label>İlk karşı teklif (%)<input type="number" min="0" max="100" step="any" value={band.firstCounterPercent} onChange={e => setBand(i, 'firstCounterPercent', Number(e.target.value))} /></label>
        <label>En düşük kabul (%)<input type="number" min="0" max="100" step="any" value={band.floorPercent} onChange={e => setBand(i, 'floorPercent', Number(e.target.value))} /></label>
        <label>Azami zarar (%)<input type="number" min="0" max="100" step="any" value={band.maxLossPercent} onChange={e => setBand(i, 'maxLossPercent', Number(e.target.value))} /></label>
      </div>)}
      <button type="submit" className="primary" disabled={busy}>Ayarları kaydet</button>
    </form>
    <section className="card"><h2>Açık fiyat teklifleri</h2>
      {!cases?.offers.length && <p className="muted">Açık teklif yok.</p>}
      {cases?.offers.map(offer => <div className="card" key={offer.id}>
        <strong>{offer.buyerName}</strong> · {lira(offer.askingPrice)} ilan · {lira(offer.amount)} teklif
        {offer.counterAmount !== undefined && <> · {lira(offer.counterAmount)} karşı teklif</>}
        <p className="muted">{offer.listingGameId} · {offer.status} · {offer.mode === 'manual' ? 'Yönetici kontrolünde' : 'Otomatik'}</p>
        <button disabled={busy} onClick={() => void manual(offer.listingGameId, async () => {})}>Görüşmeyi devral</button>{' '}
        {offer.status === 'countered' && <button disabled={busy} onClick={() => void manual(offer.listingGameId, () => respondOffer({ offerId: offer.id, action: 'withdraw_counter' }))}>Botun karşı teklifini geri çek</button>}{' '}
        {offer.status === 'pending' && <>
          <button disabled={busy} onClick={() => void manual(offer.listingGameId, () => respondOffer({ offerId: offer.id, action: 'accept' }))}>Teklifi kabul et</button>{' '}
          <input aria-label="Manuel karşı teklif tutarı" type="number" min={offer.amount + 1} max={offer.askingPrice} placeholder="Karşı teklif ₺" value={counterAmounts[offer.id] ?? ''} onChange={e => setCounterAmounts(current => ({ ...current, [offer.id]: e.target.value }))} />{' '}
          <button disabled={busy || !counterAmounts[offer.id]} onClick={() => void manual(offer.listingGameId, () => respondOffer({ offerId: offer.id, action: 'counter', counterAmount: Number(counterAmounts[offer.id]) }))}>Karşı teklif gönder</button>
        </>}
      </div>)}
    </section>
    <section className="card"><h2>Açık takas teklifleri</h2>
      {!cases?.trades.length && <p className="muted">Açık takas yok.</p>}
      {cases?.trades.map(trade => <div className="card" key={trade.id}>
        <strong>{trade.proposerName}</strong> · {trade.offeredVehicleTitle} ({lira(trade.offeredVehicleValue)}) + {lira(trade.cashAmount)}
        {trade.counterCashAmount !== undefined && <> · karşı nakit {lira(trade.counterCashAmount)}</>}
        <p className="muted">{trade.listingGameId} · {trade.status} · {trade.mode === 'manual' ? 'Yönetici kontrolünde' : 'Otomatik'}</p>
        <button disabled={busy} onClick={() => void manual(trade.listingGameId, async () => {})}>Görüşmeyi devral</button>{' '}
        {trade.status === 'countered' && <button disabled={busy} onClick={() => void manual(trade.listingGameId, () => respondTrade({ tradeOfferId: trade.id, action: 'withdraw_counter' }))}>Karşı teklifi geri çek</button>}{' '}
        {trade.status === 'pending' && <>
          <button disabled={busy} onClick={() => void manual(trade.listingGameId, () => respondTrade({ tradeOfferId: trade.id, action: 'accept' }))}>Takası kabul et</button>{' '}
          <input aria-label="Manuel nakit farkı" type="number" min="0" max="1000000000" placeholder="Nakit farkı ₺" value={counterAmounts[trade.id] ?? ''} onChange={e => setCounterAmounts(current => ({ ...current, [trade.id]: e.target.value }))} />{' '}
          <button disabled={busy || !counterAmounts[trade.id]} onClick={() => void manual(trade.listingGameId, () => respondTrade({ tradeOfferId: trade.id, action: 'counter', counterCashAmount: Number(counterAmounts[trade.id]) }))}>Karşı teklif gönder</button>
        </>}
      </div>)}
    </section>
    <section className="card"><h2>Bekleyen ekspertiz izinleri</h2>
      {!inspections?.length && <p className="muted">Bekleyen izin isteği yok.</p>}
      {inspections?.map(request => <div className="card" key={`${request.listingGameId}-${request.buyerName}`}>
        <strong>{request.buyerName}</strong> · {request.listingGameId} · {new Date(request.requestedAt).toLocaleString('tr-TR')}
        {request.threadId && <button disabled={busy} onClick={() => void manual(request.listingGameId,
          () => sendPreset({ threadId: request.threadId!, listingGameId: request.listingGameId, presetId: 'inspection_allowed' }))}>İzni manuel ver</button>}
      </div>)}
    </section>
    <section className="card"><h2>Mesajlar ve devralma</h2>
      {!conversations?.length && <p className="muted">Sistem Pazarı için yakın tarihli sohbet yok.</p>}
      {conversations?.map(chat => <div className="card" key={chat.threadId}>
        <strong>{chat.buyerName}</strong> · {chat.listingGameId} · {chat.mode === 'manual' ? 'Yönetici kontrolünde' : 'Otomatik'}
        <p>{chat.lastMessage}</p><p className="muted">{new Date(chat.lastMessageAt).toLocaleString('tr-TR')}</p>
        <button onClick={() => setSelectedConversation(selectedConversation?.threadId === chat.threadId ? null : { threadId: chat.threadId, listingGameId: chat.listingGameId })}>{selectedConversation?.threadId === chat.threadId ? 'Mesajları kapat' : 'Mesaj geçmişini gör'}</button>{' '}
        {selectedConversation?.threadId === chat.threadId && <div className="card">
          {messages.results.map((message, i) => <p key={`${message.sentAt}-${i}`}><strong>{message.senderName}</strong> · {new Date(message.sentAt).toLocaleString('tr-TR')}<br />{message.text}</p>)}
          {messages.status === 'CanLoadMore' && <button onClick={() => messages.loadMore(30)}>Daha eski mesajları göster</button>}
        </div>}
        <button disabled={busy} onClick={() => void manual(chat.listingGameId, async () => {})}>Görüşmeyi devral</button>{' '}
        <button disabled={busy} onClick={() => void manual(chat.listingGameId, () => sendPreset({ threadId: chat.threadId, listingGameId: chat.listingGameId, presetId: 'some_negotiation' }))}>Biraz pazarlık olur</button>{' '}
        <button disabled={busy} onClick={() => void manual(chat.listingGameId, () => sendPreset({ threadId: chat.threadId, listingGameId: chat.listingGameId, presetId: 'send_offer' }))}>Teklif iste</button>{' '}
        <button disabled={busy} onClick={() => void manual(chat.listingGameId, () => sendPreset({ threadId: chat.threadId, listingGameId: chat.listingGameId, presetId: 'seller_thanks' }))}>Teşekkür et</button>
      </div>)}
    </section>
    <section className="card"><h2>Karar ve işlem kayıtları</h2>
      {history.results.map((action, index) => <div key={`${action.createdAt}-${index}`} className="card">
        <strong>{new Date(action.createdAt).toLocaleString('tr-TR')}</strong> · {action.listingGameId} · {action.kind} · {action.outcome}
        {action.amount !== undefined && <> · {lira(action.amount)}</>}
        <p>{action.reason}</p>
      </div>)}
      {history.status === 'CanLoadMore' && <button onClick={() => history.loadMore(30)}>Daha fazla göster</button>}
    </section>
  </>;
}
