import {describe,it,expect,vi} from 'vitest';
import * as T from 'three';
import {createModularGalleryScene} from './modularGalleryScene';
function assets(){
 const ground=new T.Group(), upper=new T.Group(), roof=new T.Group();
 const wall=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial()); wall.name='Ana_Bina__wall_front';ground.add(wall);
 for(const name of ['01_Ana_Bina','02_Yan_Bina_Adayi','03_Depo_Adayi','05_Tabela']){const group=new T.Group();group.name=name;ground.add(group);}
 return {ground,upper,roof,wall};
}
describe('shared modular gallery renderer',()=>{
 it('creates only requested floors and removes hidden wings and old generated meshes',()=>{
  const a=assets(),controller=createModularGalleryScene(a);
  controller.update({floorCount:3,ownedCustomizationIds:['annex'],equippedCustomizationIds:['annex'],garageOwned:true});
  expect(controller.root.children.filter(c=>c.name.includes('-floor-'))).toHaveLength(6);
  const generated=controller.root.children.find(c=>c instanceof T.Mesh) as T.Mesh;
  const dispose=vi.spyOn(generated.geometry,'dispose');
  controller.update({floorCount:1});
  expect(dispose).toHaveBeenCalledOnce();
  expect(controller.root.children.filter(c=>c.name.includes('-floor-'))).toHaveLength(0);
  expect(controller.root.getObjectByName('03_Depo_Adayi')?.visible).toBe(false);
  expect(controller.root.children.filter(c=>c.name==='TopRoofDetails')).toHaveLength(1);
  controller.dispose();
 });
 it('does not dispose caller-owned assets or mutate them when switching floors',()=>{
  const a=assets(),original=a.ground.clone(true),geometryDispose=vi.spyOn(a.wall.geometry,'dispose');
  const controller=createModularGalleryScene(a);controller.update({floorCount:3});controller.update({floorCount:2});controller.dispose();controller.dispose();
  expect(a.ground.children.map(c=>c.name)).toEqual(original.children.map(c=>c.name));
  expect(geometryDispose).not.toHaveBeenCalled();
  expect(controller.root.children).toHaveLength(0);
  expect(()=>controller.update({})).toThrow('kapatıldı');
 });
 it('shows purchased exterior pieces and removes them when unequipped',()=>{
  const controller=createModularGalleryScene(assets());
  controller.update({equippedCustomizationIds:['flag-pair','roof-flag','luxury-interior']});
  expect(controller.root.getObjectsByProperty('name','Giriş Flaması')).toHaveLength(2);
  expect(controller.root.getObjectsByProperty('name','Çatı Bayrağı')).toHaveLength(1);
  expect(controller.root.getObjectsByProperty('name','Cephe Aydınlatması')).toHaveLength(2);
  controller.update({equippedCustomizationIds:[]});
  expect(controller.root.getObjectsByProperty('name','Giriş Flaması')).toHaveLength(0);
  expect(controller.root.getObjectsByProperty('name','Çatı Bayrağı')).toHaveLength(0);
  expect(controller.root.getObjectsByProperty('name','Cephe Aydınlatması')).toHaveLength(0);
  controller.dispose();
 });
});
