// Public observations and explicitly authorized snapshot formats.
import { coordinate, feature, collection, normalize, MAX_FEATURES } from './intelligence-core.mjs';
const rad=x=>x*Math.PI/180;
const wrap=x=>((x+180)%360+360)%360-180;
const timestamp=s=>Number.isFinite(s)&&Math.abs(s)<8.64e12?new Date(s*1000).toISOString():'';
const numeric=(v,unit)=>Number.isFinite(v)?v+' '+unit:'unknown';
export function aircraft(d){
  if(!Number.isFinite(d?.time)||!(d.states===null||Array.isArray(d.states)))throw Error('Invalid OpenSky state response');
  const seen=new Set(),out=[];
  for(const s of d.states||[]){
    if(!Array.isArray(s)||typeof s[0]!=='string'||!coordinate([s[5],s[6]])||seen.has(s[0]))continue;
    seen.add(s[0]);out.push(feature(s[5],s[6],{name:s[1]?.trim?.()||s[0],detail:'ICAO '+s[0]+' · '+(s[2]||'')+' · '+(s[8]?'on ground':'airborne')+' · speed '+numeric(s[9],'m/s')+' · geometric altitude '+numeric(s[13],'m'),time:timestamp(s[3]),altitudeM:s[8]?null:s[13],heading:s[10]}));
    if(out.length===MAX_FEATURES)break;
  }return normalize(collection(out));
}
export function openSkyURL(lat,lon){
  // Clamp one regional window rather than automatically requesting the whole fleet.
  lat=Number(lat);lon=Number(lon);
  if(!coordinate([lon,lat]))throw Error('Invalid map centre');
  return 'https://opensky-network.org/api/states/all?'+new URLSearchParams({lamin:Math.max(-90,lat-5),lamax:Math.min(90,lat+5),lomin:Math.max(-180,lon-8),lomax:Math.min(180,lon+8)});
}
export function transit(d){
  if(!Array.isArray(d?.entity))throw Error('Expected decoded GTFS-Realtime JSON FeedMessage');
  const out=[];
  for(const e of d.entity){
    if(e.isDeleted||e.is_deleted)continue;
    const v=e.vehicle,p=v?.position;if(!p||!coordinate([p.longitude,p.latitude]))continue;
    const t=v.timestamp??d.header?.timestamp;
    out.push(feature(p.longitude,p.latitude,{name:v.vehicle?.label||v.vehicle?.id||e.id,detail:'Route '+(v.trip?.routeId??v.trip?.route_id??'unknown')+' · trip '+(v.trip?.tripId??v.trip?.trip_id??'unknown')+' · speed '+numeric(p.speed,'m/s'),heading:p.bearing,time:timestamp(typeof t==='string'&&/^\d+$/.test(t)?Number(t):t)}));
    if(out.length===MAX_FEATURES)break;
  }return normalize(collection(out));
}
export function vessels(d){
  // Explicit local exchange schema, not a claimed universal AIS provider API.
  if(!Array.isArray(d?.vessels))throw Error('Expected authorized AIS snapshot with vessels array');
  const out=[],seen=new Set();
  for(const v of d.vessels){
    if(!coordinate([v.lon,v.lat])||!/^\d{9}$/.test(String(v.mmsi))||seen.has(String(v.mmsi)))continue;
    seen.add(String(v.mmsi));out.push(feature(v.lon,v.lat,{name:v.name||String(v.mmsi),detail:'MMSI '+v.mmsi+' · speed '+numeric(v.speedKnots,'kn')+' · course '+numeric(v.course,'degrees'),heading:v.course,time:timestamp(v.timestamp)}));
    if(out.length===MAX_FEATURES)break;
  }return normalize(collection(out));
}
export function iss(d){
  if(!Array.isArray(d)||!d.length||d.some(p=>!coordinate([p.longitude,p.latitude])||!Number.isFinite(p.timestamp)))throw Error('Invalid ISS position series');
  const sorted=[...d].sort((a,b)=>a.timestamp-b.timestamp),p=sorted[0];
  const f=feature(p.longitude,p.latitude,{name:'ISS — calculated position',detail:'Altitude '+numeric(p.altitude,'km')+' · velocity '+numeric(p.velocity,'km/h'),altitudeM:Number.isFinite(p.altitude)?p.altitude*1000:null,time:timestamp(p.timestamp),url:'https://wheretheiss.at/'});
  const line={type:'Feature',geometry:{type:'LineString',coordinates:sorted.map(x=>[x.longitude,x.latitude])},properties:{name:'ISS calculated future ground track',time:timestamp(p.timestamp),detail:'Predicted path, not an observed trajectory'}};
  return normalize(collection(sorted.length>1?[f,line]:[f]));
}
export function issURL(now=Date.now()){
  const t=Math.floor(now/1000);
  return 'https://api.wheretheiss.at/v1/satellites/25544/positions?timestamps='+Array.from({length:10},(_,i)=>t+i*600).join(',')+'&units=kilometers';
}
export function windURL(lat,lon){
  lat=Number(lat);lon=Number(lon);if(!coordinate([lon,lat]))throw Error('Invalid map centre');
  const a=[],b=[];for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){a.push(Math.max(-85,Math.min(85,lat+y*2)));b.push(wrap(lon+x*2));}
  return 'https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:a.join(','),longitude:b.join(','),current:'wind_speed_10m,wind_direction_10m,temperature_2m',wind_speed_unit:'ms',timezone:'UTC'});
}
export function winds(d){
  if(!Array.isArray(d))throw Error('Invalid wind grid');
  return normalize(collection(d.filter(p=>coordinate([p.longitude,p.latitude])&&Number.isFinite(p.current?.wind_direction_10m)&&Number.isFinite(p.current?.wind_speed_10m)).slice(0,9).map(p=>{
    const c=p.current;return feature(p.longitude,p.latitude,{name:'Wind model sample',detail:'Wind '+numeric(c.wind_speed_10m,'m/s')+' from '+numeric(c.wind_direction_10m,'degrees')+' · temperature '+numeric(c.temperature_2m,'°C'),heading:(c.wind_direction_10m+180)%360,time:c.time?c.time+' UTC':''});
  })));
}
export function imageryURL(date,z,x,y){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>'2099-12-31'||![z,x,y].every(Number.isInteger)||z<0||z>9||x<0||y<0||x>=2**z||y>=2**z)throw Error('Invalid imagery tile');
  return 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/'+date+'/GoogleMapsCompatible_Level9/'+z+'/'+y+'/'+x+'.jpg';
}
export const TRACKING_ADAPTERS={
  aircraft:{label:'Aircraft — OpenSky regional states',credit:'OpenSky Network · observed state vectors; access/terms apply',url:openSkyURL,parse:aircraft,minInterval:60},
  iss:{label:'ISS — calculated position and ground track',credit:'Where the ISS at? · predicted orbit, not telemetry',url:()=>issURL(),parse:iss,minInterval:60},
  wind:{label:'Wind — 9 regional model samples',credit:'Open-Meteo · model samples, free non-commercial endpoint',url:windURL,parse:winds,minInterval:600}
};
export function importSnapshot(kind,d){
  if(kind==='gtfs')return transit(d);
  if(kind==='ais')return vessels(d);
  if(kind==='geojson')return normalize(d);
  throw Error('Unknown import format');
}

export function refreshDue(now,last,interval){return last==null||now-last>=interval*1000;}
