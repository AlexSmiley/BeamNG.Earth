// Bounded WGS84 features. No inferred or fake live positions.
export const MAX_FEATURES=3000, MAX_COORDS=40000;
export function coordinate(c) {
  return Array.isArray(c)&&Number.isFinite(c[0])&&Number.isFinite(c[1])&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
}
export function https(value) {
  try {const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export const feature=(lon,lat,properties)=>({type:'Feature',geometry:{type:'Point',coordinates:[lon,lat]},properties});
export const collection=features=>({type:'FeatureCollection',features});
export function normalize(data) {
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))throw Error('Expected GeoJSON FeatureCollection');
  if(data.features.length>MAX_FEATURES)throw Error('Too many features');
  let count=0;const out=[];
  function line(c,min=2){
    if(!Array.isArray(c)||c.length<min||!c.every(coordinate))throw Error('Invalid WGS84 coordinates');
    count+=c.length;if(count>MAX_COORDS)throw Error('Coordinate limit exceeded');
    return c.map(p=>[p[0],p[1]]);
  }
  for(const f of data.features){
    if(f?.type!=='Feature'||!f.geometry)continue;
    const g=f.geometry,p=f.properties||{},c=g.coordinates;let points=[],paths=[];
    if(g.type==='Point')points=line([c],1);
    else if(g.type==='MultiPoint')points=line(c,1);
    else if(g.type==='LineString')paths=[line(c)];
    else if(g.type==='MultiLineString'||g.type==='Polygon')paths=c.map(a=>line(a));
    else if(g.type==='MultiPolygon')paths=c.flatMap(a=>a.map(b=>line(b)));
    else continue;
    out.push({name:String(p.name??p.title??p.place??f.id??'Feature').slice(0,180),detail:String(p.detail??'').slice(0,500),time:String(p.time??'').slice(0,100),url:https(p.url),stream:https(p.stream),altitudeM:Number.isFinite(p.altitudeM)?p.altitudeM:null,heading:Number.isFinite(p.heading)&&p.heading>=0&&p.heading<360?p.heading:null,points,paths});
  }return out;
}
export function earthquakes(d){
  if(!Array.isArray(d.features))throw Error('Invalid USGS response');
  return normalize(collection(d.features.filter(f=>coordinate(f.geometry?.coordinates)).slice(0,MAX_FEATURES).map(f=>{
    const p=f.properties||{},c=f.geometry.coordinates;
    return feature(c[0],c[1],{name:p.place,detail:'Magnitude '+(p.mag??'unknown')+'; depth '+(c[2]??'unknown')+' km',time:Number.isFinite(p.time)?new Date(p.time).toISOString():'',url:p.url});
  })));
}
export function events(d){
  if(!Array.isArray(d.events))throw Error('Invalid EONET response');
  const result=[];for(const e of d.events){
    const g=[...(e.geometry||[])].filter(x=>x.type==='Point'&&coordinate(x.coordinates)).sort((a,b)=>String(b.date).localeCompare(String(a.date)))[0];
    if(g)result.push(feature(...g.coordinates.slice(0,2),{name:e.title,detail:(e.categories||[]).map(c=>c.title).join(', '),time:g.date,url:e.sources?.[0]?.url}));
  }return normalize(collection(result.slice(0,MAX_FEATURES)));
}
export function radios(d){
  if(!Array.isArray(d))throw Error('Invalid station response');
  return normalize(collection(d.filter(s=>coordinate([s.geo_long,s.geo_lat])).slice(0,MAX_FEATURES).map(s=>feature(s.geo_long,s.geo_lat,{name:s.name,detail:[s.country,s.language,s.codec].filter(Boolean).join(' · '),url:s.homepage,stream:s.url_resolved||s.url}))));
}
export function conditions(d,kind){
  if(!coordinate([d.longitude,d.latitude])||!d.current)throw Error('Invalid model response');
  const c=d.current,u=d.current_units||{},fields=Object.entries(c).filter(([k])=>!['time','interval'].includes(k)).map(([k,v])=>k.replaceAll('_',' ')+': '+v+' '+(u[k]||''));
  if(d.timezone)fields.push('Time zone: '+d.timezone);
  return normalize(collection([feature(d.longitude,d.latitude,{name:kind,detail:fields.join(' · '),time:c.time?c.time+' ('+(d.timezone||'UTC')+')':'',url:'https://open-meteo.com/'})]));
}
export function clockText(zone,now=new Date()){
  return new Intl.DateTimeFormat('en-GB',{timeZone:zone,dateStyle:'medium',timeStyle:'medium'}).format(now);
}
export const ADAPTERS={
  earthquakes:{label:'Earthquakes — USGS (past day)',credit:'USGS · observations',url:()=> 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',parse:earthquakes},
  events:{label:'Natural events — NASA EONET',credit:'NASA EONET · event observations',url:()=> 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=200',parse:events},
  radio:{label:'Radio — Radio Browser (top 500)',credit:'Radio Browser / station operators · directory',url:()=> 'https://de1.api.radio-browser.info/json/stations/search?has_geo_info=true&hidebroken=true&order=votes&reverse=true&limit=500',parse:radios},
  weather:{label:'Weather and time zone — map centre',credit:'Open-Meteo · model output; non-commercial free endpoint',url:(lat,lon)=>'https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:lat,longitude:lon,current:'temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m,wind_direction_10m',timezone:'auto'}),parse:d=>conditions(d,'Weather and local time')},
  air:{label:'Air quality — map centre',credit:'Open-Meteo / CAMS ENSEMBLE · model output',url:(lat,lon)=>'https://air-quality-api.open-meteo.com/v1/air-quality?'+new URLSearchParams({latitude:lat,longitude:lon,current:'pm10,pm2_5,us_aqi,european_aqi',timezone:'UTC'}),parse:d=>conditions(d,'Air quality')}
};
export async function readJSON(response,maxBytes=5*1024*1024){
  if(!response.ok)throw Error('HTTP '+response.status);
  const reader=response.body.getReader(),decoder=new TextDecoder();let size=0,text='';
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes)throw Error('Response exceeds limit');text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
