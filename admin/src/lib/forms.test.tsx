// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Players, Support } from '../pages/Community';
import { BrokerageCampaigns } from '../pages/BrokerageCampaigns';
import { apiRequest } from '../demoSession';

vi.mock('../demoSession', () => ({ apiRequest: vi.fn(), currentUser: () => ({permissions:['players.write']}) }));
const request = vi.mocked(apiRequest);
afterEach(() => { cleanup(); request.mockReset(); });

it('seviye değişikliğiyle birlikte önceki sürümü iletir', async () => {
  const player = { id: 'p', name: 'Ege', username: 'ege', city: 'Malatya', balance: 20, level: 1, revision: 2 };
  request.mockResolvedValueOnce([player]).mockResolvedValueOnce([{ ...player, level: 42, revision: 3 }]);
  render(<MemoryRouter initialEntries={['/players/p']}><Routes>
    <Route path="/players/:playerId" element={<Players />} />
  </Routes></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Seviye'), { target: { value: '42' } });
  fireEvent.click(screen.getByText('Değişiklikleri kaydet'));
  await screen.findByText('Ege kaydedildi.');
  expect(request).toHaveBeenLastCalledWith('players', { id: 'p', revision: 2, level: 42, suspended: false });
  fireEvent.change(screen.getByLabelText('Oyuncu ara'), { target: { value: 'Deniz' } });
  expect(screen.getByText(/eşleşen oyuncu yok/)).toBeTruthy();
});

it('yanıt kaydı başarısızsa metni korur', async () => {
  request.mockResolvedValueOnce([{ id: 12, playerId: 'p', playerName: 'Ada', subject: 'İlan', message: 'Merhaba', replies: [], revision: 3 }])
    .mockRejectedValueOnce(new Error('Talep değişti.'));
  render(<MemoryRouter><Support /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Yönetici yanıtı'), { target: { value: 'Yanıt' } });
  fireEvent.click(screen.getByText('Yanıtla'));
  expect((await screen.findByRole('alert')).textContent).toContain('Talep değişti.');
  expect(screen.getByDisplayValue('Yanıt')).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith('support', { id: 12, revision: 3, action: 'reply', text: 'Yanıt' });
});

it('kapalı taleplerde yanıt formunu gizler ve durum filtresini uygular', async () => {
  request.mockResolvedValueOnce([{ id: 1, playerName: 'Ada', subject: 'İlan', closed: true, replies: ['Tamamlandı'] }]);
  render(<MemoryRouter><Support /></MemoryRouter>);
  await screen.findByText('Tamamlandı');
  expect(screen.queryByText('Yanıtla')).toBeNull();
  fireEvent.change(screen.getByLabelText('Talep durumu'), { target: { value: 'open' } });
  expect(screen.getByText('Eşleşen talep yok.')).toBeTruthy();
});

it('çakışan taslağı yayınlatmaz ve hatalı önceliği kaydetmez', async () => {
  const draft = { id: 1, name: 'Yaz', status: 'draft', startsAt: 1893456000000, endsAt: 1893459600000, priority: 1, candidateIds: ['A'] };
  request.mockResolvedValueOnce([draft]).mockResolvedValueOnce({ valid: false, overlaps: [{ name: 'Bahar' }] });
  render(<BrokerageCampaigns />);
  fireEvent.click(await screen.findByText('Yaz · Taslak'));
  await screen.findByText(/Çakışan kampanyalar/);
  expect((screen.getByText('Doğrulanan taslağı yayınla') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Kampanya önceliği'), { target: { value: '1001' } });
  fireEvent.click(screen.getByText('Taslağı kaydet'));
  expect(screen.getByRole('alert').textContent).toContain('Öncelik');
  expect(request).toHaveBeenCalledTimes(2);
});
