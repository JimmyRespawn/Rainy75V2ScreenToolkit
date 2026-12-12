import test from 'node:test';import assert from 'node:assert/strict';
import { createHarness,FakeDevice,syntheticBin,until } from './helpers/harness.mjs';

test('navigation follows the visible menu orientation and keeps the active panel on resize',async()=>{
  const {ctx,get}=await createHarness();
  const menu=get('tool-tabs');
  function press(tab,key){
    for(const handle of get(tab).handlers.get('keydown'))handle({key,preventDefault(){}});
  }
  assert.equal(menu.getAttribute('aria-orientation'),'vertical');
  press('tab-info','ArrowDown');
  assert.equal(get('panel-flash').hidden,false);
  ctx.matchMedia().resize(true);
  assert.equal(menu.getAttribute('aria-orientation'),'horizontal');
  assert.equal(get('tab-flash').tabIndex,0);
  press('tab-flash','ArrowRight');
  assert.equal(get('rainy-manager').hidden,false);
  press('tab-animation','Home');
  assert.equal(get('panel-info').hidden,false);
});

test('firmware is absent until explicit selection; invalid files preserve the active image',async()=>{
  const {ctx,get,selectBin}=await createHarness();
  assert.equal(ctx.RainyFirmwareSource.hasFirmware(),false);assert.equal(get('btnStart').disabled,true);
  await ctx.start();assert.equal(get('tab-flash').getAttribute('aria-selected'),'true');
  const bytes=syntheticBin();get('fw-file').files=[{name:'screen.bin',size:bytes.length,arrayBuffer:async()=>bytes.buffer}];await get('fw-file').onchange();assert.equal(ctx.RainyFirmwareSource.hasFirmware(),false);
  await selectBin(bytes);const descriptor=ctx.FIRMWARE.ips,selected=ctx.RainyFirmwareSource.bytesFor(descriptor);assert.equal(selected.length,4608);assert(selected.slice(bytes.length).every(v=>v===255));
  const bad=syntheticBin();new DataView(bad.buffer).setUint32(4,0x08000101,true);await selectBin(bad,'wrong.bin');assert.equal(ctx.FIRMWARE.ips,descriptor);
  selected[0]^=1;assert.equal(ctx.RainyFirmwareSource.bytesFor(descriptor)[0],bytes[0]);
  get('fw-clear').onclick();assert.equal(ctx.RainyFirmwareSource.hasFirmware(),false);assert.equal(get('btnStart').disabled,true);
});

test('shared USB connection, serialized tools, flashing handoff and receiver switching',async()=>{
  const {ctx,get,state,selectBin,hidEvents}=await createHarness(),usb=new FakeDevice(),receiver=new FakeDevice(0x3071);state.authorized=[usb];
  assert.equal(state.choices,0);assert.equal(usb.opens,0);await ctx.RainyConnection.connect();assert.equal(usb.opens,1);assert.equal(get('info-battery').textContent,'98%');assert.equal(get('btnStart').disabled,true);
  assert.equal(get('info-fill').style.strokeDashoffset,'2');
  ctx.RainyTabs.select('tab-animation');await until(()=>ctx.RainyScreenManager.hasFiles()&&!ctx.RainyConnection.isBusy());assert.equal(usb.closes,0);assert.equal(state.choices,0);
  await get('info-light').onclick();assert.equal(usb.light[0]&1,1);assert.equal(usb.maxInflight,1);
  let release;const job=ctx.RainyConnection.run('exclusive',()=>new Promise(resolve=>release=resolve));await assert.rejects(ctx.RainyConnection.run('overlap',async()=>{}));release();await job;
  await selectBin();assert.equal(get('btnStart').disabled,false);await ctx.start();assert.equal(state.flashes,1);assert.equal(usb.opens,2);assert.equal(usb.closes,1);assert.equal(ctx.RainyConnection.getDevice(),usb);
  state.flashMode='pending';await ctx.start();assert.equal(get('btnStart').disabled,false);assert.equal(get('connection-connect').disabled,true);state.flashMode='success';await ctx.start();assert.equal(ctx.RainyConnection.getDevice(),usb);
  await ctx.RainyConnection.disconnect();
  assert.equal(get('info-fill').style.strokeDashoffset,'100');
  assert.equal(get('info-battery').textContent,'—');
  state.authorized=[receiver];await ctx.RainyConnection.connect();assert.equal(ctx.RainyConnection.getState().mode,'wireless');assert.equal(ctx.RainyScreenManager.isConnected(),false);
  state.chooser=[];const count=state.flashes;await ctx.start();assert.equal(state.flashes,count);assert.equal(ctx.RainyConnection.getDevice(),receiver);
  state.chooser=[usb];state.authorized=[usb];await ctx.start();assert.equal(state.lastFilters[0].productId,0x3075);assert.equal(ctx.RainyConnection.getDevice(),usb);
  usb.silent=true;const refresh=ctx.RainyBasicInfo.refresh();await new Promise(resolve=>setTimeout(resolve,0));hidEvents.get('disconnect')({device:usb});await refresh;assert.equal(ctx.RainyConnection.getDevice(),null);assert.equal(ctx.RainyConnection.isBusy(),false);
});

