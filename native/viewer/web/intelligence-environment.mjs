// WI-10–WI-13: public observations, models, aggregate statistics and licensed imports.
import { coordinate, feature, collection, normalize, MAX_FEATURES } from './intelligence-core.mjs';
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const number=(v,u='')=>Number.isFinite(v)?String(v)+(u?' '+u:''):'unavailable';
const point=(lat,lon)=>{lat=Number(lat);lon=Number(lon);if(!coordinate([lon,lat]))throw Error('Invalid map centre');return [lat,lon];};
export function bbox(lat,lon,r=.25){
  [lat,lon]=point(lat,lon);
  return [clamp(lat-r,-90,90),clamp(lon-r,-180,180),clamp(lat+r,-90,90),clamp(lon+r,-180,180)];
}
const hazards=['wildfires','volcanoes','floods','severeStorms'];
export function hazardURL(category){
  if(!hazards.includes(category))throw Error('Unsupported hazard category');
  return 'https://eonet.gsfc.nasa.gov/api/v3/categories/'+category+'?status=open&limit=100';
}
export function hazardEvents(d){
  if(!Array.isArray(d?.events))throw Error('Invalid EONET response');
  const out=[];let vertices=0;
  for(const e of d.events.slice(0,100)){
    const g=[...(e.geometry||[])].filter(g=>g.type==='Point'||g.type==='Polygon').sort((a,b)=>String(b.date).localeCompare(String(a.date)))[0];
    if(!g)continue;
    const p={name:e.title||e.id,detail:(e.categories||[]).map(c=>c.title).join(', ')+' · '+(g.magnitudeValue==null?'No magnitude reported':g.magnitudeValue+' '+(g.magnitudeUnit||'')),time:g.date,url:e.sources?.[0]?.url};
    if(g.type==='Point'&&coordinate(g.coordinates))out.push(feature(...g.coordinates.slice(0,2),p));
    else if(g.type==='Polygon'&&Array.isArray(g.coordinates)&&g.coordinates.every(r=>Array.isArray(r)&&r.length>=4&&r.every(coordinate))){
      const n=g.coordinates.reduce((s,r)=>s+r.length,0);
      if(vertices+n>35000)continue;vertices+=n;
      out.push({type:'Feature',geometry:{type:'Polygon',coordinates:g.coordinates},properties:p});
    }
  }return normalize(collection(out));
}
const osmTags={
  energy:['["power"="plant"]','["power"="generator"]'],
  telecom:['["tower:type"="communication"]','["man_made"="communications_tower"]','["telecom"="antenna"]']
};
export function osmURL(kind,lat,lon){
  if(!Object.hasOwn(osmTags,kind))throw Error('Unknown OSM layer');
  const b=bbox(lat,lon).map(x=>x.toFixed(4)).join(',');
  const q='[out:json][timeout:10];('+osmTags[kind].map(t=>'nwr'+t+'('+b+');').join('')+');out center 500;';
  return 'https://overpass-api.de/api/interpreter?'+new URLSearchParams({data:q});
}
export function osmFeatures(d,kind){
  if(!Array.isArray(d?.elements)||d.remark)throw Error('Incomplete or invalid Overpass response');
  const seen=new Set(),out=[];
  for(const e of d.elements.slice(0,500)){
    if(!['node','way','relation'].includes(e.type)||!Number.isSafeInteger(e.id))continue;
    const key=e.type+'/'+e.id,t=e.tags||{},p=e.type==='node'?e:e.center;
    if(seen.has(key)||!coordinate([p?.lon,p?.lat]))continue;
    const valid=kind==='energy'?['plant','generator'].includes(t.power):t['tower:type']==='communication'||t.man_made==='communications_tower'||t.telecom==='antenna';
    if(!valid)continue;seen.add(key);
    const source=t['plant:source']||t['generator:source']||t['tower:type']||t.telecom||t.man_made||'not tagged';
    const capacity=t['plant:output:electricity']||t['generator:output:electricity'];
    out.push(feature(p.lon,p.lat,{name:t.name||source+' '+key,detail:(kind==='energy'?'Mapped energy asset':'Mapped communications asset')+' · '+source+(capacity?' · tagged capacity '+capacity:'')+' · '+(e.type==='node'?'mapped point':'approximate geometry centre'),time:d.osm3s?.timestamp_osm_base,url:'https://www.openstreetmap.org/'+key}));
  }return normalize(collection(out));
}
export function powerURL(lat,lon){
  [lat,lon]=point(lat,lon);
  return 'https://power.larc.nasa.gov/api/temporal/climatology/point?'+new URLSearchParams({latitude:lat,longitude:lon,parameters:'ALLSKY_SFC_SW_DWN,WS50M',community:'RE',format:'JSON'});
}
export function powerClimate(d){
  const c=d?.geometry?.coordinates,p=d?.properties?.parameter;
  if(!coordinate(c)||!p||typeof p!=='object')throw Error('Invalid NASA POWER response');
  const out=[],names={ALLSKY_SFC_SW_DWN:'Solar irradiation',WS50M:'Wind speed at 50 m'};
  for(const k of Object.keys(names)){
    const values=p[k];if(!values)continue;
    const valid=v=>Number.isFinite(v)&&v>=0;
    const units=d.parameters?.[k]?.units||'units not supplied';
    const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    const detail=['Long-term climatology; not a power production estimate',valid(values.ANN)?'Annual mean '+number(values.ANN,units):'Annual mean unavailable',months.filter(m=>valid(values[m])).map(m=>m+' '+number(values[m],units)).join(' · ')].join(' · ');
    if(valid(values.ANN)||months.some(m=>valid(values[m])))out.push(feature(c[0],c[1],{name:names[k],detail,time:[d.header?.start,d.header?.end].filter(Boolean).join(' – '),url:'https://power.larc.nasa.gov/'}));
  }return normalize(collection(out));
}
export function marineURL(lat,lon){
  [lat,lon]=point(lat,lon);
  return 'https://marine-api.open-meteo.com/v1/marine?'+new URLSearchParams({latitude:lat,longitude:lon,hourly:'wave_height,wave_direction,wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction',forecast_days:1,timezone:'UTC'});
}
export function marine(d,now=Date.now()){
  const h=d?.hourly,u=d?.hourly_units||{};
  if(!coordinate([d?.longitude,d?.latitude])||!Array.isArray(h?.time))throw Error('Invalid marine model');
  const i=h.time.findIndex(t=>typeof t==='string'&&Date.parse(t+'Z')>=now-3600000);
  if(i<0)return [];
  const fields=['wave_height','wave_direction','wave_period','sea_surface_temperature','ocean_current_velocity','ocean_current_direction'];
  const detail=fields.filter(k=>Number.isFinite(h[k]?.[i])).map(k=>k.replaceAll('_',' ')+': '+number(h[k][i],u[k])).join(' · ');
  if(!detail)return [];
  return normalize(collection([feature(d.longitude,d.latitude,{name:'Marine model sample',detail:detail+' · model forecast, not buoy telemetry',time:h.time[i]+' UTC',heading:h.ocean_current_direction?.[i],url:'https://open-meteo.com/en/docs/marine-weather-api'})]));
}
export function gbifURL(lat,lon){
  // Coarse fixed 2-degree cell, never ask for individual occurrence records.
  [lat,lon]=point(lat,lon);
  const s=clamp(Math.floor(lat/2)*2,-90,88),w=clamp(Math.floor(lon/2)*2,-180,178),n=s+2,e=w+2;
  const poly='POLYGON(('+w+' '+s+','+e+' '+s+','+e+' '+n+','+w+' '+n+','+w+' '+s+'))';
  return 'https://api.gbif.org/v1/occurrence/search?'+new URLSearchParams({geometry:poly,hasCoordinate:'true',hasGeospatialIssue:'false',limit:0});
}
export function gbifCount(d,context){
  if(!Number.isSafeInteger(d?.count)||d.count<0)throw Error('Invalid GBIF count');
  const [lat,lon]=point(context.lat,context.lon);
  const s=clamp(Math.floor(lat/2)*2,-90,88),w=clamp(Math.floor(lon/2)*2,-180,178);
  return normalize(collection([{type:'Feature',geometry:{type:'Polygon',coordinates:[[[w,s],[w+2,s],[w+2,s+2],[w,s+2],[w,s]]]},properties:{name:'GBIF regional occurrence count',detail:'2° × 2° cell · '+d.count.toLocaleString('en-US')+' indexed occurrence records; not population, species richness or migration. Individual locations not requested.',url:'https://www.gbif.org/occurrence/search'}}]));
}
export function carbonGB(d){
  const periods=d?.data;if(!Array.isArray(periods))throw Error('Invalid NESO response');
  const p=periods[0],g=p?.regions?.find(r=>r.regionid===18);
  if(!g||!Array.isArray(g.generationmix))throw Error('GB aggregate unavailable');
  const mix=g.generationmix.filter(x=>Number.isFinite(x.perc)).map(x=>x.fuel+' '+x.perc+'%').join(' · ');
  return normalize(collection([feature(-2,54,{name:'Great Britain electricity — national aggregate',detail:'Representative map label, not a measurement location · Forecast intensity '+number(g.intensity?.forecast,'gCO₂/kWh')+' · '+mix,time:[p.from,p.to].filter(Boolean).join(' – '),url:'https://carbonintensity.org.uk/'})]));
}
export const LICENSED_DOMAINS=Object.freeze({
  cables:'Submarine cable routes',outages:'Internet outage areas',grid:'Electricity grid / carbon intensity',
  protected:'Protected areas',forest:'Forest loss',salinity:'Ocean salinity',lightning:'Lightning observations',migration:'Authorized generalized migration tracks'
});
export function environmentalImport(d){
  if(!Object.hasOwn(LICENSED_DOMAINS,d?.domain)||typeof d.source!=='string'||!d.source.trim()||d.authorized!==true)throw Error('Expected domain, source and authorized:true');
  if(d.domain==='migration')throw Error('Import generalized migration as coarse aggregated polygons only using protected or other permitted GeoJSON; exact wildlife tracks are not supported here');
  const features=normalize(d.geojson);
  return {label:LICENSED_DOMAINS[d.domain],credit:'User supplied: '+d.source.trim().slice(0,160)+' · authorization asserted, not independently verified',features};
}
export const ENVIRONMENT_ADAPTERS={
  ...Object.fromEntries(hazards.map(k=>['hazard-'+k,{label:'Disasters — '+k,credit:'NASA EONET · curated event metadata, not emergency alert service',url:()=>hazardURL(k),parse:hazardEvents,minInterval:600}])),
  powerAssets:{label:'Energy — regional mapped plants and generators',credit:'© OpenStreetMap contributors · ODbL · incomplete mapped assets',url:(a,b)=>osmURL('energy',a,b),parse:d=>osmFeatures(d,'energy'),minInterval:600},
  telecom:{label:'Telecom — regional mapped communications infrastructure',credit:'© OpenStreetMap contributors · ODbL · not coverage or network status',url:(a,b)=>osmURL('telecom',a,b),parse:d=>osmFeatures(d,'telecom'),minInterval:600},
  renewable:{label:'Energy — solar and wind climatology at map centre',credit:'NASA POWER · long-term model climatology',url:powerURL,parse:powerClimate,minInterval:600},
  marine:{label:'Ocean — waves, currents and surface temperature',credit:'Open-Meteo / ECMWF / DWD / Météo-France / Copernicus Marine · model output; free non-commercial endpoint',url:marineURL,parse:d=>marine(d),minInterval:600,auto:true},
  biodiversity:{label:'Nature — coarse GBIF regional occurrence count',credit:'GBIF · aggregated indexed records, not a census',url:gbifURL,parse:gbifCount,minInterval:600},
  carbonGB:{label:'Energy — Great Britain carbon and generation mix',credit:'NESO Carbon Intensity API · national aggregate forecast',url:()=> 'https://api.carbonintensity.org.uk/regional',parse:carbonGB,minInterval:1800,auto:true}
};
