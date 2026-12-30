import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function setup() {
  const source = readFileSync(new URL('../services.html', import.meta.url),'utf8');
  const script = [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1])
    .find(s=>s.includes('function calculateEstimate('));
  assert.ok(script);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      textContent:'0', classList:{add(){},toggle(){},remove(){}}, addEventListener(){},
      ...(id.startsWith('customer')||id==='flooringType'||id==='requestTurnstileToken'?{value:''}:{})
    });
    return elements.get(id);
  };
  const payloads=[];
  const context=vm.createContext({
    document:{getElementById:element,addEventListener(){},querySelectorAll(){return[]}},
    window:{},alert(message){throw Error(message)},console,
    fetch: async(url,init)=>{payloads.push(JSON.parse(init.body));return {ok:true,json:async()=>({ok:true})}},
    white5_report_conversion_event(){}
  });
  vm.runInContext(script,context);
  return {element,payloads,run:code=>vm.runInContext(code,context)};
}

test('flooring-only estimate is a personal quote, without a zero-dollar price',()=>{
  const {element,run}=setup();
  run("setServiceIncluded('flooring',true)");
  assert.equal(run('calculateEstimate()'),0);
  assert.equal(element('finalPrice').textContent,'Personal quote');
  assert.match(element('estimateNote').textContent,/not priced online/);
});

test('mixed lead keeps exterior subtotal separate; flooring has no estimated total',async()=>{
  const {element,run,payloads}=setup();
  run("setServiceIncluded('flooring',true); setServiceIncluded('window',true); setNumber('smallWindows',5); setNumber('windowSqft',1800); setNumber('flooringSqft',850)");
  element('flooringType').value='Carpet tiles';
  assert.equal(run('calculateEstimate()'),140);
  assert.equal(element('finalPrice').textContent,'$140 + flooring quote');
  element('customerName').value='Test Customer';
  element('customerAddress').value='123 Test Street, Calgary';
  element('customerEmail').value='customer@example.test';
  element('requestConsent').checked=true;
  element('requestTurnstileToken').value='mock-token';
  await run('sendRequestEmail()');
  assert.equal(payloads.length,1);
  assert.deepEqual(payloads[0].services,['Window Cleaning','Flooring & Baseboards']);
  assert.equal(payloads[0].estimate,null);
  assert.match(payloads[0].details,/Other selected services starting subtotal: \$140/);
  assert.match(payloads[0].details,/Carpet tiles/);
  assert.match(payloads[0].details,/850 sq ft/);
});

test('window-only calculator retains existing price',()=>{
  const {element,run}=setup();
  run("setServiceIncluded('window',true); setNumber('smallWindows',8); setNumber('windowSqft',1800)");
  assert.equal(run('calculateEstimate()'),140);
  assert.equal(element('finalPrice').textContent,'$140');
});
