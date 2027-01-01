// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { data, pages, more, reads, operation, reset, connection } from '../../tests/panelHarness';
import { Players } from '../pages/Players';

vi.mock('convex/react', () => import('../../tests/panelHarness'));

const player = { id: 'p', username: 'ada', displayName: 'Ada', role: 'player', locale: 'tr', city: 'Ankara', createdAt: 1 };
const detail = {
  account: player, wallet: { balance: 1200 }, progress: { level: 4, xp: 300, nextLevelXp: 500, achievements: 2, maxLevel: 8 },
  stats: { purchaseCount: 2, saleCount: 1, totalTradeVolume: 8000, totalProfit: 250, followerCount: 3, rating: 4.6 },
};
const catalog = { id: 'c1', brand: 'Test', model: 'Bir', years: [2021,2020] };
beforeEach(() => {
  reset();
  data['players:me'] = { id: 'owner', role: 'owner' };
  data['adminPanel:playerDetail'] = detail;
  data['adminOperations:catalogOptions'] = [catalog];
  data['releaseFeatures:publicState'] = { capabilities: ['gamePresence'] };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function open(path = '/players/p') {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/players/:playerId?" element={<Players />} />
  </Routes></MemoryRouter>);
}
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const click = (name: string | RegExp) => fireEvent.click(button(name));
const tab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const note = () => change('İşlem notu', '  Test gerekçesi  ');

it('liste hesap durumlarını ayırır, arama durduktan sonra filtreyi iletir', () => {
  vi.useFakeTimers();
  pages['adminPanel:playersPaged'] = { status: 'CanLoadMore', results: [
    { ...player, balance: 1 }, { ...player, id: 'x', banPermanent: true }, { ...player, id: 'a', role: 'admin', galleryName: 'B' }
  ] };
  connection.isWebSocketConnected = false;
  open('/players');
  for (const value of ['Bağlantı bekleniyor','Uzaklaştırıldı','Hesap açık','admin']) expect(screen.getByText(value)).toBeTruthy();
  click('Daha fazla oyuncu yükle');
  expect(more).toHaveBeenCalledWith(50);
  const search = screen.getByPlaceholderText(/şehir veya galeri/);
  fireEvent.change(search, { target: { value: 'Ad' } });
  act(() => vi.advanceTimersByTime(200));
  fireEvent.change(search, { target: { value: ' Ada ' } });
  act(() => vi.advanceTimersByTime(349));
  expect(screen.getByText(/Oyuncular yükleniyor/)).toBeTruthy();
  act(() => vi.advanceTimersByTime(1));
  expect(reads).toHaveBeenCalledWith('adminPanel:playersPaged', { search: 'Ada' });
  expect(reads).not.toHaveBeenCalledWith('adminPanel:playersPaged', { search: 'Ad' });
});

it('kayıt bulunamadığında listeye döner, yüklenirken boş sonuç göstermez', () => {
  data['adminPanel:playerDetail'] = undefined;
  open();
  expect(screen.getByText(/bilgileri yükleniyor/)).toBeTruthy();
  cleanup();
  data['adminPanel:playerDetail'] = null;
  pages['adminPanel:playersPaged'] = { results: [], status: 'LoadingFirstPage' };
  open();
  click('Oyunculara dön');
  expect(screen.getByText(/Oyuncular yükleniyor/)).toBeTruthy();
  expect(screen.queryByText('Oyuncu bulunamadı')).toBeNull();
  expect(screen.getByText(/oyuncular sayılıyor/)).toBeTruthy();
});

it('sıfır bakiye değişimini engeller ve sunucu hatasından sonra yeniden denemeye izin verir', async () => {
  const save = operation('adminPanel:grantCash').mockRejectedValueOnce(new Error('Bakiye yetersiz'));
  open();
  change('Bakiye değişimi', '0');
  expect(button('Bakiyeyi uygula').disabled).toBe(true);
  change('Bakiye değişimi', '-2000');
  click('Bakiyeyi uygula');
  await screen.findByText('Bakiye yetersiz');
  note();
  change('Bakiye değişimi', '-10');
  click('Bakiyeyi uygula');
  await screen.findByText('Bakiye güncellendi.');
  expect(save).toHaveBeenLastCalledWith({ playerId: 'p', amount: -10, note: 'Test gerekçesi' });
});

it('pozitif XP ve seviyeyi farklı işlemlere yönlendirir', async () => {
  open();
  change('XP ekle', '-1');
  expect(button('XP ekle').disabled).toBe(true);
  change('XP ekle', '10');
  click('XP ekle');
  await screen.findByText('XP eklendi.');
  expect(operation('adminPanel:grantXp')).toHaveBeenCalledWith({ playerId: 'p', amount: 10, note: undefined });
  change('Seviyeyi ayarla', '6');
  click('Seviyeyi ayarla');
  await screen.findByText('Seviye güncellendi.');
  expect(operation('adminPanel:setLevel')).toHaveBeenCalledWith({ playerId: 'p', level: 6, note: undefined });
});

it.each([
  ['TK Jetonu','TK Jetonu ekle','tk_token',100000],
  ['Mühür','Mühür ekle','seal',100],
  ['Öne çıkarma jetonu (3 saat)','Öne çıkarma jetonu ekle','promotion_token',20],
] as const)('%s eklerken miktar sınırını ve zorunlu açıklamayı denetler', async (label, title, resource, max) => {
  open();
  const add = button(title);
  change(label, '1');
  expect(add.disabled).toBe(true);
  change(/Ekleme nedeni/, '  Ödül  ');
  for (const invalid of ['0','1.5',String(max+1)]) {
    change(label,invalid);
    expect(add.disabled).toBe(true);
  }
  change(label,String(max));
  fireEvent.click(add);
  await waitFor(() => expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(''));
  expect(operation('adminOperations:grantPlayerResource')).toHaveBeenCalledWith({ playerId: 'p', amount: max, resource, reason: 'Ödül' });
});

it('bildirim iptalinde alanları korur ve onaydan sonra temizler', async () => {
  open();
  change('Başlık', ' Bilgi ');
  expect(button('Bildirim gönder').disabled).toBe(true);
  change('Mesaj', ' Örnek mesaj ');
  click('Bildirim gönder');
  const send = operation('adminOperations:sendPlayerNotification');
  expect(send).not.toHaveBeenCalled();
  vi.mocked(window.confirm).mockReturnValue(true);
  click('Bildirim gönder');
  await screen.findByText('Bildirim oyuncuya gönderildi.');
  expect(send).toHaveBeenCalledWith({ playerId:'p', title:'Bilgi', message:'Örnek mesaj' });
  expect((screen.getByLabelText('Başlık') as HTMLInputElement).value).toBe('');
});

it('yönetici, sahip yetkisi gerektiren düğmeleri göremez ve süreli işlem için neden gerekir', async () => {
  data['players:me'] = { id:'y', role:'admin' };
  open();
  expect(screen.queryByText('Admin yetkisi ver')).toBeNull();
  expect(screen.queryByText('Hesabı kalıcı sil')).toBeNull();
  expect(button('Oyuncuyu uzaklaştır').disabled).toBe(true);
  note();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '168' } });
  vi.mocked(window.confirm).mockReturnValue(true);
  click('Oyuncuyu uzaklaştır');
  await screen.findByText(/erişimi kapatıldı/);
  expect(operation('adminPanel:banPlayer')).toHaveBeenCalledWith({ playerId:'p', durationHours:168, reason:'Test gerekçesi' });
});

