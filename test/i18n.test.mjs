import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import vm from 'node:vm';
const scripts=await Promise.all(['locales/ja','locales/zh-Hant','locales/ko','i18n'].map(file=>
  fs.readFile(new URL('../src/js/ui/'+file+'.js',import.meta.url),'utf8')
));
function harness(browserLanguage='en-US',saved=null){
  const root={nodeType:1,childNodes:[],closest:()=>false,getAttribute:()=>null},select={value:''};
  const text={nodeType:3,nodeValue:'基础信息',parentElement:root};root.childNodes.push(text);
  const label={nodeType:1,childNodes:[],closest:()=>false,attrs:{'aria-label':'键盘 RGB 灯光'},getAttribute(key){return this.attrs[key]??null;},setAttribute(key,value){this.attrs[key]=value;}};root.childNodes.push(label);
  const protectedElement={nodeType:1,childNodes:[],closest:()=>true};
  const fileName={nodeType:3,nodeValue:'键盘主板固件.bin',parentElement:protectedElement};
  protectedElement.childNodes.push(fileName);root.childNodes.push(protectedElement);
  let callback,languageChanged;const stored={value:saved};
  const languages=Array.isArray(browserLanguage)?browserLanguage:[browserLanguage];
  const context={document:{documentElement:root,readyState:'complete',getElementById:()=>select},navigator:{languages},localStorage:{getItem:()=>stored.value,setItem:(_,value)=>stored.value=value},MutationObserver:class{constructor(fn){callback=fn;}observe(){}disconnect(){}},WeakMap};
  context.window=context;context.addEventListener=(_,fn)=>languageChanged=fn;vm.createContext(context);
  for(const code of scripts)vm.runInContext(code,context);
  return {root,text,label,fileName,select,context,stored,mutate:()=>callback([{type:'characterData',target:text}]),languageChanged};
}
test('language auto detection, manual override, restored Chinese and live device messages',()=>{
  const h=harness();assert.equal(h.root.lang,'en');assert.equal(h.text.nodeValue,'Device info');assert.equal(h.label.attrs['aria-label'],'Keyboard RGB lighting');
  h.text.nodeValue='正在连接设备…';h.mutate();assert.equal(h.text.nodeValue,'Connecting…');
  h.select.value='zh';h.select.onchange();assert.equal(h.root.lang,'zh-CN');assert.equal(h.text.nodeValue,'正在连接设备…');assert.equal(h.label.attrs['aria-label'],'键盘 RGB 灯光');assert.equal(h.stored.value,'zh');
  h.select.value='en';h.select.onchange();assert.equal(h.text.nodeValue,'Connecting…');
  const sha='002a6d6af25d5ef4ac78ec116d0f28164d3669400790807e43be09b7076e2f62';assert.equal(h.context.RainyI18n.translate(sha),sha);assert.equal(h.context.RainyI18n.translate('firmware/bongocat/Rainy75V2_IPS_BongoCat_v1_3f_Sleep_Ear_Twitch_TEST.bin'),'firmware/bongocat/Rainy75V2_IPS_BongoCat_v1_3f_Sleep_Ear_Twitch_TEST.bin');
  assert.equal(harness('fr-FR').root.lang,'en');assert.equal(harness('en-US','zh').root.lang,'zh-CN');
});

test('automatic selection follows supported browser languages and Chinese script tags',()=>{
  for(const locale of ['zh-TW','zh-HK','zh-MO','zh-Hant','zh-Hant-CN']){
    assert.equal(harness(locale).root.lang,'zh-Hant',locale);
  }
  for(const locale of ['zh','zh-CN','zh-SG','zh-Hans-TW']){
    assert.equal(harness(locale).root.lang,'zh-CN',locale);
  }
  assert.equal(harness('ja-JP').root.lang,'ja');
  assert.equal(harness('ko-KR').root.lang,'ko');
  assert.equal(harness(['fr-FR','ko-KR','en-US']).root.lang,'ko');
  assert.equal(harness(['fr-FR','ja-JP','en-US']).root.lang,'ja');
  assert.equal(harness(['en-US','ja-JP']).root.lang,'en');
});

test('manual star actions and feedback are localized without changing the key names',()=>{
  for(const locale of ['en','ko','ja','zh-Hant']){
    const {translate}=harness('en',locale).context.RainyI18n;
    for(const message of ['添加星标','取消星标','已置顶','已移除星标']){
      const text=translate(message+' Fn + PgUp');
      assert.notEqual(text,message+' Fn + PgUp',locale);
      assert(text.endsWith(' Fn + PgUp'));
    }
  }
});

test('Korean translates the interface, manual search and live messages',()=>{
  const h=harness('en-US','ko');
  assert.equal(h.root.lang,'ko');
  assert.equal(h.text.nodeValue,'기본 정보');
  assert.equal(h.label.attrs['aria-label'],'키보드 RGB 조명');
  const {translate}=h.context.RainyI18n;
  assert.equal(translate('搜索功能或说明'),'기능 또는 설명 검색');
  assert.equal(translate('选择要更新的部件'),'업데이트할 부품 선택');
  assert.equal(translate('正在读取屏幕上的壁纸…'),'화면의 배경화면을 읽는 중…');
  assert.equal(translate('已选设备：Rainy75 V2'),'선택한 기기: Rainy75 V2');

  h.text.nodeValue='正在连接设备…';
  h.mutate();
  assert.equal(h.text.nodeValue,'기기에 연결 중…');
  h.select.value='zh';
  h.select.onchange();
  assert.equal(h.text.nodeValue,'正在连接设备…');
  h.select.value='ko';
  h.select.onchange();
  assert.equal(h.stored.value,'ko');
  assert.equal(h.text.nodeValue,'기기에 연결 중…');
  assert.equal(h.fileName.nodeValue,'键盘主板固件.bin');
});

test('Japanese and Traditional Chinese localize live text while preserving file names and manual preferences',()=>{
  const h=harness('ja-JP','zh-Hant');
  assert.equal(h.root.lang,'zh-Hant');
  assert.equal(h.text.nodeValue,'基本資訊');
  assert.equal(h.label.attrs['aria-label'],'鍵盤 RGB 燈光');

  h.text.nodeValue='正在连接设备…';
  h.mutate();
  assert.equal(h.text.nodeValue,'正在連接裝置…');
  h.select.value='ja';
  h.select.onchange();
  assert.equal(h.root.lang,'ja');
  assert.equal(h.text.nodeValue,'デバイスに接続しています…');
  assert.equal(h.stored.value,'ja');
  assert.equal(h.fileName.nodeValue,'键盘主板固件.bin');
  assert.equal(h.context.RainyI18n.translate('固件内的 USB 设备编号与所选部件不匹配。'),'ファームウェア内のUSB製品IDが選択した部品と一致しません。');

  h.context.navigator.languages=['zh-HK'];
  h.languageChanged();
  assert.equal(h.root.lang,'ja');
  h.select.value='auto';
  h.select.onchange();
  assert.equal(h.root.lang,'zh-Hant');
  assert.equal(h.text.nodeValue,'正在連接裝置…');
});
