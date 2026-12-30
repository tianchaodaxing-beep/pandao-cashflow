# Cash flow budget planner

[简体中文](README.md) · English

Forecast the daily account balance, find mid-month cash gaps that month-end figures hide, and test late receipts or postponed payments.

Runs in your browser on this device. No sign-up and no paid API. The demo data is fictional.

[Use online](https://tianchaodaxing-beep.github.io/pandao-cashflow/) · [Download](https://github.com/tianchaodaxing-beep/pandao-cashflow/releases/latest) · [All tools](https://github.com/tianchaodaxing-beep/pandao-open-tools)

![Preview](docs/preview.png)

## Getting started

Download the release archive, unzip it and open `index.html`. On Windows you can also double-click `启动工具.cmd`. Keep the whole folder; copying only the HTML file will not work.

**Daily forecast**

- Dated entries: enter the opening balance, safety reserve and each dated receipt or payment, or import a spreadsheet with Date, Type, Item and Amount.
- Cash dashboard: the solid blue line is on-time receipts, the dashed orange line is the scenario, and red shading marks days below the reserve. Hover to read any day.
- Scenarios: delay all receipts by 0, 7, 15, 30 or a custom number of days, and postpone single payments.
- Import and export: Excel, CSV, an A4 decision sheet and a local JSON backup.

Balances are end-of-day. Entries before the start date are treated as part of the opening balance. Amounts that move past the end date are left out of the closing balance and listed under the chart. Wages, social insurance and tax are never suggested for postponement.

**Monthly budget**

1. Enter the opening balance, the minimum reserve and one currency.
2. Edit or import month, expected income and expected expense. Months use YYYY-MM.
3. Results recalculate live; the net cash flow curve marks every deficit month.
4. Use Copy finance summary for a finance chat, or Print for an A4 budget sheet.

## Files and data

Spreadsheets may be `.xlsx`, `.xls`, `.csv` or `.tsv`; only the first worksheet is read. One file holds at most 20,000 rows and 10 MB.

Input is processed on this device and is never uploaded by the tool; external feedback links open GitHub. You keep the exported files. This version does not save input automatically, so export what you need before closing.

## Scope

The budget spans at most 36 months. Missing months show zero income and zero expense; duplicate months are merged. The result is the budget you entered, not money actually received.

## Development and licence

Run `npm test` with Node.js 20 or newer. The page itself needs no Node.js and no dependencies.

1.1.0 rebuilds the interface and the maths: results recalculate live, the demo badge hides as soon as you edit, three cross-market presets and a one-step undo are added, and A4 white-paper printing is supported.

Free for personal and non-commercial use. Commercial use requires a separate written licence from [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com). See [the licence](LICENSE).

Releases up to 1.0.5 keep the licence they shipped with. The spreadsheet library licence is in [third-party notices](THIRD_PARTY_NOTICES.md).

## Feedback and custom work

[Open an issue or a custom request](https://github.com/tianchaodaxing-beep/pandao-cashflow/issues)
