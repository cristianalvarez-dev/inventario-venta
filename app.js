"use strict";
{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur=n=>(n==null||n===''||isNaN(n))?'—':Number(n).toLocaleString('es-ES',{maximumFractionDigits:2})+' €';
const CATS=['Muebles','Electrodomésticos','Electrónica','Ropa y calzado','Hogar y decoración','Objetos pequeños','Libros, música y ocio','Deporte','Bebés y niños','Otros'];
const CONDS=['Nuevo con etiqueta','Nuevo sin etiqueta','Como nuevo','Buen estado','Aceptable','Para piezas o reparar'];
const STATUS=[['borrador','Borrador'],['listo','Listo para publicar'],['publicado','Publicado'],['reservado','Reservado'],['vendido','Vendido']];
const SL=Object.fromEntries(STATUS);
const PLATS=['Wallapop','Vinted','eBay','Milanuncios','Facebook Marketplace','Todocolección'];
const URLS={'Wallapop':'https://es.wallapop.com/app/catalog/upload','Vinted':'https://www.vinted.es/items/new','Facebook Marketplace':'https://www.facebook.com/marketplace/create/item','eBay':'https://www.ebay.es/sl/sell','Milanuncios':'https://www.milanuncios.com/'};
const LK='inv-venta-v1';
const lsRaw={get:k=>{try{return localStorage.getItem(LK+'-'+k)||''}catch(e){return ''}},set:(k,v)=>{try{localStorage.setItem(LK+'-'+k,v)}catch(e){}},del:k=>{try{localStorage.removeItem(LK+'-'+k)}catch(e){}}};
const SYNC=/^(ai-|zone$)/;
let prof={nombre:'',ajustes:{}},profT=null,G={},escRow=null;
const ls={get:k=>SYNC.test(k)?String(prof.ajustes[k]??''):lsRaw.get(k),set:(k,v)=>{if(!SYNC.test(k))return lsRaw.set(k,v);v=String(v??'');if(prof.ajustes[k]===v)return;prof.ajustes[k]=v;saveProf()},del:k=>{if(!SYNC.test(k))return lsRaw.del(k);delete prof.ajustes[k];saveProf()}};
function saveProf(){clearTimeout(profT);profT=setTimeout(async()=>{if(!me)return;const r=await sb.from('perfiles').upsert({id:me.id,nombre:prof.nombre||null,ajustes:prof.ajustes,actualizado:new Date().toISOString()});if(r.error)toast('No se pudieron guardar los ajustes: '+r.error.message)},500)}
const fill=(id,arr)=>{$(id).innerHTML=arr.map(a=>Array.isArray(a)?`<option value="${a[0]}">${esc(a[1])}</option>`:`<option>${esc(a)}</option>`).join('')};
fill('#fCat',CATS);fill('#fCond',CONDS);fill('#fStatus',STATUS);fill('#fSoldOn',[['','Sin indicar'],...PLATS.map(p=>[p,p]),['En persona','En persona / otro']]);fill('#fltCat',[['','Todas las categorías'],...CATS.map(c=>[c,c])]);
const ref=i=>String(i.id||'').slice(-4).toUpperCase();
const days=t=>t?Math.floor((Date.now()-t)/864e5):null;

const PROV={
  gemini:{n:'Google Gemini (gratis con límites)',model:'gemini-flash-latest',key:'https://aistudio.google.com/apikey',info:'Nivel gratuito con límite diario de peticiones. En el nivel gratuito Google puede usar los datos para mejorar sus productos. Clave en aistudio.google.com/apikey.'},
  openrouter:{n:'OpenRouter (modelos gratis)',model:'openrouter/free',base:'https://openrouter.ai/api/v1',info:'"openrouter/free" elige un modelo gratuito al azar entre los disponibles; los modelos gratis tienen límites de uso. Clave en openrouter.ai/keys.'},
  groq:{n:'Groq (gratis con límites)',model:'qwen/qwen3.8-27b',base:'https://api.groq.com/openai/v1',info:'Plan gratuito con límites diarios. Usa un modelo con visión (pulsa "Ver modelos"). Clave en console.groq.com/keys.'},
  anthropic:{n:'Claude (Anthropic, de pago)',model:'claude-haiku-5-5',info:'Pago por uso con saldo previo. Clave en console.anthropic.com.'},
  custom:{n:'Otro compatible con OpenAI (Ollama, LM Studio…)',model:'',base:'',info:'Para Ollama en tu ordenador: URL http://localhost:11434/v1, un modelo con visión y permitir este origen en OLLAMA_ORIGINS. La clave puede quedar vacía.'}
};
let items=[],filter='todos',query='',cat='',sortBy='upd',cur=null,photos=[],ready=false,dirty=false;
const urls=new Map(); // photoId -> objectURL

function toast(t,act,fn,ms){const e=$('#toast');e.textContent=t;if(act){const b=document.createElement('button');b.textContent=act;b.onclick=()=>{e.classList.add('hide');fn()};e.appendChild(b)}e.classList.remove('hide');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.add('hide'),ms||2400)}
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);

/* ---------- nube (Supabase) ---------- */
const CFG=window.APP_CONFIG||{};
const sb=(CFG.supabaseUrl&&CFG.supabaseKey&&window.supabase)?window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const recov=/type=recovery/.test(location.hash);
let me=null,isAdmin=false,chan=null,rt=null,ownerId=null,shares=[],myEsc=null;
const own=()=>ownerId||me.id;
const chk=r=>{if(r.error)throw r.error;return r.data};
const fpath=id=>own()+'/'+id+'.jpg';
// caché local de fotos para no descargarlas cada vez (se borra al cerrar sesión)
function openDB(name,stores){return new Promise((ok,ko)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>stores.forEach(([n,o])=>r.result.createObjectStore(n,o));r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error)})}
async function tx(dbp,store,mode,fn){const d=await dbp;return new Promise((ok,ko)=>{const t=d.transaction(store,mode),st=t.objectStore(store);let res;const r=fn(st);if(r)r.onsuccess=()=>res=r.result;t.oncomplete=()=>ok(res);t.onerror=()=>ko(t.error);t.onabort=()=>ko(t.error)})}
let cdbp=null;const cdb=()=>cdbp||(cdbp=openDB('inventario-cache',[['photos']]));
const cacheGet=id=>tx(cdb(),'photos','readonly',st=>st.get(own()+'/'+id)).catch(()=>null);
const cachePut=(id,b)=>tx(cdb(),'photos','readwrite',st=>st.put(b,own()+'/'+id)).catch(()=>{});
const cacheDel=id=>tx(cdb(),'photos','readwrite',st=>st.delete(own()+'/'+id)).catch(()=>{});
const cacheClear=()=>tx(cdb(),'photos','readwrite',st=>st.clear()).catch(()=>{});
// datos antiguos guardados solo en este navegador (versión sin cuenta)
let odbp=null;const odb=()=>odbp||(odbp=openDB('inventario-venta',[['items',{keyPath:'id'}],['photos']]));
const oldAll=()=>tx(odb(),'items','readonly',st=>st.getAll()).catch(()=>[]);
const oldPhoto=id=>tx(odb(),'photos','readonly',st=>st.get(id)).catch(()=>null);

async function putPhoto(id,b){chk(await sb.storage.from('fotos').upload(fpath(id),b,{contentType:'image/jpeg',upsert:true}));await cachePut(id,b)}
async function getPhoto(id){const c=await cacheGet(id);if(c)return c;const r=await sb.storage.from('fotos').download(fpath(id));if(r.error||!r.data)return null;await cachePut(id,r.data);return r.data}
async function delPhoto(id){await sb.storage.from('fotos').remove([fpath(id)]);await cacheDel(id)}
const putItem=async it=>chk(await sb.from('productos').upsert({owner:own(),id:it.id,data:it,actualizado:new Date().toISOString()}));
const delItem=async id=>chk(await sb.from('productos').delete().eq('owner',own()).eq('id',id));
const getAll=async()=>chk(await sb.from('productos').select('data').eq('owner',own()).limit(10000)).map(r=>r.data).sort((a,b)=>(b.updated||0)-(a.updated||0));
async function purl(id){if(urls.has(id))return urls.get(id);const b=await getPhoto(id);if(!b)return '';const u=URL.createObjectURL(b);urls.set(id,u);return u}
async function hydrate(root){await Promise.all([...root.querySelectorAll('img[data-pid]')].map(async im=>{const u=await purl(im.dataset.pid);if(u&&im.isConnected)im.src=u}))}

function banner(msg,btn,fn,fixed){const b=$('#banner');b.innerHTML='';b.append(msg);if(btn){const a=document.createElement('button');a.className='btn';a.style.cssText='min-height:34px;margin:6px 0 0 6px';a.textContent=btn;a.onclick=fn;b.append(a)}b.dataset.fixed=fixed?'1':'';b.classList.remove('hide')}
async function load(){
  try{items=await getAll();ready=true;$('#banner').dataset.fixed='';$('#banner').classList.add('hide')}
  catch(e){ready=true;items=[];banner('No se pudo cargar tu inventario ('+(e.message||'sin conexión')+'). ','Reintentar',load,true)}
  render();backupHint();checkOld();
}
async function refresh(){if(!me)return;try{items=await getAll();render();if(cur&&!$('#det').classList.contains('hide')&&$('#edit').classList.contains('hide')){const n=items.find(x=>x.id===cur.id);if(n)showDet(n);else $('#det').classList.add('hide')}}catch(e){}}
function subscribe(){if(chan)sb.removeChannel(chan);chan=sb.channel('productos-'+own()).on('postgres_changes',{event:'*',schema:'public',table:'productos',filter:'owner=eq.'+own()},()=>{clearTimeout(rt);rt=setTimeout(refresh,600)}).subscribe()}
function backupHint(){if($('#banner').dataset.fixed==='1')return;const last=+ls.get('backup')||0;if(items.length>=5&&Date.now()-last>30*864e5)banner(last?`Tu última copia de seguridad es de hace ${days(last)} días. `:'El plan gratuito de Supabase no guarda copias automáticas: haz una copia de vez en cuando. ','Hacer copia ahora',()=>{openSet();$('#bExp').click()});else $('#banner').classList.add('hide')}
async function checkOld(){if(ownerId||lsRaw.get('migrado-'+me.id))return;const o=await oldAll();if(!o.length)return;banner(`Hay ${o.length} productos guardados solo en este dispositivo (versión anterior sin cuenta). `,'Subirlos a mi cuenta',migrateOld,true)}
async function migrateOld(){const o=await oldAll();let n=0;try{for(const it of o){for(const pid of it.photos||[]){const b=await oldPhoto(pid);if(b)await putPhoto(pid,b)}if(!items.some(x=>x.id===it.id)){await putItem(it);n++}banner(`Subiendo… ${n}/${o.length}`,null,null,true)}lsRaw.set('migrado-'+me.id,'1');$('#banner').dataset.fixed='';await refresh();banner(`Listo: ${n} productos subidos a tu cuenta. Los datos del dispositivo se conservan como copia.`,null,null,false);setTimeout(()=>$('#banner').classList.add('hide'),8000)}catch(e){banner('Error al subir: '+(e.message||e)+'. ','Reintentar',migrateOld,true)}}

