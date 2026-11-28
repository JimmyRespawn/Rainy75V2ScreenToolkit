import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHarness,FakeDevice,syntheticBin} from './helpers/harness.mjs';

function applicationBin(pid,length=4099){
  const bytes=new Uint8Array(length),view=new DataView(bytes.buffer);
  view.setUint32(0,0x1000006f,true);
  view.setUint32(12,0x200000a0,true);
  bytes.set([18,1,0,2,0,0,0,64,0xb0,0x36,pid&255,pid>>>8,0,1,1,2,3,1],512);
  return bytes;
}

test('keyboard selection uses its own BIN and rejects screen and receiver files',async()=>{
  const h=await createHarness(),{ctx,get}=h,source=ctx.RainyFirmwareSource;
  await h.selectBin();
  const screenSelection=source.getSelection();
  get('fw-target-kbd').checked=true;
  get('fw-target-kbd').onchange();
  assert.equal(source.getTarget(),'kbd');
  assert.equal(get('fw-source-options').hidden,true);
  assert.equal(get('fw-custom-panel').hidden,false);
  assert.equal(get('fw-community-panel').hidden,true);
  assert.throws(()=>source.selectSource('community'));
  assert.equal(source.hasFirmware(),false);

  const keyboard=applicationBin(0x3075,284492),receiver=applicationBin(0x3071);
  const validate=ctx.RainyKeyboardBin.validate;
  assert.throws(()=>validate(syntheticBin()));
  assert.throws(()=>validate(receiver),/USB/);
  assert.throws(()=>validate(applicationBin(0x3075,278*1024+1)),/278 KiB/);
  // Even a small mainboard image with the shared header must fail the receiver check.
  assert.throws(()=>ctx.RainyReceiverBin.validate(applicationBin(0x3075)),/USB/);
  await h.selectBin(keyboard,'mainboard.bin');
  assert.equal(source.getSelection().writeSize,284672);
  assert.match(get('flash-target-name').textContent,/键盘主板/);
  const descriptor=ctx.FIRMWARE.kbd;
  assert(source.bytesFor(descriptor).subarray(keyboard.length).every(b=>b===255));
  source.selectTarget('ips');
  assert.equal(source.getSelection().sha256,screenSelection.sha256);
  assert.throws(()=>source.bytesFor(descriptor));
  source.selectTarget('rcv');
  assert.equal(source.hasFirmware(),false);
  source.selectTarget('kbd');
  assert.equal(source.getSelection().name,'mainboard.bin');
});

test('mainboard update switches through its BOOT and gates all flash packets by device identity',async()=>{
  const {ctx,get,state}=await createHarness();
  const code=await fs.readFile(new URL('../src/js/firmware/flasher.js',import.meta.url),'utf8');
  vm.runInContext(code,ctx);
  vm.runInContext("pick('kbd');sleep=async()=>{}",ctx);
  const app=new FakeDevice(0x3075),boot=new FakeDevice(0x3079);
  const screen=new FakeDevice(0x3078),receiver=new FakeDevice(0x3070);
  const sends=[];
  boot.collections[0].outputReports[0].items[0].reportCount=64;
  app.sendReport=async(id,packet)=>{
    sends.push({device:app,id,packet});
    state.authorized=[screen,receiver,boot];
  };
  boot.sendReport=async(id,packet)=>{
    sends.push({device:boot,id,packet});
    if(packet[0]!==0x83)boot.reply([0,0]);
  };
  screen.sendReport=receiver.sendReport=async()=>assert.fail('Wrote to an unrelated BOOT device');
  ctx.RainyFirmwareSource.bytesFor=descriptor=>{
    assert.equal(descriptor.iapPid,0x3079);
    return new Uint8Array(512);
  };
  state.authorized=[screen,receiver,app];
  await ctx.start();
  assert.match(get('log').children.at(-1).textContent,/烧录成功/);
  assert.equal(sends[0].device,app);
  assert.deepEqual(Array.from(sends[0].packet.subarray(0,4)),[0xbe,0xfc,4,0xed]);
  const flashing=sends.slice(1);
  assert(flashing.every(send=>send.device===boot&&send.id===0&&send.packet.length===64));
  assert.deepEqual(Array.from(flashing[0].packet.subarray(0,6)),[0x81,0,0,32,0,0]);
  assert(flashing.some(send=>send.packet[0]===0x80));
  assert(flashing.some(send=>send.packet[0]===0x82));
  assert.equal(flashing.at(-1).packet[0],0x83);

  const initialCount=sends.length;
  const otherVendor=new FakeDevice(0x3079);
  otherVendor.vendorId=0x1234;
  otherVendor.sendReport=async()=>assert.fail('Wrote to a device with a different vendor ID');
  state.authorized=[screen,receiver];
  state.chooser=[otherVendor];
  await ctx.start();
  assert.equal(sends.length,initialCount);
  assert.match(get('log').children.at(-1).textContent,/升级模式设备与所选部件不匹配/);
});
