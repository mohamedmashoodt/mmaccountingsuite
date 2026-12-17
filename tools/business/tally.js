'use strict'
const modes={
  split:{fields:['number','date','ledger','dr','cr','narration','type','ref'],hint:'Use the 2B to Tally Journal export or repeat the same number, date and type on every ledger row. Keep rows for each voucher together.'},
  pair:{fields:['number','date','debit','credit','amount','narration','type','ref'],hint:'Each row posts the same positive amount to two ledgers. For tax splits and charges use Double entry.'},
  bank:{fields:['number','date','counter','withdraw','deposit','narration','type','ref'],hint:'Enter the bank ledger and map a counter ledger for each row. Withdrawals create Payments and deposits create Receipts unless a voucher type is supplied.'}
}
const columns={
  number:['Voucher No','voucher number','vch no','vch number','invoice number','invoice no','document no','transaction id','voucherno'],
  date:['Date','voucher date','transaction date','value date','txn date','invoice date'],
  ledger:['Particulars','ledger','ledger name','account','account name'],
  dr:['Dr Amount','debit amount','debit','dr'],cr:['Cr Amount','credit amount','credit','cr'],
  narration:['Narration','remarks','description','memo'],type:['Voucher Type','vch type','voucher type name'],
  ref:['Reference No','ref no','reference','ref','reference number'],
  debit:['Debit Ledger','dr ledger','debit account'],credit:['Credit Ledger','cr ledger','credit account'],
  amount:['Amount','value','total','invoice value'],
  counter:['Counter Ledger','party ledger','party name','ledger name','ledger','party'],
  withdraw:['Withdrawal','withdrawals','withdrawal amt','debit','dr amount','debit amount'],
  deposit:['Deposit','deposits','deposit amt','credit','cr amount','credit amount']
}
const optional=['narration','type','ref']
let sourceBook=null,matrix=[],headIndex=0,mapped={},activeWS=null
let report=[],errors=[],xmlText='',renames=new Map(),ledgerFields=[]
const mode=()=>$('format').value
const spec=()=>modes[mode()]
const label=k=>columns[k][0]
function sample(){
  const shared=['0001','01/04/2026']
  if(mode()==='split')return [[...shared,'Office supplies',100,'','Office purchase','Journal','A1'],[...shared,'Supplier A','',100,'Office purchase','Journal','A1']]
  if(mode()==='pair')return [[...shared,'Cash','Customer A',125,'Cash received','Receipt','A2']]
  return [[...shared,'Bank charges',20,'','Bank fee','','A3'],['0002','02/04/2026','Customer B','',300,'Bank receipt','','A4']]
}
function displayFormat(){
  $('formatHint').textContent=spec().hint
  $('bankWrap').hidden=mode()!=='bank'
  $('defaultType').parentElement.hidden=mode()==='bank'
  if(sourceBook)mapSheet()
}
function clearReview(){
  report=[]
  errors=[]
  xmlText=''
  $('xml').disabled=$('auditExport').disabled=true
  $('xmlStats').replaceChildren()
  $('entries').replaceChildren()
  message('xmlProblems')
}
function clearSource(){
  clearReview()
  sourceBook=null
  matrix=[]
  activeWS=null
  renames.clear()
  $('columnMap').replaceChildren()
  $('worksheet').replaceChildren()
  $('renames').replaceChildren()
  $('mapArea').hidden=$('clearXml').hidden=true
  $('source').value=''
  message('sourceMsg')
}
function openSource(book,title){
  clearSource()
  sourceBook=book
  $('worksheet').replaceChildren(...book.SheetNames.map(n=>new Option(n,n)))
  if(book.SheetNames.includes('Vouchers'))$('worksheet').value='Vouchers'
  $('mapArea').hidden=$('clearXml').hidden=false
  message('sourceMsg',title)
  mapSheet()
}
function mapSheet(){
  clearReview()
  $('columnMap').replaceChildren()
  $('renames').replaceChildren()
  renames.clear()
  matrix=[]
  try{
    activeWS=sourceBook.Sheets[$('worksheet').value]
    matrix=values(activeWS)
    check(matrix.length>0,'Choose a sheet with column headings.')
    const fields=spec().fields
    let best=-1
    for (const [i,header] of matrix.slice(0,30).entries()) {
      const keys=header.map(key)
      const indexes=Object.fromEntries(fields.map(f=>[f,keys.findIndex(v=>columns[f].some(a=>key(a)===v))]))
      const score=Object.values(indexes).filter(n=>n>=0).length
      if(score>best){best=score;headIndex=i;mapped=indexes}
    }
    const options=matrix[headIndex].map((v,j)=>`<option value="${j}">${XLSX.utils.encode_col(j+XLSX.utils.decode_range(activeWS['!ref']).s.c)} · ${h(v)}</option>`).join('')
    for(const field of fields){
      const wrapper=document.createElement('label')
      wrapper.innerHTML=h(label(field))+(optional.includes(field)?' (optional)':'')+'<select><option value="-1">Choose column</option>'+options+'</select>'
      const select=wrapper.querySelector('select')
      select.value=mapped[field]
      select.onchange=()=>{mapped[field]=Number(select.value);buildRenames()}
      $('columnMap').append(wrapper)
    }
    buildRenames()
  }catch(e){message('xmlProblems',e.message,true)}
}
function buildRenames(){
  const names=new Set()
  ledgerFields={split:['ledger'],pair:['debit','credit'],bank:['counter']}[mode()]
  for(const line of matrix.slice(headIndex+1))for(const k of ledgerFields){
    if(mapped[k]>=0 && trim(line[mapped[k]])) names.add(trim(line[mapped[k]]))
  }
  $('renames').replaceChildren()
  $('renameBox').hidden=!names.size
  for(const name of names){
    const wrapper=document.createElement('label'), input=document.createElement('input')
    wrapper.textContent=name
    input.value=renames.get(name)??name
    input.oninput=()=>{renames.set(name,input.value);reviewXml()}
    wrapper.append(input)
    $('renames').append(wrapper)
  }
  reviewXml()
}
function collect(){
  const vouchers=new Map(), issues=[]
  const required=spec().fields.filter(k=>!optional.includes(k)&&mapped[k]<0)
  check(!required.length,'Map the following columns to continue. '+required.map(label).join(', '))
  const assigned=Object.values(mapped).filter(i=>i>=0)
  check(new Set(assigned).size===assigned.length,'Use a separate column for each field.')
  const bank=trim($('bankLedger').value)
  if(mode()==='bank')check(bank,'Enter your bank ledger.')
  const offset=XLSX.utils.decode_range(activeWS['!ref']).s.r
  let previous=''
  for(let i=headIndex+1;i<matrix.length;i++){
    const raw=matrix[i]
    if(!raw.some(x=>trim(x)))continue
    const get=k=>raw[mapped[k]]
    const text=k=>trim(get(k))
    const id=k=>identifier(activeWS,i,mapped[k],get(k))
    const name=k=>trim(renames.get(text(k))??text(k))
    const amount=k=>text(k)===''||text(k)==='-'?0:units(get(k),label(k))
    const line=i+offset+1
    try{
      const number=id('number'), ref=id('ref'), narration=text('narration')
      check(number,'Missing voucher number.')
      const date=MM.date(get('date'),!!sourceBook.Workbook?.WBProps?.date1904)
      let type=text('type')||trim($('defaultType').value),entries
      if(mode()==='split'){
        const dr=amount('dr'),cr=amount('cr')
        check((dr>0)!==(cr>0),'Use exactly one debit or credit per row.')
        entries=[{ledger:name('ledger'),dr,cr}]
      }else if(mode()==='pair'){
        const n=amount('amount')
        check(n>0,'Enter a positive amount.')
        entries=[{ledger:name('debit'),dr:n,cr:0},{ledger:name('credit'),dr:0,cr:n}]
      }else{
        const w=amount('withdraw'),d=amount('deposit')
        check((w>0)!==(d>0),'Use exactly one withdrawal or deposit.')
        type=text('type')||(w?'Payment':'Receipt')
        entries=[{ledger:bank,dr:d,cr:w},{ledger:name('counter'),dr:w,cr:d}]
      }
      check(type,'Choose a voucher type.')
      check(entries.every(l=>l.ledger),'Missing ledger name.')
      const key=JSON.stringify([upper(type),upper(number)])
      const existing=vouchers.get(key)
      if(existing){
        check(mode()==='split' && previous===key,'Repeated voucher number '+number+'.')
        check(existing.date===date && (!existing.ref||!ref||existing.ref===ref) &&
          (!existing.narration||!narration||existing.narration===narration),'Conflicting voucher details for '+number+'.')
        check(sum(existing.lines,'dr')!==sum(existing.lines,'cr'),'Another balanced voucher already uses '+number+'.')
        check(!existing.lines.some(l=>upper(l.ledger)===upper(entries[0].ledger)&&Boolean(l.dr)===Boolean(entries[0].dr)&&l.dr===entries[0].dr&&l.cr===entries[0].cr),'Repeated identical line. Check the voucher or consolidate that ledger.')
        existing.lines.push(...entries)
        existing.ref ||= ref
        existing.narration ||= narration
      }else vouchers.set(key,{line,number,ref,narration,type,date,lines:entries})
      previous=key
    }catch(e){issues.push(['Row '+line,e.message])}
  }
  const list=[...vouchers.values()]
  for(const v of list){
    const dr=sum(v.lines,'dr'),cr=sum(v.lines,'cr')
    if(dr!==cr)issues.push([v.type+' '+v.number,'Debit minus credit '+rupee(dr-cr)])
    const debitNames=new Set(v.lines.filter(l=>l.dr).map(l=>upper(l.ledger)))
    if(v.lines.some(l=>l.cr&&debitNames.has(upper(l.ledger))))issues.push([v.type+' '+v.number,'Same ledger on both sides.'])
  }
  return {list,issues}
}
const reviewHead=['Voucher No','Date','Particulars','Dr Amount','Cr Amount','Narration','Voucher Type','Reference No']
function reviewXml(){
  clearReview()
  if(!matrix.length)return
  try{
    const {list,issues}=collect()
    errors=issues
    const entries=list.flatMap(v=>v.lines)
    report=list.flatMap(v=>v.lines.map(l=>[v.number,v.date,l.ledger,l.dr?l.dr/100:null,l.cr?l.cr/100:null,v.narration,v.type,v.ref]))
    $('xmlStats').innerHTML=stats([['Vouchers',list.length],['Debit',rupee(sum(entries,'dr'))],['Credit',rupee(sum(entries,'cr'))],['Issues',errors.length]])
    $('auditExport').disabled=!report.length&&!errors.length
    $('entries').innerHTML=table(reviewHead,report.slice(0,200))+(report.length>200?'<p class="hint">First 200 lines shown. Excel contains all processed lines.</p>':'')
    if(errors.length){
      message('xmlProblems',errors.slice(0,8).map(r=>r.join(' · ')).join('\n')+'\nFix the source or mapping before exporting XML.',true)
      return
    }
    xmlText=MM.tallyXml(list,trim($('company').value))
    $('xml').disabled=false
  }catch(e){message('xmlProblems',e.message,true)}
}
$('xml').onclick=()=>{if(xmlText)MM.download(xmlText,'Tally-vouchers.xml')}
$('auditExport').onclick=()=>excel('Voucher-review',{Vouchers:[reviewHead,...report],Issues:[['Location','Issue'],...errors]})
$('source').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  clearSource()
  $('source').disabled=$('sample').disabled=true
  if($('bankLedger').value==='Example bank') $('bankLedger').value=''
  try {openSource(await readBook(file),file.name)}
  catch(err){message('sourceMsg',err.message,true)}
  finally{$('source').disabled=$('sample').disabled=false}
}
$('blank').onclick=()=>excel('Tally-'+mode(),{Vouchers:[spec().fields.map(label)]})
$('sample').onclick=()=>{
  if(mode()==='bank'&&!trim($('bankLedger').value))$('bankLedger').value='Example bank'
  const ws=XLSX.utils.aoa_to_sheet([spec().fields.map(label),...sample()])
  openSource({Sheets:{Vouchers:ws},SheetNames:['Vouchers']},'Fictional sample only. Load your own workbook before importing.')
}
$('format').onchange=displayFormat
$('worksheet').onchange=mapSheet
$('clearXml').onclick=clearSource
for(const id of ['bankLedger','company','defaultType'])$(id).oninput=reviewXml
displayFormat()
