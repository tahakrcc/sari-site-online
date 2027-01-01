// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getFunctionName, type FunctionReference } from 'convex/server';
import { TkChests } from '../pages/TkChests';
import { VehicleAudioEditor } from '../components/VehicleAudioEditor';

const service = vi.hoisted(() => ({ data: {} as Record<string, unknown>, save: vi.fn(), upload: vi.fn() }));
vi.mock('convex/react', () => ({
  useQuery: (ref: FunctionReference<'query'>, args: unknown) => args === 'skip' ? undefined : service.data[getFunctionName(ref)],
  useMutation: () => service.save,
  useAction: () => service.upload,
  usePaginatedQuery: () => ({ status: 'Exhausted', results: [] }),
}));

const template = { minYear: 2020, maxYear: 2023, minMileage: 0, maxMileage: 10000, minCondition: 80, maxCondition: 90 };
const entries = [350000,500000,800000,900000].map((marketValue, i) => ({
  catalogId: 'c' + i, brand: 'Marka', model: 'Araç' + i, marketValue,
  weight: [5500,3000,1200,300][i], template, availableYears: [2020,2023],
  yearValues: [{ year: 2020, marketValue: marketValue - 10000 }, { year: 2023, marketValue }]
}));
beforeEach(() => {
  service.save.mockReset().mockResolvedValue(2);
  service.upload.mockReset().mockResolvedValue(null);
  service.data = {
    'releaseFeatures:publicState': { capabilities: ['mysteryGarages','chestOdds','chestBonuses'] },
    'tkChests:adminSettings': [],
    'tkChests:adminRecommendedPools': [{ tier: 'city', status: 'ready', entries }],
    'tkChests:garages': [],
    'vehicleAudio:get': { profile: 'compact', volume: .4 },
  };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const click = (name: string) => fireEvent.click(screen.getByText(name));
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const loadPool = () => click('Önerilen 4 modeli taslağa yükle');

it('yanlış toplamla yayınlamayı engeller ve öneri yüklerken otomatik kayıt yapmaz', () => {
  render(<TkChests />);
  fireEvent.click(screen.getByLabelText('Oyunculara açık'));
  const publish = screen.getByText('Sandığı kaydet ve yayımla') as HTMLButtonElement;
  expect(publish.disabled).toBe(true);
  loadPool();
  expect(publish.disabled).toBe(false);
  change(screen.getAllByLabelText('Olasılık %')[0], '54.5');
  expect(publish.disabled).toBe(true);
  expect(service.save).not.toHaveBeenCalled();
});

it('oyunculara kapalı taslağı seçilen fiyat, araç ve yıl bilgileriyle kaydeder', async () => {
  render(<TkChests />);
  loadPool();
  change(screen.getByLabelText('Sandık adı'), 'Deneme');
  change(screen.getByLabelText('Fiyat (TK)'), '80');
  change(screen.getAllByLabelText('En eski yıl')[0], '2022');
  click('Sandık taslağını kaydet');
  await screen.findByText('Kaydedildi · sürüm 2');
  const body = service.save.mock.calls[0][0];
  expect(body).toMatchObject({ tier: 'city', price: 80, published: false, name: 'Deneme' });
  expect(body.entries[0]).toEqual({ catalogId: 'c0', weight: 5500, template: { ...template, minYear: 2022 } });
  expect(body.entries[1].template.minYear).toBe(2020);
});

it('sunucu kaydı reddettiğinde taslağı korur ve yeniden denemeyi açar', async () => {
  service.save.mockRejectedValueOnce(new Error('Katalog değişti'));
  render(<TkChests />);
  loadPool();
  click('Sandık taslağını kaydet');
  await screen.findByText('Katalog değişti');
  expect(screen.getByText('Marka Araç0')).toBeTruthy();
  expect((screen.getByText('Sandık taslağını kaydet') as HTMLButtonElement).disabled).toBe(false);
});

it('simülasyonda seçilen yılların ortalamasını gösterir ve sınıf değişince sonucu temizler', () => {
  render(<TkChests />);
  loadPool();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  click('10.000 deneme simüle et');
  expect(screen.getByText(/örnek açılışta/).textContent).toContain('345.000');
  click('Garaj Sandığı · 125 TK');
  expect(screen.queryByText(/örnek açılışta/)).toBeNull();
  expect(screen.getByText('Henüz araç eklenmedi.')).toBeTruthy();
  expect(service.save).not.toHaveBeenCalled();
});

it('desteklenmeyen sandık görseli için yükleme başlatmaz', async () => {
  const { container } = render(<TkChests />);
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [new File(['x'],'x.txt',{type:'text/plain'})] } });
  await screen.findByText(/PNG, WebP veya JPEG/);
  expect(service.save).not.toHaveBeenCalled();
  expect(service.upload).not.toHaveBeenCalled();
});

