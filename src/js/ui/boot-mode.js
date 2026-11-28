(function(){
'use strict';
const connection=window.RainyConnection;
const targetSelect=document.getElementById('boot-target');
const enter=document.getElementById('boot-enter');
const exit=document.getElementById('boot-exit');
const status=document.getElementById('boot-status');

function render(){
 if(pendingFlash){
   const key=Object.keys(FIRMWARE).find(key=>FIRMWARE[key]===pendingFlash);
   if(key&&targetSelect.value!==key){
     targetSelect.value=key;
     status.textContent='';
   }
 }
 const fw=FIRMWARE[targetSelect.value];
 enter.disabled=!connection.canSetBootMode(fw,false);
 exit.disabled=!connection.canSetBootMode(fw,true);
 targetSelect.disabled=exit.disabled||!!pendingFlash;
}

async function changeMode(exiting){
 status.textContent=exiting?'正在退出 BOOT…':'正在进入 BOOT…';
 try{
   const result=await connection.setBootMode(FIRMWARE[targetSelect.value],exiting);
   if(result==='cancelled'){
     status.textContent='已取消设备选择。';
   }else if(result==='changed'){
     status.textContent=exiting?'已退出 BOOT，可点击顶部「连接设备」。':'已进入 BOOT，可在这里退出，或前往「固件烧录」。';
   }else if(exiting&&result==='stayed'){
     status.textContent='已发送退出指令，设备仍显示为 BOOT。若此前中断了烧录，可能需要恢复固件。';
   }else{
     status.textContent=exiting?'已发送退出指令，请在顶部重新连接以确认。':'已发送进入指令。可点击「退出 BOOT」，查看浏览器设备列表中是否有升级模式设备。';
   }
 }catch(error){
   status.textContent=error.name==='NotFoundError'?'已取消设备选择。':'BOOT 操作未完成。'+(error.message||'');
 }
}

enter.onclick=()=>changeMode(false);
exit.onclick=()=>changeMode(true);
targetSelect.onchange=()=>{status.textContent='';render();};
connection.subscribe(render);
if(!navigator.hid)status.textContent='请使用支持 WebHID 的 Chrome 或 Edge';
})();
