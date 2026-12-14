(function(){
  'use strict';
  const BASE=0x2000;
  // Size limits for the supported application layouts.
  const receiver={
    pid:0x3071,max:56*1024,
    sizeExceptions:[
      {length:63748,sha256:'92aab2ee8b9928ad2614343bcdc69ed50fb3c712e088dbf7c229a1a6fc8ccb5d'}, // Official v0.67
      {length:67595,sha256:'77b854412cf761045a7cab1a7170c075a4267c3cad2de30a7c81b135993c3411'}, // Temporary LampArray Test06
      {length:67595,sha256:'e1b35f830b5c5b211a45be83d8e380ae15de2d6043adc61b0543a80057cc4046'} // Temporary LampArray Test06 EP0Fix
    ]
  };
  const keyboard={
    pid:0x3075,max:278*1024,requiresUsbId:true,
    sizeExceptions:[
      {length:307628,sha256:'15fa7d4e7e54bd989150b8520ec43a73c3fd92bd2ce337c80c4927abecd3bb05'} // Official v0.89
    ]
  };

  function checkUsbProduct(view,{pid,requiresUsbId}){
    let found=false;
    for(let i=0;i+18<=view.byteLength;i++){
      if(view.getUint8(i)!==18||view.getUint8(i+1)!==1||view.getUint16(i+8,true)!==0x36B0)continue;
      if(view.getUint16(i+10,true)!==pid)throw Error('固件内的 USB 设备编号与所选部件不匹配。');
      found=true;
    }
    if(requiresUsbId&&!found)throw Error('未找到 Rainy75 V2 键盘主板的 USB 设备编号。');
  }

  function validate(bytes,layout,fingerprint){
    if(!(bytes instanceof Uint8Array)||bytes.length<256)throw Error('BIN 太小或为空。');
    const size=Math.ceil(bytes.length/512)*512;
    // Match the original BIN, before padding, against exceptions for this target.
    if(size>layout.max&&!layout.sizeExceptions.some(image=>image.length===bytes.length&&image.sha256===fingerprint)){
      throw Error('BIN 超出本工具当前支持范围（最大 '+layout.max/1024+' KiB）。');
    }
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),jump=view.getUint32(0,true);
    if((jump&0xfff)!==0x6f)throw Error('此文件缺少受支持的 RISC-V 应用启动入口。');
    let offset=((jump>>>31)<<20)|(((jump>>>12)&255)<<12)|(((jump>>>20)&1)<<11)|(((jump>>>21)&1023)<<1);
    if(offset&0x100000)offset-=0x200000;
    if(offset<0xA0||offset+2>bytes.length)throw Error('启动入口超出了应用镜像范围。');
    if(view.getUint32(12,true)!==0x200000A0)throw Error('BIN 的 RAM 向量与支持的应用布局不符。');
    checkUsbProduct(view,layout);
    const padded=new Uint8Array(size);padded.fill(255);padded.set(bytes);
    return {padded,originalLength:bytes.length,startAddress:BASE,entry:BASE+offset};
  }
  window.RainyReceiverBin={validate:(bytes,fingerprint)=>validate(bytes,receiver,fingerprint)};
  window.RainyKeyboardBin={validate:(bytes,fingerprint)=>validate(bytes,keyboard,fingerprint)};
})();
