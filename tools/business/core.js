'use strict'
const MM = (() => {
  const trim = v => String(v ?? '').trim()
  const upper = v => trim(v).toUpperCase()
  const check = (ok, msg) => { if (!ok) throw Error(msg) }
  const html = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  // Read decimal strings exactly. Units are paise, thousandths of a unit or basis points.
  function units(input, label='Amount', digits=2) {
    let v=trim(input).replace(/^₹\s*/, '')
    if(v.includes(',')) check(/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/.test(v),'Check commas in '+label)
    v=v.replace(/,/g,'').replace(/^\./,'0.')
    const [whole,fraction='']=v.split('.')
    check(/^\d+(?:\.\d*)?$/.test(v) && fraction.replace(/0+$/,'').length<=digits,
      label+' requires a non-negative number with up to '+digits+' decimals.')
    const n=Number(whole+fraction.slice(0,digits).padEnd(digits,'0'))
    check(Number.isSafeInteger(n),label+' is too large.')
    return n
  }
  function round(n,m,d) {
    const v=Number((BigInt(n)*BigInt(m)+BigInt(d)/2n)/BigInt(d))
    check(Number.isSafeInteger(v),'Amount is too large.')
    return v
  }
  function tax(amount,rate,inclusive,inter,disc='0',qty='1') {
    const price=units(amount), q=units(qty,'Quantity',3), r=units(rate,'GST rate'), discount=units(disc,'Discount')
    check(q>0,'Quantity must be positive.')
    check(discount<=10000 && r<=10000,'Rates and discounts must be from 0 to 100%.')
    const gross=round(price,q,1000), saving=round(gross,discount,10000), net=gross-saving
    const taxable=inclusive ? round(net,10000,10000+r) : net
    const gst=inclusive ? net-taxable : round(net,r,10000)
    const cgst=inter?0:Math.floor(gst/2), sgst=inter?0:gst-cgst
    check(Number.isSafeInteger(taxable+gst),'Amount is too large.')
    return {gross,saving,taxable,cgst,sgst,igst:inter?gst:0,gst,total:taxable+gst}
  }
  const sum=(list,key)=>list.reduce((n,row)=>{
    const value=n+row[key]
    check(Number.isSafeInteger(value),'Total is too large.')
    return value
  },0)
  const states='|Jammu and Kashmir|Himachal Pradesh|Punjab|Chandigarh|Uttarakhand|Haryana|Delhi|Rajasthan|Uttar Pradesh|Bihar|Sikkim|Arunachal Pradesh|Nagaland|Manipur|Mizoram|Tripura|Meghalaya|Assam|West Bengal|Jharkhand|Odisha|Chhattisgarh|Madhya Pradesh|Gujarat|Daman and Diu (legacy)|Dadra and Nagar Haveli and Daman and Diu|Maharashtra|Andhra Pradesh (legacy)|Karnataka|Goa|Lakshadweep|Kerala|Tamil Nadu|Puducherry|Andaman and Nicobar Islands|Telangana|Andhra Pradesh|Ladakh'.split('|')
  states[97]='Other territory'
  states[99]='Centre jurisdiction'
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  function gstin(input) {
    const id=upper(input), state=states[Number(id.slice(0,2))]||'',pan=id.slice(2,12)
    let issue=''
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]$/.test(id)) issue='Check format or special registration'
    else if(!state) issue='Check state code'
    else {
      let n=0
      for(let i=0;i<14;i++){
        const x=alphabet.indexOf(id[i])*(i%2+1)
        n+=Math.floor(x/36)+x%36
      }
      if(id[14]!==alphabet[(36-n%36)%36]) issue='Check digit mismatch'
    }
    return {id,state,pan:/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)?pan:'',issue}
  }
  function date(value,epoch=false) {
    if(typeof value==='number') {
      check(value>30000 && value<90000,'Check date.')
      return new Date((Math.floor(value)+(epoch?1462:0)-25569)*86400000).toISOString().slice(0,10)
    }
    const s=trim(value)
    const m=s.match(/^(\d{1,2})[-./ ]([A-Za-z]+|\d\d?)[-./ ](\d{4}|\d{2})$/)
    let iso=s
    if(m) {
      const mo=Number(m[2]) || 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[2].slice(0,3).toLowerCase())+1
      iso=(m[3].length===2?'20':'')+m[3]+'-'+String(mo).padStart(2,'0')+'-'+m[1].padStart(2,'0')
    }
    check(/^\d{4}-\d{2}-\d{2}$/.test(iso)&&Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso),'Use DD/MM/YYYY or YYYY-MM-DD.')
    return iso
  }
  function tallyXml(vouchers,company='') {
    check(vouchers.length>0,'No vouchers selected.')
    const tag=(name,value)=>`<${name}>${html(value)}</${name}>`
    const seen=new Set()
    const records=vouchers.map(v=>{
      check(v.number && v.type && v.lines.length>=2,'Complete voucher number, type and entries.')
      const key=JSON.stringify([upper(v.type),upper(v.number)])
      check(!seen.has(key),'Duplicate voucher '+v.number)
      seen.add(key)
      const debit=sum(v.lines,'dr'), credit=sum(v.lines,'cr')
      check(debit>0 && debit===credit,'Unbalanced voucher '+v.number)
      const entries=v.lines.map(l=>{
        check(trim(l.ledger) && ((l.dr>0&&l.cr===0)||(l.cr>0&&l.dr===0)),'Check ledger and amount on '+v.number)
        const cents=l.dr||l.cr
        const amt=(l.dr?'-':'')+Math.floor(cents/100)+'.'+String(cents%100).padStart(2,'0')
        return '<LEDGERENTRIES.LIST>'+tag('LEDGERNAME',l.ledger)+tag('ISDEEMEDPOSITIVE',l.dr?'Yes':'No')+
          (l.party?tag('ISPARTYLEDGER','Yes'):'')+tag('AMOUNT',amt)+'</LEDGERENTRIES.LIST>'
      }).join('\n')
      return `<TALLYMESSAGE><VOUCHER VCHTYPE="${html(v.type)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
${tag('DATE',date(v.date).replaceAll('-',''))}${tag('VOUCHERTYPENAME',v.type)}${tag('VOUCHERNUMBER',v.number)}
${v.ref?tag('REFERENCE',v.ref):''}${tag('NARRATION',v.narration)}
<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW><ISINVOICE>No</ISINVOICE>
${entries}
</VOUCHER></TALLYMESSAGE>`
    }).join('\n')
    const vars=company?'<STATICVARIABLES>'+tag('SVCURRENTCOMPANY',company)+'</STATICVARIABLES>':''
    const xml=`<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER>
<BODY><DESC>${vars}</DESC><DATA>
${records}
</DATA></BODY></ENVELOPE>`
    check(!/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/.test(xml),'Remove unsupported control characters from the source.')
    return xml
  }
  function download(content,name,mime='application/xml') {
    const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:mime}))
    a.href=url
    a.download=name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  return {check,units,tax,html,trim,upper,sum,gstin,date,tallyXml,download,states}
})()
if(typeof module!=='undefined') module.exports=MM
