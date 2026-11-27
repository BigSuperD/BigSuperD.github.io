import {reportSeries,distancePerCrash,teslaEventSummary} from './report-rates.mjs';
import {waymoTimeline} from './waymo-timeline.mjs';
import {summarize} from './metrics.mjs';
import {agencyURL,readCSV,merge,toCSV,indexOf} from './merge.mjs';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = (n,d=0) => Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const fetchJSON = async f => { const res=await fetch('./data/'+f); if(!res.ok) throw Error(f);return res.json(); };
const urls={waymo:'https://waymo.com/safety/impact/',tesla:'https://www.tesla.com/robotaxi/safety',nhtsa:'https://www.nhtsa.gov/laws-regulations/standing-general-order-crash-reporting#data'};
const brands={
 waymo:{name:'Waymo',miles:271329000,label:'全无人累计里程',big:'271.3',unit:'百万英里',equiv:'约 4.37 亿公里',period:'2020.09 — 2026.06',start:'2020-09-01',end:'2026-06-30',cityUnit:'百万公里',cities:[['Phoenix','凤凰城',148.3,34.0],['San Francisco','旧金山湾区',132.6,30.4],['Los Angeles','洛杉矶',108.0,24.7],['Austin','奥斯汀',33.9,7.8],['Atlanta','亚特兰大',13.9,3.2]]},
 tesla:{name:'Tesla',miles:3112541,label:'全无人累计里程',big:'3.113',unit:'百万英里',equiv:'3,112,541 英里 · 约 500.9 万公里',period:'2026.01.22 — 2026.10.18',sub:'六座运营城市 · 无车载安全员的 Robotaxi',start:'2026-01-22',end:'2026-10-18',cityUnit:'万公里',cities:[['Austin','奥斯汀',340.9,68.0],['Dallas','达拉斯',97.9,19.5],['Houston','休斯敦',36.4,7.3],['Orlando','奥兰多',9.8,2.0],['Tampa','坦帕',8.5,1.7],['Miami','迈阿密',7.4,1.5]]}
};
const metrics=['全部事故','有伤事故','有责事故','有责有伤事故'];
const icons={calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/>',road:'<path d="M7 21l3-18m7 18L14 3m-2 3v3m0 4v4"/>',injury:'<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',shield:'<path d="M12 3l8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6l8-3z"/><path d="m8 12 3 3 5-6"/>',compare:'<path d="M4 4v16h17M7 9l5 4 6-7"/>',reports:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',airbag:'<circle cx="14.5" cy="8.5" r="4"/><path d="m5 9 3 5h8m-11 3h12"/>',walk:'<circle cx="14" cy="4" r="1.8"/><path d="m8 21 4-7-2-4 3-3 3 4h4M5 13l5-4m2 5 5 7"/>'};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
const link=(href,label)=>'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
const table=(headers,rows)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const panel=(title,subtitle,body,extra='')=>'<article class="panel"><div class="panel-head"><div><h2>'+title+'</h2><p>'+subtitle+'</p></div>'+extra+'</div>'+body+'</article>';
const segment=(attr,opts,selected)=>'<div class="tabs">'+opts.map(([key,label])=>'<button '+attr+'="'+key+'" aria-pressed="'+(selected===key)+'">'+label+'</button>').join('')+'</div>';
const compareView=new URLSearchParams(location.search).get('company')==='compare'||/\/compare(?:\.html)?\/?$/.test(location.pathname);
if (compareView && /\/compare(?:\.html)?\/?$/.test(location.pathname)) history.replaceState(null,'','./?company=compare'+location.hash);
const timelineView=new URLSearchParams(location.search).get('figure')==='waymo-timeline';
const brand=new URLSearchParams(location.search).get('company')==='tesla'?'tesla':'waymo';
let mapMode='counts',series;
let teslaWeeks,teslaSeries,teslaMetric='distance';
let report,original,map,cohorts,index,baseIndex,release,summaries;
let historyScope='all',historyMetric=0,dataState=null,lastImport=null,activeDB=null;
const getBrand=()=>brands[brand];
const regionNames={'San Francisco':'旧金山湾区','Los Angeles':'洛杉矶',Phoenix:'凤凰城',Austin:'奥斯汀',Atlanta:'亚特兰大',Dallas:'达拉斯',Houston:'休斯敦',Orlando:'奥兰多',Tampa:'坦帕',Miami:'迈阿密',Nashville:'纳什维尔','San Antonio':'圣安东尼奥','未归类':'未归类'};
const labelPositions={
 'San Francisco':[-15,154],'Los Angeles':[6,237],Phoenix:[132,299],
 Dallas:[307,274],Austin:[253,325],'San Antonio':[244,382],Houston:[393,382],
 Nashville:[440,204],Atlanta:[540,251],Orlando:[605,322],Tampa:[485,396],Miami:[637,409]
};
function regionList(key){
  const mileageCities=brands[key].cities.map(c=>c[0]);
  return [...new Set([...mileageCities,...Object.keys(summaries[key].regions)])];
}
function mileageCoverage(key) {
  const sample=summaries[key];
  return brands[key].cities.reduce((counts,[city])=>{
    const value=sample.regions[city];
    if(value){counts.total+=value.total;counts.injury+=value.injury;}
    return counts;
  },{total:0,injury:0});
}
function drawMap(){
 const states=map.paths.map(d=>'<path class="map-state" d="'+d+'"/>').join('');
 const sample=summaries[brand],c=getBrand(),mileage=mapMode==='miles';
 const locations=mileage?c.cities.map(row=>row[0]):regionList(brand);
 const markers=locations.filter(key=>map.points[key]).map(key=>{
   const [x,y]=map.points[key],[tx,ty]=labelPositions[key];
   const city=regionNames[key],r=sample.regions[key]||{total:0,injury:0};
   const guide='<path class="map-leader" d="M'+x+' '+y+' L'+tx+' '+ty+'"/><circle class="map-halo" cx="'+x+'" cy="'+y+'" r="8"/><circle class="map-dot" cx="'+x+'" cy="'+y+'" r="3.8"/>';
   const row=c.cities.find(v=>v[0]===key);
   const cap=mileage?city+'，'+number(row[2],1)+' '+c.cityUnit:city+'，全部事故 '+r.total+' 起，其中有伤 '+r.injury+' 起';
   const top='<rect class="label-box" x="-54" y="-22" width="108" height="44" rx="7"/><text class="map-city" text-anchor="middle" y="-5">'+esc(city)+'</text>';
   const countButton=(value,hurt)=>{
     const kind=hurt?'有伤':'已纳入',label=hurt?'有伤事故':'全部事故',dx=hurt?26:-26;
     return '<g class="map-count '+(hurt?'injured':'all')+'" role="button" tabindex="0" data-map-region="'+esc(key)+'" data-outcome="'+kind+'" aria-label="'+city+'，'+label+' '+value+' 起，查看明细"><title>'+city+' · '+label+' '+value+' 起</title><rect x="'+(dx-25)+'" y="-2" width="50" height="22" rx="4"/><text x="'+dx+'" y="14" text-anchor="middle">'+number(value)+'</text></g>';
   };
   const values=mileage?'<text class="map-distance" text-anchor="middle" y="15">'+number(row[2],1)+'</text>':countButton(r.total,false)+'<path class="marker-divider" d="M0 2v15"/>'+countButton(r.injury,true);
   return '<g class="map-site" role="group" aria-label="'+esc(cap)+'">'+guide+'<g transform="translate('+tx+' '+ty+')">'+top+values+'</g></g>';
 }).join('');
 return '<svg role="group" aria-label="'+c.name+(mileage?' 分城市运营里程':' 全部事故与有伤事故分布')+'" viewBox="-110 -4 845 454">'+states+markers+'</svg>';
}
function mapControls(){
 const caption=mapMode==='miles'?'<span class="mileage-legend">单位 · '+getBrand().cityUnit+'</span>':'<span class="count-legend"><i></i>全部事故<span>／</span><i></i>有伤事故（起）</span>';
 return '<div class="map-controls">'+segment('data-map-mode',[['counts','事故数量'],['miles','分城市运营里程']],mapMode)+caption+'</div>';
}
function teslaRateReport(){
 const period=brands.tesla;
 const {km,counts,distances}=teslaEventSummary(period,cohorts.tesla);
 const rows=metrics.map((label,i)=>[
   label,counts[i]===null?'暂无':number(counts[i]),
   distances[i]===null?'暂无':counts[i]===0?'不适用':number(distances[i])
 ]);
 return '<article class="panel tesla-rate-report"><div class="panel-head"><div><h2>平均多少公里发生一起事故</h2><p>'
   +period.period+' · 六城无车载安全员里程 '+number(Math.round(km))+' 公里</p></div></div>'
   +table(['事故指标','事故数（起）','平均行驶里程（公里/起）'],rows)
   +'<p class="caption">按 Tesla 官网同期事件清单统计。有伤事故含二次碰撞，仅计首次接触为 0 起。</p></article>';
}
function reportRateCards(){
 if(brand==='tesla')return teslaRateReport();
 const current=series.find(r=>r.brand==='waymo'&&r.scope==='全部口径').distances;
 const priorVersion=report.history.all.at(-2);
 const cards=current.map((distance,i)=>{
   const value=distancePerCrash(distance);
   const main=value===null?(distance===0?'同期 0 起':'暂无'):number(value);
   const unit=value===null?'':'<span class="distance-unit">公里/起</span>';
   const detail=distance===null?'原报告暂无责任估算':distance===0?'每起事故里程不适用':'';
   const priorValue=distancePerCrash(priorVersion[i+2]);
   let change='';
   if(value!==null&&priorValue!==null){
     const delta=value-priorValue;
     const digits=delta!==0&&Math.abs(delta/priorValue)<0.0005?4:1;
     change='<div class="kpi-change"><strong>'+percentChange(value,priorValue,digits)+'</strong><span>较上一版</span></div><small>上一版 '+number(priorValue)+' 公里/起</small>';
   }
   return '<div class="kpi"><div class="metric-label">'+icon(['reports','injury','shield','compare'][i])+metrics[i]+'</div><div class="metric-value'+(value===null?' unavailable':'')+'">'+main+'</div>'+unit+change+(detail?'<small>'+detail+'</small>':'')+'</div>';
 }).join('');
 const comparison='<p class="kpi-period-note">较 '+Number(priorVersion[0].slice(0,4))+' 年 '+Number(priorVersion[0].slice(5))+' 月版，增幅按每起事故行驶里程计算。</p>';
 return '<div class="rate-header"><h2>平均多少公里发生一起事故</h2><p>截至 2026 年 6 月 30 日 · 原报告全部口径</p></div><div class="kpis">'+cards+'</div>'+comparison;
}
function comparisonChart(){
 const groups=metrics.map((name,index)=>{
   const values=series.map(row=>distancePerCrash(row.distances[index]));
   const limit=Math.max(0,...values.filter(v=>v!==null))||1;
   const rows=series.map((row,j)=>{
     const d=row.distances[index],value=values[j];
     const label=value===null?(d===0?'0 起 · 不适用':'暂无'):number(value)+' 公里/起';
     const company=brands[row.brand].name;
     const bar=value===null?'<span class="bar-unavailable"></span>':'<i style="width:'+(100*value/limit)+'%"></i>';
     return '<li class="rate-series '+row.brand+'"><div class="series-line"><span><b>'+company+'</b> · '+row.scope+'</span><strong>'+label+'</strong></div><div class="series-track" aria-hidden="true">'+bar+'</div></li>';
   }).join('');
   return '<section class="rate-facet"><h3>'+name+'</h3><ul>'+rows+'</ul></section>';
 }).join('');
 const periods=Object.keys(brands).map(k=>{
   const row=series.find(r=>r.brand===k);
   return '<span><b>'+brands[k].name+'</b> · '+esc(row.period)+' · '+esc(row.mileage)+' 万公里</span>';
 }).join('');
 return '<article class="panel rate-comparison" id="report-chart"><div class="panel-head"><div><h2>原报告事故率对比</h2><p>原报告表 0 · 平均每发生一起事故所行驶的公里数</p></div></div><div class="report-periods">'+periods+'</div><div class="facet-grid">'+groups+'</div><p class="caption">同一指标内使用相同刻度。有责和有责有伤两项由原报告按《交通事故责任认定详细图解》估算。Tesla 首次接触与含二次碰撞两种口径的区别只涉及有伤指标。</p></article>';
}
const publishedTimeline='./data/waymo-timeline-20261127.svg';
let timelineURL=publishedTimeline,rasterPromise;

