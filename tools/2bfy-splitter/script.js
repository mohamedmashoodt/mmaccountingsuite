'use strict'

const $ = selector => document.querySelector(selector)
const {moneyFields, reconcile, fyFor, fyLabel, dateLabel, monthLabel} = Splitter
const moneyTitles = ['Document value','Taxable value','IGST','CGST','SGST/UTGST','Cess']
const moneyFormat = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2})
const amount = n => n == null ? '—' : moneyFormat.format(n / 100)
const num = n => n.toLocaleString('en-IN')
const esc = v => String(v ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const files = new Map()
const zone = $('.dropzone')
const today = new Date()
const currentFY = today.getFullYear() - (today.getMonth() < 3 ? 1 : 0)
const startFY = () => Number($('#fyStart').value)
const isUnavailable = r => /^(no|n|ineligible|not available|not eligible)$/i.test(r.itc)
const isReverse = r => /^(yes|y|true)$/i.test(r.rcm)
const batchId = file => JSON.stringify([file.name,file.size])
const recipient = name => name.match(/(?:^|_)(\d{2}[A-Z0-9]{13})(?=_|\.|$)/i)?.[1].toUpperCase()
const reasons = {
  no:isUnavailable, rcm:isReverse, credit:r=>r.kind==='Credit note', debit:r=>r.kind==='Debit note',
  amended:r=>r.isAmendment, unknown:r=>!r.month
}
const pageSize = 100
let report = reconcile([]), loading=false, shown=[], cap=pageSize, scoped=[]
let worker = null
for (let y = currentFY+1; y >= 2017; y--) {
  $('#fyStart').add(new Option('FY '+fyLabel(y),y,false,y===currentFY))
}

// Local files may be opened directly in browsers that disallow file:// workers.
function readOne(file) {
  if (!window.XLSX) throw Error('The local Excel reader is missing. Restore xlsx.full.min.js.')
  if (location.protocol==='file:' || !window.Worker) return Splitter.parseFile(file)
  if (!worker) {
    try { worker = new Worker('worker.js') }
    catch { return Splitter.parseFile(file) }
  }
  return new Promise((resolve,reject) => {
    worker.onmessage = ({data}) => data.error ? reject(Error(data.error)) : resolve(data.result)
    worker.onerror = e => {
      e.preventDefault()
      worker.terminate()
      worker=null
      Splitter.parseFile(file).then(resolve,reject)
    }
    worker.postMessage(file)
  })
}

function displayErrors(errors) {
  $('#error').textContent = errors.join('\n')
  $('#error').hidden = !errors.length
}
async function loadFiles(selection) {
  if (loading || !selection.length) return
  const errors = []
  loading = true
  displayErrors([])
  $('#results').hidden = true
  $('#runBtn').disabled = $('#fileA').disabled = $('#clear').disabled = true
  $('#fileList').inert = true
  zone.classList.add('loading')
  $('#nameA').textContent = 'Reading statements…'
  try {
    for (const [i,file] of selection.entries()) {
      $('#metaA').textContent = 'Reading '+(i+1)+' of '+selection.length+' · '+file.name
      const id = batchId(file)
      try {
        if (files.has(id)) throw Error('Already added. Skipped duplicate file.')
        if (!/\.(xlsx?|csv)$/i.test(file.name) || file.name.startsWith('~$')) throw Error('Choose an XLSX, XLS or CSV statement.')
        if (file.size>25*1024*1024) throw Error('Over the 25 MB file limit.')
        const gstin = recipient(file.name)
        if (gstin && [...files.values()].some(f=>recipient(f.name) && recipient(f.name)!==gstin))
          throw Error('Different recipient GSTIN. Start a separate review.')
        await new Promise(resolve => setTimeout(resolve,0))
        files.set(id,await readOne(file))
      } catch (err) { errors.push(file.name+' — '+err.message) }
    }
  } finally {
    worker?.terminate()
    worker=null
    loading=false
    $('#fileList').inert = false
    $('#fileA').disabled = $('#clear').disabled = false
    zone.classList.remove('loading')
    displayErrors(errors)
    rebuild()
  }
}
$('#fileA').addEventListener('change',e => {
  const selection = Array.from(e.target.files)
  e.target.value = ''
  loadFiles(selection)
})
zone.addEventListener('dragover',e=>{ e.preventDefault(); zone.classList.add('drag') })
zone.addEventListener('dragleave',()=>zone.classList.remove('drag'))
zone.addEventListener('drop',e=>{
  e.preventDefault()
  zone.classList.remove('drag')
  loadFiles(Array.from(e.dataTransfer.files))
})
$('#clear').onclick = () => { files.clear(); displayErrors([]); rebuild() }

function rebuild() {
  $('#results').hidden=true
  shown=[]
  scoped=[]
  const list = [...files.values()]
  report = reconcile(list)
  $('#batch').hidden = !files.size
  $('#runBtn').disabled = !report.rows.length
  $('#nameA').textContent = files.size ? 'Add more 2B files' : 'Choose 2B files'
  $('#metaA').textContent = 'XLSX, XLS or CSV · 25 MB per file'
  zone.classList.toggle('loaded',!!files.size)
  $('#fileCount').textContent = files.size+' file'+(files.size===1?'':'s')+' · '+num(report.rows.length)+' documents'
  $('#fileList').replaceChildren()
  const notes = []
  const ignored = new Set()
  for (const f of list) {
    const li=document.createElement('li')
    const label=document.createElement('span')
    label.textContent=f.name+' · '+num(f.rows.length)+' source rows'
    const month=document.createElement('input')
    month.type='month'
    month.value=f.month
    month.setAttribute('aria-label','2B statement month for '+f.name)
    month.title='Correct the statement month if needed'
    month.onchange=()=>{ f.month=month.value; rebuild() }
    const remove=document.createElement('button')
    remove.type='button'
    remove.textContent='Remove'
    remove.setAttribute('aria-label','Remove '+f.name)
    remove.onclick=()=>{files.delete(batchId(f)); displayErrors([]); rebuild()}
    li.append(label,month,remove)
    $('#fileList').append(li)
    for (const note of f.warnings) notes.push(f.name+' — '+note)
    f.ignored.forEach(s=>ignored.add(s))
  }
  const scope = $('#sheetScope')
  const prior = scope.value
  const available = [...new Set(report.rows.map(r=>r.sheet))].sort()
  scope.replaceChildren(new Option('All detail sheets',''))
  available.forEach(name=>scope.add(new Option(name,name)))
  if (available.includes(prior)) scope.value=prior
  const {repeated,superseded,unresolved} = report
  const conflicts = repeated.filter(r=>r.status.startsWith('Conflicting')).length
  const unknownNotes = report.rows.filter(r=>r.kind==='Unknown note').length
  const summary = [repeated.length+' duplicates excluded',superseded.length+' originals replaced']
  if (conflicts) summary.push(conflicts+' amount conflicts')
  if (unresolved.length) summary.push(unresolved.length+' unlinked or incomplete IDs')
  if (unknownNotes) summary.push(unknownNotes+' untyped notes')
  if (notes.length) summary.push(notes.length+' file warnings')
  $('#logTitle').textContent = summary.join(' · ')
  if (ignored.size) notes.push('Sheets excluded from totals — '+[...ignored].join(', '))
  for (const r of [...repeated,...superseded,...unresolved]) notes.push([r.file+' row '+r.line,r.invoice,r.status].join(' · '))
  $('#log').hidden = !notes.length && !unknownNotes
  $('#messages').replaceChildren(...notes.slice(0,200).map(n=>{
    const li=document.createElement('li')
    li.textContent=n
    return li
  }))
  if (notes.length>200) $('#messages').append('Showing the first 200 entries. See the workbook for excluded documents.')
  coverage()
}
function coverage() {
  const y = startFY()
  $('#fyHelp').textContent='FY '+fyLabel(y)+' (1 Apr '+y+' to 31 Mar '+(y+1)+') · Based on the bill or note date.'
  const months = Array.from({length:12},(_,i)=> (i<9?y:y+1)+'-'+String((i+3)%12+1).padStart(2,'0'))
  const provided = [...files.values()].map(f=>f.month)
  const missing = months.filter(m=>!provided.includes(m))
  const outside = provided.filter(m=>m && !months.includes(m))
  const unknown = provided.filter(m=>!m).length
  const repeated = new Set(provided.filter((m,i)=>m && provided.indexOf(m)!==i))
  const notes = [(12-missing.length)+'/12 statement months']
  if (missing.length) notes.push('Missing '+missing.map(monthLabel).join(', '))
  if (unknown) notes.push(unknown+' unknown. Set the month beside each file.')
  if (outside.length) notes.push(outside.length+' outside the selected FY, included in review')
  if (repeated.size) notes.push('Multiple files for '+[...repeated].map(monthLabel).join(', '))
  $('#coverage').classList.toggle('warning',notes.length>1)
  $('#coverage').textContent=notes.join(' · ')
}
coverage()
for (const id of ['#fyStart','#sheetScope','#fyMode']) $(id).onchange=()=>{
  coverage()
  if (!$('#results').hidden) runReview(false)
}
function runReview(scroll) {
  const year=startFY(), inside=$('#fyMode').value==='inside', sheet=$('#sheetScope').value
  const all=report.rows.filter(r=>!sheet || r.sheet===sheet)
  scoped=all.filter(r=>(r.fy===year)===inside)
  $('#results-title').textContent='Documents '+(inside?'within':'outside')+' FY '+fyLabel(year)
  $('#scopeLabel').textContent=(sheet||'All detail sheets')+' · '+num(all.length)+' reviewed · '+num(scoped.length)+' match the FY filter'
  $('#results').dataset.export='2B_'+(inside?'within':'outside')+'_FY_'+year+'.xlsx'
  $('#results').hidden=false
  $('#search').value=$('#itcFilter').value=''
  $('#riskOnly').checked=false
  refresh()
  if (scroll) $('#results').scrollIntoView({block:'start'})
}
$('#runBtn').onclick=()=>runReview(true)

function signed(r,field) {
  const n=r[field]
  return n!==null && $('#net').checked && r.kind==='Credit note' ? -Math.abs(n) : n
}
function totalsBy(field) {
  const groups=new Map()
  const grand={name:'Total',count:0,values:moneyFields.map(()=>null)}
  for (const r of shown) {
    const k=r[field] || 'No GSTIN'
    if (!groups.has(k)) groups.set(k,{name:k,supplier:field==='gstin' && r.gstin ? r.supplier : '',count:0,values:moneyFields.map(()=>null)})
    for (const g of [groups.get(k),grand]) {
      g.count++
      moneyFields.forEach((f,j)=>{
        const n=signed(r,f)
        if (n!==null) g.values[j]=(g.values[j]??0)+n
      })
    }
  }
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)).concat(grand)
}
function drawSummary(field,title,host) {
  const header = [title,'Count',...moneyTitles].map((h,i)=>'<th class="'+(i?'amount':'')+'">'+h+'</th>').join('')
  const body=totalsBy(field).map(g=>'<tr><td>'+esc(g.name)+(g.supplier?'<small>'+esc(g.supplier)+'</small>':'')+'</td><td class="amount">'+num(g.count)+'</td>'+
    g.values.map(v=>'<td class="amount">'+amount(v)+'</td>').join('')+'</tr>').join('')
  $(host).innerHTML='<table><thead><tr>'+header+'</tr></thead><tbody>'+body+'</tbody></table>'
}
function billRow(r) {
  const details = [...moneyFields.slice(1).map((field,i)=>[moneyTitles[i+1],amount(signed(r,field))]),
    ['Reported value',amount(r.value)],['Document FY',fyLabel(r.fy)],['Type',r.type],['Place of supply',r.pos],
    ['ITC reason',r.reason],['Filing period',r.filingPeriod],['Filing date',r.filingDate],
    ['Original number',r.oldNo],['Original date',dateLabel(r.oldDate)],['File',r.file],['Row',r.line]]
  const fields=details.filter(([,v])=>v).map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+esc(v)+'</dd></div>').join('')
  return '<tr><td><strong class="bill-number">'+esc(r.invoice||'—')+'</strong><small>'+dateLabel(r.date)+' · '+r.kind+'</small>'+
    (r.status?'<small class="flag">'+esc(r.status)+'</small>':'')+
    '<details class="bill-detail"><summary>Details</summary><dl>'+fields+'</dl></details></td>'+
    '<td><strong>'+esc(r.supplier||'—')+'</strong><small class="gst">'+esc(r.gstin||r.port)+'</small></td>'+
    '<td>'+monthLabel(r.month)+'<small>'+esc(r.sheet)+'</small></td>'+
    '<td><span class="'+(r.risk?'flag':'')+'">'+r.label+'</span><small>'+r.limit+'</small></td>'+
    '<td><span class="'+(isUnavailable(r)?'flag':'')+'">'+esc(r.itc||'—')+'</span><small>'+esc(r.reason)+'</small>'+
    '<small class="'+(isReverse(r)?'flag':'')+'">RCM '+esc(r.rcm||'—')+'</small></td>'+
    '<td class="amount"><strong>'+amount(signed(r,'value'))+'</strong></td></tr>'
}
function drawBills(append=false) {
  const from=append ? cap-pageSize : 0
  if (!append) { $('#tbody').replaceChildren(); $('.bill-list .table-wrap').scrollTop=0 }
  $('#tbody').insertAdjacentHTML('beforeend',shown.slice(from,cap).map(billRow).join(''))
  $('#more').hidden=cap>=shown.length
  $('#empty').hidden=!!shown.length
  $('#empty').textContent=scoped.length ? 'No documents match these filters.' : 'No documents match this FY and worksheet.'
  $('#showing').textContent='Showing '+num(Math.min(cap,shown.length))+' of '+num(shown.length)+' filtered documents'
}
function refresh() {
  const query=$('#search').value.trim().toLowerCase()
  const filter=reasons[$('#itcFilter').value]
  shown=scoped.filter(r=>(!filter||filter(r)) && (!$('#riskOnly').checked || r.risk) &&
    (!query || [r.invoice,r.gstin,r.file,r.sheet,r.supplier,r.type,r.reason,r.pos,r.oldNo].join(' ').toLowerCase().includes(query)))
  $('#countOutside').textContent=num(shown.length)
  $('#riskCount').textContent=num(shown.filter(r=>r.risk).length)
  $('#unavailable').textContent=num(shown.filter(isUnavailable).length)
  $('#reverseCount').textContent=num(shown.filter(isReverse).length)
  $('#exportBtn').disabled=!shown.length
  $('#taxSummary').hidden=$('#supplierSummary').hidden=!shown.length
  $('#basis').textContent=($('#net').checked ? 'Credit notes count as negative once. ' : 'Amounts use the signs in the source files. ')+
    'Totals and export follow all filters, including search. Unavailable ITC, reverse charge and unlinked amendments remain in document totals. These totals do not establish claimable ITC.'
  cap=pageSize
  drawBills()
  if ($('#taxSummary').open) drawSummary('sheet','Sheet','#sheetTotals')
  if ($('#supplierSummary').open) drawSummary('gstin','Supplier GSTIN','#supplierTotals')
}
$('#more').onclick=()=>{ cap+=pageSize; drawBills(true) }
$('#search').oninput=refresh
for (const id of ['#riskOnly','#itcFilter','#net']) $(id).onchange=refresh
$('#taxSummary').ontoggle=()=>{ if ($('#taxSummary').open) drawSummary('sheet','Sheet','#sheetTotals') }
$('#supplierSummary').ontoggle=()=>{ if ($('#supplierSummary').open) drawSummary('gstin','Supplier GSTIN','#supplierTotals') }

