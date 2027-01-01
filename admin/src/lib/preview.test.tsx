// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { data, more, operation, pages, reads, reset } from '../../tests/panelHarness';
import { TkChests } from '../pages/TkChests';
import { VehicleAudioEditor } from '../components/VehicleAudioEditor';

vi.mock('convex/react', () => import('../../tests/panelHarness'));

beforeEach(() => {
  reset();
  data['releaseFeatures:publicState'] = { capabilities:['mysteryGarages','chestOdds','chestBonuses'] };
  data['tkChests:adminSettings'] = [];
  data['vehicleAudio:get'] = { profile:'compact',volume:.5 };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const click = (name: string) => fireEvent.click(screen.getByText(name));
const change = (field: HTMLElement, value: string) => fireEvent.change(field,{target:{value}});
const car = { id:'a',brand:'Örnek',model:'Araç',marketValue:350000,minMarketValue:320000,maxMarketValue:380000,
  eligible:true,eligibleTiers:['city'],availableYears:[2020,2023],yearValues:[] };

it('sandık taslağına aynı aracı iki kez ekletmez ve listeyi doğru boyutla genişletir', () => {
  pages['tkChests:adminCatalog'] = {status:'CanLoadMore',results:[car,{...car,id:'b',eligible:false}]};
  pages['tkChests:adminOpens'] = {status:'CanLoadMore',results:[{requestId:'1',player:'Ada',brand:'Test',model:'Bir',openedAt:1}]};
  render(<TkChests />);
  change(screen.getByLabelText('Katalogda ara'),' Araç ');
  expect(reads).toHaveBeenCalledWith('tkChests:adminCatalog',{search:'Araç'});
  const add = screen.getAllByText('Ekle') as HTMLButtonElement[];
  expect(add[1].disabled).toBe(true);
  fireEvent.click(add[0]);
  expect(add[0].disabled).toBe(true);
  expect(screen.getByDisplayValue('2020')).toBeTruthy();
  expect(screen.getByDisplayValue('2023')).toBeTruthy();
  fireEvent.click(screen.getAllByText('Kaldır').at(-1)!);
  expect(add[0].disabled).toBe(false);
  click('Daha fazla model göster');
  click('Daha fazla göster');
  expect(more.mock.calls).toEqual([[60],[20]]);
});

it('ek ödülleri ve garanti kurallarını sayısal olarak kaydeder', async () => {
  operation('tkChests:saveSettings').mockResolvedValue(5);
  render(<TkChests />);
  change(screen.getByLabelText('En az para'),'500');
  change(screen.getByLabelText('En çok para'),'1000');
  change(screen.getByLabelText(/1 öne çıkarma hakkı/),'25');
  change(screen.getByLabelText('Renk kodu'),'#ffcc00');
  click('Garanti kuralı ekle');
  click('Garanti kuralı ekle');
  expect((screen.getByText('Garanti kuralı ekle') as HTMLButtonElement).disabled).toBe(true);
  change(screen.getAllByLabelText(/En geç kaçıncı/)[0],'15');
  fireEvent.click(screen.getAllByText('Kaldır')[2]);
  change(screen.getAllByRole('combobox')[1],'yellow');
  click('Sandık taslağını kaydet');
  await screen.findByText('Kaydedildi · sürüm 5');
  expect(operation('tkChests:saveSettings')).toHaveBeenCalledWith(expect.objectContaining({
    cashMin:500,cashMax:1000,promotionChance:25,accentColor:'#ffcc00',
    guaranteeRules:[{threshold:15,band:'redOrYellow'},{threshold:30,band:'yellow'}]
  }));
});

it('görselleri doğrular, iki önizlemeyi kaldırınca özel görselleri temizler', async () => {
  const revoke = vi.fn();
  vi.stubGlobal('URL',class extends URL {
    static createObjectURL = (file: File) => 'blob:' + file.name;
    static revokeObjectURL = revoke;
  });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({storageId:'img'})));
  operation('vehicleModels:adminGenerateUploadUrl').mockResolvedValue({uploadUrl:'/upload',token:'mock'});
  operation('tkChests:saveSettings').mockResolvedValue(3);
  const {container} = render(<TkChests />);
  const files = container.querySelectorAll('input[type=file]');
  for (const [i,label] of ['Kapalı','Açık'].entries()) {
    const file = new File(['image'],i+'.png',{type:'image/png'});
    fireEvent.change(files[i], {target:{files:[file]}});
    await screen.findByAltText(label + ' sandık önizlemesi');
  }
  expect(operation('imageProcessing:verifyAdminImage')).toHaveBeenCalledTimes(2);
  for (const remove of screen.getAllByText('Özel görseli kaldır')) fireEvent.click(remove);
  expect(revoke).toHaveBeenCalledTimes(2);
  click('Sandık taslağını kaydet');
  await screen.findByText('Kaydedildi · sürüm 3');
  expect(operation('tkChests:saveSettings')).toHaveBeenCalledWith(expect.objectContaining({
    artworkStorageId:null,openArtworkStorageId:null
  }));
});

