/* All internal money values are integer paise. Only the export converts them to rupees. */
const Journal = (() => {
  'use strict'
  const headers = ['Voucher No','Date','Particulars','Dr Amount','Cr Amount','Narration','Voucher Type']
  const defaults = {
    type:'Journal GST', narration:'AS PER 2B', expense:'Bank Charges GST',
    cgst:'B CGST 9%', sgst:'B SGST 9%', igst:'B IGST 18%', cess:''
  }
  const fields = ['taxable','cgst','sgst','igst','cess']
  const clean = x => String(x ?? '').trim()
  const normal = x => clean(x).toUpperCase()
  const sum = numbers => numbers.reduce((a,b)=>a+b,0)
  const excelDate = iso => Date.parse(iso+'T00:00:00Z')/86400000+25569

  function validate(r) {
    if (r.kind !== 'Invoice' || r.isAmendment || (r.type && !/^(regular|regular b2b|r|b2b)$/i.test(r.type)))
      return 'Only regular B2B invoices are supported'
    if (!r.gstin || !r.invoice || !r.date || !Number.isFinite(excelDate(r.date))) return 'Missing GSTIN, number or date'
    if (/^(yes|y|true|1)$/i.test(r.rcm)) return 'Reverse charge needs separate review'
    if (r.itc && !/^(yes|y|available|eligible)$/i.test(r.itc)) return 'Check ITC availability'
    if (![r.value,r.taxable].every(x=>Number.isSafeInteger(x) && x>0)) return 'Check invoice and taxable values'
    if (fields.some(k => r[k]!=null && (!Number.isSafeInteger(r[k]) || r[k]<0))) return 'Invalid or negative amount'
    const total = sum(fields.map(k=>r[k] ?? 0))
    if (total !== r.value) return 'Debits differ from the invoice by ₹'+((total-r.value)/100).toFixed(2)
    if ((r.cgst || r.sgst) && (r.igst || !r.cgst || !r.sgst)) return 'Check the GST split'
    return ''
  }

  function prepare(files) {
    const seen = new Map(), bills = [], issues = []
    for (const f of files) {
      for (const r of f.rows) {
        const ref = f.name+' / '+r.sheet+' / row '+r.line
        const problem = validate(r)
        if (problem) { issues.push({ref, invoice:r.invoice, problem}); continue }
        // The destination groups by voucher number and has no separate supplier identifier.
        const key = normal(r.invoice), previous = seen.get(key)
        if (previous) {
          const same = ['gstin','date','value',...fields].every(k=>(r[k]??0)===(previous[k]??0))
          if (!same) previous.conflict = true
          issues.push({ref,invoice:r.invoice,problem:same ? 'Duplicate skipped' : 'Voucher number conflict. Both invoices held.'})
          continue
        }
        const bill = {...r,ref}
        seen.set(key,bill)
        bills.push(bill)
      }
    }
    const groups = new Map()
    for (const r of bills) {
      if (r.conflict) { issues.push({ref:r.ref,invoice:r.invoice,problem:'Voucher number conflict'}); continue }
      if (!groups.has(r.gstin)) groups.set(r.gstin,{gstin:r.gstin,supplier:r.supplier,count:0,total:0})
      const g = groups.get(r.gstin)
      g.count++
      g.total+=r.value
    }
    return {bills:bills.filter(r=>!r.conflict),groups:[...groups.values()],issues}
  }

  function make(bills,settings,mapping,edits=new Map()) {
    const vouchers = [], errors = new Set(), warnings = new Set()
    const numbers = new Map()
    for (const r of bills) {
      const m = mapping.get(r.gstin)
      if (!m?.include) continue
      const edit = edits.get(r) || {}
      const number = clean(edit.number ?? r.invoice)
      const type = clean(edit.type ?? settings.type)
      if (!type) errors.add(edit.type == null ? 'Enter the default voucher type.' : 'Enter a voucher type for invoice '+r.invoice+'.')
      const key = normal(number)
      if (!key) errors.add('Enter a voucher number for invoice '+r.invoice+'.')
      else if (numbers.has(key)) errors.add('Voucher No '+number+' is used by invoices '+numbers.get(key)+' and '+r.invoice+'. Choose a different number.')
      else numbers.set(key,r.invoice)
      const lines = []
      for (const k of fields) {
        if (!r[k]) continue
        const ledger = clean(k==='taxable' ? m.expense : settings[k])
        if (!ledger) errors.add('Enter the '+(k==='taxable' ? 'expense' : k.toUpperCase())+' ledger.')
        const rate = k !== 'taxable' && ledger.match(/(\d+(?:\.\d+)?)\s*%/)
        if (rate && Math.abs(r.taxable * Number(rate[1]) / 100 - r[k]) > 0.501)
          warnings.add('Check the '+k.toUpperCase()+' rate in the ledger name against the tax amounts in 2B.')
        lines.push({ledger,dr:r[k],cr:0})
      }
      const credit = clean(m.credit)
      if (!credit) errors.add('Enter the credit ledger for each selected GSTIN.')
      if (credit && lines.some(x=>normal(x.ledger)===normal(credit))) errors.add('Use different ledgers for debit and credit.')
      if (sum(lines.map(x=>x.dr)) !== r.value) throw Error('Unbalanced voucher '+r.invoice)
      lines.push({ledger:credit,dr:0,cr:r.value})
      vouchers.push({bill:r,lines,number,type,narration:clean(settings.narration)})
    }
    if (!vouchers.length) errors.add('Select at least one supplier with valid invoices.')
    const debit=sum(vouchers.map(v=>sum(v.lines.map(l=>l.dr))))
    const credit=sum(vouchers.map(v=>sum(v.lines.map(l=>l.cr))))
    if (!Number.isSafeInteger(debit) || debit!==credit) errors.add('Check debit and credit totals.')
    return {vouchers,errors:[...errors],warnings:[...warnings],debit,credit}
  }

  function rows(result) {
    if (result.errors.length) throw Error(result.errors.join(' '))
    const data = result.vouchers.flatMap(({bill,lines,number,type,narration})=>
      lines.map(l=>[number,excelDate(bill.date),l.ledger,
        l.dr ? l.dr/100 : null,l.cr ? l.cr/100 : null,narration,type]))
    if (data.length>1048575) throw Error('Too many rows for one sheet. Export fewer files together.')
    return data
  }

  function workbook(result,xlsx) {
    const data = rows(result)
    const ws = xlsx.utils.aoa_to_sheet([headers,...data])
    ws['!cols']=[20,17,34,16,16,24,19].map(wch=>({wch}))
    for (let i=2;i<=data.length+1;i++) {
      ws['A'+i].z='@'
      ws['B'+i].z='dd-mmm-yyyy'
      for (const key of ['D'+i,'E'+i]) if (ws[key]) ws[key].z='#,##0.00'
    }
    const wb = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(wb,ws,'Vouchers')
    return wb
  }
  return {headers,defaults,prepare,make,rows,workbook}
})()
if (typeof module !== 'undefined' && module.exports) module.exports = Journal
