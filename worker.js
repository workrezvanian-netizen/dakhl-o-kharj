// Cloudflare Worker — همگام‌سازی + تحلیل (llm7 رایگان + Workers AI)
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store, no-cache, must-revalidate"
};

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
  });
}

function fmtToman(n) {
  return Math.round(Math.abs(n || 0)).toLocaleString("en-US") + " تومان";
}

function buildPrompt(body) {
  const tm = body.thisMonth || {};
  const lm = body.lastMonth || {};
  const cats = (tm.categories || []).slice(0, 5)
    .map((c) => `${c.name}: ${fmtToman(c.amount)}`).join("، ");
  return `مشاور مالی فارسی باش. ۴ تا ۷ جمله کوتاه. یک نکته عملی بگو. بدون مقدمه.
این ماه: درآمد ${fmtToman(tm.totalIncome)}، مخارج ${fmtToman(tm.totalExpense)}، مانده ${fmtToman((tm.totalIncome||0)-(tm.totalExpense||0))}
دسته‌ها: ${cats || "—"}
ماه قبل: درآمد ${fmtToman(lm.totalIncome)}، مخارج ${fmtToman(lm.totalExpense)}`;
}

function extract(data) {
  if (!data) return "";
  if (typeof data === "string") return data.trim();
  if (data.response) return String(data.response).trim();
  if (data.result) return String(data.result).trim();
  if (data.choices?.[0]?.message?.content) return String(data.choices[0].message.content).trim();
  return "";
}

async function viaLlm7(prompt) {
  const models = ["gpt-oss", "codestral-latest", "minimax-m2.7"];
  for (const model of models) {
    try {
      const res = await fetch("https://api.llm7.io/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "Reply only in Persian. Be concise." },
            { role: "user", content: prompt }
          ],
          max_tokens: 500,
          temperature: 0.7
        })
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const text = extract(data);
      if (text) return { summary: text, model, provider: "llm7" };
    } catch (_) {}
  }
  return null;
}

async function viaWorkersAI(env, prompt) {
  if (!env.AI) return null;
  const models = ["@cf/meta/llama-3.1-8b-instruct", "@cf/meta/llama-3.2-3b-instruct"];
  for (const model of models) {
    try {
      const result = await env.AI.run(model, {
        messages: [
          { role: "system", content: "Reply in Persian only." },
          { role: "user", content: prompt }
        ],
        max_tokens: 600
      });
      const text = extract(result);
      if (text) return { summary: text, model, provider: "cloudflare-ai" };
    } catch (_) {}
  }
  return null;
}

async function handleAnalyze(request, env) {
  let body;
  try { body = await request.json(); } catch { return jsonResponse({ error: "invalid json" }, 400); }
  const prompt = buildPrompt(body);

  const a = await viaLlm7(prompt);
  if (a) return jsonResponse(a);

  const b = await viaWorkersAI(env, prompt);
  if (b) return jsonResponse(b);

  return jsonResponse({ error: "ai_request_failed" }, 502);
}

const DEFAULT_CATEGORIES = [
  { name: "خوراک", icon: "utensils" },
  { name: "حمل‌ونقل", icon: "car" },
  { name: "قبض‌ها", icon: "receipt" },
  { name: "خرید", icon: "shopping-bag" },
  { name: "تفریح", icon: "film" },
  { name: "درمان", icon: "stethoscope" },
  { name: "اقساط", icon: "credit-card" },
  { name: "سایر", icon: "package" }
];

const DEFAULT_INCOME_SOURCES = ["حقوق", "پاداش", "فروش", "هدیه", "سایر"];

