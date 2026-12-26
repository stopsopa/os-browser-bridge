# automation was moved

Everything which lived in this directory (examples `exampleNNN_*.ts`, `example.all.sh`, `lib`, `mot`, `pdf`,
`prototype001`, `raw_claude`, `test`, docs) and `telegram-test.ts` from the root of this project was moved to
the directory `automation` of the project `STOPSOPA__job-offers`:

    __linked/STOPSOPA__job-offers/automation

What stayed in this project, because the bridge server needs it:

- `server/uploadServer.ts` and `server/uploads.ts` - server side of file uploads (was `automation/lib/uploadServer.ts`)
- `server/public/automation/*.html` - test pages of the examples, served at http://127.0.0.1:4364/automation/