async function put(it){it.updated=Date.now();it.editor=who(prof.nombre,me.email);await putItem(it);const i=items.findIndex(x=>x.id===it.id);if(i<0)items.unshift(it);else items[i]=it;items.sort((a,b)=>(b.updated||0)-(a.updated||0));render();syncPub(it)}
async function del(it){await delItem(it.id);items=items.filter(x=>x.id!==it.id);render();let undone=false;syncPub(it,true);
  toast('Producto eliminado','Deshacer',async()=>{undone=true;await putItem(it);items.unshift(it);render();syncPub(it)},6000);
  setTimeout(async()=>{if(undone)return;for(const p of it.photos||[]){await delPhoto(p).catch(()=>{});const u=urls.get(p);if(u){URL.revokeObjectURL(u);urls.delete(p)}}},6500)}

/* ---------- sesión ---------- */
const gateParts=['gIn','gNew','gDenied','gSetup','gWait'];
function gate(which){gateParts.forEach(x=>$('#'+x).classList.toggle('hide',x!==which));$('#gate').classList.toggle('hide',!which);if(which==='gIn')setTimeout(()=>$('#gEmail').focus(),50)}
let mode='in',fails=0,lockUntil=0;
function setMode(m){mode=m;document.querySelectorAll('#gSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));$('#gPass2F').classList.toggle('hide',m!=='up');$('#gGo').textContent=m==='up'?'Crear cuenta':'Entrar';$('#gPass').autocomplete=m==='up'?'new-password':'current-password';$('#gErr').textContent='';$('#gOk').textContent='';$('#gRules').classList.toggle('hide',m!=='up')}
const strong=p=>p.length>=10&&/[a-záéíóúñ]/i.test(p)&&/\d/.test(p);
const authMsg=e=>{const m=(e&&e.message)||'';return /invalid login/i.test(m)?'Email o contraseña incorrectos.':/not confirmed/i.test(m)?'Confirma tu email: revisa tu bandeja de entrada (y spam).':/signups? not allowed|disabled/i.test(m)?'El registro está cerrado. Pide acceso al administrador.':/rate limit|too many/i.test(m)?'Demasiados intentos. Espera unos minutos.':/weak|pwned|leaked/i.test(m)?'Esa contraseña no es segura; elige otra.':m||'Error de conexión.'};
$('#gSeg').addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(b)setMode(b.dataset.m)});
$('#gIn').addEventListener('submit',async e=>{
  e.preventDefault();const em=$('#gEmail').value.trim().toLowerCase(),pw=$('#gPass').value;$('#gErr').textContent='';$('#gOk').textContent='';
  if(Date.now()<lockUntil){$('#gErr').textContent=`Demasiados intentos. Espera ${Math.ceil((lockUntil-Date.now())/1000)} s.`;return}
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){$('#gErr').textContent='Escribe un email válido.';return}
  if(mode==='up'){if(!strong(pw)){$('#gErr').textContent='La contraseña necesita al menos 10 caracteres, con letras y números.';return}if(pw!==$('#gPass2').value){$('#gErr').textContent='Las contraseñas no coinciden.';return}}
  const b=$('#gGo');b.disabled=true;
  try{
    if(mode==='up'){const d=chk(await sb.auth.signUp({email:em,password:pw,options:{emailRedirectTo:location.origin+location.pathname}}));if(!d.session){$('#gOk').textContent='Te hemos enviado un email para confirmar la cuenta. Ábrelo y vuelve aquí para entrar.';setMode('in');$('#gOk').textContent='Te hemos enviado un email para confirmar la cuenta. Ábrelo y vuelve aquí para entrar.'}}
    else{chk(await sb.auth.signInWithPassword({email:em,password:pw}));fails=0;$('#gPass').value=''}
  }catch(er){fails++;if(fails>=5){lockUntil=Date.now()+30000*Math.pow(2,fails-5)}$('#gErr').textContent=authMsg(er)}
  b.disabled=false;
});
$('#gForgot').addEventListener('click',async()=>{const em=$('#gEmail').value.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){$('#gErr').textContent='Escribe tu email arriba y vuelve a pulsar.';return}try{chk(await sb.auth.resetPasswordForEmail(em,{redirectTo:location.origin+location.pathname}))}catch(er){if(/rate|too many/i.test(er.message||'')){$('#gErr').textContent=authMsg(er);return}}$('#gErr').textContent='';$('#gOk').textContent='Si ese email tiene cuenta, recibirás un enlace para crear una contraseña nueva.'});
$('#gNew').addEventListener('submit',async e=>{e.preventDefault();const pw=$('#gNp').value;if(!strong(pw)){$('#gNErr').textContent='Al menos 10 caracteres, con letras y números.';return}if(pw!==$('#gNp2').value){$('#gNErr').textContent='Las contraseñas no coinciden.';return}try{chk(await sb.auth.updateUser({password:pw}));history.replaceState(null,'',location.pathname);toast('Contraseña actualizada');if(me)gate(null);else gate('gIn')}catch(er){$('#gNErr').textContent=authMsg(er)}});
document.querySelectorAll('[data-logout]').forEach(b=>b.addEventListener('click',()=>logout()));
async function logout(scope){try{await sb.auth.signOut(scope?{scope}:undefined)}catch(e){}onSignedOut()}
function onSignedOut(){
  if(chan){sb.removeChannel(chan);chan=null}
  me=null;isAdmin=false;items=[];ready=false;cur=null;prof={nombre:'',ajustes:{}};G={};escRow=null;myEsc=null;ownerId=null;shares=[];$('#invRow').classList.add('hide');$('.top h1').textContent='Mi inventario';
  urls.forEach(u=>URL.revokeObjectURL(u));urls.clear();cacheClear();
  ['#edit','#det','#set','#prof'].forEach(x=>$(x).classList.add('hide'));$('#banner').classList.add('hide');
  $('#list').innerHTML='';setMode('in');gate('gIn');
}
async function onSignedIn(user){
  if(me&&me.id===user.id)return;
  me=user;gate('gWait');
  try{
    if(!chk(await sb.rpc('es_autorizado'))){$('#gDeniedMail').textContent=user.email;gate('gDenied');me=null;return}
    isAdmin=!!chk(await sb.rpc('es_admin'));
    const p=chk(await sb.from('perfiles').select('nombre,ajustes').eq('id',me.id).maybeSingle());
    prof={nombre:(p&&p.nombre)||'',ajustes:(p&&p.ajustes)||{}};
    if(!p)await sb.from('perfiles').upsert({id:me.id});
    importLocalSettings();avatar();
    const g=await sb.from('config').select('ajustes').eq('id',1).maybeSingle();G=(g.data&&g.data.ajustes)||{};
    await loadShares();
    const last=lsRaw.get('inv-'+me.id);if(last&&shares.some(x=>x.owner===last&&x.invitado===me.id))ownerId=last;invUI();
    await loadEsc();
    gate(recov?'gNew':null);
    await load();subscribe();
    if(!prof.nombre)setTimeout(()=>toast('Completa tu perfil: toca tu inicial arriba'),1200);
  }catch(er){gate('gIn');$('#gErr').textContent='No se pudo abrir tu cuenta: '+authMsg(er);me=null}
}
function importLocalSettings(){
  if(Object.keys(prof.ajustes).length)return;let n=0;
  try{if(lsRaw.get('key')){prof.ajustes['ai-key-anthropic']=lsRaw.get('key');prof.ajustes['ai-prov']='anthropic';n++}
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k.startsWith(LK+'-'))continue;const kk=k.slice(LK.length+1);if(SYNC.test(kk)&&localStorage.getItem(k)){prof.ajustes[kk]=localStorage.getItem(k);n++}}}catch(e){}
  if(n){saveProf();try{for(const k of Object.keys(localStorage))if(k.startsWith(LK+'-')&&(SYNC.test(k.slice(LK.length+1))||k===LK+'-key'))localStorage.removeItem(k)}catch(e){}}
}
function avatar(){const n=(prof.nombre||me.email||'?').trim();$('#meBtn').textContent=n[0].toUpperCase();$('#meBtn').setAttribute('aria-label','Mi perfil: '+n)}
// cierre automático por inactividad (opcional, por dispositivo)
let lastAct=Date.now();['pointerdown','keydown','touchstart'].forEach(ev=>addEventListener(ev,()=>lastAct=Date.now(),{passive:true}));
setInterval(()=>{if(me&&lsRaw.get('idle')==='1'&&Date.now()-lastAct>30*60e3){logout();setTimeout(()=>{$('#gErr').textContent='Sesión cerrada por inactividad.'},100)}},60e3);

