// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { data, pages, query, reads, operation, more, reset } from '../../tests/panelHarness';
import { AddModel } from '../pages/AddModel';

vi.mock('convex/react', () => import('../../tests/panelHarness'));
vi.mock('@google/model-viewer', () => ({}));

const row = { id:'c1', brand:'Test', model:'Bir', model3d:'test-bir', photos:[], category:'automobile',
  bodyType:'Sedan', defaultTransmission:'Otomatik', defaultFuel:'Benzin', baseMarketValue:120000 };
const withViewer = { ...row, modelUrl:'/preview.glb', optimizedSize:1048576 };
const uploadUrl = 'https://example.invalid/mock-upload';
const send = vi.fn();
const revoke = vi.fn();
const click = (name: string) => fireEvent.click(screen.getByText(name));
const change = (field: Element, value: string) => fireEvent.change(field, { target:{ value } });
const type = (placeholder: string, value: string) => change(screen.getByPlaceholderText(placeholder),value);
const selectFiles = (files: unknown[], multiple = false) =>
  fireEvent.change(document.querySelector(multiple ? 'input[multiple]' : 'input[accept^=".glb"]')!,{ target:{ files } });
const selectPhotoModel = () => change(screen.getByText(/model seç/).closest('select')!,row.id);
const disabled = (label: string) => (screen.getByText(label) as HTMLButtonElement).disabled;

