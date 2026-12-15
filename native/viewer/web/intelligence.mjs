import * as THREE from 'three';
import { ADAPTERS, readJSON, https, clockText } from './intelligence-core.mjs';
import { TRACKING_ADAPTERS, importSnapshot, imageryURL, refreshDue } from './intelligence-tracking.mjs';
import { visibleTiles } from './mapmath.js';
import { ENVIRONMENT_ADAPTERS, environmentalImport } from './intelligence-environment.mjs';
const providers={...ADAPTERS,...TRACKING_ADAPTERS,...ENVIRONMENT_ADAPTERS};
const autoProviders={...TRACKING_ADAPTERS,...Object.fromEntries(Object.entries(ENVIRONMENT_ADAPTERS).filter(([,a])=>a.auto))};
const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const palette=['#ffb44c','#fd637a','#6bd4ff','#7be4a0','#d3a1ff','#f9f3a2'];
export class WorldIntelligence {
  constructor(parent,map,world,root,teleport){
    this.map=map;this.world=world;this.teleport=teleport;this.layers=new Map();this.serial=0;this.dirty=true;this.lastAnchor=null;map.intelligence=this;this.lastRequests=new Map();this.imageryCache=new Map();this.imageryDate=null;this.pendingLoads=new Set();this.autoRefresh=new Set();
    this.points=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({size:7,sizeAttenuation:false,vertexColors:true,depthTest:true}));this.points.frustumCulled=false;root.add(this.points);
    const intro=el('p','Load a data layer or import authorized GeoJSON. External requests are opt-in (including optional refresh and imagery); regional queries share map-centre coordinates. Not for navigation or emergency decisions.');
    const select=el('select');select.setAttribute('aria-label','Data layer');
    for(const [id,a] of Object.entries(providers)){const o=el('option',a.label);o.value=id;select.append(o);}
    const load=el('button','Load / refresh');load.type='button';this.status=el('p','No data loaded');this.status.setAttribute('role','status');load.onclick=()=>this.load(select.value,load);
    const format=el('select');format.setAttribute('aria-label','Snapshot format');
    for(const [v,t] of [['geojson','GeoJSON (railways, routes, any domain)'],['gtfs','Decoded GTFS-Realtime JSON'],['ais','Authorized AIS snapshot JSON'],['environment','Licensed environmental/infrastructure JSON']]){const o=el('option',t);o.value=v;format.append(o);}
    const input=el('input');input.type='file';input.accept='.geojson,.json,application/geo+json,application/json';input.setAttribute('aria-label','Import authorized GeoJSON');
    const name=el('input');name.placeholder='Layer name (e.g. aviation, rail, AIS)';name.setAttribute('aria-label','Imported layer name');
    input.onchange=async()=>{const file=input.files[0];if(!file)return;try{if(file.size>5*1024*1024)throw Error('File exceeds 5 MiB');const data=JSON.parse(await file.text());const imported=format.value==='environment'?environmentalImport(data):{features:importSnapshot(format.value,data),label:file.name,credit:'User-provided; freshness unverified'};const features=imported.features;this.put('import-'+(++this.serial),name.value.trim()||imported.label,imported.credit,features);this.status.textContent='Imported '+features.length+' features locally';}catch(e){this.status.textContent='Import failed: '+e.message;}finally{input.value='';}};
    this.list=el('div');this.inspect=el('div');this.audio=el('audio');this.audio.controls=true;this.audio.preload='none';this.audio.hidden=true;
    const clock=el('p'),zone=el('select');zone.setAttribute('aria-label','World clock time zone');
    const zones=Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['Europe/Skopje','Europe/London','America/New_York','Asia/Tokyo','Australia/Sydney'];
    for(const z of ['UTC',...zones]){const o=el('option',z);o.value=z;zone.append(o);}
    const tick=()=>{try{clock.textContent=zone.value+': '+clockText(zone.value);}catch{clock.textContent='Time zone unavailable';}};zone.onchange=tick;tick();setInterval(tick,1000);
    const catalogue=el('details');catalogue.append(el('summary','118 requested reference applications'));
    const search=el('input');search.placeholder='Filter references';search.setAttribute('aria-label','Filter reference applications');
    const refs=el('div');catalogue.append(search,refs);let entries=[];
    const render=()=>{refs.replaceChildren();const q=search.value.toLowerCase();let last='';
      for(const item of entries.filter(x=>(x.name+' '+x.category+' '+x.description).toLowerCase().includes(q))){
        if(item.category!==last){refs.append(el('h3',item.category));last=item.category;}
        const a=el('a',item.name);a.href=https(item.url);a.target='_blank';a.rel='noopener noreferrer';const p=el('p');p.append(a,el('small',' — reference only: '+item.description));refs.append(p);
      }};
    search.oninput=render;catalogue.addEventListener('toggle',async()=>{if(!catalogue.open||entries.length)return;try{const r=await fetch('./intelligence-catalog.json');if(!r.ok)throw Error('HTTP '+r.status);entries=await r.json();render();}catch(e){refs.textContent='Catalog unavailable: '+e.message;}});
    const imagery=el('details');imagery.append(el('summary','Satellite imagery — NASA GIBS'));
    const date=el('input');date.type='date';date.value=new Date(Date.now()-86400000).toISOString().slice(0,10);date.max=new Date().toISOString().slice(0,10);date.setAttribute('aria-label','Imagery observation date');
    const enable=el('button','Apply selected daily imagery');enable.type='button';
    const clear=el('button','Disable imagery');clear.type='button';
    this.imageryStatus=el('small','Disabled. Daily imagery is not live video; coverage and cloud conditions vary. Zoom ≤9.');
    this.imageryStatus.setAttribute('role','status');
    enable.onclick=()=>{try{imageryURL(date.value,0,0,0);if(date.value>date.max)throw Error('Future dates unavailable');this.imageryDate=date.value;this.imageryCache.clear();this.imageryStatus.textContent='NASA EOSDIS GIBS / MODIS Terra · '+date.value+' UTC · daily imagery; missing tiles remain blank';}catch(e){this.imageryStatus.textContent=e.message;}};
    clear.onclick=()=>{this.imageryDate=null;this.imageryCache.clear();this.imageryStatus.textContent='Disabled';};
    imagery.append(date,enable,clear,this.imageryStatus);
    parent.append(intro,select,load,this.status,name,format,input,this.list,this.inspect,this.audio,zone,clock,imagery,catalogue);
    // Poll only individually enabled layers; pause in hidden tabs or when hidden.
    setInterval(()=>{if(document.hidden||this.pendingLoads.size)return;
      for(const id of this.autoRefresh){const l=this.layers.get(id),a=providers[id];
        if(l?.visible&&a&&refreshDue(Date.now(),this.lastRequests.get(id),a.minInterval||60)){void this.load(id,null);break;}
      }},5000);
  }
  async load(id,button){
    const a=providers[id];if(!a||this.pendingLoads.has(id))return;const now=Date.now(),last=this.lastRequests.get(id);if(!refreshDue(now,last,a.minInterval||60)){if(button)this.status.textContent='Provider cooldown — wait before refreshing';return;}this.lastRequests.set(id,now);this.pendingLoads.add(id);if(button)button.disabled=true;this.status.textContent='Loading '+a.label+'…';
    try{const lat=Math.max(-90,Math.min(90,this.map.lat)).toFixed(3),lon=Math.max(-180,Math.min(180,this.map.lon)).toFixed(3);
      const response=await fetch(a.url(lat,lon),{signal:AbortSignal.timeout(15000),credentials:'omit',referrerPolicy:'no-referrer'});const features=a.parse(await readJSON(response),{lat,lon});if(!button&&(!this.autoRefresh.has(id)||!this.layers.has(id)))return;this.put(id,a.label,a.credit,features);this.status.textContent='Received '+features.length+' features at '+new Date().toISOString();
    }catch(e){this.status.textContent='Load failed: '+e.message+'; previous snapshot unchanged.';}finally{this.pendingLoads.delete(id);if(button)button.disabled=false;}
  }
  put(id,label,credit,features){
    if(!this.layers.has(id)&&this.layers.size>=10)throw Error('Remove a layer before loading another');
    const old=this.layers.get(id);this.layers.set(id,{label,credit,features,visible:old?.visible??true,color:old?.color??palette[this.layers.size%palette.length],received:new Date().toISOString()});this.dirty=true;this.render();
  }
  render(){
    this.list.replaceChildren();
    for(const [id,l] of this.layers){const line=el('div');line.className='wi-layer';const check=el('input');check.type='checkbox';check.checked=l.visible;
      const label=el('label');label.append(check,document.createTextNode(' '+l.label+' ('+l.features.length+')'));label.style.borderLeft='3px solid '+l.color;check.onchange=()=>{l.visible=check.checked;this.dirty=true;};
      const remove=el('button','Remove');remove.type='button';remove.onclick=()=>{this.layers.delete(id);this.autoRefresh.delete(id);this.dirty=true;this.inspect.replaceChildren();this.stopAudio();this.render();};
      const meta=el('small',l.credit+' · retrieved '+l.received+' · snapshot, not guaranteed current');
      const list=el('select');list.setAttribute('aria-label','Inspect '+l.label);const placeholder=el('option','Inspect a feature…');placeholder.value='';list.append(placeholder);
      l.features.forEach((f,i)=>{const o=el('option',f.name);o.value=String(i);list.append(o);});list.onchange=()=>{if(list.value!=='')this.show(l.features[Number(list.value)],l);};
      line.append(label,remove,meta,list);if(autoProviders[id]){const auto=el('input');auto.type='checkbox';auto.checked=this.autoRefresh.has(id);const lab=el('label');lab.append(auto,document.createTextNode(' Auto refresh every '+autoProviders[id].minInterval+' s (uses current map centre where applicable)'));auto.onchange=()=>{if(auto.checked)this.autoRefresh.add(id);else this.autoRefresh.delete(id);};line.append(lab);}this.list.append(line);
    }
  }
  stopAudio(){this.audio.pause();this.audio.removeAttribute('src');this.audio.load();this.audio.hidden=true;}
  show(f,l){
    this.inspect.replaceChildren(el('strong',f.name),el('p',f.detail),el('small',f.time?'Source time: '+f.time:'Source time unavailable'),el('p',l.credit));this.stopAudio();
    const p=f.points[0]||f.paths[0]?.[0];if(p){const go=el('button','Go to location');go.type='button';go.onclick=()=>this.teleport(p[1],p[0]);this.inspect.append(go);}
    if(f.url){const a=el('a','Open source');a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';this.inspect.append(a);}
    if(f.stream){const play=el('button','Play HTTPS station');play.type='button';play.onclick=()=>{this.audio.hidden=false;this.audio.src=f.stream;this.audio.play().catch(()=>{this.status.textContent='Station playback unavailable';});};this.inspect.append(play);}
  }
  draw(ctx,project,w,h){
    this.drawImagery(ctx,w,h);
    ctx.save();ctx.lineWidth=1.5;for(const l of this.layers.values()){if(!l.visible)continue;ctx.strokeStyle=l.color;ctx.fillStyle=l.color;
      for(const f of l.features){for(const path of f.paths){ctx.beginPath();let prev=null;for(const [lon,lat] of path){const p=project(lat,lon);if(!prev||Math.abs(lon-prev.lon)>180||Math.abs(p.x-prev.x)>w)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);prev={x:p.x,lon};}ctx.stroke();}
        for(const [lon,lat] of f.points){const p=project(lat,lon);if(p.x<0||p.y<0||p.x>w||p.y>h)continue;ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.fill();if(f.heading!=null){const a=f.heading*Math.PI/180;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+Math.sin(a)*13,p.y-Math.cos(a)*13);ctx.stroke();}}
      }}ctx.restore();
  }
  drawImagery(ctx,w,h){
    if(!this.imageryDate||this.map.z>9||w<=0||h<=0)return;
    ctx.save();ctx.globalAlpha=.8;
    const tiles=visibleTiles(this.map.lat,this.map.lon,this.map.z,w,h).slice(0,64);
    for(const t of tiles){
      const key=this.imageryDate+'/'+t.z+'/'+t.x+'/'+t.y;let im=this.imageryCache.get(key);
      if(!im){im=new Image();im.referrerPolicy='no-referrer';im.onerror=()=>{im.failed=true;};im.src=imageryURL(this.imageryDate,t.z,t.x,t.y);this.imageryCache.set(key,im);if(this.imageryCache.size>128)this.imageryCache.delete(this.imageryCache.keys().next().value);}
      if(im.complete&&!im.failed&&im.naturalWidth)ctx.drawImage(im,t.left,t.top,t.size+.5,t.size+.5);
    }ctx.restore();
  }
  update3D(){
    const a=this.world.anchor;if(!this.dirty&&a===this.lastAnchor)return;this.dirty=false;this.lastAnchor=a;const positions=[],colors=[];
    if(a)for(const l of this.layers.values()){if(!l.visible)continue;const c=new THREE.Color(l.color);for(const f of l.features)for(const [lon,lat] of f.points){
      if(Math.abs(lat-a.lat)>2||Math.abs(((lon-a.lon+540)%360)-180)>10)continue;const x=a.geodeticToWorld(lat,lon,f.altitudeM==null?0:Math.max(-500,Math.min(1000000,f.altitudeM)));if(!x.every(Number.isFinite)||Math.hypot(x[0],x[1])>100000)continue;if(f.altitudeM==null)x[2]+=50;positions.push(...x);colors.push(c.r,c.g,c.b);
    }}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));this.points.geometry.dispose();this.points.geometry=g;
  }
}