function exportWorkbook() {
  const book=XLSX.utils.book_new()
  function addSheet(name,headers,data,widths) {
    // SheetJS writes primitive strings as text, including leading zeros and formula-like names.
    const ws=XLSX.utils.aoa_to_sheet([headers,...data])
    ws['!cols']=headers.map((h,i)=>({wch:widths[i]||Math.max(16,h.length+2)}))
    if (data.length) ws['!autofilter']={ref:ws['!ref']}
    for (const [i,h] of headers.entries()) {
      if (!moneyTitles.includes(h) && h!=='Reported value') continue
      for (let j=1;j<=data.length;j++) {
        const cell=ws[XLSX.utils.encode_cell({c:i,r:j})]
        if (cell?.t==='n') cell.z='#,##0.00;[Red](#,##0.00);0.00'
      }
    }
    XLSX.utils.book_append_sheet(book,ws,name)
  }
  const rupees=n=>n===null?null:n/100
  const headers=['Supplier','Supplier GSTIN','Document number','Document date','Document FY','Kind','Document type',
    ...moneyTitles,'Statement month','ITC time limit','Review date / provision','ITC availability','Reason','Reverse charge',
    'Place of supply','Supplier filing period','Supplier filing date','Source file','Source sheet','Row','Review',
    'Original number','Original date','Reported value','Port code']
  addSheet('Documents',headers,shown.map(r=>[r.supplier,r.gstin,String(r.invoice),r.date,fyLabel(r.fy),r.kind,r.type,
    ...moneyFields.map(f=>rupees(signed(r,f))),monthLabel(r.month),r.label,r.limit,r.itc,r.reason,r.rcm,r.pos,
    r.filingPeriod,r.filingDate,r.file,r.sheet,r.line,r.status||'',r.oldNo,r.oldDate,rupees(r.value),r.port]),
    {0:36,1:20,2:25,14:26,17:40,22:52,25:55,26:24})
  for (const [key,title] of [['sheet','Sheet'],['gstin','Supplier GSTIN']]) {
    addSheet('By '+title,[title,'Supplier','Count',...moneyTitles],
      totalsBy(key).map(g=>[g.name,g.supplier||'',g.count,...g.values.map(rupees)]),{0:23,1:38})
  }
  addSheet('Review notes',['Setting','Details'],[
    ['Document filter',$('#results-title').textContent],['Worksheet',$('#sheetScope').value||'All detail sheets'],
    ['Search',$('#search').value],['Filter',$('#itcFilter').selectedOptions[0].text],['At risk only',$('#riskOnly').checked?'Yes':'No'],
    ['Months in batch',$('#coverage').textContent],['Whole batch',$('#logTitle').textContent],
    ['Amounts',$('#basis').textContent],['Time limit',$('.notice p').textContent],['Relief',$('.notice p:nth-of-type(2)').textContent],
    ['Batch warnings',$('#error').textContent],...[...files.values()].map(f=>[f.name,[monthLabel(f.month),...f.warnings,'Ignored sheets '+f.ignored.join(', ')].join(' · ')])
  ],{0:52,1:110})
  // Only references are shown here. No excluded amounts can enter the document sums.
  const audit=[...report.repeated,...report.superseded]
  if (audit.length) addSheet('Excluded in whole batch',['File','Sheet','Row','Document number','Document date','Exclusion'],
    audit.map(r=>[r.file,r.sheet,r.line,r.invoice,r.date,r.status]),{0:52,3:24,5:75})
  XLSX.writeFile(book,$('#results').dataset.export,{compression:true})
}
$('#exportBtn').onclick=()=>{
  try { exportWorkbook() }
  catch (error) { displayErrors(['Excel export failed. '+error.message]); $('#error').scrollIntoView() }
}

