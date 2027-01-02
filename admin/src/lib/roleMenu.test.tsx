// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Layout } from '../Layout';
import { Audit } from '../pages/Market';

const session = vi.hoisted(()=>({permissions:['support','players.read'],role:'Destek Personeli',name:'Ada'}));
vi.mock('../demoSession',async original=>({
  ...await original<object>(), currentUser:()=>session,
}));
vi.mock('convex/react',()=>({useQuery:()=>({verifiedUntil:Date.now()+60000})}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

function open(path:string) {
  render(<MemoryRouter initialEntries={[path]}><Routes><Route element={<Layout/>}>
    <Route path="*" element={<div>İzinli içerik</div>}/>
  </Route></Routes></MemoryRouter>);
}

it('destek rolünde doğrudan kampanya bağlantısı içerik açmaz',()=>{
  open('/brokerage');
  expect(screen.getByText('Erişim reddedildi')).toBeTruthy();
  expect(screen.queryByText('İzinli içerik')).toBeNull();
  fireEvent.click(screen.getByText('Kontrol merkezine dön'));
  expect(screen.getByText('İzinli içerik')).toBeTruthy();
});

it('kısıtlı hesapta menü araması yetkisiz bağlantı döndürmez',()=>{
  open('/support');
  const menu=screen.getByLabelText('Yönetim menüsü');
  expect(within(menu).queryByText('Simsarlık')).toBeNull();
  fireEvent.keyDown(window,{key:'k',ctrlKey:true});
  const dialog=screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox'),{target:{value:'Simsarlık'}});
  expect(screen.getByText('Sonuç bulunamadı.')).toBeTruthy();
  fireEvent.keyDown(window,{key:'Escape'});
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('menü aramasından oyuncular sayfasına geçer',()=>{
  open('/support');
  fireEvent.click(screen.getByText('Menüde ara'));
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Oyuncular'));
  expect(screen.getByRole('heading',{name:'Oyuncular'})).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('rol değişiminden vazgeçince sunucuya yazmaz, onay verince listeyi yeniler',async()=>{
  const list=[{username:'demo',role:'admin',label:'Süper Admin'},{username:'mod',role:'moderator',label:'Moderatör'}];
  const answers=[list,[],[list[0],{...list[1],role:'support'}],[]];
  const request=vi.fn(async()=>Response.json(answers.shift()));
  vi.stubGlobal('fetch',request);
  vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<Audit/>);
  const field=await screen.findByLabelText('mod rolü');
  expect(screen.queryByLabelText('demo rolü')).toBeNull();
  fireEvent.change(field,{target:{value:'support'}});
  expect(request).toHaveBeenCalledTimes(2);
  fireEvent.change(field,{target:{value:'support'}});
  await screen.findByDisplayValue('Destek Personeli');
  expect(request).toHaveBeenCalledWith('/api/roles',expect.objectContaining({body:'{"username":"mod","role":"support"}'}));
});
