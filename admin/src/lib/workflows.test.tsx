// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Authenticated, Unauthenticated, apiRequest, demoExpiry, useAuthActions } from '../demoSession';
import * as session from '../demoSession';
import { Login } from '../pages/Login';
import { BrokerageCampaigns } from '../pages/BrokerageCampaigns';
import { Players, Support } from '../pages/Community';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mockApi(...answers: [number, unknown][]) {
  const fetch = vi.fn(async () => {
    const response = answers.shift();
    if (!response) throw new Error('Beklenmeyen istek');
    return Response.json(response[1], { status: response[0] });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

it('oturumu sunucudan geri yükler ve süresi dolunca yönetim ekranını kapatır', async () => {
  vi.useFakeTimers();
  const end = Date.now() + 30000;
  const fetch = mockApi([200, { expiresAt: end }]);
  await act(async () => {
    render(<><Authenticated>Yönetim</Authenticated><Unauthenticated>Oturum kapalı</Unauthenticated></>);
  });
  expect(fetch).toHaveBeenCalledWith('/api/session', {});
  expect(screen.getByText('Yönetim')).toBeTruthy();
  expect(demoExpiry()).toBe(end);
  act(() => vi.advanceTimersByTime(30000));
  expect(screen.queryByText('Yönetim')).toBeNull();
  expect(screen.getByText('Oturum kapalı')).toBeTruthy();
});

it('parolayı yalnızca göster düğmesiyle açar ve tekrar gizler', () => {
  render(<Login />);
  const password = screen.getByLabelText('ŞİFRE') as HTMLInputElement;
  expect(password.type).toBe('password');
  fireEvent.click(screen.getByLabelText('Şifreyi göster'));
  expect(password.type).toBe('text');
  fireEvent.click(screen.getByLabelText('Şifreyi gizle'));
  expect(password.type).toBe('password');
});

it('hatalı girişten sonra tekrar dener, kullanıcı adını düzeltir ve parolayı aynen iletir', async () => {
  const end = Date.now() + 100000;
  const fetch = mockApi([401, { error: 'Giriş reddedildi' }], [200, { expiresAt: end }], [401, { error: 'Süre doldu' }]);
  render(<Login />);
  fireEvent.change(screen.getByLabelText('KULLANICI ADI'), { target: { value: ' Demo ' } });
  fireEvent.change(screen.getByLabelText('ŞİFRE'), { target: { value: ' Deneme ' } });
  fireEvent.click(screen.getByText('Giriş Yap'));
  await screen.findByText(/Giriş başarısız/);
  expect(demoExpiry()).toBe(0);
  fireEvent.click(screen.getByText('Giriş Yap'));
  await waitFor(() => expect(demoExpiry()).toBe(end));
  expect(fetch).toHaveBeenLastCalledWith('/api/login', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ username: 'demo', password: ' Deneme ' })
  }));
  expect(screen.queryByText(/Giriş başarısız/)).toBeNull();
  await expect(apiRequest('players')).rejects.toThrow('Süre doldu');
  expect(demoExpiry()).toBe(0);
});

const ticket = { id: 1, playerId: 'p', playerName: 'Ege', subject: 'İlan', message: 'Merhaba', replies: [], revision: 3, closed: false };
const other = { ...ticket, id: 2, playerId: 'q', playerName: 'Deniz', subject: 'Garaj' };

