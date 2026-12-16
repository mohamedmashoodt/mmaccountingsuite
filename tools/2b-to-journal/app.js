'use strict'
const el = id => document.getElementById(id)
const node = (tag, text, cls) => {
  const n = document.createElement(tag)
  if (text != null) n.textContent = text
  if (cls) n.className = cls
  return n
}
const money = new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})
const amount = value => money.format(value / 100)
const rupees = value => '₹'+amount(value)
const mappings = new Map(), files = [], settings = {...Journal.defaults}
const voucherEdits = new Map()
const editKey = bill => JSON.stringify([bill.gstin,bill.invoice,bill.date])
let data = Journal.prepare([]), result, index = 0, busy = false
const fieldNames = ['type','narration','cgst','sgst','igst','cess']
for (const name of fieldNames) {
  el(name).value = settings[name]
  el(name).addEventListener('input', () => {
    settings[name] = el(name).value
    refresh()
  })
}

function supplierCard(group) {
  const {gstin,supplier,count,total} = group
  if (!mappings.has(gstin)) mappings.set(gstin,{
    include:true, credit:supplier, expense:settings.expense
  })
  const map = mappings.get(gstin)
  const card = node('div',null,'supplier')
  const label = node('label'), check = node('input')
  check.type='checkbox'
  check.checked=map.include
  label.append(check,node('span',supplier || gstin))
  const inputs = node('div',null,'supplier-fields')
  inputs.hidden = !map.include
  check.onchange = () => {
    map.include = check.checked
    inputs.hidden = !map.include
    index=0
    refresh(true)
  }
  for (const [key,title] of [['credit','What is this ledger called in your Tally? (Credit)'],['expense','Expense ledger (Debit)']]) {
    const field = node('label',title)
    const input = node('input')
    input.type = 'text'
    input.value = map[key]
    input.autocomplete = 'off'
    input.placeholder = 'Enter exact Tally ledger name'
    input.addEventListener('focus', () => {
      const match = result.vouchers.findIndex(v=>v.bill.gstin===gstin)
      if (match>=0 && result.vouchers[index]?.bill.gstin!==gstin) show(match)
    })
    input.oninput = () => {
      map[key] = input.value
      refresh()
    }
    field.append(input)
    inputs.append(field)
  }
  card.append(label,node('small',gstin+' · '+count+' invoice'+(count===1?'':'s')+' · '+rupees(total)),inputs)
  return card
}

function renderFiles() {
  el('fileList').replaceChildren()
  el('clear').hidden=!files.length
  el('drop').classList.toggle('loaded',!!files.length)
  el('pick').textContent=files.length?'Add more files':'Choose files or drop them here'
  const warnings=[]
  for (const file of files) {
    const li = node('li'), remove=node('button','Remove')
    remove.setAttribute('aria-label','Remove '+file.name)
    remove.onclick = () => {
      if (busy) return
      files.splice(files.indexOf(file),1)
      el('failed').hidden=true
      renderFiles()
    }
    li.append(node('span',file.name+' · '+file.rows.length+' documents'),remove)
    el('fileList').append(li)
    for (const w of file.warnings) warnings.push(file.name+' — '+w)
    if (file.ignored.length) li.firstChild.append(node('small','Sheets omitted: '+file.ignored.join(', ')))
  }
  // Reattach edits to their source invoices when files are added or removed.
  const previousEdits = new Map([...voucherEdits].map(([bill,edit])=>[editKey(bill),edit]))
  data=Journal.prepare(files)
  voucherEdits.clear()
  for (const bill of data.bills) {
    const edit=previousEdits.get(editKey(bill))
    if (edit) voucherEdits.set(bill,edit)
  }
  const problems=[...warnings,...data.issues.map(x=>[x.ref,x.invoice,x.problem].filter(Boolean).join(' — '))]
  el('messages').replaceChildren()
  for (const p of problems) el('messages').append(node('li',p))
  el('issueTitle').textContent=problems.length+' exceptions to review'
  el('exceptions').hidden=!problems.length
  el('exceptions').open=!!problems.length
  el('approval').hidden=!problems.length
  el('agree').checked=false
  el('workspace').hidden=!data.bills.length
  const active = new Set(data.groups.map(g=>g.gstin))
  for (const key of mappings.keys()) if (!active.has(key)) mappings.delete(key)
  el('suppliers').replaceChildren()
  for (const group of data.groups) el('suppliers').append(supplierCard(group))
  for (const name of ['igst','cess','cgst','sgst'])
    el(name).parentElement.hidden = !data.bills.some(r=>r[name])
  el('status').textContent = files.length
    ? data.bills.length+' valid invoices from '+data.groups.length+' GSTINs. '+(data.bills.length?'Review the ledgers below.':'Check the exceptions or choose a different file.')
    : ''
  index=0
  refresh(true)
}