beforeEach(() => {
  reset();
  data['releaseFeatures:publicState'] = { capabilities:['extendedCatalog'] };
  pages['catalog:listPaged'] = { results:[row] };
  operation('vehicleModels:adminGenerateUploadUrl').mockResolvedValue({ uploadUrl, token:'mock' });
  send.mockReset().mockImplementation(async () => Response.json({ storageId:'img-' + send.mock.calls.length }));
  vi.stubGlobal('fetch',send);
  revoke.mockClear();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:sample';
    static revokeObjectURL = revoke;
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('yeni model için zorunlu alanları denetler, slug ve sayısal alanları dönüştürür', async () => {
  render(<AddModel />);
  const save = 'Katalog Modelini Kaydet';
  expect(disabled(save)).toBe(true);
  type('Renoo','Test');
  type('Klio','İki');
  type('renoo-klio',' Test  II  ');
  const fields = screen.getAllByRole('combobox');
  ['suv','SUV','Dizel','Manuel'].forEach((value,index) => change(fields[index],value));
  change(screen.getByRole('spinbutton'),'940000');
  fireEvent.click(screen.getByRole('checkbox'));
  click(save);
  await screen.findByText(/Test İki kataloğa eklendi/);
  expect(operation('catalog:addModel')).toHaveBeenCalledWith({
    id:undefined, brand:'Test', model:'İki', model3d:'test-ii', category:'suv', bodyType:'SUV', defaultFuel:'Dizel',
    defaultTransmission:'Manuel', baseMarketValue:940000, tkCollectibleExclusive:true
  });
  expect(disabled(save)).toBe(true);
  expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
});

it('sunucu eski ise desteklenmeyen araç türünün kaydını engeller', () => {
  data['releaseFeatures:publicState'] = {};
  pages['catalog:listPaged'] = { results:[{ ...row, category:'airplane' }] };
  render(<AddModel />);
  click('Düzenle');
  expect(disabled('Değişiklikleri Kaydet')).toBe(true);
  expect(screen.getByText(/henüz desteklemiyor/)).toBeTruthy();
  click('Yeni modele geç');
  expect(screen.getByText('Yeni Katalog Modeli')).toBeTruthy();
});

it('düzenleme hatasından sonra aynı kayıt kimliğiyle yeniden kaydeder', async () => {
  const save = operation('catalog:addModel').mockRejectedValueOnce(new Error('Model çakıştı'));
  render(<AddModel />);
  click('Düzenle');
  type('Klio','Yeni');
  click('Değişiklikleri Kaydet');
  await screen.findByText('Model çakıştı');
  click('Değişiklikleri Kaydet');
  await screen.findByText(/Test Yeni güncellendi/);
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({id:'c1', model:'Yeni', model3d:'test-bir'}));
  expect(screen.getByDisplayValue('Yeni')).toBeTruthy();
});

it.each([true,false])('silme onayı ve 3D dosyasının kaldırılma durumu %s', async removed => {
  const remove = operation('catalog:removeModel').mockResolvedValue({modelFileRemoved:removed});
  render(<AddModel />);
  click('Düzenle');
  click('Sil');
  expect(remove).not.toHaveBeenCalled();
  vi.mocked(window.confirm).mockReturnValue(true);
  click('Sil');
  await screen.findByText(removed ? /kullanılmayan 3D/ : /mevcut kullanımlar için korundu/);
  expect(remove).toHaveBeenCalledWith({id:'c1'});
  expect(screen.getByText('Yeni Katalog Modeli')).toBeTruthy();
});

it('silme reddedilirse düzenleme alanlarını sıfırlamaz', async () => {
  operation('catalog:removeModel').mockRejectedValueOnce(new Error('Kayıt kullanımda'));
  vi.mocked(window.confirm).mockReturnValue(true);
  render(<AddModel />);
  click('Düzenle');
  click('Sil');
  await screen.findByText('Kayıt kullanımda');
  expect(screen.getByDisplayValue('Bir')).toBeTruthy();
});

it('model ve 3D dosya aramalarını ayrı tutar, eksik dosyayı işaretler', () => {
  pages['vehicleModels:listPaged'] = { status:'CanLoadMore', results:[
    {slug:'eski',updatedAt:1}, {slug:'aktif',url:'/a.glb',optimizedSize:100,originalSize:200,optimization:'WebP',updatedAt:2}
  ] };
  pages['catalog:listPaged'] = { status:'CanLoadMore', results:[withViewer,{...row,id:'c2',modelUrl:'/b.glb'}] };
  render(<AddModel />);
  type('Marka veya model ara',' Bir ');
  type('3D slug ara',' aktif ');
  expect(reads).toHaveBeenCalledWith('catalog:listPaged',{search:'Bir'});
  expect(reads).toHaveBeenCalledWith('vehicleModels:listPaged',{search:'aktif'});
  expect(screen.getByText('Dosya yok')).toBeTruthy();
  click('Aç / değiştir');
  expect(document.querySelector('model-viewer')?.getAttribute('src')).toBe('/a.glb');
  click('Daha fazla model yükle');
  click('Daha fazla 3D kaydı yükle');
  expect(more.mock.calls).toEqual([[40],[40]]);
});

it('içe aktarmada hata ve eklenen model sayısını gösterir', async () => {
  operation('catalog:importDefaults').mockRejectedValueOnce(new Error('Eksik katalog')).mockResolvedValueOnce({added:2,total:8});
  render(<AddModel />);
  click('Mevcut katalogu içe aktar');
  await screen.findByText('Eksik katalog');
  click('Mevcut katalogu içe aktar');
  await screen.findByText('2 model eklendi (toplam varsayılan: 8).');
});

function glb(version = 2) {
  const header = new Uint8Array([103,108,84,70,version,0,0,0,12,0,0,0]);
  return { name:'test.GLB', size:12, slice:() => ({arrayBuffer:async () => header.buffer}) };
}

it.each([
  ['hatalı uzantı', {name:'x.jpg'}, /Yalnızca .glb/],
  ['80 MB üstü', {name:'x.glb', size:80*1024*1024+1}, /Ham GLB dosyası en fazla/],
  ['geçersiz GLB sürümü', glb(1), /geçerli bir GLB/],
  ['eksik marka ve slug', glb(), /Önce marka/],
] as const)('geçersiz yüklemeyi ağ isteğinden önce durdurur (%s)', async (_reason,file,message) => {
  render(<AddModel />);
  selectFiles([file]);
  await screen.findByText(message);
  expect(send).not.toHaveBeenCalled();
  expect(operation('vehicleModels:adminGenerateUploadUrl')).not.toHaveBeenCalled();
});

it('GLB başlığı geçerliyse ham dosya ve belirteci işleme servisine yönlendirir', async () => {
  const optimize = operation('vehicleModelProcessing:optimizeAndRegister').mockResolvedValue({
    slug:'test-bir',url:'/new.glb',originalSize:200,optimizedSize:100,meshCount:2
  });
  render(<AddModel />);
  type('Renoo','Test');
  type('Klio','Bir');
  selectFiles([glb()]);
  await screen.findByText(/%50 küçüldü/);
  expect(optimize).toHaveBeenCalledWith({ slug:'test-bir', rawStorageId:'img-1', uploadToken:'mock', originalFileName:'test.GLB' });
  expect(revoke).toHaveBeenCalledWith('blob:sample');
  expect(document.querySelector('model-viewer')?.getAttribute('src')).toBe('/new.glb');
});

it('doğrulamadan geçmeyen fotoğrafı atlar ve sıradaki dosyayı kaydeder', async () => {
  operation('imageProcessing:verifyAdminImage').mockRejectedValueOnce(new Error('Görüntü bozuk'));
  render(<AddModel />);
  selectPhotoModel();
  expect(screen.getByText('Bu modelde henüz foto yok.')).toBeTruthy();
  selectFiles([new File(['a'],'a.png',{type:'image/png'}),new File(['b'],'b.jpg')],true);
  await screen.findByText('Görüntü bozuk');
  const add = operation('catalog:addPhoto');
  expect(add.mock.calls).toEqual([[{id:'c1',storageId:'img-2'}]]);
  expect(send.mock.calls[1][1].headers['Content-Type']).toBe('image/jpeg');
});

it('yalnız seçili fotoğrafın saklama kimliğini kaldırır', () => {
  pages['catalog:listPaged'] = {results:[{...row,photos:[{id:'pic',url:'/sample.jpg'}]}]};
  render(<AddModel />);
  selectPhotoModel();
  click('✕');
  expect(operation('catalog:removePhoto')).toHaveBeenCalledWith({id:'c1',storageId:'pic'});
});

it('eksik çekim taraması hazır kaydı atlar ve 3D dosyası olmayan modeli bildirir', async () => {
  query.mockResolvedValue({ page:[row,{...row,id:'c2',model:'İki',photos:[{id:'f'}]}], isDone:true });
  render(<AddModel />);
  click('Eksik fotoğrafları tamamla');
  const result = await screen.findByText(/3D dosyası olmayanlar/);
  expect(result.textContent).toContain('Test Bir');
  expect(result.textContent).not.toContain('Test İki');
  expect(operation('catalog:setPhotos')).not.toHaveBeenCalled();
});

it('toplu yenilemede iptali korur ve sayfa yüklenemezse hata bildirir', async () => {
  query.mockRejectedValueOnce(new Error('Sayfa hatası'));
  render(<AddModel />);
  click('Tüm modellerin fotoğraflarını yeniden çek');
  click('Vazgeç');
  expect(query).not.toHaveBeenCalled();
  click('Tüm modellerin fotoğraflarını yeniden çek');
  click('Yeniden çekimi başlat');
  await screen.findByText('Çekilemeyen: Sayfa hatası');
  expect(screen.getByText('Eksik fotoğrafları tamamla')).toBeTruthy();
});

function camera(ready: boolean) {
  vi.useFakeTimers();
  const angles: string[] = [];
  const capture = vi.fn(async () => new Blob(['raw']));
  const close = vi.fn();
  const draw = vi.fn();
  class Viewer extends HTMLElement {
    loaded = ready;
    cameraOrbit = '';
    jumpCameraToGoal() { angles.push(this.cameraOrbit); }
    toBlob = capture;
  }
  const original = document.createElement.bind(document);
  // A separate tag permits a fresh viewer state per test in the same jsdom registry.
  const tag = 'test-viewer-' + crypto.randomUUID();
  customElements.define(tag, Viewer);
  vi.spyOn(document, 'createElement').mockImplementation((name: string, options?: ElementCreationOptions) =>
    original(name === 'model-viewer' ? tag : name, options));
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width:100, height:100, close })));
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({ fillRect:vi.fn(), drawImage:draw } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(cb => cb(new Blob(['webp'])));
  return { angles, close, capture, draw, tag };
}
const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

