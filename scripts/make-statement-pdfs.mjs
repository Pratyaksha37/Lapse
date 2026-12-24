// Generates synthetic bank-statement PDFs for tests (no real data).
// Usage: node scripts/make-statement-pdfs.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

// PDF standard security handler, revision 2 (RC4, 40-bit): enough to test password prompts.
const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
const md5 = (...parts) => createHash('md5').update(Buffer.concat(parts)).digest();
function rc4(key, data) {
  const S = [...Array(256).keys()];
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 255;
    [S[i], S[j]] = [S[j], S[i]];
  }
  const out = Buffer.alloc(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255;
    j = (j + S[i]) & 255;
    [S[i], S[j]] = [S[j], S[i]];
    out[n] = data[n] ^ S[(S[i] + S[j]) & 255];
  }
  return out;
}
const padPw = (pw) => Buffer.concat([Buffer.from(pw, 'latin1'), PAD]).subarray(0, 32);
function security(password, id) {
  const P = Buffer.alloc(4);
  P.writeInt32LE(-44);
  const O = rc4(md5(padPw(password + '-owner')).subarray(0, 5), padPw(password));
  const key = md5(padPw(password), O, P, id).subarray(0, 5);
  const U = rc4(key, PAD);
  return { key, dict: `<< /Filter /Standard /V 1 /R 2 /O <${O.toString('hex')}> /U <${U.toString('hex')}> /P -44 >>` };
}
function objKey(key, num) {
  const n = Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0]);
  return md5(key, n).subarray(0, 10);
}

const OUT = join(process.cwd(), 'tests', 'fixtures', 'statements');

