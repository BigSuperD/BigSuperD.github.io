import {summarize} from './metrics.mjs';

const baseDate = Date.parse('2024-01-01');
const days = 86_400_000;
// Align additions with the six-month grid of the original report figure.
const x = date => 88 + (Date.parse(date) - baseDate) / days * 534 / 912;
const fmt = value => value.toLocaleString('en-US');
const gridDates = ['2024-01-01','2024-07-01','2025-01-01','2025-07-01','2026-01-01','2026-07-01'];
const grid = (top,bottom) => gridDates.map(date =>
  `<path d="M${x(date)} ${top}V${bottom}" stroke="#e9e6e1"/>`
).join('');
const dot = (cx,cy,color,r=4.2) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="white" stroke-width="1.3"/>`;

function originalSlice(top,bottom,y) {
  const id='slice-'+top;
  return `<defs><clipPath id="${id}" clipPathUnits="userSpaceOnUse"><rect x="0" y="${y}" width="806" height="${bottom-top}"/></clipPath></defs>
    <g clip-path="url(#${id})"><use href="#original" transform="translate(0 ${y-top})"/></g>`;
}

function freewayEvent() {
  const cx = x('2026-11-11');
  return `<g aria-label="11 月 11 日高速运营暂停">
    ${grid(126,180)}
    <path d="M88 149H729" stroke="#e6dcd3"/>
    <text x="80" y="154" text-anchor="end">高速运营</text>
    <rect x="295" y="131" width="387" height="44" rx="6" fill="#fff3e7"/>
    <text x="672" y="149" text-anchor="end" font-weight="700" fill="#8f431d">2026.11.11　Waymo 暂停商业无人高速载客</text>
    <text x="672" y="167" text-anchor="end" font-size="13" fill="#744e35">11 起驶入封闭车道事件 · 0 起碰撞 · 0 人受伤</text>
    <path d="M682 149H${cx}" stroke="#a74d22" stroke-width="2"/>
    <path d="M${cx} 142l7 7-7 7-7-7z" fill="#b95224"/>
  </g>`;
}

function vehicles() {
  // Historical dates retain their horizontal positions in the original figure.
  const recalls = [[113.5,444],[182.5,672],[379.5,1212],[502,3067],[586.5,3791],[610.5,3871],[x('2026-11-19'),4488]];
  const y = value => 143 - value / 50;
  const labels = [
    [115,100,'444','拖车预测'],[183,98,'672','电线杆'],[379,82,'1,212','闸门／链条'],
    [495,55,'3,067','校车'],[559,100,'3,791','积水路段'],[604,40,'3,871','高速施工区']
  ];
  const latestX = recalls.at(-1)[0],fleetX = x('2026-11-27');
  return `<g transform="translate(0 375)" aria-label="历次召回车辆数与美国运营车队规模">
    <text x="88" y="19" class="heading">C  车辆数（辆）</text>
    <text x="88" y="38" font-size="13" fill="#52666b">各次 NHTSA 召回申报涉及的车辆</text>
    ${grid(46,143)}
    ${[0,2000,4000].map(v=>`<path d="M88 ${y(v)}H729" stroke="#e9e6e1"/><text x="82" y="${y(v)+4}" text-anchor="end" class="axis">${fmt(v)}</text>`).join('')}
    <polyline fill="none" stroke="#277be4" stroke-width="3.5" points="${recalls.map(([cx,v])=>cx+','+y(v)).join(' ')}"/>
    ${recalls.map(([cx,v])=>`<rect x="${cx-4}" y="${y(v)-4}" width="8" height="8" fill="#267be4" stroke="white"/>`).join('')}
    ${labels.map(([cx,cy,count,cause])=>`<text x="${cx}" y="${cy}" text-anchor="middle" class="halo" font-size="13">${count}<tspan x="${cx}" dy="15">${cause}</tspan></text>`).join('')}
    <text x="${latestX}" y="26" text-anchor="middle" font-size="15" fill="#1257a4" font-weight="700">11.19 · 4,488</text>
    <text x="${latestX}" y="42" text-anchor="middle" class="halo" font-size="12">高速封闭车道</text>
    <rect x="88" y="154" width="641" height="45" fill="#ebf6f1" rx="6"/>
    <text x="101" y="181" fill="#245c50" font-weight="700">美国运营车队</text>
    <text x="${fleetX-13}" y="182" text-anchor="end" fill="#125c4b"><tspan>2026.11.27</tspan><tspan dx="12" font-weight="700">超过 4,000 辆</tspan></text>
    ${dot(fleetX,176,'#16785e',5)}
  </g>`;
}

function crashes(history,roster,index) {
  const points = history.map(([month])=>{
    const [year,m] = month.split('-').map(Number);
    const end = new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
    const {total,injury} = summarize('waymo',{start:'2020-09-01',end},roster,index);
    return {end,total,injury};
  });
  const last = points.at(-1);
  const tick = Math.max(500,Math.ceil(Math.max(...points.map(p=>p.total))/1000)*500);
  const y = value => 160 - 98 * value / (tick*2);
  const line = (key,color,label) => `<polyline points="${points.map(p=>x(p.end)+','+y(p[key])).join(' ')}" fill="none" stroke="${color}" stroke-width="3"/>
    ${points.map(p=>`<g><title>${p.end} · ${label} ${fmt(p[key])} 起</title>${dot(x(p.end),y(p[key]),color,3.5)}</g>`).join('')}`;
  return `<g transform="translate(0 1022)" aria-label="同期 NHTSA 去重匹配事故">
    <text x="88" y="20" class="heading">G  全部事故与有伤事故（累计，起）</text>
    <text x="88" y="42" font-size="13" fill="#52666b">以事故发生日累计 · Waymo 全无人地面道路清单与 NHTSA SGO 匹配 · 截至 ${last.end.replaceAll('-','.')}</text>
    ${grid(53,160)}
    ${[0,tick,2*tick].map(v=>`<path d="M88 ${y(v)}H729" stroke="#e9e6e1"/><text x="82" y="${y(v)+4}" class="axis" text-anchor="end">${fmt(v)}</text>`).join('')}
    ${line('total','#147c76','全部事故')}${line('injury','#ae5326','有伤事故')}
    <text x="${x(last.end)+10}" y="${y(last.total)-3}" class="halo" fill="#116a64" font-weight="700">全部 ${fmt(last.total)} 起</text>
    <text x="${x(last.end)+10}" y="${Math.max(y(last.injury)+4,y(last.total)+18)}" class="halo" fill="#98471f" font-weight="700">有伤 ${fmt(last.injury)} 起</text>
    ${gridDates.map(date=>`<text x="${x(date)}" y="183" class="axis" text-anchor="middle">${date.slice(0,7)}</text>`).join('')}
  </g>`;
}

export function waymoTimeline(history,roster,index,rasterUrl) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="806" height="1222" viewBox="0 0 806 1222" role="img" aria-labelledby="title description">
    <title id="title">Waymo 运营事件、车辆与事故时间线</title>
    <desc id="description">11 月 11 日暂停商业无人高速载客。11 月 19 日软件召回涉及 4,488 辆。11 月 27 日报道美国运营车辆超过 4,000 辆。事故数据截至原报告里程截止日。</desc>
    <style>text{font-family:"Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif}.heading{font-size:17px;font-weight:700}.axis{font-size:13px;fill:#526165}.halo{paint-order:stroke;stroke:white;stroke-linejoin:round;stroke-width:3px}</style>
    <defs><image id="original" href="${rasterUrl}" width="806" height="1038"/></defs>
    <rect width="806" height="1222" fill="white"/>
    <g fill="#202d35" font-size="14">
    ${originalSlice(0,125,0)}${freewayEvent()}${originalSlice(125,318,181)}
    ${vehicles()}${originalSlice(446,870,593)}
    ${crashes(history,roster,index)}
    </g></svg>`;
}
