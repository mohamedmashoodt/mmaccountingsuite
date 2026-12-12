# 2B FY Splitter

A browser-based GSTR-2B review tool. Upload two Excel (`.xlsx`, `.xls`) or CSV files, choose the target FY start year, and flag invoice rows whose invoice date is outside that FY. Search, filter by source file, and export flagged rows to CSV.

## Run locally

Open `index.html` in a modern browser. Excel workbook reading loads SheetJS from jsDelivr and needs internet access. CSV files are read locally. Uploaded file contents are processed in the browser and are not sent to an application server.

## Notes

- The first worksheet in each Excel workbook is read.
- Invoice dates are assigned to financial years running April to March.
- This checks invoice date only; GSTR-2B availability period and accounting treatment may differ.
- Review flagged rows against source records before using them for compliance decisions.