/** Minimal PDF writer: pages of positioned Helvetica text lines. */
function pdf(pages, { width = 842, height = 595, password } = {}) {
  const objs = [];
  const add = (s) => (objs.push(s), objs.length);
  const catalog = add('');
  const pagesObj = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const items of pages) {
    const esc = (t) => t.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const stream = items.map(([x, y, t, size = 8]) => `BT /F1 ${size} Tf ${x} ${height - y} Td (${esc(t)}) Tj ET`).join('\n');
    const content = add({ stream: Buffer.from(stream, 'latin1') });
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const id = randomBytes(16);
  const sec = password ? security(password, id) : undefined;
  const encrypt = sec ? add(sec.dict) : undefined;
  const chunks = [Buffer.from('%PDF-1.4\n', 'latin1')];
  let size = chunks[0].length;
  const push = (b) => (chunks.push(b), (size += b.length));
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(size);
    if (typeof o === 'string') {
      push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1'));
    } else {
      const data = sec ? rc4(objKey(sec.key, i + 1), o.stream) : o.stream;
      push(Buffer.from(`${i + 1} 0 obj\n<< /Length ${data.length} >>\nstream\n`, 'latin1'));
      push(data);
      push(Buffer.from('\nendstream\nendobj\n', 'latin1'));
    }
  });
  const xref = size;
  let tail = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  tail += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]${encrypt ? ` /Encrypt ${encrypt} 0 R` : ''} >>\nstartxref\n${xref}\n%%EOF\n`;
  push(Buffer.from(tail, 'latin1'));
  return Buffer.concat(chunks);
}

const money = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---- HDFC-style: one table, dd/mm/yy, withdrawal and deposit columns ----
function hdfc() {
  const cols = { date: 30, narr: 90, ref: 380, vdate: 470, wd: 540, dep: 630, bal: 720 };
  const txns = [
    ['01/08/26', 'SALARY AUG ACME TECHNOLOGIES PVT LTD', '', 85000],
    ['03/08/26', 'IMPS-621512345678-RENT AUGUST-LANDLORD', 15000, ''],
    ['05/08/26', 'UPI-NETFLIX-NETFLIXUPI@HDFCBANK-AUTOPAY-621700112233', 199, ''],
    ['09/08/26', 'UPI-SWIGGY-SWIGGY@ICICI-621800998877', 342.5, ''],
    ['12/08/26', 'ACH D- SPOTIFY INDIA-SI0012345', 119, ''],
    ['14/08/26', 'NACH DR FITLIFE GYM QTR-NACH00099', 2999, ''],
    ['18/08/26', 'BESCOM ELECTRICITY BILL 1101234', 1234, ''],
    ['01/09/26', 'SALARY SEP ACME TECHNOLOGIES PVT LTD', '', 85000],
    ['03/09/26', 'IMPS-624612345678-RENT SEPT-LANDLORD', 15000, ''],
    ['05/09/26', 'UPI-NETFLIX-NETFLIXUPI@HDFCBANK-AUTOPAY-624800112233', 199, ''],
    ['12/09/26', 'ACH D- SPOTIFY INDIA-SI0012345', 119, ''],
    ['17/09/26', 'BESCOM ELECTRICITY BILL 1101234', 980, ''],
    ['21/09/26', 'UPI-SWIGGY-SWIGGY@ICICI-625400998877', 518, ''],
    ['01/10/26', 'SALARY OCT ACME TECHNOLOGIES PVT LTD', '', 85000],
    ['03/10/26', 'IMPS-627612345678-RENT OCT-LANDLORD', 15000, ''],
    ['06/10/26', 'UPI-NETFLIX-NETFLIXUPI@HDFCBANK-AUTOPAY-627900112233', 199, ''],
    ['12/10/26', 'ACH D- SPOTIFY INDIA-SI0012345', 119, ''],
    ['15/10/26', 'UPI-AMAZON PAY-AMAZONPAY@APL-628800776655', 1499, ''],
    ['19/10/26', 'BESCOM ELECTRICITY BILL 1101234', 1560, ''],
    ['01/11/26', 'SALARY NOV ACME TECHNOLOGIES PVT LTD', '', 85000],
    ['03/11/26', 'IMPS-630712345678-RENT NOV-LANDLORD', 15000, ''],
    ['04/11/26', 'UPI/AUTOPAY/OPENAI LLC/OPENAI@AXL/630800445566', 399, ''],
    ['05/11/26', 'UPI-NETFLIX-NETFLIXUPI@HDFCBANK-AUTOPAY-630900112233', 199, ''],
    ['12/11/26', 'ACH D- SPOTIFY INDIA-SI0012345', 119, ''],
    ['14/11/26', 'NACH DR FITLIFE GYM QTR-NACH00099', 2999, ''],
    ['20/11/26', 'REFUND SWIGGY ORDER 8812', '', 120],
  ];
  const page = (rows, withHeader) => {
    const items = [[30, 30, 'HDFC BANK  Statement of account', 11], [30, 46, 'Account No : XXXXXXXX1234   Period : 01/08/2026 To 30/11/2026']];
    let y = 80;
    if (withHeader) {
      for (const [k, label] of Object.entries({ date: 'Date', narr: 'Narration', ref: 'Chq./Ref.No.', vdate: 'Value Dt', wd: 'Withdrawal Amt.', dep: 'Deposit Amt.', bal: 'Closing Balance' })) items.push([cols[k], y, label]);
      y += 18;
    }
    for (const r of rows) {
      items.push([cols.date, y, r.date], [cols.narr, y, r.narr], [cols.ref, y, r.ref], [cols.vdate, y, r.date]);
      if (r.wd !== '') items.push([cols.wd, y, money(r.wd)]);
      if (r.dep !== '') items.push([cols.dep, y, money(r.dep)]);
      items.push([cols.bal, y, money(r.bal)]);
      y += 14;
    }
    items.push([30, 570, 'This is a computer generated statement.']);
    return items;
  };
  let bal = 50000;
  const rows = txns.map(([date, narr, wd, dep], i) => {
    bal = bal - (wd || 0) + (dep || 0);
    return { date, narr, ref: `0000${600000 + i}`, wd, dep, bal };
  });
  return pdf([page(rows.slice(0, 16), true), page(rows.slice(16), true)]);
}

// ---- SBI-style: dd Mon yyyy, debit/credit columns, wrapped descriptions ----
function sbi() {
  const cols = { tdate: 30, vdate: 100, desc: 170, ref: 420, dr: 520, cr: 610, bal: 700 };
  const txns = [
    ['2 Jul 2026', ['BY TRANSFER-NEFT*SALARY JUL'], '', 62000],
    ['7 Jul 2026', ['TO TRANSFER-UPI/DR/618812345678/', 'YOUTUBE PREMIUM/GOOGLEPLAY/AUTOPAY'], 139, ''],
    ['15 Jul 2026', ['TO TRANSFER-UPI/DR/619612345678/', 'ZOMATO/ZOMATO@HDFC'], 410, ''],
    ['2 Aug 2026', ['BY TRANSFER-NEFT*SALARY AUG'], '', 62000],
    ['7 Aug 2026', ['TO TRANSFER-UPI/DR/621912345678/', 'YOUTUBE PREMIUM/GOOGLEPLAY/AUTOPAY'], 139, ''],
    ['10 Aug 2026', ['DEBIT-ACHDr HDFCLIFE INSURANCE', 'PREMIUM POLICY 99887'], 4500, ''],
    ['2 Sep 2026', ['BY TRANSFER-NEFT*SALARY SEP'], '', 62000],
    ['7 Sep 2026', ['TO TRANSFER-UPI/DR/625012345678/', 'YOUTUBE PREMIUM/GOOGLEPLAY/AUTOPAY'], 139, ''],
    ['22 Sep 2026', ['TO TRANSFER-UPI/DR/626512345678/', 'ZOMATO/ZOMATO@HDFC'], 275, ''],
  ];
  let bal = 20000;
  const pages = [[], []];
  const header = (items) => {
    items.push([30, 30, 'State Bank of India - Account Statement', 11]);
    for (const [k, label] of Object.entries({ tdate: 'Txn Date', vdate: 'Value Date', desc: 'Description', ref: 'Ref No./Cheque No.', dr: 'Debit', cr: 'Credit', bal: 'Balance' })) items.push([cols[k], 70, label]);
  };
  header(pages[0]);
  header(pages[1]);
  let y = 90;
  txns.forEach(([date, desc, dr, cr], i) => {
    const items = i < 5 ? pages[0] : pages[1];
    if (i === 5) y = 90;
    bal = bal - (dr || 0) + (cr || 0);
    items.push([cols.tdate, y, date], [cols.vdate, y, date], [cols.desc, y, desc[0]], [cols.ref, y, `TRF${100200 + i}`]);
    if (dr !== '') items.push([cols.dr, y, money(dr)]);
    if (cr !== '') items.push([cols.cr, y, money(cr)]);
    items.push([cols.bal, y, money(bal)]);
    y += 12;
    for (const more of desc.slice(1)) {
      items.push([cols.desc, y, more]);
      y += 12;
    }
    y += 4;
  });
  return pdf(pages);
}

// ---- No table header: Dr/Cr markers on each line ----
function plain(password) {
  const lines = [
    '05-06-2026  JIOHOTSTAR SUBSCRIPTION AUTOPAY  299.00 Dr  41,200.00',
    '11-06-2026  CASH DEPOSIT BRANCH  5,000.00 Cr  46,200.00',
    '05-07-2026  JIOHOTSTAR SUBSCRIPTION AUTOPAY  299.00 Dr  45,901.00',
    '19-07-2026  POS 4521XXXX RELIANCE FRESH  1,876.40 Dr  44,024.60',
    '05-08-2026  JIOHOTSTAR SUBSCRIPTION AUTOPAY  299.00 Dr  43,725.60',
  ];
  return pdf([[[30, 30, 'Kotak-style mini statement', 11], ...lines.map((l, i) => [30, 70 + i * 14, l])]], { password });
}

// ---- Not a statement ----
function notStatement() {
  return pdf([[[30, 40, 'Meeting notes', 12], [30, 70, 'Discuss the Q3 roadmap and hiring plan.'], [30, 84, 'No numbers here.']]]);
}

writeFileSync(join(OUT, 'hdfc-style.pdf'), hdfc());
writeFileSync(join(OUT, 'sbi-style.pdf'), sbi());
writeFileSync(join(OUT, 'plain-drcr.pdf'), plain());
writeFileSync(join(OUT, 'not-a-statement.pdf'), notStatement());
// Banks often protect statements with a password such as name + birth date; this one is "test1234".
writeFileSync(join(OUT, 'protected.pdf'), plain('test1234'));
console.log('wrote', OUT);
