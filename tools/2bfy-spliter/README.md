# 2B FY Splitter

Upload monthly GSTR-2B Excel (.xlsx or .xls) or CSV exports in a batch. Choose whether to list invoice dates within or outside the selected FY. The result includes tax totals for the selected FY filter, searchable invoice detail, and a CSV export.

## Run locally

Open the index.html in this tool folder in a modern browser. Excel reading loads SheetJS from jsDelivr and needs internet access. Uploaded file contents are processed in the browser.

## How the report works

- Choose files together or drag them onto the tool. The limit is 25 MB per file.
- For GSTR-2B Excel exports, the tool reads B2B and subsequent detail sheets. Use the worksheet filter to review one sheet. Amended records use the revised document date. CSV files use their single table.
- Invoice dates are assigned to financial years running from April through March. The GSTR-2B statement month can differ from the invoice month.
- Counts are document rows. Reported amounts are totaled per source sheet for the selected FY filter, independent of text search. The figures are source amounts before any netting of notes, amendments, reversals or rejected entries.
