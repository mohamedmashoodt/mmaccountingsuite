'use strict'
const invFields=['invNo','invDate','pos','invSplit','fromName','fromId','fromAddress','toName','toId','toAddress','shipping','terms']
const itemFields=['desc','code','quantity','unit','amount','basis','discount','rate']
const itemDefaults={desc:'',code:'',quantity:'1',unit:'Nos',amount:'',basis:'add',discount:'0',rate:'18'}
const invoiceBody=$('items')
let invoiceData=null
const now=new Date()
$('invDate').value=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10)
$('states').innerHTML=MM.states.map((state,i)=>`<option value="${String(i).padStart(2,'0')} ${h(state)}"></option>`).join('')
function invoiceInputs() {
  const fields=Object.fromEntries(invFields.map(k=>[k,trim($(k).value)]))
  const lines=Array.from(invoiceBody.children,node=>Object.fromEntries(itemFields.map(k=>[k,trim(node.querySelector('[data-item="'+k+'"]').value)])))
  return {fields,lines}
}
function appendItem(input={}){
  const item={...itemDefaults,...input}
  const container=document.createElement('div')
  container.className='line'
  const titles=['Description','HSN / SAC','Qty','Unit','Unit price (₹)','Price basis','Discount %','GST %']
  container.innerHTML=itemFields.map((k,i)=>{
    const field=k==='basis'?'<select data-item="basis"><option value="add">Excl. GST</option><option value="included">Incl. GST</option></select>':
      `<input data-item="${k}" value="${h(item[k])}" ${i===2||i===4||i>5?'inputmode="decimal"':''}>`
    return `<label>${titles[i]}${field}</label>`
  }).join('')+'<button aria-label="Remove item" title="Remove item">×</button>'
  container.querySelector('select').value=item.basis
  container.querySelector('button').onclick=()=>{
    container.remove()
    if(!invoiceBody.children.length)appendItem()
    preview()
  }
  invoiceBody.append(container)
}
function addToInvoice(input) {
  const {lines}=invoiceInputs()
  const last=lines.at(-1)
  const available=(!input.amount||!last.amount)&&(!input.code||!last.code)
  if(input.calcSplit && lines.some(i=>i.amount) && (input.calcSplit==='inter')!==($('invSplit').value==='inter')){
    message('breakdown','Tax split differs from the current invoice. Match the tax split or start a separate invoice.',true)
    $('sendItem').disabled=true
    return
  }
  if(available){
    invoiceBody.lastElementChild.remove()
    appendItem({...last,...input,desc:last.desc||input.desc||''})
  } else appendItem(input)
  if(input.calcSplit && !lines.some(i=>i.amount)) $('invSplit').value=input.calcSplit
  location.hash='invoice'
  preview()
  message('draftMsg','Item added. Review its description, price, unit and tax settings.')
}
function preview(){
  invoiceData=null
  $('invoiceExcel').disabled=$('print').disabled=true
  const {fields:f,lines}=invoiceInputs()
  const inter=f.invSplit==='inter', local=f.invSplit==='ut'?'UTGST':'SGST'
  const issues=[]
  if(!/^[a-zA-Z0-9/-]{1,16}$/.test(f.invNo))issues.push('Use a 1–16 character invoice number with letters, numbers, / or -.')
  if(!f.invDate||!f.pos)issues.push('Enter the date and place of supply.')
  if(!f.fromName||!f.toName||!f.fromAddress||!f.toAddress)issues.push('Complete both names and addresses.')
  if(gstin(f.fromId).issue || (f.toId&&gstin(f.toId).issue))issues.push('Check the GSTINs. This form accepts standard PAN-based GSTINs.')
  const valid=[]
  const detail=lines.map((i,n)=>{
    let a
    try {
      check(i.desc && /^(?:\d{4}|\d{6}|\d{8})$/.test(i.code) && i.unit,'Enter the description, a 4, 6 or 8 digit code and unit.')
      a=tax(i.amount,i.rate,i.basis==='included',inter,i.discount,i.quantity)
      valid.push(a)
    }catch(err){issues.push('Item '+(n+1)+' · '+err.message)}
    return [n+1,i.desc,i.code,i.quantity+' '+i.unit,i.amount+(i.basis==='included'?' incl.':''),i.discount+'%',a?rupee(a.taxable):'—',i.rate+'%',...(inter?[a?rupee(a.igst):'—']:[a?rupee(a.cgst):'—',a?rupee(a.sgst):'—']),a?rupee(a.total):'—']
  })
  const headers=['#','Item','HSN / SAC','Qty','Unit price','Disc.','Taxable','GST rate',...(inter?['IGST']:['CGST',local]),'Total']
  const party=(label,name,address,id)=>`<div><small>${label}</small><strong>${h(name||'—')}</strong><p>${h(address)}</p><p>${id?'GSTIN '+h(upper(id)):'Unregistered'}</p></div>`
  const info=`<div class="file-head"><h2>${issues.length?'Draft invoice':'Tax invoice'}</h2><b>${h(f.invNo)} &nbsp; ${h(f.invDate)}</b></div>
  <div class="duo">${party('Supplier',f.fromName,f.fromAddress,f.fromId)}${party('Bill to',f.toName,f.toAddress,f.toId)}</div>
  <p>Place of supply · ${h(f.pos)} &nbsp; Reverse charge · No</p>${f.shipping?'<p>Delivery · '+h(f.shipping)+'</p>':''}`
  let totals=''
  if(valid.length===lines.length){
    try{
      const s=Object.fromEntries(parts.map(k=>[k,sum(valid,k)]))
      totals=`<dl>${['taxable',...(inter?['igst']:['cgst','sgst']),'total'].map(k=>`<div><dt>${k==='sgst'?local:asLabel(k)}</dt><dd>${rupee(s[k])}</dd></div>`).join('')}</dl>`
      if(!issues.length){
        invoiceData={f,lines,valid,s,local}
        $('invoiceExcel').disabled=$('print').disabled=false
      }
    }catch(err){issues.push(err.message)}
  }
  $('invoicePreview').innerHTML=info+table(headers,detail)+totals+`<div class="file-head foot"><p>${h(f.terms)}</p><strong>Authorised signatory</strong></div>`
  message('invalidInvoice',issues.slice(0,3).join(' '),false)
}
$('addLine').onclick=()=>{appendItem();preview()}
$('invoiceForm').oninput=()=>{message('draftMsg');preview()}
$('saveDraft').onclick=()=>MM.download(JSON.stringify({version:1,...invoiceInputs()}),'Invoice-draft.json','application/json')
$('draft').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    const {version,fields,lines}=JSON.parse(await file.text())
    check(version===1 && fields && invFields.every(k=>typeof fields[k]==='string') &&
      ['local','ut','inter'].includes(fields.invSplit) && Array.isArray(lines) && lines.length>0 &&
      lines.every(i=>i&&itemFields.every(k=>typeof i[k]==='string')&&['add','included'].includes(i.basis)),'Choose a draft saved by this tool.')
    if(invoiceInputs().lines.some(i=>i.amount||i.desc)||$('fromName').value||$('invNo').value){
      if(!confirm('Replace the open invoice with this draft?'))return
    }
    for(const k of invFields)$(k).value=fields[k]
    invoiceBody.replaceChildren()
    lines.forEach(appendItem)
    preview()
    message('draftMsg','Draft opened.')
  }catch(e){message('draftMsg',e.message,true)}
}
$('print').onclick=()=>{preview();if(invoiceData)window.print()}
$('invoiceExcel').onclick=()=>{
  if(!invoiceData)return
  const {f,lines,valid,local,s}=invoiceData
  const rows=lines.map((item,i)=>[item.desc,item.code,Number(item.quantity),item.unit,units(item.amount)/100,item.basis==='included'?'Inclusive':'Exclusive',Number(item.discount),Number(item.rate),...metrics.map(k=>valid[i][k]/100)])
  excel('Invoice-'+f.invNo.replaceAll('/','-'),{
    Invoice:[['Number','Date','Seller','Seller GSTIN','Seller address','Buyer','Buyer GSTIN','Buyer address','Place of supply','Delivery address','Taxable','CGST',local,'IGST','Total INR','Notes'],[f.invNo,f.invDate,f.fromName,upper(f.fromId),f.fromAddress,f.toName,upper(f.toId),f.toAddress,f.pos,f.shipping,...metrics.map(k=>s[k]/100),f.terms]],
    Items:[['Description','HSN / SAC','Quantity','Unit','Price','Basis','Discount %','GST %','Taxable','CGST',local,'IGST','Total INR'],...rows]
  })
}
appendItem()
preview()