test('device details and log are available independently of a device connection',async()=>{
  const {get}=await createHarness();
  for(const id of ['info-details','info-log']){
    get(id).onclick();
    assert.equal(get(id+'-dialog').open,true);
    get(id+'-dialog').close();
  }
});

test('the manual opens as a dialog and filters real shortcuts, notes and translated text without a device',async()=>{
  const {get}=await createHarness();
  const dialog=get('keyboard-manual'),open=get('info-manual');
  const rows=get('keyboard-manual-rows'),search=get('keyboard-manual-search');
  const visible=()=>rows.children.filter(row=>!row.hidden).map(row=>row.getAttribute('data-key'));
  const filter=value=>{
    search.value=value;
    search.handlers.get('input')[0]();
    return visible();
  };
  open.onclick();
  assert.equal(dialog.open,true);
  assert.equal(visible().length,36);
  assert.equal(new Set(visible()).size,36);
  assert.deepEqual(filter('键盘背光 亮度'),['F5','F6','↑','↓']);
  assert.deepEqual(filter('１０００ hz'),['H']);
  assert.deepEqual(filter('FN + PgUp'),['PgUp']);
  assert.deepEqual(filter('没有这个功能'),[]);
  assert.equal(get('keyboard-manual-empty').hidden,false);
  dialog.close();
  open.onclick();
  assert.equal(search.value,'');
  assert.equal(visible().length,36);
  assert.equal(get('keyboard-manual-empty').hidden,true);
  rows.children[0].children[1].children[0].children[0].textContent='Decrease screen brightness';
  assert.deepEqual(filter('screen brightness'),['F1']);
});

test('manual stars pin newest first, persist across loads and restore the original order when removed',async()=>{
  const saved=new Map();
  const storage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)};
  async function open(localStorage){
    const {get}=await createHarness({localStorage});
    get('info-manual').onclick();
    const rows=get('keyboard-manual-rows');
    const keys=()=>rows.children.map(row=>row.getAttribute('data-key'));
    const star=key=>rows.children.find(row=>row.getAttribute('data-key')===key).children.at(-1);
    return {get,keys,star};
  }
  const first=await open(storage);
  const original=first.keys();
  const search=first.get('keyboard-manual-search');
  search.value='蓝牙';
  search.handlers.get('input')[0]();
  first.star('3').onclick({detail:1});
  assert.equal(first.keys()[0],'3');
  assert.equal(first.star('3').getAttribute('aria-pressed'),'true');
  // The polling-rate note for Fn + H also mentions Bluetooth.
  const matches=first.get('keyboard-manual-rows').children.filter(row=>!row.hidden);
  assert.deepEqual(matches.map(row=>row.getAttribute('data-key')),['3','1','2','H']);
  first.star('1').onclick({detail:0});
  const next=await open(storage);
  assert.deepEqual(next.keys().slice(0,2),['1','3']);
  next.star('3').onclick({detail:1});
  assert.equal(next.star('3').getAttribute('aria-pressed'),'false');
  next.star('1').onclick({detail:1});
  assert.deepEqual(next.keys(),original);
  assert.deepEqual((await open(storage)).keys(),original);
  const blocked=await open({getItem:()=>'{bad json',setItem(){throw Error('storage blocked');}});
  blocked.star('H').onclick({detail:1});
  assert.equal(blocked.keys()[0],'H');
});

test('image checks reject wrong target addresses and over-sized data',async()=>{
  const {ctx}=await createHarness(),validate=ctx.RainyScreenBin.validate;
  assert.throws(()=>validate(new Uint8Array(10)));assert.throws(()=>validate(new Uint8Array(0x7C001)));
  const wrong=syntheticBin();new DataView(wrong.buffer).setUint32(4,0x08000101,true);assert.throws(()=>validate(wrong));assert.equal(validate(syntheticBin()).padded.length,4608);
});