function normalizeFa(str) {
  return String(str || "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[−–—]/g, "-")
    .replace(/\u200c/g, " ")
    .replace(/\r/g, "");
}

function tehranTodayISO() {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
  } catch (_) {
    return new Date(Date.now() + 3.5 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

function parseNumericAmount(raw) {
  const cleaned = normalizeFa(raw).replace(/[^\d]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 && n < 1e13 ? Math.round(n) : 0;
}

function parseIranianBankSms(rawText, opts = {}) {
  const norm = normalizeFa(rawText).trim();
  if (!norm) return { ok: false, ignored: true, reason: "empty" };

  // Ignore OTP / verification messages unless they clearly look like a balance transaction SMS
  const hasBalance = /(?:مانده|موجودی|بالانس)/.test(norm);
  const isOtp = /(?:رمز\s*پویا|رمز\s*دوم|رمز\s*یکبار|کد\s*تایید|کد\s*تأیید|کد\s*ورود|کد\s*فعالسازی|محرمانه|\botp\b|verification\s*code)/i.test(norm);
  if (isOtp && !hasBalance) {
    return { ok: false, ignored: true, reason: "otp" };
  }

  // Unit detection: explicit Toman stays as-is; Iranian bank SMS defaults to Rial -> divide by 10
  const explicitUnit = String(opts.unit || "").toLowerCase();
  const isToman = explicitUnit === "toman" || (explicitUnit !== "rial" && /(?:تومان|تومن)/.test(norm));
  const divisor = isToman ? 1 : 10;

  // Extract optional time/account metadata for deduplication signature
  const timeMatch = norm.match(/\b(\d{4}\s*-\s*\d{1,2}:\d{2}|\d{1,2}:\d{2}(?::\d{2})?)\b/);
  const acctMatch = norm.match(/(?:حساب|کارت)\s*[:：]?\s*([\d*xX-]{4,})/);
  const timeTag = timeMatch ? timeMatch[1].replace(/\s+/g, "") : "";
  const acctTag = acctMatch ? acctMatch[1].slice(-4) : "";

  // Remove balance, account/card numbers, reference numbers, and dates/times before amount extraction
  const stripped = norm
    .replace(/(?:مانده|موجودی|بالانس)\s*(?:فعلی|جدید|حساب|کل)?\s*[:：]?\s*[+-]?\s*[\d,٬،.]+\s*[+-]?\s*(?:ریال|تومان|تومن)?/g, "")
    .replace(/(?:شماره\s*کارت|شماره\s*حساب|حساب|کارت|شبا|پیگیری|مرجع|شناسه)\s*[:：]?\s*[\d*xX-]+/g, "")
    .replace(/\b\d{4}\s*-\s*\d{1,2}:\d{2}\b/g, "")
    .replace(/\b\d{2,4}[\/-]\d{1,2}[\/-]\d{1,2}\b/g, "")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, "");

  let rawNum = 0;
  let explicitSign = "";
  let opLabel = "";

  // Pattern 1: Labeled line like "پایانه فروش: 836,000-" or "واریز: 5,000,000+" or "مبلغ: 450,000 ریال"
  const skipLabels = /^(?:حساب|کارت|مانده|موجودی|بالانس|تاریخ|ساعت|زمان|پیگیری|مرجع|شماره|کد|بانک)$/;
  const lines = stripped.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const m = line.match(/^([^:：\d]{2,36}?)\s*[:：]\s*([+-])?\s*([0-9][0-9,٬،.]*)\s*([+-])?/);
    if (!m) continue;
    const lbl = m[1].trim();
    if (skipLabels.test(lbl)) continue;
    const n = parseNumericAmount(m[3]);
    if (n >= 100) {
      rawNum = n;
      explicitSign = m[2] || m[4] || "";
      if (lbl !== "مبلغ") opLabel = lbl;
      break;
    }
  }

  // Pattern 2: Signed formatted number anywhere ("-1,500,000" or "1,500,000-" or "+5,000,000")
  if (!rawNum) {
    const m =
      stripped.match(/([+-])\s*([0-9]{1,3}(?:[,٬،][0-9]{3})+|[0-9]{4,})/) ||
      stripped.match(/([0-9]{1,3}(?:[,٬،][0-9]{3})+|[0-9]{4,})\s*([+-])/);
    if (m) {
      const signFirst = m[1] === "+" || m[1] === "-";
      explicitSign = signFirst ? m[1] : m[2];
      rawNum = parseNumericAmount(signFirst ? m[2] : m[1]);
    }
  }

  // Pattern 3: Operation keyword followed by amount
  if (!rawNum) {
    const m = stripped.match(/(مبلغ|خرید(?:\s*اینترنتی)?|برداشت|واریز|انتقال(?:\s*وجه)?|پرداخت|کسر|بدهکار|بستانکار|پایانه\s*فروش)\s*(?:به\s*مبلغ)?\s*[:：]?\s*([0-9][0-9,٬،]*)/);
    if (m) {
      rawNum = parseNumericAmount(m[2]);
      if (m[1] !== "مبلغ") opLabel = m[1].trim();
    }
  }

  // Pattern 4: Fallback — comma-formatted number or number with ریال/تومان
  if (!rawNum) {
    const m =
      stripped.match(/([0-9]{1,3}(?:[,٬،][0-9]{3})+)\s*(?:ریال|تومان|تومن)?/) ||
      stripped.match(/([0-9]{3,})\s*(?:ریال|تومان|تومن)/);
    if (m) rawNum = parseNumericAmount(m[1]);
  }

  if (!rawNum) {
    return { ok: false, ignored: true, reason: "no_amount" };
  }

  const amount = Math.round(rawNum / divisor);
  if (!amount || amount <= 0) {
    return { ok: false, ignored: true, reason: "zero_amount" };
  }

  // Determine expense vs income
  let type = "expense";
  if (explicitSign === "-") {
    type = "expense";
  } else if (explicitSign === "+") {
    type = "income";
  } else if (/(?:واریز|بستانکار|دریافت\s*وجه|برگشت\s*وجه|سود\s*سپرده|افزایش\s*موجودی|حقوق)/.test(norm)) {
    type = "income";
  } else if (/(?:برداشت|بدهکار|خرید|پایانه|پوز|کسر|انتقال|پرداخت|کارت\s*به\s*کارت|شارژ|قبض|خودپرداز|کاهش\s*موجودی)/.test(norm)) {
    type = "expense";
  }

  // Fallback operation label from keywords if Pattern 1 didn't capture one
  if (!opLabel) {
    const kw = norm.match(/(پایانه\s*فروش|خرید\s*اینترنتی|کارت\s*به\s*کارت|پرداخت\s*قبض|خرید\s*شارژ|انتقال\s*وجه|انتقال|برداشت|واریز|خرید|پایا|ساتنا|خودپرداز)/);
    opLabel = kw ? kw[1].trim() : (type === "income" ? "واریز بانکی" : "تراکنش بانکی");
  }

  const date = tehranTodayISO();
  const hasJalaliDateTag = /^\d{4}-\d{1,2}:\d{2}$/.test(timeTag);
  const smsSig = hasJalaliDateTag
    ? `${type}|${amount}|${timeTag}|${acctTag}`
    : `${type}|${amount}|${date}|${timeTag}|${acctTag}`;

  return {
    ok: true,
    type,
    amount,
    rawAmount: rawNum,
    unit: isToman ? "toman" : "rial",
    note: opLabel.slice(0, 60),
    date,
    smsSig
  };
}

function emptyState(code) {
  return {
    incomes: [],
    expenses: [],
    categories: DEFAULT_CATEGORIES.slice(),
    syncCode: code,
    profile: { name: null, avatar: null },
    deletedIds: [],
    deletedSmsSigs: [],
    resolvedSms: {},
    updatedAt: Date.now()
  };
}

function pruneResolvedMap(map, limit = 120) {
  const entries = Object.entries(map || {});
  if (entries.length <= limit) return map || {};
  entries.sort((a, b) => ((b[1] && b[1].ts) || 0) - ((a[1] && a[1].ts) || 0));
  return Object.fromEntries(entries.slice(0, limit));
}

function mergeResolvedMaps(a, b) {
  const out = {};
  for (const src of [b, a]) {
    if (!src || typeof src !== "object") continue;
    for (const [id, info] of Object.entries(src)) {
      if (!info || typeof info !== "object") continue;
      if (!out[id] || ((info.ts || 0) >= (out[id].ts || 0))) {
        out[id] = info;
      }
    }
  }
  return pruneResolvedMap(out, 120);
}

function applyResolvedToItem(item, listKey, resolved) {
  if (!item || !item.id || !resolved[item.id]) return item;
  const info = resolved[item.id];
  if (listKey === "incomes" && info.source) item.source = info.source;
  else if (listKey === "expenses" && info.category) item.category = info.category;
  if (typeof info.note === "string" && info.note.trim()) item.note = info.note.trim().slice(0, 120);
  delete item.needsCategory;
  return item;
}

function mergeServerEntries(incoming, existing) {
  if (!existing || typeof existing !== "object") return { merged: false, state: incoming };
  const deleted = new Set([
    ...(Array.isArray(incoming.deletedIds) ? incoming.deletedIds : []),
    ...(Array.isArray(existing.deletedIds) ? existing.deletedIds : [])
  ]);
  const deletedSigs = new Set([
    ...(Array.isArray(incoming.deletedSmsSigs) ? incoming.deletedSmsSigs : []),
    ...(Array.isArray(existing.deletedSmsSigs) ? existing.deletedSmsSigs : [])
  ]);
  const resolved = mergeResolvedMaps(incoming.resolvedSms, existing.resolvedSms);
  incoming.deletedIds = [...deleted].slice(-100);
  incoming.deletedSmsSigs = [...deletedSigs].slice(-80);
  incoming.resolvedSms = resolved;
  let merged = false;

  for (const listKey of ["expenses", "incomes"]) {
    const extList = Array.isArray(existing[listKey]) ? existing[listKey] : [];
    const extById = new Map();
    for (const e of extList) {
      if (e && e.id) extById.set(e.id, e);
    }
    const incList = (Array.isArray(incoming[listKey]) ? incoming[listKey] : [])
      .filter((x) => x && !deleted.has(x.id) && !(x.smsSig && deletedSigs.has(x.smsSig)))
      .map((x) => {
        applyResolvedToItem(x, listKey, resolved);
        if (x.needsCategory && x.id && extById.has(x.id)) {
          const prev = extById.get(x.id);
          if (prev && !prev.needsCategory) {
            if (listKey === "incomes" && prev.source) x.source = prev.source;
            else if (listKey === "expenses" && prev.category) x.category = prev.category;
            if (prev.note) x.note = prev.note;
            delete x.needsCategory;
          }
        }
        return x;
      });
    const incIds = new Set(incList.map((x) => x && x.id).filter(Boolean));
    const incSigs = new Set(incList.map((x) => x && x.smsSig).filter(Boolean));
    for (const item of extList) {
      if (!item || !item.id) continue;
      const isExternal = item.fromSms || item.fromShortcut || String(item.id).startsWith("sms_") || String(item.id).startsWith("sc_");
      if (
        isExternal &&
        !incIds.has(item.id) &&
        !(item.smsSig && incSigs.has(item.smsSig)) &&
        !deleted.has(item.id) &&
        !(item.smsSig && deletedSigs.has(item.smsSig))
      ) {
        incList.push(applyResolvedToItem(item, listKey, resolved));
        incIds.add(item.id);
        if (item.smsSig) incSigs.add(item.smsSig);
        merged = true;
      }
    }
    incoming[listKey] = incList;
  }
  return { merged, state: incoming };
}

async function readParams(request, url) {
  const out = {};
  for (const [k, v] of url.searchParams.entries()) out[k] = v;
  if (request.method === "POST") {
    const ct = (request.headers.get("content-type") || "").toLowerCase();
    try {
      if (ct.includes("application/json")) {
        const j = await request.json();
        if (j && typeof j === "object") Object.assign(out, j);
      } else if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
        const fd = await request.formData();
        for (const [k, v] of fd.entries()) out[k] = typeof v === "string" ? v : "";
      } else {
        const txt = await request.text();
        if (txt) {
          try {
            const j = JSON.parse(txt);
            if (j && typeof j === "object") Object.assign(out, j);
          } catch (_) {
            out.sms = out.sms || txt;
          }
        }
      }
    } catch (_) {}
  }
  return out;
}

function normalizeEntryType(raw) {
  const t = normalizeFa(raw).trim().toLowerCase();
  if (t === "income" || t === "درآمد" || t === "واریز" || t === "ورودی") return "income";
  return "expense";
}

async function handleQuickAdd(request, env, url) {
  const p = await readParams(request, url);
  const code = normalizeFa(p.code || "").trim();
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ ok: false, error: "invalid_code", message: "کد همگام‌سازی ۶ رقمی معتبر نیست" }, 400);
  }
  const amount = parseNumericAmount(p.amount);
  if (!amount) {
    return jsonResponse({ ok: false, error: "invalid_amount", message: "مبلغ معتبر وارد نشده است" }, 400);
  }
  const type = normalizeEntryType(p.type);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(p.date || "")) ? String(p.date) : tehranTodayISO();
  const note = String(p.note || "").trim().slice(0, 120);

  const key = `data:${code}`;
  const rawStored = await env.DNK_KV.get(key);
  const state = rawStored ? JSON.parse(rawStored) : emptyState(code);
  if (!Array.isArray(state.expenses)) state.expenses = [];
  if (!Array.isArray(state.incomes)) state.incomes = [];
  if (!Array.isArray(state.categories) || !state.categories.length) state.categories = DEFAULT_CATEGORIES.slice();

  const id = "sc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let label = "";

  if (type === "income") {
    const rawSource = normalizeFa(p.source || p.category || "سایر").trim();
    const source = DEFAULT_INCOME_SOURCES.includes(rawSource) ? rawSource : "سایر";
    state.incomes.push({
      id,
      amount,
      source,
      note: note || (rawSource !== source ? rawSource : ""),
      date,
      createdAt: Date.now(),
      fromShortcut: true
    });
    label = source;
  } else {
    const rawCat = normalizeFa(p.category || "سایر").trim();
    const matchedCat = state.categories.find((c) => normalizeFa(c.name) === rawCat);
    const category = matchedCat ? matchedCat.name : (rawCat && rawCat.length <= 24 ? rawCat : "سایر");
    if (!matchedCat && category !== "سایر") {
      state.categories.push({ name: category, icon: "tag" });
    }
    state.expenses.push({
      id,
      amount,
      category,
      note,
      date,
      createdAt: Date.now(),
      fromShortcut: true
    });
    label = category;
  }

  state.updatedAt = Date.now();
  await env.DNK_KV.put(key, JSON.stringify(state));

  return jsonResponse({
    ok: true,
    id,
    type,
    amount,
    category: label,
    date,
    message: `ثبت شد: ${fmtToman(amount)} (${label})`
  });
}

