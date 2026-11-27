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

export const regionNames={'San Francisco':'旧金山湾区','Los Angeles':'洛杉矶',Phoenix:'凤凰城',Austin:'奥斯汀',Atlanta:'亚特兰大',Dallas:'达拉斯',Houston:'休斯敦',Orlando:'奥兰多',Tampa:'坦帕',Miami:'迈阿密',Nashville:'纳什维尔','San Antonio':'圣安东尼奥','未归类':'未归类'};

const stateNames = {
  California:'加利福尼亚州', Arizona:'亚利桑那州', Texas:'得克萨斯州', TX:'得克萨斯州',
  Georgia:'佐治亚州', Florida:'佛罗里达州', FL:'佛罗里达州', Tennessee:'田纳西州'
};

// Waymo lists counties. The companies' mileage groupings can cover a larger area.
const countyNames = {
  'San Francisco':'旧金山市县','San Mateo':'圣马特奥县','Santa Clara':'圣克拉拉县',
  'Los Angeles':'洛杉矶县', Maricopa:'马里科帕县', Travis:'特拉维斯县', Dallas:'达拉斯县',
  Harris:'哈里斯县', Bexar:'贝克萨尔县', Fulton:'富尔顿县', DeKalb:'迪卡尔布县',
  'Miami-Dade':'迈阿密-戴德县', Orange:'奥兰治县', Davidson:'戴维森县'
};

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
    const place = (operator === 'waymo' ? countyNames : regionNames)[row.loc] || row.loc;
    const result = {...row, status, record, region:operatingRegion(operator,row),
      place, stateName:stateNames[row.st] || row.st};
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
