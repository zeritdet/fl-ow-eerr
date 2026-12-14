const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../js/catalog-editing.js');
const E=globalThis.CatalogEditing;
const fixture=require('../data/site.json').products;
const copy=x=>JSON.parse(JSON.stringify(x));
test('published catalog passes current Worker requirements',()=>E.validate(fixture));
test('different bouquets merge without reverting a colleague',()=>{
  const mine=copy(fixture), theirs=copy(fixture);mine[0].price=100;theirs[1].price=200;
  const merged=E.merge(fixture,mine,theirs);assert.equal(merged[0].price,100);assert.equal(merged[1].price,200);
});
test('simultaneous additions, deletions and rename with stable key',()=>{
  const mine=copy(fixture), theirs=copy(fixture);
  mine[0].product_key=E.key(mine[0]);mine[0].name.pl='Renamed';mine.splice(2,1);
  theirs.push({...copy(fixture[0]),product_key:'new-colleague',name:{pl:'Other',en:'Other'}});
  const result=E.merge(fixture,mine,theirs);
  assert.equal(result.length,fixture.length);assert.equal(result[0].name.pl,'Renamed');assert.equal(result.at(-1).product_key,'new-colleague');
});
test('same bouquet and delete/edit conflicts fail without modifying inputs',()=>{
  const mine=copy(fixture), theirs=copy(fixture);mine[0].price=100;theirs[0].price=200;
  assert.throws(()=>E.merge(fixture,mine,theirs),/изменён другим/);assert.equal(mine[0].price,100);
  assert.throws(()=>E.merge(fixture,fixture.slice(1),theirs),/изменён другим/);
  assert.throws(()=>E.merge(fixture,mine,fixture.slice(1)),/изменён другим/);
});
test('retry after lost success response is idempotent',()=>{
  const mine=copy(fixture);mine[0].price=100;assert.deepEqual(E.merge(fixture,mine,mine),mine);
});
test('blank drafts do not block ready edits; incomplete existing edit preserves published card',()=>{
  const mine=copy(fixture);mine[0].price='';mine[1].price=100;mine.push({product_key:'empty',name:{pl:'',en:''}});
  const {products,pending}=E.ready(fixture,mine);assert.equal(pending.length,2);assert.equal(products[0].price,fixture[0].price);assert.equal(products[1].price,100);E.validate(products);
});
test('empty variant, palette and duplicate names give actionable errors',()=>{
  assert.match(E.issue({...fixture[0],quantity_variants:[{count:'',price:''}]}),/количество/);
  assert.match(E.issue({...fixture[0],palette:[{name:{pl:'',en:''},hex:'#ffffff'}]}),/HEX/);
  assert.throws(()=>E.validate([...fixture,{...fixture[0],product_key:'duplicate'}]),/уже используется/);
});