it('garaj oluştururken sandık ödüllerini temizler ve geçerli havuzla satışa kapalı kaydeder', async () => {
  render(<TkChests />);
  loadPool();
  click('Gizemli Garajlar');
  const save = screen.getAllByText('Garajı kaydet')[0] as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  loadPool();
  change(screen.getByLabelText('Garaj adı'), 'A');
  expect(save.disabled).toBe(true);
  change(screen.getByLabelText('Garaj adı'), 'Test Garajı');
  fireEvent.click(save);
  await screen.findAllByText(/Garaj kaydedildi/);
  expect(service.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Test Garajı', published: false, guaranteeRules: [] }));
});

it('model kimliği olmadan ses profili kaydına ve dosya seçimine izin vermez', () => {
  render(<VehicleAudioEditor car={{}} />);
  expect((screen.getByText('Ses profilini kaydet') as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByLabelText('idle WAV yükle') as HTMLInputElement).disabled).toBe(true);
});

it('ses profilini seçilen modele ve yüzdeyi ondalık seviyeye dönüştürerek kaydeder', async () => {
  render(<VehicleAudioEditor car={{ model3d: 'demo' }} />);
  expect(screen.getByDisplayValue('40')).toBeTruthy();
  change(screen.getByRole('combobox'), 'diesel');
  change(screen.getByLabelText('Motor sesi seviyesi'), '75');
  click('Ses profilini kaydet');
  await screen.findByText('Motor sesi kaydedildi.');
  expect(service.save).toHaveBeenCalledWith({ slug: 'demo', profile: 'diesel', volume: .75 });
});

it('büyük ses dosyasını kaydetmeden reddeder', () => {
  render(<VehicleAudioEditor car={{ model3d: 'demo' }} />);
  const file = new File([new Uint8Array(1000001)], 'test.wav');
  fireEvent.change(screen.getByLabelText('drive WAV yükle'), { target: { files: [file] } });
  expect(screen.getByText(/Dosya en fazla/)).toBeTruthy();
  expect(service.save).not.toHaveBeenCalled();
  expect(service.upload).not.toHaveBeenCalled();
});

it('dosyayı seçilen ses alanına aktarır ve yükleme hatasını bildirir', async () => {
  service.upload.mockRejectedValueOnce(new Error('Geçersiz dosya'));
  render(<VehicleAudioEditor car={{ model3d: 'demo' }} />);
  fireEvent.change(screen.getByLabelText('startup WAV yükle'), { target: { files: [new File(['ABC'], 'test.wav')] } });
  await screen.findByText('Geçersiz dosya');
  expect(service.upload).toHaveBeenCalledWith({ slug: 'demo', slot: 'startup', base64: 'QUJD' });
});

it('özel ses silindiğinde yalnızca ilgili kaydı varsayılana döndürür', async () => {
  service.data['vehicleAudio:get'] = { profile: 'diesel', idleUrl: '/mock' };
  render(<VehicleAudioEditor car={{ model3d: 'demo' }} />);
  click('Varsayılana dön');
  await screen.findByText('Motor sesi kaydedildi.');
  expect(service.save).toHaveBeenCalledWith({ slug: 'demo', slot: 'idle' });
});
