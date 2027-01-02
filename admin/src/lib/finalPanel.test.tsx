// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {Planning, Health} from '../pages/Planning';
import {Market, Audit} from '../pages/Market';
import {canVisit} from '../Layout';
import type {ReactNode} from 'react';

afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function mount(path:string,page:ReactNode,...responses:object[]){
  const send=vi.fn(async()=>Response.json(responses.shift()));
  vi.stubGlobal('fetch',send);
  render(<MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>);
  return send;
}
const data={players:[{id:'deniz',name:'Deniz'}],vehicles:[{id:'A',brand:'Anka',model:'Ada',owner:'Deniz'},{id:'B',brand:'Eksen',model:'Kuzey',owner:'Ege'}],
  listings:[{id:1,vehicle_id:'A',seller:'ege',sold:false,price:300}],offers:[{id:2,listing_id:1,buyer:'deniz',amount:200}],transactions:[]};
it.each([
  ['tk-chests','10','Standart ödül oranı %90'],['tk-collectibles','3','Seri 0001 – 0003'],
  ['battle-pass','5','Toplam 2500 deneyim puanı'],['release-features','50','1.000 hesaptan 500 tanesi'],
  ['listings/generate','8','İki model için 16 ilan'],['listings/emergency','10','100.000 ₺ için 90000 ₺'],
  ['auctions','250','İlk teklif en az 100250 ₺'],['mobile-release','68','Örnek derleme 67 · Güncelleme gerekli'],
  ['mobile-release','67','Örnek derleme 67 · Uyumlu'],['announcements','Sürüm','Sürüm'],['broadcast','Bakım','Bakım']
])('%s için %s değerini hesaplar ve kaydeder',async(module,input,expected)=>{
  const send=mount('/'+module,<Planning/>,{saved:expected});
  const save=screen.getByText('Planı kaydet') as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.change(document.querySelector('input')!,{target:{value:input}});
  expect(screen.getByText(expected)).toBeTruthy();
  fireEvent.click(save);
  await screen.findByText('Denetim günlüğüne kaydedildi.');
  expect(JSON.parse((send.mock.calls as unknown as [string,RequestInit][])[0][1].body as string).module).toBe(module);
});
it('sağlık kontrolünde sürümü gösterir',async()=>{
  mount('/health',<Health/>,{status:'ok',version:'v2',count:2});
  fireEvent.click(screen.getByRole('button'));
  expect(await screen.findByText(/v2 · 2 kampanya/)).toBeTruthy();
});
it('günlükte işlemi filtreler',async()=>{
  mount('/audit',<Audit/>,[],[{id:1,username:'mod',operation:'edit',logged:'today'}]);
  await screen.findByText('edit');
  fireEvent.change(screen.getByLabelText('Günlük ara'),{target:{value:'login'}});
  expect(screen.queryByText('mod')).toBeNull();
});
it('markaya göre araç bulur',async()=>{
  mount('/models/new',<Market/>,data);
  await screen.findByText('Eksen');
  fireEvent.change(screen.getByLabelText('Kayıt ara'),{target:{value:'Anka'}});
  expect(screen.queryByText('Eksen')).toBeNull();
  expect(screen.getByText('Ada')).toBeTruthy();
});
it.each([['/listings/new','İlanı kaydet','listings'],['/system-buyer','Teklif ver','offers']])('%s doğru servise gider',async(path,button,endpoint)=>{
  const send=mount(path,<Market/>,data,data);
  fireEvent.change(await screen.findByLabelText('Tutar'),{target:{value:123}});
  fireEvent.click(screen.getByText(button));
  await screen.findByText('İşlem kaydedildi.');
  expect(send).toHaveBeenLastCalledWith('/api/'+endpoint,expect.objectContaining({method:'POST'}));
});
it('onaysız satış yapmaz',async()=>{
  const send=mount('/system-seller',<Market/>,data,data);
  const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  const button=await screen.findByText('Teklifi kabul et');
  fireEvent.click(button);
  expect(send).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  await screen.findByText('İşlem kaydedildi.');
  expect(send).toHaveBeenLastCalledWith('/api/sales',expect.objectContaining({body:'{"offer":2}'}));
  confirm.mockRestore();
});
it('geçmişi yeniler',async()=>{
  mount('/transactions',<Market/>,data,{...data,transactions:[{id:1,vehicle_id:'K1',seller:'a',buyer:'b',amount:15}]});
  fireEvent.click(await screen.findByText('Pazarı yenile'));
  expect(await screen.findByText('K1')).toBeTruthy();
});
it.each([['/',true],['/players/demo-0',true],['/players',true],['/support',true],['/audit',false],['/moderation',false],['/brokerage',false],['/transactions',false]] as const)('destek menüsü %s', (path,allowed)=>{
  expect(canVisit(path,['support','players.read'])).toBe(allowed);
});
