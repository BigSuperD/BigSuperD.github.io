// Table 0 reports distance per crash. A zero-event observation and a missing
// estimate have different meanings when displaying kilometres per crash.
function readDistance(cell) {
  if (/^[-–—]$/.test(cell.trim())) return null;
  const value = cell.match(/^[\d,]+/);
  if (!value) throw Error('原报告事故指标格式异常');
  return Number(value[0].replaceAll(',', ''));
}

export function reportSeries(original) {
  const source = original.summary.blocks.find(block => block.kind === 'table');
  return source.rows.slice(1).map(row => {
    const waymo = row[0].startsWith('Waymo');
    const scope = waymo ? (row[0].includes('交通参与者') ? '交通参与者' : '全部口径')
      : (row[4].includes('二次') ? '含二次碰撞' : '首次接触');
    return {
      brand: waymo ? 'waymo' : 'tesla', scope, period: row[1],
      mileage: row[2], distances: row.slice(3).map(readDistance)
    };
  });
}

export function distancePerCrash(value) {
  return value>0?value:null;
}

// Tesla's October event roster has one row per SGO-reportable event.
// The report narrative identifies a hospital visit in the secondary collision.
export function teslaEventSummary(period,roster) {
  const events=roster.filter(event=>event.d>=period.start&&event.d<=period.end);
  const km=period.miles*1.609344;
  const injuries=events.filter(event=>event.id==='13781-17203').length;
  const counts=[events.length,injuries,null,null];
  const distances=counts.map(count=>count===null?null:count?Math.round(km/count):0);
  return {km,counts,distances};
}

export function teslaReportDistances(period,roster) {
  return teslaEventSummary(period,roster).distances;
}