it('uzaklaştırılmış hesabı açar ve iptal edilen silme işlemini çağırmaz', async () => {
  data['adminPanel:playerDetail'] = { ...detail, account: { ...player, bannedUntil: Date.now()+60000 } };
  open();
  note();
  click('Hesabı kalıcı sil');
  expect(operation('adminPanel:deletePlayer')).not.toHaveBeenCalled();
  vi.mocked(window.confirm).mockReturnValue(true);
  click('Uzaklaştırmayı kaldır');
  await screen.findByText(/Hesap hemen açıldı/);
  expect(operation('adminPanel:unbanPlayer')).toHaveBeenCalledWith({ playerId: 'p' });
});

it.each([['admin','Admin yetkisini kaldır','player'],['player','Admin yetkisi ver','admin']])('sahip, %s rolündeki hesabın yetkisini onayla değiştirir', async (role,title,next) => {
  data['adminPanel:playerDetail'] = { ...detail, account: { ...player, role }, gallery:{ name:'Test' } };
  open();
  note();
  vi.mocked(window.confirm).mockReturnValue(true);
  click(title);
  await screen.findByText('Hesap rolü güncellendi.');
  expect(operation('adminAccess:setRole')).toHaveBeenCalledWith({ playerId:'p', role: next, reason:'Test gerekçesi' });
});

