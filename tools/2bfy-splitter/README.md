# 2B FY Splitter

[Open the tool](https://mohamedmashoodt.github.io/mmaccountingsuite/tools/2bfy-splitter/) or open index.html from this folder after downloading the repository. Files are read locally. The hosted version uses a Web Worker for parsing. Opening the local HTML directly uses the same parser on the main thread because local worker support varies.

## Review a year

1. Choose monthly GSTR-2B XLSX, XLS or CSV exports for one recipient. Add further batches as needed. Each file can be up to 25 MB. Remove a file to recalculate from the remaining statements.
2. Check the month beside each file. The tool recognizes standalone MMYYYY, YYYYMM and YYYY-MM periods in filenames and ignores eight-digit download dates. Missing or ambiguous periods need manual selection. Coverage counts distinct statement months. Files outside that range are flagged but remain in the review.
3. Select the April to March FY, document date filter and optional worksheet. The default is the current FY on the device. Open each document for tax details and source references.
4. Use search, the ITC filters and the credit note switch. These affect document values, both summaries and the XLSX report, including rows beyond the current page. Review notes and excluded document references cover the entire batch.

## How figures are calculated

- For GST portal workbooks, the supported tables are B2B, B2BA, B2B-CDNR, B2B-CDNRA, CDNR, CDNRA, ECO, ECOA, ISD, ISDA, IMPG, IMPGA, IMPGSEZ and IMPGSEZA. Summary, rejected, reversal and [DNR/DNRA reversal tabs](https://tutorial.gst.gov.in/userguide/returns/Manual_gstr2b.htm) are excluded. Other workbook layouts use recognised document headers. For CSV use a single detail table. A CSV without sheet labels cannot identify unlabeled reversal or rejected records.
- File identity uses name and byte size. Replacement requires removal first. For documents the key is supplier GSTIN, document number, date and source sheet, with a separate identity for credit and debit notes and a port for imports. Incomplete identities remain for review. Use one recipient per batch. Different GSTINs in standard filenames are blocked.
- The earliest known occurrence is preferred for an ordinary duplicate, the latest for an amendment. Conflicting amounts are flagged. Compare the source files if there are split lines or conflicting values. The tool expects one row per document. No order can be inferred reliably for missing or equal statement months.
- A matched revision supersedes its original before filtering, including when its FY changes. The original number and date are read only for matching. A revised row with no matched original stays visible for manual review. Inspect the excluded references and warnings before relying on totals.
- Totals add integer paise. In net mode credit notes reduce value and taxes once, including amounts already negative. Untyped notes use reported signs and are flagged. Missing values are blank. Totals include documents marked unavailable or reverse charge and are not a measure of claimable credit.
- XLSX exports keep identifiers and supplier names as literal text. Amounts are numeric rupees. Dates in the document report use ISO text to avoid locale conversions.

## ITC timing is advisory

The tool screens invoice and debit note dates against the statement month. November of the cutoff year and later are flagged for review. An earlier statement does not prove that a claim was filed in time. Section 16(4) generally uses 30 November following the document FY or the earlier filing of the relevant annual return. Check actual filing dates, earlier claims and applicable relief, including §16(5) for FY 2017–18 through 2020–21 (return filed by 30 November 2021) and §16(6) for qualifying registration revocations. Credit notes are reviewed separately under §34. No automatic eligibility finding is made for imports or ISD.

See [CBIC Circular 237/31/2024-GST](https://cbic-gst.gov.in/pdf/circular-237-31-2024-GST.pdf) and the [CGST Act](https://upload.indiacode.nic.in/showfile?actid=AC_CEN_2_2_00042_201712_1517807328102&filename=a2017-12.pdf&type=actfile#page=44).

## Offline dependency

SheetJS CE 0.20.3, copyright SheetJS, is bundled as xlsx.full.min.js under the [Apache 2.0 license](SheetJS-LICENSE.txt). The build was obtained from the npm mirror @e965/xlsx@0.20.3 after checking its package integrity. SHA-256 of the bundled script is cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41.