it('seçili katamaranın dört açısını ortalayarak tek işlemde kaydeder', async () => {
  const viewer = camera(true);
  const boat = { ...withViewer, model3d:'lagun-42' };
  pages['catalog:listPaged'] = { results:[boat] };
  query.mockResolvedValue({ page:[boat,{...withViewer,id:'c2'}], isDone:true });
  render(<AddModel />);
  selectPhotoModel();
  click('Bu modelin 4 fotoğrafını yeniden çek');
  await advance(0);
  await advance(3500);
  expect(viewer.angles).toEqual(['45deg 75deg 185%','-45deg 75deg 185%','135deg 75deg 185%','-135deg 75deg 185%']);
  expect(viewer.draw).toHaveBeenCalledWith(expect.anything(),25,0);
  expect(viewer.close).toHaveBeenCalledTimes(4);
  expect(operation('catalog:setPhotos')).toHaveBeenCalledWith({id:'c1',storageIds:['img-1','img-2','img-3','img-4']});
  expect(screen.getByText(/1\/1 modelin fotoğrafları yenilendi/)).toBeTruthy();
});

it('3D yükleme zaman aşımında eski fotoğrafları korur ve işlem kilidini kaldırır', async () => {
  camera(false);
  const log = vi.spyOn(console,'error').mockImplementation(() => {});
  query.mockResolvedValue({ page:[withViewer], isDone:true });
  render(<AddModel />);
  click('Eksik fotoğrafları tamamla');
  await advance(0);
  await advance(13000);
  expect(screen.getByText(/12 saniye içinde açılamadı/)).toBeTruthy();
  expect(log).toHaveBeenCalledWith(expect.objectContaining({message:'3D model 12 saniye içinde açılamadı.'}));
  expect(operation('catalog:setPhotos')).not.toHaveBeenCalled();
  expect(disabled('Eksik fotoğrafları tamamla')).toBe(false);
});

it('düzenlenen modelin otomatik çekimi başarısız olduğunda katalog kaydını korur', async () => {
  const viewer = camera(true);
  viewer.capture.mockRejectedValueOnce(new Error('Kamera kapalı'));
  vi.spyOn(console,'error').mockImplementation(() => {});
  operation('catalog:addModel').mockResolvedValue('c1');
  pages['catalog:listPaged'] = { results:[withViewer] };
  render(<AddModel />);
  click('Düzenle');
  click('Değişiklikleri Kaydet');
  await advance(1000);
  expect(screen.getByText(/Test Bir güncellendi/)).toBeTruthy();
  expect(screen.getByText(/Otomatik fotoğraf çekimi başarısız/)).toBeTruthy();
  expect(operation('catalog:setPhotos')).not.toHaveBeenCalled();
});
