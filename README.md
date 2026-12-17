# MM Accounting Suite

[Open the suite](https://mohamedmashoodt.github.io/mmaccountingsuite/)

- [Excel to Tally XML](tools/business/index.html#tally) works with double-entry workbooks, debit and credit ledger pairs and bank movements with counter ledgers. Use the supplied templates. Match the column headings and ledgers, then resolve errors before exporting. The accounting voucher format follows [Tally's sample XML](https://help.tallysolutions.com/sample-xml/). Test in a backup company. Stock, GST return fields, bill allocations and live posting are outside the export.
- [GST invoice generator](tools/business/index.html#invoice) prepares domestic forward-charge invoices. Review the GST split and applicable rates. Download Excel, save a local JSON draft or choose Save as PDF in the print dialog. Handle any e-invoice or e-way bill requirements separately.
- [GST calculator](tools/business/index.html#gst) works forward or backward with quantities and discounts. It rounds to paise per line and assigns a residual paisa to SGST or UTGST for a local split.
- [HSN and SAC finder](tools/business/index.html#codes) uses the [GST Portal directory](https://tutorial.gst.gov.in/downloads/HSN_SAC.xlsx) dated 8 December 2026. Codes are normalised for whitespace and leading zeros. The tool keeps alternate descriptions and supports replacing the master for the current session. Confirm classifications and rates separately.
- [GSTIN checker](tools/business/index.html#gstin) checks PAN-based format and check digits, matches locally supplied names and counts duplicates. Verify active status via [Search Taxpayer](https://services.gst.gov.in/services/searchtp).

- [2B FY Splitter](tools/2bfy-splitter/) reviews monthly GSTR-2B statements for one financial year. Append files, review exceptions, and export documents and supplier totals to Excel.
- [2B to Tally Journal](tools/2b-to-journal/) converts regular bank charge invoices to the Other Transactions double-entry template. It uses the trade or legal name as the credit ledger for each GSTIN. Edit the names to match Tally and review the preview before exporting. Use a separate batch per tax rate. The invoice number is repeated on every line as Voucher No. There is no separate reference column.
- [Tally XML Cleaner](https://mohamedmashoodt.github.io/tally-xml-cleaner/) cleans Tally XML files.

For local use, download the repository and open index.html in a modern browser. Keep the folders together. The built-in tools share the local SheetJS library and process files on your device. External links open separate services. Download your results or save your invoice draft before closing the page.