async function handleSmsAdd(request, env, url) {
  const p = await readParams(request, url);
  const code = normalizeFa(p.code || "").trim();
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ ok: false, error: "invalid_code", message: "کد همگام‌سازی ۶ رقمی معتبر نیست" }, 400);
  }
  const smsText = String(p.sms || p.text || p.message || "").trim();
  const parsed = parseIranianBankSms(smsText, { unit: p.unit });
  if (!parsed.ok) {
    return jsonResponse({
      ok: true,
      ignored: true,
      reason: parsed.reason,
      message: "پیامک تراکنشی نبود و نادیده گرفته شد"
    });
  }

  const key = `data:${code}`;
  const rawStored = await env.DNK_KV.get(key);
  const state = rawStored ? JSON.parse(rawStored) : emptyState(code);
  if (!Array.isArray(state.expenses)) state.expenses = [];
  if (!Array.isArray(state.incomes)) state.incomes = [];
  if (!Array.isArray(state.categories) || !state.categories.length) state.categories = DEFAULT_CATEGORIES.slice();

  const targetList = parsed.type === "income" ? state.incomes : state.expenses;
  const deletedSigs = new Set(Array.isArray(state.deletedSmsSigs) ? state.deletedSmsSigs : []);
  const now = Date.now();
  const isDup = deletedSigs.has(parsed.smsSig) || targetList.some((x) => {
    if (!x) return false;
    if (x.smsSig && x.smsSig === parsed.smsSig) return true;
    return x.fromSms && x.amount === parsed.amount && x.date === parsed.date && Math.abs(now - (x.createdAt || 0)) < 90000;
  });
  if (isDup) {
    return jsonResponse({
      ok: true,
      duplicate: true,
      type: parsed.type,
      amount: parsed.amount,
      message: "این پیامک قبلاً ثبت شده است"
    });
  }

  const id = "sms_" + now.toString(36) + Math.random().toString(36).slice(2, 6);
  const rawCat = normalizeFa(p.category || p.source || "").trim();
  const hasExplicitCat = !!rawCat;

  if (parsed.type === "income") {
    const source = hasExplicitCat && DEFAULT_INCOME_SOURCES.includes(rawCat) ? rawCat : "سایر";
    state.incomes.push({
      id,
      amount: parsed.amount,
      source,
      note: parsed.note,
      date: parsed.date,
      createdAt: now,
      fromSms: true,
      needsCategory: !hasExplicitCat,
      smsSig: parsed.smsSig
    });
  } else {
    const matchedCat = hasExplicitCat ? state.categories.find((c) => normalizeFa(c.name) === rawCat) : null;
    const category = matchedCat ? matchedCat.name : "سایر";
    state.expenses.push({
      id,
      amount: parsed.amount,
      category,
      note: parsed.note,
      date: parsed.date,
      createdAt: now,
      fromSms: true,
      needsCategory: !matchedCat,
      smsSig: parsed.smsSig
    });
  }

  state.updatedAt = now;
  await env.DNK_KV.put(key, JSON.stringify(state));

  const verb = parsed.type === "income" ? "درآمد" : "خرج";
  return jsonResponse({
    ok: true,
    id,
    type: parsed.type,
    amount: parsed.amount,
    note: parsed.note,
    date: parsed.date,
    message: `${verb} ثبت شد: ${fmtToman(parsed.amount)} (${parsed.note})`
  });
}