function show(i) {
  const vouchers=result.vouchers
  index=Math.max(0,Math.min(i,vouchers.length-1))
  const v=vouchers[index], paper=el('paper')
  el('position').textContent=(v?index+1:0)+' of '+vouchers.length
  el('prev').disabled=index===0
  el('next').disabled=index>=vouchers.length-1
  el('voucher').disabled=!v
  el('voucher').selectedIndex=v ? index : -1
  el('voucherEditor').hidden=!v
  paper.replaceChildren()
  if (!v) {
    el('voucherNumber').value=el('voucherType').value=el('original').textContent=''
    return
  }
  const edit=voucherEdits.get(v.bill)
  const number=edit?.number ?? v.bill.invoice
  const type=edit?.type ?? settings.type
  if (el('voucherNumber').value!==number) el('voucherNumber').value=number
  if (el('voucherType').value!==type) el('voucherType').value=type
  el('original').textContent='2B invoice '+v.bill.invoice
  el('resetVoucher').hidden=!edit
  const head=node('header'), title=node('strong',v.type || 'Voucher')
  title.append(node('small','No. '+(v.number || '—')))
  head.append(title,node('span',Splitter.dateLabel(v.bill.date)))
  const table=node('table'), h=table.createTHead().insertRow()
  for (const name of ['Particulars','Debit','Credit']) h.append(node('th',name,name==='Particulars'?'':'amount'))
  const body=table.createTBody()
  for (const item of v.lines) {
    const line=body.insertRow()
    line.append(node('td',(item.dr?'By  ':'To  ')+(item.ledger || 'Enter ledger')),
      node('td',item.dr?amount(item.dr):'','amount'),node('td',item.cr?amount(item.cr):'','amount'))
  }
  const value=amount(v.bill.value)
  table.createTFoot().insertRow().append(node('td','Total'),node('td',value,'amount'),node('td',value,'amount'))
  const text=node('p',v.narration)
  text.append(node('small',v.bill.gstin+' · '+v.bill.ref))
  paper.append(head,table,text)
}

function refresh(listChanged=false) {
  result=Journal.make(data.bills,settings,mappings,voucherEdits)
  if (listChanged) {
    const options=document.createDocumentFragment()
    result.vouchers.forEach(({bill:r},n)=>options.append(new Option(r.invoice+' · '+Splitter.dateLabel(r.date),String(n))))
    el('voucher').replaceChildren(options)
  }
  show(index)
  el('count').textContent=result.vouchers.length
  el('debit').textContent=rupees(result.debit)
  el('credit').textContent=rupees(result.credit)
  el('alerts').hidden=!result.errors.length && !result.warnings.length
  el('alerts').textContent=[...result.errors,...result.warnings].join(' ')
  el('download').disabled=busy || !!result.errors.length || (!el('approval').hidden && !el('agree').checked)
  const lines=result.vouchers.reduce((s,v)=>s+v.lines.length,0)
  el('note').textContent='Other Transactions · Double Entry · '+lines+' rows in Vouchers'
}

async function addFiles(selection) {
  if (!selection.length || busy) return
  busy=true
  el('download').disabled=el('files').disabled=el('clear').disabled=true
  el('drop').classList.add('loading')
  el('failed').hidden=true
  const errors=[]
  for (const [i,file] of selection.entries()) {
    el('status').textContent='Reading '+(i+1)+' of '+selection.length+' — '+file.name
    await new Promise(resolve=>setTimeout(resolve,20))
    try {
      if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw Error('Choose an Excel or CSV file.')
      if (files.some(f=>f.name===file.name && f.size===file.size)) throw Error('File already added.')
      const parsed=await Splitter.parseFile(file)
      if (parsed.warnings.some(w=>w.includes('unreadable amounts')))
        throw Error('Correct unreadable amounts before using this file.')
      files.push(parsed)
    } catch (e) { errors.push(file.name+' — '+e.message) }
  }
  el('files').value=''
  el('failed').textContent=errors.join('\n')
  el('failed').hidden=!errors.length
  el('drop').classList.remove('loading')
  busy=el('files').disabled=el('clear').disabled=false
  renderFiles()
}
el('files').onchange=e=>addFiles([...e.target.files])
el('drop').ondragover=e=>{e.preventDefault(); el('drop').classList.add('drag')}
el('drop').ondragleave=()=>el('drop').classList.remove('drag')
el('drop').ondrop=e=>{
  e.preventDefault()
  el('drop').classList.remove('drag')
  addFiles([...e.dataTransfer.files])
}
el('clear').onclick=()=>{
  files.length=0
  for (const name of fieldNames) settings[name]=el(name).value=Journal.defaults[name]
  el('failed').textContent=''
  el('failed').hidden=true
  renderFiles()
}
function editVoucher(field,value) {
  const bill=result.vouchers[index]?.bill
  if (!bill) return
  const edit=voucherEdits.get(bill) || {}
  const initial=field==='number' ? bill.invoice : settings.type
  if (value===initial) delete edit[field]
  else edit[field]=value
  if (Object.keys(edit).length) voucherEdits.set(bill,edit)
  else voucherEdits.delete(bill)
  refresh()
}
el('voucherNumber').oninput=e=>editVoucher('number',e.target.value)
el('voucherType').oninput=e=>editVoucher('type',e.target.value)
el('resetVoucher').onclick=()=>{
  voucherEdits.delete(result.vouchers[index]?.bill)
  refresh()
}
el('voucher').onchange=e=>show(Number(e.target.value))
el('prev').onclick=()=>show(index-1)
el('next').onclick=()=>show(index+1)
el('agree').onchange=()=>refresh()
el('download').onclick=()=>{
  if (el('download').disabled) return
  try {
    const wb=Journal.workbook(result,XLSX)
    XLSX.writeFile(wb,'Other-Transactions-Double-Entry.xlsx',{compression:true})
  } catch (e) {
    el('alerts').hidden=false
    el('alerts').textContent='Could not export. '+e.message
  }
}
