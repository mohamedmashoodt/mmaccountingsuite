# 2B FY Splitter

Upload all 12 monthly GSTR-2B Excel (`.xlsx`, `.xls`) or CSV exports for one financial year in a single batch. The tool checks invoice dates and lists bills whose dates fall outside the selected FY. Search the flagged rows and export them as CSV.

## Run locally

Open `index.html` in a modern browser. Excel workbook reading loads SheetJS from jsDelivr and needs internet access. CSV files are read locally. Uploaded file contents are processed in the browser and are not sent to an application server.

## Notes

- Select multiple files at once or drag and drop them together. Each file must be smaller than 25 MB.
- The first worksheet in each Excel workbook is read.
- Invoice dates are assigned to financial years running April to March.
- This checks invoice date only; GSTR-2B availability period and accounting treatment may differ.
- Review flagged rows against source records before using them for compliance decisions.
