/* Shared by the parser worker and the file:// fallback. */
const Splitter = (() => {
  'use strict'
  const moneyFields = ['value', 'taxable', 'igst', 'cgst', 'sgst', 'cess']
  const tables = new Set(['B2B', 'B2BA', 'B2B-CDNR', 'B2B-CDNRA', 'CDNR', 'CDNRA',
    'ECO', 'ECOA', 'ISD', 'ISDA', 'IMPG', 'IMPGA', 'IMPGSEZ', 'IMPGSEZA'])
  const amended = new Map([['B2BA','B2B'], ['B2B-CDNRA','B2B-CDNR'], ['CDNRA','CDNR'],
    ['ECOA','ECO'], ['ISDA','ISD'], ['IMPGA','IMPG'], ['IMPGSEZA','IMPGSEZ']])
  const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ')
  const key = value => clean(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const pad = n => String(n).padStart(2, '0')
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
  const fyFor = iso => Number(iso.slice(0,4)) - (Number(iso.slice(5,7)) < 4 ? 1 : 0)
  const fyLabel = start => start + '–' + String(start + 1).slice(-2)
  const monthLabel = iso => iso ? months[Number(iso.slice(5,7))-1] + ' ' + iso.slice(0,4) : 'Unknown'
  const dateLabel = iso => iso ? iso.slice(-2) + ' ' + monthLabel(iso) : ''
  function stmtMonth(name) {
    const periods = new Set()
    // Six digits only. An eight-digit download date and a GSTIN are not periods.
    for (const m of name.matchAll(/(?:^|[^a-z0-9])(0[1-9]|1[0-2])(20\d{2})(?=[^a-z0-9]|$)/gi))
      periods.add(m[2] + '-' + m[1])
    for (const m of name.matchAll(/(?:^|[^a-z0-9])(20\d{2})[-_]?(0[1-9]|1[0-2])(?=[^a-z0-9]|$)/gi))
      periods.add(m[1] + '-' + m[2])
    return periods.size === 1 ? [...periods][0] : ''
  }
  function parseDate(value, date1904 = false) {
    let day, month, year
    const s = clean(value)
    if (!s) return ''
    if (typeof value === 'number' || /^\d{5}(?:\.\d+)?$/.test(s)) {
      const serial = Number(value)
      if (serial < 20000 || serial >= 80000) return ''
      const d = new Date(Date.UTC(1899, 11, 30) + (Math.floor(serial) + (date1904 ? 1462 : 0)) * 86400000)
      return d.toISOString().slice(0,10)
    }
    const numeric = s.replace(/[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?$/, '')
    let m = numeric.match(/^(\d{1,2})[.\/ -]([a-z]+|\d{1,2})[.\/ -](\d{4}|\d{2})$/i)
    if (m) {
      day = +m[1]
      month = +m[2] || months.findIndex(v => v.toLowerCase() === m[2].slice(0,3).toLowerCase()) + 1
      year = +m[3] + (m[3].length === 2 ? (+m[3] < 50 ? 2000 : 1900) : 0)
    } else {
      m = numeric.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
      if (!m) return ''
      year = +m[1]
      month = +m[2]
      day = +m[3]
    }
    const d = new Date(Date.UTC(year,month-1,day))
    return d.getUTCFullYear() === year && d.getUTCMonth() === month-1 && d.getUTCDate() === day
      ? d.toISOString().slice(0,10) : ''
  }
  // Store amounts as integer paise, with null for missing cells.
  function paise(value) {
    if (typeof value === 'number') {
      const n = Math.round((Math.abs(value) + Number.EPSILON) * 100) * Math.sign(value)
      return Number.isSafeInteger(n) ? n : null
    }
    const s = clean(value).replace(/[₹,\s]/g,'').replace(/^\((.*)\)$/, '-$1')
    const parts = s.match(/^([-+]?)(\d+)(?:\.(\d*))?$/)
    if (!parts) return null
    const decimals = (parts[3] || '').padEnd(3,'0')
    const total = Number(parts[2]) * 100 + Number(decimals.slice(0,2)) + Number(decimals[2] >= '5')
    return Number.isSafeInteger(total) ? (parts[1] === '-' ? -total : total) : null
  }
  const aliases = {
    date: /^(?:(?:invoice|bill|document|doc|inv|note|isd document|bill of entry|credit note|debit note) date|date of invoice)(?: |$)/,
    invoice: /^(?:invoice|bill|document|doc|inv|note|isd document|bill of entry|credit note|debit note) (?:number|no|num)(?: |$)|^invoice$/,
    supplier: /^(trade legal name|trade name|supplier name|party name|vendor name|legal name|name of supplier|supplier$)/,
    gstin: /^(?:gstin(?: of (?:supplier|vendor|eco|isd)| uin)?|supplier gstin|vendor gstin)$/,
    value: /^(?:(?:total |gross )?invoice (?:value|amount)|total value|gross amount|note value|document value|bill value)\b/,
    taxable: /^taxable (?:value|amount)\b/, igst: /^(integrated tax|igst)\b/, cgst: /^(central tax|cgst)\b/,
    sgst: /^(state ut tax|state tax|sgst|utgst)\b/, cess: /^cess\b/,
    type: /^(invoice|note|document|isd document|credit debit note) type$/,
    itc: /^(itc availability|itc available|availability of itc|eligibility of itc|itc eligibility)\b/,
    reason: /^reason\b/, rcm: /reverse charge|^rcm\b/, pos: /^place of supply\b|^pos$/,
    filingPeriod: /^(?:.*gstr.*|supplier s|supplier|filing|return) (?:filing )?period$|^supplier(?: s)? filing period$/,
    filingDate: /filing date|date of filing/, port: /^port code$/, sourceSheet: /^(?:source )?sheet(?: name)?$/
  }
  const find = (labels, field) => labels.findIndex(h => aliases[field].test(h))
  const excluded = name => /reject|reversal|reversed|(?:^|[^a-z])dnra?(?:[^a-z]|$)|\bb2bdnra?\b/i.test(name)
  const sheetKey = name => clean(name).toUpperCase().replace(/[\s_-]+/g,'-').replace(/^B2B(CDNRA?)$/, 'B2B-$1')
  function layout(matrix, sheet) {
    const top = matrix.slice(0,60).map(row => row.map(key))
    let revised = 0
    for (let i = 0; i < top.length; i++) {
      const first = top[i]
      const marker = first.indexOf('revised details')
      if (marker >= 0) { revised = marker; continue }
      const next = top[i+1] || []
      const two = first.includes('bill of entry details') || (first.some(v => /^(?:tax amount|input tax distribution by isd|amount of tax|invoice details|document details|credit note debit note details)\b/.test(v)) &&
        (find(next, 'igst') >= 0 || find(next,'date') >= 0))
      const last = two ? next : []
      const labels = Array.from({length:Math.max(first.length,last.length)}, (_, col) => {
        const h = last[col] || first[col] || ''
        return first.includes('bill of entry details') && ['number','date'].includes(h) ? 'bill of entry ' + h : h
      })
      const reduction = first.findIndex(h => /amount declared by taxpayer|itc reduction/.test(h))
      const active = labels.map((v,j) => {
        if (j < revised || v.startsWith('original ')) return ''
        if (reduction >= 0 && j >= reduction && /^(integrated tax|central tax|state ut tax|cess)\b/.test(v)) return ''
        return v.replace(/^revised /,'')
      })
      const columns = Object.fromEntries(Object.keys(aliases).map(k => [k,find(active,k)]))
      if (columns.date < 0 || (columns.invoice < 0 && columns.gstin < 0 && columns.supplier < 0 && columns.value < 0)) continue
      const before = labels.map((h,j) => j < revised ? h : h.startsWith('original ') ? h.substring(9) : '')
      return {columns, start:i+(two?2:1), originalNo:find(before,'invoice'), originalDate:find(before,'date'),
        originalType:find(before,'type'), isNote: /note/.test(active[columns.date]), revised:revised > 0 || labels.some(h=>h.startsWith('revised '))}
    }
    return null
  }
  function kindOf(type, sheet, note) {
    const t = key(type)
    if (/^(?:c|cn|cr|c note|credit|credit note|isd credit note)$/.test(t)) return 'Credit note'
    if (/^(?:d|dn|dr|d note|debit|debit note)$/.test(t)) return 'Debit note'
    if (note || sheet.includes('CDNR')) return 'Unknown note'
    if (sheet.startsWith('IMPG')) return 'Bill of entry'
    if (sheet.startsWith('ISD')) return 'ISD document'
    return 'Invoice'
  }

  async function parseFile(file) {
    const csv = /\.csv$/i.test(file.name)
    const wb = XLSX.read(csv ? await file.text() : await file.arrayBuffer(),
      {type:csv ? 'string':'array', raw:true, cellDates:false, cellFormula:false, cellHTML:false})
    const result = {name:file.name, size:file.size, month:stmtMonth(file.name), rows:[], ignored:[], warnings:[]}
    const isPortal = wb.SheetNames.some(name => tables.has(sheetKey(name)))
    const date1904 = !!wb.Workbook?.WBProps?.date1904
    let found = 0, badDate = 0, badMoney = 0, ignoredRows = 0
    for (const name of wb.SheetNames) {
      const sheet = csv ? 'CSV' : sheetKey(name)
      if (excluded(sheet) || (csv && excluded(file.name)) || (isPortal && !tables.has(sheet))
          || /^(ITC-|READ-?ME|SUMMARY|HELP|INSTRUCTION)/.test(sheet)) {
        result.ignored.push(csv ? file.name : name)
        continue
      }
      const ws = wb.Sheets[name]
      if (!ws?.['!ref']) continue
      const matrix = XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:'',blankrows:true})
      const shape = layout(matrix,sheet)
      if (!shape) {
        result.ignored.push(name)
        if (tables.has(sheet)) result.warnings.push(name+' headers were not recognized.')
        continue
      }
      found++
      const {columns:c, start} = shape
      const offset = XLSX.utils.decode_range(ws['!ref']).s
      for (let i=start;i<matrix.length;i++) {
        const row = matrix[i]
        const textAt = j => clean(row[j])
        const idAt = j => {
          if (typeof row[j] !== 'number') return textAt(j)
          const cell = ws[XLSX.utils.encode_cell({r:i+offset.r,c:j+offset.c})]
          return /^0\d+$/.test(cell?.w) ? cell.w : textAt(j)
        }
        const invoice = idAt(c.invoice)
        const date = parseDate(row[c.date],date1904)
        if (!date) {
          if (invoice || textAt(c.date) || textAt(c.gstin)) badDate++
          continue
        }
        let origin = textAt(c.sourceSheet) || sheet
        if (excluded(origin)) { ignoredRows++; continue }
        origin = sheetKey(origin)
        const type = textAt(c.type)
        const kind = kindOf(type,origin,shape.isNote)
        const isAmendment = amended.has(origin) || shape.revised
        const r = {file:file.name, sheet:origin, line:i+offset.r+1, invoice,date,fy:fyFor(date),type,kind,
          gstin:textAt(c.gstin).toUpperCase(), supplier:textAt(c.supplier), port:textAt(c.port), isAmendment,
          oldNo:isAmendment ? idAt(shape.originalNo) : '',
          oldDate:isAmendment ? parseDate(row[shape.originalDate],date1904) : '',
          oldKind:textAt(shape.originalType) ? kindOf(textAt(shape.originalType),origin,shape.isNote) : kind,
          itc:textAt(c.itc), reason:textAt(c.reason), rcm:textAt(c.rcm), pos:textAt(c.pos),
          filingPeriod:textAt(c.filingPeriod),filingDate:dateLabel(parseDate(row[c.filingDate],date1904)) || textAt(c.filingDate)}
        for (const field of moneyFields) {
          r[field] = paise(row[c[field]])
          if (r[field] === null && !/^(?:|-|na|n\/a|nil)$/i.test(textAt(c[field]))) badMoney++
        }
        result.rows.push(r)
      }
    }
    if (!found) throw Error('No supported document table found. Check the sheet and date headers.')
    if (badDate) result.warnings.push(badDate+' rows skipped for missing or invalid dates.')
    if (badMoney) result.warnings.push(badMoney+' unreadable amounts left blank.')
    if (ignoredRows) result.warnings.push(ignoredRows+' reversal or rejected rows excluded.')
    if (!result.rows.length) result.warnings.push('No dated documents found.')
    return result
  }

  function riskFor(row) {
    if (row.kind === 'Credit note') return {label:'Credit note · §34', risk:false, limit:''}
    if (row.kind === 'Unknown note' || /^(IMPG|ISD)/.test(row.sheet) || row.fy < 2017)
      return {label:'Manual review', risk:false, limit:''}
    const legacy = row.fy <= 2020
    const year = legacy ? 2021 : row.fy+1
    const limit = '30 Nov '+year+(legacy ? ' · §16(5)' : ' · §16(4)')
    if (!row.month) return {label:'2B month unknown',risk:false,limit}
    const risk = row.month >= year+'-11'
    return {label:risk ? 'At risk' : legacy ? 'Check §16(5)' : 'Before cutoff month', risk, limit}
  }

  function identifier(r, sheet, invoice=r.invoice, date=r.date, kind=r.kind) {
    if (!(r.gstin || r.port) || !invoice || !date) return ''
    // A credit note and a debit note may share a number.
    return JSON.stringify([r.gstin,r.port.toUpperCase(),invoice.toUpperCase(),date,sheet,kind])
  }
  function reconcile(files) {
    const repeated = [], superseded = [], unresolved = [], kept = new Map()
    const source = files.flatMap(f => f.rows.map(row=>({...row,month:f.month})))
    source.sort((a,b)=>a.month.localeCompare(b.month) || a.file.localeCompare(b.file) || a.line-b.line)
    for (const r of source) {
      const id = identifier(r,r.sheet)
      if (!id) {
        r.status = 'Incomplete ID · check manually'
        unresolved.push(r)
        kept.set(Symbol(),r)
        continue
      }
      const previous = kept.get(id)
      if (!previous) { kept.set(id,r); continue }
      const differing = moneyFields.some(k=>previous[k]!==r[k])
      const newer = r.isAmendment && (r.month > previous.month || (!r.month && !previous.month))
      const [use,skip] = newer ? [r,previous] : [previous,r]
      kept.set(id,use)
      skip.status = (differing ? 'Conflicting duplicate' : 'Duplicate') + ' · retained '+use.file+' row '+use.line
      if (differing || previous.conflict) use.conflict = true
      repeated.push(skip)
    }

    // Resolve across all statements before applying FY, worksheet or search filters.
    const unique = [...kept.values()]
    const links = new Map(), replaced = new Set()
    for (const r of unique.filter(x=>!x.isAmendment)) {
      const id = identifier(r,r.sheet)
      if (id) links.set(id,r)
    }
    for (const r of unique.filter(x=>x.isAmendment)) {
      const base = amended.get(r.sheet) || r.sheet
      const current = identifier(r,base)
      const old = identifier(r,base,r.oldNo,r.oldDate,r.oldKind)
      const lookup = old || (base.startsWith('IMPG') ? current : '')
      const original = links.get(lookup)
      if (original && (!original.month || !r.month || original.month <= r.month)) {
        r.status = 'Amended · replaces '+ (original.month ? monthLabel(original.month)+' · ' : '')+original.file
        original.status = 'Replaced by '+r.file+' row '+r.line
        superseded.push(original)
        replaced.add(original)
        for (const k of original.links || []) if (links.get(k) === original) links.set(k,r)
        r.links = [...new Set([...(original.links||[]),lookup,current].filter(Boolean))]
      } else {
        r.status = 'Amended · original not matched'
        if (!unresolved.includes(r)) unresolved.push(r)
        r.links = [lookup,current].filter(Boolean)
      }
      for (const k of r.links) links.set(k,r)
    }
    const rows = unique.filter(r=>!replaced.has(r))
    for (const r of rows) {
      if (r.conflict) r.status = [r.status,'Duplicate amounts differ'].filter(Boolean).join(' · ')
      if (r.kind==='Unknown note') r.status = [r.status,'Check note type'].filter(Boolean).join(' · ')
      Object.assign(r,riskFor(r))
    }
    return {rows, repeated, superseded, unresolved:unresolved.filter(r=>!replaced.has(r))}
  }
  return {parseFile, reconcile, moneyFields, fyFor, fyLabel, dateLabel, monthLabel, stmtMonth}
})()

