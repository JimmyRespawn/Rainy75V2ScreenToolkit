(function(){
  'use strict';

  // The physical key stays the same across languages, searches and changes in list order.
  const shortcuts=[
    {key:'F1', group:'display', icon:'dim', action:'降低屏幕亮度'},
    {key:'F2', group:'display', icon:'bright', action:'提高屏幕亮度'},
    {key:'F3', group:'system', icon:'home', action:'主页', mac:'调度中心'},
    {key:'F4', group:'system', icon:'mail', action:'邮件', mac:'启动台'},
    {key:'F5', group:'system', icon:'calculator', action:'计算器', mac:'降低键盘背光亮度'},
    {key:'F6', group:'system', icon:'app', action:'播放器', mac:'提高键盘背光亮度'},
    {key:'F7', group:'media', icon:'previous', action:'上一曲'},
    {key:'F8', group:'media', icon:'play', action:'播放／暂停'},
    {key:'F9', group:'media', icon:'next', action:'下一曲'},
    {key:'F10', group:'media', icon:'mute', action:'静音'},
    {key:'F11', group:'media', icon:'quieter', action:'降低音量'},
    {key:'F12', group:'media', icon:'louder', action:'提高音量'},
    {key:'↑', group:'light', icon:'bright', action:'提高键盘背光亮度', note:'达到极限时，键盘背光闪白三次。'},
    {key:'↓', group:'light', icon:'dim', action:'降低键盘背光亮度', note:'达到极限时，键盘背光闪白三次。'},
    {key:'←', group:'light', icon:'slower', action:'降低背光速度', note:'达到极限时，键盘背光闪白三次。'},
    {key:'→', group:'light', icon:'faster', action:'提高背光速度', note:'达到极限时，键盘背光闪白三次。'},
    {key:'|', group:'light', icon:'sparkle', action:'切换背光灯效'},
    {key:'Enter', group:'light', icon:'palette', action:'切换背光颜色'},
    {key:'Win-L', group:'system', icon:'lock', action:'锁定 Windows 键', mac:'不支持锁定 Windows 键', note:'锁定时 Windows 键亮白灯，解锁后恢复整体背光。'},
    {key:'Esc', group:'system', icon:'reset', action:'复位', note:'长按 3 秒，键盘背光闪白三次。'},
    {key:'Delete', group:'light', icon:'power', action:'开关键盘背光'},
    {key:'1', group:'connection', icon:'bluetooth', action:'蓝牙 1'},
    {key:'2', group:'connection', icon:'bluetooth', action:'蓝牙 2'},
    {key:'3', group:'connection', icon:'bluetooth', action:'蓝牙 3'},
    {key:'4', group:'connection', icon:'wireless', action:'2.4G 模式'},
    {key:'5', group:'connection', icon:'usb', action:'USB 模式'},
    {key:'−', group:'display', icon:'power', action:'开关 TFT 屏幕／点阵屏'},
    {key:'+', group:'display', icon:'display', action:'切换 TFT 画面／点阵屏灯效'},
    {key:'}', group:'display', icon:'bright', action:'提高 TFT 屏幕／点阵屏亮度'},
    {key:'{', group:'display', icon:'dim', action:'降低 TFT 屏幕／点阵屏亮度'},
    {key:'PgUp', group:'display', icon:'faster', action:'提高点阵屏灯效速度'},
    {key:'PgDn', group:'display', icon:'slower', action:'降低点阵屏灯效速度'},
    {key:'>', group:'display', icon:'palette', action:'切换点阵屏颜色', note:'依次切换红、青、蓝、紫、绿、白和彩色。'},
    {key:'A / S', group:'system', icon:'keyboard', action:'A 切换到 Windows 模式（默认），A 键闪红三次。', mac:'S 切换到 macOS 模式，S 键闪红三次。'},
    {key:'Backspace', group:'connection', icon:'battery', action:'显示充电状态', note:'充电时数字键 1–0 显示绿色波浪，充满后绿灯常亮。'},
    {key:'H', group:'system', icon:'pulse', action:'回报率（默认 8000 Hz）', note:'H 键闪三次提示当前档位。白色 1000 Hz，黄色 2000 Hz，橙色 4000 Hz，红色 8000 Hz。仅 USB 和 2.4G 可调，蓝牙固定蓝灯。'}
  ];

  const paths={
    dim:'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 3v1m0 16v1M3 12h1m16 0h1M5.6 5.6l.7.7m11.4 11.4.7.7M5.6 18.4l.7-.7M17.7 6.3l.7-.7',
    bright:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
    home:'m3 10 9-8 9 8M5 9v12h5v-7h4v7h5V9',
    mail:'M3 6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM3 7l9 6 9-6',
    calculator:'M5 4q0-2 2-2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2ZM9 7h6m-6 5h.1m5.9 0h.1M9 17h.1m5.9 0h.1',
    app:'M4 5h16v14H4ZM10 9l5 3-5 3z',
    previous:'M5 5v14m14-14L8 12l11 7z',
    play:'M4 5v14l10-7zM17 6v12m4-12v12',
    next:'M19 5v14M5 5l11 7-11 7z',
    mute:'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
    quieter:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6',
    louder:'M3 9h4l5-4v14l-5-4H3zM15 9q3 3 0 6m3-9q6 6 0 12',
    slower:'m11 6-6 6 6 6m8-12-6 6 6 6',
    faster:'m5 6 6 6-6 6m8-12 6 6-6 6',
    sparkle:'m10 4 2.3 6.7L19 13l-6.7 2.3L10 22l-2.3-6.7L1 13l6.7-2.3zM19 2v5m-2.5-2.5h5',
    palette:'M12 3a9 9 0 1 0 0 18c4 0-1-6 4-6h2q3 0 3-3a9 9 0 0 0-9-9ZM7 12h.1M10 8h.1M15 8h.1m2.9 3h.1',
    lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
    reset:'M3 4v6h6M3 10a9 9 0 1 1 2 8',
    power:'M12 2v9M6 5a9 9 0 1 0 12 0',
    bluetooth:'m6 6 12 12-6 4V2l6 4L6 18',
    wireless:'M2 9q10-10 20 0M5 13q7-7 14 0M8.5 16.5q3.5-3.5 7 0M12 20h.1',
    usb:'M12 21V3m-3 3 3-3 3 3M6 9v4l6 4m6-6v3l-6 4M5 9h2m10 0h2v2h-2z',
    display:'M3 4h18v13H3ZM12 17v3m-4 0h8',
    keyboard:'M2 5h20v14H2zM6 10h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 14h8',
    battery:'M2 7h17v10H2zM22 10v4M6 10v4m4-4v4',
    pulse:'M2 12h5l3-9 4 18 3-9h5',
    star:'m12 2.5 3 6.1 6.8 1-4.9 4.8 1.2 6.7-6.1-3.2-6.1 3.2 1.2-6.7-4.9-4.8 6.8-1z'
  };

  const dialog=document.getElementById('keyboard-manual');
  const search=document.getElementById('keyboard-manual-search');
  const list=document.getElementById('keyboard-manual-rows');
  const scroll=document.getElementById('keyboard-manual-scroll');
  const count=document.getElementById('keyboard-manual-count');
  const empty=document.getElementById('keyboard-manual-empty');
  const status=document.getElementById('keyboard-manual-status');
  const hint=status.textContent;
  const storageKey='rainy-manual-stars';

  function element(tag,className,text){
    const node=document.createElement(tag);
    node.className=className;
    if(text)node.textContent=text;
    return node;
  }

  function symbol(name){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    const path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',paths[name]);
    svg.append(path);
    return svg;
  }

  function createRow({key,group,icon,action,mac,note}){
    const row=element('li','manual-row');
    row.setAttribute('data-key',key);
    const badge=element('span','manual-icon '+group);
    badge.append(symbol(icon));

    const copy=element('div','manual-copy');
    const fields=[];
    function addLine(text,system){
      const line=element('div','manual-action');
      if(system)line.append(element('span','manual-os',system));
      const label=element('span','manual-text',text);
      fields.push(label);
      line.append(label);
      copy.append(line);
    }
    addLine(action,mac?'Windows':'');
    if(mac)addLine(mac,'macOS');
    if(note){
      const detail=element('p','manual-note',note);
      fields.push(detail);
      copy.append(detail);
    }

    const combo=element('div','manual-combo');
    combo.append(element('kbd','manual-fn','Fn'),element('span','manual-plus','+'));
    for(const part of key.split(' / ')){
      if(combo.children.length>2)combo.append(element('span','manual-plus','/'));
      combo.append(element('kbd','manual-key',part));
    }
    const star=element('button','manual-star');
    star.type='button';
    star.append(symbol('star'));
    star.onclick=event=>toggle(key,event.detail===0);
    row.append(badge,copy,combo,star);
    return {row,star,fields};
  }

  const entries=new Map(shortcuts.map(item=>[item.key,createRow(item)]));
  const stars=new Set();
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(Array.isArray(saved))for(const key of saved)if(entries.has(key))stars.add(key);
  }catch{/* The guide also works without browser storage. */}

  function showOrder(){
    const pinned=[],other=[];
    for(const [key,{row,star}] of entries){
      const active=stars.has(key);
      const label=(active?'取消星标':'添加星标')+' Fn + '+key;
      star.setAttribute('aria-pressed',String(active));
      star.setAttribute('aria-label',label);
      star.setAttribute('title',label);
      if(!active)other.push(row);
    }
    for(const key of stars)pinned.push(entries.get(key).row);
    list.replaceChildren(...pinned.reverse(),...other);
  }

  function toggle(key,keyboard){
    if(stars.has(key))stars.delete(key);
    else stars.add(key);
    try{localStorage.setItem(storageKey,JSON.stringify([...stars]));}catch{/* Keep changes in memory. */}
    const top=scroll.scrollTop;
    showOrder();
    status.textContent=(stars.has(key)?'已置顶':'已移除星标')+' Fn + '+key;
    // Keep the current reading position for pointer users, and follow keyboard focus.
    scroll.scrollTop=top;
    if(keyboard)entries.get(key).star.focus();
  }

  const normalize=text=>text.normalize('NFKC').toLowerCase().replaceAll('−','-').replace(/fn\s*\+\s*/g,'fn+');
  function filter(){
    const terms=normalize(search.value).trim().split(/\s+/).filter(Boolean);
    let matches=0;
    for(const [key,{row,fields}] of entries){
      const text=normalize('Fn+'+key+' '+fields.map(field=>field.textContent).join(' '));
      row.hidden=!terms.every(term=>text.includes(term));
      if(!row.hidden)matches++;
    }
    empty.hidden=matches>0;
    count.textContent=matches+' / '+entries.size;
    scroll.scrollTop=0;
  }

  showOrder();
  search.addEventListener('input',filter);
  document.getElementById('info-manual').onclick=()=>{
    search.value='';
    status.textContent=hint;
    dialog.showModal();
    filter();
    search.focus();
  };
})();
