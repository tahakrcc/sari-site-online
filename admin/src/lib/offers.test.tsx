// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { data, pages, more, operation, reads, reset } from '../../tests/panelHarness';
import { TkCollectibles } from '../pages/TkCollectibles';

vi.mock('convex/react', () => import('../../tests/panelHarness'));

const model = { id:'m', brand:'Örnek', model:'Bir', photos:[{url:'/model.png'}] };
const offer = { id:'s', name:'Klasik', stock:10, sold:0, year:2022, price:50, marketValue:1000, requiredSeals:1,
  published:false, collectibleOnly:true, collectionKey:'ornek-bir-tk-collection' };
const create = 'Koleksiyon serisi oluştur';
const click = (text: string) => fireEvent.click(screen.getByText(text));
const disabled = (text: string) => (screen.getByText(text) as HTMLButtonElement).disabled;
const field = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target:{value} });

beforeEach(() => {
  reset();
  data['releaseFeatures:publicState'] = { capabilities:['collectibleEditing'] };
  pages['catalog:listPaged'] = { results:[model,{ ...model, id:'b',model:'İki',photos:[] }] };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('eksik fotoğraf ve yinelenen koleksiyon anahtarında oluşturmayı kapatır', () => {
  pages['tkOffers:adminListPaged'] = { results:[offer] };
  render(<TkCollectibles />);
  field('Katalog modeli','b');
  expect(screen.getByText(/önce katalog fotoğrafı/)).toBeTruthy();
  expect(disabled(create)).toBe(true);
  field('Katalog modeli','m');
  expect(screen.getByText(/koleksiyon serisi zaten var/)).toBeTruthy();
  expect(disabled(create)).toBe(true);
  expect(screen.getByAltText('Örnek Bir').getAttribute('src')).toBe('/model.png');
});

it('seri, fiyat, yıl ve mühür sınırlarını kayıttan önce doğrular', () => {
  render(<TkCollectibles />);
  field('Katalog modeli','m');
  for (const [name,invalid,valid] of [
    ['TK Jetonu fiyatı','100001','100000'],['Seri adedi','0','1'],['Seri adedi','100000','99999'],
    ['Gerekli mühür','-1','0'],['Gerekli mühür','101','100'],['Model yılı','1885','1886'],
    ['Model yılı',String(new Date().getFullYear()+2),'2020'],['Piyasa değeri (₺)','-1','0'],
    ['TK Jetonu fiyatı','0','1'],['Seri adedi','1.5','5'],
  ]) {
    field(name,invalid);
    expect(disabled(create),name + ' ' + invalid).toBe(true);
    field(name,valid);
    expect(disabled(create),name + ' ' + valid).toBe(false);
  }
});

it('kaynak bilgileri tamamlanınca açık seri oluşturup seçimi temizler', async () => {
  render(<TkCollectibles />);
  field('Katalog modeli','m');
  field('3D model sanatçısı',' Örnek ');
  field('Lisans',' CC0 ');
  field('3D model kaynak bağlantısı','http://example.invalid');
  expect(disabled(create)).toBe(true);
  field('3D model kaynak bağlantısı','https://example.invalid/model');
  field('Model yılı','2024');
  field('Piyasa değeri (₺)','12000');
  fireEvent.click(screen.getByRole('checkbox'));
  click(create);
  await screen.findByText(/İlk alıcı 00001/);
  expect(operation('tkOffers:createCollectible')).toHaveBeenCalledWith({
    catalogId:'m',year:2024,price:100,stock:100,requiredSeals:0,marketValue:12000,published:true,
    sourceCredit:{ creator:'Örnek',license:'CC0',url:'https://example.invalid/model' }
  });
  expect(disabled(create)).toBe(true);
});

it('eski servise piyasa değeri göndermez ve hatada seçimi korur', async () => {
  data['releaseFeatures:publicState'] = {};
  const save = operation('tkOffers:createCollectible').mockRejectedValueOnce(new Error('Oluşturma reddedildi'));
  render(<TkCollectibles />);
  field('Katalog modeli','m');
  click(create);
  await screen.findByText('Oluşturma reddedildi');
  expect(save.mock.calls[0][0]).not.toHaveProperty('marketValue');
  expect(disabled(create)).toBe(false);
});

it('arama değişince seçimi sıfırlar ve iki listenin sayfalarını ayrı yükler', () => {
  pages['catalog:listPaged'].status = 'CanLoadMore';
  pages['tkOffers:adminListPaged'] = {results:[],status:'CanLoadMore'};
  render(<TkCollectibles />);
  field('Katalog modeli','m');
  field('Marka veya model ara',' Yeni ');
  expect(reads).toHaveBeenCalledWith('catalog:listPaged',{search:'Yeni'});
  expect(disabled(create)).toBe(true);
  click('Daha fazla seri göster');
  click('Daha fazla model yükle');
  expect(more.mock.calls).toEqual([[40],[40]]);
});

it('satılmış seriyi sildirmez ve tükenmiş seriyi yayınlatmaz', () => {
  pages['tkOffers:adminListPaged'] = {results:[{...offer, sold:10}]};
  render(<TkCollectibles />);
  expect(disabled('Sil')).toBe(true);
  expect(disabled('Yayınla')).toBe(true);
});

it('yayımdan kaldırma hatasını gösterir', async () => {
  pages['tkOffers:adminListPaged'] = {results:[{ ...offer, published:true, collectibleOnly:false }]};
  const update = operation('tkOffers:setPublished').mockRejectedValueOnce(new Error('Durum değişmedi'));
  render(<TkCollectibles />);
  expect(screen.queryByText('Düzenle')).toBeNull();
  click('Yayından kaldır');
  await screen.findByText('Durum değişmedi');
  expect(update).toHaveBeenCalledWith({ offerId:'s', published:false });
});

it('satışsız seri için silme onayı ve sunucu sonucunu bekler', async () => {
  pages['tkOffers:adminListPaged'] = { results:[offer] };
  const remove = operation('tkOffers:deleteCollectible').mockRejectedValueOnce(new Error('Satış başladı'));
  render(<TkCollectibles />);
  click('Sil');
  expect(remove).not.toHaveBeenCalled();
  vi.mocked(window.confirm).mockReturnValue(true);
  click('Sil');
  await screen.findByText('Satış başladı');
  click('Sil');
  await screen.findByText('Klasik serisi silindi.');
  expect(remove).toHaveBeenLastCalledWith({offerId:'s'});
});

it('düzenlemeyi iptal eder, kayıt hatasında alanları korur ve tekrar dener', async () => {
  pages['tkOffers:adminListPaged'] = { results:[offer] };
  const update = operation('tkOffers:updateCollectible').mockRejectedValueOnce(new Error('Stok değişti'));
  render(<TkCollectibles />);
  click('Düzenle');
  field('Toplam adet','80');
  click('Vazgeç');
  expect(update).not.toHaveBeenCalled();
  click('Düzenle');
  expect((screen.getByLabelText('Toplam adet') as HTMLInputElement).value).toBe('10');
  field('Toplam adet','60');
  field('TK fiyatı','300');
  click('Kaydet');
  await screen.findByText('Stok değişti');
  click('Kaydet');
  await waitFor(() => expect(screen.queryByText('Vazgeç')).toBeNull());
  expect(screen.getByText('Koleksiyon serisi güncellendi.')).toBeTruthy();
  expect(update).toHaveBeenLastCalledWith({offerId:'s',stock:60,price:300,requiredSeals:1,year:2022,marketValue:1000});
});
