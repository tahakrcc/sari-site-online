// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { data, pages, more, operation, reads, reset } from '../../tests/panelHarness';
import { Health } from '../pages/Health';
import { Feedback } from '../pages/Feedback';
import { Moderation } from '../pages/Moderation';
import { StorePurchases } from '../pages/StorePurchases';
import { Support } from '../pages/Support';

vi.mock('convex/react', () => import('../../tests/panelHarness'));
beforeEach(reset);
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const click = (text: string) => fireEvent.click(screen.getByText(text));
const change = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), {target:{value}});
const stamp = new Date(2025,3,15,12).getTime();
const incident = { _id:'e1', source:'client', context:'liste', appVersion:'1.2.3', firstSeenAt:stamp, lastSeenAt:stamp,
  breadcrumbs:['Katalog açıldı'], occurrences:2, errorName:'Timeout', message:'Örnek olay', playerId:'p' };

it('sağlık sayacını dakikada bir günceller ve ekran kapanınca durdurur', () => {
  vi.useFakeTimers();
  vi.setSystemTime(stamp);
  data['operationalEvents:health'] = {
    incidents:{open:{count:60,truncated:true}},storeFinalization:{failed:{count:1}},push:{failures:{count:2}},
    accountDeletion:{running:{count:3}}, replenishment:{errors:3,lastError:'Yenileme kesildi'}
  };
  const { unmount } = render(<MemoryRouter><Health /></MemoryRouter>);
  expect(screen.getByText('60+')).toBeTruthy();
  expect(screen.getByText('Yenileme kesildi')).toBeTruthy();
  act(() => vi.advanceTimersByTime(60000));
  expect(reads).toHaveBeenCalledWith('operationalEvents:health',{refreshKey:Math.floor(stamp/60000)+1});
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('olaylarda gün ve sürüm birlikte filtrelenir, boş ara sayfadan sonraki sayfa istenir', () => {
  pages['operationalEvents:list'] = {results:[incident],status:'CanLoadMore'};
  render(<MemoryRouter><Health /></MemoryRouter>);
  change('Son görülme','2025-04-15');
  change('Uygulama sürümü','1.2');
  expect(screen.getByText('Katalog açıldı')).toBeTruthy();
  click('Daha fazla');
  expect(more).toHaveBeenCalledWith(20);
  change('Uygulama sürümü','3.5');
  expect(screen.getByText(/Olaylar aranıyor/)).toBeTruthy();
  expect(screen.queryByText('Katalog açıldı')).toBeNull();
});

it('olay notunu iletir, sunucu hatasını gösterir ve çözülenlerde işlemleri gizler', async () => {
  const save = operation('operationalEvents:setStatus').mockRejectedValueOnce(new Error('Not geçersiz'));
  pages['operationalEvents:list'] = {results:[{ ...incident, appVersion:'', acknowledgedAt:stamp, resolutionNote:'Ön inceleme' }]};
  render(<MemoryRouter><Health /></MemoryRouter>);
  expect(screen.getByText('Ön inceleme')).toBeTruthy();
  click('Onayla');
  await screen.findByText('Not geçersiz');
  change('İnceleme notu','Kontrol edildi');
  click('Onayla');
  await screen.findByText('Olay onaylandı.');
  change('Olay durumu','acknowledged');
  expect(screen.queryByText('Onayla')).toBeNull();
  click('Çöz');
  await screen.findByText('Olay çözüldü.');
  expect(save).toHaveBeenLastCalledWith({eventId:'e1',status:'resolved',note:'Kontrol edildi'});
  change('Olay durumu','resolved');
  expect(screen.queryByText('Çöz')).toBeNull();
  expect(screen.queryByLabelText('İnceleme notu')).toBeNull();
});

it('toplu işlemde varsayılan notu ve sayfalama uyarısını kullanır', async () => {
  const resolve = operation('operationalEvents:resolveStale')
    .mockRejectedValueOnce(new Error('Kaynak meşgul')).mockResolvedValueOnce({ resolved:4, hasMore:true });
  render(<MemoryRouter><Health /></MemoryRouter>);
  change('İnceleme notu',' ');
  click('7 günden eski olayları çöz');
  await screen.findByText('Kaynak meşgul');
  click('7 günden eski olayları çöz');
  await screen.findByText(/4 eski olay çözüldü.*yeniden çalıştırabilirsin/);
  expect(resolve).toHaveBeenLastCalledWith({ note:'7 günden uzun süredir tekrarlanmadı' });
});

it('bozuk bildirim kayıtları için onay bekler ve servis sonucunu bildirir', async () => {
  const remove = operation('operationalEvents:removeFailedPushRegistrations')
    .mockRejectedValueOnce(new Error('İşlem reddedildi')).mockResolvedValueOnce({removed:2});
  render(<MemoryRouter><Health /></MemoryRouter>);
  const title = 'Bozuk push kayıtlarını temizle';
  click(title);
  expect(remove).not.toHaveBeenCalled();
  vi.mocked(window.confirm).mockReturnValue(true);
  click(title);
  await screen.findByText('İşlem reddedildi');
  click(title);
  await screen.findByText('2 bozuk cihaz kaydı temizlendi.');
});

const report = {id:'r1', title:'Araç ilanı', kind:'listing', createdAt:stamp, listingActive:true,
  status:'open', target:{id:'p1', username:'ada'}, note:'Açıklama', current:'İlan metni'};
it('ilan şikâyetini onaydan sonra doğru rapor kimliği ve notla kapatır', async () => {
  pages['reports:moderationPaged/reports'] = {results:[report]};
  render(<MemoryRouter><Moderation /></MemoryRouter>);
  change('Karar','removed');
  fireEvent.change(screen.getByRole('textbox'), {target:{value:'  Kural ihlali  '}});
  const save = operation('reports:markListingReviewed');
  click('Sonuçlandır ve bildir');
  expect(save).not.toHaveBeenCalled();
  vi.mocked(window.confirm).mockReturnValue(true);
  click('Sonuçlandır ve bildir');
  await screen.findByText(/İçerik kaldırıldı/);
  expect(save).toHaveBeenCalledWith({reportId:'r1',action:'removed',note:'Kural ihlali'});
  expect(operation('reports:markContentReviewed')).not.toHaveBeenCalled();
});

it('profil uyarısında kaydetme başarısız olursa yeniden deneyebilir', async () => {
  const save = operation('reports:markContentReviewed').mockRejectedValueOnce(new Error('İşlem yapılamadı'));
  pages['reports:moderationPaged/contentReports'] = {results:[{...report,kind:'profile',listingActive:false}]};
  vi.mocked(window.confirm).mockReturnValue(true);
  render(<MemoryRouter><Moderation /></MemoryRouter>);
  change('Karar','warning');
  click('Sonuçlandır ve bildir');
  await screen.findByText('İşlem yapılamadı');
  click('Sonuçlandır ve bildir');
  await screen.findByText(/Uyarı verildi/);
  expect(save).toHaveBeenLastCalledWith({ reportId:'r1',action:'warning',note:undefined });
});

it('arşivde iki kaynağı tarihe göre sıralar ve eski kararın eksik bilgisini gösterir', () => {
  pages['reports:moderationPaged/reports'] = {status:'CanLoadMore',results:[{...report,status:'reviewed',system:true}]};
  pages['reports:moderationPaged/contentReports'] = {results:[{...report,id:'r2',status:'reviewed',createdAt:stamp+1000,
    kind:'profile',title:'Profil',resolutionAction:'no_action',resolvedAt:stamp,resolvedByName:'Ada',resolutionNote:'Kontrol edildi'}]};
  render(<MemoryRouter><Moderation /></MemoryRouter>);
  change('Şikâyet durumu','reviewed');
  expect(screen.getAllByRole('article')[0].textContent).toContain('Kontrol edildi');
  expect(screen.getByText('Karar kaydı yok')).toBeTruthy();
  expect(screen.queryByText('Sonuçlandır ve bildir')).toBeNull();
  more.mockClear();
  click('Daha fazla şikâyet');
  expect(more.mock.calls).toEqual([[30]]);
});

it('geri bildirimi kategori, gün, sürüm ve yorum varlığına göre süzer', () => {
  pages['appFeedback:panelPaged'] = { status:'CanLoadMore',results:[
    {id:'1',rating:4,category:'bug',name:'Ada',playerId:'p',createdAt:stamp,version:'2.1',comment:'Yavaş'},
    {id:'2',rating:3,category:'bug',name:'Ege',createdAt:stamp,version:'2.1'},
  ] };
  render(<MemoryRouter><Feedback /></MemoryRouter>);
  change('Kategori','bug');
  change('Tarih','2025-04-15');
  change('Sürüm','2.1');
  expect(reads).toHaveBeenCalledWith('appFeedback:panelPaged',{category:'bug'});
  expect(screen.getByText('Ege')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.queryByText('Ege')).toBeNull();
  expect(screen.getByText('Ada').getAttribute('href')).toBe('/players/p');
  change('Sürüm','3.0');
  expect(screen.getByText(/Kayıtlar aranıyor/)).toBeTruthy();
  click('Daha fazla geri bildirim');
  expect(more).toHaveBeenCalledWith(30);
});

it('destek aramasında eski oyuncu adını ve okunmamış mesaj sayısını kullanır', () => {
  pages['support:panelThreadsPaged'] = {status:'CanLoadMore',results:[
    {id:'1',status:'closed',playerName:'Deniz',originalName:'Ege',unreadCount:1,createdAt:stamp,updatedAt:stamp},
    {id:'2',status:'open',playerName:'Ada',username:'ada',profileAvailable:true,unreadCount:0,createdAt:stamp,updatedAt:stamp}
  ]};
  render(<MemoryRouter><Support /></MemoryRouter>);
  change('Talep sahibi','@ege');
  change('Talep durumu','unread');
  expect(screen.getByText(/Talep açıldığında Ege/)).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  change('Talep durumu','open');
  expect(screen.getByText(/Talepler aranıyor/)).toBeTruthy();
  click('Daha fazla talep');
  expect(more).toHaveBeenCalledWith(30);
});

it('satın alma toplamlarına iadeyi katmaz ve arama tamamlandığında filtreleri iletir', () => {
  vi.useFakeTimers();
  pages['adminOperations:storePurchasesPaged'] = {results:['failed','pending','completed','not_required'].map((finalizationStatus,i) => ({
    id:String(i),playerId:'p',playerName:'Ada',platform:i ? 'android':'ios',verifiedAt:stamp,
    coins:10,tkTokens:20,status:i ? 'granted':'refunded',finalizationStatus,environment:i ? 'production':'test',
    finalizationError:i ? undefined:'Yeniden dene'
  }))};
  render(<MemoryRouter><StorePurchases /></MemoryRouter>);
  expect(screen.getByText('30 ₺ · 60 TK')).toBeTruthy();
  for (const label of ['Hata','Bekliyor','Tamamlandı','Gerekmedi','İade edildi','Test işlemi']) expect(screen.getByText(label)).toBeTruthy();
  change('Platform filtresi','android');
  change('Durum filtresi','refunded');
  fireEvent.change(screen.getByPlaceholderText(/ürün veya işlem/), {target:{value:' Ada '}});
  expect(screen.getByText(/Diğer eşleşmeler/)).toBeTruthy();
  act(() => vi.advanceTimersByTime(350));
  expect(reads).toHaveBeenCalledWith('adminOperations:storePurchasesPaged',{platform:'android',status:'refunded',search:'Ada'});
});
