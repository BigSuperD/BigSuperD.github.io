const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

export function matchStatus(row, record, operator) {
  if (!/^\d+-\d+$/.test(row.id)) return '无公开编号';
  if (!record) return '底表未匹配';
  if (!record.entity.toLowerCase().includes(operator)) return '运营商待核对';
  const month = months[Number(row.d.slice(5, 7)) - 1] + '-' + row.d.slice(0, 4);
  if (record.month.trim().toUpperCase() !== month) return '发生月份待核对';
  if (record.system.trim().toUpperCase() !== 'ADS') return 'ADS 类型待核对';
  if (/^verified not engaged$/i.test(record.engagement.trim())) return 'ADS 启用状态待核对';
  if (/in.vehicle|consumer/i.test(record.driver)) return '车内操作员待核对';
  return '已纳入';
}

function injuryClass(severity) {
  const s = severity.trim();
  if (/^(minor|moderate|serious|fatality|fatal)\b/i.test(s)) return '有伤';
  if (/^(no injur(?:ies|y|ed) reported|property damage[.,]?\s*no injur(?:ies|y|ed)(?: reported)?)$/i.test(s)) return '未报告受伤';
  return '伤情未知';
}

const countyRegions = {
  California: {'San Francisco':'San Francisco','San Mateo':'San Francisco','Santa Clara':'San Francisco','Los Angeles':'Los Angeles'},
  Arizona: {Maricopa:'Phoenix'},
  Texas: {Travis:'Austin',Dallas:'Dallas',Harris:'Houston',Bexar:'San Antonio'},
  Georgia: {Fulton:'Atlanta',DeKalb:'Atlanta'},
  Florida: {'Miami-Dade':'Miami',Orange:'Orlando'},
  Tennessee: {Davidson:'Nashville'}
};

function operatingRegion(operator, row) {
  if (operator === 'waymo') return countyRegions[row.st]?.[row.loc] || '未归类';
  const stateCities={TX:['Austin','Dallas','Houston'], FL:['Orlando','Tampa','Miami']};
  return stateCities[row.st]?.includes(row.loc) ? row.loc : '未归类';
}

export function summarize(operator, period, roster, index) {
  const ids = new Set(), included = new Set(), found = new Set(), incidents = new Map();
  const rows = [];
  const eventRegions = new Map();
  let noID = 0;
  for (const row of roster) {
    if (row.d < period.start || row.d > period.end) continue;
    const record = index[row.id];
    const status = matchStatus(row, record, operator);
    const result = {...row, status, record, region:operatingRegion(operator,row)};
    rows.push(result);
    if (status === '无公开编号') { noID++; continue; }
    ids.add(row.id);
    if (record) found.add(row.id);
    if (status !== '已纳入') continue;
    included.add(row.id);
    const raw = record.incident.trim();
    const key = raw && !/^(?:N\/?A|UNKNOWN|NONE|NULL|PENDING|NOT AVAILABLE|[-–—]+)$/i.test(raw)
      ? 'incident:' + raw.toLowerCase() : 'report:' + row.id;
    result.key = key;
    const previousRegion = eventRegions.get(key);
    eventRegions.set(key, !previousRegion || previousRegion === result.region ? result.region : '未归类');
    const severity = injuryClass(record.severity);
    // Any injury report establishes an injury event. An unresolved report
    // takes precedence over a negative report for the same event.
    const prior = incidents.get(key);
    if (!prior || severity === '有伤' || (severity === '伤情未知' && prior !== '有伤')) incidents.set(key, severity);
  }
  for (const row of rows) {
    row.outcome = incidents.get(row.key) || '待核对';
    if (row.key) row.region = eventRegions.get(row.key);
  }
  const regions = {};
  for (const [key,outcome] of incidents) {
    const name = eventRegions.get(key);
    const counts = regions[name] ??= {total:0, injury:0, unknown:0};
    counts.total++;
    if (outcome === '有伤') counts.injury++;
    if (outcome === '伤情未知') counts.unknown++;
  }
  const values = [...incidents.values()];
  return {
    regions, rows, rosterIDs: ids.size, matchedReports: included.size,
    missing: ids.size-found.size, conflicts: found.size-included.size, noID,
    total: incidents.size,
    injury: values.filter(v => v === '有伤').length,
    unknown: values.filter(v => v === '伤情未知').length
  };
}