it('oyuncudan açılan destekte yalnızca o oyuncunun taleplerini gösterir', async () => {
  mockApi([200, [ticket, other]]);
  render(<MemoryRouter initialEntries={['/support?player=q']}><Support /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Garaj' });
  expect(screen.queryByText('İlan')).toBeNull();
  fireEvent.click(screen.getByText('Tüm oyuncular'));
  fireEvent.click(screen.getByRole('button', { name: /İlan/ }));
  expect(screen.getByRole('heading', { name: 'İlan' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Talep ara'), { target: { value: 'Deniz' } });
  expect(screen.getByRole('heading', { name: 'Garaj' })).toBeTruthy();
});

it('talebi kapatıp güncel sürümle yeniden açar', async () => {
  const fetch = mockApi([200, [ticket]], [200, [{ ...ticket, revision: 4, closed: true }]], [200, [{ ...ticket, revision: 5 }]]);
  render(<MemoryRouter><Support /></MemoryRouter>);
  fireEvent.click(await screen.findByText('Talebi kapat'));
  await screen.findByText('Talep kapatıldı.');
  expect(screen.queryByLabelText('Yönetici yanıtı')).toBeNull();
  fireEvent.click(screen.getByText('Yeniden aç'));
  await screen.findByText('Talep yeniden açıldı.');
  expect(fetch).toHaveBeenLastCalledWith('/api/support', expect.objectContaining({
    body: JSON.stringify({ id: 1, revision: 4, action: 'reopen' })
  }));
  expect(screen.getByLabelText('Yönetici yanıtı')).toBeTruthy();
});

it('sunucu hatasından sonra yenilemeyle destek listesini kurtarır', async () => {
  mockApi([500, { error: 'Hizmet kesildi' }], [200, [ticket]]);
  render(<MemoryRouter><Support /></MemoryRouter>);
  fireEvent.click(await screen.findByText('Yenile'));
  await screen.findByText('Talebi kapat');
  expect(screen.queryByRole('alert')).toBeNull();
});

const draft = { id: 1, revision: 0, name: 'Yaz', startsAt: 1893456000000, endsAt: 1893459600000,
  status: 'draft', priority: 2, candidateIds: ['A'] };

it('kampanya listesini yükleyemezse ileti gösterir', async () => {
  mockApi([503, { error: 'Servis kapalı' }]);
  render(<BrokerageCampaigns />);
  expect((await screen.findByRole('alert')).textContent).toBe('Servis kapalı');
});

it('geçersiz tarihleri sunucuya iletmez ve araç listesini kaydederken ayrıştırır', async () => {
  const fetch = mockApi([200, []], [200, draft], [200, [draft]], [200, { valid: true, overlaps: [] }]);
  render(<BrokerageCampaigns />);
  const change = (field: string, value: string) => fireEvent.change(screen.getByLabelText('Kampanya ' + field), { target: { value } });
  await waitFor(() => expect((screen.getByText('Yeni taslak') as HTMLButtonElement).disabled).toBe(false));
  change('adı', ' Yaz ');
  change('başlangıcı', '2030-01-01T03:00');
  change('bitişi', '2030-01-01T02:00');
  fireEvent.click(screen.getByText('Taslağı kaydet'));
  expect(screen.getByRole('alert').textContent).toContain('Bitiş');
  expect(fetch).toHaveBeenCalledTimes(1);
  change('bitişi', '2030-01-01T04:00');
  change('aday havuzu', ' A,B\nC ');
  fireEvent.click(screen.getByText('Taslağı kaydet'));
  await screen.findByText('Tarih ve araç kontrolü geçti.');
  expect(fetch).toHaveBeenNthCalledWith(2, '/api/campaigns', expect.objectContaining({
    body: JSON.stringify({ revision: 0, name: 'Yaz', startsAt: draft.startsAt, endsAt: draft.endsAt, priority: 0, candidateIds: ['A','B','C'] })
  }));
});

it('yayın iptalinde istek göndermez ve onaylandığında sunucu çakışmasını gösterir', async () => {
  const fetch = mockApi([200, [draft]], [200, { valid: true, overlaps: [] }], [409, { error: 'Sürüm değişti' }]);
  vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<BrokerageCampaigns />);
  fireEvent.click(await screen.findByText('Yaz · Taslak'));
  await screen.findByText('Tarih ve araç kontrolü geçti.');
  const button = screen.getByText('Doğrulanan taslağı yayınla');
  fireEvent.click(button);
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toContain('Sürüm değişti');
  expect(fetch).toHaveBeenLastCalledWith('/api/campaigns/publish', expect.objectContaining({ body: '{"id":1,"revision":0}' }));
});

it('kapatılan kampanyanın formunu kilitler ve yeni taslağı temiz başlatır', async () => {
  const closed = { ...draft, status: 'disabled', revision: 2 };
  mockApi([200, [{ ...draft, status: 'published', revision: 1 }]], [200, closed], [200, [closed]]);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<BrokerageCampaigns />);
  fireEvent.click(await screen.findByText('Yaz · Yayında'));
  const close = await screen.findByText('Kampanyayı kapat');
  await waitFor(() => expect((close as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(close);
  await screen.findByText('Yaz · Kapalı');
  const name = screen.getByLabelText('Kampanya adı') as HTMLInputElement;
  expect(name.disabled).toBe(true);
  fireEvent.click(screen.getByText('Yeni taslak'));
  await waitFor(() => expect(name.disabled).toBe(false));
  expect(name.value).toBe('');
});

it('oyuncu değişikliği reddedilince kaydettiğini iddia etmez ve güncel sürümü geri yükler', async () => {
  vi.spyOn(session, 'currentUser').mockReturnValue({username:'mod',name:'Ege',role:'Moderatör',permissions:['players.write'],expiresAt:Date.now()+5000});
  const row = { id: 'p', name: 'Deniz', city: 'Ankara', username: 'deniz', balance: 300, suspended: false, level: 4, revision: 0 };
  mockApi([200, [row]], [409, { error: 'Kayıt değişti' }], [200, [{ ...row, revision: 1, level: 9 }]]);
  render(<MemoryRouter initialEntries={['/players/p']}><Routes>
    <Route path="/players/:playerId" element={<Players />} />
  </Routes></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Seviye'), { target: { value: '5' } });
  fireEvent.click(screen.getByText('Değişiklikleri kaydet'));
  await screen.findByRole('alert');
  expect(screen.queryByText(/kaydedildi/)).toBeNull();
  fireEvent.click(screen.getByText('Yenile'));
  expect(await screen.findByDisplayValue('9')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('bilinmeyen oyuncunun doğrudan bağlantısında düzenleme formunu göstermez', async () => {
  mockApi([200, []]);
  render(<MemoryRouter initialEntries={['/players/absent']}><Routes>
    <Route path="/players/:playerId" element={<Players />} />
  </Routes></MemoryRouter>);
  expect(await screen.findByText('Oyuncu bulunamadı.')).toBeTruthy();
  expect(screen.queryByText('Değişiklikleri kaydet')).toBeNull();
});

it('çıkış sunucuda başarısız olduğunda oturumun kapandığını varsaymaz', async () => {
  function Controls() {
    const auth = useAuthActions();
    return <><button onClick={() => void auth.signIn('demo','demo')}>Başlat</button>
      <button onClick={() => void auth.signOut()}>Çık</button></>;
  }
  const end = Date.now() + 30000;
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  mockApi([200, { expiresAt: end }], [500, { error: 'Bağlantı yok' }], [401, { error: 'Oturum yok' }]);
  render(<Controls />);
  fireEvent.click(screen.getByText('Başlat'));
  await waitFor(() => expect(demoExpiry()).toBe(end));
  fireEvent.click(screen.getByText('Çık'));
  await waitFor(() => expect(alert).toHaveBeenCalledOnce());
  expect(demoExpiry()).toBe(end);
  fireEvent.click(screen.getByText('Çık'));
  await waitFor(() => expect(demoExpiry()).toBe(0));
  expect(alert).toHaveBeenCalledOnce();
});
