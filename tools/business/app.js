'use strict'
const $=id=>document.getElementById(id)
const {trim,upper,html:h,check,units,tax,gstin,sum}=MM
const rupee=n=>'₹'+(n/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})
const asLabel=(k)=>({gross:'Value before discount',saving:'Discount',taxable:'Taxable value',cgst:'CGST',sgst:'SGST / UTGST',igst:'IGST',gst:'GST',total:'Total'})[k]
const parts=['gross','saving','taxable','cgst','sgst','igst','gst','total']
const row=(items,tag='td')=>'<tr>'+items.map(x=>`<${tag}>${h(x)}</${tag}>`).join('')+'</tr>'
function table(headers,rows,footer) {
  return `<div class="scroll"><table><thead>${row(headers,'th')}</thead><tbody>${rows.map(r=>row(r)).join('')}</tbody>${footer?'<tfoot>'+row(footer)+'</tfoot>':''}</table></div>`
}
function stats(list){
  return '<div class="stats">'+list.map(([key,v])=>`<div class="stat">${h(key)}<strong>${h(v)}</strong></div>`).join('')+'</div>'
}
function message(id,text='',error=false) {
  $(id).className=text?(error?'error':'hint'):''
  $(id).textContent=text
}
function excel(name,sheets) {
  const wb=XLSX.utils.book_new()
  for (const [title,rows] of Object.entries(sheets)) {
    const sheet=XLSX.utils.aoa_to_sheet(rows)
    sheet['!cols']=rows[0].map((v,i)=>({wch:Math.min(72,Math.max(15,...rows.slice(0,90).map(r=>String(r[i]??'').length+3)))}))
    sheet['!autofilter']={ref:sheet['!ref']}
    XLSX.utils.book_append_sheet(wb,sheet,title)
  }
  XLSX.writeFile(wb,name+'.xlsx',{compression:true})
}
async function readBook(file){
  const csv=/\.csv$/i.test(file.name)
  check(/\.(xlsx|xls|csv)$/i.test(file.name),'Select an Excel or CSV file.')
  const book=XLSX.read(csv?await file.text():await file.arrayBuffer(),{type:csv?'string':'array',raw:true,cellDates:false,cellFormula:false,cellHTML:false})
  check(book.SheetNames.length,'No sheets found.')
  return book
}
function values(ws) {
  if (!ws?.['!ref']) return []
  const bounds=XLSX.utils.decode_range(ws['!ref'])
  check((bounds.e.r-bounds.s.r+1)*(bounds.e.c-bounds.s.c+1)<=5000000,'Reduce the used range of this sheet before loading.')
  return XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:'',blankrows:true})
}
function identifier(ws,ri,ci,value) {
  if(typeof value!=='number') return trim(value)
  const start=XLSX.utils.decode_range(ws['!ref']).s
  const display=ws[XLSX.utils.encode_cell({r:ri+start.r,c:ci+start.c})]?.w
  return /^0\d+$/.test(display)?display:trim(value)
}
const key=v=>trim(v).toLowerCase().replace(/[^a-z0-9]+/g,'')
const screens={
  tally:['Tally import','Excel to Tally XML','Map your columns, check both sides of each voucher and export accounting entries.'],
  invoice:['Billing','GST invoice generator','Prepare an itemised invoice with discounts, tax totals and a printable copy.'],
  gst:['GST','GST calculator','Add GST or work back from the final price. Compare multiple calculations in one worksheet.'],
  codes:['GST directory','HSN & SAC finder','Search goods and services by code or description, then add the result to an invoice.'],
  gstin:['Supplier review','GSTIN checker','Check one or many numbers, spot duplicates and match suppliers against your own records.']
}
function route() {
  const page=Object.hasOwn(screens,location.hash.slice(1))?location.hash.slice(1):'tally'
  for (const id of Object.keys(screens)) $(id).hidden=id!==page
  for (const a of $('tabs').children) {
    if (a.hash==='#'+page) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  const [category,title,description]=screens[page]
  $('category').textContent=category
  document.title=title+' | MM Accounting Suite'
  $('title').textContent=title
  $('lede').textContent=description
  if(page==='codes') initCodes()
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',route)
window.addEventListener('DOMContentLoaded',route)

// Calculator. The worksheet stays in memory and never syncs to a server.
const saved=[]
let current
const calcKeys=['amount','rate','quantity','discount','basis','calcSplit']
function calculate(){
  current=null
  $('breakdown').className=''
  try {
    if(!trim($('amount').value)) $('breakdown').innerHTML='<p class="empty">Enter an amount to see taxable value and tax.</p>'
    else {
      const input=Object.fromEntries(calcKeys.map(k=>[k,trim($(k).value)]))
      const details=tax(input.amount,input.rate,input.basis==='included',input.calcSplit==='inter',input.discount,input.quantity)
      current={input,...details}
      $('breakdown').innerHTML='<dl>'+parts.map(k=>`<div><dt>${asLabel(k)}</dt><dd>${rupee(details[k])}</dd></div>`).join('')+'</dl>'
    }
  } catch(e){$('breakdown').innerHTML='<p class="error">'+h(e.message)+'</p>'}
  $('keep').disabled=$('sendItem').disabled=!current
}
$('rates').innerHTML=[0,3,5,12,18,28,40].map(r=>`<button data-rate="${r}">${r}%</button>`).join('')
$('rates').onclick=e=>{if(e.target.dataset.rate!=null){$('rate').value=e.target.dataset.rate;calculate()}}
$('calcForm').oninput=calculate
const worksheetHead=['Rate','Basis','Taxable','CGST','SGST / UTGST','IGST','Total']
const metrics=['taxable','cgst','sgst','igst','total']
function showWorksheet(){
  $('calcExport').disabled=!saved.length
  const node=$('sheetRows')
  if(!saved.length){node.innerHTML='<p class="hint">Add calculations here to compare amounts or download them together.</p>';return}
  const rows=saved.map((x,i)=>row([x.input.rate+'%',x.input.basis==='included'?'Incl.':'Excl.',...metrics.map(k=>rupee(x[k]))]).replace('</tr>',`<td><button data-remove="${i}">Remove</button></td></tr>`))
  node.innerHTML=`<div class="scroll"><table><thead>${row([...worksheetHead,''],'th')}</thead><tbody>${rows.join('')}</tbody><tfoot>${row(['Total','',...metrics.map(k=>rupee(sum(saved,k))),''])}</tfoot></table></div>`
}
$('keep').onclick=()=>{if(current){saved.push(current);showWorksheet()}}
$('sheetRows').onclick=e=>{if(e.target.dataset.remove!=null){saved.splice(+e.target.dataset.remove,1);showWorksheet()}}
$('calcExport').onclick=()=>excel('GST-worksheet',{Calculations:[['Amount','Quantity','Discount %','Rate %','Price basis',...parts.map(asLabel)],...saved.map(x=>[units(x.input.amount)/100,Number(x.input.quantity),Number(x.input.discount),Number(x.input.rate),x.input.basis==='included'?'Inclusive':'Exclusive',...parts.map(k=>x[k]/100)])]})
$('sendItem').onclick=()=>{if(current) addToInvoice(current.input)}
calculate()
showWorksheet()

// Supplier matching works with 2B extracts or a two-column GSTIN/name list.
let names=new Map(), idRows=[]
const idHeader=['GSTIN','State / UT','PAN','Name from file','Format check','Occurrences']
function inspectIds(){
  const counts=new Map()
  for(const id of upper($('ids').value).split(/[\s,;|]+/).filter(Boolean)) counts.set(id,(counts.get(id)||0)+1)
  idRows=[...counts].map(([raw,n])=>{
    const {id,state,pan,issue}=gstin(raw)
    return [id,state,pan,[...(names.get(id)||[])].join(' / '), issue||'Format OK',n]
  })
  const invalid=idRows.filter(r=>r[4]!=='Format OK').length
  $('idCount').textContent='Results'
  $('idExport').disabled=!idRows.length
  $('idRows').innerHTML=!idRows.length?'<p class="hint">No GSTINs entered yet.</p>':
    stats([['Unique',idRows.length],['Format OK',idRows.length-invalid],['Check',invalid],['Repeated IDs',idRows.filter(r=>r[5]>1).length]])+
    table(idHeader,idRows.slice(0,500))+(idRows.length>500?'<p>First 500 shown. Export for all rows.</p>':'')
}
$('checkIds').onclick=inspectIds
$('ids').oninput=inspectIds
$('idExport').onclick=()=>excel('GSTIN-review',{Review:[idHeader,...idRows]})
$('clearIds').onclick=()=>{names.clear();$('ids').value='';message('loadNames');inspectIds()}
$('namesFile').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try {
    const wb=await readBook(file),supplierList=new Map()
    for(const name of wb.SheetNames){
      const matrix=values(wb.Sheets[name])
      for(let i=0;i<Math.min(matrix.length,50);i++){
        const head=matrix[i].map(key)
        const a=head.findIndex(v=>/^(gstin|gstinofsupplier|suppliergstin|gstinuin|gstno|gstnumber)$/.test(v))
        const b=head.findIndex(v=>/^(tradelegalname|tradename|legalname|name|partyname|suppliername|ledgername|businessname)$/.test(v))
        if(a<0)continue
        for(const r of matrix.slice(i+1)){
          const id=upper(r[a])
          if(!id||key(id)===head[a]||/^total/i.test(id))continue
          if(!supplierList.has(id))supplierList.set(id,new Set())
          if(trim(r[b]))supplierList.get(id).add(trim(r[b]))
        }
        break
      }
    }
    check(supplierList.size,'No GSTIN column found. Use a GSTIN header.')
    names=supplierList
    if(!trim($('ids').value)) $('ids').value=[...names.keys()].join('\n')
    message('loadNames',file.name+' · '+names.size+' distinct IDs loaded')
    inspectIds()
  }catch(err){message('loadNames',err.message,true)}
}
inspectIds()

// The national directory is loaded only on the search screen.
let codes=[],pageIndex=0,matches=[],bundled=null,loadingCodes=false
const codeHeader=['Code','Description','Type']
function initCodes(){
  if(codes.length||loadingCodes)return
  loadingCodes=true
  message('directoryInfo','Opening directory…')
  const script=document.createElement('script')
  script.onload=()=>{
    bundled=directory
    if(!codes.length)useCodes(directory,'GST Portal · 8 Dec 2026')
    loadingCodes=false
  }
  script.onerror=()=>{loadingCodes=false;message('directoryInfo','Directory unavailable. Load the GST Portal workbook below.',true)}
  script.src='codes.js'
  document.head.append(script)
}
function useCodes(items,source) {
  codes=items.map(([number,description,kind])=>[number,description,kind,(number+' '+description).toLowerCase()])
  message('directoryInfo',source+' · '+codes.length.toLocaleString('en-IN')+' entries')
  filterCodes()
}
function filterCodes() {
  const tokens=trim($('query').value).toLowerCase().split(/\s+/)
  const kind=$('class').value, len=Number($('length').value)
  matches=codes.filter(([n,,k,s])=>(!kind||kind===k)&&(!len||n.length===len)&&tokens.every(word=>/^\d+$/.test(word)?n.startsWith(word):s.includes(word)))
  pageIndex=0
  showCodes()
}
function showCodes() {
  const rows=matches.slice(pageIndex*30,pageIndex*30+30)
  $('codeCount').textContent=matches.length.toLocaleString('en-IN')+(matches.length===1?' match':' matches')
  $('pages').textContent=matches.length?'Page '+(pageIndex+1)+' of '+Math.ceil(matches.length/30):''
  $('codeExport').disabled=!rows.length
  $('back').disabled=!pageIndex
  $('forward').disabled=(pageIndex+1)*30>=matches.length
  $('codeRows').innerHTML=rows.length?`<div class="scroll"><table><thead>${row(['Code','Type','Description','Use code'],'th')}</thead><tbody>${rows.map(([code,description,kind],i)=>`<tr><td><b>${h(code)}</b></td><td>${kind}</td><td>${h(description.replaceAll('~',' › '))}</td><td><button data-invoice="${i+pageIndex*30}">+ Invoice</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">Try another keyword or remove a filter.</p>'
}
$('codeRows').onclick=e=>{
  if(e.target.dataset.invoice!=null){
    const [code,desc]=matches[+e.target.dataset.invoice]
    addToInvoice({code,desc:desc.split('~').pop().trim()})
  }
}
$('codeExport').onclick=()=>excel('HSN-SAC',{Matches:[codeHeader,...matches.map(r=>r.slice(0,3))]})
for (const id of ['query','class','length']) $(id).oninput=filterCodes
$('back').onclick=()=>{pageIndex--;showCodes()}
$('forward').onclick=()=>{pageIndex++;showCodes()}
$('restoreCodes').onclick=()=>{if(bundled)useCodes(bundled,'GST Portal · 8 Dec 2026');else initCodes();message('catalogMsg')}
$('catalog').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    const book=await readBook(file), list=[]
    for(const kind of ['HSN','SAC']){
      const sheet=book.Sheets[kind+'_MSTR']
      check(sheet,'Use the original GST Portal file with HSN_MSTR and SAC_MSTR sheets.')
      for (const [value,desc] of values(sheet).slice(1)){
        let code=trim(value).replace(/\s/g,'')
        if(!code&&!desc)continue
        check(/^\d{1,8}$/.test(code)&&trim(desc),'Check the '+kind+' data in this workbook.')
        if(code.length%2)code='0'+code
        list.push([code,trim(desc),kind])
      }
    }
    check(list.length,'No entries found.')
    useCodes(list,file.name)
    message('catalogMsg','Using this file until you close or reload this page.')
  } catch(err){message('catalogMsg',err.message,true)}
}