it('mevcut garaj verisini yükler, fiyatı korur ve yeni garajda sıfırlar', () => {
  const garage = { id:'g', name:'Örnek Garaj', tier:'city', price:236, published:true };
  data['tkChests:garages'] = [garage];
  data['tkChests:adminGarage'] = { ...garage,_id:'g',guaranteeRules:[],entries:[{
    catalogId:'a', weight:10000, snapshot:{brand:'Test',model:'Araç',baseMarketValue:350000},
    template:{minYear:2021,maxYear:2021,minMileage:0,maxMileage:400,minCondition:65,maxCondition:90}
  }]};
  render(<TkChests />);
  click('Gizemli Garajlar');
  change(screen.getByLabelText('Düzenlenecek garaj'),'g');
  expect(screen.getByDisplayValue('236')).toBeTruthy();
  expect(screen.getByText('Test Araç')).toBeTruthy();
  expect((screen.getByText('Safir Garaj') as HTMLButtonElement).disabled).toBe(true);
  click('+ Yeni garaj ekle');
  expect(screen.queryByText('Test Araç')).toBeNull();
  expect((screen.getByLabelText('Oyunculara açık') as HTMLInputElement).checked).toBe(false);
  click('Safir Garaj');
  expect((screen.getByLabelText('Fiyat (TK)') as HTMLInputElement).value).toBe('125');
});

it('profil önizlemesinde seçilen ses düzeyini uygular ve bitince kaynağı kapatır', async () => {
  const close = vi.fn().mockResolvedValue(undefined);
  const copy = vi.fn();
  const gain = { gain:{value:0},connect:vi.fn() };
  const source = { start:vi.fn(),connect:vi.fn(() => gain),onended:undefined as undefined | (() => void) };
  vi.stubGlobal('AudioContext',class {
    sampleRate = 8000;
    resume = async () => {};
    createBuffer = () => ({copyToChannel:copy});
    createBufferSource = () => source;
    createGain = () => gain;
    close = close;
  });
  render(<VehicleAudioEditor car={{model3d:'demo'}} />);
  click('Profili dinle');
  await waitFor(() => expect(source.start).toHaveBeenCalledOnce());
  expect(copy).toHaveBeenCalledWith(expect.any(Float32Array),0);
  expect(gain.gain.value).toBe(.5);
  source.onended!();
  expect(close).toHaveBeenCalledOnce();
});

it('özel ses oynatılamazsa hata gösterir ve durdur komutu kaynağı bırakır', async () => {
  const pause = vi.fn();
  vi.stubGlobal('Audio',class { play = vi.fn().mockRejectedValue(new Error('Desteklenmiyor')); pause = pause; });
  data['vehicleAudio:get'] = { idleUrl:'/audio' };
  render(<VehicleAudioEditor car={{model3d:'demo'}} />);
  click('Kaydı dinle');
  await screen.findByText(/Ses oynatılamadı/);
  click('Durdur');
  expect(pause).toHaveBeenCalledOnce();
});
