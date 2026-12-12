const $=s=>document.querySelector(s);
let datasets={A:{files:[],list:[]},B:{files:[],list:[]}},rows=[],activeSource='all';
const aliases={
  date:['invoice date','bill date','document date','date of invoice','doc date','inv date'],
  invoice:['invoice number','invoice no','bill number','bill no','document number','doc no','inv no','invoice #'],
  supplier:['trade name','supplier name','supplier','party name','vendor name','legal name'],
  gstin:['gstin of supplier','supplier gstin','gstin','gstin/uin','gstin of vendor'],
  value:['invoice value','total invoice value','gross invoice value','invoice amount','total value','gross amount']
};
function clean(v){return String(v??'').replace(/\s+/g,' ').trim()}
function key(v){return clean(v).toLowerCase().replace(/[._:#()]/g,'').replace(/\s+/g,' ')}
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
function toMatrix(file){
  return new Promise(async(resolve,reject)=>{try{const ext=file.name.split('.').pop().toLowerCase();if(ext==='csv'){resolve(parseCSV(await file.text()));return}if(!window.XLSX){reject(Error('Excel reader could not load. Connect to the internet, or save the 2B sheet as CSV and upload again.'));return}const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});if(!wb.SheetNames.length){reject(Error(`No worksheet found in ${file.name}.`));return}resolve(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:''}))}catch(e){reject(e)}})
}
async function parseFile(file,slot){
  const matrix=await toMatrix(file);
  const candidates=matrix.slice(0,45).map((r,i)=>({r,i})).filter(x=>x.r?.some(c=>/invoice|bill|document|inv\s*date/i.test(clean(c))));
  const headerRow=candidates.find(x=>findCol(x.r,'date')>=0)||candidates[0];
  if(!headerRow)throw Error(`Could not find a header row in ${file.name}. Make sure it contains an Invoice Date column.`);
  const headers=headerRow.r.map(clean),ci={date:findCol(headers,'date'),invoice:findCol(headers,'invoice'),supplier:findCol(headers,'supplier'),gstin:findCol(headers,'gstin'),value:findCol(headers,'value')};
  if(ci.date<0)throw Error(`No invoice date column found in ${file.name}. Please use a GSTR-2B sheet with an Invoice Date column.`);
  const list=[];
  for(const r of matrix.slice(headerRow.i+1)){if(!r||!r.some(v=>clean(v)))continue;const date=parseDate(r[ci.date]);if(!date)continue;list.push({source:slot,file:file.name,date,invoice:clean(r[ci.invoice])||'—',supplier:clean(r[ci.supplier])||'—',gstin:clean(r[ci.gstin])||'—',value:r[ci.value]??''})}
  return {name:file.name,list,size:file.size}
}
async function loadFiles(fileList,slot){
  const files=Array.from(fileList||[]);if(!files.length)return;
  const tooLarge=files.find(f=>f.size>25*1024*1024);if(tooLarge){showError(`${tooLarge.name} is larger than 25 MB. Each file must be under 25 MB.`);return}
  const zone=document.querySelector(`#file${slot}`).closest('.dropzone');zone.classList.add('loading');$('#runBtn').disabled=true;hideError();
  try{
    const parsed=[];
    for(let i=0;i<files.length;i++){const result=await parseFile(files[i],slot);parsed.push(result);$('#meta'+slot).textContent=`Reading ${i+1} of ${files.length}: ${files[i].name}`}
    const list=parsed.flatMap(f=>f.list);datasets[slot]={files:parsed,list};
    $('#name'+slot).textContent=`${parsed.length} file${parsed.length===1?'':'s'} selected`;
    $('#meta'+slot).textContent=`${parsed.length.toLocaleString()} files · ${list.length.toLocaleString()} dated invoice rows`;
    zone.classList.add('loaded');$('#runBtn').disabled=!(datasets.A.files.length&&datasets.B.files.length)
  }catch(e){showError(e.message||'Could not read the selected files.');$('#meta'+slot).textContent='Upload the files again after correcting the issue.'}
  finally{zone.classList.remove('loading')}
}
function showError(msg){const e=$('#error');e.textContent=msg;e.hidden=false}
function hideError(){$('#error').hidden=true}
document.querySelectorAll('input[type=file]').forEach(inp=>inp.addEventListener('change',e=>{const slot=e.target.id==='fileA'?'A':'B';loadFiles(e.target.files,slot);e.target.value=''}));
document.querySelectorAll('.dropzone').forEach(z=>{z.addEventListener('dragover',e=>{e.preventDefault();z.classList.add('drag')});z.addEventListener('dragleave',()=>z.classList.remove('drag'));z.addEventListener('drop',e=>{e.preventDefault();z.classList.remove('drag');if(e.dataTransfer.files.length)loadFiles(e.dataTransfer.files,z.querySelector('input').id==='fileA'?'A':'B')})});
$('#fyStart').addEventListener('input',()=>{$('#fyEnd').textContent=(Number($('#fyStart').value||0)+1).toString().slice(-2)});
function fyFor(d){return d.getMonth()>=3?d.getFullYear():d.getFullYear()-1}
$('#runBtn').addEventListener('click',()=>{const start=Number($('#fyStart').value),target=start+'–'+String(start+1).slice(-2);if(!Number.isInteger(start)||start<2000||start>2098){showError('Enter a valid FY start year, for example 2025.');return}const all=[...datasets.A.list,...datasets.B.list];rows=all.filter(r=>fyFor(r.date)!==start).map(r=>({...r,fy:fyFor(r.date)}));$('#targetLabel').textContent=target;$('#statFY').textContent=target;$('#countOutside').textContent=rows.length.toLocaleString();$('#countTotal').textContent=all.length.toLocaleString();$('#tabCount').textContent=rows.length.toLocaleString();$('#results').hidden=false;activeSource='all';document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.source==='all'));render();hideError();$('#results').scrollIntoView({behavior:'smooth',block:'start'})});
function fmtDate(d){return new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'}).format(d)}
function fmtValue(v){if(v===''||v===null)return '—';const n=Number(String(v).replace(/[₹,\s]/g,''));return Number.isFinite(n)?'₹ '+new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n):clean(v)}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function shortName(s){return s.length>24?s.slice(0,21)+'…':s}
function render(){const q=$('#search').value.toLowerCase().trim(),shown=rows.filter(r=>(activeSource==='all'||r.source===activeSource)&&[r.supplier,r.gstin,r.invoice,r.file].join(' ').toLowerCase().includes(q));$('#tbody').innerHTML=shown.map(r=>`<tr><td>${esc(r.supplier)}</td><td class="gst">${esc(r.gstin)}</td><td>${esc(r.invoice)}</td><td>${fmtDate(r.date)}</td><td>${fmtValue(r.value)}</td><td><span class="source-pill">${r.source==='A'?'First':'Second'} · ${esc(shortName(r.file))}</span></td><td><span class="fy-pill">FY ${r.fy}–${String(r.fy+1).slice(-2)}</span></td></tr>`).join('');$('#empty').hidden=shown.length>0;$('#showing').textContent=`Showing ${shown.length.toLocaleString()} of ${rows.length.toLocaleString()} flagged invoices`}
$('#search').addEventListener('input',render);document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>{activeSource=t.dataset.source;document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===t));render()}));
$('#exportBtn').addEventListener('click',()=>{const data=rows.filter(r=>activeSource==='all'||r.source===activeSource),head=['Supplier','Supplier GSTIN','Invoice Number','Invoice Date','Invoice Value','Source File','Invoice FY'];const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const csv=[head,...data.map(r=>[r.supplier,r.gstin,r.invoice,fmtDate(r.date),r.value,r.file,`FY ${r.fy}-${String(r.fy+1).slice(-2)}`])].map(r=>r.map(quote).join(',')).join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`2B_outside_FY_${$('#fyStart').value}.csv`;a.click();URL.revokeObjectURL(a.href)});
