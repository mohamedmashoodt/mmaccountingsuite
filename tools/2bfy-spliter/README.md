# 2B FY Splitter

A browser-based GSTR-2B review tool. Upload multiple Excel (`.xlsx`, `.xls`) or CSV exports into each of the two file groups, choose the target FY start year, and flag invoices whose invoice date is outside that FY. Search, filter by source group, and export flagged rows to CSV.

## Run locally

Open `index.html` in a modern browser. Excel workbook reading loads SheetJS from jsDelivr and needs internet access. CSV files are read locally. Uploaded file contents are processed in the browser and are not sent to an application server.

## Upload behavior

- Select multiple files at once or drag and drop a group of files. Each file must be smaller than 25 MB.
- The first worksheet in each Excel workbook is read.
- Files in each upload group are combined before the review.
- Invoice dates are assigned to financial years running April to March.
- This checks invoice date only; GSTR-2B availability period and accounting treatment may differ.
- Review flagged rows against source records before using them for compliance decisions.