/* ---------- inventario compartido ---------- */
async function loadShares(){const r=await sb.rpc('mis_compartidos');shares=r.error?[]:(r.data||[]);invUI()}
const who=(n,e)=>n||String(e||'').split('@')[0];
function invUI(){
  const others=shares.filter(x=>x.invitado===me.id);$('#invRow').classList.toggle('hide',!others.length);
  $('#invSel').innerHTML=[`<option value="${esc(me.id)}">Mi inventario</option>`,...others.map(x=>`<option value="${esc(x.owner)}">Inventario de ${esc(who(x.owner_nombre,x.owner_email))}</option>`)].join('');$('#invSel').value=own();
  const mine=shares.filter(x=>x.owner===me.id);
  $('#shOut').innerHTML=mine.length?mine.map(x=>`<li><span>${esc(who(x.invitado_nombre,x.invitado_email))} <span class="hint">${esc(x.invitado_email)}</span></span><button class="btn danger" data-unshare="${esc(x.invitado)}">Quitar</button></li>`).join(''):'<li class="hint">Todavía no compartes tu inventario con nadie.</li>';
  $('#shInBox').classList.toggle('hide',!others.length);
  $('#shIn').innerHTML=others.map(x=>`<li><span>${esc(who(x.owner_nombre,x.owner_email))} <span class="hint">${esc(x.owner_email)}</span></span><button class="btn" data-leave="${esc(x.owner)}">Dejar</button></li>`).join('');
  invTitle();
}
function invTitle(){if($('#vList').classList.contains('hide'))return;const o=shares.find(x=>x.owner===ownerId);$('.top h1').textContent=o?'Inventario de '+who(o.owner_nombre,o.owner_email):'Mi inventario'}
async function switchInv(id){
  ownerId=(!id||id===me.id)?null:id;lsRaw.set('inv-'+me.id,ownerId||'');
  items=[];ready=false;cur=null;urls.forEach(u=>URL.revokeObjectURL(u));urls.clear();['#edit','#det'].forEach(x=>$(x).classList.add('hide'));
  $('#list').innerHTML='<div class="spin" role="status" aria-label="Cargando"></div>';invUI();
  await loadEsc();await load();subscribe();
}
$('#invSel').addEventListener('change',e=>switchInv(e.target.value));
$('#shAdd').addEventListener('submit',async e=>{e.preventDefault();const em=$('#shMail').value.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){$('#shMsg').textContent='Email no válido.';return}
  try{const r=chk(await sb.rpc('compartir_inventario',{p_email:em}));$('#shMsg').textContent={ok:'Hecho: ya puede ver y editar tu inventario (elige "Mi inventario / Inventario de…" arriba en su app).',email_no_autorizado:'Ese email no está autorizado. Autorízalo primero en "Usuarios autorizados".',sin_cuenta:'Ese email aún no tiene cuenta en la app.',eres_tu:'Ese eres tú.'}[r]||r;if(r==='ok'){$('#shMail').value='';loadShares()}}
  catch(er){$('#shMsg').textContent=/function|does not exist/i.test(er.message||'')?'Falta ejecutar la parte 3 del esquema en Supabase.':'Error: '+er.message}});
$('#prof').addEventListener('click',async e=>{
  const b=e.target.closest('[data-unshare],[data-leave]');if(!b)return;
  if(b.dataset.c!=='1'){b.dataset.c='1';const t=b.textContent;b.textContent='¿Seguro?';setTimeout(()=>{b.dataset.c='';b.textContent=t},3000);return}
  try{const q=sb.from('compartidos').delete();if(b.dataset.unshare)chk(await q.eq('owner',me.id).eq('invitado',b.dataset.unshare));else{chk(await q.eq('owner',b.dataset.leave).eq('invitado',me.id));if(ownerId===b.dataset.leave)await switchInv(me.id)}await loadShares()}catch(er){$('#shMsg').textContent='Error: '+er.message}
});

/* ---------- QR y etiquetas ---------- */
function qrSvg(url){try{const q=qrcode(0,'M');q.addData(url);q.make();return q.createSvgTag({cellSize:8,margin:2,scalable:true})}catch(e){return ''}}
let qrNow=null;
function showQr(url,title,sub,price){qrNow={url,title,sub,price};$('#qrBox').innerHTML=qrSvg(url);$('#qrCap').textContent=url;$('#qrT').textContent=title;$('#qrS').classList.remove('hide')}
$('#qrX').addEventListener('click',()=>$('#qrS').classList.add('hide'));
$('#qrPrint').addEventListener('click',()=>{const q=qrNow;if(!q)return;$('#print').innerHTML=`<div class="lab"><h3>${esc(q.title)}</h3>${q.price?`<div class="pr">${esc(q.price)}</div>`:''}${qrSvg(q.url)}<p>${esc(q.sub||'Escanea para ver fotos y contactar')}</p></div>`;window.print()});
$('#qrDl').addEventListener('click',()=>{const svg=$('#qrBox svg');if(!svg)return;const x=new XMLSerializer().serializeToString(svg);const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=1000;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,1000,1000);g.drawImage(im,40,40,920,920);c.toBlob(b=>save_('qr-'+slugify(qrNow.title||'escaparate')+'.png',b),'image/png')};im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(x)});

/* ---------- calidad del anuncio ---------- */
function quality(i){
  const c=[[(i.photos||[]).length>=3,'Añade al menos 3 fotos (varios ángulos y detalles)'],[String(i.desc||'').length>=80,'Escribe una descripción más completa (estado, uso, qué incluye)'],[i.price!=null,'Pon un precio']];
  if(['Muebles','Electrodomésticos'].includes(i.cat))c.push([!!i.dims,'Indica las medidas: es lo primero que preguntan']);
  if(i.cat==='Ropa y calzado')c.push([!!i.size,'Indica la talla']);
  if(['Electrónica','Electrodomésticos','Ropa y calzado'].includes(i.cat))c.push([!!i.brand,'Indica marca y modelo']);
  c.push([!!(i.zone||i.ship==='envio'),'Indica la zona de recogida']);
  return {ok:c.filter(x=>x[0]).length,total:c.length,todo:c.filter(x=>!x[0]).map(x=>x[1])};
}

/* ---------- perfil ---------- */
function openProf(){
  $('#pName').value=prof.nombre;$('#pMail').value=me.email;$('#pIdle').checked=lsRaw.get('idle')==='1';$('#pNp').value='';$('#pNp2').value='';$('#pMsg').textContent='';$('#pPwMsg').textContent='';
  fillEsc();loadShares();
  $('#pAdmin').classList.toggle('hide',!isAdmin);if(isAdmin)loadAcc();
  $('#prof').classList.remove('hide');$('#prof').scrollTop=0;
}
async function loadAcc(){try{const d=chk(await sb.from('acceso').select('email,admin,creado').order('creado'));$('#pAcc').innerHTML=d.map(a=>`<li><span>${esc(a.email)}${a.admin?' <b class="badge2">admin</b>':''}</span>${a.email===me.email.toLowerCase()?'<span class="hint">tú</span>':`<button class="btn danger" data-rm-acc="${esc(a.email)}">Quitar</button>`}</li>`).join('')}catch(e){$('#pAcc').innerHTML='<li class="hint">No se pudo cargar la lista.</li>'}}
$('#meBtn').addEventListener('click',openProf);
$('#pX').addEventListener('click',()=>$('#prof').classList.add('hide'));
$('#pSave').addEventListener('click',()=>{prof.nombre=$('#pName').value.trim().slice(0,80);saveProf();avatar();$('#pMsg').textContent='Guardado.'});
$('#pIdle').addEventListener('change',e=>{lsRaw.set('idle',e.target.checked?'1':'');lastAct=Date.now()});
$('#pPw').addEventListener('click',async()=>{const pw=$('#pNp').value;if(!strong(pw)){$('#pPwMsg').textContent='Al menos 10 caracteres, con letras y números.';return}if(pw!==$('#pNp2').value){$('#pPwMsg').textContent='Las contraseñas no coinciden.';return}try{chk(await sb.auth.updateUser({password:pw}));$('#pNp').value='';$('#pNp2').value='';$('#pPwMsg').textContent='Contraseña cambiada.'}catch(er){$('#pPwMsg').textContent=authMsg(er)}});
$('#pOutAll').addEventListener('click',async e=>{const b=e.currentTarget;if(b.dataset.c!=='1'){b.dataset.c='1';b.textContent='Pulsa otra vez para confirmar';setTimeout(()=>{b.dataset.c='';b.textContent='Cerrar sesión en todos los dispositivos'},3000);return}await logout('global')});
$('#pAccAdd').addEventListener('submit',async e=>{e.preventDefault();const em=$('#pAccMail').value.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){$('#pAccMsg').textContent='Email no válido.';return}try{chk(await sb.from('acceso').insert({email:em}));$('#pAccMail').value='';$('#pAccMsg').textContent='Autorizado. Ya puede crear su cuenta con ese email.';loadAcc()}catch(er){$('#pAccMsg').textContent=/duplicate/i.test(er.message||'')?'Ese email ya estaba autorizado.':'Error: '+er.message}});
$('#pAcc').addEventListener('click',async e=>{const b=e.target.closest('[data-rm-acc]');if(!b)return;if(b.dataset.c!=='1'){b.dataset.c='1';b.textContent='¿Seguro?';setTimeout(()=>{b.dataset.c='';b.textContent='Quitar'},3000);return}try{chk(await sb.from('acceso').delete().eq('email',b.dataset.rmAcc));loadAcc()}catch(er){$('#pAccMsg').textContent='Error: '+er.message}});

/* ---------- lista ---------- */
function visible(){const q=query.trim().toLowerCase();const v=items.filter(i=>(filter==='todos'||i.status===filter)&&(!cat||i.cat===cat)&&(!q||[i.title,i.brand,i.color,i.cat,i.loc,i.desc,ref(i)].join(' ').toLowerCase().includes(q)));
  const S={upd:(a,b)=>(b.updated||0)-(a.updated||0),old:(a,b)=>(a.publishedAt||9e15)-(b.publishedAt||9e15),pd:(a,b)=>(b.price||0)-(a.price||0),pa:(a,b)=>(a.price||0)-(b.price||0),az:(a,b)=>String(a.title).localeCompare(b.title,'es')};return v.sort(S[sortBy])}
