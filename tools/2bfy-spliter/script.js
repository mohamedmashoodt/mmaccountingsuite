const $=s=>document.querySelector(s);
let datasets={A:{files:[],list:[]}},rows=[];
const taxFields = {
  taxable: 'Taxable value', igst: 'IGST', cgst: 'CGST', sgst: 'SGST/UTGST', cess: 'Cess'
};
const aliases={
  date:['invoice date','bill date','document date','date of invoice','doc date','inv date','note date','isd document date','original invoice date','bill of entry date'],
  invoice:['invoice number','invoice no','bill number','bill no','document number','doc no','inv no','invoice #','note number','isd document number','original invoice number','bill of entry number'],
  supplier:['trade/legal name','trade name','supplier name','supplier','party name','vendor name','legal name'],
  gstin:['gstin of supplier','supplier gstin','gstin','gstin/uin','gstin of vendor'],
  taxable:['taxable value'], igst:['integrated tax','igst'], cgst:['central tax','cgst'],
  sgst:['state/ut tax','state tax','sgst','utgst'], cess:['cess'],
  type:['invoice type','note type','document type','isd document type'],
  value:['invoice value','total invoice value','gross invoice value','invoice amount','total value','gross amount','note value','document value']
};
function clean(v){return String(v??'').replace(/\s+/g,' ').trim()}
function key(v){return clean(v).toLowerCase().replace(/[._:#()]/g,' ').replace(/[^a-z0-9/ ]/g,' ').replace(/\s+/g,' ').trim()}
function findCol(headers,kind){const opts=aliases[kind].map(key);return headers.findIndex(h=>opts.includes(key(h))||opts.some(o=>key(h).startsWith(o+' ')))}
function parseDate(v){
  if(v instanceof Date&&!isNaN(v))return v;
  if(typeof v==='number'&&v>20000&&v<80000){const d=new Date(Date.UTC(1899,11,30)+v*86400000);return isNaN(d)?null:d}
  const s=clean(v);if(!s)return null;
  let m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if(m){let day=+m[1],month=+m[2],year=+m[3];if(year<100)year+=year<50?2000:1900;const d=new Date(year,month-1,day);return d.getFullYear()===year&&d.getMonth()===month-1&&d.getDate()===day?d:null}
  m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return new Date(+m[1],+m[2]-1,+m[3]);
  const d=new Date(s);return isNaN(d)?null:d
}
function parseCSV(text){
  const out=[];let row=[],field='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c}else if(c==='"')quoted=true;else if(c===','){row.push(field);field=''}else if(c==='\n'){row.push(field);out.push(row);row=[];field=''}else if(c!=='\r')field+=c}
  if(field||row.length){row.push(field);out.push(row)}return out
}
async function readInvoiceSheets(file) {
  if (/\.csv$/i.test(file.name)) return [{matrix: parseCSV(await file.text()), sheet: 'CSV'}];
  if (!window.XLSX) throw Error('Excel reader could not load. Connect to the internet or upload a CSV.');
  const workbook = XLSX.read(await file.arrayBuffer(), {type: 'array', cellDates: true});
  if (!workbook.SheetNames.length) throw Error(`No worksheet found in ${file.name}.`);
  const b2bIndex = workbook.SheetNames.findIndex(name => name.trim().toUpperCase() === 'B2B');
  return workbook.SheetNames.slice(Math.max(0, b2bIndex)).map(sheet => ({
    sheet, matrix: XLSX.utils.sheet_to_json(workbook.Sheets[sheet], {header: 1, raw: true, defval: ''})
  }));
}

function parseSheet(file, {sheet, matrix}) {
  const headerIndex = matrix.findIndex((row, index) =>
    findCol(row, 'date') >= 0 || matrix[index - 1]?.some(cell => key(cell) === 'bill of entry details'));
  if (headerIndex < 0) return null;
  let header = matrix[headerIndex];
  let parent = matrix[headerIndex - 1] ?? [];
  let firstDataRow = headerIndex + 1;
  if (matrix[headerIndex + 1]?.some(cell => key(cell) === 'integrated tax')) {
    parent = header;
    header = matrix[headerIndex + 1];
    firstDataRow++;
  }
  const amendment = matrix.slice(0, headerIndex + 1).find(row => row.some(cell => key(cell) === 'revised details'));
  const revisedStart = amendment?.findIndex(cell => key(cell) === 'revised details') ?? 0;
  const headers = Array.from({length: Math.max(header.length, parent.length)}, (_, i) => {
    const label = header[i] || parent[i];
    if (i < revisedStart) return '';
    if (key(label) === 'date' || key(label) === 'number') return 'Bill of entry ' + label;
    return label;
  });
  const columns = Object.fromEntries(Object.keys(aliases).map(field => [field, findCol(headers, field)]));
  const list = [];
  let skipped = 0;
  for (const row of matrix.slice(firstDataRow)) {
    const invoice = clean(row[columns.invoice]);
    const date = parseDate(row[columns.date]);
    if (!date) {
      if (invoice || clean(row[columns.date])) skipped++;
      continue;
    }
    const taxes = Object.fromEntries(Object.keys(taxFields).map(field => [field, row[columns[field]] ?? '']));
    list.push({file: file.name, sheet, date, invoice: invoice || '\u2014',
      supplier: clean(row[columns.supplier]) || '\u2014', gstin: clean(row[columns.gstin]) || '\u2014',
      value: row[columns.value] ?? '', type: clean(row[columns.type]), ...taxes});
  }
  return {list, skipped};
}

async function parseFile(file) {
  const sheets = await readInvoiceSheets(file);
  const parsed = sheets.map(sheet => parseSheet(file, sheet)).filter(Boolean);
  if (!parsed.length) throw Error(`No document date column found in ${file.name}.`);
  return {
    name: file.name,
    list: parsed.flatMap(result => result.list),
    skipped: parsed.reduce((count, result) => count + result.skipped, 0)
  };
}
async function loadFiles(fileList,slot){
  const files=Array.from(fileList||[]);if(!files.length)return;
  const tooLarge=files.find(f=>f.size>25*1024*1024);if(tooLarge){showError(`${tooLarge.name} is larger than 25 MB. Each file must be under 25 MB.`);return}
  const zone=document.querySelector(`#file${slot}`).closest('.dropzone');
  if (zone.classList.contains('loading')) return;
  zone.classList.remove('loaded');
  zone.classList.add('loading');
  $('#results').hidden = true;
  $('#runBtn').disabled = true;
  $('#name'+slot).textContent = 'Reading files';
  hideError();
  try{
    const parsed=[];
    for(let i=0;i<files.length;i++){const result=await parseFile(files[i]);parsed.push(result);$('#meta'+slot).textContent=`Reading ${i+1} of ${files.length}: ${files[i].name}`}
    const list = parsed.flatMap(f => f.list);
    if (!list.length) throw Error('No dated document rows found in the selected files. Check the invoice date column.');
    datasets[slot] = {files: parsed, list};
    const scope = $('#sheetScope');
    scope.replaceChildren(new Option('All detail sheets', ''));
    for (const sheet of new Set(list.map(row => row.sheet))) scope.add(new Option(sheet, sheet));
    const skipped = parsed.reduce((count, file) => count + file.skipped, 0);
    const empty = parsed.filter(file => !file.list.length).map(file => file.name);
    $('#name'+slot).textContent=`${parsed.length} file${parsed.length===1?'':'s'} selected`;
    $('#meta'+slot).textContent=`${parsed.length.toLocaleString()} files · ${list.length.toLocaleString()} dated document rows`;
    if (skipped || empty.length) {
      const warnings = [];
      if (skipped) warnings.push(`${skipped} rows skipped because the invoice date was blank or unreadable.`);
      if (empty.length) warnings.push(`No dated document rows in ${empty.join(', ')}.`);
      showError(warnings.join(' '));
    }
    zone.classList.add('loaded');
    $('#runBtn').disabled = false;
  }catch(e){$('#name'+slot).textContent='Choose 2B files';showError(e.message||'Could not read the selected files.');$('#meta'+slot).textContent='Upload the files again after correcting the issue.'}
  finally{zone.classList.remove('loading')}
}
function showError(msg){const e=$('#error');e.textContent=msg;e.hidden=false}
function hideError(){$('#error').hidden=true}
document.querySelectorAll('input[type=file]').forEach(inp=>inp.addEventListener('change',e=>{loadFiles(e.target.files,'A');e.target.value=''}));
document.querySelectorAll('.dropzone').forEach(z=>{z.addEventListener('dragover',e=>{e.preventDefault();z.classList.add('drag')});z.addEventListener('dragleave',()=>z.classList.remove('drag'));z.addEventListener('drop',e=>{e.preventDefault();z.classList.remove('drag');if(e.dataTransfer.files.length)loadFiles(e.dataTransfer.files,'A')})});
$('#fyStart').addEventListener('input',()=>{$('#fyStart').setCustomValidity('');$('#fyEnd').textContent=(Number($('#fyStart').value||0)+1).toString().slice(-2)});
function fyFor(d){return d.getMonth()>=3?d.getFullYear():d.getFullYear()-1}
$('#runBtn').addEventListener('click', () => {
  const start = Number($('#fyStart').value);
  if (!Number.isInteger(start) || start < 2000 || start > 2098) {
    $('#fyStart').setCustomValidity('Enter a valid FY start year, for example 2025.');
    $('#fyStart').reportValidity();
    return;
  }
  const target = start + '\u2013' + String(start + 1).slice(-2);
  const inside = $('#fyMode').value === 'inside';
  const sheet = $('#sheetScope').value;
  const all = datasets.A.list.filter(row => !sheet || row.sheet === sheet);
  $('#scopeLabel').textContent = sheet || 'All detail sheets';
  rows = all.map(row => ({...row, fy: fyFor(row.date)})).filter(row => (row.fy === start) === inside);
  $('#results').dataset.export = `2B_${inside ? 'inside' : 'outside'}_FY_${start}.csv`;
  $('#resultMode').textContent = inside ? 'within' : 'outside';
  $('#targetLabel').textContent = target;
  $('#statFY').textContent = target;
  $('#countOutside').textContent = rows.length.toLocaleString();
  $('#countTotal').textContent = all.length.toLocaleString();
  $('#tabCount').textContent = rows.length.toLocaleString();
  const totalsBySheet = new Map();
  for (const row of rows) {
    if (!totalsBySheet.has(row.sheet)) totalsBySheet.set(row.sheet, []);
    totalsBySheet.get(row.sheet).push(row);
  }
  $('#taxTotals').innerHTML = [...totalsBySheet].map(([name, entries]) => {
    const cells = Object.keys(taxFields).map(field => {
      const amounts = entries.map(row => moneyNumber(row[field])).filter(Number.isFinite);
      const total = amounts.reduce((paise, amount) => paise + Math.round(amount * 100), 0);
      return `<td class="amount">${amounts.length ? fmtValue(total / 100) : '—'}</td>`;
    });
    return `<tr><th scope="row">${esc(name)}</th>${cells.join('')}</tr>`;
  }).join('');
  $('#taxSummary').hidden = !rows.length;
  $('#results').hidden = false;
  render();
  $('#billList').scrollIntoView({behavior: 'smooth', block: 'start'});
});
function fmtDate(d){return new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'}).format(d)}
function moneyNumber(value) { return clean(value) ? Number(clean(value).replace(/[\s,\u20b9]/g, '')) : NaN; }
function fmtValue(v){if(v===''||v===null)return '—';const n=Number(String(v).replace(/[₹,\s]/g,''));return Number.isFinite(n)?'₹ '+new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n):clean(v)}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function render() {
  const query = $('#search').value.toLowerCase().trim();
  const shown = rows.filter(row => [row.invoice, row.supplier, row.gstin, row.type, row.file, row.sheet]
    .join(' ').toLowerCase().includes(query));
  $('#tbody').innerHTML = shown.map(row => {
    const taxes = Object.entries(taxFields).map(([field, label]) =>
      `<div><dt>${label}</dt><dd>${esc(fmtValue(row[field]))}</dd></div>`).join('');
    return `<tr>
      <td>
        <strong class="bill-number">${esc(row.invoice)}</strong>
        <span class="bill-secondary">${fmtDate(row.date)}</span>
        <span class="bill-secondary">${esc(row.type || row.sheet)}</span>
        <details class="bill-detail">
          <summary aria-label="Details for ${esc(row.invoice)}">Details</summary>
          <dl>
            ${taxes}
            <div><dt>Document FY</dt><dd>${row.fy}–${String(row.fy + 1).slice(-2)}</dd></div>
            <div><dt>Source sheet</dt><dd>${esc(row.sheet)}</dd></div>
            <div><dt>Source file</dt><dd>${esc(row.file)}</dd></div>
          </dl>
        </details>
      </td>
      <td><strong>${esc(row.supplier)}</strong><span class="gst bill-secondary">${esc(row.gstin)}</span></td>
      <td class="amount"><strong>${esc(fmtValue(row.value))}</strong></td>
    </tr>`;
  }).join('');
  $('#empty').hidden = shown.length > 0;
  $('#empty').textContent = query ? 'No bills or notes match your search.' : 'No bills or notes match the selected financial year.';
  $('#showing').textContent = `Showing ${shown.length.toLocaleString()} of ${rows.length.toLocaleString()} matching document rows`;
}
$('#search').addEventListener('input',render);
$('#exportBtn').addEventListener('click',()=>{const head=['Supplier','Supplier GSTIN','Document Number','Document Date','Document Value',...Object.values(taxFields),'Source File','Source Sheet','Document FY','Document Type'];const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const csv=[head,...rows.map(r=>[r.supplier,r.gstin,r.invoice,fmtDate(r.date),r.value,...Object.keys(taxFields).map(field => r[field]),r.file,r.sheet,`FY ${r.fy}-${String(r.fy+1).slice(-2)}`,r.type])].map(r=>r.map(quote).join(',')).join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=$('#results').dataset.export;a.click();URL.revokeObjectURL(a.href)});
