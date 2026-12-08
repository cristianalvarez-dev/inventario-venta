"use strict";
{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur=n=>n==null||n===''||isNaN(n)?'':Number(n).toLocaleString('es-ES',{maximumFractionDigits:2})+' €';
const C=window.APP_CONFIG||{};const U=String(C.supabaseUrl||'').replace(/\/+$/,''),K=C.supabaseKey||'';
// Raíz de la web (funciona desde /tienda/, /tienda/e/ y /tienda/f/)
const ROOT=location.pathname.replace(/tienda\/.*$/,'');
const T=ROOT+'tienda/';
const clean=v=>String(v||'').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40);
const qs=new URLSearchParams(location.search);
const pm=location.pathname.match(/\/tienda\/f\/([a-z0-9-]+?)--([a-z0-9]+)\.html$/i), em=location.pathname.match(/\/tienda\/e\/([a-z0-9-]+)\.html$/i);
const slug=clean(document.body.dataset.u||(pm&&pm[1])||(em&&em[1])||qs.get('u'));
const pid=String(document.body.dataset.id||(pm&&pm[2])||qs.get('id')||'').replace(/[^a-z0-9]/gi,'').slice(0,40);
const shopHref=s=>T+'e/'+s+'.html', itemHref=(s,id)=>T+'f/'+s+'--'+encodeURIComponent(id)+'.html';
const api=async path=>{const r=await fetch(U+'/rest/v1/'+path,{headers:{apikey:K,accept:'application/json'}});if(!r.ok)throw new Error(r.status);return r.json()};
const img=(owner,p)=>U+'/storage/v1/object/public/publico/'+encodeURIComponent(owner)+'/'+encodeURIComponent(p)+'.jpg';
const safeUrl=u=>/^https:\/\/[^\s"'<>]+$/.test(String(u||''))?u:'';
const isNew=i=>i.since&&Date.now()-i.since<7*864e5;
const hex=c=>/^#[0-9a-f]{6}$/i.test(c||'')?c:'';
const isItem=!!document.getElementById('contact');
const badges=i=>(i.status==='reservado'?'<span class="badge">Reservado</span>':i.prev?'<span class="badge hot">Rebajado</span>':isNew(i)?'<span class="badge new">Nuevo</span>':'');
const priceTag=i=>`<span class="tagp">${esc(eur(i.price))}</span>`;
const card=(owner,s,i)=>`<a class="card" href="${esc(itemHref(s,i.id))}"><div class="im">${i.photos&&i.photos[0]?`<img src="${esc(img(owner,i.photos[0]))}" alt="${esc(i.title)}" loading="lazy">`:''}</div>${badges(i)}${priceTag(i)}<div class="bd"><h3>${esc(i.title)}</h3><div class="mut">${i.prev?`<s>${esc(eur(i.prev))}</s> · `:''}${esc([i.cond,i.zone].filter(Boolean).join(' · '))}</div></div></a>`;
const ESC_COLS='owner,slug,nombre,descripcion,ciudad,whatsapp,email,acento,info';
async function getEsc(s){try{return (await api('escaparates?select='+ESC_COLS+'&slug=eq.'+encodeURIComponent(s)))[0]}catch(e){return (await api('escaparates?select=owner,slug,nombre,descripcion,ciudad,whatsapp,email&slug=eq.'+encodeURIComponent(s)))[0]}}
const waOk=e=>e&&e.whatsapp&&/^\d{6,15}$/.test(e.whatsapp);

async function shop(){
  if(!slug){
    const list=await api('escaparates?select=slug,nombre,ciudad,descripcion&order=actualizado.desc&limit=200');
    $('#bar').hidden=true;
    $('#grid').innerHTML=list.length?list.map(e=>`<a class="card" href="${esc(shopHref(e.slug))}"><div class="bd"><h3>${esc(e.nombre||e.slug)}</h3><div class="mut">${esc([e.descripcion,e.ciudad].filter(Boolean).join(' · '))}</div></div></a>`).join(''):'<div class="empty"><h2>Pronto habrá escaparates</h2></div>';
    return;
  }
  const e=await getEsc(slug);
  if(!e){$('#grid').innerHTML='<div class="empty"><h2>Este escaparate no existe</h2><p>Revisa el enlace.</p></div>';$('#bar').hidden=true;return}
  if(hex(e.acento))document.querySelector('.hero').style.background=hex(e.acento);
  if(e.nombre){$('#shopName').textContent=e.nombre;document.title=e.nombre}
  $('#shopDesc').textContent=[e.descripcion,e.ciudad].filter(Boolean).join(' · ')||'Artículos de segunda mano';
  if(e.info){const p=$('#shopInfo');p.textContent=e.info;p.hidden=false}
  const c=[];if(waOk(e))c.push(`<a class="btn wa" href="https://wa.me/${e.whatsapp}?text=${encodeURIComponent('Hola, he visto tu escaparate '+location.href)}" target="_blank" rel="noopener">WhatsApp</a>`);
  if(e.email)c.push(`<a class="btn" href="mailto:${esc(e.email)}">${esc(e.email)}</a>`);
  c.push('<button class="btn" id="shShare" type="button">Compartir</button>');$('#cta').innerHTML=c.join('');
  $('#shShare').addEventListener('click',()=>share(document.title,location.href,$('#shShare')));
  const rows=await api('publicados?select=data,actualizado&owner=eq.'+encodeURIComponent(e.owner)+'&order=actualizado.desc&limit=1000');
  const all=rows.map(r=>r.data).filter(d=>d&&d.id);
  if(rows[0])$('#upd').textContent=all.length+' artículos · actualizado el '+new Date(rows[0].actualizado).toLocaleDateString('es-ES');
  let cat='',q='',ord='rec';
  const cs=[...new Set(all.map(i=>i.cat).filter(Boolean))];
  const drawCats=()=>{$('#cats').innerHTML=['',...cs].map(x=>`<button class="chip" data-c="${esc(x)}" aria-pressed="${x===cat}">${esc(x||'Todo')} <span class="mut">${x?all.filter(i=>i.cat===x).length:all.length}</span></button>`).join('')};
  const S={rec:(a,b)=>(b.since||0)-(a.since||0),pa:(a,b)=>(a.price||0)-(b.price||0),pd:(a,b)=>(b.price||0)-(a.price||0)};
  const draw=()=>{const t=q.trim().toLowerCase();const v=all.filter(i=>(!cat||i.cat===cat)&&(!t||[i.title,i.brand,i.color,i.cat,i.desc,i.ref].join(' ').toLowerCase().includes(t))).sort(S[ord]);
    $('#grid').innerHTML=!all.length?'<div class="empty"><h2>Pronto habrá artículos</h2><p>Todavía no hay nada publicado.</p></div>':!v.length?'<p class="empty">Nada coincide con la búsqueda.</p>':v.map(i=>card(e.owner,e.slug,i)).join('')};
  drawCats();draw();
  $('#cats').addEventListener('click',ev=>{const b=ev.target.closest('[data-c]');if(!b)return;cat=b.dataset.c;drawCats();draw()});
  $('#q').addEventListener('input',ev=>{q=ev.target.value;draw()});
  $('#ord').addEventListener('change',ev=>{ord=ev.target.value;draw()});
}

async function share(title,url,btn){try{if(navigator.share)await navigator.share({title,url});else{await navigator.clipboard.writeText(url);if(btn)btn.textContent='Enlace copiado'}}catch(er){}}

function lightbox(srcs,alt,start){
  const d=document.createElement('div');d.className='lb';d.setAttribute('role','dialog');d.setAttribute('aria-label','Fotos');
  d.innerHTML=`<div class="lbs">${srcs.map((s,k)=>`<figure><img src="${esc(s)}" alt="${esc(alt)} – foto ${k+1}"></figure>`).join('')}</div><button class="lbx" aria-label="Cerrar">×</button>${srcs.length>1?'<button class="lbp" aria-label="Anterior">‹</button><button class="lbn" aria-label="Siguiente">›</button>':''}<div class="lbc"></div>`;
  document.body.appendChild(d);document.body.style.overflow='hidden';
  const sc=d.querySelector('.lbs'),W=()=>sc.clientWidth,go=k=>sc.scrollTo({left:k*W(),behavior:'smooth'}),idx=()=>Math.round(sc.scrollLeft/W());
  const cnt=()=>{d.querySelector('.lbc').textContent=(idx()+1)+' / '+srcs.length};
  requestAnimationFrame(()=>{sc.scrollLeft=start*W();cnt()});sc.addEventListener('scroll',cnt,{passive:true});
  const close=()=>{d.remove();document.body.style.overflow='';removeEventListener('keydown',key)};
  const key=ev=>{if(ev.key==='Escape')close();if(ev.key==='ArrowRight')go(Math.min(srcs.length-1,idx()+1));if(ev.key==='ArrowLeft')go(Math.max(0,idx()-1))};addEventListener('keydown',key);
  d.addEventListener('click',ev=>{if(ev.target.closest('.lbx'))close();else if(ev.target.closest('.lbn'))go(Math.min(srcs.length-1,idx()+1));else if(ev.target.closest('.lbp'))go(Math.max(0,idx()-1));
    else{const im=ev.target.closest('img');if(im){const r=im.getBoundingClientRect();im.style.transformOrigin=`${(ev.clientX-r.left)/r.width*100}% ${(ev.clientY-r.top)/r.height*100}%`;im.classList.toggle('zoom')}}});
  d.querySelector('.lbx').focus();
}

async function item(){
  $('#back').href=slug?shopHref(slug):T;
  const e=slug?await getEsc(slug):null;
  const rows=e&&pid?await api('publicados?select=data&owner=eq.'+encodeURIComponent(e.owner)+'&id=eq.'+encodeURIComponent(pid)):[];
  const p=rows[0]&&rows[0].data;
  if(!p){$('#main').innerHTML='<div class="empty"><h2>Este artículo ya no está disponible</h2><p>Puede que se haya vendido. <a href="'+esc($('#back').href)+'">Ver el resto del escaparate</a></p></div>';return}
  if(hex(e.acento))document.documentElement.style.setProperty('--acc',hex(e.acento));
  if(e.nombre)$('#back').textContent='← '+e.nombre;
  document.title=p.title+' · '+eur(p.price);
  const shipT={ambas:'Envío o recogida en mano',envio:'Solo envío',recogida:'Solo recogida en mano'}[p.ship]||'';
  const facts=[['Estado',p.cond],['Categoría',p.cat],['Marca / modelo',p.brand],['Color / material',p.color],['Talla',p.size],['Medidas',p.dims&&p.dims+' cm'],['Peso',p.weight&&p.weight+' kg'],['Entrega',shipT+(p.zone&&p.ship!=='envio'?' · '+p.zone:'')],['Publicado',p.since&&new Date(p.since).toLocaleDateString('es-ES')],['Referencia','#'+p.ref]].filter(x=>x[1]);
  const links=(p.links||[]).filter(l=>safeUrl(l.u));
  const srcs=(p.photos||[]).map(x=>img(e.owner,x));
  $('#main').className='wrap item';
  $('#main').innerHTML=`<div class="media"><div class="gal" id="gal">${srcs.map((s,k)=>`<img src="${esc(s)}" alt="${esc(p.title)} – foto ${k+1}" data-k="${k}"${k?' loading="lazy"':''}>`).join('')}</div>
    ${srcs.length>1?`<button class="gnav gp" aria-label="Foto anterior">‹</button><button class="gnav gn" aria-label="Foto siguiente">›</button><div class="thumbs">${srcs.map((s,k)=>`<button data-t="${k}" aria-label="Foto ${k+1}"><img src="${esc(s)}" alt="" loading="lazy"></button>`).join('')}</div>`:''}</div>
  <div class="info">${badges(p)}
  <h1>${esc(p.title)}</h1><div class="prow"><span class="tagp">${esc(eur(p.price))}</span>${p.prev?`<s class="mut">${esc(eur(p.prev))}</s>`:''}</div>
  ${srcs.length?`<p class="mut n">${srcs.length} ${srcs.length>1?'fotos · toca para ampliar':'foto · toca para ampliar'}</p>`:''}
  <dl>${facts.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  ${p.desc?`<p class="desc">${esc(p.desc)}</p>`:''}
  ${e.info?`<div class="note"><b>Envío y pago</b><p>${esc(e.info)}</p></div>`:''}
  ${links.length?`<p class="mut n">También anunciado en:</p><div class="links">${links.map(l=>`<a class="btn" href="${esc(l.u)}" target="_blank" rel="noopener nofollow">${esc(l.n)}</a>`).join('')}</div>`:''}
  <div class="offer" id="offer" hidden><label for="offAmt">¿Cuánto ofreces?</label><div class="orow"><input id="offAmt" type="number" inputmode="decimal" min="1" step="1" placeholder="${esc(Math.round((p.price||0)*.85)||'')}"><span>€</span><a class="btn wa" id="offGo" target="_blank" rel="noopener">Enviar oferta</a></div></div>
  </div>`;
  const gal=$('#gal'),W=()=>gal.clientWidth,gi=()=>Math.round(gal.scrollLeft/W());
  const mark=()=>document.querySelectorAll('.thumbs button').forEach((b,k)=>b.setAttribute('aria-current',k===gi()));
  gal.addEventListener('scroll',mark,{passive:true});mark();
  $('#main').addEventListener('click',ev=>{const t=ev.target.closest('[data-t]');if(t){gal.scrollTo({left:+t.dataset.t*W(),behavior:'smooth'});return}
    if(ev.target.closest('.gn'))gal.scrollTo({left:Math.min(srcs.length-1,gi()+1)*W(),behavior:'smooth'});
    else if(ev.target.closest('.gp'))gal.scrollTo({left:Math.max(0,gi()-1)*W(),behavior:'smooth'});
    else{const im=ev.target.closest('#gal img');if(im)lightbox(srcs,p.title,+im.dataset.k)}});
  const c=[];
  if(waOk(e)){
    c.push(`<a class="btn wa" href="https://wa.me/${e.whatsapp}?text=${encodeURIComponent(`Hola, me interesa "${p.title}" (ref. #${p.ref}) ${location.href}`)}" target="_blank" rel="noopener">WhatsApp</a>`);
    if(p.status!=='reservado')c.push('<button class="btn" id="offBtn" type="button">Hacer oferta</button>');
  }else if(e.email)c.push(`<a class="btn" href="mailto:${esc(e.email)}?subject=${encodeURIComponent(p.title+' (ref. #'+p.ref+')')}">Preguntar por email</a>`);
  c.push('<button class="btn tag" id="sh" type="button">Compartir</button>');
  $('#contact').innerHTML=c.join('');$('#contact').hidden=false;
  $('#sh').addEventListener('click',()=>share(document.title,location.href,$('#sh')));
  const ob=$('#offBtn');if(ob){const upd=()=>{const v=Math.round(Number($('#offAmt').value)||0);$('#offGo').href=`https://wa.me/${e.whatsapp}?text=${encodeURIComponent(`Hola, por "${p.title}" (ref. #${p.ref}) te ofrezco ${v||'…'} €. ${location.href}`)}`;$('#offGo').classList.toggle('off',!v)};
    ob.addEventListener('click',()=>{$('#offer').hidden=false;upd();$('#offAmt').focus();$('#offer').scrollIntoView({block:'center',behavior:'smooth'})});$('#offAmt').addEventListener('input',upd)}
  try{const more=(await api('publicados?select=data&owner=eq.'+encodeURIComponent(e.owner)+'&id=neq.'+encodeURIComponent(p.id)+'&order=actualizado.desc&limit=8')).map(r=>r.data).filter(Boolean);
    if(more.length){const s=document.createElement('section');s.className='wrap more';s.innerHTML=`<h2>Más de ${esc(e.nombre||'este escaparate')}</h2><div class="row">${more.map(i=>card(e.owner,e.slug,i)).join('')}</div><p><a class="btn" href="${esc(shopHref(e.slug))}">Ver todo el escaparate</a></p>`;$('#main').after(s)}}catch(er){}
}

(isItem?item():shop()).catch(()=>{const t='<div class="empty"><h2>No se pudo cargar</h2><p>Comprueba la conexión y vuelve a intentarlo.</p></div>';if(isItem)$('#main').innerHTML=t;else $('#grid').innerHTML=t});
}