$('#fltCat').addEventListener('change',e=>{cat=e.target.value;render()});$('#sortBy').addEventListener('change',e=>{sortBy=e.target.value;render()});
function pubTxt(i){if(!['publicado','reservado'].includes(i.status)||!i.publishedAt)return '';const d=days(i.publishedAt);return `<span class="${d>=30?'old':''}">${d===0?'hoy':d+' d'} publicado</span>`}
function render(){
  const c={todos:items.length};STATUS.forEach(([k])=>c[k]=items.filter(i=>i.status===k).length);
  $('#filters').innerHTML=[['todos','Todos'],...STATUS].map(([k,l])=>`<button class="chip" data-f="${k}" aria-pressed="${filter===k}">${esc(l.replace(' para publicar',''))}<b>${c[k]}</b></button>`).join('');
  if(!$('#vStats').classList.contains('hide'))stats();
  if(!ready)return;
  const v=visible();
  if(!items.length){$('#list').innerHTML=`<div class="empty"><svg viewBox="0 0 120 80" aria-hidden="true"><path d="M30 10h70a6 6 0 0 1 6 6v48a6 6 0 0 1-6 6H30L8 40z" fill="#ffd23f"/><circle cx="26" cy="40" r="5" fill="var(--bg)"/><path d="M50 40h40M70 28v24" stroke="#1a1600" stroke-width="7" stroke-linecap="round"/></svg><h2>Aún no hay productos</h2><p>Pulsa <b>+</b> para registrar el primero: hazle fotos, pon precio y genera el anuncio.</p></div>`;return}
  if(!v.length){$('#list').innerHTML='<p class="empty">Nada coincide con el filtro.</p>';return}
  $('#list').innerHTML=v.map(i=>`<button class="item ${esc(i.status)}" data-id="${esc(i.id)}"><div class="ph">${i.photos&&i.photos[0]?`<img data-pid="${esc(i.photos[0])}" alt="">`:'Sin foto'}</div><div class="it"><h3>${esc(i.title||'Sin título')}</h3><div class="meta"><span class="st ${esc(i.status)}">${esc(SL[i.status]||'')}</span><span>#${esc(ref(i))}</span>${pubTxt(i)}${i.plats&&i.plats.length?`<span>${esc(i.plats.join(', '))}</span>`:''}</div></div><span class="price">${esc(eur(i.status==='vendido'&&i.sold?i.sold:i.price))}</span></button>`).join('');
  hydrate($('#list'));
}
$('#filters').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(b){filter=b.dataset.f;render()}});
$('#q').addEventListener('input',e=>{query=e.target.value;render()});
$('#list').addEventListener('click',e=>{const b=e.target.closest('[data-id]');if(b)showDet(items.find(x=>x.id===b.dataset.id))});

/* ---------- formulario ---------- */
const F=['title','cat','cond','brand','color','price','min','desc','dims','weight','size','ship','pkg','cost','zone','loc','status','sold','soldOn','notes'];
const fid=k=>'#f'+k[0].toUpperCase()+k.slice(1);
let newPh=[];
function openEdit(it){
  cur=it?JSON.parse(JSON.stringify(it)):null;newPh=[];
  $('#eT').textContent=it?'Editar producto':'Nuevo producto';
  F.forEach(k=>{$(fid(k)).value=it?(it[k]??''):''});
  if(!it){$('#fCat').value='Otros';$('#fCond').value='Buen estado';$('#fShip').value='ambas';$('#fStatus').value='borrador';$('#fZone').value=ls.get('zone')}
  $('#fPub').checked=it?!!it.pub:true;$('#fLinks').value=it&&it.links||'';
  photos=it&&it.photos?[...it.photos]:[];
  const sel=new Set(it&&it.plats||[]);
  $('#fPlats').innerHTML=PLATS.map(p=>`<button type="button" class="chip" data-p="${esc(p)}" aria-pressed="${sel.has(p)}">${esc(p)}</button>`).join('');
  $('#eDel').classList.toggle('hide',!it);$('#eErr').textContent='';
  $('#aiMsg').textContent=aiReady()?`Rellena título, descripción, categoría y un precio orientativo a partir de las fotos (${PROV[prov()].n.split(' (')[0]}).`:'Para usar la IA, elige un servicio (hay opciones gratis) y pega tu clave en Ajustes.';
  drawPh();tlen();soldVis();dirty=false;$('#eX').textContent='Cerrar';$('#det').classList.add('hide');$('#edit').classList.remove('hide');$('#edit').scrollTop=0;
}
$('#form').addEventListener('input',()=>dirty=true);$('#form').addEventListener('change',()=>dirty=true);
function drawPh(){
  $('#ePh').querySelectorAll('.p').forEach(n=>n.remove());
  const pick=$('#ePh .pick');
  photos.forEach((p,i)=>{const d=document.createElement('div');d.className='p';d.innerHTML=`<img data-pid="${esc(p)}" alt="Foto ${i+1}">${i===0?'<span class="cov">Portada</span>':''}<button type="button" aria-label="Quitar foto" data-rm="${i}">×</button><button type="button" class="rot" aria-label="Girar foto" data-rot="${i}">↻</button>`;$('#ePh').insertBefore(d,pick)});
  hydrate($('#ePh'));$('#phTip').classList.toggle('hide',photos.length>=3);
}
async function rotBlob(b){const bm=await createImageBitmap(b);const c=document.createElement('canvas');c.width=bm.height;c.height=bm.width;const g=c.getContext('2d');g.translate(c.width,0);g.rotate(Math.PI/2);g.drawImage(bm,0,0);return new Promise((ok,ko)=>c.toBlob(x=>x?ok(x):ko(),'image/jpeg',.88))}
$('#ePh').addEventListener('click',async e=>{const r=e.target.closest('[data-rot]');if(r){r.disabled=true;try{const i=+r.dataset.rot;const b=await getPhoto(photos[i]);const nb=await rotBlob(b);const id='ph'+uid();await putPhoto(id,nb);const oldId=photos[i];photos[i]=id;if(newPh.includes(oldId)){newPh=newPh.filter(x=>x!==oldId);delPhoto(oldId).catch(()=>{})}newPh.push(id);dirty=true;drawPh()}catch(er){toast('No se pudo girar');r.disabled=false}return}
  const b=e.target.closest('[data-rm]');if(b){photos.splice(+b.dataset.rm,1);drawPh();return}const im=e.target.closest('.p');if(im){const i=[...$('#ePh').querySelectorAll('.p')].indexOf(im);if(i>0){photos.unshift(photos.splice(i,1)[0]);drawPh();toast('Foto puesta como portada')}}});
