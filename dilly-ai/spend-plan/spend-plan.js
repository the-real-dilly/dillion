"use strict";
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  // Embedded authentic datasets from the-real-dilly/spend-plan
  const DEMO_AMEX_CSV = "Date,Description,Amount\n03/02/2026,COSTCO WHSE #196,68.96\n03/02/2026,CAFE LUNA 247,27.17\n03/02/2026,BEST BUY2271,126.57\n03/03/2026,WHOLE FOODS MKT #619,52.05\n03/05/2026,NETFLIX.COM,15.49\n03/05/2026,WHOLE FOODS MKT #544,74.84\n03/05/2026,DOORDASH*ORDER 673,38.46\n03/08/2026,CHIPOTLE ONLINE 205,28.85\n03/09/2026,SPOTIFY USA,10.99\n03/10/2026,CHIPOTLE ONLINE 481,8.99\n03/11/2026,WHOLE FOODS MKT #192,89.72\n03/11/2026,UBER *TRIP 394,38.84\n03/13/2026,WHOLE FOODS MKT #946,91.33\n03/13/2026,STARBUCKS STORE 677,7.44\n03/14/2026,VERIZON WIRELESS,82.40\n03/14/2026,BEST BUY6140,66.30\n03/16/2026,SHELL OIL 220,34.08\n03/16/2026,TARGET9137,100.35\n03/16/2026,CVS PHARMACY 4471,9.93\n03/18/2026,CHIPOTLE ONLINE 608,32.90\n03/19/2026,CAFE LUNA 895,17.88\n03/20/2026,COMCAST XFINITY,69.99\n03/21/2026,WHOLE FOODS MKT #745,98.27\n03/24/2026,CAFE LUNA 470,17.29\n03/24/2026,SHELL OIL 875,25.76\n03/27/2026,CHIPOTLE ONLINE 815,36.97\n03/27/2026,ONLINE PAYMENT THANK YOU,-937.44\n03/28/2026,STARBUCKS STORE 688,17.31\n04/02/2026,COSTCO WHSE #818,62.68\n04/03/2026,COSTCO WHSE #797,120.06\n04/03/2026,CAFE LUNA 511,27.53\n04/05/2026,NETFLIX.COM,15.49\n04/05/2026,CHIPOTLE ONLINE 938,22.65\n04/06/2026,DOORDASH*ORDER 823,22.03\n04/08/2026,DOORDASH*ORDER 799,41.25\n04/09/2026,SPOTIFY USA,10.99\n04/09/2026,TRADER JOE'S #833,71.21\n04/10/2026,CHIPOTLE ONLINE 254,8.40\n04/11/2026,DELTA AIR LINES,412.00\n04/13/2026,CHIPOTLE ONLINE 337,32.00\n04/13/2026,AMAZON.COM*4122,27.56\n04/14/2026,VERIZON WIRELESS,82.40\n04/16/2026,COSTCO WHSE #455,30.53\n04/16/2026,STARBUCKS STORE 596,39.07\n04/16/2026,AMAZON.COM*8219,41.05\n04/17/2026,CITY PARKING 857,11.65\n04/20/2026,COMCAST XFINITY,69.99\n04/20/2026,CITY PARKING 917,36.40\n04/20/2026,CVS PHARMACY 4471,12.24\n04/21/2026,UBER *TRIP 508,28.31\n04/21/2026,TARGET1861,32.54\n04/22/2026,TRADER JOE'S #463,46.82\n04/23/2026,WHOLE FOODS MKT #605,34.60\n04/23/2026,CHIPOTLE ONLINE 369,16.56\n04/24/2026,CHIPOTLE ONLINE 529,26.92\n04/25/2026,DOORDASH*ORDER 228,33.31\n04/27/2026,ONLINE PAYMENT THANK YOU,-940.59\n05/01/2026,TRADER JOE'S #252,99.05\n05/01/2026,STARBUCKS STORE 876,26.65\n05/03/2026,TRADER JOE'S #716,68.79\n05/05/2026,NETFLIX.COM,15.49\n05/05/2026,STARBUCKS STORE 812,39.66\n05/06/2026,DOORDASH*ORDER 271,19.58\n05/07/2026,WHOLE FOODS MKT #218,123.08\n05/07/2026,CHIPOTLE ONLINE 645,27.20\n05/07/2026,BEST BUY1031,86.09\n05/09/2026,SPOTIFY USA,10.99\n05/12/2026,TRADER JOE'S #591,82.19\n05/12/2026,DOORDASH*ORDER 751,14.14\n05/12/2026,CITY PARKING 457,55.80\n05/14/2026,VERIZON WIRELESS,82.40\n05/15/2026,UBER *TRIP 182,19.80\n05/16/2026,BEST BUY6636,131.55\n05/17/2026,CHIPOTLE ONLINE 925,14.81\n05/18/2026,CAFE LUNA 857,37.94\n05/20/2026,COMCAST XFINITY,69.99\n05/20/2026,WHOLE FOODS MKT #247,39.45\n05/20/2026,SHELL OIL 581,18.64\n05/20/2026,AMAZON.COM*2964,147.19\n05/23/2026,CHIPOTLE ONLINE 630,25.20\n05/24/2026,CVS PHARMACY 4471,29.00\n05/25/2026,STARBUCKS STORE 128,37.39\n05/26/2026,TRADER JOE'S #858,57.65\n05/27/2026,CAFE LUNA 365,12.94\n05/27/2026,ONLINE PAYMENT THANK YOU,-1091.21\n06/01/2026,CAFE LUNA 992,12.99\n06/03/2026,TRADER JOE'S #511,111.26\n06/04/2026,CHIPOTLE ONLINE 128,15.33\n06/05/2026,NETFLIX.COM,15.49\n06/05/2026,DOORDASH*ORDER 613,14.86\n06/05/2026,SHELL OIL 584,39.34\n06/06/2026,WHOLE FOODS MKT #842,45.79\n06/06/2026,SHELL OIL 669,12.03\n06/09/2026,SPOTIFY USA,10.99\n06/11/2026,WHOLE FOODS MKT #128,44.93\n06/13/2026,TRADER JOE'S #925,101.46\n06/14/2026,VERIZON WIRELESS,82.40\n06/14/2026,COSTCO WHSE #946,94.74\n06/16/2026,AMAZON.COM*1930,53.29\n06/17/2026,DOORDASH*ORDER 365,27.32\n06/18/2026,CHIPOTLE ONLINE 162,42.31\n06/20/2026,COMCAST XFINITY,69.99\n06/21/2026,TRADER JOE'S #773,133.00\n06/21/2026,DOORDASH*ORDER 569,32.16\n06/24/2026,CAFE LUNA 946,42.63\n06/25/2026,CHIPOTLE ONLINE 644,11.23\n06/25/2026,TARGET1691,127.66\n06/26/2026,CITY PARKING 630,35.01\n06/26/2026,BEST BUY8408,97.77\n06/26/2026,CVS PHARMACY 4471,33.03\n06/27/2026,STARBUCKS STORE 993,23.05\n06/27/2026,ONLINE PAYMENT THANK YOU,-925.35\n06/28/2026,CHIPOTLE ONLINE 723,5.16\n07/03/2026,DOORDASH*ORDER 246,15.38\n07/03/2026,SHELL OIL 907,20.20\n07/03/2026,CVS PHARMACY 4471,30.39\n07/04/2026,CHIPOTLE ONLINE 578,14.00\n07/05/2026,NETFLIX.COM,15.49\n07/05/2026,STARBUCKS STORE 507,41.28\n07/05/2026,TARGET5237,75.64\n07/07/2026,COSTCO WHSE #383,78.66\n07/07/2026,CHIPOTLE ONLINE 783,39.13\n07/08/2026,CHIPOTLE ONLINE 823,22.69\n07/08/2026,DELTA AIR LINES,538.20\n07/09/2026,SPOTIFY USA,10.99\n07/10/2026,CAFE LUNA 447,22.27\n07/10/2026,SHELL OIL 186,22.01\n07/11/2026,COSTCO WHSE #926,81.54\n07/11/2026,DOORDASH*ORDER 426,8.78\n07/14/2026,VERIZON WIRELESS,82.40\n07/14/2026,DOORDASH*ORDER 119,18.86\n07/16/2026,MARRIOTT HOTEL,640.00\n07/17/2026,WHOLE FOODS MKT #815,86.60\n07/17/2026,SHELL OIL 897,17.90\n07/20/2026,COMCAST XFINITY,69.99\n07/20/2026,TRADER JOE'S #672,127.99\n07/22/2026,CAFE LUNA 551,33.83\n07/25/2026,WHOLE FOODS MKT #960,78.12\n07/25/2026,BEST BUY9434,99.02\n07/26/2026,TRADER JOE'S #224,71.94\n07/27/2026,CAFE LUNA 439,26.21\n07/27/2026,BEST BUY6358,30.70\n07/27/2026,ONLINE PAYMENT THANK YOU,-973.34\n08/01/2026,WHOLE FOODS MKT #722,123.90\n08/02/2026,CHIPOTLE ONLINE 396,23.27\n08/02/2026,SHELL OIL 172,39.65\n08/03/2026,WHOLE FOODS MKT #370,124.63\n08/03/2026,BEST BUY 1182,899.99\n08/04/2026,CHIPOTLE ONLINE 377,19.23\n08/05/2026,NETFLIX.COM,15.49\n08/05/2026,UBER *TRIP 541,17.00\n08/06/2026,STARBUCKS STORE 356,6.51\n08/07/2026,STARBUCKS STORE 850,25.73\n08/09/2026,SPOTIFY USA,10.99\n08/09/2026,TRADER JOE'S #111,65.98\n08/09/2026,CHIPOTLE ONLINE 626,24.47\n08/10/2026,CAFE LUNA 208,31.99\n08/10/2026,BEST BUY4968,116.36\n08/13/2026,CVS PHARMACY 4471,34.93\n08/14/2026,VERIZON WIRELESS,82.40\n08/17/2026,CAFE LUNA 772,25.30\n08/17/2026,AMAZON.COM*8527,44.32\n08/20/2026,COMCAST XFINITY,69.99\n08/21/2026,COSTCO WHSE #527,131.79\n08/21/2026,CAFE LUNA 618,17.62\n08/22/2026,CHIPOTLE ONLINE 335,19.05\n08/22/2026,TARGET8304,18.51\n08/26/2026,TRADER JOE'S #736,42.47\n08/27/2026,COSTCO WHSE #826,54.70\n08/27/2026,CHIPOTLE ONLINE 514,45.57\n08/27/2026,SHELL OIL 781,50.22\n08/27/2026,ONLINE PAYMENT THANK YOU,-1289.05";
  const DEMO_CHASE_CSV = "Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n06/01/2025,06/02/2025,TRADER JOE'S #123,Groceries,Sale,-58.02,\n06/03/2025,06/04/2025,UBER TRIP,Travel,Sale,-22.15,\n06/04/2025,06/05/2025,CVS PHARMACY #1234,Health,Sale,-18.40,\n06/06/2025,06/07/2025,AUTOPAY PAYMENT - THANK YOU,Payment,Payment,600.00,\n06/09/2025,06/10/2025,CHIPOTLE ONLINE,Restaurants,Sale,-14.75,";
  const DEFAULT_RULES = [{"id": "r0", "pattern": "WHOLE FOODS", "category": "Groceries"}, {"id": "r1", "pattern": "TRADER JOE", "category": "Groceries"}, {"id": "r2", "pattern": "WEGMANS", "category": "Groceries"}, {"id": "r3", "pattern": "KROGER", "category": "Groceries"}, {"id": "r4", "pattern": "SAFEWAY", "category": "Groceries"}, {"id": "r5", "pattern": "ALDI", "category": "Groceries"}, {"id": "r6", "pattern": "COSTCO", "category": "Groceries"}, {"id": "r8", "pattern": "DOORDASH", "category": "Restaurants"}, {"id": "r9", "pattern": "UBEREATS", "category": "Restaurants"}, {"id": "r7", "pattern": "GROCERY", "category": "Groceries"}, {"id": "r10", "pattern": "UBER EATS", "category": "Restaurants"}, {"id": "r11", "pattern": "GRUBHUB", "category": "Restaurants"}, {"id": "r12", "pattern": "STARBUCKS", "category": "Restaurants"}, {"id": "r13", "pattern": "CHIPOTLE", "category": "Restaurants"}, {"id": "r14", "pattern": "MCDONALD", "category": "Restaurants"}, {"id": "r15", "pattern": "RESTAURANT", "category": "Restaurants"}, {"id": "r16", "pattern": "CAFE", "category": "Restaurants"}, {"id": "r17", "pattern": "COFFEE", "category": "Restaurants"}, {"id": "r18", "pattern": "UBER", "category": "Transportation"}, {"id": "r19", "pattern": "LYFT", "category": "Transportation"}, {"id": "r20", "pattern": "SHELL", "category": "Transportation"}, {"id": "r21", "pattern": "EXXON", "category": "Transportation"}, {"id": "r22", "pattern": "CHEVRON", "category": "Transportation"}, {"id": "r23", "pattern": "BP \\#", "category": "Transportation"}, {"id": "r24", "pattern": "GAS STATION", "category": "Transportation"}, {"id": "r25", "pattern": "PARKING", "category": "Transportation"}, {"id": "r26", "pattern": "MTA", "category": "Transportation"}, {"id": "r27", "pattern": "TRANSIT", "category": "Transportation"}, {"id": "r28", "pattern": "DELTA", "category": "Travel"}, {"id": "r29", "pattern": "AMERICAN AIR", "category": "Travel"}, {"id": "r30", "pattern": "UNITED AIR", "category": "Travel"}, {"id": "r31", "pattern": "SOUTHWEST", "category": "Travel"}, {"id": "r32", "pattern": "MARRIOTT", "category": "Travel"}, {"id": "r33", "pattern": "HILTON", "category": "Travel"}, {"id": "r34", "pattern": "AIRBNB", "category": "Travel"}, {"id": "r35", "pattern": "EXPEDIA", "category": "Travel"}, {"id": "r36", "pattern": "HOTEL", "category": "Travel"}, {"id": "r37", "pattern": "AIRLINE", "category": "Travel"}, {"id": "r38", "pattern": "AMAZON", "category": "Shopping"}, {"id": "r39", "pattern": "TARGET", "category": "Shopping"}, {"id": "r40", "pattern": "WALMART", "category": "Shopping"}, {"id": "r41", "pattern": "BEST BUY", "category": "Shopping"}, {"id": "r42", "pattern": "EBAY", "category": "Shopping"}, {"id": "r43", "pattern": "ETSY", "category": "Shopping"}, {"id": "r44", "pattern": "VERIZON", "category": "Utilities"}, {"id": "r45", "pattern": "AT\\&T", "category": "Utilities"}, {"id": "r46", "pattern": "T\\-MOBILE", "category": "Utilities"}, {"id": "r47", "pattern": "COMCAST", "category": "Utilities"}, {"id": "r48", "pattern": "XFINITY", "category": "Utilities"}, {"id": "r49", "pattern": "ELECTRIC", "category": "Utilities"}, {"id": "r50", "pattern": "CON EDISON", "category": "Utilities"}, {"id": "r51", "pattern": "WATER DEPT", "category": "Utilities"}, {"id": "r52", "pattern": "NETFLIX", "category": "Entertainment"}, {"id": "r53", "pattern": "SPOTIFY", "category": "Entertainment"}, {"id": "r54", "pattern": "HULU", "category": "Entertainment"}, {"id": "r55", "pattern": "DISNEY\\+", "category": "Entertainment"}, {"id": "r56", "pattern": "APPLE\\.COM/BILL", "category": "Entertainment"}, {"id": "r57", "pattern": "YOUTUBE", "category": "Entertainment"}, {"id": "r58", "pattern": "MOVIE", "category": "Entertainment"}, {"id": "r59", "pattern": "STEAM", "category": "Entertainment"}, {"id": "r60", "pattern": "PHARMACY", "category": "Health"}, {"id": "r61", "pattern": "CVS", "category": "Health"}, {"id": "r62", "pattern": "WALGREENS", "category": "Health"}, {"id": "r63", "pattern": "MEDICAL", "category": "Health"}, {"id": "r64", "pattern": "DENTAL", "category": "Health"}, {"id": "r65", "pattern": "DOCTOR", "category": "Health"}, {"id": "r66", "pattern": "PAYMENT THANK YOU", "category": "Payment/Credit"}, {"id": "r67", "pattern": "AUTOPAY", "category": "Payment/Credit"}, {"id": "r68", "pattern": "ONLINE PAYMENT", "category": "Payment/Credit"}, {"id": "r69", "pattern": "REFUND", "category": "Payment/Credit"}];

  const CAT_COLORS = {
    Groceries: "#10b981",
    Shopping: "#f59e0b",
    Travel: "#a855f7",
    Restaurants: "#f97316",
    Utilities: "#22c55e",
    Transportation: "#38bdf8",
    Entertainment: "#ec4899",
    Health: "#fb7185",
    "Coffee & Cafes": "#fbbf24",
    "Payment/Credit": "#64748b",
    Other: "#94a3b8",
  };

  function catColor(cat) {
    if (CAT_COLORS[cat]) return CAT_COLORS[cat];
    let h = 0;
    for (let i = 0; i < cat.length; i++) h = (h * 31 + cat.charCodeAt(i)) >>> 0;
    const palette = ["#f59e0b", "#38bdf8", "#10b981", "#a855f7", "#f97316", "#ec4899", "#14b8a6"];
    return palette[h % palette.length];
  }

  const fmtMoney = (n) => {
    const neg = n < 0;
    const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (neg ? "-$" : "$") + abs;
  };

  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthKey = (d) => (d || "").slice(0, 7);
  const monthLabel = (k) => {
    const [y, m] = k.split("-");
    return `${MONTH_NAMES[Number(m) - 1] || m} ${y.slice(2)}`;
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Ported from spend-plan/frontend/src/lib/merchant.js
  function normalizeMerchant(description) {
    let s = (description || "").toUpperCase().trim();
    if (!s) return "Unknown";
    const starIdx = s.indexOf("*");
    if (starIdx > 0 && starIdx < s.length - 1) {
      const prefix = s.slice(0, starIdx).trim();
      const suffix = s.slice(starIdx + 1).trim();
      if (["SQ", "SP", "PAYPAL", "TST", "IC*"].includes(prefix) && suffix) s = suffix;
      else s = prefix || suffix;
    }
    s = s.replace(/#\s*\d+\s*$/, "");
    s = s.replace(/\s+\d{3,}\s*$/, "");
    s = s.replace(/\s+\d{1,2}\/\d{1,2}(\/\d{2,4})?\s*$/, "");
    s = s.replace(/[.,\-\s]+$/, "").replace(/\s{2,}/g, " ").trim();
    return s || (description || "").trim() || "Unknown";
  }

  function parseDateISO(raw) {
    const s = (raw || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) {
      const y = m[3].length === 2 ? "20" + m[3] : m[3];
      return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    }
    return s;
  }

  function splitCsvLine(line) {
    const out = [];
    let cur = "";
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === "," && !inQ) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  // Bank-aware CSV parser (Amex positive=spend, Chase negative=spend -> flipped)
  function parseBankCsv(text, filename) {
    const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
    if (lines.length < 2) return [];
    const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
    const isChase = headers.includes("transaction date") || headers.includes("post date");
    const dateIdx = headers.findIndex((h) => ["date", "transaction date", "post date"].includes(h));
    const descIdx = headers.findIndex((h) => ["description", "desc", "memo", "payee", "merchant", "name"].includes(h));
    const amtIdx = headers.findIndex((h) => h === "amount");
    if (dateIdx < 0 || descIdx < 0 || amtIdx < 0) return [];
    const source = isChase ? "Chase CSV" : "Amex CSV";
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      const date = parseDateISO(cols[dateIdx]);
      const description = cols[descIdx] || "";
      const rawAmt = parseFloat((cols[amtIdx] || "").replace(/[$,]/g, ""));
      if (!date || !description || Number.isNaN(rawAmt)) continue;
      const amount = isChase ? -rawAmt : rawAmt;
      rows.push({ date, description, amount, source, file: filename });
    }
    return rows;
  }

  // Count-aware duplicate key: (date, normalized description, rounded cents)
  function dupeKey(row) {
    const norm = row.description.toLowerCase().replace(/\s+/g, " ").trim();
    return `${row.date}|${norm}|${Math.round(row.amount * 100)}`;
  }

  // Ported insights heuristics from spend-plan/frontend/src/dashboards/insights.js
  function detectRecurring(txns) {
    const byM = {};
    txns.forEach((t) => {
      if (t.amount <= 0 || !t.date) return;
      (byM[t.merchant] ||= []).push(t);
    });
    const out = [];
    for (const [merchant, list] of Object.entries(byM)) {
      if (list.length < 2) continue;
      const sorted = list.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
      const avg = sorted.reduce((s, t) => s + t.amount, 0) / sorted.length;
      const maxDev = Math.max(...sorted.map((t) => Math.abs(t.amount - avg)));
      if (avg <= 0 || maxDev / avg > 0.15) continue;
      const gaps = [];
      for (let i = 1; i < sorted.length; i++) {
        gaps.push((new Date(sorted[i].date) - new Date(sorted[i - 1].date)) / 86400000);
      }
      const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const confident = gaps.length >= 2 && gaps.every((g) => Math.abs(g - avgGap) <= 10) && avgGap >= 20 && avgGap <= 40;
      const possible = gaps.length === 1 && avgGap >= 18 && avgGap <= 45;
      if (!confident && !possible) continue;
      out.push({ merchant, amount: avg, count: sorted.length, lastDate: sorted[sorted.length - 1].date, cadenceDays: Math.round(avgGap), confident });
    }
    return out.sort((a, b) => b.amount - a.amount);
  }

  function detectAnomalies(txns, limit = 6) {
    const spend = txns.filter((t) => t.amount > 0);
    const byCat = {};
    spend.forEach((t) => (byCat[t.category] ||= []).push(t.amount));
    const catAvg = {};
    Object.entries(byCat).forEach(([c, arr]) => (catAvg[c] = arr.reduce((a, b) => a + b, 0) / arr.length));
    return spend
      .filter((t) => byCat[t.category].length >= 2 && catAvg[t.category] > 0 && t.amount >= catAvg[t.category] * 2)
      .map((t) => ({ ...t, ratio: t.amount / catAvg[t.category], categoryAvg: catAvg[t.category] }))
      .sort((a, b) => b.ratio - a.ratio)
      .slice(0, limit);
  }

  function spendPace(txns) {
    const byM = {};
    txns.forEach((t) => {
      if (t.amount <= 0 || !t.date) return;
      (byM[monthKey(t.date)] ||= []).push(t);
    });
    const keys = Object.keys(byM).sort();
    if (!keys.length) return null;
    const curKey = keys[keys.length - 1];
    const curList = byM[curKey];
    const spendSoFar = curList.reduce((s, t) => s + t.amount, 0);
    const dayElapsed = Math.max(...curList.map((t) => Number(t.date.slice(8, 10))));
    const [y, m] = curKey.split("-").map(Number);
    const totalDays = new Date(y, m, 0).getDate();
    const projected = dayElapsed > 0 ? (spendSoFar / dayElapsed) * totalDays : spendSoFar;
    const prior = keys.slice(0, -1);
    const priorAvg = prior.length ? prior.reduce((s, k) => s + byM[k].reduce((a, t) => a + t.amount, 0), 0) / prior.length : null;
    return { monthLabel: monthLabel(curKey), spendSoFar, projected, dayElapsed, totalDays, isPartialMonth: dayElapsed < totalDays, priorAvg };
  }

  function monthCalendar(txns) {
    const spend = txns.filter((t) => t.amount > 0 && t.date);
    if (!spend.length) return null;
    const byM = {};
    spend.forEach((t) => (byM[monthKey(t.date)] ||= []).push(t));
    const keys = Object.keys(byM).sort();
    const key = keys[keys.length - 1];
    const [y, m] = key.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const firstWeekday = new Date(y, m - 1, 1).getDay();
    const byDay = {};
    byM[key].forEach((t) => {
      const d = Number(t.date.slice(8, 10));
      byDay[d] = (byDay[d] || 0) + t.amount;
    });
    const days = [];
    for (let d = 1; d <= daysInMonth; d++) days.push({ day: d, total: byDay[d] || 0 });
    return { key, label: monthLabel(key), firstWeekday, days, max: Math.max(0, ...days.map((d) => d.total)) };
  }

  // ================= APPLICATION STATE =================
  let nextId = 1;
  let state = {};

  function makeInitialState() {
    nextId = 1;
    const rules = DEFAULT_RULES.map((r) => ({ ...r }));
    const rawAmex = parseBankCsv(DEMO_AMEX_CSV, "amex_6mo_demo.csv");
    const files = [{ name: "amex_6mo_demo.csv", source: "Amex CSV", count: rawAmex.length, skipped: 0, uploadedAt: "Demo preload" }];
    const txns = rawAmex.map((r) => ({ ...r, id: "t" + nextId++, merchant: normalizeMerchant(r.description), category: "Other" }));
    const dashboards = [
      {
        id: "d-food",
        name: "Dining & groceries, last 3 months",
        dateFrom: "2026-06-01",
        dateTo: "2026-08-31",
        widgets: [
          { id: "w1", type: "categoryBar", title: "Food spending", categories: ["Groceries", "Restaurants"] },
          { id: "w2", type: "trend", title: "Monthly trend", categories: [] },
          { id: "w3", type: "budget", title: "Food budget", categories: ["Groceries", "Restaurants"], limit: 900 },
          { id: "w4", type: "recurring", title: "Subscriptions", categories: [] },
        ],
      },
      {
        id: "d-pulse",
        name: "Executive Pulse",
        dateFrom: "",
        dateTo: "",
        widgets: [
          { id: "w5", type: "categoryBar", title: "All categories", categories: [] },
          { id: "w6", type: "calendarHeatmap", title: "Daily spend heatmap", categories: [] },
          { id: "w7", type: "anomalies", title: "Unusual spend", categories: [] },
          { id: "w8", type: "budget", title: "Monthly overall cap", categories: [], limit: 2200 },
        ],
      },
    ];
    return {
      view: "overview",
      rules,
      overrides: {},
      files,
      txns,
      alertRules: [],
      filters: { search: "", category: "", merchant: "", source: "" },
      sort: { col: "date", dir: "desc" },
      selected: new Set(),
      dashboards,
      activeDashId: "d-food",
      dashDrillCat: "",
      pendingUpload: null,
      aiProposal: null,
    };
  }

  function applyCategorization() {
    const compiled = state.rules.map((r) => {
      try { return { re: new RegExp(r.pattern, "i"), category: r.category }; }
      catch { return null; }
    }).filter(Boolean);

    state.txns.forEach((t) => {
      if (state.overrides[t.id]) {
        t.category = state.overrides[t.id];
        t.pinned = true;
        return;
      }
      t.pinned = false;
      for (const r of compiled) {
        if (r.re.test(t.description)) {
          t.category = r.category;
          return;
        }
      }
      t.category = "Other";
    });
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("#sp-toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 5200);
  }

  function renderTrendSvg(txns, accent = "#fbbf24") {
    const byM = {};
    txns.forEach((t) => {
      if (t.amount <= 0 || !t.date) return;
      byM[monthKey(t.date)] = (byM[monthKey(t.date)] || 0) + t.amount;
    });
    const keys = Object.keys(byM).sort();
    if (!keys.length) return `<p class="sp-card-sub">No spend transactions in range.</p>`;
    const vals = keys.map((k) => byM[k]);
    const maxV = Math.max(...vals, 1) * 1.15;
    const W = 560, H = 195, L = 58, R = 24, T = 22, B = 32;
    const plotW = W - L - R, plotH = H - T - B;
    const pts = keys.map((k, i) => {
      const x = keys.length === 1 ? L + plotW / 2 : L + (i / (keys.length - 1)) * plotW;
      const y = T + plotH - (byM[k] / maxV) * plotH;
      return { k, v: byM[k], x, y };
    });
    const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const area = `M ${pts[0].x.toFixed(1)},${H - B} ` + pts.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") + ` L ${pts[pts.length - 1].x.toFixed(1)},${H - B} Z`;
    const gridLines = [0, 0.33, 0.66, 1].map((frac) => {
      const y = T + plotH * (1 - frac);
      const val = Math.round(maxV * frac);
      return `<line x1="${L}" y1="${y.toFixed(1)}" x2="${W - R}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.16)" stroke-width="1"/>
        <text x="${L - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="10.5" font-family="monospace">$${val.toLocaleString()}</text>`;
    }).join("");
    const dots = pts.map((p) => `
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#0d0e11" stroke="${accent}" stroke-width="2.6">
        <title>${monthLabel(p.k)}: ${fmtMoney(p.v)}</title>
      </circle>
      <text x="${p.x.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-family="monospace">${monthLabel(p.k)}</text>
    `).join("");
    return `<svg class="sp-trend-svg" viewBox="0 0 ${W} ${H}" aria-label="Monthly spending trend">
      ${gridLines}
      <path d="${area}" fill="${accent}" fill-opacity="0.16"/>
      ${pts.length > 1 ? `<polyline points="${poly}" fill="none" stroke="${accent}" stroke-width="3" stroke-linejoin="round"/>` : ""}
      ${dots}
    </svg>`;
  }

  function summarize(txns) {
    const spend = txns.filter((t) => t.amount > 0);
    const credits = txns.filter((t) => t.amount <= 0);
    const total = spend.reduce((s, t) => s + t.amount, 0);
    const excluded = credits.reduce((s, t) => s + t.amount, 0);
    const byCat = {};
    spend.forEach((t) => {
      const e = (byCat[t.category] ||= { name: t.category, total: 0, count: 0 });
      e.total += t.amount;
      e.count += 1;
    });
    const cats = Object.values(byCat).sort((a, b) => b.total - a.total);
    const byM = {};
    spend.forEach((t) => {
      const e = (byM[t.merchant] ||= { name: t.merchant, total: 0, count: 0 });
      e.total += t.amount;
      e.count += 1;
    });
    const merchants = Object.values(byM).sort((a, b) => b.total - a.total);
    return { spend, total, excluded, count: txns.length, spendCount: spend.length, avg: spend.length ? total / spend.length : 0, cats, merchants };
  }

  function renderTilesHtml(sum) {
    const top = sum.cats[0];
    return `
      <div class="sp-tile">
        <div class="sp-tile-k">Total Spend</div>
        <div class="sp-tile-v accent">${fmtMoney(sum.total)}</div>
        <div class="sp-tile-s">${fmtMoney(sum.excluded)} payments/credits excluded</div>
      </div>
      <div class="sp-tile">
        <div class="sp-tile-k">Transactions</div>
        <div class="sp-tile-v">${sum.count}</div>
        <div class="sp-tile-s">${sum.spendCount} counted as spend</div>
      </div>
      <div class="sp-tile">
        <div class="sp-tile-k">Top Category</div>
        <div class="sp-tile-v" style="font-family:inherit">${top ? esc(top.name) : "—"}</div>
        <div class="sp-tile-s">${top ? `<span style="color:${catColor(top.name)}">■</span> ${fmtMoney(top.total)} · ${top.count} txns` : "No spend"}</div>
      </div>
      <div class="sp-tile">
        <div class="sp-tile-k">Avg / Transaction</div>
        <div class="sp-tile-v">${fmtMoney(sum.avg)}</div>
        <div class="sp-tile-s">across ${sum.spendCount} charges</div>
      </div>
    `;
  }

  function getFilteredOverviewTxns() {
    const q = state.filters.search.trim().toLowerCase();
    return state.txns
      .filter((t) => {
        if (state.filters.category && t.category !== state.filters.category) return false;
        if (state.filters.merchant && t.merchant !== state.filters.merchant) return false;
        if (state.filters.source && t.source !== state.filters.source) return false;
        if (q && !(t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q) || t.date.includes(q) || t.merchant.toLowerCase().includes(q))) return false;
        return true;
      })
      .sort((a, b) => {
        const dir = state.sort.dir === "asc" ? 1 : -1;
        const c = state.sort.col;
        if (c === "amount") return (a.amount - b.amount) * dir;
        return String(a[c] || "").localeCompare(String(b[c] || "")) * dir;
      });
  }

  function renderOverview() {
    const sum = summarize(state.txns);
    const anomalies = detectAnomalies(state.txns);
    const pace = spendPace(state.txns);
    const other = state.txns.filter((t) => t.amount > 0 && t.category === "Other");
    const items = [];

    if (anomalies.length) {
      const topA = anomalies[0];
      items.push({
        color: "#f59e0b",
        html: `${anomalies.length} unusual transaction${anomalies.length > 1 ? "s" : ""} detected — largest: <b>${esc(topA.description)} (${fmtMoney(topA.amount)}, ${topA.ratio.toFixed(1)}× typical)</b>.`,
      });
    }
    if (pace && pace.priorAvg && pace.projected > pace.priorAvg * 1.15) {
      const pct = Math.round(((pace.projected - pace.priorAvg) / pace.priorAvg) * 100);
      items.push({
        color: "#f43f5e",
        html: `On pace for <b>${fmtMoney(pace.projected)}</b> in ${pace.monthLabel} — <b>${pct}% above</b> your average month.`,
      });
    }
    if (other.length) {
      const otherTot = other.reduce((s, t) => s + t.amount, 0);
      items.push({
        color: "#38bdf8",
        html: `<b>${other.length} uncategorized</b> transaction${other.length > 1 ? "s" : ""} (${fmtMoney(otherTot)}) in Other — add a regex rule in Categories.`,
      });
    }

    // User alert rules evaluated against latest month
    const latestMonth = Object.keys(state.txns.reduce((acc, t) => ((acc[monthKey(t.date)] = 1), acc), {})).sort().slice(-1)[0];
    state.alertRules.forEach((rule, idx) => {
      const spent = state.txns
        .filter((t) => t.amount > 0 && monthKey(t.date) === latestMonth && (rule.category === "ALL" || t.category === rule.category))
        .reduce((s, t) => s + t.amount, 0);
      const over = spent > rule.limit;
      items.push({
        color: over ? "#f43f5e" : "#10b981",
        html: `Alert (${rule.category === "ALL" ? "Total spend" : esc(rule.category)}): <b>${fmtMoney(spent)}</b> / ${fmtMoney(rule.limit)} in ${monthLabel(latestMonth)} — ${over ? "<b style='color:#fb7185'>Exceeded!</b>" : "Within cap"}`,
        delIdx: idx,
      });
    });

    $("#attn-count").textContent = items.length;
    $("#attn-list").innerHTML = items.length
      ? items.map((it) => `<div class="sp-attn-row"><span><i class="sp-dot" style="background:${it.color}"></i><span>${it.html}</span></span>${it.delIdx != null ? `<button type="button" class="sp-btn sm" data-del-alert="${it.delIdx}">×</button>` : ""}</div>`).join("")
      : `<div class="sp-attn-row"><span><i class="sp-dot" style="background:#10b981"></i>Everything looks healthy — no anomalies or alerts triggered.</span></div>`;

    $$("[data-del-alert]").forEach((btn) => {
      btn.onclick = () => {
        state.alertRules.splice(Number(btn.dataset.delAlert), 1);
        renderAll();
      };
    });

    const knownCats = [...new Set([...sum.cats.map((c) => c.name), "Groceries", "Restaurants", "Shopping", "Travel", "Utilities", "Transportation", "Entertainment", "Health"])].sort();
    $("#alert-cat").innerHTML = `<option value="ALL">Total spend (overall)</option>` + knownCats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    $("#sp-cat-datalist").innerHTML = knownCats.map((c) => `<option value="${esc(c)}"></option>`).join("");

    $("#sp-tiles").innerHTML = renderTilesHtml(sum);

    // Category bars
    const maxCat = sum.cats[0]?.total || 1;
    $("#cat-bars").innerHTML = sum.cats.map((c) => {
      const pct = sum.total ? Math.round((c.total / sum.total) * 100) : 0;
      const sel = state.filters.category === c.name;
      return `<button type="button" class="sp-bar-row${sel ? " selected" : ""}" data-filter-cat="${esc(c.name)}">
        <span class="sp-bar-name"><i class="sp-swatch" style="background:${catColor(c.name)}"></i>${esc(c.name)}</span>
        <span class="sp-track"><span class="sp-fill" style="width:${((c.total / maxCat) * 100).toFixed(1)}%;background:${catColor(c.name)}"></span></span>
        <span class="sp-amt">${fmtMoney(c.total)}</span>
        <span class="sp-pct">${pct}%</span>
      </button>`;
    }).join("");

    $$("[data-filter-cat]").forEach((btn) => {
      btn.onclick = () => {
        const c = btn.dataset.filterCat;
        state.filters.category = state.filters.category === c ? "" : c;
        renderOverview();
      };
    });

    // Monthly trend
    $("#ov-trend").innerHTML = renderTrendSvg(state.txns, "#fbbf24");

    // Top merchants
    const topM = sum.merchants.slice(0, 7);
    const maxM = topM[0]?.total || 1;
    $("#merchant-bars").innerHTML = topM.map((m) => {
      const pct = sum.total ? Math.round((m.total / sum.total) * 100) : 0;
      const sel = state.filters.merchant === m.name;
      return `<button type="button" class="sp-bar-row${sel ? " selected" : ""}" data-filter-merch="${esc(m.name)}">
        <span class="sp-bar-name">${esc(m.name)}</span>
        <span class="sp-track"><span class="sp-fill" style="width:${((m.total / maxM) * 100).toFixed(1)}%;background:#38bdf8"></span></span>
        <span class="sp-amt">${fmtMoney(m.total)}</span>
        <span class="sp-pct">${pct}%</span>
      </button>`;
    }).join("");

    $$("[data-filter-merch]").forEach((btn) => {
      btn.onclick = () => {
        const m = btn.dataset.filterMerch;
        state.filters.merchant = state.filters.merchant === m ? "" : m;
        renderOverview();
      };
    });

    // Recurring subscriptions
    const rec = detectRecurring(state.txns);
    $("#ov-recurring").innerHTML = rec.length
      ? rec.map((r) => `<div class="sp-sub-item"><div><b>${esc(r.merchant)}</b><small>every ~${r.cadenceDays}d · ${r.count} charges · last ${r.lastDate}</small></div><strong style="font-family:var(--mono)">${fmtMoney(r.amount)}</strong></div>`).join("")
      : `<p class="sp-card-sub">No recurring monthly subscriptions detected yet.</p>`;

    // Sources dropdown
    const sources = [...new Set(state.txns.map((t) => t.source))].sort();
    const prevSrc = state.filters.source;
    $("#txn-source").innerHTML = `<option value="">All sources</option>` + sources.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    $("#txn-source").value = prevSrc;

    // Transactions table
    const visible = getFilteredOverviewTxns();
    const hasFilters = Boolean(state.filters.search || state.filters.category || state.filters.merchant || state.filters.source);
    $("#txn-clear-filters").hidden = !hasFilters;
    const filterBits = [];
    if (state.filters.category) filterBits.push("Category: " + state.filters.category);
    if (state.filters.merchant) filterBits.push("Merchant: " + state.filters.merchant);
    if (state.filters.source) filterBits.push("Source: " + state.filters.source);
    $("#txn-showing").textContent = `Showing ${visible.length} of ${state.txns.length}${filterBits.length ? " · " + filterBits.join(" · ") : ""}`;

    $("#txn-tbody").innerHTML = visible.slice(0, 120).map((t) => {
      const chk = state.selected.has(t.id) ? "checked" : "";
      return `<tr>
        <td><input type="checkbox" data-sel-id="${t.id}" ${chk} aria-label="Select ${esc(t.description)}" /></td>
        <td style="font-family:var(--mono);white-space:nowrap">${t.date}</td>
        <td>${esc(t.description)}</td>
        <td><span class="sp-cat-pill"><i class="sp-swatch" style="background:${catColor(t.category)}"></i>${esc(t.category)}${t.pinned ? `<span class="sp-pin-tag" title="Manual override">PIN</span>` : ""}</span></td>
        <td style="color:var(--app-muted);white-space:nowrap">${esc(t.source)}</td>
        <td class="num${t.amount < 0 ? " credit" : ""}">${fmtMoney(t.amount)}</td>
      </tr>`;
    }).join("");

    $$("[data-sel-id]").forEach((cb) => {
      cb.onchange = () => {
        if (cb.checked) state.selected.add(cb.dataset.selId);
        else state.selected.delete(cb.dataset.selId);
        syncBulkBar();
      };
    });
    syncBulkBar();
  }

  function syncBulkBar() {
    const n = state.selected.size;
    $("#bulk-bar").hidden = n === 0;
    $("#bulk-count").textContent = `${n} selected`;
  }

  // ================= DASHBOARDS TAB =================
  function renderDashboards() {
    const active = state.dashboards.find((d) => d.id === state.activeDashId) || state.dashboards[0];
    if (!active) return;
    state.activeDashId = active.id;

    $("#dash-tabs").innerHTML = state.dashboards.map((d) => `
      <button type="button" class="sp-dash-tab${d.id === active.id ? " active" : ""}" data-dash-id="${d.id}">${esc(d.name)}</button>
    `).join("");

    $$("[data-dash-id]").forEach((btn) => {
      btn.onclick = () => {
        state.activeDashId = btn.dataset.dashId;
        state.dashDrillCat = "";
        renderDashboards();
      };
    });

    $("#dash-from").value = active.dateFrom || "";
    $("#dash-to").value = active.dateTo || "";

    const rangeTxns = state.txns.filter((t) => {
      if (active.dateFrom && t.date < active.dateFrom) return false;
      if (active.dateTo && t.date > active.dateTo) return false;
      return true;
    });
    const drillTxns = state.dashDrillCat ? rangeTxns.filter((t) => t.category === state.dashDrillCat) : rangeTxns;

    const drillRow = $("#dash-drill-row");
    if (state.dashDrillCat) {
      drillRow.hidden = false;
      drillRow.innerHTML = `<button type="button" class="sp-drill-chip" id="clear-drill">Linked drill-down: <b>${esc(state.dashDrillCat)}</b> ×</button>`;
      $("#clear-drill").onclick = () => { state.dashDrillCat = ""; renderDashboards(); };
    } else {
      drillRow.hidden = true;
      drillRow.innerHTML = "";
    }

    $("#dash-tiles").innerHTML = renderTilesHtml(summarize(drillTxns));

    $("#dash-widgets").innerHTML = active.widgets.map((w) => {
      const baseTxns = (w.type === "categoryBar" ? rangeTxns : drillTxns).filter((t) => !w.categories?.length || w.categories.includes(t.category));
      if (w.type === "categoryBar") {
        const s = summarize(baseTxns);
        const maxV = s.cats[0]?.total || 1;
        const rows = s.cats.map((c) => {
          const pct = s.total ? Math.round((c.total / s.total) * 100) : 0;
          const isSel = state.dashDrillCat === c.name;
          return `<button type="button" class="sp-bar-row${isSel ? " selected" : ""}" data-drill-cat="${esc(c.name)}">
            <span class="sp-bar-name"><i class="sp-swatch" style="background:${catColor(c.name)}"></i>${esc(c.name)}</span>
            <span class="sp-track"><span class="sp-fill" style="width:${((c.total / maxV) * 100).toFixed(1)}%;background:${catColor(c.name)}"></span></span>
            <span class="sp-amt">${fmtMoney(c.total)}</span>
            <span class="sp-pct">${pct}%</span>
          </button>`;
        }).join("") || `<p class="sp-card-sub">No matching spend.</p>`;
        return `<div class="sp-card"><div class="sp-card-head"><h4>${esc(w.title)}</h4><span class="sp-card-sub">Click bar to cross-filter</span></div><div class="sp-bar-list">${rows}</div></div>`;
      }
      if (w.type === "trend") {
        return `<div class="sp-card"><div class="sp-card-head"><h4>${esc(w.title)}</h4><span class="sp-card-sub">${w.categories?.length ? w.categories.join(", ") : "All categories"}</span></div><div class="sp-trend-wrap">${renderTrendSvg(baseTxns, "#38bdf8")}</div></div>`;
      }
      if (w.type === "budget") {
        const spend = baseTxns.filter((t) => t.amount > 0);
        const keys = [...new Set(spend.map((t) => monthKey(t.date)))].sort();
        const latest = keys[keys.length - 1];
        const curSpend = latest ? spend.filter((t) => monthKey(t.date) === latest).reduce((s, t) => s + t.amount, 0) : 0;
        const limit = Number(w.limit) || 900;
        const pct = Math.round((curSpend / limit) * 100);
        const barColor = pct >= 100 ? "#f43f5e" : pct >= 80 ? "#f59e0b" : "#10b981";
        return `<div class="sp-card">
          <div class="sp-card-head">
            <h4>${esc(w.title)}</h4>
            <label style="font-size:11.5px;color:var(--app-muted)">Cap $ <input type="number" class="sp-input" data-budget-id="${w.id}" value="${limit}" min="50" step="50" style="width:82px;padding:4px 6px" /></label>
          </div>
          <div class="sp-budget-num" style="color:${barColor}">${fmtMoney(curSpend)} <small>of ${fmtMoney(limit)}</small></div>
          <div class="sp-track" style="height:12px"><div class="sp-fill" style="width:${Math.min(100, pct)}%;background:${barColor}"></div></div>
          <div class="sp-card-sub" style="margin-top:8px">${pct}% · ${latest ? monthLabel(latest) : "No data"} · ${curSpend <= limit ? fmtMoney(limit - curSpend) + " remaining" : fmtMoney(curSpend - limit) + " over budget"}</div>
        </div>`;
      }
      if (w.type === "recurring") {
        const rec = detectRecurring(baseTxns);
        return `<div class="sp-card"><div class="sp-card-head"><h4>${esc(w.title)}</h4><span class="sp-card-sub">Monthly cadence heuristic</span></div>
          <div class="sp-sub-list">${rec.map((r) => `<div class="sp-sub-item"><div><b>${esc(r.merchant)}</b><small>every ~${r.cadenceDays}d · ${r.count} charges</small></div><strong style="font-family:var(--mono)">${fmtMoney(r.amount)}</strong></div>`).join("") || `<p class="sp-card-sub">None detected in range.</p>`}</div>
        </div>`;
      }
      if (w.type === "anomalies") {
        const an = detectAnomalies(baseTxns, 5);
        return `<div class="sp-card"><div class="sp-card-head"><h4>${esc(w.title)}</h4><span class="sp-card-sub">≥ 2× category average</span></div>
          <div class="sp-sub-list">${an.map((a) => `<div class="sp-sub-item"><div><b>${esc(a.description)}</b><small>${a.date} · ${esc(a.category)} · ${a.ratio.toFixed(1)}× avg</small></div><strong style="font-family:var(--mono);color:#fbbf24">${fmtMoney(a.amount)}</strong></div>`).join("") || `<p class="sp-card-sub">No anomalies in range.</p>`}</div>
        </div>`;
      }
      if (w.type === "calendarHeatmap") {
        const cal = monthCalendar(baseTxns);
        if (!cal) return `<div class="sp-card"><h4>${esc(w.title)}</h4><p class="sp-card-sub">No data.</p></div>`;
        const heads = ["S", "M", "T", "W", "T", "F", "S"].map((d) => `<div class="sp-cal-head">${d}</div>`).join("");
        const pad = Array.from({ length: cal.firstWeekday }, () => `<div></div>`).join("");
        const cells = cal.days.map((d) => {
          const intensity = cal.max ? d.total / cal.max : 0;
          const bg = d.total > 0 ? `rgba(245,158,11,${(0.15 + intensity * 0.72).toFixed(2)})` : "";
          return `<div class="sp-cal-cell" style="${bg ? "background:" + bg : ""}" title="${cal.label} ${d.day}: ${fmtMoney(d.total)}"><b>${d.day}</b>${d.total > 0 ? `<span style="font-size:8.5px">$${Math.round(d.total)}</span>` : ""}</div>`;
        }).join("");
        return `<div class="sp-card"><div class="sp-card-head"><h4>${esc(w.title)}</h4><span class="sp-card-sub">${cal.label} daily spend intensity</span></div><div class="sp-cal-grid">${heads}${pad}${cells}</div></div>`;
      }
      return "";
    }).join("");

    $$("[data-drill-cat]").forEach((btn) => {
      btn.onclick = () => {
        const c = btn.dataset.drillCat;
        state.dashDrillCat = state.dashDrillCat === c ? "" : c;
        renderDashboards();
      };
    });

    $$("[data-budget-id]").forEach((inp) => {
      inp.onchange = () => {
        const w = active.widgets.find((x) => x.id === inp.dataset.budgetId);
        if (w) {
          w.limit = Math.max(50, Number(inp.value) || 900);
          renderDashboards();
        }
      };
    });
  }

  // ================= UPLOADS & DUPLICATE GUARD =================
  function ingestCsvText(text, filename) {
    const incoming = parseBankCsv(text, filename);
    if (!incoming.length) {
      showToast(`Could not parse any rows from ${filename}. Expected Amex or Chase CSV headers.`);
      return;
    }
    const existingCounts = {};
    state.txns.forEach((t) => {
      const k = dupeKey(t);
      existingCounts[k] = (existingCounts[k] || 0) + 1;
    });
    const seen = {};
    const dupes = [];
    const fresh = [];
    incoming.forEach((r) => {
      const k = dupeKey(r);
      seen[k] = (seen[k] || 0) + 1;
      if ((existingCounts[k] || 0) >= seen[k]) dupes.push(r);
      else fresh.push(r);
    });

    if (dupes.length) {
      state.pendingUpload = { filename, incoming, dupes, fresh };
      $("#dup-filename").textContent = filename;
      $("#dup-summary").innerHTML = `<b>${dupes.length} of ${incoming.length}</b> rows match already-loaded transactions by (date, description, amount) count. Nothing has been saved yet.`;
      $("#dup-list").innerHTML =
        dupes.slice(0, 8).map((r) => `<div style="display:flex;justify-content:space-between;color:#fda4af;padding:3px 0"><span>DUPE · ${r.date} · ${esc(r.description)}</span><span>${fmtMoney(r.amount)}</span></div>`).join("") +
        fresh.slice(0, 6).map((r) => `<div style="display:flex;justify-content:space-between;color:#6ee7b7;padding:3px 0"><span>NEW  · ${r.date} · ${esc(r.description)}</span><span>${fmtMoney(r.amount)}</span></div>`).join("");
      $("#dup-skip").textContent = `Skip duplicates (Import ${fresh.length})`;
      $("#dup-modal").hidden = false;
      return;
    }
    commitUpload(filename, incoming, 0);
  }

  function commitUpload(filename, rows, skippedCount) {
    if (rows.length) {
      rows.forEach((r) => {
        state.txns.push({ ...r, id: "t" + nextId++, merchant: normalizeMerchant(r.description), category: "Other" });
      });
      state.files.push({
        name: filename,
        source: rows[0].source,
        count: rows.length,
        skipped: skippedCount,
        uploadedAt: "Just now",
      });
      applyCategorization();
    }
    renderAll();
    showToast(`✓ Imported ${rows.length} transactions from ${filename}${skippedCount ? ` (${skippedCount} duplicates skipped)` : ""}.`);
  }

  function renderUploads() {
    $("#uploads-summary").textContent = `${state.files.length} statement file${state.files.length === 1 ? "" : "s"} · ${state.txns.length} transactions`;
    $("#uploads-list").innerHTML = state.files.map((f, idx) => `
      <div class="sp-file-row">
        <div>
          <b>${esc(f.name)}</b>
          <span class="sp-card-sub" style="margin-left:8px">${esc(f.source)} · ${f.count} rows${f.skipped ? ` · ${f.skipped} dupes skipped` : ""} · ${esc(f.uploadedAt)}</span>
        </div>
        <button type="button" class="sp-btn sm danger" data-del-file="${idx}">Delete</button>
      </div>
    `).join("") || `<p class="sp-card-sub">No statements loaded. Drop a CSV or click Reset Demo.</p>`;

    $$("[data-del-file]").forEach((btn) => {
      btn.onclick = () => {
        const f = state.files[Number(btn.dataset.delFile)];
        if (!f) return;
        state.files.splice(Number(btn.dataset.delFile), 1);
        state.txns = state.txns.filter((t) => t.file !== f.name);
        renderAll();
        showToast(`Removed ${f.name} and updated all charts.`);
      };
    });
  }

  // ================= CATEGORIES TAB =================
  function renderCategories() {
    const compiled = state.rules.map((r) => {
      try { return new RegExp(r.pattern, "i"); } catch { return null; }
    });
    $("#rules-list").innerHTML = state.rules.map((r, i) => {
      const re = compiled[i];
      const matches = re ? state.txns.filter((t) => re.test(t.description)).length : 0;
      return `<div class="sp-rule-row">
        <span style="font-family:var(--mono);color:var(--app-muted)">#${i + 1}</span>
        <span class="sp-rule-pat">${esc(r.pattern)}</span>
        <span class="sp-cat-pill"><i class="sp-swatch" style="background:${catColor(r.category)}"></i>${esc(r.category)} <small style="color:var(--app-muted)">(${matches})</small></span>
        <span style="display:inline-flex;gap:4px">
          <button type="button" class="sp-btn sm" data-rule-up="${i}" ${i === 0 ? "disabled" : ""} aria-label="Move rule up">↑</button>
          <button type="button" class="sp-btn sm" data-rule-dn="${i}" ${i === state.rules.length - 1 ? "disabled" : ""} aria-label="Move rule down">↓</button>
          <button type="button" class="sp-btn sm danger" data-rule-del="${i}" aria-label="Delete rule">×</button>
        </span>
      </div>`;
    }).join("");

    $$("[data-rule-up]").forEach((b) => (b.onclick = () => {
      const i = Number(b.dataset.ruleUp);
      if (i > 0) { [state.rules[i - 1], state.rules[i]] = [state.rules[i], state.rules[i - 1]]; applyCategorization(); renderAll(); }
    }));
    $$("[data-rule-dn]").forEach((b) => (b.onclick = () => {
      const i = Number(b.dataset.ruleDn);
      if (i < state.rules.length - 1) { [state.rules[i + 1], state.rules[i]] = [state.rules[i], state.rules[i + 1]]; applyCategorization(); renderAll(); }
    }));
    $$("[data-rule-del]").forEach((b) => (b.onclick = () => {
      const i = Number(b.dataset.ruleDel);
      state.rules.splice(i, 1);
      applyCategorization();
      renderAll();
    }));
  }

  // ================= AI DASHBOARD GENERATOR =================
  function generateAiProposal(prompt) {
    const p = prompt.toLowerCase();
    const cats = [];
    if (/dining|restaurant|food|eat|coffee|cafe/.test(p)) cats.push("Restaurants");
    if (/grocer|food|market|costco/.test(p)) cats.push("Groceries");
    if (/shop|amazon|best buy|target/.test(p)) cats.push("Shopping");
    if (/travel|flight|hotel|delta/.test(p)) cats.push("Travel");
    if (/sub|entertain|netflix|spotify/.test(p)) cats.push("Entertainment", "Utilities");
    if (/transport|uber|gas|parking/.test(p)) cats.push("Transportation");
    if (/health|pharmacy|cvs/.test(p)) cats.push("Health");
    const uniqueCats = [...new Set(cats)];

    const limitMatch = p.match(/\$?\s*(\d[\d,](2,))/);
    const limit = limitMatch ? Number(limitMatch[1].replace(/,/g, "")) : (uniqueCats.length ? 900 : 2000);

    let dateFrom = "", dateTo = "";
    if (/last 3|3 month|quarter/.test(p)) { dateFrom = "2026-06-01"; dateTo = "2026-08-31"; }
    else if (/august|aug/.test(p)) { dateFrom = "2026-08-01"; dateTo = "2026-08-31"; }

    const widgets = [];
    if (/heatmap|daily|calendar/.test(p)) {
      widgets.push({ id: "w" + Date.now() + "a", type: "calendarHeatmap", title: "Daily spend heatmap", categories: uniqueCats });
      widgets.push({ id: "w" + Date.now() + "b", type: "anomalies", title: "Unusual charges", categories: uniqueCats });
      widgets.push({ id: "w" + Date.now() + "c", type: "categoryBar", title: "Category breakdown", categories: uniqueCats });
      widgets.push({ id: "w" + Date.now() + "d", type: "trend", title: "Monthly trend", categories: uniqueCats });
    } else if (/sub/.test(p)) {
      widgets.push({ id: "w" + Date.now() + "a", type: "recurring", title: "Recurring subscriptions", categories: [] });
      widgets.push({ id: "w" + Date.now() + "b", type: "categoryBar", title: "Entertainment & utilities", categories: uniqueCats });
      widgets.push({ id: "w" + Date.now() + "c", type: "budget", title: "Subscription cap", categories: uniqueCats, limit: 250 });
      widgets.push({ id: "w" + Date.now() + "d", type: "trend", title: "Monthly trend", categories: uniqueCats });
    } else {
      widgets.push({ id: "w" + Date.now() + "a", type: "categoryBar", title: uniqueCats.length ? uniqueCats.join(" & ") + " spend" : "Category breakdown", categories: uniqueCats });
      widgets.push({ id: "w" + Date.now() + "b", type: "trend", title: "Monthly trend", categories: uniqueCats });
      widgets.push({ id: "w" + Date.now() + "c", type: "budget", title: "Monthly budget", categories: uniqueCats, limit });
      widgets.push({ id: "w" + Date.now() + "d", type: "recurring", title: "Subscriptions", categories: [] });
    }

    const name = prompt.trim().slice(0, 44).replace(/^./, (c) => c.toUpperCase()) || "Custom AI Dashboard";
    return { id: "dash-ai-" + Date.now(), name, dateFrom, dateTo, widgets };
  }

  function setView(view) {
    state.view = view;
    $$(".sp-nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    for (const v of ["overview", "dashboards", "uploads", "categories"]) {
      $("#pane-" + v).hidden = v !== view;
    }
    renderAll();
  }

  function renderAll() {
    const sum = summarize(state.txns);
    $("#sp-status-text").textContent = `dillarium · ${state.txns.length} transactions loaded · ${fmtMoney(sum.total)} total spend`;
    renderOverview();
    renderDashboards();
    renderUploads();
    renderCategories();
  }

  // ================= EVENT WIRING =================
  $$(".sp-nav-btn").forEach((b) => (b.onclick = () => setView(b.dataset.view)));
  $("#sp-goto-uploads").onclick = () => setView("uploads");

  $("#sp-theme-btn").onclick = () => {
    const win = $("#sp-window");
    const light = win.classList.toggle("light-mode");
    $("#sp-theme-btn").textContent = light ? "Theme: Light" : "Theme: Dark";
  };

  $("#sp-reset-demo").onclick = () => {
    state = makeInitialState();
    applyCategorization();
    setView("overview");
    showToast("Demo reset to the 172-transaction Amex 6-month sample.");
  };

  // Overview filters, sort, bulk recategorize & CSV export
  $("#txn-search").oninput = (e) => { state.filters.search = e.target.value; renderOverview(); };
  $("#txn-source").onchange = (e) => { state.filters.source = e.target.value; renderOverview(); };
  $("#txn-clear-filters").onclick = () => {
    state.filters = { search: "", category: "", merchant: "", source: "" };
    $("#txn-search").value = "";
    renderOverview();
  };

  $$(".sp-table th[data-sort]").forEach((th) => {
    th.onclick = () => {
      const col = th.dataset.sort;
      if (state.sort.col === col) state.sort.dir = state.sort.dir === "asc" ? "desc" : "asc";
      else state.sort = { col, dir: col === "amount" || col === "date" ? "desc" : "asc" };
      renderOverview();
    };
  });

  $("#txn-select-all").onchange = (e) => {
    const visible = getFilteredOverviewTxns().slice(0, 120);
    if (e.target.checked) visible.forEach((t) => state.selected.add(t.id));
    else state.selected.clear();
    renderOverview();
  };

  $("#bulk-apply").onclick = () => {
    const target = $("#bulk-cat-input").value.trim();
    if (!target || !state.selected.size) return;
    const count = state.selected.size;
    state.selected.forEach((id) => (state.overrides[id] = target));
    state.selected.clear();
    $("#bulk-cat-input").value = "";
    $("#txn-select-all").checked = false;
    applyCategorization();
    renderAll();
    showToast(`✓ Pinned ${count} transaction${count > 1 ? "s" : ""} to "${target}" (manual overrides always win over regex rules).`);
  };

  $("#bulk-clear").onclick = () => {
    state.selected.clear();
    $("#txn-select-all").checked = false;
    renderOverview();
  };

  $("#sp-export-csv").onclick = () => {
    const rows = getFilteredOverviewTxns();
    const csv = ["Date,Description,Category,Source,Amount"]
      .concat(rows.map((r) => `${r.date},"${r.description.replace(/"/g, '""')}","${r.category}","${r.source}",${r.amount.toFixed(2)}`))
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "dillarium-spend-plan-export.csv";
    a.click();
    showToast(`Exported ${rows.length} filtered rows to CSV.`);
  };

  // Alert rule form
  $("#btn-toggle-alert-form").onclick = () => { $("#alert-form").hidden = !$("#alert-form").hidden; };
  $("#alert-form").onsubmit = (e) => {
    e.preventDefault();
    const category = $("#alert-cat").value;
    const limit = Number($("#alert-limit").value);
    if (!limit || limit <= 0) return;
    state.alertRules.push({ category, limit });
    $("#alert-form").hidden = true;
    renderAll();
    showToast(`Added monthly alert rule: ${category === "ALL" ? "Total spend" : category} > ${fmtMoney(limit)}.`);
  };

  // Dashboard dates & export
  $("#dash-from").onchange = (e) => {
    const d = state.dashboards.find((x) => x.id === state.activeDashId);
    if (d) { d.dateFrom = e.target.value; renderDashboards(); }
  };
  $("#dash-to").onchange = (e) => {
    const d = state.dashboards.find((x) => x.id === state.activeDashId);
    if (d) { d.dateTo = e.target.value; renderDashboards(); }
  };
  $("#dash-clear-dates").onclick = () => {
    const d = state.dashboards.find((x) => x.id === state.activeDashId);
    if (d) { d.dateFrom = ""; d.dateTo = ""; renderDashboards(); }
  };
  $("#btn-export-dash").onclick = () => {
    const d = state.dashboards.find((x) => x.id === state.activeDashId);
    if (!d) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    a.download = `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    a.click();
    showToast(`Exported "${d.name}" dashboard JSON.`);
  };

  // AI Builder Modal
  function openAiModal() {
    $("#ai-modal").hidden = false;
    $("#ai-preview").hidden = true;
    state.aiProposal = null;
    $("#ai-prompt").focus();
  }
  $("#btn-open-ai").onclick = openAiModal;
  $("#sp-quick-ai").onclick = openAiModal;
  $("#ai-close").onclick = () => ($("#ai-modal").hidden = true);

  $$(".sp-ai-chip").forEach((chip) => {
    chip.onclick = () => {
      $("#ai-prompt").value = chip.dataset.prompt;
      $("#ai-form").requestSubmit();
    };
  });

  $("#ai-form").onsubmit = (e) => {
    e.preventDefault();
    const proposal = generateAiProposal($("#ai-prompt").value);
    state.aiProposal = proposal;
    $("#ai-prev-name").textContent = proposal.name;
    $("#ai-prev-range").textContent = proposal.dateFrom ? `Date range: ${proposal.dateFrom} to ${proposal.dateTo} · ${proposal.widgets.length} validated widgets` : `All dates · ${proposal.widgets.length} validated widgets`;
    $("#ai-prev-list").innerHTML = proposal.widgets.map((w) => `<li><b>${esc(w.title)}</b> — ${esc(w.type)}${w.categories?.length ? ` (${w.categories.join(", ")})` : ""}</li>`).join("");
    $("#ai-preview").hidden = false;
  };

  $("#ai-confirm-add").onclick = () => {
    if (!state.aiProposal) return;
    state.dashboards.push(state.aiProposal);
    state.activeDashId = state.aiProposal.id;
    state.dashDrillCat = "";
    $("#ai-modal").hidden = true;
    setView("dashboards");
    showToast(`✦ Added AI dashboard "${state.aiProposal.name}" (aggregates-only proposal).`);
  };

  // Uploads & Duplicate Guard wiring
  const dropzone = $("#sp-dropzone");
  $("#btn-pick-csv").onclick = () => $("#sp-file-input").click();
  $("#sp-file-input").onchange = (e) => {
    [...e.target.files].forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => ingestCsvText(String(reader.result || ""), file.name);
      reader.readAsText(file);
    });
    e.target.value = "";
  };
  dropzone.ondragover = (e) => { e.preventDefault(); dropzone.classList.add("dragover"); };
  dropzone.ondragleave = () => dropzone.classList.remove("dragover");
  dropzone.ondrop = (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    [...(e.dataTransfer?.files || [])].forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => ingestCsvText(String(reader.result || ""), file.name);
      reader.readAsText(file);
    });
  };

  $("#btn-load-chase").onclick = () => ingestCsvText(DEMO_CHASE_CSV, "chase_sample.csv");
  $("#btn-test-dupes").onclick = () => {
    const overlapCsv = [
      "Date,Description,Amount",
      "08/09/2026,TRADER JOE'S #111,65.98",
      "08/05/2026,NETFLIX.COM,15.49",
      "08/28/2026,UBER *TRIP 812,24.60",
      "08/29/2026,TRADER JOE'S #402,52.10",
    ].join("\n");
    ingestCsvText(overlapCsv, "overlapping_aug_export.csv");
  };

  $("#dup-cancel").onclick = () => { state.pendingUpload = null; $("#dup-modal").hidden = true; };
  $("#dup-skip").onclick = () => {
    if (!state.pendingUpload) return;
    const { filename, fresh, dupes } = state.pendingUpload;
    state.pendingUpload = null;
    $("#dup-modal").hidden = true;
    commitUpload(filename, fresh, dupes.length);
  };
  $("#dup-all").onclick = () => {
    if (!state.pendingUpload) return;
    const { filename, incoming } = state.pendingUpload;
    state.pendingUpload = null;
    $("#dup-modal").hidden = true;
    commitUpload(filename, incoming, 0);
  };

  // Categories regex rule form
  $("#rule-form").onsubmit = (e) => {
    e.preventDefault();
    const pattern = $("#rule-pattern").value.trim();
    const category = $("#rule-category").value.trim();
    if (!pattern || !category) return;
    try { new RegExp(pattern, "i"); } catch { showToast("Invalid regex pattern."); return; }
    state.rules.unshift({ id: "r-" + Date.now(), pattern, category });
    $("#rule-pattern").value = "";
    $("#rule-category").value = "";
    applyCategorization();
    renderAll();
    showToast(`✓ Added rule "${pattern} → ${category}" and retroactively recategorized matching transactions.`);
  };

  $("#btn-try-cafe-rule").onclick = () => {
    $("#rule-pattern").value = "CAFE LUNA";
    $("#rule-category").value = "Coffee & Cafes";
    $("#rule-form").requestSubmit();
  };

  // Copy buttons in Download Hub
  $$(".copy-btn").forEach((btn) => {
    btn.onclick = () => {
      const el = document.getElementById(btn.dataset.copy);
      if (!el) return;
      navigator.clipboard?.writeText(el.textContent.trim()).then(() => {
        const orig = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(() => (btn.textContent = orig), 1400);
      });
    };
  });

  // Official Windows 11 Demo Video chapter controls
  const demoVideo = $("#sp-demo-video");
  const chapterBtns = $$(".chapter-jump");
  if (demoVideo && chapterBtns.length) {
    const syncChapter = () => {
      const t = demoVideo.currentTime;
      let activeBtn = chapterBtns[0];
      for (const btn of chapterBtns) {
        const start = parseFloat(btn.dataset.seek);
        const end = parseFloat(btn.dataset.end);
        if (t >= start - 0.15 && t < end) { activeBtn = btn; break; }
        if (t >= start) activeBtn = btn;
      }
      chapterBtns.forEach((b) => b.classList.toggle("active", b === activeBtn));
    };
    chapterBtns.forEach((btn) => {
      btn.onclick = () => {
        demoVideo.currentTime = parseFloat(btn.dataset.seek) || 0;
        demoVideo.play().catch(() => {});
        chapterBtns.forEach((b) => b.classList.toggle("active", b === btn));
      };
    });
    demoVideo.addEventListener("timeupdate", syncChapter);
    demoVideo.addEventListener("seeked", syncChapter);
  }

  // Boot!
  state = makeInitialState();
  applyCategorization();
  renderAll();
})();
