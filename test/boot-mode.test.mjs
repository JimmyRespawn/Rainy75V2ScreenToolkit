import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHarness,FakeDevice} from './helpers/harness.mjs';

async function bootTool(target){
  const harness=await createHarness();
  const {ctx,get}=harness;
  get('boot-target').value=target;
  for(const file of ['firmware/flasher','ui/boot-mode']){
    const script=await fs.readFile(new URL('../src/js/'+file+'.js',import.meta.url),'utf8');
    vm.runInContext(script,ctx,{filename:file});
  }
  vm.runInContext('sleep=async()=>{}',ctx);
  return harness;
}

function bootDevice(pid,reportId=0){
  const device=new FakeDevice(pid);
  device.collections=[{outputReports:[{reportId,items:[{reportSize:8,reportCount:64}]}]}];
  return device;
}

test('About enters and exits screen BOOT without requesting firmware or sending erase or write commands',async()=>{
  const {ctx,get,state}=await bootTool('ips');
  const app=new FakeDevice(0x3075),boot=bootDevice(0x3078,7),packets=[];
  state.authorized=[app];
  ctx.RainyFirmwareSource.bytesFor=()=>assert.fail('BOOT must not read a firmware file');
  await ctx.RainyConnection.connect({bootstrap:false});
  app.sendReport=async(id,packet)=>{packets.push([id,packet]);state.authorized=[boot];};
  boot.sendReport=async(id,packet)=>{packets.push([id,packet]);state.authorized=[app];};

  await get('boot-enter').onclick();
  assert.match(get('boot-status').textContent,/^已进入 BOOT/);
  assert.equal(state.choices,0);
  assert.equal(ctx.RainyConnection.getDevice(),null);
  assert.equal(app.opened,false);

  state.chooser=[boot];
  await get('boot-exit').onclick();
  assert.match(get('boot-status').textContent,/^已退出 BOOT/);
  assert.equal(state.lastFilters[0].productId,0x3078);
  assert.equal(boot.opened,false);
  const enter=new Uint8Array(256),exit=new Uint8Array(64);
  enter.set([0xbe,0xfc,5,0,0xed]);exit.set([0x83,0]);
  assert.deepEqual(packets,[[0,enter],[7,exit]]);
});

test('About handles receiver authorization, cancellation and a restart before normal mode is authorized',async()=>{
  const {ctx,get,state}=await bootTool('rcv');
  const app=new FakeDevice(0x3071),boot=bootDevice(0x3070),otherReceiver=new FakeDevice(0x3071);
  const packets=[];
  state.authorized=[app,otherReceiver];state.chooser=[app];
  app.sendReport=async(id,packet)=>{packets.push([id,packet]);state.authorized=[boot,otherReceiver];};
  await get('boot-enter').onclick();
  assert.equal(state.lastFilters[0].productId,0x3071);
  assert.match(get('boot-status').textContent,/^已进入 BOOT/);

  vm.runInContext('pendingFlash=FIRMWARE.rcv;RainyConnection.refreshUi()',ctx);
  assert.equal(get('boot-enter').disabled,true);
  assert.equal(get('boot-exit').disabled,false);
  assert.equal(get('boot-target').disabled,true);
  state.chooser=[];
  await get('boot-exit').onclick();
  assert.match(get('boot-status').textContent,/^已取消设备选择/);
  assert.equal(vm.runInContext('pendingFlash===FIRMWARE.rcv',ctx),true);

  state.chooser=[boot];
  boot.sendReport=async(id,packet)=>{packets.push([id,packet]);state.authorized=[otherReceiver];};
  await get('boot-exit').onclick();
  assert.equal(state.lastFilters[0].productId,0x3070);
  assert.match(get('boot-status').textContent,/^已发送退出指令/);
  assert.equal(vm.runInContext('pendingFlash',ctx),null);
  assert.equal(get('boot-target').disabled,false);
  const enter=new Uint8Array(256),exit=new Uint8Array(64);
  enter.set([0xbe,0xfc,4,0xed]);exit.set([0x83,0]);
  assert.deepEqual(packets,[[0,enter],[0,exit]]);
});