function shrink(file,max,q){return new Promise((ok,ko)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const r=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*r);c.height=Math.round(im.height*r);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(b=>b?ok(b):ko(),'image/jpeg',q)};im.onerror=()=>{URL.revokeObjectURL(u);ko()};im.src=u})}
$('#eFile').addEventListener('change',async e=>{
  let fs=[...e.target.files];e.target.value='';if(photos.length+fs.length>20){toast('Máximo 20 fotos por producto');fs=fs.slice(0,Math.max(0,20-photos.length))}
  for(const f of fs){try{const b=await shrink(f,1600,.82);const id='ph'+uid();await putPhoto(id,b);photos.push(id);newPh.push(id);dirty=true;drawPh()}catch(err){toast('No se pudo añadir una foto')}}
});
function tlen(){const n=$('#fTitle').value.length;$('#tLen').textContent=`${n}/80 · Wallapop corta a 50`;$('#tLen').style.color=n>50?'var(--warn)':''}
$('#fTitle').addEventListener('input',tlen);
function soldVis(){$('#soldF').classList.toggle('hide',$('#fStatus').value!=='vendido')}
$('#fStatus').addEventListener('change',soldVis);
$('#fPlats').addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(b){b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');if(b.getAttribute('aria-pressed')==='true'&&['borrador','listo'].includes($('#fStatus').value)){$('#fStatus').value='publicado';soldVis()}}});
function stamp(it,prev){
  if(it.status==='vendido'&&!it.soldAt)it.soldAt=Date.now();
  if(it.status!=='vendido')it.soldAt=null;
  if(['publicado','reservado','vendido'].includes(it.status)){if(!it.publishedAt)it.publishedAt=Date.now()}else it.publishedAt=null;
  if(prev&&prev.price!=null&&it.price!==prev.price){it.hist=[...(prev.hist||[]),{p:prev.price,t:Date.now()}].slice(-10)}
}
async function save(e){
  e&&e.preventDefault();
  const v={};F.forEach(k=>{v[k]=$(fid(k)).value.trim()});
  ['price','min','weight','sold','cost'].forEach(k=>v[k]=v[k]===''?null:Number(v[k]));
  if(!v.title){$('#eErr').textContent='Falta el título.';$('#fTitle').focus();return}
  if(v.price==null){$('#eErr').textContent='Falta el precio.';$('#fPrice').focus();return}
  const old=cur?cur.photos||[]:[];const prev=cur?JSON.parse(JSON.stringify(cur)):null;
  const it=Object.assign(cur||{id:'p'+uid(),created:Date.now()},v,{pub:$('#fPub').checked,links:$('#fLinks').value.trim(),photos:[...photos],plats:[...$('#fPlats').querySelectorAll('[aria-pressed=true]')].map(b=>b.dataset.p)});
  stamp(it,prev);
  ls.set('zone',v.zone);
  try{await put(it);dirty=false;for(const p of old)if(!photos.includes(p))delPhoto(p).catch(()=>{});newPh=[];$('#edit').classList.add('hide');toast('Guardado');showDet(it)}catch(er){$('#eErr').textContent='No se pudo guardar (¿almacenamiento lleno?).'}
}
$('#form').addEventListener('submit',save);$('#eSave').addEventListener('click',save);
$('#eX').addEventListener('click',()=>{const x=$('#eX');if(dirty&&x.dataset.c!=='1'){x.dataset.c='1';x.textContent='¿Descartar?';setTimeout(()=>{x.dataset.c='';x.textContent='Cerrar'},3000);return}x.dataset.c='';dirty=false;for(const p of newPh)delPhoto(p).catch(()=>{});newPh=[];$('#edit').classList.add('hide');if(cur)showDet(items.find(x=>x.id===cur.id))});
$('#eDel').addEventListener('click',async()=>{
  const b=$('#eDel');if(b.dataset.c!=='1'){b.dataset.c='1';b.textContent='Pulsa otra vez para eliminar';setTimeout(()=>{b.dataset.c='';b.textContent='Eliminar'},3000);return}
  try{await del(cur);dirty=false;$('#edit').classList.add('hide');cur=null}catch(er){$('#eErr').textContent='No se pudo eliminar.'}
});

/* ---------- IA (API de Anthropic) ---------- */
const b64=b=>new Promise((ok,ko)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=ko;r.readAsDataURL(b)});
const gv=k=>String(G[k]??'');
const prov=()=>{const p=ls.get('ai-prov')||(ls.get('ai-key-'+gv('ai-prov'))?'':gv('ai-prov'));return PROV[p]?p:PROV[gv('ai-prov')]?gv('ai-prov'):'gemini'};
const aiCfg=(p=prov())=>{const own=!!ls.get('ai-key-'+p)||(p==='custom'&&!!ls.get('ai-base-custom'));const src=own||gv('ai-prov')!==p?ls.get:gv;return {p,shared:!own&&gv('ai-prov')===p,key:src('ai-key-'+p),model:src('ai-model-'+p)||PROV[p].model,base:(p==='custom'?src('ai-base-custom'):PROV[p].base||'').replace(/\/+$/,'')}};
const aiReady=()=>{const c=aiCfg();return c.p==='custom'?!!(c.base&&c.model):!!c.key};
async function jfetch(url,opt){const r=await fetch(url,opt);const j=await r.json().catch(()=>({}));if(!r.ok)throw {code:r.status,message:(j.error&&(j.error.message||j.error))||j.message||('Error '+r.status)};return j}
async function callAI(prompt,imgs,maxTokens,cfg){
  const c=cfg||aiCfg();maxTokens=maxTokens||1500;
  if(c.p==='anthropic'){
    const j=await jfetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':c.key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:c.model,max_tokens:maxTokens,messages:[{role:'user',content:[...imgs.map(d=>({type:'image',source:{type:'base64',media_type:'image/jpeg',data:d}})),{type:'text',text:prompt}]}]})});
    return (j.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('');
  }
  if(c.p==='gemini'){
    const j=await jfetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.model.replace(/^models\//,''))}:generateContent`,{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':c.key},body:JSON.stringify({contents:[{role:'user',parts:[...imgs.map(d=>({inline_data:{mime_type:'image/jpeg',data:d}})),{text:prompt}]}],generationConfig:{maxOutputTokens:Math.max(maxTokens,4096)}})});
    return ((j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[]).map(x=>x.text||'').join('');
  }
  const h={'content-type':'application/json'};if(c.key)h.authorization='Bearer '+c.key;
  if(c.p==='openrouter'){h['HTTP-Referer']=location.origin;h['X-Title']='Inventario de venta'}
  const j=await jfetch(c.base+'/chat/completions',{method:'POST',headers:h,body:JSON.stringify({model:c.model,max_tokens:maxTokens,messages:[{role:'user',content:[{type:'text',text:prompt},...imgs.map(d=>({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+d}}))]}]})});
  const m=j.choices&&j.choices[0]&&j.choices[0].message;const ct=m&&m.content;
  return Array.isArray(ct)?ct.map(x=>x.text||'').join(''):String(ct||'');
}
async function listModels(c){
  if(c.p==='anthropic'){const j=await jfetch('https://api.anthropic.com/v1/models?limit=100',{headers:{'x-api-key':c.key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}});return (j.data||[]).map(m=>m.id)}
  if(c.p==='gemini'){const j=await jfetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',{headers:{'x-goog-api-key':c.key}});return (j.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent')).map(m=>m.name.replace(/^models\//,''))}
  const h={};if(c.key)h.authorization='Bearer '+c.key;
  const j=await jfetch(c.base+'/models',{headers:h});let d=j.data||j.models||[];
  if(c.p==='openrouter')d=d.filter(m=>((m.architecture&&m.architecture.input_modalities)||[]).includes('image')&&(/:free$/.test(m.id)||(m.pricing&&Number(m.pricing.prompt)===0&&Number(m.pricing.completion)===0)));
  const ids=d.map(m=>m.id||m.name).filter(Boolean);if(c.p==='openrouter')ids.unshift('openrouter/free');return [...new Set(ids)];
}
$('#aiBtn').addEventListener('click',async()=>{
  if(!aiReady()){openSet();toast('Configura un servicio de IA');return}
  if(!photos.length){toast('Añade al menos una foto');return}
  if(!navigator.onLine){$('#aiMsg').textContent='Sin conexión: la IA necesita internet.';return}
  const btn=$('#aiBtn');btn.disabled=true;$('#aiMsg').textContent='Analizando fotos…';
  try{
    const imgs=[];for(const id of photos.slice(0,4)){const b=await getPhoto(id);if(b)imgs.push(await b64(await shrink(b,1024,.8)))}
    const ctx={titulo:$('#fTitle').value,marca:$('#fBrand').value,notas:$('#fDesc').value};
    const txt=await callAI(`Eres un experto en venta de segunda mano en España (Wallapop, Vinted, eBay). Analiza las fotos del producto y responde SOLO con un objeto JSON válido, sin texto adicional ni bloques de código, con estas claves: "titulo" (máximo 50 caracteres, claro, con marca/modelo si se ve), "categoria" (una de ${JSON.stringify(CATS)}), "estado" (uno de ${JSON.stringify(CONDS)}), "marca" (string o ""), "color" (color y material principal si se ven, string o ""), "descripcion" (3-6 frases en español, honesta; no inventes características ni datos técnicos que no se vean en las fotos), "precio_min" y "precio_max" (números en euros: rango orientativo de segunda mano en España), "dudas" (lista corta de datos que el vendedor debería comprobar o añadir). Datos que ya dio el vendedor (pueden estar vacíos): ${JSON.stringify(ctx)}`,imgs);
    const m=txt.replace(/```(?:json)?/g,'').match(/\{[\s\S]*\}/);if(!m)throw {message:'la IA no devolvió datos válidos; prueba otro modelo'};
    const r=JSON.parse(m[0]);
    if(r.titulo&&!$('#fTitle').value)$('#fTitle').value=String(r.titulo).slice(0,80);
    if(CATS.includes(r.categoria))$('#fCat').value=r.categoria;
    if(CONDS.includes(r.estado))$('#fCond').value=r.estado;
    if(r.marca&&!$('#fBrand').value)$('#fBrand').value=String(r.marca);
    if(r.color&&!$('#fColor').value)$('#fColor').value=String(r.color);dirty=true;
    if(r.descripcion&&!$('#fDesc').value)$('#fDesc').value=String(r.descripcion);
    const pm=Number(r.precio_min),px=Number(r.precio_max);
    if(px>0&&!$('#fPrice').value)$('#fPrice').value=Math.round(px);
    if(pm>0&&!$('#fMin').value)$('#fMin').value=Math.round(pm);
    tlen();
    $('#aiMsg').textContent=(px>0?`Rango orientativo de la IA: ${Math.round(pm)}–${Math.round(px)} €. Compáralo con anuncios reales antes de publicar. `:'')+(Array.isArray(r.dudas)&&r.dudas.length?'Revisa: '+r.dudas.slice(0,4).map(String).join(' · '):'');
  }catch(er){
    $('#aiMsg').textContent=(er.code===401||er.code===403)?'Clave API no válida o sin permiso. Revísala en Ajustes.':er.code===429?'Límite de uso del servicio alcanzado; espera o cambia de servicio en Ajustes.':/credit|balance|quota/i.test(er.message||'')?'Sin saldo o cuota en ese servicio: '+er.message:'No se pudo generar: '+(er.message||'error de red (¿el servicio permite llamadas desde el navegador?)');
  }
  btn.disabled=false;
});

/* ---------- ajustes y copias ---------- */
fill('#sProv',Object.entries(PROV).map(([k,v])=>[k,v.n]));
function provUI(p){const c=aiCfg(p);$('#sProvInfo').textContent=PROV[p].info+(c.shared?' · Ahora usas la IA compartida por el administrador; si pones tu propia clave, se usará la tuya.':'');$('#sBaseF').classList.toggle('hide',p!=='custom');$('#sBase').value=ls.get('ai-base-custom');$('#sKey').value=c.shared?'':c.key;$('#sKey').placeholder=p==='custom'?'Opcional':'Pega aquí la clave';$('#sModel').value=c.model;$('#sModels').innerHTML='';$('#sMsg').textContent=''}
function openSet(){$('#sProv').value=prov();provUI(prov());$('#sShareBox').classList.toggle('hide',!isAdmin);$('#sShareMsg').textContent=isAdmin&&gv('ai-prov')?'Compartiendo ahora: '+PROV[gv('ai-prov')].n.split(' (')[0]+' · '+gv('ai-model-'+gv('ai-prov')):'';$('#bMsg').textContent='';$('#set').classList.remove('hide')}
function storeAI(){const p=$('#sProv').value;ls.set('ai-prov',p);const k=$('#sKey').value.trim();if(k)ls.set('ai-key-'+p,k);ls.set('ai-model-'+p,$('#sModel').value.trim());if(p==='custom')ls.set('ai-base-custom',$('#sBase').value.trim());return aiCfg(p)}
$('#sProv').addEventListener('change',e=>provUI(e.target.value));
$('#gear').addEventListener('click',openSet);
$('#sX').addEventListener('click',()=>$('#set').classList.add('hide'));
$('#sSave').addEventListener('click',()=>{storeAI();$('#set').classList.add('hide');toast('Ajustes guardados');if(!$('#edit').classList.contains('hide'))$('#aiMsg').textContent=aiReady()?'Listo: pulsa Rellenar con IA.':'Falta la clave del servicio de IA.';if(!$('#vStats').classList.contains('hide'))stats()});
async function shareAI(on){try{const c=storeAI();const a=on?{'ai-prov':c.p,['ai-key-'+c.p]:c.key,['ai-model-'+c.p]:c.model}:{};if(on&&c.p==='custom')a['ai-base-custom']=c.base;if(on&&c.p!=='custom'&&!c.key){$('#sShareMsg').textContent='Primero pon tu clave.';return}chk(await sb.from('config').update({ajustes:a,actualizado:new Date().toISOString()}).eq('id',1));G=a;$('#sShareMsg').textContent=on?'Compartida: los demás usuarios ya pueden usar la IA.':'Ya no se comparte.'}catch(er){$('#sShareMsg').textContent='Error: '+(er.message||er)}}
$('#sShare').addEventListener('click',()=>shareAI(true));$('#sUnshare').addEventListener('click',()=>shareAI(false));
$('#sDelKey').addEventListener('click',()=>{const p=$('#sProv').value;ls.del('ai-key-'+p);$('#sKey').value='';$('#sMsg').textContent='Clave borrada de este dispositivo.'});
$('#sTest').addEventListener('click',async()=>{const c=storeAI();if(c.p!=='custom'&&!c.key){$('#sMsg').textContent='Escribe la clave primero.';return}$('#sMsg').textContent='Probando…';try{await callAI('Responde solo: OK',[],50,c);$('#sMsg').textContent='Conexión correcta con '+c.model+'.'}catch(er){$('#sMsg').textContent='Fallo: '+(er.message||'error de red (¿el servicio permite llamadas desde el navegador?)')}});
$('#sList').addEventListener('click',async()=>{const c=storeAI();if(c.p!=='custom'&&!c.key){$('#sMsg').textContent='Escribe la clave primero.';return}$('#sMsg').textContent='Cargando modelos…';try{const ms=await listModels(c);$('#sModels').innerHTML=ms.map(m=>`<option value="${esc(m)}">`).join('');$('#sMsg').textContent=ms.length?`${ms.length} modelos disponibles: toca el campo Modelo para elegir. Usa uno que acepte imágenes.`:'No se encontraron modelos.'}catch(er){$('#sMsg').textContent='Fallo: '+(er.message||'error de red')}});
function save_(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
$('#bExp').addEventListener('click',async()=>{
  $('#bMsg').textContent='Preparando copia…';
  try{const ph={};for(const it of items)for(const p of it.photos||[]){const b=await getPhoto(p);if(b)ph[p]=await b64(b)}
    save_(`inventario-copia-${today()}.json`,new Blob([JSON.stringify({app:'inventario-venta',v:1,fecha:Date.now(),items,photos:ph})],{type:'application/json'}));ls.set('backup',String(Date.now()));backupHint();$('#bMsg').textContent=`Copia con ${items.length} productos.`}
  catch(er){$('#bMsg').textContent='No se pudo crear la copia.'}
});
$('#bImp').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const j=JSON.parse(await f.text());if(j.app!=='inventario-venta'||!Array.isArray(j.items))throw 0;
    let n=0;for(const [id,d] of Object.entries(j.photos||{})){const bin=atob(d),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);await putPhoto(id,new Blob([u],{type:'image/jpeg'}))}
    for(const it of j.items){if(it&&it.id&&it.title){await putItem(it);n++}}
    await load();$('#bMsg').textContent=`Importados ${n} productos (los que ya existían se actualizaron).`}
  catch(er){$('#bMsg').textContent='Archivo no válido.'}
});

/* ---------- escaparate (Supabase, público) ---------- */
const eligible=i=>!!i.pub&&['listo','publicado','reservado'].includes(i.status);
const appBase=()=>location.origin+location.pathname.replace(/[^/]*$/,'');
const shopUrlOf=e=>e?appBase()+'tienda/e/'+e.slug+'.html':'';
const shopUrl=()=>shopUrlOf(escRow);
const itemUrl=i=>escRow?appBase()+'tienda/f/'+escRow.slug+'--'+encodeURIComponent(i.id)+'.html':'';
const pubPath=pid=>own()+'/'+pid+'.jpg';
const slugify=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
const LNK={wallapop:'Wallapop',vinted:'Vinted',ebay:'eBay',milanuncios:'Milanuncios',facebook:'Facebook Marketplace',todocoleccion:'Todocolección',shopify:'Tienda online'};
function parseLinks(t){return String(t||'').split(/\s+/).filter(u=>/^https:\/\/[^\s"'<>]+$/.test(u)).slice(0,6).map(u=>{let h='';try{h=new URL(u).hostname.replace(/^www\./,'')}catch(e){}const k=Object.keys(LNK).find(k=>h.includes(k));return {n:k?LNK[k]:h,u}})}
function pubItem(i){return {id:i.id,ref:ref(i),title:i.title,cat:i.cat,cond:i.cond,brand:i.brand||'',color:i.color||'',price:i.price,desc:i.desc||'',dims:i.dims||'',weight:i.weight,size:i.size||'',ship:i.ship,zone:i.zone||'',pkg:i.pkg||'',status:i.status,photos:[...(i.photos||[])],links:parseLinks(i.links),updated:i.updated,since:i.publishedAt||i.created||null,prev:(i.hist&&i.hist.length&&i.hist[i.hist.length-1].p>i.price)?i.hist[i.hist.length-1].p:null}}
async function loadEsc(){const r=await sb.from('escaparates').select('*').eq('owner',own()).maybeSingle();escRow=r.error?null:r.data;if(!ownerId)myEsc=escRow;else{const m=await sb.from('escaparates').select('*').eq('owner',me.id).maybeSingle();myEsc=m.error?null:m.data}}
async function syncPub(it,removed){
  if(!escRow||!me)return;
  try{
    const r=await sb.from('publicados').select('data').eq('owner',own()).eq('id',it.id).maybeSingle();
    const have=new Set((r.data&&r.data.data&&r.data.data.photos)||[]);
    if(!removed&&eligible(it)){
      for(const pid of it.photos||[])if(!have.has(pid)){const b0=await getPhoto(pid);const b=b0&&await shrink(b0,1200,.8).catch(()=>b0);if(b){const u=await sb.storage.from('publico').upload(pubPath(pid),b,{contentType:'image/jpeg',upsert:true});if(u.error)throw u.error}}
      const gone=[...have].filter(p=>!(it.photos||[]).includes(p));if(gone.length)await sb.storage.from('publico').remove(gone.map(pubPath));
      chk(await sb.from('publicados').upsert({owner:own(),id:it.id,data:pubItem(it),actualizado:new Date().toISOString()}));
    }else if(r.data){
      if(have.size)await sb.storage.from('publico').remove([...have].map(pubPath));
      chk(await sb.from('publicados').delete().eq('owner',own()).eq('id',it.id));
    }
  }catch(e){toast('No se pudo actualizar el escaparate: '+(e.message||e),'Reintentar',()=>syncPub(it,removed),6000)}
}
async function syncAll(msg){
  if(!escRow)return;let n=0;
  for(const it of items){await syncPub(it);if(msg)msg(`Actualizando escaparate… ${++n}/${items.length}`)}
  const r=await sb.from('publicados').select('id').eq('owner',own());
  for(const row of (r.data||[]))if(!items.some(i=>i.id===row.id))await syncPub({id:row.id},true);
}
const ACC=['#141414','#1f3a93','#7a1f2b','#4b2a7a','#1e5b3a','#2f3b45','#a14a12'];
let escAcc='#141414';
function drawAcc(){$('#escAcc').innerHTML=ACC.map(c=>`<button type="button" role="radio" aria-checked="${c===escAcc}" aria-label="Color ${c}" data-acc="${c}" style="background:${c}"></button>`).join('')}
$('#escAcc').addEventListener('click',e=>{const b=e.target.closest('[data-acc]');if(b){escAcc=b.dataset.acc;drawAcc()}});
function fillEsc(){
  const e=myEsc||{};$('#escName').value=e.nombre||(prof.nombre?'Las cosas de '+prof.nombre.split(' ')[0]:'');$('#escSlug').value=e.slug||slugify(prof.nombre||String(me.email).split('@')[0]);$('#escDesc').value=e.descripcion||'';$('#escCity').value=e.ciudad||'';$('#escWa').value=e.whatsapp||'';$('#escMail').value=e.email||'';$('#escInfo').value=e.info||'';escAcc=e.acento||'#141414';drawAcc();
  escHint();['#escCopy','#escOpen','#escQr'].forEach(x=>$(x).classList.toggle('hide',!myEsc));if(myEsc)$('#escOpen').href=shopUrlOf(myEsc);$('#escMsg').textContent='';
}
function escHint(){$('#escUrlHint').textContent=appBase()+'tienda/e/'+(slugify($('#escSlug').value)||'…')+'.html'}
$('#escSlug').addEventListener('input',escHint);
$('#escName').addEventListener('input',()=>{if(!myEsc)$('#escSlug').value=slugify($('#escName').value);escHint()});
$('#escSave').addEventListener('click',async()=>{
  const slug=slugify($('#escSlug').value),wa=$('#escWa').value.replace(/[^0-9]/g,'');
  if(!/^[a-z0-9][a-z0-9-]{2,39}$/.test(slug)){$('#escMsg').textContent='La dirección necesita al menos 3 letras o números.';return}
  if(wa&&!/^[0-9]{6,15}$/.test(wa)){$('#escMsg').textContent='Revisa el WhatsApp: solo números, con prefijo (34…).';return}
  const first=!myEsc;$('#escMsg').textContent='Guardando…';
  try{const row={owner:me.id,slug,nombre:$('#escName').value.trim()||null,descripcion:$('#escDesc').value.trim()||null,ciudad:$('#escCity').value.trim()||null,whatsapp:wa||null,email:$('#escMail').value.trim()||null,info:$('#escInfo').value.trim()||null,acento:escAcc,actualizado:new Date().toISOString()};
    chk(await sb.from('escaparates').upsert(row));myEsc=row;if(!ownerId)escRow=row;fillEsc();
    if(first&&!ownerId){await syncAll(t=>$('#escMsg').textContent=t)}
    $('#escMsg').textContent=first&&ownerId?'Escaparate creado. Tus productos se publicarán al guardarlos desde tu inventario.':'Escaparate guardado.';
  }catch(er){$('#escMsg').textContent=/duplicate|unique/i.test(er.message||'')?'Esa dirección ya la usa otra persona: prueba otra.':/acento|info|column/i.test(er.message||'')?'Falta ejecutar la parte 3 del esquema en Supabase.':'Error: '+(er.message||er)}
});
$('#escQr').addEventListener('click',()=>showQr(shopUrlOf(myEsc),myEsc.nombre||'Mi escaparate','Escanéalo para ver todos los artículos'));
$('#escCopy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(shopUrlOf(myEsc));toast('Enlace copiado')}catch(e){toast('No se pudo copiar')}});

/* ---------- detalle y textos ---------- */
function details(i,short){
  const l=[];if(i.brand)l.push('Marca/modelo: '+i.brand);if(i.color)l.push('Color/material: '+i.color);l.push('Estado: '+i.cond);if(i.size)l.push('Talla: '+i.size);if(i.dims)l.push('Medidas: '+i.dims+' cm');if(i.weight)l.push('Peso: '+i.weight+' kg');
  const s={ambas:'Envío o recogida en mano',envio:'Solo envío',recogida:'Solo recogida en mano'}[i.ship]||'';if(s)l.push(s+(i.zone&&i.ship!=='envio'?' ('+i.zone+')':''));if(i.pkg&&i.ship!=='recogida')l.push('Envío: paquete '+i.pkg.split(' (')[0].toLowerCase());
  return short?l.join(' · '):l.map(x=>'• '+x).join('\n');
}
function ad(i,p){
  const d=i.desc||'';
  if(p==='Wallapop')return `${i.title.slice(0,50)}\n\n${d}\n\n${details(i)}`;
  if(p==='Vinted')return `${i.title}\n\n${d}\n\n${details(i)}`;
  if(p==='eBay')return `${i.title.slice(0,80)}\n\n${d}\n\n${details(i)}\n\nPrecio: ${eur(i.price)}`;
  return `${i.title} – ${eur(i.price)}\n\n${d}\n\n${details(i)}`;
}
const slug=t=>String(t||'producto').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'producto';
async function photoFiles(i){const fs=[];for(const [k,p] of (i.photos||[]).entries()){const b=await getPhoto(p);if(b)fs.push(new File([b],`${slug(i.title)}-${k+1}.jpg`,{type:'image/jpeg'}))}return fs}
function showDet(i){
  if(!i)return;cur=i;
  const ps=(i.photos||[]).map((p,n)=>`<img data-pid="${esc(p)}" alt="Foto ${n+1} de ${esc(i.title)}">`).join('');
  const targets=i.cat==='Ropa y calzado'?['Vinted','Wallapop','eBay']:['Wallapop','Milanuncios','Facebook Marketplace','eBay'];
  $('#dT').textContent=SL[i.status]||'Producto';
  $('#dBody').innerHTML=`${ps?`<div class="gal">${ps}</div>`:''}
  <h2>${esc(i.title)}</h2><span class="big">${esc(eur(i.price))}</span>${i.min?` <span class="hint">mínimo ${esc(eur(i.min))}</span>`:''}
  ${i.hist&&i.hist.length?`<p class="hist">Precios anteriores: ${i.hist.map(h=>esc(eur(h.p))).join(' → ')}</p>`:''}
  ${pubTxt(i)&&days(i.publishedAt)>=30&&i.status==='publicado'?`<p class="hist old">Lleva ${days(i.publishedAt)} días publicado: valora bajar el precio o renovar fotos.</p>`:''}
  ${['listo','publicado','reservado'].includes(i.status)&&i.price>1?`<div class="drop"><span class="hint">Bajar precio:</span>${[5,10,20].map(p=>`<button class="btn" data-drop="${p}">−${p} % (${esc(eur(Math.max(1,Math.round(i.price*(1-p/100)))))})</button>`).join('')}</div>`:''}
  <div class="qs">${STATUS.map(([k,l])=>`<button class="chip" data-s="${k}" aria-pressed="${i.status===k}">${esc(l.replace(' para publicar',''))}</button>`).join('')}</div>
  <dl class="facts"><dt>Ref.</dt><dd>#${esc(ref(i))}</dd><dt>Categoría</dt><dd>${esc(i.cat)}</dd>${i.brand?`<dt>Marca</dt><dd>${esc(i.brand)}</dd>`:''}<dt>Estado</dt><dd>${esc(i.cond)}</dd>${i.color?`<dt>Color</dt><dd>${esc(i.color)}</dd>`:''}${i.cost!=null?`<dt>Coste</dt><dd>${esc(eur(i.cost))}</dd>`:''}${i.publishedAt?`<dt>Publicado</dt><dd>${esc(new Date(i.publishedAt).toLocaleDateString('es-ES'))}</dd>`:''}${i.dims?`<dt>Medidas</dt><dd>${esc(i.dims)} cm</dd>`:''}${i.weight?`<dt>Peso</dt><dd>${esc(i.weight)} kg</dd>`:''}${i.size?`<dt>Talla</dt><dd>${esc(i.size)}</dd>`:''}${i.loc?`<dt>Guardado en</dt><dd>${esc(i.loc)}</dd>`:''}${i.plats&&i.plats.length?`<dt>Publicado en</dt><dd>${esc(i.plats.join(', '))}</dd>`:''}${i.status==='vendido'?`<dt>Vendido por</dt><dd>${esc(eur(i.sold))}${i.soldOn?' en '+esc(i.soldOn):''}${i.cost!=null&&i.sold!=null?' · beneficio '+esc(eur(i.sold-i.cost)):''}</dd>`:''}</dl>
  ${i.desc?`<p class="desc">${esc(i.desc)}</p>`:''}${i.notes?`<p class="hint">Notas: ${esc(i.notes)}</p>`:''}
  ${ownerId&&i.editor?`<p class="hint">Última edición: ${esc(i.editor)}</p>`:''}
  ${(()=>{if(i.status==='vendido')return '';const q=quality(i);return `<div class="qual"><b>Calidad del anuncio: ${q.ok}/${q.total}</b><div class="meter"><i style="width:${q.ok/q.total*100}%"></i></div>${q.todo.length?`<ul>${q.todo.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:'<p class="hint" style="margin:0">Completo: tiene todo lo que suelen preguntar los compradores.</p>'}</div>`})()}
  <div class="actions" style="margin-top:10px"><button class="btn" data-dup="1">Duplicar</button><button class="btn" data-pub="1">${i.pub?'Quitar del escaparate':'Mostrar en escaparate'}</button></div>
  ${eligible(i)&&escRow?`<div class="pubbox"><b>En tu escaparate</b><p class="hint" style="margin:4px 0 8px"><code>${esc(itemUrl(i))}</code></p><div class="actions" style="margin:0"><button class="btn tag" data-sharelink="1">Compartir</button><button class="btn" data-copyurl="1">Copiar enlace</button><a class="btn" href="${esc(itemUrl(i))}" target="_blank" rel="noopener">Ver</a><button class="btn" data-label="1">Etiqueta con QR</button></div></div>`:eligible(i)?`<div class="pubbox"><b>Escaparate</b><p class="hint" style="margin:4px 0 8px">Para que este producto se vea en internet, crea tu escaparate (solo una vez).</p><button class="btn pri" data-openprof="1">Crear mi escaparate</button></div>`:i.pub?`<p class="hint">Aparecerá en el escaparate cuando esté Listo, Publicado o Reservado.</p>`:''}
  <div class="sec">Publicar</div>
  <p class="hint">1) Copia el texto · 2) Guarda o comparte las fotos · 3) Abre la plataforma, pega y sube las fotos.</p>
  ${(i.photos||[]).length?`<div class="actions" style="margin:0 0 6px"><button class="btn tag" data-share="1">Compartir fotos</button><button class="btn" data-dl="1">Guardar fotos (${i.photos.length})</button></div>`:''}
  ${targets.map(p=>`<div class="copy"><div class="h"><b>${esc(p)}</b><span style="display:flex;gap:6px">${URLS[p]?`<a class="btn" href="${URLS[p]}" target="_blank" rel="noopener">Abrir</a>`:''}<button class="btn" data-copy="${esc(p)}">Copiar</button></span></div><pre>${esc(ad(i,p))}</pre></div>`).join('')}`;
  hydrate($('#dBody'));
  $('#det').classList.remove('hide');$('#det').scrollTop=0;
}
$('#dBody').addEventListener('click',async e=>{
  if(e.target.closest('[data-openprof]')){openProf();setTimeout(()=>$('#escName').scrollIntoView({block:'center'}),100);return}
  if(e.target.closest('[data-sharelink]')){const t=`${cur.title} · ${eur(cur.price)}`;try{if(navigator.share)await navigator.share({title:t,text:t,url:itemUrl(cur)});else{await navigator.clipboard.writeText(t+' '+itemUrl(cur));toast('Enlace copiado')}}catch(er){}return}
  if(e.target.closest('[data-label]')){showQr(itemUrl(cur),cur.title,'Ref. #'+ref(cur)+' · Escanea para ver fotos y contactar',eur(cur.price));return}
  const dr=e.target.closest('[data-drop]');if(dr){const prev=JSON.parse(JSON.stringify(cur));const it=Object.assign({},cur,{price:Math.max(1,Math.round(cur.price*(1-dr.dataset.drop/100)))});stamp(it,prev);await put(it);showDet(it);toast('Precio rebajado a '+eur(it.price),'Deshacer',async()=>{const back=Object.assign({},it,{price:prev.price,hist:prev.hist||[]});await put(back);showDet(back)},6000);return}
  if(e.target.closest('[data-copyurl]')){try{await navigator.clipboard.writeText(itemUrl(cur));toast('Enlace copiado')}catch(er){toast('No se pudo copiar')}return}
  if(e.target.closest('[data-pub]')){const it=Object.assign({},cur,{pub:!cur.pub});await put(it);showDet(it);toast(it.pub?'Se mostrará en el escaparate':'Quitado del escaparate');return}
  if(e.target.closest('[data-dup]')){const c=JSON.parse(JSON.stringify(cur));const ph=[];for(const p of c.photos||[]){const b=await getPhoto(p);if(b){const id='ph'+uid();await putPhoto(id,b);ph.push(id)}}
    const it=Object.assign(c,{id:'p'+uid(),created:Date.now(),title:c.title+' (copia)',status:'borrador',photos:ph,plats:[],sold:null,soldOn:'',soldAt:null,publishedAt:null,hist:[]});await put(it);toast('Duplicado');openEdit(it);return}
  if(e.target.closest('[data-share]')){const fs=await photoFiles(cur);try{if(navigator.canShare&&navigator.canShare({files:fs})){await navigator.share({files:fs,title:cur.title});}else toast('Tu navegador no permite compartir fotos: usa Guardar fotos')}catch(er){}return}
  if(e.target.closest('[data-dl]')){for(const f of await photoFiles(cur))save_(f.name,f);return}
  const c=e.target.closest('[data-copy]');
  if(c){try{await navigator.clipboard.writeText(ad(cur,c.dataset.copy));toast('Copiado')}catch(er){toast('No se pudo copiar: selecciona el texto')}return}
  const s=e.target.closest('[data-s]');
  if(s&&s.dataset.s!==cur.status){
    if(s.dataset.s==='vendido'){openEdit(cur);$('#fStatus').value='vendido';soldVis();$('#fSold').value=cur.price??'';$('#fSold').focus();return}
    const it=Object.assign({},cur,{status:s.dataset.s});stamp(it,cur);try{await put(it);showDet(it);toast('Estado: '+SL[it.status])}catch(er){toast('No se pudo guardar')}
  }
});
$('#dX').addEventListener('click',()=>$('#det').classList.add('hide'));
$('#dEdit').addEventListener('click',()=>openEdit(cur));

/* ---------- resumen y exportaciones ---------- */
const CSVq=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
const htmlP=t=>String(t||'').split(/\n+/).filter(Boolean).map(l=>'<p>'+esc(l)+'</p>').join('');
function shopifyCsv(){
  const h=['Handle','Title','Body (HTML)','Vendor','Type','Tags','Published','Option1 Name','Option1 Value','Variant SKU','Variant Grams','Variant Inventory Tracker','Variant Inventory Qty','Variant Inventory Policy','Variant Fulfillment Service','Variant Price','Variant Requires Shipping','Variant Taxable','Status'];
  const seen={};
  const r=items.filter(i=>i.status!=='vendido').map(i=>{let s=slug(i.title);seen[s]=(seen[s]||0)+1;if(seen[s]>1)s+='-'+seen[s];
    return [s,i.title,htmlP(i.desc)+'<ul>'+details(i).split('\n').map(l=>'<li>'+esc(l.replace(/^• /,''))+'</li>').join('')+'</ul>',i.brand||'',i.cat,['Segunda mano',i.cond,i.cat].join(', '),'FALSE','Title','Default Title',i.id,i.weight?Math.round(i.weight*1000):'','shopify',1,'deny','manual',Number(i.price||0).toFixed(2),i.ship==='recogida'?'FALSE':'TRUE','FALSE','draft']});
  return [h,...r].map(a=>a.map(CSVq).join(',')).join('\n');
}
function fbCsv(){
  const base=ls.get('shop');
  const h=['id','title','description','availability','condition','price','link','image_link','brand','product_type'];
  const r=items.filter(i=>i.status!=='vendido').map(i=>[i.id,i.title.slice(0,150),(i.desc||i.title)+'\n'+details(i,true),i.status==='reservado'?'out of stock':'in stock',/^Nuevo/.test(i.cond)?'new':'used',Number(i.price||0).toFixed(2)+' EUR',base?base.replace(/\/?$/,'/')+slug(i.title):'','',i.brand||'',i.cat]);
  return [h,...r].map(a=>a.map(CSVq).join(',')).join('\n');
}
function csvAll(){const d=t=>t?new Date(t).toLocaleDateString('es-ES'):'';const h=['Ref.','Título','Categoría','Marca','Color','Estado','Precio','Mínimo','Coste','Medidas','Peso','Talla','Entrega','Tamaño envío','Zona','Guardado en','Estado venta','Plataformas','Publicado','Precio venta','Vendido en','Fecha venta','Descripción','Notas'];
  const r=items.map(i=>[ref(i),i.title,i.cat,i.brand,i.color,i.cond,i.price,i.min,i.cost,i.dims,i.weight,i.size,i.ship,i.pkg,i.zone,i.loc,SL[i.status],(i.plats||[]).join(' | '),d(i.publishedAt),i.sold,i.soldOn,d(i.soldAt),i.desc,i.notes]);
  return [h,...r].map(a=>a.map(CSVq).join(';')).join('\n')}
function stats(){
  const act=items.filter(i=>i.status!=='vendido'),sold=items.filter(i=>i.status==='vendido');
  const sum=(a,k)=>a.reduce((s,i)=>s+(Number(i[k])||0),0);
  const asked=sum(sold,'price'),got=sum(sold,'sold');
  const cost=sold.filter(i=>i.cost!=null&&i.sold!=null);const profit=cost.reduce((s,i)=>s+i.sold-i.cost,0);
  const byPl=[...new Set(sold.map(i=>i.soldOn||'Sin indicar'))].map(p=>[p,sold.filter(i=>(i.soldOn||'Sin indicar')===p).reduce((s,i)=>s+(Number(i.sold)||0),0)]).sort((a,b)=>b[1]-a[1]);const mxp=Math.max(1,...byPl.map(x=>x[1]));
  const stale=act.filter(i=>i.status==='publicado'&&days(i.publishedAt)>=30).length;
  const byCat=CATS.map(c=>[c,act.filter(i=>i.cat===c).length]).filter(x=>x[1]);const mx=Math.max(1,...byCat.map(x=>x[1]));
  $('#vStats').innerHTML=`<div class="kpis"><div class="kpi y"><span>Valor en venta</span><div class="num">${esc(eur(sum(act,'price')))}</div><span>${act.length} productos activos</span></div><div class="kpi"><span>Ingresado</span><div class="num">${esc(eur(got))}</div><span>${sold.length} vendidos</span></div><div class="kpi"><span>Publicados</span><div class="num">${items.filter(i=>i.status==='publicado').length}</div><span>${items.filter(i=>i.status==='reservado').length} reservados</span></div><div class="kpi"><span>Rebaja media al vender</span><div class="num">${asked?esc(Math.round((1-got/asked)*100))+' %':'—'}</div><span>sobre precio pedido</span></div><div class="kpi"><span>Beneficio</span><div class="num">${cost.length?esc(eur(profit)):'—'}</div><span>${cost.length} ventas con coste anotado</span></div><div class="kpi"><span>Publicados +30 días</span><div class="num ${stale?'old':''}">${stale}</div><span>candidatos a rebajar</span></div></div>
  ${byPl.length?`<div class="sec">Ingresos por plataforma</div><div class="bars">${byPl.map(([p,n])=>`<div class="bar" style="grid-template-columns:7.5em minmax(0,1fr) 4.5em"><span>${esc(p)}</span><i style="width:${n/mxp*100}%"></i><em>${esc(eur(n))}</em></div>`).join('')}</div>`:''}
  ${byCat.length?`<div class="sec">Activos por categoría</div><div class="bars">${byCat.map(([c,n])=>`<div class="bar"><span>${esc(c)}</span><i style="width:${n/mx*100}%"></i><em>${n}</em></div>`).join('')}</div>`:''}
  <div class="sec">Escaparate público</div>
  <div class="copy">${escRow?`<p class="hint" style="margin:0 0 8px">${items.filter(eligible).length} productos visibles en <code>${esc(shopUrl())}</code>. Se actualiza solo al guardar cada producto.</p><div class="actions" style="margin:0"><a class="btn pri" href="${esc(shopUrl())}" target="_blank" rel="noopener">Ver</a><button class="btn" data-x="pubcopy">Copiar enlace</button><button class="btn" data-x="resync">Volver a sincronizar todo</button></div><p class="hint" id="pubMsg"></p>`:`<p class="hint" style="margin:0 0 8px">Aún no has creado tu escaparate.</p><button class="btn pri" data-x="mkesc">Crear mi escaparate</button>`}</div>
  <div class="sec">Exportar a otras plataformas</div>
  <p class="hint">Se exportan los productos no vendidos (${act.length}).</p>
  <div class="copy"><div class="h"><b>Shopify</b></div><p class="hint" style="margin:0 0 8px">CSV para Shopify › Productos › Importar. Cada artículo entra como unidad única (stock 1) y en borrador. Las fotos se suben después en Shopify.</p><div class="actions" style="margin:0"><button class="btn pri" data-x="shopify">Descargar</button><button class="btn" data-x="shopify" data-c="1">Copiar</button></div></div>
  <div class="copy"><div class="h"><b>Facebook / Instagram (catálogo)</b></div><p class="hint" style="margin:0 0 8px">Feed para Commerce Manager › Catálogo › Fuentes de datos. Solo para Tienda de Facebook/Instagram, no para Marketplace personal. Meta exige <i>link</i> e <i>image_link</i> públicos.</p>
    <div class="f"><label for="shopUrl">URL de tu tienda (opcional)</label><input id="shopUrl" placeholder="https://mitienda.com/products/" value="${esc(ls.get('shop'))}"></div>
    <div class="actions" style="margin:0"><button class="btn pri" data-x="fb">Descargar</button><button class="btn" data-x="fb" data-c="1">Copiar</button></div></div>
  <div class="copy"><div class="h"><b>Wallapop, Vinted, Marketplace, eBay, Milanuncios</b></div><p class="hint" style="margin:0">Sin importación masiva para particulares. Abre cada producto: texto adaptado, fotos para compartir y enlace directo para publicar.</p></div>
  <div class="sec">Hoja de cálculo</div><div class="actions" style="margin-top:0"><button class="btn pri" data-x="csv">Descargar CSV</button><button class="btn" data-x="csv" data-c="1">Copiar CSV</button></div>`;
}
$('#vStats').addEventListener('input',e=>{if(e.target.id==='shopUrl')ls.set('shop',e.target.value.trim())});
$('#vStats').addEventListener('click',async e=>{
  const x=e.target.closest('[data-x]');if(!x)return;
  if(x.dataset.x==='pubcopy'){try{await navigator.clipboard.writeText(shopUrl());toast('Enlace copiado')}catch(er){toast('No se pudo copiar')}return}
  if(x.dataset.x==='mkesc'){openProf();setTimeout(()=>$('#escName').scrollIntoView({block:'center'}),100);return}
  if(x.dataset.x==='resync'){x.disabled=true;await syncAll(t=>{const el=$('#pubMsg');if(el)el.textContent=t});const el=$('#pubMsg');if(el)el.textContent='Escaparate actualizado.';x.disabled=false;return}
  const [name,data]=x.dataset.x==='shopify'?['shopify-productos.csv',shopifyCsv()]:x.dataset.x==='fb'?['facebook-catalogo.csv',fbCsv()]:['inventario.csv','﻿'+csvAll()];
  if(x.dataset.c){try{await navigator.clipboard.writeText(data);toast('Copiado')}catch(er){toast('No se pudo copiar')}}
  else save_(name,new Blob([data],{type:'text/csv;charset=utf-8'}));
});

/* ---------- navegación ---------- */
function view(v){$('#vList').classList.toggle('hide',v!=='list');$('#vStats').classList.toggle('hide',v!=='stats');$('.search').classList.toggle('hide',v!=='list');$('#filters').classList.toggle('hide',v!=='list');$('#sortRow').classList.toggle('hide',v!=='list');$('#nList').setAttribute('aria-current',v==='list');$('#nStats').setAttribute('aria-current',v==='stats');if(v==='list')invTitle();else $('.top h1').textContent='Resumen';if(v==='stats')stats();scrollTo(0,0)}
$('#nList').addEventListener('click',()=>view('list'));$('#nStats').addEventListener('click',()=>view('stats'));
$('#nAdd').addEventListener('click',()=>openEdit(null));
document.addEventListener('keydown',e=>{
  const typing=/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'');const open=['#set','#edit','#det','#prof','#qrS'].some(x=>!$(x).classList.contains('hide'))||!$('#gate').classList.contains('hide');
  if(e.key==='Escape'){for(const [s,b] of [['#qrS','#qrX'],['#prof','#pX'],['#set','#sX'],['#edit','#eX'],['#det','#dX']])if(!$(s).classList.contains('hide')){$(b).click();break}return}
  if(typing||open||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='n'||e.key==='N'){e.preventDefault();openEdit(null)}
  else if(e.key==='/'){e.preventDefault();view('list');$('#q').focus()}
});

if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{});
function boot(){
  if(!sb){gate('gSetup');return}
  gate('gWait');
  sb.auth.onAuthStateChange((ev,session)=>{
    if(ev==='PASSWORD_RECOVERY'){gate('gNew');return}
    if(ev==='SIGNED_OUT'){if(me)onSignedOut();return}
    if(session&&session.user&&(!me||me.id!==session.user.id))setTimeout(()=>onSignedIn(session.user),0);
    else if(ev==='INITIAL_SESSION'&&!session)gate(recov?'gIn':'gIn');
  });
}
boot();
}
