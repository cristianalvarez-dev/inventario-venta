"use strict";
{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur=n=>n==null||n===''||isNaN(n)?'':Number(n).toLocaleString('es-ES',{maximumFractionDigits:2})+' €';
const C=window.APP_CONFIG||{};const U=String(C.supabaseUrl||'').replace(/\/+$/,''),K=C.supabaseKey||'';
const qs=new URLSearchParams(location.search);const slug=(qs.get('u')||'').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40);const pid=(qs.get('id')||'').slice(0,40);
const api=async path=>{const r=await fetch(U+'/rest/v1/'+path,{headers:{apikey:K,accept:'application/json'}});if(!r.ok)throw new Error(r.status);return r.json()};
const img=(owner,p)=>U+'/storage/v1/object/public/publico/'+encodeURIComponent(owner)+'/'+encodeURIComponent(p)+'.jpg';
const safeUrl=u=>/^https:\/\/[^\s"'<>]+$/.test(String(u||''))?u:'';
const isItem=!!document.getElementById('contact');

async function shop(){
  if(!slug){
    const list=await api('escaparates?select=slug,nombre,ciudad,descripcion&order=actualizado.desc&limit=200');
    $('#bar').hidden=true;
    $('#grid').innerHTML=list.length?list.map(e=>`<a class="card" href="?u=${encodeURIComponent(e.slug)}"><div class="bd"><h3>${esc(e.nombre||e.slug)}</h3><div class="mut">${esc([e.descripcion,e.ciudad].filter(Boolean).join(' · '))}</div></div></a>`).join(''):'<div class="empty"><h2>Pronto habrá escaparates</h2></div>';
    return;
  }
  const [e]=await api('escaparates?select=owner,slug,nombre,descripcion,ciudad,whatsapp,email&slug=eq.'+encodeURIComponent(slug));
  if(!e){$('#grid').innerHTML='<div class="empty"><h2>Este escaparate no existe</h2><p>Revisa el enlace.</p></div>';$('#bar').hidden=true;return}
  if(e.nombre){$('#shopName').textContent=e.nombre;document.title=e.nombre}
  $('#shopDesc').textContent=[e.descripcion,e.ciudad].filter(Boolean).join(' · ')||'Artículos de segunda mano';
  const c=[];if(e.whatsapp&&/^\d{6,15}$/.test(e.whatsapp))c.push(`<a class="btn wa" href="https://wa.me/${e.whatsapp}?text=${encodeURIComponent('Hola, he visto tu escaparate '+location.href)}" target="_blank" rel="noopener">WhatsApp</a>`);
  if(e.email)c.push(`<a class="btn" href="mailto:${esc(e.email)}">${esc(e.email)}</a>`);$('#cta').innerHTML=c.join('');
  const rows=await api('publicados?select=data,actualizado&owner=eq.'+encodeURIComponent(e.owner)+'&order=actualizado.desc&limit=1000');
  const all=rows.map(r=>r.data).filter(d=>d&&d.id);
  if(rows[0])$('#upd').textContent='Actualizado el '+new Date(rows[0].actualizado).toLocaleDateString('es-ES');
  let cat='',q='';
  const cs=[...new Set(all.map(i=>i.cat).filter(Boolean))];
  const drawCats=()=>{$('#cats').innerHTML=['',...cs].map(x=>`<button class="chip" data-c="${esc(x)}" aria-pressed="${x===cat}">${esc(x||'Todo')} <span class="mut">${x?all.filter(i=>i.cat===x).length:all.length}</span></button>`).join('')};
  const draw=()=>{const t=q.trim().toLowerCase();const v=all.filter(i=>(!cat||i.cat===cat)&&(!t||[i.title,i.brand,i.color,i.cat,i.desc,i.ref].join(' ').toLowerCase().includes(t)));
    $('#grid').innerHTML=!all.length?'<div class="empty"><h2>Pronto habrá artículos</h2><p>Todavía no hay nada publicado.</p></div>':!v.length?'<p class="empty">Nada coincide con la búsqueda.</p>':
      v.map(i=>`<a class="card" href="p.html?u=${encodeURIComponent(slug)}&id=${encodeURIComponent(i.id)}"><div class="im">${i.photos&&i.photos[0]?`<img src="${esc(img(e.owner,i.photos[0]))}" alt="${esc(i.title)}" loading="lazy">`:''}</div>${i.status==='reservado'?'<span class="badge">Reservado</span>':''}<span class="tagp">${esc(eur(i.price))}</span><div class="bd"><h3>${esc(i.title)}</h3><div class="mut">${esc([i.cond,i.zone].filter(Boolean).join(' · '))}</div></div></a>`).join('')};
  drawCats();draw();
  $('#cats').addEventListener('click',ev=>{const b=ev.target.closest('[data-c]');if(!b)return;cat=b.dataset.c;drawCats();draw()});
  $('#q').addEventListener('input',ev=>{q=ev.target.value;draw()});
}

async function item(){
  $('#back').href='./?u='+encodeURIComponent(slug);
  const [e]=slug?await api('escaparates?select=owner,nombre,whatsapp,email&slug=eq.'+encodeURIComponent(slug)):[];
  const rows=e&&pid?await api('publicados?select=data&owner=eq.'+encodeURIComponent(e.owner)+'&id=eq.'+encodeURIComponent(pid)):[];
  const p=rows[0]&&rows[0].data;
  if(!p){$('#main').innerHTML='<div class="empty"><h2>Este artículo ya no está disponible</h2><p><a href="'+esc($('#back').href)+'">Ver el resto del escaparate</a></p></div>';return}
  if(e.nombre)$('#back').textContent='← '+e.nombre;
  document.title=p.title+' · '+eur(p.price);
  const shipT={ambas:'Envío o recogida en mano',envio:'Solo envío',recogida:'Solo recogida en mano'}[p.ship]||'';
  const facts=[['Estado',p.cond],['Categoría',p.cat],['Marca / modelo',p.brand],['Color / material',p.color],['Talla',p.size],['Medidas',p.dims&&p.dims+' cm'],['Peso',p.weight&&p.weight+' kg'],['Entrega',shipT+(p.zone&&p.ship!=='envio'?' · '+p.zone:'')],['Referencia','#'+p.ref]].filter(x=>x[1]);
  const links=(p.links||[]).filter(l=>safeUrl(l.u));
  $('#main').className='wrap item';
  $('#main').innerHTML=`<div class="gal">${(p.photos||[]).map((x,k)=>`<img src="${esc(img(e.owner,x))}" alt="${esc(p.title)} – foto ${k+1}"${k?' loading="lazy"':''}>`).join('')}</div>
  <div class="info">${p.status==='reservado'?'<span class="badge">Reservado</span>':''}
  <h1>${esc(p.title)}</h1><span class="tagp">${esc(eur(p.price))}</span>
  ${(p.photos||[]).length>1?`<p class="mut n">${p.photos.length} fotos · desliza para verlas</p>`:''}
  <dl>${facts.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  ${p.desc?`<p class="desc">${esc(p.desc)}</p>`:''}
  ${links.length?`<p class="mut n">También anunciado en:</p><div class="links">${links.map(l=>`<a class="btn" href="${esc(l.u)}" target="_blank" rel="noopener nofollow">${esc(l.n)}</a>`).join('')}</div>`:''}</div>`;
  const c=[];
  if(e.whatsapp&&/^\d{6,15}$/.test(e.whatsapp))c.push(`<a class="btn wa" href="https://wa.me/${e.whatsapp}?text=${encodeURIComponent(`Hola, me interesa "${p.title}" (ref. #${p.ref}) ${location.href}`)}" target="_blank" rel="noopener">WhatsApp</a>`);
  if(e.email)c.push(`<a class="btn" href="mailto:${esc(e.email)}?subject=${encodeURIComponent(p.title+' (ref. #'+p.ref+')')}">Email</a>`);
  c.push('<button class="btn tag" id="sh">Compartir</button>');
  $('#contact').innerHTML=c.join('');$('#contact').hidden=false;
  $('#sh').addEventListener('click',async()=>{try{if(navigator.share)await navigator.share({title:document.title,url:location.href});else{await navigator.clipboard.writeText(location.href);$('#sh').textContent='Enlace copiado'}}catch(er){}});
}

(isItem?item():shop()).catch(()=>{const t='<div class="empty"><h2>No se pudo cargar</h2><p>Comprueba la conexión y vuelve a intentarlo.</p></div>';if(isItem)$('#main').innerHTML=t;else $('#grid').innerHTML=t});
}