async function handleCategories(env, url) {
  const code = normalizeFa(url.searchParams.get("code") || "").trim();
  let cats = DEFAULT_CATEGORIES.map((c) => c.name);
  if (/^\d{6}$/.test(code)) {
    const rawStored = await env.DNK_KV.get(`data:${code}`);
    if (rawStored) {
      try {
        const parsed = JSON.parse(rawStored);
        if (Array.isArray(parsed.categories) && parsed.categories.length) {
          cats = parsed.categories.map((c) => c.name).filter(Boolean);
        }
      } catch (_) {}
    }
  }
  if (url.searchParams.get("format") === "text") {
    return new Response(cats.join("\n"), {
      headers: { ...CORS_HEADERS, "Content-Type": "text/plain; charset=utf-8" }
    });
  }
  return jsonResponse({ categories: cats, incomeSources: DEFAULT_INCOME_SOURCES });
}

async function handleSmsResolve(request, env, url) {
  const p = await readParams(request, url);
  const code = normalizeFa(p.code || "").trim();
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ ok: false, error: "invalid_code" }, 400);
  }
  const id = String(p.id || "").trim();
  if (!id) return jsonResponse({ ok: false, error: "invalid_id" }, 400);
  const type = normalizeEntryType(p.type);
  const action = String(p.action || "categorize").toLowerCase();
  const key = `data:${code}`;
  const rawStored = await env.DNK_KV.get(key);
  if (!rawStored) return jsonResponse({ ok: true, missing: true });

  const state = JSON.parse(rawStored);
  if (!Array.isArray(state.expenses)) state.expenses = [];
  if (!Array.isArray(state.incomes)) state.incomes = [];

  const listKey = type === "income" ? "incomes" : "expenses";
  const now = Date.now();

  const deletedIds = new Set([
    ...(Array.isArray(state.deletedIds) ? state.deletedIds : []),
    ...(Array.isArray(p.deletedIds) ? p.deletedIds : [])
  ]);
  const deletedSigs = new Set([
    ...(Array.isArray(state.deletedSmsSigs) ? state.deletedSmsSigs : []),
    ...(Array.isArray(p.deletedSmsSigs) ? p.deletedSmsSigs : [])
  ]);
  let resolved = mergeResolvedMaps(p.resolvedSms, state.resolvedSms);

  if (action === "delete") {
    const existing = state[listKey].find((x) => x && x.id === id);
    const sig = (existing && existing.smsSig) || (p.smsSig ? String(p.smsSig) : "");
    deletedIds.add(id);
    if (sig) deletedSigs.add(sig);
  } else {
    const picked = normalizeFa(p.category || p.source || "سایر").trim() || "سایر";
    const customNote = typeof p.note === "string" ? p.note.trim().slice(0, 120) : "";
    resolved[id] = type === "income"
      ? { source: picked, ...(customNote ? { note: customNote } : {}), ts: now }
      : { category: picked, ...(customNote ? { note: customNote } : {}), ts: now };
    resolved = pruneResolvedMap(resolved, 120);
  }

  state.deletedIds = [...deletedIds].slice(-100);
  state.deletedSmsSigs = [...deletedSigs].slice(-80);
  state.resolvedSms = resolved;

  for (const lk of ["expenses", "incomes"]) {
    state[lk] = state[lk]
      .filter((x) => x && !deletedIds.has(x.id) && !(x.smsSig && deletedSigs.has(x.smsSig)))
      .map((x) => applyResolvedToItem(x, lk, resolved));
  }

  state.updatedAt = now;
  await env.DNK_KV.put(key, JSON.stringify(state));
  return jsonResponse({ ok: true, updatedAt: now });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
    if (url.pathname === "/analyze" && request.method === "POST") return handleAnalyze(request, env);
    if (url.pathname === "/quick-add" && (request.method === "POST" || request.method === "GET")) {
      return handleQuickAdd(request, env, url);
    }
    if (url.pathname === "/sms-add" && (request.method === "POST" || request.method === "GET")) {
      return handleSmsAdd(request, env, url);
    }
    if (url.pathname === "/sms-resolve" && request.method === "POST") {
      return handleSmsResolve(request, env, url);
    }
    if (url.pathname === "/categories" && request.method === "GET") {
      return handleCategories(env, url);
    }
    if (url.pathname !== "/data") return new Response("Not found", { status: 404, headers: CORS_HEADERS });
    const code = url.searchParams.get("code");
    if (!code || !/^\d{6}$/.test(code)) return jsonResponse({ error: "invalid code" }, 400);
    const key = `data:${code}`;
    if (request.method === "GET") {
      const stored = await env.DNK_KV.get(key);
      if (!stored) return jsonResponse({ error: "not found" }, 404);
      return new Response(stored, { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
    }
    if (request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return jsonResponse({ error: "invalid json" }, 400); }
      const rawExisting = await env.DNK_KV.get(key);
      let merged = false;
      if (rawExisting) {
        try {
          const res = mergeServerEntries(body, JSON.parse(rawExisting));
          body = res.state;
          merged = res.merged;
        } catch (_) {}
      }
      body.updatedAt = Date.now();
      await env.DNK_KV.put(key, JSON.stringify(body));
      return jsonResponse({ ok: true, merged, updatedAt: body.updatedAt });
    }
    return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
  }
};