it('garajda katalog yılını varsayılan seçer ve araç alanlarını gönderir', async () => {
  open();
  tab(/^Garaj/);
  expect(screen.getByText('Garaj boş')).toBeTruthy();
  change('Katalog modeli', 'c1');
  expect(screen.getByDisplayValue('2021')).toBeTruthy();
  expect(button('Aracı garaja ekle').disabled).toBe(true);
  for (const [field,value] of [['Yıl','2020'],['Kilometre','420'],['Paket','Sport'],['Renk kodu','red'],['Renk adı','Kırmızı'],['İşlem nedeni','Ödül']]) change(field,value);
  click('Aracı garaja ekle');
  await screen.findByText('Araç oyuncunun garajına eklendi.');
  expect(operation('adminOperations:addVehicleToGarage')).toHaveBeenCalledWith({
    playerId:'p', catalogId:'c1', year:2020, mileage:420, trim:'Sport', color:'red', colorName:'Kırmızı', reason:'Ödül', idempotencyKey: expect.any(String)
  });
});

it('garaj işleminde doğru araç ve açıklama kullanılır', async () => {
  pages['adminOperations:playerGaragePaged'] = { status:'CanLoadMore', results:[{ ...catalog, year:2020, mileage:100, marketValue:200 }] };
  open();
  tab(/^Garaj/);
  click('Daha fazla araç yükle');
  expect(more).toHaveBeenCalledWith(30);
  expect(button('Garajdan kaldır').disabled).toBe(true);
  change('Araç kaldırma nedeni','Hatalı işlem');
  vi.mocked(window.confirm).mockReturnValue(true);
  click('Garajdan kaldır');
  await screen.findByText(/Araç oyuncunun garajından kaldırıldı/);
  expect(operation('adminOperations:archiveGarageVehicle')).toHaveBeenCalledWith({
    playerId:'p', vehicleGameId:'c1', reason:'Hatalı işlem', idempotencyKey:expect.any(String)
  });
});

it('alış ve satışı zaman sırasına dizer, iki sayfayı ve işlem geçmişlerini yükler', () => {
  const common = { buyer:{name:'Ada'}, seller:{name:'Can'}, price:1000 };
  for (const [key,results] of Object.entries({
    'transactionsPaged/buy': [{ ...common, id:'a', completedAt:10 }],
    'transactionsPaged/sell': [{ ...common, id:'s', completedAt:20 }],
    storePurchasesPaged: [
      { id:'a', platform:'ios', status:'granted', environment:'test', finalizationStatus:'failed', verifiedAt:1 },
      { id:'b', platform:'android', status:'refund', finalizationStatus:'pending', verifiedAt:2 },
      { id:'c', platform:'android', status:'granted', verifiedAt:3 }],
    adminActionsPaged: [{ id:'a', note:'Deneme', amount:12 },{ id:'b', detail:'Detay' },{ id:'c' }],
  })) pages['adminOperations:'+key] = { results, status:'CanLoadMore' };
  open();
  tab(/^Araç işlemleri/);
  expect(screen.getAllByRole('row')[1].textContent).toContain('Satış');
  click('Daha fazla yükle');
  expect(more).toHaveBeenCalledTimes(2);
  tab(/^Mağaza/);
  for (const value of ['App Store','Hata','Bekliyor','Tamamlandı','İade']) expect(screen.getByText(value)).toBeTruthy();
  click('Daha fazla yükle');
  tab(/^Admin geçmişi/);
  expect(screen.getByText(/Deneme · 12/)).toBeTruthy();
  expect(screen.getByText('Açıklama yok')).toBeTruthy();
  click('Daha fazla yükle');
  expect(more).toHaveBeenCalledTimes(4);
});

it('boş geçmişleri ayırır, destek ve şikâyet sekmelerinde oyuncu filtresini kullanır', () => {
  open();
  for (const [name, text] of [[/^Araç işlemleri/,'Araç işlemi yok'],[/^Mağaza/,'Mağaza satın alımı yok'],[/^Admin geçmişi/,'Admin işlemi yok']] as const) {
    tab(name);
    expect(screen.getByText(text)).toBeTruthy();
  }
  tab(/^Destek/);
  expect(reads).toHaveBeenCalledWith('support:panelThreadsPaged', { playerId:'p' });
  tab(/^Şikâyetler/);
  expect(reads).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ playerId:'p' }));
  click(/Oyunculara dön/);
  expect(screen.getByText('Tüm oyuncular')).toBeTruthy();
});