function timelineFigure(expanded=false){
 const alt='11 月 11 日暂停商业无人高速载客，相关 11 起事件中碰撞和受伤均为零。11 月 19 日召回涉及 4,488 辆，11 月 27 日报道美国运营车队超过 4,000 辆。截至 6 月 30 日，累计匹配全部事故 '+number(summaries.waymo.total)+' 起，其中有伤事故 '+number(summaries.waymo.injury)+' 起。';
 const zoom='./?company=waymo&amp;figure=waymo-timeline';
 const img='<img src="'+timelineURL+'" '+(expanded?'':'loading="lazy" ')+'width="806" height="1222" alt="'+alt+'">';
 const visual=expanded?img:'<a class="timeline-image" href="'+zoom+'" target="_blank" rel="noopener" aria-label="'+alt+' 打开放大图">'+img+'</a>';
 return '<figure class="timeline-figure"><div class="timeline-scroll">'+visual+'</div></figure>';
}

async function updateLocalTimeline(snapshot){
 if(!rasterPromise)rasterPromise=fetch('./data/waymo-timeline.png').then(async r=>{
   if(!r.ok)throw Error('时间线底图载入失败');
   const blob=await r.blob();
   return new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
     reader.readAsDataURL(blob);
   });
 }).catch(e=>{rasterPromise=null;throw e;});
 const raster=await rasterPromise;
 if(index!==snapshot)return;
 const svg=waymoTimeline(report.history.all,cohorts.waymo,snapshot,raster);
 const previous=timelineURL;
 timelineURL=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
 const section=$('#report-waymo-timeline');
 if(section){
   section.querySelector('img').src=timelineURL;
 }
 if(previous!==publishedTimeline)URL.revokeObjectURL(previous);
}
function renderHero(){
 const c=getBrand();
 document.body.dataset.company=brand;
 document.title=c.name+' 安全表现 · Robotaxi 安全看板';
 $('#heading').textContent=c.name+' 安全表现';
 const subheading=$('#subheading');
 subheading.textContent=c.sub||'';
 subheading.hidden=!c.sub;

 $('#hero').innerHTML='<div class="hero-copy"><div class="hero-label">'+c.label+'</div><div class="hero-num"><b>'+c.big+'</b><span>'+c.unit+'</span></div><div class="equiv">'+c.equiv+'</div><div class="hero-period">'+icon('calendar')+c.period+'</div>'+mapControls()+'</div><div class="hero-map">'+drawMap()+'</div><span class="map-scroll-hint">左右滑动查看完整地图</span>';
 $('#kpis').innerHTML=reportRateCards();


}
function comparePanel(){
 const list=Object.keys(brands);
 const row=(label,fn)=>[label,...list.map(key=>fn(summaries[key],brands[key],key))];
 const rate=(sample,field,operator,key)=>sample.total ? (mileageCoverage(key)[field]*1e6/(operator.miles*1.609344)).toFixed(2) : '—';
 const rows=[
   row('统计期',(_,op)=>op.period),
   row('全无人里程（百万英里）',(_,op)=>op.big),
   row('纳入 / 同期公开报告编号',s=>number(s.matchedReports)+' / '+number(s.rosterIDs)),
   row('全部事故（起）',s=>number(s.total)),
   row('有伤事故（起）',s=>s.total?number(s.injury):'—'),
   row('伤情未知（起）',s=>s.total?number(s.unknown):'—'),
   row('有责事故（起）',()=>'暂无'),
   row('有责有伤事故（起）',()=>'暂无'),
   row('里程覆盖地区内的事故（起）', (_,op,key)=>number(mileageCoverage(key).total)),
   row('每百万公里已识别事故数', (s,op,key)=>rate(s,'total',op,key)),
   row('每百万公里已识别有伤事故数', (s,op,key)=>rate(s,'injury',op,key))
 ];
 return panel('NHTSA 事故指标','按各自官网里程统计期，使用同一套 NHTSA 字段',table(['指标','Waymo','Tesla'],rows)+'<p class="caption">每百万公里数仅使用官网公布里程的地区及同一期间的已匹配事故。Waymo 取五个地区的地面道路事件；Tesla 取六城无车载安全员事件。底表仍有覆盖缺口，数值仅反映当前识别结果。伤情未知计入全部事故。</p>');
}
function trendChart(points,unit,title){
 const width=1000,height=190,left=59,right=47,top=19,bottom=31;
 const valid=points.filter(p=>p.value!==null);
 if(!valid.length)return '<p class="caption">本期尚无可计算的数值。</p>';
 const max=Math.max(1,...valid.map(p=>p.value));
 const step=10**Math.floor(Math.log10(max/3)),tick=Math.ceil(max/3/step)*step;
 const times=points.map(p=>Date.parse(p.date.length===7?p.date+'-01':p.date));
 const x=i=>left+(width-left-right)*(times[i]-times[0])/Math.max(1,times.at(-1)-times[0]);
 const y=v=>top+(height-top-bottom)*(1-v/(3*tick));
 const grid=[0,1,2,3].map(i=>'<path d="M'+left+' '+y(i*tick)+'H'+(width-right)+'" stroke="#dde7e8"/><text x="'+(left-7)+'" y="'+(y(i*tick)+4)+'" text-anchor="end">'+number(i*tick,tick<1?1:0)+'</text>').join('');
 let path='',previous=false,marks='',axis='',lastLabel=-Infinity;
 points.forEach((p,i)=>{
   if(p.value===null){previous=false;}else{
     path+=(previous?' L':' M')+x(i)+' '+y(p.value);previous=true;
     marks+='<circle cx="'+x(i)+'" cy="'+y(p.value)+'" r="'+(points.length>12?3:4.2)+'" fill="var(--fill)"><title>'+p.date+' · '+number(p.value,2)+' '+unit+'</title></circle>';
   }
   if(i===points.length-1||(x(i)-lastLabel>113 && x(i)<width-right-90)){
     axis+='<text x="'+x(i)+'" y="'+(height-6)+'" text-anchor="middle">'+p.date+'</text>';lastLabel=x(i);
   }
 });
 return '<div class="plot-scroll"><svg class="trend-plot" role="img" aria-label="'+esc(title+'，单位为'+unit)+'" viewBox="0 0 '+width+' '+height+'"><g fill="#526a70" font-size="14">'+grid+'<path d="'+path+'" stroke="var(--fill)" stroke-width="3" fill="none"/>'+marks+axis+'</g></svg></div>';
}
const percentChange=(now,prior,digits=1)=>now===null||prior==null||prior===0?'—':((now-prior)/prior>0?'+':'')+number(100*(now-prior)/prior,digits)+'%';
function historyStats(label,value,delta,periodLabel){
 const change=periodLabel?'<div><span>'+periodLabel+'</span><strong>'+delta+'</strong></div>':'';
 return '<div class="history-stats"><div><span>'+label+'</span><strong>'+value+'</strong></div>'+change+'</div>';
}
function renderHistory(){
 const rows=report.history[historyScope],idx=historyMetric+2,latest=rows.at(-1);
 const title=metrics[historyMetric]+' · 每起事故行驶里程',unit='万公里/起';
 const options=segment('data-hscope',[['all','全部口径'],['traffic','交通参与者']],historyScope);
 const selector='<label>指标 <select id="history-select">'+metrics.map((m,i)=>'<option value="'+i+'" '+(historyMetric===i?'selected':'')+'>'+m+'</option>').join('')+'</select></label>';
 const plot=trendChart(rows.map(r=>({date:r[0],value:r[idx]/10000})),unit,title);
 $('#history').innerHTML='<div class="tools">'+options+selector+'</div>'+historyStats(latest[0]+' · '+title,number(latest[idx]/10000,2)+' '+unit,percentChange(latest[idx],rows.at(-2)[idx]),'较上一版本')+plot;
}
const teslaOptions={
 distance:['累计里程','万公里',r=>r.km/10000],
 all:['全部事故','万公里/起',r=>r.total?r.km/r.total/10000:null],
 injury:['有伤事故','万公里/起',r=>r.injury?r.km/r.injury/10000:null]
};
function renderTeslaHistory(){
 const [label,unit,get]=teslaOptions[teslaMetric],rows=teslaSeries,latest=rows.at(-1),value=get(latest);
 const fullLabel=teslaMetric==='distance'?label:label+' · 每起事故行驶里程';
 const controls=segment('data-tesla-metric',Object.entries(teslaOptions).map(([k,v])=>[k,v[0]]),teslaMetric);
 const points=rows.map(row=>({date:row.end,value:get(row)}));
 const details=rows.map((r,i)=>{
   const val=get(r),last=i?get(rows[i-1]):null;
   return [r.end,number(r.km/10000,2),number(r.total),number(r.injury),val===null?'—':number(val,2),r===latest?'':percentChange(val,last)];
 }).reverse();
 $('#history').innerHTML=controls+historyStats(latest.end+' · '+fullLabel,value===null?'—':number(value,2)+' '+unit)+trendChart(points,unit,fullLabel)+'<details><summary>查看 '+rows.length+' 个周末的累计值与环比</summary>'+table(['截至周日','累计里程（万公里）','全部事故（起）','有伤事故（起）',fullLabel+'（'+unit+'）','周环比'],details)+'</details>';
}
function renderHistoryBlock(){
 const isWaymo=brand==='waymo';
 const subtitle=isWaymo?'8 个报告版本 · 环比按相邻版本计算':'首版安全报告于 2026.10.21 发布，数据截至 10.18。下图按同一版本的 39 个周末计算环比。';
 const archive=isWaymo?'<details class="history-archive"><summary>查看原报告两张环比表与趋势图</summary>'+sourceSection('waymo-history',true)+'</details>':'';
 $('#history-block').innerHTML='<section id="report-'+brand+'-history" class="panel history-panel"><div class="panel-head"><div><h2>历史版本与环比</h2><p>'+subtitle+'</p></div></div><div id="history"></div>'+archive+'</section>';
 if(isWaymo)renderHistory();else renderTeslaHistory();
}
const sectionNames={
 'waymo-benchmark':'人类驾驶基准','waymo-cities':'分城市安全表现','waymo-types':'致伤事故类型','waymo-history':'历史版本与环比','waymo-timeline':'运营事件时间线','tesla-miles':'行驶条件','tesla-benchmark':'人类驾驶基准与致伤案例'
};
function teslaDrivingConditions(){
 const period=brands.tesla;
 const total=period.miles*1.609344/10000;
 const byCondition=report.teslaDrivingConditions.map(condition=>{
   const share=condition.tenThousandKm/total*100;
   const qualifier=condition.lowerBound?'至少':'约';
   return [condition.label,qualifier+' '+number(condition.tenThousandKm,1)+' 万公里',qualifier+' '+number(share,1)+'%',share];
 });
 const byCity=period.cities.map(([,city,km,share])=>[city,number(km,1)+' 万公里',number(share,1)+'%',share]);
 const breakdown=(title,rows)=>'<section class="mileage-breakdown"><h3>'+title+'</h3><ul>'
   +rows.map(([label,km,percentage,share])=>'<li><div class="mileage-row"><strong>'+label+'</strong><span>'+km+'</span><b>'+percentage+'</b></div>'
     +'<div class="mileage-track" aria-hidden="true"><i style="width:'+share+'%"></i></div></li>').join('')+'</ul></section>';
 return '<section id="report-tesla-miles" class="panel tesla-conditions"><div class="panel-head"><div><h2>行驶条件</h2><p>'
   +period.period+' · 总运营里程 '+number(total,1)+' 万公里，约 95% 在德州</p></div></div><div class="mileage-columns">'
   +breakdown('按行驶条件',byCondition)+breakdown('按运营城市',byCity)+'</div>'
   +'<p class="caption">占比按总运营里程计算。同一段行程可同时属于多种条件，雨天里程为下限。</p></section>';
}
function sourceSection(key, blocksOnly=false){
 if(key==='tesla-miles')return teslaDrivingConditions();
 const section=original[key];
 const blocks=section.blocks.map(b=>{
   if(b.kind==='figure'){
     if(key==='waymo-timeline')return timelineFigure();
     const src='data/'+b.src;
     return '<figure class="original-figure"><a href="'+src+'" target="_blank" rel="noopener" aria-label="'+esc(b.title+'，打开原图')+'"><img loading="lazy" decoding="async" src="'+src+'" width="'+b.width+'" height="'+b.height+'" alt="'+esc(b.title)+'"></a><figcaption>'+esc(b.title)+'</figcaption></figure>';
   }
   if(b.kind==='table'){
     const [headers,...rows]=b.rows;
     const title=b.title;
     return '<div class="original-table"><h3>'+esc(title)+'</h3>'+table(headers,rows)+'</div>';
   }
   const value=b.text;
   if(/^(?:注|Notes?|① 数据口径)\s*[：:]$/i.test(value.trim()))return '';
   return '<p class="original-note'+(/^[“"]/.test(value)?' quotation':'')+'">'+esc(value)+'</p>';
 }).join('');
 if(blocksOnly)return blocks;
 return '<section class="report-card panel" id="report-'+key+'"><h2>'+sectionNames[key]+'</h2>'+blocks+'</section>';
}
function reportBody(company){
 return Object.keys(original)
   .filter(k=>k.startsWith(company+'-')&&k!=='waymo-miles'&&k!=='waymo-history')
   .map(k=>sourceSection(k)).join('');
}
function computeSummaries(){
 summaries=Object.fromEntries(Object.entries(brands).map(([key,period])=>[key,summarize(key,period,cohorts[key],index)]));
 if(brand==='tesla'&&!compareView)teslaSeries=teslaWeeks.map(({end,miles})=>{
   const {total,injury}=summarize('tesla',{start:brands.tesla.start,end},cohorts.tesla,index);
   return {end,km:miles*1.609344,total,injury};
 });
}
function refreshTimelineIfImported(){
 if(brand==='waymo'&&dataState)updateLocalTimeline(index).catch(()=>{
   const fig=$('#report-waymo-timeline figure');
   if(fig)fig.insertAdjacentHTML('beforeend','<p class="caption">发布版时间线 · 本地合并数据的图表未能载入</p>');
 });
}
function render(){
 if(timelineView&&!compareView&&brand==='waymo'){
   document.body.classList.add('timeline-full');
   document.title='Waymo 运营事件时间线 · 放大图';
   $('#details').innerHTML='<article id="report-waymo-timeline"><a class="back-link" href="./?company=waymo#report-waymo-timeline">← 返回 Waymo 看板</a><h1>Waymo 运营事件时间线</h1>'+timelineFigure(true)+'</article>';
   refreshTimelineIfImported();
   return;
 }
 document.querySelectorAll('[data-view]').forEach(a=>{
   if(a.dataset.view===(compareView?'compare':brand))a.setAttribute('aria-current','page');
   else a.removeAttribute('aria-current');
 });
 document.querySelectorAll('[data-company-section]').forEach(el=>el.hidden=compareView);
 if(compareView){
   document.title='公司对比 · Robotaxi 安全看板';
   $('#heading').textContent='Waymo 与 Tesla 对比';
   document.querySelector('.top nav').innerHTML='<a href="#report-chart">原报告事故率图</a><a href="#regulator-metrics">NHTSA 事故指标</a>';
   $('#subheading').textContent='原报告事故率与同期 NHTSA 事故指标';
   $('#first-pair').innerHTML=comparisonChart();
   $('#details').innerHTML='<div id="regulator-metrics">'+comparePanel()+'</div>';
   $('#footer-source').textContent='Waymo Safety Impact · Tesla Robotaxi Safety · NHTSA SGO';
   return;
 }
 renderHero();
 $('#details').innerHTML=reportBody(brand);
 refreshTimelineIfImported();
 renderHistoryBlock();
 $('#footer-source').textContent=getBrand().name+' · NHTSA SGO';
}
function openDetail(title,contents){
 $('#dialog-title').textContent=title;$('#dialog-content').innerHTML=contents;
 const dlg=$('#detail-dialog');if(!dlg.open)dlg.showModal();
}
let auditPage=0,auditQuery='',auditOutcome='全部',auditRegion='全部';
function drawAudit(){
 const query=auditQuery.toLowerCase();
 const filtered=summaries[brand].rows.filter(r=>{
   if(auditRegion!=='全部'&&r.region!==auditRegion)return false;
   if(auditOutcome==='已纳入' && r.status!=='已纳入')return false;
   if(auditOutcome!=='全部'&&auditOutcome!=='已纳入'&&r.outcome!==auditOutcome)return false;
   return [r.id,r.d,r.loc,r.status,r.outcome,r.record?.severity].join(' ').toLowerCase().includes(query);
 }).sort((a,b)=>b.d.localeCompare(a.d)||a.id.localeCompare(b.id));
 const pages=Math.max(1,Math.ceil(filtered.length/12));auditPage=Math.min(auditPage,pages-1);
 const values=filtered.slice(auditPage*12,auditPage*12+12).map(r=>[r.d,r.id,r.loc,r.record?.version||'—',r.status,r.record?.severity||'—',r.outcome]);
 $('#audit-table').innerHTML=table(['事故日期','Report ID','地点','版本','匹配状态','NHTSA 上报伤情','事件归类'],values)+'<div class="page-controls"><button class="soft" id="prev" '+(auditPage===0?'disabled':'')+'>上一页</button><span>'+number(filtered.length)+' 条清单记录 · '+(auditPage+1)+' / '+pages+' 页</span><button class="soft" id="next" '+(auditPage===pages-1?'disabled':'')+'>下一页</button></div>';
}
function openAudit(region='全部', outcome='全部'){
 auditPage=0;auditQuery='';auditOutcome=outcome;auditRegion=region;
 openDetail(getBrand().name+' 同期事故记录','<p class="method-copy">'+getBrand().period+'。日期与地点取自官网同期清单。可筛选有伤事故，核对报告编号和 NHTSA 上报伤情。清单可含同一事故的多行记录。</p><div class="tools"><label>地区 <select id="audit-region">'+['全部',...regionList(brand)].map(k=>'<option value="'+esc(k)+'" '+(k===auditRegion?'selected':'')+'>'+esc(regionNames[k]||k)+'</option>').join('')+'</select></label><label>事件归类 <select id="audit-outcome">'+['全部','已纳入','有伤','未报告受伤','伤情未知','待核对'].map(x=>'<option '+(x===auditOutcome?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>搜索 <input id="audit-search" class="search" placeholder="报告编号、日期或地点"></label></div><div id="audit-table" class="midgap"></div>');drawAudit();
}
async function db(){
 if(!activeDB)activeDB=new Promise((resolve,reject)=>{
   const req=indexedDB.open('robotaxi-sgo-history',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('history');
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });return activeDB;
}
async function readSaved(){
 const d=await db();return new Promise((resolve,reject)=>{
   const req=d.transaction('history').objectStore('history').get('current');
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
let baselinePromise;
async function baseline(){
 if(!baselinePromise)baselinePromise=fetch('./data/SGO_ADS_merged.csv').then(r=>{
   if(!r.ok)throw Error('无法读取上一版底表。');return r.text();
 }).then(readCSV).catch(e=>{baselinePromise=null;throw e;});
 return baselinePromise;
}
async function restore(){
 const saved=await readSaved();if(!saved)return;
 const old=readCSV(saved.text), embedded=await baseline();
 // Published baseline wins equal versions during release changes; the most recent
 // local import wins equal versions within its original release.
 dataState=saved.release===release.id?merge(embedded,old):merge(old,embedded);
 lastImport=saved.meta;index=indexOf(dataState.records);
}

async function persistImport(incoming,embedded){
 const d=await db();
 return new Promise((resolve,reject)=>{
   const tx=d.transaction('history','readwrite'),store=tx.objectStore('history');
   const req=store.get('current');let result,meta,failure;
   req.onsuccess=()=>{
     try{
       let previous=embedded;
       if(req.result){const old=readCSV(req.result.text);previous=req.result.release===release.id?merge(embedded,old):merge(old,embedded);}
       result=merge(previous,incoming);
       meta={at:new Date().toISOString(),added:result.added,revised:result.revised,corrected:result.corrected};
       store.put({text:toCSV(result),meta,release:release.id},'current');
     }catch(e){failure=e;tx.abort();}
   };
   tx.oncomplete=()=>resolve({result,meta});tx.onabort=()=>reject(failure||tx.error||Error('浏览器保存失败。'));
 });
}
function dataPanel(){
 const visibleCompanies=compareView?Object.keys(brands):[brand];
 const count=dataState?.records.length||release.reports;
 const deltas=lastImport?[lastImport.added,lastImport.revised,lastImport.corrected]:[release.added,release.revised,release.corrected];
 $('#data-body').innerHTML=(compareView?'<div class="data-stats"><div><b>'+number(count)+'</b><small>底表唯一报告</small></div><div><b>'+number(deltas[0])+'</b><small>本次新增编号</small></div><div><b>'+number(deltas[1])+'</b><small>升级版本</small></div><div><b>'+number(deltas[2])+'</b><small>同版字段修订</small></div></div>':'<p class="data-company-stats">'+getBrand().name+' · 已纳入 '+number(summaries[brand].matchedReports)+' 份报告，去重后 '+number(summaries[brand].total)+' 起事故</p>')+'<p class="note">'+(lastImport?'最近导入于 '+esc(new Date(lastImport.at).toLocaleString('zh-CN'))+'，保存在当前浏览器。':'发布版已合并上一版底表与 NHTSA ADS CSV。'+(release.through?'NHTSA 标注该批上报数据覆盖至 '+esc(release.through)+'。':'可在 NHTSA 下载页查看本批数据覆盖日期。'))+'</p>'+
 '<h3 class="minor-title">里程与事故截止日</h3>'+table(['运营商','固定里程快照','事故发生范围'],visibleCompanies.map(k=>[brands[k].name,brands[k].miles.toLocaleString('en-US')+' 英里',brands[k].period]))+
 '<p class="method-copy">新导入的 CSV 会同步重算两家公司的匹配覆盖和有伤事故数。按官网清单的事故发生日和同期事件编号核对。新导入的期后记录保存在底表中，待官网公布同一统计期的里程和事件清单后，再发布下一期指标。</p>'+
 '<h3 class="minor-title">更新事故底表</h3><p class="method-copy">从 NHTSA 下载最新 ADS CSV，再导入此处。系统按 Report ID 保留最高数值版本，保留历年独有字段及旧报告。同一事故的不同报告编号保留，供 Same Incident ID 复核。</p>'+
 '<div class="flow"><a class="btn" href="'+agencyURL+'" target="_blank" rel="noopener">下载最新 ADS CSV</a><button class="btn primary" id="choose-file">导入并合并 CSV</button><button class="btn" id="download-merged">导出合并底表</button><input type="file" accept=".csv,text/csv" id="import-file" hidden></div><div class="status" id="import-status" role="status"></div><div class="sources">'+link(urls.nhtsa,'NHTSA 下载页')+visibleCompanies.map(k=>link(urls[k],brands[k].name+' 官网')).join('')+'</div>';
}
function downloadCSV(data){
 const u=URL.createObjectURL(new Blob([toCSV(data)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=u;a.download='SGO_ADS_merged.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
}
async function importFile(f){
 if(!f)return;
 $('#import-status').textContent='正在校验并合并…';$('#choose-file').disabled=true;$('#download-merged').disabled=true;
 try{
   const incoming=readCSV(await f.text()), embedded=await baseline();
   const {result,meta}=await persistImport(incoming,embedded);
   dataState=result;lastImport=meta;index=indexOf(result.records);computeSummaries();render();dataPanel();
   $('#import-status').textContent='已保存。新增 '+result.added+' 个编号，升级 '+result.revised+' 份，修订 '+result.corrected+' 份。';
 }catch(e){$('#import-status').textContent='导入未保存。'+(e.message||'请检查 CSV 文件或浏览器存储空间。');}
 finally{$('#choose-file').disabled=false;$('#download-merged').disabled=false;$('#import-file').value='';}
}
document.addEventListener('click',async e=>{
 const marker=e.target.closest('[data-map-region]');
 if(marker){openAudit(marker.dataset.mapRegion,marker.dataset.outcome);return;}
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.action==='audit')openAudit();
 else if(b.dataset.mapMode){mapMode=b.dataset.mapMode;renderHero();document.querySelector('[data-map-mode="'+mapMode+'"]').focus();}
 else if(b.dataset.hscope){historyScope=b.dataset.hscope;renderHistory();document.querySelector('[data-hscope="'+historyScope+'"]').focus();}
 else if(b.dataset.teslaMetric){teslaMetric=b.dataset.teslaMetric;const open=$('#history details').open;renderTeslaHistory();$('#history details').open=open;document.querySelector('[data-tesla-metric="'+teslaMetric+'"]').focus();}
 else if(b.hasAttribute('data-close'))b.closest('dialog').close();
 else if(b.id==='prev'||b.id==='next'){auditPage+=b.id==='prev'?-1:1;drawAudit();}
 else if(b.id==='open-data'){dataPanel();$('#data-dialog').showModal();}
 else if(b.id==='choose-file')$('#import-file').click();
 else if(b.id==='download-merged'){
   b.disabled=true;try{downloadCSV(dataState||await baseline());$('#import-status').textContent='已生成合并底表 CSV。';}catch(e){$('#import-status').textContent=e.message;}finally{b.disabled=false;}
 }
});
document.addEventListener('keydown',e=>{
 const marker=e.target.closest('[data-map-region]');
 if(marker&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openAudit(marker.dataset.mapRegion,marker.dataset.outcome);}
});
document.addEventListener('change',e=>{
 if(e.target.id==='audit-region'){auditRegion=e.target.value;auditPage=0;drawAudit();}
 if(e.target.id==='history-select'){historyMetric=Number(e.target.value);renderHistory();$('#history-select').focus();}
 if(e.target.id==='audit-outcome'){auditOutcome=e.target.value;auditPage=0;drawAudit();}
 if(e.target.id==='import-file')importFile(e.target.files[0]);
});
document.addEventListener('input',e=>{if(e.target.id==='audit-search'){auditQuery=e.target.value.trim();auditPage=0;drawAudit();}});
for(const dlg of document.querySelectorAll('dialog'))dlg.addEventListener('click',e=>{if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close();}});
try{
 [report,original,map,cohorts,baseIndex,release,teslaWeeks]=await Promise.all(['report.json','original-report.json','map.json','cohorts.json','report-index.json','release.json', 'tesla-weeks.json'].map(fetchJSON));
 series=reportSeries(original);index=baseIndex;computeSummaries();render();
 if(location.hash){
   const target=document.getElementById(location.hash.slice(1));
   if(target)requestAnimationFrame(()=>target.scrollIntoView({behavior:'instant'}));
 }
 try{await restore();if(dataState){computeSummaries();render();if($('#data-dialog').open)dataPanel();}}catch{/* A fresh or storage-restricted browser can still use the published data. */}
}catch(e){(compareView?$('#first-pair'):$('#hero')).innerHTML='<p class="error">数据载入失败，请刷新页面重试。</p>';console.error(e);}
