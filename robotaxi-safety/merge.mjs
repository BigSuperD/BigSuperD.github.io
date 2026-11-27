export const agencyURL = 'https://static.nhtsa.gov/odi/ffdd/sgo-2021-01/SGO-2021-01_Incident_Reports_ADS.csv';
const required = ['Report ID','Report Version','Reporting Entity','Incident Date','Same Incident ID','Automation System Engaged?','Highest Injury Severity Alleged'];

// Handle quoted cells, embedded line breaks, BOM and both CSV line endings.
export function readCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && c === ',') {
      row.push(cell); cell = '';
    } else if (!quoted && (c === '\n' || c === '\r')) {
      if (c === '\r' && text[i+1] === '\n') i++;
      row.push(cell);
      if (row.some(v => v.length)) rows.push(row);
      row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw Error('CSV 含有未闭合的引号。');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const fields = rows.shift() || [];
  if (new Set(fields).size !== fields.length || required.some(k => !fields.includes(k))) {
    throw Error('请选择含 Report ID、Report Version 等原始字段的 NHTSA ADS CSV。');
  }
  if (!rows.length) throw Error('CSV 没有报告记录。');
  const records = rows.map((row, i) => {
    if (row.length !== fields.length) throw Error('CSV 第 ' + (i+2) + ' 条记录列数不一致。');
    const r = Object.fromEntries(fields.map((name,j) => [name,row[j]]));
    if (!/^\d+-\d+$/.test(r['Report ID']) || !/^[1-9]\d*$/.test(r['Report Version'])) throw Error('报告编号或版本格式异常，第 ' + (i+2) + ' 条记录。');
    return r;
  });
  if (!records.some(r => r['Automation System Engaged?'].trim().toUpperCase() === 'ADS')) throw Error('文件未包含 ADS 记录，请检查下载类别。');
  return {fields,records};
}

export function merge(previous, incoming) {
  const fields = [...new Set([...previous.fields,...incoming.fields])];
  const reports = new Map();
  const upsert = (r) => {
    const id = r['Report ID'], old = reports.get(id);
    if (!old || Number(r['Report Version']) >= Number(old['Report Version'])) {
      reports.set(id, old ? {...old,...r} : r);
    }
  };
  previous.records.forEach(upsert);
  const before = new Map(reports);
  incoming.records.forEach(upsert);
  let added = 0, revised = 0, corrected = 0;
  for (const [id,r] of reports) {
    const old = before.get(id);
    if (!old) added++;
    else if (Number(r['Report Version']) > Number(old['Report Version'])) revised++;
    else if (fields.some(k => (old[k] || '') !== (r[k] || ''))) corrected++;
  }
  return {fields,records:[...reports.values()],added,revised,corrected};
}
export function toCSV({fields,records}) {
  const escape = value => /[",\r\n]/.test(value) ? '"' + value.replaceAll('"','""') + '"' : value;
  return '\uFEFF' + [fields,...records.map(r => fields.map(k => r[k] ?? ''))].map(row => row.map(escape).join(',')).join('\r\n') + '\r\n';
}

export function indexOf(records) {
  const result = {};
  for (const row of records) {
    const entity = row['Reporting Entity'];
    if (!/waymo|tesla/i.test(entity)) continue;
    result[row['Report ID']] = {
      version: row['Report Version'],
      entity,
      month: row['Incident Date'],
      system: row['Automation System Engaged?'],
      engagement: row['Engagement Status'] || '',
      driver: row['Driver / Operator Type'] || '',
      incident: row['Same Incident ID'] || '',
      severity: row['Highest Injury Severity Alleged'] || ''
    };
  }
  return result;
}
