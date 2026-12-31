// =========================================================
// تنظیمات
// =========================================================
const CONFIG = {
  WORKER_URL: "https://dakhl-o-kharj.work-rezvanian.workers.dev"
};

const STORAGE_KEY = "dnk_data_v1";
const ICON_CDN_VERSION = "0.400.0";
function iconUrl(key) {
  return `https://cdn.jsdelivr.net/npm/lucide-static@${ICON_CDN_VERSION}/icons/${key}.svg`;
}
function iconSpanHTML(key, extraStyle) {
  return `<span class="icon-mask" style="--icon-url:url('${iconUrl(key)}');${extraStyle || ""}"></span>`;
}

const ICON_CHOICES = [
  "utensils", "car", "receipt", "shopping-bag", "film", "stethoscope",
  "home", "book-open", "gift", "plane", "coffee", "zap",
  "smartphone", "dog", "shirt", "spray-can", "gamepad-2", "baby",
  "wallet", "dumbbell", "brush", "graduation-cap", "heart-pulse", "package",
  "credit-card"
];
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
const DEFAULT_ICON_MAP = { "خوراک": "utensils", "حمل‌ونقل": "car", "قبض‌ها": "receipt", "خرید": "shopping-bag", "تفریح": "film", "درمان": "stethoscope", "اقساط": "credit-card", "سایر": "package" };
const INCOME_SOURCE_ICON = { "حقوق": "briefcase", "پاداش": "award", "فروش": "tag", "هدیه": "gift", "سایر": "wallet" };
const CATEGORY_COLORS = [
  "#FF5252", "#FF9100", "#FFC400", "#4CAF50",
  "#00BCD4", "#5C6BC0", "#AB47BC", "#EC407A"
];
const CATEGORY_COLOR_CHOICES = [
  "#FF6B6B", "#FF922B", "#FFA94D", "#FFD43B", "#94D82D", "#69DB7C", "#20C997",
  "#22B8CF", "#4DABF7", "#4C6EF5", "#7950F2", "#9775FA", "#DA77F2", "#F783AC",
  "#495057", "#868E96"
];
const CARD_PALETTE = [
  { bg: "#FDDCAE", icon: "#D48806" },
  { bg: "#BADAFF", icon: "#1D6ABF" },
  { bg: "#FDCCA8", icon: "#D2611B" },
  { bg: "#DCC8F5", icon: "#7B3FC2" },
  { bg: "#FDC4CC", icon: "#C42D3D" },
  { bg: "#B8E8E0", icon: "#2A8C7A" },
  { bg: "#C5E0B4", icon: "#4A7A2F" },
  { bg: "#C8C8E2", icon: "#4A4EA0" }
];
const INCOME_CARD_PALETTE = [
  { bg: "#E3F1EF", icon: "#2F7A72" },
  { bg: "#E7F5EF", icon: "#3C8C82" },
  { bg: "#E3F1DE", icon: "#6B8E5A" },
  { bg: "#FBF2D8", icon: "#C9A227" },
  { bg: "#E4EEF6", icon: "#5B7CB0" }
];
const INCOME_SOURCES = ["حقوق", "پاداش", "فروش", "هدیه", "سایر"];

let state = loadState();
let selectedExpenseCategoryName = null;
let selectedNewCategoryIcon = ICON_CHOICES[0];
let selectedNewCategoryColor = CATEGORY_COLOR_CHOICES[0];
let expenseListFilter = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      let categories = parsed.categories;
      if (!categories || !categories.length) {
        categories = DEFAULT_CATEGORIES.slice();
      } else if (typeof categories[0] === "string") {
        categories = categories.map((name) => ({ name, icon: DEFAULT_ICON_MAP[name] || "package" }));
      } else if (categories[0] && !categories[0].icon) {
        // migrate from older emoji-based structure
        categories = categories.map((c) => ({ name: c.name, icon: DEFAULT_ICON_MAP[c.name] || "package" }));
      }
      return {
        incomes: parsed.incomes || [],
        expenses: parsed.expenses || [],
        installments: parsed.installments || [],
        categories,
        budget: parsed.budget || { total: 0, categories: {} }, todo: parsed.todo || null,
        syncCode: parsed.syncCode || null,
        profile: parsed.profile || { name: null, avatar: null },
        deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
        deletedSmsSigs: Array.isArray(parsed.deletedSmsSigs) ? parsed.deletedSmsSigs : [],
        resolvedSms: (parsed.resolvedSms && typeof parsed.resolvedSms === "object") ? parsed.resolvedSms : {},
        updatedAt: parsed.updatedAt || Date.now()
      };
    }
  } catch (e) { /* ignore corrupt state */ }
  return { incomes: [], expenses: [], installments: [], categories: DEFAULT_CATEGORIES.slice(), budget: { total: 0, categories: {} }, todo: null, syncCode: null, profile: { name: null, avatar: null }, deletedIds: [], deletedSmsSigs: [], resolvedSms: {}, updatedAt: Date.now() };
}

function saveState({ sync = true, immediate = false, preserveUpdatedAt = false } = {}) {
  if (!preserveUpdatedAt) state.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  renderAll();
  if (sync && state.syncCode) {
    if (immediate) {
      clearTimeout(syncTimer);
      pushToServer();
    } else {
      scheduleSync();
    }
  }
}

// =========================================================
// Jalali (Persian) calendar conversion — jalaali algorithm
// =========================================================
function jdiv(a, b) { return ~~(a / b); }
function jmod(a, b) { return a - ~~(a / b) * b; }

const JALALI_BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

function jalCal(jy) {
  const bl = JALALI_BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = JALALI_BREAKS[0];
  let jump = 0;
  let jm;
  for (let i = 1; i < bl; i += 1) {
    jm = JALALI_BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + jdiv(jump, 33) * 8 + jdiv(jmod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ = leapJ + jdiv(n, 33) * 8 + jdiv(jmod(n, 33) + 3, 4);
  if (jmod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = jdiv(gy, 4) - jdiv((jdiv(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + jdiv(jump, 33) * 33;
  let leap = jmod(jmod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

function g2d(gy, gm, gd) {
  let d = jdiv((gy + jdiv(gm - 8, 6) + 100100) * 1461, 4) + jdiv(153 * jmod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - jdiv(jdiv(gy + 100100 + jdiv(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + jdiv(jdiv(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = jdiv(jmod(j, 1461), 4) * 5 + 308;
  const gd = jdiv(jmod(i, 153), 5) + 1;
  const gm = jmod(jdiv(i, 153), 12) + 1;
  const gy = jdiv(j, 1461) - 100100 + jdiv(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy, jm, jd) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - jdiv(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let jd, jm;
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + jdiv(k, 31);
      jd = jmod(k, 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + jdiv(k, 30);
  jd = jmod(k, 30) + 1;
  return { jy, jm, jd };
}

function toJalaali(gy, gm, gd) { return d2j(g2d(gy, gm, gd)); }
function toGregorian(jy, jm, jd) { return d2g(j2d(jy, jm, jd)); }
function isLeapJalaliYear(jy) { return jalCal(jy).leap === 1; }
function jalaaliMonthLength(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaliYear(jy) ? 30 : 29;
}

const JALALI_MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

function todayJalali() {
  const now = new Date();
  return toJalaali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function addMonthsJalali(jy, jm, delta) {
  let total = (jy * 12 + (jm - 1)) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12 + 12) % 12 + 1;
  return { jy: ny, jm: nm };
}
function calendarDayOfWeekIndex(jy, jm, jd) {
  const g = toGregorian(jy, jm, jd);
  const jsDay = new Date(g.gy, g.gm - 1, g.gd).getDay(); // 0=Sun..6=Sat
  return (jsDay + 1) % 7; // 0=Sat..6=Fri, matches Persian week order
}

// =========================================================
// Digit / number helpers
// =========================================================
function toPersianDigits(str) {
  const fa = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  return String(str).replace(/[0-9]/g, (d) => fa[d]);
}
function normalizeDigits(str) {
  const persian = "۰۱۲۳۴۵۶۷۸۹";
  const arabic = "٠١٢٣٤٥٦٧٨٩";
  return String(str)
    .replace(/[۰-۹]/g, (d) => persian.indexOf(d))
    .replace(/[٠-٩]/g, (d) => arabic.indexOf(d));
}
function fmtAmount(n) {
  const sign = n < 0 ? "−" : "";
  const rounded = Math.round(Math.abs(n));
  const grouped = rounded.toLocaleString("en-US");
  return sign + toPersianDigits(grouped).replace(/,/g, "٬");
}

// Animated number counter with sign prefix (for balance display)
function animateNumberWithSign(el, target, duration = 800, sign = "") {
  if (!el) return;
  const absTarget = Math.abs(target);
  const unitEl = el.querySelector(".month-balance-unit");
  const unitText = unitEl ? unitEl.textContent : "تومان";
  const startTime = performance.now();
  function tick(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const ease = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(absTarget * ease);
    el.innerHTML = `${sign}${fmtAmount(current)} <span class="month-balance-unit">${unitText}</span>`;
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// Animated number counter — smoothly counts from current value to target
function animateNumber(el, target, duration = 600) {
  if (!el) return;
  // Use normalizeDigits to correctly parse Persian/Arabic digits
  const startText = normalizeDigits(el.textContent.replace(/[^0-9−۰-۹٠-٩]/g, "")).replace(/−/g, "-");
  const start = parseInt(startText) || 0;
  if (start === target) { el.textContent = fmtAmount(target); return; }
  const startTime = performance.now();
  function tick(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    // ease-out cubic
    const ease = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(start + (target - start) * ease);
    el.textContent = fmtAmount(current);
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function fmtCompactEn(n) {
  const sign = n > 0 ? "+" : (n < 0 ? "-" : "");
  const abs = Math.abs(n);
  let out;
  if (abs >= 1000000) {
    const v = abs / 1000000;
    out = (Number.isInteger(v) ? v : Math.round(v * 10) / 10) + "M";
  } else if (abs >= 1000) {
    const v = abs / 1000;
    out = (Number.isInteger(v) ? v : Math.round(v * 10) / 10) + "k";
  } else if (abs > 0) {
    out = String(Math.round(abs));
  } else {
    return "";
  }
  return sign + out;
}

// =========================================================
// Amount input live formatting
// =========================================================
function attachAmountFormatting(input) {
  input.addEventListener("input", () => {
    const digitsOnly = normalizeDigits(input.value).replace(/[^\d]/g, "");
    input.value = digitsOnly ? Number(digitsOnly).toLocaleString("en-US") : "";
  });
}
function getAmountValue(input) {
  const digitsOnly = normalizeDigits(input.value).replace(/[^\d]/g, "");
  return digitsOnly ? Number(digitsOnly) : 0;
}
attachAmountFormatting(document.getElementById("incomeAmount"));
attachAmountFormatting(document.getElementById("expenseAmount"));

// =========================================================
// Jalali date pickers
// =========================================================
function populateDateSelects(prefix, jy, jm, jd) {
  const daySel = document.getElementById(prefix + "Day");
  const monthSel = document.getElementById(prefix + "Month");
  const yearSel = document.getElementById(prefix + "Year");

  monthSel.innerHTML = JALALI_MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("");
  monthSel.value = jm;

  const curYear = todayJalali().jy;
  const years = [];
  for (let y = curYear - 8; y <= curYear + 1; y++) years.push(y);
  yearSel.innerHTML = years.map((y) => `<option value="${y}">${toPersianDigits(y)}</option>`).join("");
  yearSel.value = jy;

  fillDayOptions(jd);

  function fillDayOptions(selectedDay) {
    const len = jalaaliMonthLength(Number(yearSel.value), Number(monthSel.value));
    const days = [];
    for (let d = 1; d <= len; d++) days.push(d);
    daySel.innerHTML = days.map((d) => `<option value="${d}">${toPersianDigits(d)}</option>`).join("");
    daySel.value = Math.min(selectedDay, len);
  }

  monthSel.addEventListener("change", () => fillDayOptions(Number(daySel.value) || 1));
  yearSel.addEventListener("change", () => fillDayOptions(Number(daySel.value) || 1));
}

function setDatePickerToToday(prefix) {
  const j = todayJalali();
  populateDateSelects(prefix, j.jy, j.jm, j.jd);
}

function getISOFromDatePicker(prefix) {
  const jy = Number(document.getElementById(prefix + "Year").value);
  const jm = Number(document.getElementById(prefix + "Month").value);
  const jd = Number(document.getElementById(prefix + "Day").value);
  const g = toGregorian(jy, jm, jd);
  const mm = String(g.gm).padStart(2, "0");
  const dd = String(g.gd).padStart(2, "0");
  return `${g.gy}-${mm}-${dd}`;
}

function formatDateFa(iso) {
  const [gy, gm, gd] = iso.split("-").map(Number);
  const j = toJalaali(gy, gm, gd);
  return `${toPersianDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]} ${toPersianDigits(j.jy)}`;
}

setDatePickerToToday("income");
setDatePickerToToday("expense");

// ---------- Quick date picker (امروز / دیروز / تاریخ دلخواه) ----------
const dateQuickMode = { income: "today", expense: "today" };

function isoFromDate(d) {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
function isoToday() { return isoFromDate(new Date()); }
function isoYesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return isoFromDate(d);
}

function getSelectedISO(prefix) {
  const mode = dateQuickMode[prefix];
  if (mode === "today") return isoToday();
  if (mode === "yesterday") return isoYesterday();
  return getISOFromDatePicker(prefix);
}

function setupDateQuickPicker(prefix) {
  const group = document.getElementById(prefix + "DateQuick");
  const customWrap = document.getElementById(prefix + "CustomDate");
  group.querySelectorAll(".date-quick-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      group.querySelectorAll(".date-quick-btn").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      dateQuickMode[prefix] = btn.dataset.value;
      customWrap.style.display = btn.dataset.value === "custom" ? "grid" : "none";
    });
  });
}
function resetDateQuickPicker(prefix) {
  dateQuickMode[prefix] = "today";
  const group = document.getElementById(prefix + "DateQuick");
  group.querySelectorAll(".date-quick-btn").forEach((b) => b.classList.toggle("selected", b.dataset.value === "today"));
  document.getElementById(prefix + "CustomDate").style.display = "none";
}
setupDateQuickPicker("income");
setupDateQuickPicker("expense");

// ---------- Helpers ----------
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function catColor(name) {
  const cat = state.categories.find((c) => c.name === name);
  if (cat && cat.color) return cat.color;
  const idx = state.categories.findIndex((c) => c.name === name);
  return CATEGORY_COLORS[(idx >= 0 ? idx : 0) % CATEGORY_COLORS.length];
}
function catIcon(name) {
  const cat = state.categories.find((c) => c.name === name);
  return cat ? cat.icon : "package";
}

function applyStaticIcons() {
  document.querySelectorAll(".icon-mask[data-icon]").forEach((el) => {
    el.style.setProperty("--icon-url", `url('${iconUrl(el.dataset.icon)}')`);
  });
}
applyStaticIcons();

// ---------- Welcome screen (FLIP intro animation) ----------
function flipMove(fromEl, toEl, durationMs) {
  const fromRect = fromEl.getBoundingClientRect();
  const toRect = toEl.getBoundingClientRect();
  const scaleX = toRect.width / fromRect.width;
  const scaleY = toRect.height / fromRect.height;
  const dx = (toRect.left + toRect.width / 2) - (fromRect.left + fromRect.width / 2);
  const dy = (toRect.top + toRect.height / 2) - (fromRect.top + fromRect.height / 2);
  fromEl.style.transformOrigin = "center center";
  fromEl.style.transition = `transform ${durationMs}ms cubic-bezier(.4,0,.2,1)`;
  requestAnimationFrame(() => {
    fromEl.style.transform = `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`;
  });
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function setThemeColor(hex) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  meta.setAttribute("content", hex);
  requestAnimationFrame(() => {
    meta.setAttribute("content", hex + "fe");
    requestAnimationFrame(() => meta.setAttribute("content", hex));
  });
}

let _welcomeDone = false;
let _welcomeTimer = null;
function completeWelcomeIntro() {
  if (_welcomeDone) return;
  _welcomeDone = true;
  clearTimeout(_welcomeTimer);
  const overlay = document.getElementById("welcomeScreen");
  const DURATION = 520;
  const greeting = document.getElementById("welcomeGreeting");
  greeting.style.transition = "opacity .25s ease";
  greeting.style.opacity = "0";
  const lockArea = document.getElementById("welcomeLockArea");
  if (lockArea && lockArea.style.display !== "none") {
    lockArea.style.transition = "opacity .25s ease";
    lockArea.style.opacity = "0";
  }

  document.documentElement.classList.remove("welcome-active");
  setThemeColor("#EAF5F1");

  flipMove(document.getElementById("welcomeWatermark"), document.getElementById("headerWatermark"), DURATION);
  flipMove(document.getElementById("welcomeIconImg"), document.getElementById("headerBrandBadge"), DURATION);
  flipMove(document.getElementById("welcomeBrandText"), document.querySelector("#headerBrand .brand-text"), DURATION);
  document.getElementById("welcomeBg").style.opacity = "0";

  setTimeout(() => {
    overlay.style.display = "none";
    window._welcomeFinished = true;
    if (!isStandalone()) {
      document.getElementById("installGuide").hidden = false;
    }
    if (typeof maybeAutoOpenSmsPopup === "function") {
      setTimeout(() => maybeAutoOpenSmsPopup(), 120);
    }
  }, DURATION + 40);
}

function showWelcomeLockForm() {
  const greeting = document.getElementById("welcomeGreeting");
  greeting.textContent = "برنامه قفل‌شده است";
  const lockArea = document.getElementById("welcomeLockArea");
  lockArea.style.display = "";
  document.getElementById("welcomeLockForm").style.display = "";
  const faceIdBtn = document.getElementById("welcomeLockFaceId");
  const canUseFaceId = appLockStorage.isFaceIdEnabled() && !!appLockStorage.getFaceIdCredId();
  faceIdBtn.style.display = canUseFaceId ? "" : "none";
  document.getElementById("welcomeLockPin").focus();
  if (canUseFaceId) {
    // Offer Face ID immediately so the user isn't forced to type the PIN
    appLockFaceIdBtn.click();
  }
}

function initWelcomeScreen() {
  const overlay = document.getElementById("welcomeScreen");
  if (!overlay) return;
  _welcomeDone = false;
  clearTimeout(_welcomeTimer);
  document.documentElement.classList.add("welcome-active");
  setThemeColor("#0A4F4E");
  overlay.style.display = "";
  overlay.style.opacity = "";
  document.getElementById("welcomeBg").style.opacity = "";
  ["welcomeWatermark", "welcomeIconImg", "welcomeBrandText"].forEach((id) => {
    const el = document.getElementById(id);
    el.style.transition = "none";
    el.style.transform = "";
  });
  document.getElementById("welcomeGreeting").style.opacity = "";
  document.getElementById("welcomeGreeting").textContent = "خوش آمدید";
  document.getElementById("welcomeLockArea").style.display = "none";
  document.getElementById("welcomeLockArea").style.opacity = "";

  overlay.onclick = () => {
    if (!appLockStorage.isEnabled() || appLockStorage.isUnlocked()) {
      completeWelcomeIntro();
    }
  };

  _welcomeTimer = setTimeout(() => {
    if (appLockStorage.isEnabled() && !appLockStorage.isUnlocked()) {
      showWelcomeLockForm();
    } else {
      completeWelcomeIntro();
    }
  }, 750);
}
initWelcomeScreen();

document.getElementById("btnDismissInstallGuide").addEventListener("click", () => {
  document.getElementById("installGuide").hidden = true;
});

// ---------- Settings accordions: only one open at a time ----------
document.querySelectorAll('#tab-settings .settings-group').forEach((details) => {
  details.addEventListener("toggle", () => {
    if (!details.open) return;
    document.querySelectorAll('#tab-settings .settings-group').forEach((other) => {
      if (other !== details) other.open = false;
    });
  });
});

// ---------- Unified Native Bottom Sheet Controller ----------
window.BottomSheet = (function () {
  function syncBodySheetOpen() {
    const anyOpen = document.querySelector(".sheet-overlay.is-open, .sheet-overlay.show");
    document.body.classList.toggle("sheet-open", !!anyOpen);
  }

  function open(overlay) {
    if (!overlay) return;
    clearTimeout(overlay._bsTimer);
    const sheet = overlay.querySelector(".sheet");
    if (sheet) {
      sheet.style.removeProperty("transform");
      sheet.scrollTop = 0;
    }
    overlay.style.removeProperty("opacity");
    overlay.classList.remove("is-closing", "is-dragging");
    overlay.hidden = false;
    document.body.classList.add("sheet-open");
    // Force initial translate3d(0, 104%, 0) frame so slide-up transition always plays
    void overlay.offsetHeight;
    overlay.classList.add("is-open", "show");
  }

  function close(overlay, opts) {
    if (!overlay || overlay.hidden) {
      if (opts && opts.onAfterClose) opts.onAfterClose();
      return;
    }
    clearTimeout(overlay._bsTimer);
    const sheet = overlay.querySelector(".sheet");
    if (sheet) sheet.style.removeProperty("transform");
    overlay.style.removeProperty("opacity");
    overlay.classList.remove("is-open", "show", "is-dragging");

    const finish = () => {
      overlay.classList.remove("is-closing");
      overlay.hidden = true;
      syncBodySheetOpen();
      if (opts && opts.onAfterClose) opts.onAfterClose();
    };

    if (opts && opts.immediate) {
      finish();
      return;
    }
    overlay.classList.add("is-closing");
    syncBodySheetOpen();
    overlay._bsTimer = setTimeout(finish, 250);
  }

  function enableDrag(overlay, closeFn) {
    if (!overlay || overlay._bsDragBound) return;
    overlay._bsDragBound = true;
    overlay._bsCloseFn = closeFn;
    const sheet = overlay.querySelector(".sheet");
    if (!sheet) return;

    let startY = 0;
    let startX = 0;
    let startTime = 0;
    let currentDy = 0;
    let active = false;
    let tracking = false;
    let fromHandle = false;

    sheet.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      const target = e.target;
      fromHandle = !!target.closest(".sheet-handle, .entry-sheet-head");
      if (!fromHandle && target.closest("input, textarea, select, [contenteditable]")) return;
      if (!fromHandle && sheet.scrollTop > 2) return;
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      startTime = Date.now();
      currentDy = 0;
      tracking = true;
      active = false;
    }, { passive: true });

    sheet.addEventListener("touchmove", (e) => {
      if (!tracking || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      const dx = e.touches[0].clientX - startX;
      if (!active) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (!fromHandle && (dy <= 0 || Math.abs(dx) > Math.abs(dy) || sheet.scrollTop > 2)) {
          tracking = false;
          return;
        }
        active = true;
        overlay.classList.add("is-dragging");
      }
      e.preventDefault();
      currentDy = dy > 0 ? dy : dy * 0.14;
      sheet.style.setProperty("transform", `translate3d(0, ${currentDy.toFixed(1)}px, 0)`, "important");
      if (currentDy > 0) {
        const alpha = Math.max(0.18, 1 - currentDy / 360);
        overlay.style.setProperty("opacity", alpha.toFixed(3), "important");
      }
    }, { passive: false });

    const endDrag = () => {
      if (!tracking) return;
      tracking = false;
      if (!active) return;
      active = false;
      overlay.classList.remove("is-dragging");
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = currentDy / elapsed;
      if (currentDy > 85 || (currentDy > 28 && velocity > 0.52)) {
        try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
        closeFn();
      } else {
        sheet.style.removeProperty("transform");
        overlay.style.removeProperty("opacity");
      }
    };

    sheet.addEventListener("touchend", endDrag, { passive: true });
    sheet.addEventListener("touchcancel", endDrag, { passive: true });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const opens = document.querySelectorAll(".sheet-overlay.is-open, .sheet-overlay.show");
    if (!opens.length) return;
    const top = opens[opens.length - 1];
    if (typeof top._bsCloseFn === "function") top._bsCloseFn();
    else close(top);
  });

  return { open, close, enableDrag };
})();

// ---------- Entry Bottom Sheet (for + button on Dashboard / Analysis / Settings) ----------
function restoreEntryFormToTab() {
  const host = document.getElementById("entryFormHost");
  const bundle = document.getElementById("entryFormBundle");
  if (host && bundle && bundle.parentElement !== host) {
    host.appendChild(bundle);
  }
}

function isEntrySheetOpen() {
  const ov = document.getElementById("entrySheetOverlay");
  return !!(ov && !ov.hidden && (ov.classList.contains("is-open") || ov.classList.contains("show")));
}

function openEntrySheet(mode = "expense") {
  const ov = document.getElementById("entrySheetOverlay");
  const body = document.getElementById("entrySheetBody");
  const bundle = document.getElementById("entryFormBundle");
  if (!ov || !body || !bundle) {
    switchTab("entry");
    setEntryMode(mode);
    return;
  }
  if (bundle.parentElement !== body) {
    body.appendChild(bundle);
  }
  setEntryMode(mode);
  window.BottomSheet.open(ov);
}

function closeEntrySheet(immediate = false) {
  const ov = document.getElementById("entrySheetOverlay");
  if (!ov) return;
  window.BottomSheet.close(ov, {
    immediate,
    onAfterClose: () => {
      if (ov.hidden) restoreEntryFormToTab();
    }
  });
}

(function initEntrySheetBindings() {
  const ov = document.getElementById("entrySheetOverlay");
  const closeBtn = document.getElementById("entrySheetCloseBtn");
  if (closeBtn) closeBtn.addEventListener("click", () => closeEntrySheet());
  if (ov) {
    ov.addEventListener("click", (e) => {
      if (e.target === ov) closeEntrySheet();
    });
    window.BottomSheet.enableDrag(ov, () => closeEntrySheet());
  }
})();

// ---------- Tabs ----------
let _lastNonEntryTab = "dashboard";

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    if (target === "entry") {
      const current = document.querySelector(".tab.active");
      const curTab = current ? current.id.replace("tab-", "") : "dashboard";
      if (curTab === "entry") {
        switchTab(_lastNonEntryTab || "dashboard");
        return;
      }
      if (curTab === "installments") {
        try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
        if (typeof window.openInstallmentAddSheet === "function") {
          window.openInstallmentAddSheet();
        } else {
          const fab = document.getElementById("fab");
          if (fab) fab.click();
        }
        return;
      }
      if (curTab === "todo") {
        try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
        try {
          if (typeof setupTodoUI === "function") setupTodoUI();
          if (typeof piOpenSheet === "function") {
            piOpenSheet(state.todo && state.todo.openId);
            return;
          }
        } catch (e) { console.warn("todo add", e); }
        const piFab = document.getElementById("piFab");
        if (piFab) piFab.click();
        return;
      }
      // Dashboard, Analysis, Settings → باز شدن فرم ثبت تراکنش به صورت Bottom Sheet
      try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
      openEntrySheet("expense");
      return;
    }
    switchTab(target);
  });
});

function updateTodoNavBadge() {
  const dot = document.getElementById("navBadgeTodo");
  if (!dot) return;
  try {
    const lists = (state && state.todo && Array.isArray(state.todo.lists)) ? state.todo.lists : [];
    let urgent = false;
    for (const f of lists) {
      for (const t of (f.tasks || [])) {
        if (!t.done && t.due && typeof piDayDiff === "function" && piDayDiff(t.due) <= 0) {
          urgent = true;
          break;
        }
      }
      if (urgent) break;
    }
    dot.hidden = !urgent;
  } catch (_) {}
}

/* ---------- Floating Dock Sliding Pill ---------- */
function moveNavBead(tab, opts = {}) {
  if (window.GlisseDock && typeof window.GlisseDock.setTab === "function") {
    return window.GlisseDock.setTab(tab || "dashboard", !!opts.instant);
  }
  const nav = document.getElementById("bottomNav") || document.querySelector(".bottom-nav");
  const bead = document.getElementById("navBead");
  if (!nav || !bead) return false;
  const tabId = tab || "dashboard";
  const btn = nav.querySelector('.nav-btn[data-tab="' + tabId + '"]');

  // تب ثبت (+) یا تنظیمات بیرون از کپسول ۴تایی است؛ کپسول نرم محو شود
  if (!btn) {
    nav.classList.add("bead-hidden");
    return true;
  }

  const navRect = nav.getBoundingClientRect();
  const btnRect = btn.getBoundingClientRect();
  if (navRect.width < 20 || btnRect.width < 4) return false;

  const pad = 4;
  const beadW = Math.max(48, Math.round(btnRect.width - 2));
  const rawLeft = btnRect.left - navRect.left + 1;
  const left = Math.max(pad, Math.min(navRect.width - beadW - pad, rawLeft));
  if (!isFinite(left)) return false;

  const prevX = parseFloat(bead.dataset.x);
  const nextX = Math.round(left);
  if (bead.classList.contains("is-ready") && isFinite(prevX) && Math.abs(prevX - nextX) > 6) {
    bead.classList.remove("is-traveling");
    void bead.offsetWidth;
    bead.classList.add("is-traveling");
    clearTimeout(bead._trT);
    bead._trT = setTimeout(() => bead.classList.remove("is-traveling"), 380);
  }

  nav.classList.remove("bead-hidden");
  bead.style.width = beadW + "px";
  bead.style.left = "0px";
  bead.style.marginLeft = "0px";
  bead.style.marginTop = "0px";
  bead.style.setProperty("transform", `translate3d(${nextX}px, 0, 0)`, "important");
  bead.dataset.x = String(nextX);
  bead.dataset.w = String(beadW);
  bead.classList.add("is-ready");
  return true;
}

function setupMeniscusNavDrag() {
  const nav = document.getElementById("bottomNav");
  const bead = document.getElementById("navBead");
  if (!nav || !bead || nav._meniscusDrag || nav._glisseInit || window.GlisseDock) return;
  nav._meniscusDrag = true;

  let dragging = false;
  let pointerId = null;
  let longDrag = false;
  let startX = 0;
  let lastX = 0;
  let lastHoverTab = null;

  function tabs() {
    return Array.from(nav.querySelectorAll(".nav-btn"));
  }
  function nearestTab(clientX) {
    const list = tabs();
    let best = list[0], bestDist = Infinity;
    list.forEach((b) => {
      const r = b.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const d = Math.abs(cx - clientX);
      if (d < bestDist) { bestDist = d; best = b; }
    });
    return best;
  }
  function moveBeadToClient(clientX) {
    const navRect = nav.getBoundingClientRect();
    const beadW = parseFloat(bead.dataset.w) || (navRect.width / Math.max(1, tabs().length)) - 2;
    const pad = 4;
    let left = (clientX - navRect.left) - beadW / 2;
    left = Math.max(pad, Math.min(navRect.width - beadW - pad, left));
    nav.classList.remove("bead-hidden");
    bead.style.setProperty("transform", `translate3d(${Math.round(left)}px, 0, 0) scale(1.06, 0.95)`, "important");
  }

  nav.addEventListener("pointerdown", (e) => {
    if (e.button != null && e.button !== 0) return;
    dragging = true;
    longDrag = false;
    startX = e.clientX;
    lastX = e.clientX;
    lastHoverTab = null;
    pointerId = e.pointerId;
  });
  nav.addEventListener("pointermove", (e) => {
    if (!dragging || (pointerId != null && e.pointerId !== pointerId)) return;
    if (!longDrag && Math.abs(e.clientX - startX) > 10) {
      longDrag = true;
      try { nav.setPointerCapture(pointerId); } catch (_) {}
      bead.classList.add("is-dragging");
    }
    lastX = e.clientX;
    if (!longDrag) return;
    moveBeadToClient(e.clientX);
    const near = nearestTab(e.clientX);
    tabs().forEach((b) => b.classList.toggle("is-drag-target", b === near));
    if (near && near.dataset.tab !== lastHoverTab) {
      lastHoverTab = near.dataset.tab;
      try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
    }
  });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    bead.classList.remove("is-dragging");
    tabs().forEach((b) => b.classList.remove("is-drag-target"));
    try { nav.releasePointerCapture(pointerId); } catch (_) {}
    pointerId = null;
    if (!longDrag) return;
    const near = nearestTab(e.clientX || lastX);
    if (near && near.dataset.tab) {
      switchTab(near.dataset.tab);
    } else {
      const active = nav.querySelector(".nav-btn.active");
      if (active) moveNavBead(active.dataset.tab);
    }
    longDrag = false;
  }
  nav.addEventListener("pointerup", endDrag);
  nav.addEventListener("pointercancel", endDrag);
}


const _tabOrder = ["dashboard", "analysis", "installments", "todo", "entry", "settings"];
function switchTab(tab, opts = {}) {
  if (tab === "entry") {
    closeEntrySheet(true);
    restoreEntryFormToTab();
  }
  const prevTab = document.querySelector(".tab.active");
  const prevTabId = prevTab ? prevTab.id.replace("tab-", "") : null;
  const prevIdx = prevTabId ? _tabOrder.indexOf(prevTabId) : -1;
  const nextIdx = _tabOrder.indexOf(tab);
  if (tab !== "entry" && tab !== "settings") {
    _lastNonEntryTab = tab;
  }

  // Clean up old transition classes
  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.remove("active", "slide-from-right", "slide-from-left",
      "slide-from-bottom", "slide-exit-left", "slide-exit-right", "slide-exit-up");
  });

  // Determine direction for the new tab
  let enterClass = "slide-from-bottom";
  if (prevIdx !== -1 && nextIdx !== -1) {
    if (nextIdx < prevIdx) enterClass = "slide-from-right";
    else if (nextIdx > prevIdx) enterClass = "slide-from-left";
    else enterClass = "slide-from-bottom";
  }

  document.getElementById("tab-" + tab).classList.add("active", enterClass);
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  const navBtn = document.querySelector(`.nav-btn[data-tab="${tab}"]`);
  if (navBtn) navBtn.classList.add("active");
  if (typeof moveNavBead === "function") {
    requestAnimationFrame(() => moveNavBead(tab));
  }
  try {
    if (prevTabId && prevTabId !== tab && typeof triggerHaptic === "function") triggerHaptic();
  } catch (_) {}
  if (tab === "entry" && !opts.keepExpenseFilter && expenseListFilter) {
    expenseListFilter = null;
    renderExpenseList();
  }
  if (tab === "dashboard") {
    // Reset numbers to 0 so animateNumber plays from scratch
    const incomeChip = document.getElementById("dashIncomeChip");
    const expenseChip = document.getElementById("dashExpenseChip");
    const balanceAmountEl = document.getElementById("dashBalanceAmount");
    if (incomeChip) incomeChip.textContent = "۰";
    if (expenseChip) expenseChip.textContent = "۰";
    if (balanceAmountEl) balanceAmountEl.textContent = "۰";
    // Small delay to ensure DOM updates before animation starts
    requestAnimationFrame(() => renderDashboard());
  }
  if (tab === "analysis") {
    // نمودارها عرض واقعی را فقط وقتی تب دیده می‌شود دارند
    requestAnimationFrame(() => {
      try {
        renderAnalysis();
        if (typeof positionAnalysisSegThumb === "function") positionAnalysisSegThumb();
      } catch (e) { console.warn("analysis", e); }
    });
  }
  if (tab === "installments" && typeof window.refreshInstallments === "function") {
    // Reset numbers to 0 so animation plays from scratch
    if (typeof window.resetInstallmentNumbers === "function") window.resetInstallmentNumbers();
    requestAnimationFrame(() => window.refreshInstallments());
  }
  if (tab === "todo") {
    try {
      if (typeof setupTodoUI === "function") setupTodoUI();
      renderTodo({ enterAnimate: true });
    } catch (e) { console.warn("todo tab", e); }
  }
  const piFab = document.getElementById("piFab");
  if (piFab) {
    piFab.hidden = true;
    piFab.setAttribute("aria-hidden", "true");
  }

  // Settings accordions always start closed, whether we're leaving or entering the tab
  document.querySelectorAll("#tab-settings .settings-group").forEach((d) => { d.open = false; });

  _currentTabId = tab;
  document.body.classList.toggle("header-compact-tab", tab !== "dashboard");
  const headerEl = document.querySelector(".app-header");
  if (headerEl) {
    setHeaderCompact(tab !== "dashboard");
  }

  // دکمه‌های شناور قدیمی همیشه مخفی‌اند؛ دکمه‌ی + هوشمند نوار پایین کار آن‌ها را انجام می‌دهد
  const fab = document.getElementById("fab");
  if (fab) {
    fab.hidden = true;
    fab.setAttribute("aria-hidden", "true");
  }
  const dockAdd = document.getElementById("dockAddBtn");
  if (dockAdd) {
    const ctxMap = {
      installments: { ctx: "installments", label: "افزودن قسط جدید" },
      todo: { ctx: "todo", label: "افزودن کار جدید" },
      entry: { ctx: "close", label: "بستن فرم ثبت" },
    };
    const info = ctxMap[tab] || { ctx: "entry", label: "ثبت تراکنش جدید" };
    dockAdd.dataset.context = info.ctx;
    dockAdd.setAttribute("aria-label", info.label);
    dockAdd.setAttribute("title", info.label);
  }

  const settingsBtn = document.getElementById("dashSettingsBtn");
  if (settingsBtn) {
    const inSettings = tab === "settings";
    settingsBtn.classList.toggle("is-active", inSettings);
    const sLbl = inSettings ? "بستن تنظیمات" : "تنظیمات";
    settingsBtn.setAttribute("aria-label", sLbl);
    settingsBtn.setAttribute("title", sLbl);
    if (inSettings && typeof renderProfileCard === "function") renderProfileCard();
  }

  const scrollRoot = document.getElementById("appScroll");
  if (scrollRoot) scrollRoot.scrollTop = 0;
}

function updateHeaderMeta() {
  const sub = document.getElementById("headerSub");
  if (sub) {
    try {
      const now = new Date();
      const days = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
      const j = toJalaali(now.getFullYear(), now.getMonth() + 1, now.getDate());
      const dateStr = `${days[now.getDay()]} ${toPersianDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]}`;
      sub.textContent = dateStr;
    } catch (_) {}
  }
  const btn = document.getElementById("dashSettingsBtn");
  const av = document.getElementById("headerAvatarImg");
  if (btn && av) {
    const src = (state && state.profile && state.profile.avatar) ? state.profile.avatar : null;
    if (src) {
      av.src = src;
      av.hidden = false;
      btn.classList.add("has-avatar");
    } else {
      av.hidden = true;
      btn.classList.remove("has-avatar");
    }
  }
}
updateHeaderMeta();

document.getElementById("dashSettingsBtn").addEventListener("click", () => {
  const cur = document.querySelector(".tab.active");
  if (cur && cur.id === "tab-settings") {
    switchTab(_lastNonEntryTab || "dashboard");
  } else {
    switchTab("settings");
  }
});

(function setupHeaderBrandNav() {
  const brand = document.getElementById("headerBrand");
  if (!brand) return;
  const goHome = () => {
    const cur = document.querySelector(".tab.active");
    if (!cur || cur.id !== "tab-dashboard") switchTab("dashboard");
  };
  brand.addEventListener("click", goHome);
  brand.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); }
  });
})();

// ---------- Balance eye toggle ----------
let _balanceVisible = true;
(function setupBalanceEye() {
  const eyeBtn = document.getElementById("balanceEyeBtn");
  if (!eyeBtn) return;
  eyeBtn.addEventListener("click", () => {
    _balanceVisible = !_balanceVisible;
    const card = document.getElementById("dashBalanceCard");
    const amountEl = document.getElementById("dashBalanceAmount");
    const eyeOpen = eyeBtn.querySelector(".eye-open");
    const eyeClosed = eyeBtn.querySelector(".eye-closed");
    if (_balanceVisible) {
      card.classList.remove("is-hidden");
      eyeOpen.style.display = "";
      eyeClosed.style.display = "none";
      // Re-animate the number
      const balance = computeCumulativeBalance(viewedMonth.jy, viewedMonth.jm);
      amountEl.textContent = "۰";
      requestAnimationFrame(() => animateNumber(amountEl, Math.abs(balance), 600));
    } else {
      card.classList.add("is-hidden");
      eyeOpen.style.display = "none";
      eyeClosed.style.display = "";
      amountEl.textContent = "*" .repeat(String(Math.abs(computeCumulativeBalance(viewedMonth.jy, viewedMonth.jm))).length);
    }
  });
})();

// ---------- 000 shortcut buttons ----------
document.querySelectorAll(".amount-inline-shortcut").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = document.getElementById(btn.dataset.target);
    if (!target) return;
    const current = normalizeDigits(target.value).replace(/[^\d]/g, "");
    const newVal = current + "000";
    target.value = Number(newVal).toLocaleString("en-US");
    target.focus();
  });
});

// ---------- Dismiss keyboard on submit ----------
function dismissKeyboard() {
  if (document.activeElement) document.activeElement.blur();
}

// ---------- Entry mode toggle (income/expense merged tab) ----------
document.querySelectorAll("#entryModeToggle .entry-mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => setEntryMode(btn.dataset.mode));
});
function setEntryMode(mode) {
  document.querySelectorAll("#entryModeToggle .entry-mode-btn").forEach((b) => {
    b.classList.toggle("selected", b.dataset.mode === mode);
  });
  document.querySelectorAll('[data-mode-panel="income"]').forEach((el) => {
    el.style.display = mode === "income" ? "" : "none";
  });
  document.querySelectorAll('[data-mode-panel="expense"]').forEach((el) => {
    el.style.display = mode === "expense" ? "" : "none";
  });
  const sheetTitle = document.getElementById("entrySheetTitle");
  if (sheetTitle) {
    sheetTitle.textContent = mode === "income" ? "ثبت درآمد جدید" : "ثبت خرج جدید";
  }
}

// ---------- Haptic + sound feedback when a transaction is added ----------
let sharedAudioCtx = null;
function getAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
  if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
  return sharedAudioCtx;
}

const coinAudio = new Audio("sounds/coin.mp3");
coinAudio.preload = "none";

// Decode the sound effect into an AudioBuffer once up front so playback via
// Web Audio has near-zero latency. HTMLAudioElement + cloneNode() has to
// re-decode on every play in several browsers (a noticeable delay), and most
// sound-effect mp3s also carry a short silent header from the encoder — we
// trim that here too so the "kaching" hits right on the tap.
let coinAudioBuffer = null;
let coinAudioBufferPromise = null;
function loadCoinAudioBuffer() {
  const ctx = getAudioCtx();
  if (!ctx) return Promise.resolve(null);
  if (coinAudioBuffer) return Promise.resolve(coinAudioBuffer);
  if (coinAudioBufferPromise) return coinAudioBufferPromise;
  coinAudioBufferPromise = fetch("sounds/coin.mp3")
    .then((res) => res.arrayBuffer())
    .then((data) => ctx.decodeAudioData(data))
    .then((buf) => {
      coinAudioBuffer = trimLeadingSilence(buf, ctx);
      return coinAudioBuffer;
    })
    .catch(() => null);
  return coinAudioBufferPromise;
}
// Some encoders (LAME especially) pad the start of an mp3 with a few tens of
// milliseconds of near-silence. Skim past it so playback starts right on the hit.
function trimLeadingSilence(buffer, ctx, thresholdDb = -45) {
  try {
    const threshold = Math.pow(10, thresholdDb / 20);
    const data = buffer.getChannelData(0);
    let startSample = 0;
    const maxScanSamples = Math.min(data.length, buffer.sampleRate * 0.5); // scan at most 500ms
    for (let i = 0; i < maxScanSamples; i++) {
      if (Math.abs(data[i]) > threshold) { startSample = i; break; }
    }
    if (startSample < buffer.sampleRate * 0.005) return buffer; // negligible, skip re-copy
    const trimmedLength = buffer.length - startSample;
    const trimmed = ctx.createBuffer(buffer.numberOfChannels, trimmedLength, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      trimmed.copyToChannel(buffer.getChannelData(ch).subarray(startSample), ch);
    }
    return trimmed;
  } catch (e) {
    return buffer;
  }
}
// Lazily decode audio on first user tap so cold-start rendering isn't delayed.
document.addEventListener("pointerdown", () => loadCoinAudioBuffer(), { once: true, passive: true });

// Simulates a coin hitting a hard surface and bouncing to a stop — used only
// as a fallback if the real coin sound file can't be played for some reason.
function playCoinSound() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Bright metallic "ring" — two closely-detuned sine waves beating together
  function metallicTing(startOffset, freq, peakGain, duration) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.type = "sine";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(freq, now + startOffset);
    osc2.frequency.setValueAtTime(freq * 1.015, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);
    osc1.start(now + startOffset);
    osc2.start(now + startOffset);
    osc1.stop(now + startOffset + duration + 0.02);
    osc2.stop(now + startOffset + duration + 0.02);
  }

  // Sharp noise "click" for the very first impact (adds the metallic edge)
  const bufferSize = Math.floor(ctx.sampleRate * 0.025);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const noiseFilter = ctx.createBiquadFilter();
  noiseFilter.type = "highpass";
  noiseFilter.frequency.value = 3500;
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.15, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(now);

  // Coin bouncing and settling: quick fading metallic taps
  [
    { t: 0.00, freq: 2600, gain: 0.24, dur: 0.10 },
    { t: 0.07, freq: 2300, gain: 0.17, dur: 0.09 },
    { t: 0.13, freq: 2750, gain: 0.12, dur: 0.08 },
    { t: 0.19, freq: 2400, gain: 0.08, dur: 0.07 },
    { t: 0.25, freq: 2650, gain: 0.05, dur: 0.09 }
  ].forEach((b) => metallicTing(b.t, b.freq, b.gain, b.dur));
}

// iOS Safari/WebKit has never implemented the public Vibration API (navigator.vibrate
// silently does nothing there — this is an Apple platform restriction, not something
// fixable purely in JS). As a best-effort workaround we toggle a hidden native checkbox,
// which on some iOS versions produces a light system haptic tick since it's a real native
// control changing state within the same trusted click/submit gesture. It's unofficial and
// not guaranteed on every iOS version, but it's harmless if it does nothing.
function triggerHaptic() {
  if (navigator.vibrate) {
    try { navigator.vibrate(35); return; } catch (e) {}
  }
  const proxy = document.getElementById("hapticProxy");
  if (proxy) {
    try { proxy.click(); } catch (e) {}
  }
}

function playTransactionFeedback() {
  triggerHaptic();
  const ctx = getAudioCtx();
  if (ctx && coinAudioBuffer) {
    try {
      const src = ctx.createBufferSource();
      src.buffer = coinAudioBuffer;
      src.connect(ctx.destination);
      src.start(0);
      return;
    } catch (e) { /* fall through to HTMLAudioElement path */ }
  }
  try {
    const sound = coinAudio.cloneNode();
    sound.currentTime = 0;
    const p = sound.play();
    if (p && p.catch) p.catch(() => { try { playCoinSound(); } catch (e) {} });
  } catch (e) {
    try { playCoinSound(); } catch (e2) {}
  }
}

// ---------- Income form ----------
document.getElementById("incomeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const amount = getAmountValue(document.getElementById("incomeAmount"));
  if (!amount || amount <= 0) return;
  state.incomes.push({
    id: uid(),
    amount,
    source: document.getElementById("incomeSource").value,
    note: document.getElementById("incomeNote").value.trim(),
    date: getSelectedISO("income"),
    createdAt: Date.now()
  });
  playTransactionFeedback();
  if (window.VitalFX) VitalFX.celebrate("income", amount);
  e.target.reset();
  setDatePickerToToday("income");
  resetDateQuickPicker("income");
  saveState();
  dismissKeyboard();
  if (isEntrySheetOpen()) closeEntrySheet();
});

// ---------- Expense form ----------
document.getElementById("expenseForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const amount = getAmountValue(document.getElementById("expenseAmount"));
  const category = selectedExpenseCategoryName;
  if (!amount || amount <= 0 || !category) return;
  state.expenses.push({
    id: uid(),
    amount,
    category,
    note: document.getElementById("expenseNote").value.trim(),
    date: getSelectedISO("expense"),
    createdAt: Date.now()
  });
  playTransactionFeedback();
  if (window.VitalFX) VitalFX.celebrate("expense", amount);
  e.target.reset();
  setDatePickerToToday("expense");
  resetDateQuickPicker("expense");
  saveState();
  dismissKeyboard();
  if (isEntrySheetOpen()) closeEntrySheet();
});

// ---------- Installment payment → add expense under "اقساط" category ----------
window.addEventListener("installment-paid", (e) => {
  const { title, amount, dueKey } = e.detail;
  if (!amount || amount <= 0) return;
  // Convert dueKey (ISO date) to the expense date
  const expDate = dueKey || new Date().toISOString().slice(0, 10);
  // Check if this exact installment payment was already added (avoid duplicates)
  const exists = state.expenses.some(
    (x) => x.category === "اقساط" && x.note === title && x.date === expDate && x.amount === amount
  );
  if (exists) return;
  state.expenses.push({
    id: uid(),
    amount,
    category: "اقساط",
    note: title,
    date: expDate,
    createdAt: Date.now(),
    installmentPaid: true,
  });
  saveState();
});

// ---------- Category form ----------
document.getElementById("categoryForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("categoryName");
  const name = input.value.trim();
  if (!name || state.categories.some((c) => c.name === name)) { input.value = ""; return; }
  state.categories.push({ name, icon: selectedNewCategoryIcon, color: selectedNewCategoryColor });
  input.value = "";
  selectedNewCategoryColor = nextSuggestedCategoryColor();
  renderCategoryColorPicker();
  saveState();
});

function trackDeletedExternalItem(item, id) {
  const s = String((item && item.id) || id || "");
  if (s && (s.startsWith("sms_") || s.startsWith("sc_") || (item && (item.fromSms || item.fromShortcut)))) {
    if (!Array.isArray(state.deletedIds)) state.deletedIds = [];
    if (!state.deletedIds.includes(s)) state.deletedIds.push(s);
    if (state.deletedIds.length > 100) state.deletedIds = state.deletedIds.slice(-100);
  }
  if (item && item.smsSig) {
    if (!Array.isArray(state.deletedSmsSigs)) state.deletedSmsSigs = [];
    if (!state.deletedSmsSigs.includes(item.smsSig)) state.deletedSmsSigs.push(item.smsSig);
    if (state.deletedSmsSigs.length > 80) state.deletedSmsSigs = state.deletedSmsSigs.slice(-80);
  }
}
function deleteIncome(id) {
  const item = (state.incomes || []).find((x) => x.id === id);
  trackDeletedExternalItem(item, id);
  state.incomes = state.incomes.filter((x) => x.id !== id);
  const isExt = !!(item && (item.fromSms || item.fromShortcut)) || String(id).startsWith("sms_") || String(id).startsWith("sc_");
  if (isExt && typeof resolveSmsOnServer === "function") {
    resolveSmsOnServer({ id, type: "income", action: "delete", smsSig: item && item.smsSig });
  }
  saveState({ sync: true, immediate: !isExt });
  refreshCalDaySheetIfOpen();
}
function deleteExpense(id) {
  const item = (state.expenses || []).find((x) => x.id === id);
  trackDeletedExternalItem(item, id);
  state.expenses = state.expenses.filter((x) => x.id !== id);
  const isExt = !!(item && (item.fromSms || item.fromShortcut)) || String(id).startsWith("sms_") || String(id).startsWith("sc_");
  if (isExt && typeof resolveSmsOnServer === "function") {
    resolveSmsOnServer({ id, type: "expense", action: "delete", smsSig: item && item.smsSig });
  }
  saveState({ sync: true, immediate: !isExt });
  refreshCalDaySheetIfOpen();
}
function refreshCalDaySheetIfOpen() {
  const overlay = document.getElementById("calDaySheetOverlay");
  if (overlay && !overlay.hidden && overlay.dataset.iso) {
    openCalDaySheet(overlay.dataset.iso);
  }
}
function deleteCategory(name) {
  const inUse = state.expenses.some((x) => x.category === name);
  if (inUse && !confirm("این برچسب برای چند خرج ثبت‌شده استفاده شده. حذف بشه؟ خرج‌ها برچسب‌شون «سایر» می‌شه.")) return;
  state.categories = state.categories.filter((c) => c.name !== name);
  if (!state.categories.some((c) => c.name === "سایر")) state.categories.push({ name: "سایر", icon: "package" });
  state.expenses.forEach((x) => { if (x.category === name) x.category = "سایر"; });
  saveState();
}

// ---------- Rendering ----------
function renderAll() {
  document.body.classList.toggle("viewing-past-month", !isViewingCurrentMonth());
  renderExpenseCategoryPicker();
  renderCategoryManageList();
  renderDashboard();
  renderIncomeList();
  renderExpenseList();
  renderAnalysis();
  renderCalendar();
  renderWeekCalStrip();
  renderProfileCard();
  if (typeof refreshAll === "function") refreshAll();
}

function renderExpenseCategoryPicker() {
  const wrap = document.getElementById("expenseCategoryPicker");
  if (!selectedExpenseCategoryName || !state.categories.some((c) => c.name === selectedExpenseCategoryName)) {
    selectedExpenseCategoryName = state.categories[0] ? state.categories[0].name : null;
  }
  if (!state.categories.length) {
    wrap.innerHTML = `<p class="empty-hint">اول یک برچسب بساز (تب برچسب‌ها)</p>`;
    return;
  }
  wrap.innerHTML = state.categories.map((c) => {
    const color = catColor(c.name);
    const selected = c.name === selectedExpenseCategoryName;
    return `
    <button type="button" class="category-chip ${selected ? "selected" : ""}" data-name="${c.name}"
      style="${selected ? `background:${color}20;border-color:${color};color:${color}` : ""}">
      ${iconSpanHTML(c.icon, `color:${color}`)}<span class="chip-name">${c.name}</span>
    </button>
  `;
  }).join("");
  wrap.querySelectorAll(".category-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedExpenseCategoryName = btn.dataset.name;
      renderExpenseCategoryPicker();
    });
  });
}

function renderCategoryIconPicker() {
  const wrap = document.getElementById("categoryIconPicker");
  wrap.innerHTML = ICON_CHOICES.map((key) => `
    <button type="button" class="icon-chip ${key === selectedNewCategoryIcon ? "selected" : ""}" data-icon="${key}">
      ${iconSpanHTML(key)}
    </button>
  `).join("");
  wrap.querySelectorAll(".icon-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedNewCategoryIcon = btn.dataset.icon;
      renderCategoryIconPicker();
    });
  });
}
renderCategoryIconPicker();

function nextSuggestedCategoryColor() {
  const used = new Set(state.categories.map((c) => c.color).filter(Boolean));
  const free = CATEGORY_COLOR_CHOICES.find((c) => !used.has(c));
  return free || CATEGORY_COLOR_CHOICES[state.categories.length % CATEGORY_COLOR_CHOICES.length];
}

function colorSwatchesHTML(selectedColor, extraClass) {
  return CATEGORY_COLOR_CHOICES.map((c) => `
    <button type="button" class="color-chip ${extraClass || ""} ${c === selectedColor ? "selected" : ""}" data-color="${c}" style="background:${c}"></button>
  `).join("");
}

function renderCategoryColorPicker() {
  const wrap = document.getElementById("categoryColorPicker");
  if (!selectedNewCategoryColor) selectedNewCategoryColor = nextSuggestedCategoryColor();
  wrap.innerHTML = colorSwatchesHTML(selectedNewCategoryColor);
  wrap.querySelectorAll(".color-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedNewCategoryColor = btn.dataset.color;
      renderCategoryColorPicker();
    });
  });
}
renderCategoryColorPicker();

function renderCategoryManageList() {
  const wrap = document.getElementById("categoryManageList");
  if (!state.categories.length) {
    wrap.innerHTML = `<p class="empty-hint">هنوز برچسبی نساختی</p>`;
    return;
  }
  wrap.innerHTML = state.categories.map((c) => `
    <div class="category-manage-row">
      <span class="cat-name">
        <span class="cat-color-dot" data-name="${c.name}" style="background:${catColor(c.name)}"></span>
        ${iconSpanHTML(c.icon)}${iconSpanHTML("tag", "width:11px;height:11px;color:#E8791A;margin-left:4px;vertical-align:-1px;")}${c.name}
      </span>
      <button class="entry-delete" onclick="deleteCategory('${c.name.replace(/'/g, "\\'")}')">حذف</button>
    </div>
    <div class="cat-color-swatches" data-swatches-for="${c.name}">
      ${colorSwatchesHTML(catColor(c.name))}
    </div>
  `).join("");
  wrap.querySelectorAll(".cat-color-dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      const panel = wrap.querySelector(`.cat-color-swatches[data-swatches-for="${CSS.escape(dot.dataset.name)}"]`);
      const wasOpen = panel.classList.contains("open");
      wrap.querySelectorAll(".cat-color-swatches.open").forEach((p) => p.classList.remove("open"));
      if (!wasOpen) panel.classList.add("open");
    });
  });
  wrap.querySelectorAll(".cat-color-swatches").forEach((panel) => {
    panel.querySelectorAll(".color-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const cat = state.categories.find((c) => c.name === panel.dataset.swatchesFor);
        if (cat) cat.color = chip.dataset.color;
        saveState();
      });
    });
  });
}

function sortEntriesDesc(items) {
  return items.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

function renderIncomeList() {
  const wrap = document.getElementById("incomeList");
  const items = sortEntriesDesc(state.incomes.filter((x) => inViewedMonth(x.date)));
  if (!items.length) { wrap.innerHTML = `<p class="empty-hint">${isViewingCurrentMonth() ? "هنوز درآمدی ثبت نشده" : "درآمدی در این ماه ثبت نشده"}</p>`; return; }
  wrap.innerHTML = items.map((x) => entryRowHTML(x, "income")).join("");
}

let _entrySearchQuery = "";

function escapeHtmlSafe(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderExpenseList() {
  const wrap = document.getElementById("expenseList");
  const clearBtn = document.getElementById("expenseListFilterClear");
  const titleEl = document.getElementById("expenseListTitle");
  let items = state.expenses.filter((x) => inViewedMonth(x.date));
  if (expenseListFilter) {
    items = items.filter((x) => x.category === expenseListFilter);
    clearBtn.style.display = "";
    titleEl.textContent = `لیست مخارج «${expenseListFilter}»`;
  } else {
    clearBtn.style.display = "none";
    titleEl.textContent = "لیست مخارج";
  }
  if (_entrySearchQuery) {
    const q = _entrySearchQuery.toLowerCase();
    items = items.filter((x) =>
      String(x.category || "").toLowerCase().includes(q) ||
      String(x.note || "").toLowerCase().includes(q)
    );
  }
  items = sortEntriesDesc(items);
  if (!items.length) {
    const msg = _entrySearchQuery
      ? "نتیجه‌ای برای این جستجو پیدا نشد"
      : (expenseListFilter ? "خرجی با این برچسب ثبت نشده" : (isViewingCurrentMonth() ? "هنوز خرجی ثبت نشده" : "خرجی در این ماه ثبت نشده"));
    wrap.innerHTML = `<p class="empty-hint">${msg}</p>`;
    return;
  }
  wrap.innerHTML = items.map((x) => entryRowHTML(x, "expense")).join("");
}

function entryRowHTML(x, type) {
  const isIncome = type === "income";
  const rawTitle = isIncome ? x.source : x.category;
  const title = escapeHtmlSafe(rawTitle);
  const iconKey = isIncome ? (INCOME_SOURCE_ICON[x.source] || "wallet") : catIcon(x.category);
  const noteHTML = x.note ? `<strong class="entry-note-bold">${escapeHtmlSafe(x.note)}</strong>` : "";
  const sub = [formatDateFa(x.date), noteHTML].filter(Boolean).join("، ");
  const rowColor = isIncome ? null : catColor(x.category);
  const safeId = escapeHtmlSafe(x.id);
  return `
    <div class="entry-row" style="${rowColor ? `background:${rowColor}17` : ""}">
      <div class="entry-row-main">
        <span class="entry-icon ${isIncome ? "income-icon" : "expense-icon"}" style="${isIncome ? "" : `background:${rowColor}`}">${iconSpanHTML(iconKey)}</span>
        <div>
          <div class="entry-title">${title}</div>
          <div class="entry-sub">${sub}</div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        <span class="entry-amount ${isIncome ? "income-amt" : "expense-amt"}">${isIncome ? "+" : "−"}${fmtAmount(x.amount)}</span>
        <button class="entry-delete" onclick="${isIncome ? "deleteIncome" : "deleteExpense"}('${safeId}')">✕</button>
      </div>
    </div>`;
}

// ---------- Dashboard month navigation ----------
let dashboardMode = "month";
let viewedMonth = todayJalali();

function inViewedMonth(dateStr) {
  const [gy, gm, gd] = dateStr.split("-").map(Number);
  const j = toJalaali(gy, gm, gd);
  return j.jy === viewedMonth.jy && j.jm === viewedMonth.jm;
}
// جمع درآمد/خرج و دسته‌بندی خرج‌های یک ماه شمسی (برای مقایسه ماه‌ها و تحلیل هوشمند)
function computeMonthTotals(jy, jm) {
  const inMonth = (dateStr) => {
    if (!dateStr) return false;
    const [gy, gm, gd] = String(dateStr).split("-").map(Number);
    const j = toJalaali(gy, gm, gd);
    return j.jy === jy && j.jm === jm;
  };
  const incomes = (state.incomes || []).filter((x) => inMonth(x.date));
  const expenses = (state.expenses || []).filter((x) => inMonth(x.date));
  const byCat = {};
  expenses.forEach((x) => {
    const name = x.category || "سایر";
    byCat[name] = (byCat[name] || 0) + (Number(x.amount) || 0);
  });
  return {
    totalIncome: incomes.reduce((s, x) => s + (Number(x.amount) || 0), 0),
    totalExpense: expenses.reduce((s, x) => s + (Number(x.amount) || 0), 0),
    categories: Object.entries(byCat)
      .sort((a, b) => b[1] - a[1])
      .map(([name, amount]) => ({ name, amount }))
  };
}
function isViewingCurrentMonth() {
  const t = todayJalali();
  return viewedMonth.jy === t.jy && viewedMonth.jm === t.jm;
}

function computeCumulativeBalance(jy, jm) {
  // مانده‌ی حساب تا پایان این ماه — با احتساب همه‌ی تراکنش‌های قبل‌تر، پس خودش از ماه به ماه منتقل می‌شه
  const len = jalaaliMonthLength(jy, jm);
  const gEnd = toGregorian(jy, jm, len);
  const endIso = `${gEnd.gy}-${String(gEnd.gm).padStart(2, "0")}-${String(gEnd.gd).padStart(2, "0")}`;
  let income = 0, expense = 0;
  state.incomes.forEach((x) => { if (x.date <= endIso) income += x.amount; });
  state.expenses.forEach((x) => { if (x.date <= endIso) expense += x.amount; });
  return income - expense;
}

function updateMonthLabel() {
  const label = document.getElementById("monthLabel");
  label.textContent = JALALI_MONTHS[viewedMonth.jm - 1];

  const jumpTodayBtn = document.getElementById("jumpTodayBtn");
  if (jumpTodayBtn) jumpTodayBtn.hidden = isViewingCurrentMonth();

  // Update balance hero card with wallet icon
  const balance = computeCumulativeBalance(viewedMonth.jy, viewedMonth.jm);
  const balanceCard = document.getElementById("dashBalanceCard");
  const balanceAmountEl = document.getElementById("dashBalanceAmount");
  if (balanceCard && balanceAmountEl) {
    const isPositive = balance >= 0;
    const hiddenClass = !_balanceVisible ? " is-hidden" : "";
    balanceCard.className = `balance-hero-card ${isPositive ? "positive" : "negative"}${hiddenClass}`;
    animateNumber(balanceAmountEl, Math.abs(balance), 800);
  }
}

// Every tab (dashboard, entry list, analysis) follows the same viewed month,
// and the whole app gets a distinct background tint while browsing history
// so it's obvious you're not looking at the current month.
function applyViewedMonthState() {
  document.body.classList.toggle("viewing-past-month", !isViewingCurrentMonth());
  renderDashboard();
  renderIncomeList();
  renderExpenseList();
  renderAnalysis();
  renderCalendar();
  if (typeof refreshAll === "function") refreshAll(); // تب اقساط هم با همین ماهِ دیده‌شده هماهنگ بشه
}

function renderCalendar() {
  const grid = document.getElementById("calendarGrid");
  const label = document.getElementById("calendarMonthLabel");
  if (!grid || !label) return;
  label.textContent = `${JALALI_MONTHS[viewedMonth.jm - 1]} ${toPersianDigits(viewedMonth.jy)}`;

  const byDay = {};
  const addTo = (jd, key, amt) => {
    if (!byDay[jd]) byDay[jd] = { income: 0, expense: 0 };
    byDay[jd][key] += amt;
  };
  state.incomes.forEach((x) => {
    const [gy, gm, gd] = x.date.split("-").map(Number);
    const j = toJalaali(gy, gm, gd);
    if (j.jy === viewedMonth.jy && j.jm === viewedMonth.jm) addTo(j.jd, "income", x.amount);
  });
  state.expenses.forEach((x) => {
    const [gy, gm, gd] = x.date.split("-").map(Number);
    const j = toJalaali(gy, gm, gd);
    if (j.jy === viewedMonth.jy && j.jm === viewedMonth.jm) addTo(j.jd, "expense", x.amount);
  });

  const daysInMonth = jalaaliMonthLength(viewedMonth.jy, viewedMonth.jm);
  const firstDow = calendarDayOfWeekIndex(viewedMonth.jy, viewedMonth.jm, 1);
  const today = todayJalali();

  let html = "";
  for (let i = 0; i < firstDow; i += 1) {
    html += `<div class="cal-cell cal-cell-empty"></div>`;
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const rec = byDay[d];
    const net = rec ? rec.income - rec.expense : 0;
    const amtStr = fmtCompactEn(net);
    const amtClass = net > 0 ? "cal-amt-pos" : (net < 0 ? "cal-amt-neg" : "");
    const isToday = today.jy === viewedMonth.jy && today.jm === viewedMonth.jm && today.jd === d;
    let dayTypeClass = "";
    if (rec) {
      const hasIncome = rec.income > 0;
      const hasExpense = rec.expense > 0;
      if (hasIncome && hasExpense) dayTypeClass = "cal-cell-mixed";
      else if (hasIncome) dayTypeClass = "cal-cell-income-only";
      else if (hasExpense) dayTypeClass = "cal-cell-expense-only";
    }
    html += `
      <button type="button" class="cal-cell ${dayTypeClass} ${isToday ? "cal-cell-today" : ""}" data-day="${d}">
        <span class="cal-day-num">${toPersianDigits(d)}</span>
        ${amtStr ? `<span class="cal-day-amt ${amtClass}">${amtStr}</span>` : ""}
      </button>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll(".cal-cell[data-day]").forEach((btn) => {
    btn.addEventListener("click", () => openCalDaySheet(calISOFromViewedDay(Number(btn.dataset.day))));
  });
}

// ---------- شیت جزئیات روز تقویم ----------
function calISOFromViewedDay(jd) {
  const g = toGregorian(viewedMonth.jy, viewedMonth.jm, jd);
  return `${g.gy}-${String(g.gm).padStart(2, "0")}-${String(g.gd).padStart(2, "0")}`;
}

function openCalDaySheet(iso) {
  const overlay = document.getElementById("calDaySheetOverlay");
  const title = document.getElementById("calDaySheetTitle");
  const summary = document.getElementById("calDaySheetSummary");
  const list = document.getElementById("calDaySheetList");

  const [gy, gm, gd] = iso.split("-").map(Number);
  const j = toJalaali(gy, gm, gd);
  title.textContent = `${toPersianDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]} ${toPersianDigits(j.jy)}`;

  const dayIncomes = state.incomes.filter((x) => x.date === iso);
  const dayExpenses = state.expenses.filter((x) => x.date === iso);
  const incomeSum = dayIncomes.reduce((s, x) => s + x.amount, 0);
  const expenseSum = dayExpenses.reduce((s, x) => s + x.amount, 0);

  summary.innerHTML = `
    <div class="cal-day-sheet-stat">
      <span class="cal-day-sheet-stat-label">درآمد</span>
      <strong class="cal-day-sheet-stat-val income-color">${fmtAmount(incomeSum)}</strong>
    </div>
    <div class="cal-day-sheet-stat">
      <span class="cal-day-sheet-stat-label">مخارج</span>
      <strong class="cal-day-sheet-stat-val expense-color">${fmtAmount(expenseSum)}</strong>
    </div>`;

  const items = sortEntriesDesc([
    ...dayIncomes.map((x) => ({ ...x, __type: "income" })),
    ...dayExpenses.map((x) => ({ ...x, __type: "expense" })),
  ]);
  list.innerHTML = items.length
    ? items.map((x) => entryRowHTML(x, x.__type)).join("")
    : `<p class="empty-hint">تراکنشی برای این روز ثبت نشده</p>`;

  overlay.dataset.iso = iso;
  overlay.hidden = false;
}

function closeCalDaySheet() {
  document.getElementById("calDaySheetOverlay").hidden = true;
}
document.getElementById("calDaySheetClose").addEventListener("click", closeCalDaySheet);
document.getElementById("calDaySheetOverlay").addEventListener("click", (e) => {
  if (e.target.id === "calDaySheetOverlay") closeCalDaySheet();
});

function calDayJumpToEntry(mode) {
  const iso = document.getElementById("calDaySheetOverlay").dataset.iso;
  if (!iso) return;
  closeCalDaySheet();
  closeCalMonthPopup();
  switchTab("entry");
  setEntryMode(mode);
  dateQuickMode[mode] = "custom";
  const group = document.getElementById(mode + "DateQuick");
  group.querySelectorAll(".date-quick-btn").forEach((b) => b.classList.toggle("selected", b.dataset.value === "custom"));
  document.getElementById(mode + "CustomDate").style.display = "grid";
  const [gy, gm, gd] = iso.split("-").map(Number);
  const j = toJalaali(gy, gm, gd);
  populateDateSelects(mode, j.jy, j.jm, j.jd);
}
document.getElementById("calDayAddExpenseBtn").addEventListener("click", () => calDayJumpToEntry("expense"));
document.getElementById("calDayAddIncomeBtn").addEventListener("click", () => calDayJumpToEntry("income"));

document.getElementById("calPrevMonthBtn").addEventListener("click", () => {
  dashboardMode = "month";
  viewedMonth = addMonthsJalali(viewedMonth.jy, viewedMonth.jm, -1);
  applyViewedMonthState();
});
document.getElementById("calNextMonthBtn").addEventListener("click", () => {
  dashboardMode = "month";
  viewedMonth = addMonthsJalali(viewedMonth.jy, viewedMonth.jm, 1);
  applyViewedMonthState();
});
document.getElementById("calTodayBtn").addEventListener("click", () => {
  dashboardMode = "month";
  viewedMonth = todayJalali();
  applyViewedMonthState();
});

// ---------- پاپ‌آپ تقویم ماه (از روی ویجت هفته‌ی اخیر داشبورد باز می‌شه) ----------
function openCalMonthPopup() {
  viewedMonth = todayJalali();
  applyViewedMonthState();
  document.body.classList.add("cal-month-open");
  const ov = document.getElementById("calMonthOverlay");
  ov.classList.add("cal-visible");
}
function closeCalMonthPopup() {
  document.body.classList.remove("cal-month-open");
  const ov = document.getElementById("calMonthOverlay");
  ov.classList.remove("cal-visible");
}
document.getElementById("weekCalExpandBtn").addEventListener("click", openCalMonthPopup);
document.getElementById("calMonthCloseBtn").addEventListener("click", closeCalMonthPopup);
document.getElementById("calMonthOverlay").addEventListener("click", (e) => {
  if (e.target.id === "calMonthOverlay") closeCalMonthPopup();
});

// ---------- ویجت تقویم هفته‌ی اخیر (پایین داشبورد) ----------
function renderWeekCalStrip() {
  const strip = document.getElementById("weekCalStrip");
  if (!strip) return;

  const dowLetters = ["ی", "د", "س", "چ", "پ", "ج", "ش"]; // getDay(): 0=یکشنبه..6=شنبه
  const now = new Date();
  const today = todayJalali();
  let html = "";

  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const gy = d.getFullYear(), gm = d.getMonth() + 1, gd = d.getDate();
    const iso = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
    const j = toJalaali(gy, gm, gd);

    const dayIncomes = state.incomes.filter((x) => x.date === iso);
    const dayExpenses = state.expenses.filter((x) => x.date === iso);
    const incomeSum = dayIncomes.reduce((s, x) => s + x.amount, 0);
    const expenseSum = dayExpenses.reduce((s, x) => s + x.amount, 0);
    const net = incomeSum - expenseSum;
    const amtStr = fmtCompactEn(net);
    const amtClass = net > 0 ? "cal-amt-pos" : (net < 0 ? "cal-amt-neg" : "");

    let dayTypeClass = "";
    if (incomeSum > 0 && expenseSum > 0) dayTypeClass = "cal-cell-mixed";
    else if (incomeSum > 0) dayTypeClass = "cal-cell-income-only";
    else if (expenseSum > 0) dayTypeClass = "cal-cell-expense-only";

    const isToday = j.jy === today.jy && j.jm === today.jm && j.jd === today.jd;

    html += `
      <button type="button" class="cal-cell week-cal-cell ${dayTypeClass} ${isToday ? "cal-cell-today" : ""}" data-iso="${iso}">
        <span class="week-cal-dow">${dowLetters[d.getDay()]}</span>
        <span class="cal-day-num">${toPersianDigits(j.jd)}</span>
        ${amtStr ? `<span class="cal-day-amt ${amtClass}">${amtStr}</span>` : ""}
      </button>`;
  }
  strip.innerHTML = html;
  strip.querySelectorAll(".cal-cell[data-iso]").forEach((btn) => {
    btn.addEventListener("click", () => openCalDaySheet(btn.dataset.iso));
  });
}

document.getElementById("prevMonthBtn").addEventListener("click", () => {
  dashboardMode = "month";
  viewedMonth = addMonthsJalali(viewedMonth.jy, viewedMonth.jm, -1);
  applyViewedMonthState();
});
document.getElementById("nextMonthBtn").addEventListener("click", () => {
  dashboardMode = "month";
  viewedMonth = addMonthsJalali(viewedMonth.jy, viewedMonth.jm, 1);
  applyViewedMonthState();
});
document.getElementById("jumpTodayBtn").addEventListener("click", () => {
  dashboardMode = "month";
  viewedMonth = todayJalali();
  applyViewedMonthState();
});

// If the app was only backgrounded (not actually closed), some mobile
// browsers keep the page alive rather than reloading it. If it's been
// hidden a while, treat coming back as a fresh open and snap back to
// the current month.
let hiddenSinceTs = null;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenSinceTs = Date.now();
  } else if (hiddenSinceTs && Date.now() - hiddenSinceTs > 5 * 60 * 1000) {
    hiddenSinceTs = null;
    if (!isViewingCurrentMonth()) {
      viewedMonth = todayJalali();
      applyViewedMonthState();
    }
  } else {
    hiddenSinceTs = null;
  }
});

function renderDashboard() {
  updateMonthLabel();
  const inPeriod = (dateStr) => {
    if (dashboardMode === "all") return true;
    return inViewedMonth(dateStr);
  };

  const incomes = state.incomes.filter((x) => inPeriod(x.date));
  const expenses = state.expenses.filter((x) => inPeriod(x.date));

  const totalIncome = incomes.reduce((s, x) => s + x.amount, 0);
  const totalExpense = expenses.reduce((s, x) => s + x.amount, 0);
  const balance = totalIncome - totalExpense;

  const _incChip = document.getElementById("dashIncomeChip");
  const _expChip = document.getElementById("dashExpenseChip");
  if (_incChip) _incChip.textContent = fmtAmount(totalIncome);
  if (_expChip) _expChip.textContent = fmtAmount(totalExpense);

  const total = totalIncome + totalExpense;
  const incomePct = total ? (totalIncome / total) * 100 : 50;

  // نرخ پس‌انداز و نوار نسبت درآمد به مخارج داخل هیرو
  const saveBadge = document.getElementById("dashSaveBadge");
  if (saveBadge) {
    if (totalIncome > 0) {
      const rate = Math.round(((totalIncome - totalExpense) / totalIncome) * 100);
      saveBadge.hidden = false;
      saveBadge.classList.toggle("is-neg", rate < 0);
      saveBadge.textContent = rate >= 0
        ? `پس‌انداز ${toPersianDigits(rate)}٪`
        : `کسری ${toPersianDigits(Math.abs(rate))}٪`;
    } else if (totalExpense > 0) {
      saveBadge.hidden = false;
      saveBadge.classList.add("is-neg");
      saveBadge.textContent = "بدون درآمد ثبت‌شده";
    } else {
      saveBadge.hidden = true;
    }
  }
  const flowInc = document.getElementById("dashFlowInc");
  if (flowInc) {
    flowInc.style.width = `${Math.max(4, Math.min(96, Math.round(incomePct)))}%`;
  }

  const byCat = {};
  expenses.forEach((x) => { byCat[x.category] = (byCat[x.category] || 0) + x.amount; });
  const catWrap = document.getElementById("categoryBreakdown");
  if (!state.categories.length) {
    catWrap.innerHTML = `<p class="empty-hint">اول یک برچسب بساز (تب برچسب‌ها)</p>`;
  } else {
    catWrap.innerHTML = state.categories.map((c) => {
      const color = catColor(c.name);
      const amt = byCat[c.name] || 0;
      const share = totalExpense > 0 && amt > 0 ? Math.max(8, Math.round((amt / totalExpense) * 100)) : 0;
      const safeName = escapeHtmlSafe(c.name);
      return `
        <button type="button" class="quick-cat-card ${amt > 0 ? "has-spend" : ""}" style="--cc:${color};--share:${share}%" onclick="quickAddExpense('${c.name.replace(/'/g, "\\'")}')">
          <span class="quick-cat-bubble">${iconSpanHTML(c.icon, `color:${color}`)}</span>
          <span class="quick-cat-name">${safeName}</span>
          <span class="quick-cat-amount">${fmtAmount(amt)}</span>
          <span class="quick-cat-meter" aria-hidden="true"><i></i></span>
        </button>`;
    }).join("");
  }

  const bySource = {};
  incomes.forEach((x) => { const k = x.source || "سایر"; bySource[k] = (bySource[k] || 0) + x.amount; });
  const usedSources = Array.from(new Set([...INCOME_SOURCES, ...state.incomes.map((x) => x.source || "سایر")]));
  const srcWrap = document.getElementById("incomeSourceGrid");
  srcWrap.innerHTML = usedSources.map((source, i) => {
    const palette = INCOME_CARD_PALETTE[i % INCOME_CARD_PALETTE.length];
    const amt = bySource[source] || 0;
    const iconKey = INCOME_SOURCE_ICON[source] || "wallet";
    const safeSource = escapeHtmlSafe(source);
    return `
      <button type="button" class="quick-cat-card" style="--cc:${palette.icon}" onclick="quickAddIncome('${source.replace(/'/g, "\\'")}')">
        <span class="quick-cat-bubble">${iconSpanHTML(iconKey, `color:${palette.icon}`)}</span>
        <span class="quick-cat-name">${safeSource}</span>
        <span class="quick-cat-amount">${fmtAmount(amt)}</span>
      </button>`;
  }).join("");

  renderDashPulse();
  if (typeof renderSmsInbox === "function") renderSmsInbox();
  renderDashRecent(incomes, expenses);
}

// ---------- نوار وضعیت لحظه‌ای داشبورد (قسط نزدیک + کارهای امروز) ----------
function renderDashPulse() {
  const wrap = document.getElementById("dashPulseStrip");
  if (!wrap) return;

  // اقساط نزدیک
  let instTitle = "اقساط ماه";
  let instSub = "قسطی ثبت نشده";
  let instUrgent = false;
  try {
    const list = typeof window.getInstallmentsList === "function"
      ? window.getInstallmentsList()
      : [];
    const unpaid = list.filter((it) => !it.is_paid).sort((a, b) => a.days_left - b.days_left);
    if (unpaid.length) {
      const next = unpaid[0];
      instTitle = next.title;
      if (next.days_left < 0) {
        instSub = `${toPersianDigits(Math.abs(next.days_left))} روز گذشته`;
        instUrgent = true;
      } else if (next.days_left === 0) {
        instSub = "سررسید امروز";
        instUrgent = true;
      } else {
        instSub = `${toPersianDigits(next.days_left)} روز دیگر`;
        instUrgent = next.days_left <= 3;
      }
    } else if (list.length) {
      instTitle = "اقساط این ماه";
      instSub = "همه پرداخت شد ✓";
    }
  } catch (_) {}

  // کارهای باز / امروز
  let todoTitle = "کارهای امروز";
  let todoSub = "همه‌چیز مرتب است ✓";
  let todoUrgent = false;
  try {
    const lists = (state && state.todo && Array.isArray(state.todo.lists)) ? state.todo.lists : [];
    let openCnt = 0, dueNow = 0;
    lists.forEach((f) => (f.tasks || []).forEach((t) => {
      if (!t.done) {
        openCnt += 1;
        if (t.due && typeof piDayDiff === "function" && piDayDiff(t.due) <= 0) dueNow += 1;
      }
    }));
    if (dueNow > 0) {
      todoTitle = `${toPersianDigits(dueNow)} کار فوری امروز`;
      todoSub = `${toPersianDigits(openCnt)} کار باقی‌مانده`;
      todoUrgent = true;
    } else if (openCnt > 0) {
      todoTitle = `${toPersianDigits(openCnt)} کار باقی‌مانده`;
      todoSub = "بدون کار عقب‌افتاده";
    }
  } catch (_) {}

  wrap.innerHTML = `
    <button type="button" class="dash-pulse-card ${instUrgent ? "is-urgent" : ""}" data-pulse-tab="installments">
      <span class="dash-pulse-ico is-inst">
        <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v3.5M16 3v3.5M9.2 15l2 2 3.8-4"/></svg>
      </span>
      <span class="dash-pulse-body">
        <b>${escapeHtmlSafe(instTitle)}</b>
        <small>${escapeHtmlSafe(instSub)}</small>
      </span>
    </button>
    <button type="button" class="dash-pulse-card ${todoUrgent ? "is-urgent" : ""}" data-pulse-tab="todo">
      <span class="dash-pulse-ico is-todo">
        <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4.2"/><path d="M8.6 12.2l2.3 2.3 4.6-5"/></svg>
      </span>
      <span class="dash-pulse-body">
        <b>${escapeHtmlSafe(todoTitle)}</b>
        <small>${escapeHtmlSafe(todoSub)}</small>
      </span>
    </button>`;
  wrap.querySelectorAll("[data-pulse-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.pulseTab));
  });
}
window.refreshDashPulse = renderDashPulse;

// ---------- آخرین تراکنش‌های ماه در داشبورد ----------
function renderDashRecent(incomes, expenses) {
  const card = document.getElementById("dashRecentCard");
  const list = document.getElementById("dashRecentList");
  if (!card || !list) return;

  const merged = sortEntriesDesc([
    ...(incomes || []).map((x) => ({ ...x, __type: "income" })),
    ...(expenses || []).map((x) => ({ ...x, __type: "expense" }))
  ]).slice(0, 4);

  if (!merged.length) {
    list.innerHTML = `<p class="dash-recent-empty">تراکنشی در این ماه ثبت نشده — با دکمه‌ی + شروع کن</p>`;
    return;
  }

  list.innerHTML = merged.map((x) => {
    const isInc = x.__type === "income";
    const rawTitle = isInc ? (x.source || "درآمد") : (x.category || "خرج");
    const iconKey = isInc ? (INCOME_SOURCE_ICON[x.source] || "wallet") : catIcon(x.category);
    const color = isInc ? "#0E7A76" : catColor(x.category);
    const meta = [formatDateFa(x.date), x.note ? escapeHtmlSafe(x.note) : ""].filter(Boolean).join("، ");
    return `
      <div class="dash-recent-row">
        <span class="dash-recent-ico" style="--rc:${color}">${iconSpanHTML(iconKey, `color:${color}`)}</span>
        <div class="dash-recent-info">
          <b>${escapeHtmlSafe(rawTitle)}</b>
          <small>${meta}</small>
        </div>
        <span class="dash-recent-amt ${isInc ? "is-inc" : "is-exp"}">${isInc ? "+" : "−"}${fmtAmount(x.amount)}</span>
      </div>`;
  }).join("");
}

(function setupDashRecentAndEntryPowerups() {
  const allBtn = document.getElementById("dashRecentAllBtn");
  if (allBtn) {
    allBtn.addEventListener("click", () => {
      switchTab("entry");
      setEntryMode("expense");
    });
  }

  // جستجوی زنده در لیست مخارج
  const searchIn = document.getElementById("entrySearchInput");
  if (searchIn) {
    searchIn.addEventListener("input", () => {
      _entrySearchQuery = (searchIn.value || "").trim();
      renderExpenseList();
    });
  }

  // چیپ‌های افزودن سریع مبلغ (+۵۰ هزار، +۱۰۰ هزار، ...)
  document.querySelectorAll(".quick-amt-chips[data-amt-target]").forEach((bar) => {
    const targetId = bar.dataset.amtTarget;
    bar.addEventListener("click", (e) => {
      const btn = e.target.closest(".quick-amt-chip[data-add]");
      if (!btn) return;
      const input = document.getElementById(targetId);
      if (!input) return;
      const addVal = Number(btn.dataset.add) || 0;
      const curRaw = String(input.value || "").replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/[^0-9]/g, "");
      const nextVal = (Number(curRaw) || 0) + addVal;
      input.value = nextVal.toLocaleString("en-US");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
    });
  });
})();

function quickAddExpense(categoryName) {
  selectedExpenseCategoryName = categoryName;
  renderExpenseCategoryPicker();
  expenseListFilter = categoryName;
  switchTab("entry", { keepExpenseFilter: true });
  setEntryMode("expense");
  renderExpenseList();
  setTimeout(() => document.getElementById("expenseAmount").focus(), 150);
}

document.getElementById("expenseListFilterClear").addEventListener("click", () => {
  expenseListFilter = null;
  renderExpenseList();
});

function quickAddIncome(source) {
  const sel = document.getElementById("incomeSource");
  if ([...sel.options].some((o) => o.value === source)) sel.value = source;
  switchTab("entry");
  setEntryMode("income");
  setTimeout(() => document.getElementById("incomeAmount").focus(), 150);
}

// ---------- Analysis charts (v148 — Segmented Insights Engine) ----------
const AN_INCOME = "#0E8A7E";
const AN_EXPENSE = "#D15236";
const AN_CONTEXT = "#B8C6C2";
const AN_WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
const AN_WEEKDAYS_SHORT = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

let _anActiveSub = "overview";
let _anLastCtx = null;

function anJ(dateStr) {
  const [gy, gm, gd] = String(dateStr || "").split("-").map(Number);
  if (!gy || !gm || !gd) return null;
  return toJalaali(gy, gm, gd);
}
function anMonthItems(list, jy, jm) {
  return (list || []).filter((x) => {
    const j = anJ(x.date);
    return j && j.jy === jy && j.jm === jm;
  });
}
function anSum(list) { return list.reduce((s, x) => s + (Number(x.amount) || 0), 0); }
function anShort(n) {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  const fmt = (v) => toPersianDigits(v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).replace(".", "٫");
  if (a >= 1e9) return sign + fmt(a / 1e9) + " میلیارد";
  if (a >= 1e6) return sign + fmt(a / 1e6) + " میلیون";
  if (a >= 1e3) return sign + fmt(a / 1e3) + " هزار";
  return sign + toPersianDigits(Math.round(a));
}
function anEsc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function anNiceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  const step = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
  return step * p;
}
function anPct(n) { return toPersianDigits(Math.round(n)) + "٪"; }
function anCompactDelta(cur, prev, higherIsGood) {
  if (!prev) return cur ? `<span class="an-chip-delta">جدید</span>` : "";
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  if (pct === 0) return `<span class="an-chip-delta">بدون تغییر</span>`;
  const up = pct > 0;
  const good = up === higherIsGood;
  return `<span class="an-chip-delta ${good ? "is-good" : "is-bad"}">${up ? "▲" : "▼"} ${toPersianDigits(Math.abs(pct))}٪</span>`;
}
function anEmpty(msg) {
  return `<div class="an-empty">${msg}</div>`;
}

// منحنی نرم بدون «بیرون‌زدگی» (monotone cubic — Fritsch–Carlson)
function anMonotonePath(pts) {
  const n = pts.length;
  if (!n) return "";
  if (n === 1) return `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  const dx = [], dy = [], m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    dy[i] = pts[i + 1][1] - pts[i][1];
    m[i] = dx[i] ? dy[i] / dx[i] : 0;
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(pts[i][0] + h).toFixed(1)} ${(pts[i][1] + t[i] * h).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)} ${(pts[i + 1][1] - t[i + 1] * h).toFixed(1)} ${pts[i + 1][0].toFixed(1)} ${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

function anTip(host, html, x) {
  let tip = host.querySelector(".an-tip");
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "an-tip";
    host.appendChild(tip);
  }
  if (html == null) { tip.classList.remove("show"); return; }
  tip.innerHTML = html;
  tip.classList.add("show");
  const w = tip.offsetWidth, hw = host.clientWidth;
  tip.style.left = Math.max(0, Math.min(hw - w, x - w / 2)) + "px";
  tip.style.top = -(tip.offsetHeight + 8) + "px";
}

function anReduceMotion() {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (_) { return false; }
}

function anCountUp(el) {
  const target = Number(el.getAttribute("data-count"));
  const fmt = el.getAttribute("data-fmt");
  if (!isFinite(target)) return;
  const final = el.textContent;
  if (anReduceMotion() || Math.abs(target) < 1) { el.textContent = final; return; }
  const f = (v) => {
    if (fmt === "pct") return anPct(v);
    if (fmt === "toman") return (v < 0 ? "−" : "") + fmtAmount(Math.round(Math.abs(v)));
    if (fmt === "days") return toPersianDigits(Math.round(v)) + " روز";
    return anShort(v);
  };
  const dur = 760, t0 = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 4);
  const tick = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    el.textContent = t < 1 ? f(target * ease(t)) : final;
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function positionAnalysisSegThumb() {
  const wrap = document.getElementById("anSubNav");
  const thumb = document.getElementById("anSegThumb");
  if (!wrap || !thumb) return;
  const btn = wrap.querySelector(".an-seg-btn.active");
  if (!btn) return;
  const wr = wrap.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  if (wr.width < 20 || br.width < 10) return;
  const left = br.left - wr.left;
  thumb.style.width = Math.round(br.width) + "px";
  thumb.style.transform = `translate3d(${Math.round(left)}px, 0, 0)`;
  thumb.classList.add("is-ready");
}

function anAnimatePanel(panel) {
  if (!panel) return;
  const cards = Array.from(panel.children).filter((el) => el.nodeType === 1 && !el.hidden);
  cards.forEach((el, idx) => {
    el.classList.add("an-rv");
    el.classList.remove("is-in");
    el.style.setProperty("--rv-d", Math.min(idx, 5) * 55 + "ms");
  });
  if (anReduceMotion()) {
    cards.forEach((el) => {
      el.classList.add("is-in");
      el.querySelectorAll(".an-donut-seg[data-dash]").forEach((a) => { a.style.strokeDasharray = a.getAttribute("data-dash"); });
      el.querySelectorAll("[data-w]").forEach((b) => { b.style.width = b.getAttribute("data-w"); });
    });
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    cards.forEach((el) => {
      el.classList.add("is-in");
      el.querySelectorAll("[data-count]").forEach(anCountUp);
      el.querySelectorAll(".an-donut-seg[data-dash]").forEach((a) => { a.style.strokeDasharray = a.getAttribute("data-dash"); });
      el.querySelectorAll("[data-w]").forEach((b) => { b.style.width = b.getAttribute("data-w"); });
    });
  }));
}

function setAnalysisSubTab(sub) {
  const tab = document.getElementById("tab-analysis");
  if (!tab) return;
  _anActiveSub = sub || "overview";
  tab.querySelectorAll(".an-seg-btn").forEach((b) => {
    const isAct = b.dataset.sub === _anActiveSub;
    b.classList.toggle("active", isAct);
    b.setAttribute("aria-selected", isAct ? "true" : "false");
  });
  let activePanel = null;
  tab.querySelectorAll(".an-panel").forEach((p) => {
    const isAct = p.dataset.anPanel === _anActiveSub;
    p.hidden = !isAct;
    p.classList.toggle("active", isAct);
    if (isAct) activePanel = p;
  });
  positionAnalysisSegThumb();

  if (_anLastCtx && activePanel) {
    // بعد از نمایش پنل، نمودارهای آن با عرض واقعی رندر شوند
    if (_anActiveSub === "overview") {
      try { anRenderHeroV2(_anLastCtx); } catch (e) {}
      try { anRenderKpis(_anLastCtx); } catch (e) {}
      try { anRenderCumulative(_anLastCtx); } catch (e) {}
    } else if (_anActiveSub === "categories") {
      try { anRenderCategories(_anLastCtx); } catch (e) {}
      try { anRenderIncomeSources(_anLastCtx); } catch (e) {}
    } else if (_anActiveSub === "trends") {
      try { anRenderTrend(_anLastCtx); } catch (e) {}
      try { anRenderWeekdays(_anLastCtx); } catch (e) {}
      try { anRenderTop(_anLastCtx); } catch (e) {}
    }
    anAnimatePanel(activePanel);
  }
}

function renderAnalysis() {
  const tab = document.getElementById("tab-analysis");
  if (!tab) return;
  const vm = viewedMonth;
  const pm = addMonthsJalali(vm.jy, vm.jm, -1);
  const monthName = JALALI_MONTHS[vm.jm - 1];
  const prevName = JALALI_MONTHS[pm.jm - 1];
  const isCurrent = isViewingCurrentMonth();

  const label = document.getElementById("anMonthLabel");
  if (label) label.textContent = `${monthName} ${toPersianDigits(vm.jy)}`;
  const nextBtn = document.getElementById("anNextMonth");
  if (nextBtn) nextBtn.disabled = isCurrent;
  const todayPill = document.getElementById("anTodayBtn");
  if (todayPill) todayPill.hidden = isCurrent;
  const aiTitle = document.querySelector(".ai-card-head h2");
  if (aiTitle) aiTitle.textContent = `تحلیل هوشمند ${isCurrent ? "این ماه" : monthName}`;

  const inc = anMonthItems(state.incomes, vm.jy, vm.jm);
  const exp = anMonthItems(state.expenses, vm.jy, vm.jm);
  const pInc = anMonthItems(state.incomes, pm.jy, pm.jm);
  const pExp = anMonthItems(state.expenses, pm.jy, pm.jm);
  const cutDay = isCurrent ? todayJalali().jd : 99;
  const upToCut = (list) => list.filter((x) => { const j = anJ(x.date); return j && j.jd <= cutDay; });
  const pIncSame = upToCut(pInc), pExpSame = upToCut(pExp);
  const cmpName = isCurrent ? `${toPersianDigits(cutDay)} روز اول ${prevName}` : prevName;

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const m = addMonthsJalali(vm.jy, vm.jm, -i);
    months.push({
      ...m,
      inc: anSum(anMonthItems(state.incomes, m.jy, m.jm)),
      exp: anSum(anMonthItems(state.expenses, m.jy, m.jm))
    });
  }
  const ctx = { vm, pm, monthName, prevName, isCurrent, inc, exp, pInc, pExp, pIncSame, pExpSame, cmpName, months };
  _anLastCtx = ctx;

  // اطمینان از فعال بودن زیرتب درست
  tab.querySelectorAll(".an-seg-btn").forEach((b) => {
    const isAct = b.dataset.sub === _anActiveSub;
    b.classList.toggle("active", isAct);
    b.setAttribute("aria-selected", isAct ? "true" : "false");
  });
  let activePanel = null;
  tab.querySelectorAll(".an-panel").forEach((p) => {
    const isAct = p.dataset.anPanel === _anActiveSub;
    p.hidden = !isAct;
    p.classList.toggle("active", isAct);
    if (isAct) activePanel = p;
  });

  [anRenderHeroV2, anRenderKpis, anRenderCumulative, anRenderCategories, anRenderIncomeSources, anRenderTrend, anRenderWeekdays, anRenderTop].forEach((fn) => {
    try { fn(ctx); } catch (e) { console.warn("analysis", fn.name, e); }
  });

  if (tab.classList.contains("active")) {
    positionAnalysisSegThumb();
    anAnimatePanel(activePanel);
  }
}

// ---- ۱) کارت هیرو جریان نقدی ماه (یکپارچه با زبان طراحی تیل)
function anRenderHeroV2(c) {
  const host = document.getElementById("anHeroV2");
  if (!host) return;
  const ti = anSum(c.inc), te = anSum(c.exp);
  const pi = anSum(c.pIncSame), pe = anSum(c.pExpSame);
  const bal = ti - te;
  const hasAny = ti > 0 || te > 0;
  const rate = ti > 0 ? ((ti - te) / ti) * 100 : null;
  const spentPct = ti > 0 ? Math.min(100, (te / ti) * 100) : (te > 0 ? 100 : 0);

  let badgeText = "بدون تراکنش";
  let badgeClass = "";
  if (hasAny) {
    if (ti === 0) {
      badgeText = "درآمدی ثبت نشده";
      badgeClass = "is-warn";
    } else if (rate >= 30) {
      badgeText = `عالی · \u200F${anPct(rate)} پس‌انداز`;
      badgeClass = "is-good";
    } else if (rate >= 10) {
      badgeText = `متعادل · \u200F${anPct(rate)} پس‌انداز`;
      badgeClass = "is-mid";
    } else if (rate >= 0) {
      badgeText = `لب مرز · \u200F${anPct(rate)} پس‌انداز`;
      badgeClass = "is-warn";
    } else {
      badgeText = `کسری ${anShort(Math.abs(bal))}`;
      badgeClass = "is-bad";
    }
  }

  let flowHint = "هنوز تراکنشی در این ماه ثبت نشده";
  if (ti > 0 && te === 0) flowHint = "تا الان هیچ خرجی ثبت نشده — ۱۰۰٪ درآمد باقی مانده";
  else if (ti > 0 && te <= ti) flowHint = `${anPct((te / ti) * 100)} از درآمد این ماه خرج شده`;
  else if (ti > 0 && te > ti) flowHint = `مخارج ${anPct(((te - ti) / ti) * 100)} بیشتر از درآمد بوده`;
  else if (ti === 0 && te > 0) flowHint = "برای محاسبه نرخ پس‌انداز، درآمد این ماه رو ثبت کن";

  host.classList.toggle("is-neg", bal < 0);
  const balPrefix = bal < 0 ? "−" : "";
  host.innerHTML = `
    <div class="an-hero-top">
      <span class="an-hero-eyebrow">تراز خالص ${c.isCurrent ? "این ماه" : c.monthName}</span>
      <span class="an-health-badge ${badgeClass}">${badgeText}</span>
    </div>
    <div class="an-hero-balance">
      <strong data-count="${bal}" data-fmt="toman">${balPrefix}${fmtAmount(Math.abs(bal))}</strong>
      <span class="an-hero-unit">تومان</span>
    </div>
    <div class="an-flow-block">
      <div class="an-flow-track">
        <div class="an-flow-fill ${te > ti && ti > 0 ? "is-over" : ""}" style="width:0%" data-w="${spentPct.toFixed(1)}%"></div>
      </div>
      <div class="an-flow-caption">
        <span>${flowHint}</span>
        ${ti > 0 ? `<span>${anPct(Math.min(999, (te / ti) * 100))}</span>` : ""}
      </div>
    </div>
    <div class="an-hero-chips">
      <div class="an-hero-chip">
        <span class="an-hero-chip-ico is-inc">
          <svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>
        </span>
        <div class="an-hero-chip-body">
          <span class="an-hero-chip-row"><small>درآمد</small>${anCompactDelta(ti, pi, true)}</span>
          <b>${anShort(ti)}</b>
        </div>
      </div>
      <div class="an-hero-chip">
        <span class="an-hero-chip-ico is-exp">
          <svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 9v8H9"/></svg>
        </span>
        <div class="an-hero-chip-body">
          <span class="an-hero-chip-row"><small>مخارج</small>${anCompactDelta(te, pe, false)}</span>
          <b>${anShort(te)}</b>
        </div>
      </div>
    </div>`;
}

// ---- ۲) چهار شاخص مکمل و بدون تکرار
function anSpark(values, color) {
  const W = 100, H = 26;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [2 + (i / Math.max(1, values.length - 1)) * (W - 4), H - 3 - (v / max) * (H - 6)]);
  const d = anMonotonePath(pts);
  const last = pts[pts.length - 1];
  return `<svg class="an-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="${color}"/></svg>`;
}

function anRenderKpis(c) {
  const el = document.getElementById("anKpis");
  if (!el) return;
  const te = anSum(c.exp);
  const peFull = anSum(c.pExp);
  const monthLen = jalaaliMonthLength(c.vm.jy, c.vm.jm);
  const daysSoFar = Math.max(1, c.isCurrent ? todayJalali().jd : monthLen);
  const daily = te / daysSoFar;
  const dailySeries = c.months.map((m) => m.exp / jalaaliMonthLength(m.jy, m.jm));

  // روزهای بدون خرج
  const spentDays = new Set();
  const perDay = {};
  c.exp.forEach((x) => {
    const j = anJ(x.date);
    if (j && j.jd >= 1 && j.jd <= daysSoFar) {
      spentDays.add(j.jd);
      perDay[j.jd] = (perDay[j.jd] || 0) + (Number(x.amount) || 0);
    }
  });
  const noSpendDays = Math.max(0, daysSoFar - spentDays.size);
  const noSpendPct = Math.round((noSpendDays / daysSoFar) * 100);

  // کارت دوم: پیش‌بینی آخر ماه (در ماه جاری) یا پرخرج‌ترین روز (در ماه‌های گذشته)
  let card2Html = "";
  if (c.isCurrent && daysSoFar < monthLen) {
    const forecast = daily * monthLen;
    let cmpTxt = `بر اساس ${toPersianDigits(daysSoFar)} روز گذشته`;
    let cmpCls = "";
    if (peFull > 0 && forecast > 0) {
      const pct = Math.round(((forecast - peFull) / peFull) * 100);
      if (pct !== 0) {
        cmpTxt = `${pct > 0 ? "▲" : "▼"} ${toPersianDigits(Math.abs(pct))}٪ نسبت به کل ${c.prevName}`;
        cmpCls = pct > 0 ? "is-bad" : "is-good";
      }
    }
    card2Html = `
      <div class="an-metric">
        <span class="an-metric-head">
          <span class="an-metric-dot" style="background:#D99B26"></span>
          <span>پیش‌بینی پایان ماه</span>
        </span>
        <strong data-count="${forecast}" data-fmt="short">${anShort(forecast)}</strong>
        <span class="an-metric-sub ${cmpCls}">${cmpTxt}</span>
      </div>`;
  } else {
    let peakDay = null, peakVal = 0;
    Object.entries(perDay).forEach(([d, v]) => { if (v > peakVal) { peakVal = v; peakDay = +d; } });
    card2Html = `
      <div class="an-metric">
        <span class="an-metric-head">
          <span class="an-metric-dot" style="background:${AN_EXPENSE}"></span>
          <span>پرخرج‌ترین روز</span>
        </span>
        <strong${peakVal ? ` data-count="${peakVal}" data-fmt="short"` : ""}>${peakVal ? anShort(peakVal) : "—"}</strong>
        <span class="an-metric-sub">${peakDay ? `${toPersianDigits(peakDay)} ${c.monthName}` : "خرجی ثبت نشده"}</span>
      </div>`;
  }

  const avgTx = c.exp.length ? te / c.exp.length : 0;

  el.innerHTML = `
    <div class="an-metric">
      <span class="an-metric-head">
        <span class="an-metric-dot" style="background:${AN_EXPENSE}"></span>
        <span>میانگین روزانه</span>
      </span>
      <strong data-count="${daily}" data-fmt="short">${anShort(daily)}</strong>
      ${anSpark(dailySeries, AN_EXPENSE)}
    </div>
    ${card2Html}
    <div class="an-metric">
      <span class="an-metric-head">
        <span class="an-metric-dot" style="background:${AN_INCOME}"></span>
        <span>روزهای بدون خرج</span>
      </span>
      <strong data-count="${noSpendDays}" data-fmt="days">${toPersianDigits(noSpendDays)} روز</strong>
      <div class="an-mini-bar"><span style="width:0%" data-w="${noSpendPct}%"></span></div>
      <span class="an-metric-sub">${toPersianDigits(noSpendPct)}٪ از ${toPersianDigits(daysSoFar)} روز</span>
    </div>
    <div class="an-metric">
      <span class="an-metric-head">
        <span class="an-metric-dot" style="background:#5677B8"></span>
        <span>میانگین هر خرید</span>
      </span>
      <strong${avgTx ? ` data-count="${avgTx}" data-fmt="short"` : ""}>${avgTx ? anShort(avgTx) : "—"}</strong>
      <span class="an-metric-sub">${toPersianDigits(c.exp.length)} خرج، ${toPersianDigits(c.inc.length)} درآمد</span>
    </div>`;
}

// ---- ۳) روند تجمعی خرج در ماه + خط سرعت متعادل درآمد
function anCumulative(items, len) {
  const perDay = new Array(len + 1).fill(0);
  items.forEach((x) => { const j = anJ(x.date); if (j && j.jd <= len) perDay[j.jd] += Number(x.amount) || 0; });
  const out = [0];
  for (let d = 1; d <= len; d++) out[d] = out[d - 1] + perDay[d];
  return out;
}

function anRenderCumulative(c) {
  const host = document.getElementById("anCumChart");
  const note = document.getElementById("anCumNote");
  const pacePill = document.getElementById("anPacePill");
  if (!host) return;
  const len = jalaaliMonthLength(c.vm.jy, c.vm.jm);
  const pLen = jalaaliMonthLength(c.pm.jy, c.pm.jm);
  const upto = c.isCurrent ? Math.min(len, todayJalali().jd) : len;
  const cur = anCumulative(c.exp, len);
  const prev = anCumulative(c.pExp, pLen);
  const ti = anSum(c.inc);

  if (!c.exp.length && !c.pExp.length) {
    host.innerHTML = anEmpty("برای این ماه و ماه قبل خرجی ثبت نشده");
    if (note) note.textContent = "";
    if (pacePill) pacePill.hidden = true;
    return;
  }

  const W = host.clientWidth || 320, H = 204;
  const pad = { l: 8, r: 54, t: 16, b: 26 };
  const maxDays = Math.max(len, pLen);
  const maxSpend = Math.max(cur[upto], prev[pLen], 1);
  const showPaceGuide = ti > 0 && ti <= maxSpend * 2.8;
  const maxV = anNiceMax(showPaceGuide ? Math.max(maxSpend, ti) : maxSpend);
  const x = (d) => pad.l + ((d - 1) / Math.max(1, maxDays - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / maxV) * (H - pad.t - pad.b);
  const pts = (arr, n) => { const p = []; for (let d = 1; d <= n; d++) p.push([x(d), y(arr[d])]); return p; };

  let grid = "";
  [0, 0.5, 1].forEach((f) => {
    const gy = y(maxV * f).toFixed(1);
    grid += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${gy}" y2="${gy}" class="an-grid"/>`;
    grid += `<text x="${W}" y="${(+gy + 4).toFixed(1)}" class="an-axis an-axis-y" text-anchor="start">${f ? anShort(maxV * f) : "۰"}</text>`;
  });
  let ticks = "";
  [1, 10, 20, maxDays].forEach((d) => {
    ticks += `<text x="${x(d).toFixed(1)}" y="${H - 6}" class="an-axis" text-anchor="middle">${toPersianDigits(d)}</text>`;
  });

  const curPts = pts(cur, upto);
  const curPath = anMonotonePath(curPts);
  const area = curPts.length > 1
    ? curPath + `L${x(upto).toFixed(1)} ${y(0).toFixed(1)}L${x(1).toFixed(1)} ${y(0).toFixed(1)}Z`
    : "";
  const endX = x(upto), endY = y(cur[upto]);
  const paceLine = showPaceGuide
    ? `<line x1="${x(1).toFixed(1)}" y1="${y(0).toFixed(1)}" x2="${x(len).toFixed(1)}" y2="${y(ti).toFixed(1)}" stroke="${AN_INCOME}" stroke-width="1.5" stroke-dasharray="4 4" opacity=".55"/>`
    : "";

  host.innerHTML = `
    <div class="an-legend">
      <span><i style="background:${AN_EXPENSE}"></i>${c.isCurrent ? "این ماه" : c.monthName}</span>
      <span><i style="background:${AN_CONTEXT}"></i>${c.prevName}</span>
      ${showPaceGuide ? `<span><i style="background:${AN_INCOME};opacity:.7"></i>سقف درآمد</span>` : ""}
    </div>
    <div class="an-plot">
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="روند تجمعی مخارج">
        <defs>
          <linearGradient id="anCumGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${AN_EXPENSE}" stop-opacity=".22"/>
            <stop offset="100%" stop-color="${AN_EXPENSE}" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${grid}${ticks}
        ${paceLine}
        <path d="${anMonotonePath(pts(prev, pLen))}" fill="none" stroke="${AN_CONTEXT}" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round"/>
        ${area ? `<path d="${area}" fill="url(#anCumGrad)"/>` : ""}
        <path class="an-draw" d="${curPath}" fill="none" stroke="${AN_EXPENSE}" stroke-width="2.6" stroke-linecap="round" pathLength="1"/>
        <circle cx="${endX.toFixed(1)}" cy="${endY.toFixed(1)}" r="9" fill="${AN_EXPENSE}" opacity=".18" class="an-pulse"/>
        <circle cx="${endX.toFixed(1)}" cy="${endY.toFixed(1)}" r="4.5" fill="${AN_EXPENSE}" stroke="#fff" stroke-width="2"/>
        <line class="an-cross" x1="0" x2="0" y1="${pad.t}" y2="${H - pad.b}" visibility="hidden"/>
        <circle class="an-cross-dot" r="4.5" fill="${AN_EXPENSE}" stroke="#fff" stroke-width="2" visibility="hidden"/>
        <circle class="an-cross-dot2" r="4" fill="#9AA8A4" stroke="#fff" stroke-width="2" visibility="hidden"/>
      </svg>
    </div>`;

  const same = prev[Math.min(upto, pLen)];
  const now = cur[upto];
  if (pacePill) {
    if (same > 0) {
      const pct = Math.round(((now - same) / same) * 100);
      pacePill.hidden = false;
      pacePill.className = "an-pace-pill " + (pct > 0 ? "is-bad" : pct < 0 ? "is-good" : "");
      pacePill.textContent = pct === 0 ? "برابر ماه قبل" : `${pct > 0 ? "▲" : "▼"} ${toPersianDigits(Math.abs(pct))}٪`;
    } else {
      pacePill.hidden = true;
    }
  }
  if (note) {
    let txt = `${c.isCurrent ? "تا امروز" : "در کل ماه"} <b>${anShort(now)} تومان</b> خرج شده`;
    if (same > 0) {
      const pct = Math.round(((now - same) / same) * 100);
      txt += pct === 0 ? `؛ دقیقاً مشابه ${c.prevName}.` : `؛ <b class="${pct > 0 ? "is-bad" : "is-good"}">${toPersianDigits(Math.abs(pct))}٪ ${pct > 0 ? "بیشتر" : "کمتر"}</b> از ${c.isCurrent ? "همین موقع در " : ""}${c.prevName}.`;
    } else txt += ".";
    note.innerHTML = txt;
  }

  const svg = host.querySelector("svg");
  const plot = host.querySelector(".an-plot");
  const cross = svg.querySelector(".an-cross");
  const dot = svg.querySelector(".an-cross-dot");
  const dot2 = svg.querySelector(".an-cross-dot2");
  const onMove = (e) => {
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) * (W / r.width);
    let d = Math.round(1 + ((px - pad.l) / Math.max(1, W - pad.l - pad.r)) * (maxDays - 1));
    d = Math.max(1, Math.min(maxDays, d));
    const cx = x(d);
    cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
    let html = `<b>روز ${toPersianDigits(d)} ${c.monthName}</b>`;
    if (d <= upto) {
      dot.setAttribute("cx", cx); dot.setAttribute("cy", y(cur[d])); dot.setAttribute("visibility", "visible");
      html += `<span><i style="background:${AN_EXPENSE}"></i>${c.isCurrent ? "این ماه" : c.monthName}: ${fmtAmount(cur[d])}</span>`;
    } else dot.setAttribute("visibility", "hidden");
    if (d <= pLen) {
      dot2.setAttribute("cx", cx); dot2.setAttribute("cy", y(prev[d])); dot2.setAttribute("visibility", "visible");
      html += `<span><i style="background:${AN_CONTEXT}"></i>${c.prevName}: ${fmtAmount(prev[d])}</span>`;
    } else dot2.setAttribute("visibility", "hidden");
    anTip(plot, html, cx * (r.width / W));
  };
  const onLeave = () => {
    [cross, dot, dot2].forEach((n) => n.setAttribute("visibility", "hidden"));
    anTip(plot, null);
  };
  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerdown", onMove);
  svg.addEventListener("pointerleave", onLeave);
}

// ---- ۴) دسته‌ها: دونات تعاملی + باز شدن ریز تراکنش‌های هر دسته
function anCategoryColors(names) {
  const used = new Set();
  const out = {};
  names.forEach((name) => {
    const own = (state.categories || []).find((c) => c.name === name);
    let color = own ? catColor(name) : null;
    if (!color || used.has(color.toUpperCase())) {
      color = CATEGORY_COLORS.find((cc) => !used.has(cc.toUpperCase())) || "#9AA8A4";
    }
    used.add(color.toUpperCase());
    out[name] = color;
  });
  return out;
}

function anRenderCategories(c) {
  const host = document.getElementById("anCatChart");
  if (!host) return;
  const total = anSum(c.exp);
  if (!total) { host.innerHTML = anEmpty("در این ماه خرجی ثبت نشده"); return; }

  const by = {}, pby = {}, itemsBy = {};
  c.exp.forEach((x) => {
    const k = x.category || "سایر";
    by[k] = (by[k] || 0) + (Number(x.amount) || 0);
    if (!itemsBy[k]) itemsBy[k] = [];
    itemsBy[k].push(x);
  });
  c.pExpSame.forEach((x) => {
    const k = x.category || "سایر";
    pby[k] = (pby[k] || 0) + (Number(x.amount) || 0);
  });

  const sorted = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const colors = anCategoryColors(sorted.slice(0, 6).map((r) => r[0]));
  let rows = sorted.map(([name, amt]) => ({
    name,
    amt,
    prev: pby[name] || 0,
    color: colors[name] || "#9AA8A4",
    icon: catIcon(name),
    isOther: false,
    items: (itemsBy[name] || []).slice().sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
  }));
  if (rows.length > 6) {
    const rest = rows.slice(5);
    rows = rows.slice(0, 5);
    rows.push({
      name: "سایر دسته‌ها",
      amt: rest.reduce((s, r) => s + r.amt, 0),
      prev: rest.reduce((s, r) => s + r.prev, 0),
      color: "#9AA8A4",
      icon: "package",
      isOther: true,
      items: rest.flatMap((r) => r.items).sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
    });
  }

  const S = 188, C = S / 2, R = 72, SW = 22;
  const circ = 2 * Math.PI * R;
  const gap = rows.length > 1 ? 4.5 : 0;
  let acc = 0, arcs = "";
  rows.forEach((r, i) => {
    const len = (r.amt / total) * circ;
    const round = rows.length === 1 || len - gap - SW > 1;
    const dash = rows.length === 1 ? circ : Math.max(0.5, round ? len - gap - SW : len - gap);
    const off = rows.length === 1 ? 0 : acc + gap / 2 + (round ? SW / 2 : 0);
    arcs += `<circle class="an-donut-seg" data-i="${i}" cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${r.color}" stroke-width="${SW}"
      stroke-linecap="${round && rows.length > 1 ? "round" : "butt"}" stroke-dasharray="0 ${circ.toFixed(1)}" data-dash="${dash.toFixed(1)} ${circ.toFixed(1)}" style="--i:${i};--sc:${r.color}"
      stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 ${C} ${C})"/>`;
    acc += len;
  });

  const top = rows[0];
  host.innerHTML = `
    <div class="an-donut">
      <div class="an-donut-fig">
        <svg viewBox="0 0 ${S} ${S}" role="img" aria-label="سهم دسته‌ها">
          <circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#EAF2EE" stroke-width="${SW}"/>${arcs}
        </svg>
        <div class="an-donut-center">
          <small id="anDonutLabel">کل مخارج</small>
          <strong id="anDonutValue" data-count="${total}" data-fmt="short">${anShort(total)}</strong>
          <em id="anDonutSub">${toPersianDigits(c.exp.length)} تراکنش</em>
        </div>
      </div>
      <p class="an-note an-donut-note">بیشترین سهم: <b>${anEsc(top.name)}</b> با ${anPct((top.amt / total) * 100)} از خرج ${c.isCurrent ? "این ماه" : c.monthName}</p>
    </div>
    <div class="an-cat-list">${rows.map((r, i) => {
      const pct = (r.amt / total) * 100;
      let delta = "";
      if (r.prev > 0) {
        const d = Math.round(((r.amt - r.prev) / r.prev) * 100);
        if (Math.abs(d) >= 5) delta = `<span class="an-cat-delta ${d > 0 ? "is-bad" : "is-good"}">${d > 0 ? "▲" : "▼"} ${toPersianDigits(Math.abs(d))}٪</span>`;
      } else delta = `<span class="an-cat-delta">جدید</span>`;

      const drawerItems = r.items.slice(0, 6).map((tx, di) => {
        const j = anJ(tx.date);
        const dateTxt = j ? `${toPersianDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]}` : "";
        const title = tx.note ? anEsc(tx.note) : anEsc(tx.category || r.name);
        return `<div class="an-drawer-row" style="--di:${di}">
          <div class="an-drawer-info">
            <span>${title}</span>
            <small>${r.isOther ? anEsc(tx.category || "سایر") + "، " : ""}${dateTxt}</small>
          </div>
          <b>${fmtAmount(tx.amount)}</b>
        </div>`;
      }).join("");
      const moreCount = r.items.length - 6;

      return `<div class="an-cat-wrap" data-i="${i}" style="--cc:${r.color};--i:${i}">
        <button type="button" class="an-cat" data-i="${i}" aria-expanded="false">
          <span class="an-cat-icon">${iconSpanHTML(r.icon, `color:${r.color}`)}</span>
          <span class="an-cat-main">
            <span class="an-cat-top">
              <span class="an-cat-title-wrap">
                <span class="an-cat-name">${anEsc(r.name)}</span>
                <span class="an-cat-cnt">${toPersianDigits(r.items.length)}</span>
              </span>
              <span class="an-cat-val">${anShort(r.amt)}</span>
            </span>
            <span class="an-cat-track"><span class="an-cat-bar" style="width:${Math.max(2, pct).toFixed(1)}%"></span></span>
            <span class="an-cat-sub"><em>${anPct(pct)}</em>${delta}</span>
          </span>
          <span class="an-cat-chev" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>
          </span>
        </button>
        <div class="an-cat-drawer" hidden>
          <div class="an-cat-drawer-inner">
            ${drawerItems}
            ${moreCount > 0 ? `<p class="an-drawer-more">و ${toPersianDigits(moreCount)} تراکنش دیگر در این دسته</p>` : ""}
            ${!r.isOther ? `<button type="button" class="an-drawer-action" data-cat="${anEsc(r.name)}">مشاهده یا ثبت جدید در «${anEsc(r.name)}» ←</button>` : ""}
          </div>
        </div>
      </div>`;
    }).join("")}</div>
    <p class="an-foot">▲▼ مقایسه با ${c.cmpName}</p>`;

  const segs = host.querySelectorAll(".an-donut-seg");
  const wraps = host.querySelectorAll(".an-cat-wrap");
  const lab = host.querySelector("#anDonutLabel");
  const val = host.querySelector("#anDonutValue");
  const sub = host.querySelector("#anDonutSub");

  let current = null;
  const focus = (i) => {
    segs.forEach((s) => {
      s.classList.toggle("is-dim", i != null && +s.dataset.i !== i);
      s.classList.toggle("is-selected", i != null && +s.dataset.i === i);
    });
    wraps.forEach((w) => {
      const open = i != null && +w.dataset.i === i;
      w.classList.toggle("is-open", open);
      const btn = w.querySelector(".an-cat");
      const drawer = w.querySelector(".an-cat-drawer");
      if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
      if (drawer) drawer.hidden = !open;
    });
    if (i == null) {
      lab.textContent = "کل مخارج";
      val.textContent = anShort(total);
      sub.textContent = `${toPersianDigits(c.exp.length)} تراکنش`;
    } else {
      const r = rows[i];
      lab.textContent = r.name;
      val.textContent = anShort(r.amt);
      sub.textContent = `${anPct((r.amt / total) * 100)}، ${toPersianDigits(r.items.length)} مورد`;
    }
  };
  const toggle = (i) => {
    current = current === i ? null : i;
    focus(current);
    try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
  };
  segs.forEach((s) => s.addEventListener("click", () => toggle(+s.dataset.i)));
  host.querySelectorAll(".an-cat").forEach((b) => b.addEventListener("click", () => toggle(+b.dataset.i)));
  host.querySelectorAll(".an-drawer-action").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.stopPropagation();
      const catName = a.getAttribute("data-cat");
      if (catName && typeof quickAddExpense === "function") quickAddExpense(catName);
    });
  });
}

// ---- ۴.۵) تفکیک منابع درآمد
function anRenderIncomeSources(c) {
  const card = document.getElementById("anIncomeSourcesCard");
  const host = document.getElementById("anIncomeSources");
  if (!card || !host) return;
  const total = anSum(c.inc);
  if (!total) {
    card.hidden = true;
    host.innerHTML = "";
    return;
  }
  card.hidden = false;
  const by = {}, cnt = {};
  c.inc.forEach((x) => {
    const k = x.source || "سایر";
    by[k] = (by[k] || 0) + (Number(x.amount) || 0);
    cnt[k] = (cnt[k] || 0) + 1;
  });
  const sorted = Object.entries(by).sort((a, b) => b[1] - a[1]);
  host.innerHTML = `<div class="an-inc-list">${sorted.map(([src, amt], i) => {
    const pal = (typeof INCOME_CARD_PALETTE !== "undefined" && INCOME_CARD_PALETTE.length)
      ? INCOME_CARD_PALETTE[i % INCOME_CARD_PALETTE.length].icon
      : AN_INCOME;
    const iconKey = (typeof INCOME_SOURCE_ICON !== "undefined" && INCOME_SOURCE_ICON[src]) || "wallet";
    const pct = (amt / total) * 100;
    return `<div class="an-inc-row" style="--ic:${pal}">
      <span class="an-inc-ico">${iconSpanHTML(iconKey, `color:${pal}`)}</span>
      <div class="an-inc-main">
        <div class="an-inc-top">
          <span><b>${anEsc(src)}</b> <small>${toPersianDigits(cnt[src])} مورد</small></span>
          <strong>${fmtAmount(amt)}</strong>
        </div>
        <div class="an-inc-track"><span style="width:0%" data-w="${Math.max(4, pct).toFixed(1)}%"></span></div>
      </div>
      <span class="an-inc-pct">${anPct(pct)}</span>
    </div>`;
  }).join("")}</div>`;
}

// ---- ۵) ۶ ماه اخیر: ستون‌های کپسولی + کارت جزئیات لمسی و پرش سریع به ماه
function anRenderTrend(c) {
  const host = document.getElementById("anTrendChart");
  if (!host) return;
  const months = c.months;
  if (months.every((m) => !m.inc && !m.exp)) { host.innerHTML = anEmpty("در ۶ ماه اخیر تراکنشی ثبت نشده"); return; }

  const W = host.clientWidth || 320, H = 205;
  const pad = { l: 6, r: 54, t: 14, b: 28 };
  const maxV = anNiceMax(Math.max(...months.map((m) => Math.max(m.inc, m.exp)), 1));
  const plotW = W - pad.l - pad.r;
  const gw = plotW / months.length;
  const bw = Math.max(7, Math.min(14, (gw - 12) / 2));
  const y = (v) => pad.t + (1 - v / maxV) * (H - pad.t - pad.b);
  const base = y(0);
  let _anBarN = 0;

  const cap = (bx, v, grad) => {
    if (v <= 0) return `<rect x="${bx}" y="${base - 3}" width="${bw}" height="3" rx="1.5" fill="#E3ECE8"/>`;
    const h = Math.max(bw, base - y(v));
    return `<rect class="an-bar-grow" style="animation-delay:${(0.04 * _anBarN++).toFixed(2)}s" x="${bx}" y="${(base - h).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="${bw / 2}" fill="url(#${grad})"/>`;
  };

  let svg = `<defs>
    <linearGradient id="anGInc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1AA39A"/><stop offset="1" stop-color="${AN_INCOME}"/></linearGradient>
    <linearGradient id="anGExp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E67355"/><stop offset="1" stop-color="${AN_EXPENSE}"/></linearGradient>
  </defs>`;
  [0, 0.5, 1].forEach((f) => {
    const gy = y(maxV * f).toFixed(1);
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${gy}" y2="${gy}" class="an-grid"/>`;
    svg += `<text x="${W}" y="${(+gy + 4).toFixed(1)}" class="an-axis an-axis-y" text-anchor="start">${f ? anShort(maxV * f) : "۰"}</text>`;
  });
  months.forEach((m, i) => {
    const cx = pad.l + gw * i + gw / 2;
    const isCur = i === months.length - 1;
    svg += `<g class="an-trend-g ${isCur ? "is-cur" : ""}" data-i="${i}">`;
    svg += `<rect class="an-trend-hl" x="${(pad.l + gw * i + 2).toFixed(1)}" y="${pad.t - 4}" width="${Math.max(4, gw - 4).toFixed(1)}" height="${H - pad.t - pad.b + 8}" rx="12" fill="rgba(14,122,118,.07)" opacity="${isCur ? 1 : 0}"/>`;
    svg += cap(cx - bw - 2, m.inc, "anGInc");
    svg += cap(cx + 2, m.exp, "anGExp");
    svg += `<text x="${cx}" y="${H - 8}" class="an-axis ${isCur ? "an-axis-strong" : ""}" text-anchor="middle">${JALALI_MONTHS[m.jm - 1]}</text>`;
    svg += `<rect class="an-hit" data-i="${i}" x="${pad.l + gw * i}" y="0" width="${gw}" height="${H}" fill="transparent" style="cursor:pointer"/></g>`;
  });

  const avgSave = months.filter((m) => m.inc > 0);
  const saveTxt = avgSave.length
    ? `میانگین پس‌انداز ماهانه: <b>${anShort(avgSave.reduce((s, m) => s + (m.inc - m.exp), 0) / avgSave.length)} تومان</b>`
    : "";

  host.innerHTML = `
    <div class="an-legend">
      <span><i style="background:${AN_INCOME}"></i>درآمد</span>
      <span><i style="background:${AN_EXPENSE}"></i>مخارج</span>
    </div>
    <div class="an-plot"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="درآمد و مخارج ۶ ماه اخیر">${svg}</svg></div>
    <div class="an-trend-detail" id="anTrendDetail"></div>
    ${saveTxt ? `<p class="an-foot">${saveTxt}</p>` : ""}`;

  const svgEl = host.querySelector("svg");
  const detailEl = host.querySelector("#anTrendDetail");
  const groups = svgEl.querySelectorAll(".an-trend-g");

  const selectMonthIdx = (i) => {
    const m = months[i];
    if (!m || !detailEl) return;
    groups.forEach((g, j) => {
      g.classList.toggle("is-dim", j !== i);
      const hl = g.querySelector(".an-trend-hl");
      if (hl) hl.setAttribute("opacity", j === i ? "1" : "0");
    });
    const bal = m.inc - m.exp;
    const isViewed = m.jy === c.vm.jy && m.jm === c.vm.jm;
    detailEl.innerHTML = `
      <div class="an-td-head">
        <strong>${JALALI_MONTHS[m.jm - 1]} ${toPersianDigits(m.jy)}</strong>
        ${!isViewed ? `<button type="button" class="an-td-jump" data-jy="${m.jy}" data-jm="${m.jm}">مشاهده گزارش ←</button>` : `<span class="an-td-cur">ماه انتخاب‌شده</span>`}
      </div>
      <div class="an-td-stats">
        <div><small>درآمد</small><b class="is-inc">${anShort(m.inc)}</b></div>
        <div><small>مخارج</small><b class="is-exp">${anShort(m.exp)}</b></div>
        <div><small>مانده</small><b class="${bal < 0 ? "is-exp" : ""}">${anShort(bal)}</b></div>
      </div>`;
    const jumpBtn = detailEl.querySelector(".an-td-jump");
    if (jumpBtn) {
      jumpBtn.addEventListener("click", () => {
        try { dashboardMode = "month"; } catch (_) {}
        viewedMonth = { jy: +jumpBtn.dataset.jy, jm: +jumpBtn.dataset.jm };
        applyViewedMonthState();
      });
    }
  };

  selectMonthIdx(months.length - 1);
  svgEl.addEventListener("pointerdown", (e) => {
    const hit = e.target.closest(".an-hit");
    if (!hit) return;
    selectMonthIdx(+hit.getAttribute("data-i"));
    try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
  });
}

// ---- ۶) خرج در روزهای هفته (تعاملی روی موبایل)
function anRenderWeekdays(c) {
  const host = document.getElementById("anWeekChart");
  if (!host) return;
  const len = jalaaliMonthLength(c.vm.jy, c.vm.jm);
  const endJ = c.isCurrent ? todayJalali() : { jy: c.vm.jy, jm: c.vm.jm, jd: len };
  const g = toGregorian(endJ.jy, endJ.jm, endJ.jd);
  const end = new Date(g.gy, g.gm - 1, g.gd);
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 89);
  const sums = new Array(7).fill(0);
  const txCounts = new Array(7).fill(0);
  let n = 0;
  (state.expenses || []).forEach((x) => {
    const [gy, gm, gd] = String(x.date || "").split("-").map(Number);
    if (!gy) return;
    const d = new Date(gy, gm - 1, gd);
    if (d < start || d > end) return;
    const wd = (d.getDay() + 1) % 7; // 0 = شنبه
    sums[wd] += Number(x.amount) || 0;
    txCounts[wd] += 1;
    n++;
  });
  if (!n) { host.innerHTML = anEmpty("در ۹۰ روز اخیر خرجی ثبت نشده"); return; }

  const dayOcc = new Array(7).fill(0);
  for (let i = 0; i < 90; i++) dayOcc[(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i).getDay() + 1) % 7]++;
  const avg = sums.map((s, i) => (dayOcc[i] ? s / dayOcc[i] : 0));
  const maxI = avg.indexOf(Math.max(...avg));
  const max = avg[maxI] || 1;
  const mean = avg.reduce((s, v) => s + v, 0) / 7;

  host.innerHTML = `
    <div class="an-week-readout" id="anWeekReadout"></div>
    <div class="an-week" style="--mean:${((mean / max) * 100).toFixed(1)}">
      <span class="an-week-mean"><em>میانگین</em></span>
      ${avg.map((v, i) => `
      <button type="button" class="an-week-col ${i === maxI ? "is-selected" : ""}" data-wd="${i}" style="--i:${i}">
        <span class="an-week-track"><span class="an-week-bar ${i === maxI ? "is-max" : ""}" style="height:${Math.max(6, (v / max) * 100).toFixed(1)}%"></span></span>
        <span class="an-week-day">${AN_WEEKDAYS_SHORT[i]}</span>
      </button>`).join("")}
    </div>`;

  const readout = host.querySelector("#anWeekReadout");
  const cols = host.querySelectorAll(".an-week-col");
  const selectDay = (idx) => {
    cols.forEach((col, j) => col.classList.toggle("is-selected", j === idx));
    const isPeak = idx === maxI;
    readout.innerHTML = `
      <div class="an-wr-main">
        <b>${AN_WEEKDAYS[idx]}‌ها</b>
        ${isPeak ? `<span class="an-wr-badge">پرخرج‌ترین روز</span>` : ""}
      </div>
      <div class="an-wr-val">
        <strong>${anShort(avg[idx])}</strong>
        <small>میانگین (${toPersianDigits(txCounts[idx])} تراکنش)</small>
      </div>`;
  };
  selectDay(maxI);
  cols.forEach((col) => {
    col.addEventListener("click", () => {
      selectDay(+col.dataset.wd);
      try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
    });
  });
}

// ---- ۷) بزرگ‌ترین خرج‌های ماه
function anRenderTop(c) {
  const host = document.getElementById("anTopList");
  if (!host) return;
  const top = c.exp.slice().sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)).slice(0, 5);
  if (!top.length) { host.innerHTML = anEmpty("در این ماه خرجی ثبت نشده"); return; }
  const total = anSum(c.exp);
  const topMax = Number(top[0].amount) || 1;

  host.innerHTML = top.map((x, i) => {
    const j = anJ(x.date);
    const cat = x.category || "سایر";
    const color = catColor(cat);
    const relW = Math.max(8, ((Number(x.amount) || 0) / topMax) * 100);
    return `<div class="an-top-row" style="--i:${i};--tc:${color}">
      <span class="an-top-rank ${i === 0 ? "is-first" : ""}">${toPersianDigits(i + 1)}</span>
      <span class="an-top-icon" style="background:${color}1f">${iconSpanHTML(catIcon(cat), `color:${color}`)}</span>
      <div class="an-top-body">
        <div class="an-top-line">
          <b>${anEsc(x.note || cat)}</b>
          <span class="an-top-amt">${fmtAmount(x.amount)}</span>
        </div>
        <div class="an-top-meta">
          <small>${x.note ? anEsc(cat) + "، " : ""}${j ? toPersianDigits(j.jd) + " " + JALALI_MONTHS[j.jm - 1] : ""}</small>
          <small>${anPct((x.amount / total) * 100)} از کل</small>
        </div>
        <div class="an-top-bar"><span style="width:0%" data-w="${relW.toFixed(1)}%"></span></div>
      </div>
    </div>`;
  }).join("");
}

(function setupAnalysisNav() {
  const prev = document.getElementById("anPrevMonth");
  const next = document.getElementById("anNextMonth");
  const todayBtn = document.getElementById("anTodayBtn");
  const subNav = document.getElementById("anSubNav");
  let swapping = false;

  const swapMonth = (delta, jumpToday = false) => {
    if (swapping) return;
    if (!jumpToday && delta > 0 && isViewingCurrentMonth()) return;
    const tab = document.getElementById("tab-analysis");
    const go = () => {
      try { dashboardMode = "month"; } catch (_) {}
      if (jumpToday) {
        const t = todayJalali();
        viewedMonth = { jy: t.jy, jm: t.jm };
      } else {
        viewedMonth = addMonthsJalali(viewedMonth.jy, viewedMonth.jm, delta);
      }
      applyViewedMonthState();
      if (tab) tab.classList.remove("an-out", "an-out-next", "an-out-prev");
      swapping = false;
    };
    if (!tab || anReduceMotion()) { go(); return; }
    swapping = true;
    tab.classList.add("an-out", (jumpToday || delta > 0) ? "an-out-next" : "an-out-prev");
    setTimeout(go, 170);
  };

  if (prev) prev.addEventListener("click", () => swapMonth(-1));
  if (next) next.addEventListener("click", () => swapMonth(1));
  if (todayBtn) todayBtn.addEventListener("click", () => swapMonth(0, true));

  if (subNav) {
    subNav.querySelectorAll(".an-seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.sub === _anActiveSub) return;
        setAnalysisSubTab(btn.dataset.sub);
        try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
      });
    });
  }

  let rt = null;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const t = document.getElementById("tab-analysis");
      if (t && t.classList.contains("active")) {
        positionAnalysisSegThumb();
        renderAnalysis();
      }
    }, 150);
  });
})();

// ---------- AI analysis ----------
// مسیرها: 1) llm7.io رایگان بدون کلید (در دسترس از ایران)
//         2) Worker / Workers AI
//         3) تحلیل محلی

function fmtAiToman(n) {
  const v = Math.round(Math.abs(n || 0));
  return v.toLocaleString("fa-IR") + " تومان";
}

function pctChange(curr, prev) {
  if (!prev || prev === 0) return null;
  return ((curr - prev) / Math.abs(prev)) * 100;
}

function enrichMonthCategories(monthObj, jy, jm) {
  if (monthObj.categories && monthObj.categories.length) return monthObj;
  if (typeof state === "undefined" || !state.entries) return monthObj;
  const byCat = {};
  state.entries.forEach((e) => {
    if (e.type !== "expense") return;
    if (e.jy !== jy || e.jm !== jm) return;
    const name = e.category || "سایر";
    byCat[name] = (byCat[name] || 0) + (Number(e.amount) || 0);
  });
  monthObj.categories = Object.entries(byCat)
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount }));
  return monthObj;
}

function buildAnalysisPrompt(thisMonth, lastMonth) {
  const tm = thisMonth || {};
  const lm = lastMonth || {};
  const cats = (tm.categories || []).slice(0, 6)
    .map((c) => `${c.name}: ${fmtAiToman(c.amount)}`)
    .join("، ");
  return `تو یک مشاور مالی خودمونی، شوخ و صادق برای اپ «دخل و خرج» هستی.
لحن: دوستانه + کمی طنز سبک (بدون توهین و بدون اغراق آزاردهنده).
خروجی: ۵ تا ۸ جمله فارسی، کوتاه و خوانا.
حتماً این‌ها را پوشش بده:
1) جمع‌بندی وضعیت این ماه (مانده مثبت/منفی)
2) مقایسه با ماه قبل اگر معنی‌دار است
3) اشاره به ۱–۲ دستهٔ پرخرج
4) یک پیشنهاد عملی و واقعی برای ماه بعد
5) یک جملهٔ طنزآمیز مرتبط با خرج/پس‌انداز
بدون عنوان، بدون بولت، بدون اموجی زیاد.

داده این ماه:
درآمد ${fmtAiToman(tm.totalIncome)}، مخارج ${fmtAiToman(tm.totalExpense)}، مانده ${fmtAiToman((tm.totalIncome || 0) - (tm.totalExpense || 0))}
دسته‌ها: ${cats || "ثبت نشده"}

ماه قبل:
درآمد ${fmtAiToman(lm.totalIncome)}، مخارج ${fmtAiToman(lm.totalExpense)}`;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildLocalAnalysis(thisMonth, lastMonth) {
  const inc = Number(thisMonth.totalIncome) || 0;
  const exp = Number(thisMonth.totalExpense) || 0;
  const bal = inc - exp;
  const lInc = Number(lastMonth.totalIncome) || 0;
  const lExp = Number(lastMonth.totalExpense) || 0;
  const lBal = lInc - lExp;
  const cats = Array.isArray(thisMonth.categories)
    ? [...thisMonth.categories].sort((a, b) => (b.amount || 0) - (a.amount || 0))
    : [];
  const top = cats[0];
  const top2 = cats[1];
  const topShare = exp > 0 && top ? Math.round((top.amount / exp) * 100) : 0;
  const expCh = (lExp > 0) ? ((exp - lExp) / Math.abs(lExp)) * 100 : null;
  const incCh = (lInc > 0) ? ((inc - lInc) / Math.abs(lInc)) * 100 : null;
  const ratio = inc > 0 ? exp / inc : null;
  const lines = [];

  if (inc === 0 && exp === 0) {
    return pick([
      "این ماه هنوز صفحه‌ات مثل یخچال بعد از مهمونی خالیه! چند تا دخل و خرج ثبت کن تا بتونم برات تحلیل خودمونی بدم.",
      "داده‌ای برای تحلیل نیست. اول تراکنش‌ها رو بنویس، بعد برمی‌گردم با گزارش مخصوص خودت."
    ]);
  }

  // وضعیت کلی با طنز ملایم
  if (bal > 0) {
    lines.push(pick([
      `خبر خوب: این ماه حدود ${fmtAiToman(bal)} توی جیب‌ت مونده — انگار یه دور از خرج‌های الکی جان سالم به در بردی.`,
      `مانده‌ات حدود ${fmtAiToman(bal)} مثبته. کیف پولت این ماه نفس راحتی کشید.`,
      `این ماه ${fmtAiToman(bal)} جلو هستی. نادره، ولی قشنگه؛ مراقب باش ماه بعد جبرانش نکنی!`
    ]));
  } else if (bal < 0) {
    lines.push(pick([
      `این ماه حدود ${fmtAiToman(Math.abs(bal))} کسری آوردی — دخل دویده، خرج پرواز کرده.`,
      `متأسفانه تراز این ماه منفیه: حدود ${fmtAiToman(Math.abs(bal))} بیشتر از درآمدت خرج شده.`,
      `حساب‌کتاب می‌گه حدود ${fmtAiToman(Math.abs(bal))} از دخل جلو زدی. نگران نباش، قابل ترمیمه.`
    ]));
  } else {
    lines.push("این ماه دخل و خرج تقریباً سر به سر بودن؛ نه جشن، نه عزا.");
  }

  // درآمد و هزینه خام
  if (inc > 0 || exp > 0) {
    lines.push(`جمع درآمد ${fmtAiToman(inc)} و جمع مخارج ${fmtAiToman(exp)} بوده.`);
  }

  // نسبت خرج به درآمد
  if (ratio !== null) {
    if (ratio > 1.05) {
      lines.push(pick([
        "بیشتر از چیزی که اومده خرج شده؛ ماه بعد بهتره قبل از خریدِ ناگهانی یک نفس عمیق بکشی.",
        "نسبت خرج به درآمد بالاست. یعنی دخل هنوز حرف اول را نمی‌زند."
      ]));
    } else if (ratio > 0.85) {
      lines.push("بخش زیادی از درآمدت صرف هزینه‌ها شده؛ فضای پس‌انداز کمی تنگ شده.");
    } else if (ratio < 0.55) {
      lines.push(pick([
        "آفرین — بخش خوبی از درآمدت خرج نشده. این همون جاییه که پس‌انداز شکل می‌گیره.",
        "مخارج نسبت به درآمدت کنترل‌شده‌ست؛ دستت درد نکنه!"
      ]));
    }
  }

  // مقایسه با ماه قبل
  if (expCh !== null) {
    const abs = Math.abs(Math.round(expCh));
    if (expCh > 15) {
      lines.push(pick([
        `مخارج نسبت به ماه قبل حدود ${abs}٪ بیشتر شده؛ انگار این ماه فروشگاه‌ها تخفیف ویژه فقط برای تو داشتن.`,
        `خرج‌ها حدود ${abs}٪ از ماه قبل بالاتر رفته. بد نیست بدونی پول کجا پریده.`
      ]));
    } else if (expCh < -15) {
      lines.push(pick([
        `خبر شیرین: مخارج حدود ${abs}٪ کمتر از ماه قبله. داری رو فرم می‌ای!`,
        `حدود ${abs}٪ کمتر خرج کردی نسبت به ماه قبل. این روند رو نگه دار.`
      ]));
    }
  }
  if (incCh !== null) {
    const abs = Math.abs(Math.round(incCh));
    if (incCh > 15) lines.push(`درآمدت هم حدود ${abs}٪ نسبت به ماه قبل رشد داشته.`);
    else if (incCh < -15) lines.push(`درآمد نسبت به ماه قبل حدود ${abs}٪ کمتر شده؛ اگر موقتی نیست، روی منبع درآمد وقت بذار.`);
  }

  // دسته‌ها
  if (top && topShare >= 40) {
    lines.push(pick([
      `قهرمان بی‌رقیب هزینه‌ها «${top.name}» بوده با حدود ${topShare}٪ از کل مخارج (${fmtAiToman(top.amount)}). اینجا باید ذره‌بین بذاری.`,
      `تقریباً ${topShare}٪ خرج‌ها رفته سمت «${top.name}». اگه قراره جایی کم کنی، از همین‌جا شروع کن.`
    ]));
  } else if (top) {
    let catLine = `بزرگ‌ترین هزینه مربوط به «${top.name}» با حدود ${fmtAiToman(top.amount)} بوده`;
    if (top2) catLine += ` و بعدش «${top2.name}»`;
    catLine += ".";
    lines.push(catLine);
  }

  // پیشنهاد عملی
  if (bal < 0) {
    if (top) {
      const cut = Math.max(50000, Math.round(Math.min(top.amount * 0.12, Math.abs(bal)) / 10000) * 10000);
      lines.push(`پیشنهاد خودمونی: ماه بعد از «${top.name}» حدود ${fmtAiToman(cut)} کم کن؛ هم تراز بهتر می‌شه، هم عذاب وجدان کمتر.`);
    } else {
      lines.push("پیشنهاد: برای هزینه‌های غیراضطراری یک سقف هفتگی بذار و بهش پایبند بمون.");
    }
  } else if (bal > 0) {
    const save = Math.max(50000, Math.round(bal * 0.25 / 10000) * 10000);
    lines.push(pick([
      `پیشنهاد: از این مانده حدود ${fmtAiToman(save)} را «لمس‌نکردنی» کنار بذار — قبل از اینکه وسوسه بشه بره.`,
      `ایده خوب: ${fmtAiToman(save)} از مانده را به پس‌انداز یا پرداخت بدهی اختصاص بده، نه خرید هیجانی.`
    ]));
  } else {
    lines.push("پیشنهاد: ماه بعد یک هدف کوچک عددی برای پس‌انداز تعیین کن تا از حالت سر‌به‌سر بیای بیرون.");
  }

  // جمله پایانی طنز
  lines.push(pick([
    "یادت باشه: پول مثل جوک می‌مونه؛ اگه نتونی نگهش داری، زود تموم می‌شه.",
    "جمع‌بندی با لبخند: دخل را جدی بگیر، خرج را هوشمند، و رسیدها را فراموش نکن.",
    "و حرف آخر: ثبت کردن تراکنش‌ها نصف راه کنترله؛ نصف دیگه‌ش نه گفتن به خریدهای «فقط این یکی» است.",
    "اگر این ماه سخت گذشت، ماه بعد با یک سقف مشخص برای تفریح و خوراک بیرون معمولاً آرام‌تر می‌شه."
  ]));

  return lines.join(" ");
}


function fetchWithTimeout(url, options, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  const opts = Object.assign({}, options || {}, { signal: controller.signal });
  return fetch(url, opts).finally(() => clearTimeout(timer));
}

async function analyzeViaLlm7(prompt) {
  const models = ["gpt-oss", "codestral-latest"];
  for (const model of models) {
    try {
      const res = await fetchWithTimeout("https://api.llm7.io/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "You are a witty, friendly Persian financial coach. Reply only in Persian. Be concise, practical, and lightly humorous without being rude." },
            { role: "user", content: prompt }
          ],
          max_tokens: 400,
          temperature: 0.7
        })
      }, 6000);
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const text = data && data.choices && data.choices[0] && data.choices[0].message
        ? String(data.choices[0].message.content || "").trim()
        : "";
      if (text) return { summary: text, model, provider: "llm7" };
    } catch (_) {}
  }
  return null;
}

async function analyzeViaWorker(thisMonth, lastMonth) {
  if (!CONFIG.WORKER_URL || CONFIG.WORKER_URL.includes("YOUR-SUBDOMAIN")) return null;
  try {
    const res = await fetchWithTimeout(`${CONFIG.WORKER_URL}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ thisMonth, lastMonth })
    }, 8000);
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.summary) {
      return { summary: String(data.summary).trim(), provider: data.provider || "worker" };
    }
  } catch (_) {}
  return null;
}

function setupAiAnalyzeButton(btnId, resultId) {
  const btn = document.getElementById(btnId);
  const resultBox = document.getElementById(resultId);
  if (!btn || !resultBox) return;
  let cooldownUntil = 0;
  let running = false;

  async function runAnalyze() {
    if (running) return;
    const now = Date.now();
    if (now < cooldownUntil) {
      const sec = Math.ceil((cooldownUntil - now) / 1000);
      resultBox.style.display = "";
      resultBox.innerHTML = `<div class="ai-result-error">لطفاً ${sec} ثانیه صبر کن.</div>`;
      return;
    }
    running = true;
    btn.disabled = true;
    resultBox.style.display = "";
    resultBox.innerHTML = `<div class="ai-result-loading"><span class="ai-spin"></span>در حال تحلیل این ماه...</div>`;

    // اطمینان از دیده شدن نتیجه
    try {
      resultBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (_) {}

    try {
      const base = (typeof viewedMonth === "object" && viewedMonth && viewedMonth.jy)
        ? viewedMonth
        : todayJalali();
      const lastM = addMonthsJalali(base.jy, base.jm, -1);
      let thisMonth = computeMonthTotals(base.jy, base.jm);
      let lastMonth = computeMonthTotals(lastM.jy, lastM.jm);
      thisMonth = enrichMonthCategories(thisMonth, base.jy, base.jm);
      lastMonth = enrichMonthCategories(lastMonth, lastM.jy, lastM.jm);
      const prompt = buildAnalysisPrompt(thisMonth, lastMonth);

      // اول محلی فوری، بعد اگر LLM جواب داد جایگزین می‌شود
      const localSummary = buildLocalAnalysis(thisMonth, lastMonth);
      resultBox.innerHTML = `<div class="ai-result-text">${localSummary.replace(/\n/g, "<br>")}</div>`;

      let out = null;
      try { out = await analyzeViaLlm7(prompt); } catch (_) {}
      if (!out) {
        try { out = await analyzeViaWorker(thisMonth, lastMonth); } catch (_) {}
      }
      if (out && out.summary) {
        resultBox.innerHTML = `<div class="ai-result-text">${out.summary.replace(/\n/g, "<br>")}</div>`;
      }

      cooldownUntil = Date.now() + 4000;
    } catch (e) {
      resultBox.innerHTML = `<div class="ai-result-error">تحلیل انجام نشد. دوباره امتحان کن.</div>`;
    } finally {
      running = false;
      btn.disabled = false;
      // دکمه را مخفی نکن — همیشه قابل کلیک بماند
      btn.style.display = "";
    }
  }

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    runAnalyze();
  });

  // اکسپوز برای ستاره شناور
  window._runAiAnalyze = runAnalyze;
}
setupAiAnalyzeButton("btnAiAnalyze", "aiAnalysisResult");

// ---------- Sync ----------
function genCode() { return String(Math.floor(100000 + Math.random() * 900000)); }

// Returns true if the code already has data stored on the server (i.e. it's taken).
// If the server can't be reached, we can't be sure — treat as "unknown" (null) so
// the caller can decide not to block the user over a network hiccup.
async function isCodeTaken(code) {
  if (CONFIG.WORKER_URL.includes("YOUR-SUBDOMAIN")) return false;
  try {
    const res = await fetch(`${CONFIG.WORKER_URL}/data?code=${code}`);
    if (res.status === 404) return false;
    if (res.ok) return true;
    return null;
  } catch (e) {
    return null;
  }
}

// Generates a random 6-digit code that isn't already in use on the server.
async function genUniqueCode() {
  const MAX_ATTEMPTS = 8;
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const candidate = genCode();
    const taken = await isCodeTaken(candidate);
    if (taken === false) return candidate; // confirmed free
    if (taken === null) return candidate; // couldn't reach server — don't block the user
    // taken === true → loop and try another code
  }
  // extremely unlikely fallback after MAX_ATTEMPTS collisions
  return genCode();
}

function refreshSyncUI() {
  const dot = document.getElementById("syncDot");
  const label = document.getElementById("syncLabel");
  const codeDisplay = document.getElementById("syncCodeDisplay");
  if (state.syncCode) {
    dot.classList.add("linked");
    label.textContent = "متصل";
    codeDisplay.textContent = toPersianDigits(state.syncCode);
  } else {
    dot.classList.remove("linked");
    label.textContent = "محلی";
    codeDisplay.textContent = "—";
  }
  if (typeof refreshShortcutsSettingsUI === "function") refreshShortcutsSettingsUI();
}

document.getElementById("syncStatusBtn").addEventListener("click", () => switchTab("settings"));

document.getElementById("btnGenerateCode").addEventListener("click", async () => {
  const btn = document.getElementById("btnGenerateCode");
  btn.disabled = true;
  setSyncMsg("در حال ساخت کد...", false);
  state.syncCode = await genUniqueCode();
  saveState({ sync: false });
  refreshSyncUI();
  await pushToServer();
  setSyncMsg("", false);
  btn.disabled = false;
});

document.getElementById("btnCopyCode").addEventListener("click", async () => {
  if (!state.syncCode) return;
  try {
    await navigator.clipboard.writeText(state.syncCode);
    setSyncMsg("کد کپی شد", false);
  } catch (e) { setSyncMsg("کپی نشد، دستی کپی کن", true); }
});

document.getElementById("btnJoinCode").addEventListener("click", async () => {
  const code = normalizeDigits(document.getElementById("joinCodeInput").value.trim());
  if (!/^\d{6}$/.test(code)) { setSyncMsg("کد باید ۶ رقم باشه", true); return; }
  setSyncMsg("در حال اتصال...", false);
  const remote = await pullFromServer(code);
  if (remote) {
    state = { ...remote, syncCode: code };
    saveState({ sync: false });
    refreshSyncUI();
    setSyncMsg("متصل شد و اطلاعات همگام شد", false);
  } else {
    state.syncCode = code;
    saveState({ sync: false });
    refreshSyncUI();
    await pushToServer();
    setSyncMsg("متصل شد", false);
  }
});

document.getElementById("btnSyncNow").addEventListener("click", async () => {
  if (!state.syncCode) { setSyncMsg("اول یک کد بساز یا وارد کن", true); return; }
  setSyncMsg("در حال همگام‌سازی...", false);
  await pushToServer();
  setSyncMsg("همگام‌سازی شد", false);
});

document.getElementById("btnResetData").addEventListener("click", () => {
  if (!confirm("همه درآمدها، مخارج و برچسب‌های این دستگاه حذف بشه؟ این کار برگشت‌ناپذیره.")) return;
  const keepCode = state.syncCode;
  state = { incomes: [], expenses: [], categories: DEFAULT_CATEGORIES.slice(), syncCode: keepCode, profile: { name: null, avatar: null }, updatedAt: Date.now() };
  saveState();
  refreshSyncUI();
});

function setSyncMsg(text, isError) {
  const el = document.getElementById("syncMsg");
  el.textContent = text;
  el.classList.toggle("error", !!isError);
}

let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushToServer, 1200);
}

async function resolveSmsOnServer(payload) {
  if (!state.syncCode || CONFIG.WORKER_URL.includes("YOUR-SUBDOMAIN")) return;
  try {
    const recentResolved = Object.fromEntries(
      Object.entries((state.resolvedSms && typeof state.resolvedSms === "object") ? state.resolvedSms : {})
        .sort((a, b) => ((b[1] && b[1].ts) || 0) - ((a[1] && a[1].ts) || 0))
        .slice(0, 40)
    );
    const bodyStr = JSON.stringify({
      code: state.syncCode,
      ...payload,
      resolvedSms: recentResolved,
      deletedIds: (Array.isArray(state.deletedIds) ? state.deletedIds : []).slice(-40),
      deletedSmsSigs: (Array.isArray(state.deletedSmsSigs) ? state.deletedSmsSigs : []).slice(-40)
    });
    const res = await fetch(`${CONFIG.WORKER_URL}/sms-resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bodyStr,
      keepalive: bodyStr.length < 50000
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json && json.updatedAt && json.updatedAt > (state.updatedAt || 0)) {
        state.updatedAt = json.updatedAt;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
      }
    }
  } catch (_) {}
}

async function pushToServer(opts = {}) {
  if (!state.syncCode || CONFIG.WORKER_URL.includes("YOUR-SUBDOMAIN")) return;
  try {
    const bodyStr = JSON.stringify(state);
    // WHATWG Fetch strictly rejects keepalive:true when body > 64KB (e.g. base64 avatar + history)
    const canKeepalive = !!opts.keepalive && bodyStr.length < 50000;
    const res = await fetch(`${CONFIG.WORKER_URL}/data?code=${state.syncCode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bodyStr,
      keepalive: canKeepalive
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json && json.updatedAt) {
        state.updatedAt = Math.max(state.updatedAt || 0, json.updatedAt);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
      }
      if (json && json.merged) {
        await pullIfNewer(true);
      }
    }
  } catch (e) { setSyncMsg("همگام‌سازی ناموفق بود، دوباره امتحان کن", true); }
}

async function pullFromServer(code) {
  if (CONFIG.WORKER_URL.includes("YOUR-SUBDOMAIN")) return null;
  try {
    const res = await fetch(`${CONFIG.WORKER_URL}/data?code=${code}&_t=${Date.now()}`, {
      cache: "no-store"
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("bad status");
    return await res.json();
  } catch (e) {
    setSyncMsg("اتصال به سرور برقرار نشد", true);
    return null;
  }
}

function mergeLocalResolvedMaps(localMap, remoteMap) {
  const out = {};
  for (const src of [remoteMap, localMap]) {
    if (!src || typeof src !== "object") continue;
    for (const [id, info] of Object.entries(src)) {
      if (!info || typeof info !== "object") continue;
      if (!out[id] || ((info.ts || 0) >= (out[id].ts || 0))) {
        out[id] = info;
      }
    }
  }
  const entries = Object.entries(out);
  if (entries.length > 120) {
    entries.sort((a, b) => ((b[1] && b[1].ts) || 0) - ((a[1] && a[1].ts) || 0));
    return Object.fromEntries(entries.slice(0, 120));
  }
  return out;
}

let _lastPullTs = 0;
let _pullInFlight = false;
async function pullIfNewer(force = false) {
  if (!state.syncCode || _pullInFlight) return;
  const now = Date.now();
  if (!force && now - _lastPullTs < 4000) return;
  _pullInFlight = true;
  _lastPullTs = now;
  try {
    const prevCount = (state.expenses || []).length + (state.incomes || []).length;
    const remote = await pullFromServer(state.syncCode);
    if (remote && (force || (remote.updatedAt || 0) > (state.updatedAt || 0))) {
      const localDelIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
      const localDelSigs = Array.isArray(state.deletedSmsSigs) ? state.deletedSmsSigs : [];
      const localResolved = (state.resolvedSms && typeof state.resolvedSms === "object") ? state.resolvedSms : {};
      const delIds = new Set([...localDelIds, ...(Array.isArray(remote.deletedIds) ? remote.deletedIds : [])]);
      const delSigs = new Set([...localDelSigs, ...(Array.isArray(remote.deletedSmsSigs) ? remote.deletedSmsSigs : [])]);
      const mergedResolved = mergeLocalResolvedMaps(localResolved, remote.resolvedSms);

      let modifiedRemote = false;
      const cleanList = (arr, isIncome) => {
        const src = Array.isArray(arr) ? arr : [];
        const out = [];
        for (const x of src) {
          if (!x) continue;
          if (delIds.has(x.id) || (x.smsSig && delSigs.has(x.smsSig))) {
            modifiedRemote = true;
            continue;
          }
          const resInfo = mergedResolved[x.id];
          if (resInfo) {
            if (x.needsCategory) modifiedRemote = true;
            if (isIncome && resInfo.source && x.source !== resInfo.source) { x.source = resInfo.source; modifiedRemote = true; }
            if (!isIncome && resInfo.category && x.category !== resInfo.category) { x.category = resInfo.category; modifiedRemote = true; }
            if (resInfo.note && x.note !== resInfo.note) { x.note = resInfo.note; modifiedRemote = true; }
            delete x.needsCategory;
          }
          out.push(x);
        }
        return out;
      };

      const filteredExp = cleanList(remote.expenses, false);
      const filteredInc = cleanList(remote.incomes, true);

      state = {
        ...remote,
        expenses: filteredExp,
        incomes: filteredInc,
        deletedIds: [...delIds].slice(-100),
        deletedSmsSigs: [...delSigs].slice(-80),
        resolvedSms: mergedResolved,
        syncCode: state.syncCode
      };
      saveState({ sync: modifiedRemote, immediate: modifiedRemote, preserveUpdatedAt: !modifiedRemote });
      const newCount = (state.expenses || []).length + (state.incomes || []).length;
      if (newCount > prevCount && typeof showToast === "function") {
        showToast("تراکنش جدید همگام‌سازی شد");
      }
      if (typeof maybeAutoOpenSmsPopup === "function") {
        maybeAutoOpenSmsPopup();
      }
    }
  } finally {
    _pullInFlight = false;
  }
}

async function initSync() {
  await pullIfNewer(false);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (typeof window._resetSmsDismissOnResume === "function") window._resetSmsDismissOnResume();
    pullIfNewer(false);
  }
});
window.addEventListener("focus", () => pullIfNewer(false));

// ---------- Service worker ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js?v=164", { updateViaCache: "none" }).catch(() => {});
  });
}

// ---------- AI Analysis Button (toggle + scroll collapse, shared by dashboard & analysis cards) ----------
function setupAiCardToggle(btnId, resultId, insightsId) {
  // غیرفعال — تحلیل توسط setupAiAnalyzeButton انجام می‌شود
  // قبلاً دکمه را مخفی می‌کرد و کلیک را بی‌اثر می‌ساخت
}
// setupAiCardToggle disabled


// ---------- AI card scroll collapse (نرم و پیوسته با اسکرول، شبیه هدر) ----------

// ---------- Profile card (avatar + name) ----------
// Stored in state.profile so it travels with the sync code, not just this device.
const LEGACY_PROFILE_NAME_KEY = "dnk_profile_name_v1";
const LEGACY_PROFILE_AVATAR_KEY = "dnk_profile_avatar_v1";

function migrateLegacyProfile() {
  if (!state.profile) state.profile = { name: null, avatar: null };
  let changed = false;
  if (!state.profile.name) {
    const legacyName = localStorage.getItem(LEGACY_PROFILE_NAME_KEY);
    if (legacyName) { state.profile.name = legacyName; changed = true; }
  }
  if (!state.profile.avatar) {
    const legacyAvatar = localStorage.getItem(LEGACY_PROFILE_AVATAR_KEY);
    if (legacyAvatar) { state.profile.avatar = legacyAvatar; changed = true; }
  }
  if (changed) saveState();
  localStorage.removeItem(LEGACY_PROFILE_NAME_KEY);
  localStorage.removeItem(LEGACY_PROFILE_AVATAR_KEY);
}

function getProfileName() {
  if (!state.profile) state.profile = { name: null, avatar: null };
  if (!state.profile.name) {
    state.profile.name = "کاربر" + String(Math.floor(1000 + Math.random() * 9000));
    saveState();
  }
  return state.profile.name;
}
function setProfileName(name) {
  if (!state.profile) state.profile = { name: null, avatar: null };
  state.profile.name = name;
  saveState();
}
function getProfileAvatar() {
  return state.profile ? state.profile.avatar : null;
}
function setProfileAvatar(dataUrl) {
  if (!state.profile) state.profile = { name: null, avatar: null };
  state.profile.avatar = dataUrl || null;
  saveState();
}

function renderProfileCard() {
  const nameEl = document.getElementById("profileNameDisplay");
  const img = document.getElementById("profileAvatarImg");
  const defaultAvatar = document.getElementById("profileAvatarDefault");
  if (!nameEl || !img || !defaultAvatar) return;
  nameEl.textContent = getProfileName();
  const avatar = getProfileAvatar();
  if (avatar) {
    img.src = avatar;
    img.style.display = "";
    defaultAvatar.style.display = "none";
  } else {
    img.style.display = "none";
    defaultAvatar.style.display = "";
  }
  const txEl = document.getElementById("pqsTx");
  const instEl = document.getElementById("pqsInst");
  const todoEl = document.getElementById("pqsTodo");
  if (txEl) txEl.textContent = toPersianDigits((state.incomes?.length || 0) + (state.expenses?.length || 0));
  if (instEl) {
    try {
      const instList = typeof window.getInstallmentsList === "function" ? window.getInstallmentsList() : [];
      instEl.textContent = toPersianDigits(instList.filter((x) => !x.is_paid).length);
    } catch (_) { instEl.textContent = "۰"; }
  }
  if (todoEl) {
    let open = 0;
    (state.todo?.lists || []).forEach((f) => (f.tasks || []).forEach((t) => { if (!t.done) open += 1; }));
    todoEl.textContent = toPersianDigits(open);
  }
  if (typeof updateHeaderMeta === "function") updateHeaderMeta();
}

(function setupBackupExportImport() {
  const expBtn = document.getElementById("btnExportJson");
  const impBtn = document.getElementById("btnImportJson");
  const impInput = document.getElementById("importJsonInput");
  const msg = document.getElementById("backupMsg");
  if (expBtn && !expBtn._bound) {
    expBtn._bound = true;
    expBtn.addEventListener("click", () => {
      try {
        let installmentsRaw = [];
        try { installmentsRaw = JSON.parse(localStorage.getItem("installments_v1") || "[]"); } catch (_) {}
        const payload = {
          app: "dakhl-o-kharj",
          version: 2,
          exportedAt: new Date().toISOString(),
          data: state,
          installments_v1: installmentsRaw
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const today = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `dakhl-o-kharj-backup-${today}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (msg) msg.textContent = "✓ فایل پشتیبان دانلود شد";
      } catch (e) {
        if (msg) msg.textContent = "خطا در تهیه فایل پشتیبان";
      }
    });
  }
  if (impBtn && impInput && !impBtn._bound) {
    impBtn._bound = true;
    impBtn.addEventListener("click", () => impInput.click());
    impInput.addEventListener("change", () => {
      const file = impInput.files && impInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          const d = parsed && parsed.data ? parsed.data : parsed;
          if (!d || (!Array.isArray(d.incomes) && !Array.isArray(d.expenses))) {
            throw new Error("invalid");
          }
          state = {
            ...state,
            incomes: Array.isArray(d.incomes) ? d.incomes : state.incomes,
            expenses: Array.isArray(d.expenses) ? d.expenses : state.expenses,
            categories: Array.isArray(d.categories) && d.categories.length ? d.categories : state.categories,
            budget: d.budget || state.budget,
            todo: d.todo || state.todo,
            profile: d.profile || state.profile,
            updatedAt: Date.now()
          };
          if (Array.isArray(parsed.installments_v1)) {
            localStorage.setItem("installments_v1", JSON.stringify(parsed.installments_v1));
            if (typeof window.refreshInstallments === "function") window.refreshInstallments();
          }
          saveState();
          renderProfileCard();
          if (msg) msg.textContent = "✓ اطلاعات با موفقیت بازیابی شد";
        } catch (_) {
          if (msg) msg.textContent = "فایل پشتیبان معتبر نیست";
        }
      };
      reader.readAsText(file);
      impInput.value = "";
    });
  }
})();

(function setupProfileCard() {
  migrateLegacyProfile();
  const nameEl = document.getElementById("profileNameDisplay");
  const nameInput = document.getElementById("profileNameInput");
  const avatarBadge = document.getElementById("profileAvatarEditBtn");
  const avatarInput = document.getElementById("profileAvatarInput");
  if (!nameEl || !nameInput || !avatarBadge || !avatarInput) return;

  function startEditName() {
    nameInput.value = getProfileName();
    nameEl.style.display = "none";
    nameInput.style.display = "";
    nameInput.focus();
    nameInput.select();
  }
  function commitEditName() {
    const val = nameInput.value.trim();
    if (val) setProfileName(val);
    nameInput.style.display = "none";
    nameEl.style.display = "";
    renderProfileCard();
  }

  nameEl.addEventListener("click", startEditName);
  nameInput.addEventListener("blur", commitEditName);
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); nameInput.blur(); }
  });

  avatarBadge.addEventListener("click", () => avatarInput.click());
  avatarInput.addEventListener("change", () => {
    const file = avatarInput.files && avatarInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Downscale to keep localStorage usage reasonable
        const MAX = 240;
        let { width, height } = img;
        if (width > height && width > MAX) { height = Math.round(height * (MAX / width)); width = MAX; }
        else if (height > MAX) { width = Math.round(width * (MAX / height)); height = MAX; }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        setProfileAvatar(dataUrl);
        renderProfileCard();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    avatarInput.value = "";
  });
})();

// ---------- Header scroll collapse (zero-jump fixed header + hysteresis) ----------
const appScroll = document.getElementById("appScroll");
const appHeader = document.querySelector(".app-header");
var _currentTabId = "dashboard";
var _headerCompact = false;

function setHeaderCompact(compact) {
  const next = !!compact;
  if (!appHeader || next === _headerCompact) return;
  _headerCompact = next;
  appHeader.classList.toggle("is-compact", next);
}

if (appScroll) {
  appScroll.addEventListener("scroll", () => {
    if (_currentTabId !== "dashboard") return;
    const y = appScroll.scrollTop;
    if (!_headerCompact && y > 36) {
      setHeaderCompact(true);
    } else if (_headerCompact && y < 10) {
      setHeaderCompact(false);
    }
  }, { passive: true });
}

// ---------- App Lock ----------
const appLockToggle = document.getElementById("appLockToggle");
const appLockPinInput = document.getElementById("welcomeLockPin");
const appLockSubmit = document.getElementById("welcomeLockSubmit");
const appLockFaceIdBtn = document.getElementById("welcomeLockFaceId");
const appLockMessage = document.getElementById("welcomeLockMessage");
const appLockForm = document.getElementById("welcomeLockForm");

async function sha256Hex(text) {
  if (window.crypto && crypto.subtle) {
    const buf = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  // Fallback FNV-1a mix for non-secure contexts
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ("00000000" + (h >>> 0).toString(16)).slice(-8);
}

const appLockStorage = {
  isEnabled: () => localStorage.getItem("appLockEnabled") === "true",
  setEnabled: (val) => localStorage.setItem("appLockEnabled", val ? "true" : "false"),
  getPin: () => localStorage.getItem("appLockPin") || "1234",
  async setPinSecure(pin) {
    let salt = localStorage.getItem("appLockPinSalt");
    if (!salt) {
      const arr = new Uint8Array(16);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(arr);
      else for (let i = 0; i < 16; i++) arr[i] = Math.floor(Math.random() * 256);
      salt = Array.from(arr).map((b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem("appLockPinSalt", salt);
    }
    const hash = await sha256Hex(`${salt}:${String(pin)}`);
    localStorage.setItem("appLockPinHash", hash);
    localStorage.removeItem("appLockPin");
  },
  async checkPinSecure(pin) {
    const legacy = localStorage.getItem("appLockPin");
    const hash = localStorage.getItem("appLockPinHash");
    const salt = localStorage.getItem("appLockPinSalt");
    if (hash && salt) {
      const candidate = await sha256Hex(`${salt}:${String(pin)}`);
      return candidate === hash;
    }
    const expected = legacy || "1234";
    if (String(pin) === expected) {
      // Transparently migrate legacy plaintext PIN to salted hash
      await this.setPinSecure(expected);
      return true;
    }
    return false;
  },
  isPinSet: () => localStorage.getItem("appLockPinSet") === "true" || !!localStorage.getItem("appLockPinHash"),
  setPinSet: (val) => localStorage.setItem("appLockPinSet", val ? "true" : "false"),
  isUnlocked: () => sessionStorage.getItem("appUnlocked") === "true",
  setUnlocked: (val) => sessionStorage.setItem("appUnlocked", val ? "true" : "false"),
  isFaceIdEnabled: () => localStorage.getItem("appLockFaceIdEnabled") === "true",
  setFaceIdEnabled: (val) => localStorage.setItem("appLockFaceIdEnabled", val ? "true" : "false"),
  getFaceIdCredId: () => localStorage.getItem("appLockFaceIdCredId"),
  setFaceIdCredId: (id) => {
    if (id) localStorage.setItem("appLockFaceIdCredId", id);
    else localStorage.removeItem("appLockFaceIdCredId");
  }
};

// ---------- WebAuthn helpers (local device Face ID / Touch ID gate) ----------
// Note: there's no backend verifying these assertions — the credential is only
// used to ask the OS to perform a real biometric check before unlocking the app.
function abToB64(buf) {
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}
function b64ToAb(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function isPlatformAuthenticatorAvailable() {
  if (typeof PublicKeyCredential === "undefined" || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
    return false;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

// Registers a platform credential (triggers the real Face ID / Touch ID prompt).
async function registerFaceId() {
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: "دخل و خرج" },
        user: { id: userId, name: "user", displayName: "کاربر" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 }
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
        timeout: 60000
      }
    });
    if (!cred) return false;
    appLockStorage.setFaceIdCredId(abToB64(cred.rawId));
    appLockStorage.setFaceIdEnabled(true);
    return true;
  } catch {
    return false;
  }
}

// Asks the OS to verify the user against the stored credential (real Face ID / Touch ID prompt).
// Resolves true only if the biometric check actually succeeds.
async function verifyFaceId() {
  const credIdB64 = appLockStorage.getFaceIdCredId();
  if (!credIdB64) return false;
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ id: b64ToAb(credIdB64), type: "public-key" }],
        userVerification: "required",
        timeout: 60000
      }
    });
    return !!assertion;
  } catch {
    return false; // cancelled, failed, or no matching biometric
  }
}

const unlockAndProceed = () => {
  appLockStorage.setUnlocked(true);
  appLockPinInput.value = "";
  appLockMessage.textContent = "";
  completeWelcomeIntro();
};

let _pinFailedAttempts = 0;
let _pinLockedUntil = 0;

const verifyPin = async (pin) => {
  const now = Date.now();
  if (_pinLockedUntil > now) {
    const secs = Math.ceil((_pinLockedUntil - now) / 1000);
    appLockMessage.textContent = `لطفاً ${toPersianDigits(secs)} ثانیه صبر کنید`;
    return false;
  }
  const ok = await appLockStorage.checkPinSecure(pin);
  if (ok) {
    _pinFailedAttempts = 0;
    _pinLockedUntil = 0;
    unlockAndProceed();
    return true;
  } else {
    _pinFailedAttempts += 1;
    appLockPinInput.value = "";
    if (_pinFailedAttempts >= 5) {
      _pinLockedUntil = Date.now() + 30000;
      _pinFailedAttempts = 0;
      appLockMessage.textContent = "تلاش‌های ناموفق زیاد بود؛ ۳۰ ثانیه صبر کنید";
    } else {
      appLockMessage.textContent = "رمز نادرست است";
    }
    return false;
  }
};

// Shows the right sub-section: first-time setup (no old PIN) vs change (needs old PIN)
function refreshAppLockPasswordAreas() {
  const setupArea = document.getElementById("appLockSetupArea");
  const changeArea = document.getElementById("appLockChangeArea");
  if (appLockStorage.isPinSet()) {
    setupArea.style.display = "none";
    changeArea.style.display = "";
  } else {
    setupArea.style.display = "";
    changeArea.style.display = "none";
  }
}

async function refreshAppLockFaceIdArea() {
  const faceIdArea = document.getElementById("appLockFaceIdSetupArea");
  const faceIdToggle = document.getElementById("appLockFaceIdToggle");
  const available = await isPlatformAuthenticatorAvailable();
  if (available && appLockStorage.isEnabled()) {
    faceIdArea.style.display = "";
    faceIdToggle.checked = appLockStorage.isFaceIdEnabled() && !!appLockStorage.getFaceIdCredId();
  } else {
    faceIdArea.style.display = "none";
  }
}

// App lock toggle
appLockToggle.addEventListener("change", () => {
  appLockStorage.setEnabled(appLockToggle.checked);
  const pwdOptions = document.getElementById("appLockPasswordOptions");
  if (appLockToggle.checked) {
    pwdOptions.style.display = "";
    refreshAppLockPasswordAreas();
    refreshAppLockFaceIdArea();
  } else {
    pwdOptions.style.display = "none";
  }
});

// Load app lock state
appLockToggle.checked = appLockStorage.isEnabled();
if (appLockToggle.checked) {
  document.getElementById("appLockPasswordOptions").style.display = "";
  refreshAppLockPasswordAreas();
  refreshAppLockFaceIdArea();
}

// First-time PIN setup — only asks for the new PIN, no old PIN required
const appLockSetupPin = document.getElementById("appLockSetupPin");
const appLockSetupSubmit = document.getElementById("appLockSetupSubmit");
const appLockSetupMessage = document.getElementById("appLockSetupMessage");

appLockSetupSubmit.addEventListener("click", async () => {
  if (!appLockSetupPin.value || appLockSetupPin.value.length < 4) {
    appLockSetupMessage.textContent = "رمز باید حداقل ۴ رقم باشد";
    return;
  }
  await appLockStorage.setPinSecure(appLockSetupPin.value);
  appLockStorage.setPinSet(true);
  appLockSetupPin.value = "";
  appLockSetupMessage.style.color = "#10B981";
  appLockSetupMessage.textContent = "✓ رمز با امنیت بالا تنظیم شد";
  setTimeout(() => {
    appLockSetupMessage.textContent = "";
    appLockSetupMessage.style.color = "#ef4444";
    refreshAppLockPasswordAreas();
  }, 1200);
});

// Password change — requires the old PIN
const appLockChangePin = document.getElementById("appLockChangePin");
const appLockCurrentPin = document.getElementById("appLockCurrentPin");
const appLockNewPin = document.getElementById("appLockNewPin");
const appLockPinMessage = document.getElementById("appLockPinMessage");

appLockChangePin.addEventListener("click", async () => {
  const validOld = await appLockStorage.checkPinSecure(appLockCurrentPin.value);
  if (!validOld) {
    appLockPinMessage.textContent = "رمز فعلی نادرست است";
    return;
  }
  if (!appLockNewPin.value || appLockNewPin.value.length < 4) {
    appLockPinMessage.textContent = "رمز جدید باید حداقل ۴ رقم باشد";
    return;
  }
  await appLockStorage.setPinSecure(appLockNewPin.value);
  appLockCurrentPin.value = "";
  appLockNewPin.value = "";
  appLockPinMessage.style.color = "#10B981";
  appLockPinMessage.textContent = "✓ رمز با موفقیت تغییر کرد";
  setTimeout(() => {
    appLockPinMessage.textContent = "";
    appLockPinMessage.style.color = "#ef4444";
  }, 2000);
});

// Face ID enrollment toggle
const appLockFaceIdToggle = document.getElementById("appLockFaceIdToggle");
const appLockFaceIdMessage = document.getElementById("appLockFaceIdMessage");

appLockFaceIdToggle.addEventListener("change", async () => {
  if (appLockFaceIdToggle.checked) {
    appLockFaceIdMessage.style.color = "var(--text-mute)";
    appLockFaceIdMessage.textContent = "در حال تایید هویت...";
    const ok = await registerFaceId();
    if (ok) {
      appLockFaceIdMessage.style.color = "#10B981";
      appLockFaceIdMessage.textContent = "✓ فیس‌آی‌دی فعال شد";
    } else {
      appLockFaceIdToggle.checked = false;
      appLockStorage.setFaceIdEnabled(false);
      appLockStorage.setFaceIdCredId(null);
      appLockFaceIdMessage.style.color = "#ef4444";
      appLockFaceIdMessage.textContent = "فعال‌سازی ناموفق بود";
    }
    setTimeout(() => { appLockFaceIdMessage.textContent = ""; }, 2000);
  } else {
    appLockStorage.setFaceIdEnabled(false);
    appLockStorage.setFaceIdCredId(null);
    appLockFaceIdMessage.textContent = "";
  }
});

// Lock screen listeners
appLockSubmit.addEventListener("click", () => {
  verifyPin(appLockPinInput.value);
});

appLockPinInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") verifyPin(appLockPinInput.value);
});

appLockFaceIdBtn.addEventListener("click", async () => {
  if (!appLockStorage.isFaceIdEnabled() || !appLockStorage.getFaceIdCredId()) {
    appLockMessage.textContent = "فیس‌آی‌دی فعال نیست";
    return;
  }
  appLockMessage.textContent = "";
  const verified = await verifyFaceId();
  if (verified) {
    unlockAndProceed();
  } else {
    appLockMessage.textContent = "تایید فیس‌آی‌دی ناموفق بود، رمز را وارد کنید";
    appLockPinInput.focus();
  }
});

// ---------- Init ----------
renderAll();
refreshSyncUI();
initSync();

// ---------- پارسر هوشمند پیامک بانک‌های ایران + صندوق دسته‌بندی سریع ----------
function normalizeFaText(str) {
  return String(str || "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[−–—]/g, "-")
    .replace(/\u200c/g, " ")
    .replace(/\r/g, "");
}

function parseIranianBankSmsClient(rawText) {
  const norm = normalizeFaText(rawText).trim();
  if (!norm) return { ok: false, reason: "empty" };
  const hasBalance = /(?:مانده|موجودی|بالانس)/.test(norm);
  const isOtp = /(?:رمز\s*پویا|رمز\s*دوم|رمز\s*یکبار|کد\s*تایید|کد\s*تأیید|کد\s*ورود|کد\s*فعالسازی|محرمانه|\botp\b|verification\s*code)/i.test(norm);
  if (isOtp && !hasBalance) return { ok: false, reason: "otp" };

  const isToman = /(?:تومان|تومن)/.test(norm);
  const divisor = isToman ? 1 : 10;
  const parseNum = (s) => {
    const n = Number(normalizeFaText(s).replace(/[^\d]/g, ""));
    return Number.isFinite(n) && n > 0 && n < 1e13 ? Math.round(n) : 0;
  };

  const stripped = norm
    .replace(/(?:مانده|موجودی|بالانس)\s*(?:فعلی|جدید|حساب|کل)?\s*[:：]?\s*[+-]?\s*[\d,٬،.]+\s*[+-]?\s*(?:ریال|تومان|تومن)?/g, "")
    .replace(/(?:شماره\s*کارت|شماره\s*حساب|حساب|کارت|شبا|پیگیری|مرجع|شناسه)\s*[:：]?\s*[\d*xX-]+/g, "")
    .replace(/\b\d{4}\s*-\s*\d{1,2}:\d{2}\b/g, "")
    .replace(/\b\d{2,4}[\/-]\d{1,2}[\/-]\d{1,2}\b/g, "")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, "");

  let rawNum = 0;
  let explicitSign = "";
  let opLabel = "";

  const skipLabels = /^(?:حساب|کارت|مانده|موجودی|بالانس|تاریخ|ساعت|زمان|پیگیری|مرجع|شماره|کد|بانک)$/;
  for (const line of stripped.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^([^:：\d]{2,36}?)\s*[:：]\s*([+-])?\s*([0-9][0-9,٬،.]*)\s*([+-])?/);
    if (!m) continue;
    const lbl = m[1].trim();
    if (skipLabels.test(lbl)) continue;
    const n = parseNum(m[3]);
    if (n >= 100) {
      rawNum = n;
      explicitSign = m[2] || m[4] || "";
      if (lbl !== "مبلغ") opLabel = lbl;
      break;
    }
  }
  if (!rawNum) {
    const m =
      stripped.match(/([+-])\s*([0-9]{1,3}(?:[,٬،][0-9]{3})+|[0-9]{4,})/) ||
      stripped.match(/([0-9]{1,3}(?:[,٬،][0-9]{3})+|[0-9]{4,})\s*([+-])/);
    if (m) {
      const signFirst = m[1] === "+" || m[1] === "-";
      explicitSign = signFirst ? m[1] : m[2];
      rawNum = parseNum(signFirst ? m[2] : m[1]);
    }
  }
  if (!rawNum) {
    const m = stripped.match(/(مبلغ|خرید(?:\s*اینترنتی)?|برداشت|واریز|انتقال(?:\s*وجه)?|پرداخت|کسر|بدهکار|بستانکار|پایانه\s*فروش)\s*(?:به\s*مبلغ)?\s*[:：]?\s*([0-9][0-9,٬،]*)/);
    if (m) {
      rawNum = parseNum(m[2]);
      if (m[1] !== "مبلغ") opLabel = m[1].trim();
    }
  }
  if (!rawNum) {
    const m =
      stripped.match(/([0-9]{1,3}(?:[,٬،][0-9]{3})+)\s*(?:ریال|تومان|تومن)?/) ||
      stripped.match(/([0-9]{3,})\s*(?:ریال|تومان|تومن)/);
    if (m) rawNum = parseNum(m[1]);
  }
  if (!rawNum) return { ok: false, reason: "no_amount" };

  const amount = Math.round(rawNum / divisor);
  if (!amount || amount <= 0) return { ok: false, reason: "zero_amount" };

  let type = "expense";
  if (explicitSign === "-") type = "expense";
  else if (explicitSign === "+") type = "income";
  else if (/(?:واریز|بستانکار|دریافت\s*وجه|برگشت\s*وجه|سود\s*سپرده|افزایش\s*موجودی|حقوق)/.test(norm)) type = "income";

  if (!opLabel) {
    const kw = norm.match(/(پایانه\s*فروش|خرید\s*اینترنتی|کارت\s*به\s*کارت|پرداخت\s*قبض|خرید\s*شارژ|انتقال\s*وجه|انتقال|برداشت|واریز|خرید|پایا|ساتنا|خودپرداز)/);
    opLabel = kw ? kw[1].trim() : (type === "income" ? "واریز بانکی" : "تراکنش بانکی");
  }

  return { ok: true, type, amount, rawAmount: rawNum, unit: isToman ? "toman" : "rial", note: opLabel.slice(0, 60) };
}

var _smsPopupDismissedSig = null;
var _smsNoteDrafts = _smsNoteDrafts || {};

function getPendingSmsItems() {
  const pendingExp = (state.expenses || []).filter((x) => x && x.needsCategory).map((x) => ({ ...x, __type: "expense" }));
  const pendingInc = (state.incomes || []).filter((x) => x && x.needsCategory).map((x) => ({ ...x, __type: "income" }));
  return [...pendingExp, ...pendingInc].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function openSmsPopup() {
  const ov = document.getElementById("smsInboxOverlay");
  if (!ov) return;
  const pending = getPendingSmsItems();
  if (!pending.length) {
    closeSmsPopup(false);
    return;
  }
  renderSmsInbox();
  try { if (typeof loadCoinAudioBuffer === "function") loadCoinAudioBuffer(); } catch (_) {}
  ov.hidden = false;
  document.body.classList.add("sms-popup-open");
  void ov.offsetHeight;
  ov.classList.add("is-open");
}

function closeSmsPopup(markDismissed = true) {
  const ov = document.getElementById("smsInboxOverlay");
  if (!ov) return;
  if (markDismissed) {
    const pending = getPendingSmsItems();
    _smsPopupDismissedSig = pending.length ? pending.map((x) => x.id).sort().join(",") : null;
  }
  ov.classList.remove("is-open");
  document.body.classList.remove("sms-popup-open");
  clearTimeout(ov._hideT);
  ov._hideT = setTimeout(() => {
    if (!ov.classList.contains("is-open")) ov.hidden = true;
  }, 260);
  renderSmsReopenBanner(getPendingSmsItems());
}

function maybeAutoOpenSmsPopup() {
  if (!window._welcomeFinished) return;
  const ov = document.getElementById("smsInboxOverlay");
  if (!ov || !ov.hidden) return;
  const installGuide = document.getElementById("installGuide");
  if (installGuide && !installGuide.hidden) return;
  if (document.body.classList.contains("sheet-open")) return;
  const pending = getPendingSmsItems();
  if (!pending.length) return;
  const sig = pending.map((x) => x.id).sort().join(",");
  if (sig === _smsPopupDismissedSig) return;
  openSmsPopup();
}

window._resetSmsDismissOnResume = () => {
  _smsPopupDismissedSig = null;
  setTimeout(() => maybeAutoOpenSmsPopup(), 250);
};

function renderSmsReopenBanner(pending) {
  const box = document.getElementById("smsInboxCard");
  if (!box) return;
  const ov = document.getElementById("smsInboxOverlay");
  const popupVisible = !!(ov && !ov.hidden && ov.classList.contains("is-open"));
  if (!pending.length || popupVisible) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = `
    <button type="button" class="sms-reopen-btn" id="smsReopenPopupBtn">
      <span class="sms-reopen-left">
        <span class="sms-inbox-badge">${toPersianDigits(pending.length)}</span>
        <span>پیامک بانکی منتظر دسته‌بندی</span>
      </span>
      <span class="sms-reopen-cta">مشاهده</span>
    </button>`;
  const btn = document.getElementById("smsReopenPopupBtn");
  if (btn) btn.addEventListener("click", () => {
    _smsPopupDismissedSig = null;
    openSmsPopup();
  });
}

function renderSmsInbox() {
  const pending = getPendingSmsItems();
  const ov = document.getElementById("smsInboxOverlay");
  const listEl = document.getElementById("smsPopupList");
  const countEl = document.getElementById("smsPopupCount");

  if (!pending.length) {
    _smsPopupDismissedSig = null;
    if (listEl) listEl.dataset.renderedIds = "";
    if (ov && !ov.hidden) closeSmsPopup(false);
    renderSmsReopenBanner([]);
    return;
  }

  if (countEl) countEl.textContent = toPersianDigits(pending.length);

  if (listEl) {
    if (!_smsNoteDrafts) _smsNoteDrafts = {};
    const pendingSig = pending.map((x) => x.id).join(",");
    const activeEl = document.activeElement;
    const isTypingInside = !!(activeEl && activeEl.classList && activeEl.classList.contains("sms-note-input") && listEl.contains(activeEl));
    if (isTypingInside && listEl.dataset.renderedIds === pendingSig) {
      renderSmsReopenBanner(pending);
      return;
    }

    const expCats = (state.categories || DEFAULT_CATEGORIES).map((c) => c.name);
    const incSources = ["حقوق", "پاداش", "فروش", "هدیه", "سایر"];

    listEl.dataset.renderedIds = pendingSig;
    listEl.innerHTML = pending.map((item) => {
      const isInc = item.__type === "income";
      const chips = isInc ? incSources : expCats;
      const meta = [item.note || (isInc ? "واریز بانکی" : "تراکنش بانکی"), formatDateFa(item.date)].filter(Boolean).join("، ");
      const draftVal = _smsNoteDrafts[item.id] || "";
      return `
        <div class="sms-inbox-item" data-sms-id="${escapeHtmlSafe(item.id)}" data-sms-type="${item.__type}">
          <div class="sms-inbox-top">
            <div class="sms-inbox-meta">
              <span class="sms-inbox-amt ${isInc ? "is-inc" : ""}">${isInc ? "+" : "−"}${fmtAmount(item.amount)} تومان</span>
              <span class="sms-inbox-note">${escapeHtmlSafe(meta)}</span>
            </div>
            <button type="button" class="sms-inbox-del" data-sms-del="${escapeHtmlSafe(item.id)}" data-sms-type="${item.__type}" aria-label="حذف تراکنش پیامکی">✕</button>
          </div>
          <div class="sms-note-wrap">
            <input type="text" class="sms-note-input" data-sms-note-for="${escapeHtmlSafe(item.id)}" value="${escapeHtmlSafe(draftVal)}" placeholder="توضیحات اختیاری (مثلاً خرید نان، کافه…)" maxlength="120" autocomplete="off" enterkeyhint="done" aria-label="توضیحات تراکنش">
          </div>
          <div class="sms-inbox-chips">
            ${chips.map((cat) => `<button type="button" class="sms-cat-chip" data-sms-pick="${escapeHtmlSafe(cat)}">${escapeHtmlSafe(cat)}</button>`).join("")}
          </div>
        </div>`;
    }).join("");

    listEl.querySelectorAll(".sms-note-input").forEach((inp) => {
      const id = inp.dataset.smsNoteFor;
      inp.addEventListener("input", () => {
        if (!_smsNoteDrafts) _smsNoteDrafts = {};
        _smsNoteDrafts[id] = inp.value;
      });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          inp.blur();
        }
      });
    });

    listEl.querySelectorAll(".sms-cat-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const row = btn.closest(".sms-inbox-item");
        if (!row) return;
        const id = row.dataset.smsId;
        const type = row.dataset.smsType;
        const picked = btn.dataset.smsPick;
        const list = type === "income" ? state.incomes : state.expenses;
        const target = list.find((x) => x.id === id);
        if (!target) return;
        const amt = target.amount;
        const noteInp = row.querySelector(".sms-note-input");
        const customNote = ((noteInp ? noteInp.value : (_smsNoteDrafts && _smsNoteDrafts[id])) || "").trim().slice(0, 120);
        if (noteInp) noteInp.blur();
        if (_smsNoteDrafts) delete _smsNoteDrafts[id];
        if (customNote) target.note = customNote;
        if (type === "income") target.source = picked;
        else target.category = picked;
        delete target.needsCategory;
        if (!state.resolvedSms || typeof state.resolvedSms !== "object") state.resolvedSms = {};
        state.resolvedSms[id] = type === "income"
          ? { source: picked, ...(customNote ? { note: customNote } : {}), ts: Date.now() }
          : { category: picked, ...(customNote ? { note: customNote } : {}), ts: Date.now() };
        if (typeof resolveSmsOnServer === "function") {
          resolveSmsOnServer({
            id,
            type,
            action: "categorize",
            category: picked,
            ...(customNote ? { note: customNote } : {})
          });
        }
        playTransactionFeedback();
        const remainingBeforeSave = getPendingSmsItems().length;
        saveState({ sync: true, immediate: false });
        if (remainingBeforeSave === 0) {
          closeSmsPopup(false);
          if (window.VitalFX) VitalFX.celebrate(type, amt);
        } else if (typeof showToast === "function") {
          showToast(`در دسته‌ی «${picked}» ثبت شد`);
        }
      });
    });

    listEl.querySelectorAll(".sms-inbox-del").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.smsDel;
        const type = btn.dataset.smsType;
        if (_smsNoteDrafts) delete _smsNoteDrafts[id];
        try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
        if (type === "income") deleteIncome(id);
        else deleteExpense(id);
        if (typeof showToast === "function") showToast("تراکنش پیامکی حذف شد");
      });
    });
  }

  renderSmsReopenBanner(pending);
}

(function initSmsPopupBindings() {
  const ov = document.getElementById("smsInboxOverlay");
  const closeBtn = document.getElementById("smsPopupCloseBtn");
  const laterBtn = document.getElementById("smsPopupLaterBtn");
  if (closeBtn) closeBtn.addEventListener("click", () => closeSmsPopup(true));
  if (laterBtn) laterBtn.addEventListener("click", () => closeSmsPopup(true));
  if (ov) {
    ov.addEventListener("click", (e) => {
      if (e.target === ov) closeSmsPopup(true);
    });
  }
  const dismissInstall = document.getElementById("btnDismissInstallGuide");
  if (dismissInstall) {
    dismissInstall.addEventListener("click", () => {
      setTimeout(() => maybeAutoOpenSmsPopup(), 120);
    });
  }
})();

function refreshShortcutsSettingsUI() {
  const warn = document.getElementById("scNoSyncWarn");
  const quickEl = document.getElementById("scQuickUrlDisplay");
  const smsEl = document.getElementById("scSmsUrlDisplay");
  const qSuffix = state.syncCode ? `?code=${state.syncCode}` : "";
  if (quickEl) quickEl.textContent = `${CONFIG.WORKER_URL}/quick-add${qSuffix}`;
  if (smsEl) smsEl.textContent = `${CONFIG.WORKER_URL}/sms-add${qSuffix}`;
  if (warn) warn.hidden = !!state.syncCode;
}

(function initShortcutsSettingsUI() {
  const genBtn = document.getElementById("scQuickGenCodeBtn");
  const msgEl = document.getElementById("scMsg");
  const setScMsg = (t, err) => {
    if (!msgEl) return;
    msgEl.textContent = t;
    msgEl.classList.toggle("error", !!err);
  };

  if (genBtn) {
    genBtn.addEventListener("click", () => {
      const mainGen = document.getElementById("btnGenerateCode");
      if (mainGen) mainGen.click();
    });
  }

  document.querySelectorAll(".sc-copy-btn[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (!target) return;
      const txt = target.textContent.trim();
      if (!txt || txt.includes("ابتدا")) {
        setScMsg("اول کد همگام‌سازی ۶ رقمی بساز", true);
        return;
      }
      try {
        await navigator.clipboard.writeText(txt);
        setScMsg("کپی شد ✓", false);
        try { if (typeof triggerHaptic === "function") triggerHaptic(); } catch (_) {}
      } catch (_) {
        setScMsg("کپی خودکار نشد، دستی انتخاب و کپی کن", true);
      }
    });
  });

  const smsInput = document.getElementById("scSmsTestInput");
  const smsPreview = document.getElementById("scSmsTestPreview");
  const smsAddBtn = document.getElementById("scSmsTestAddBtn");
  let lastParsed = null;

  if (smsInput && smsPreview && smsAddBtn) {
    const updatePreview = () => {
      const raw = smsInput.value.trim();
      if (!raw) {
        smsPreview.hidden = true;
        smsAddBtn.disabled = true;
        lastParsed = null;
        return;
      }
      const res = parseIranianBankSmsClient(raw);
      smsPreview.hidden = false;
      if (res.ok) {
        lastParsed = res;
        const kind = res.type === "income" ? "درآمد" : "خرج";
        const conv = res.unit === "rial" ? ` (تبدیل از ${toPersianDigits(res.rawAmount.toLocaleString("en-US"))} ریال)` : "";
        smsPreview.classList.remove("is-err");
        smsPreview.textContent = `✓ ${kind}: ${fmtAmount(res.amount)} تومان${conv} · ${res.note}`;
        smsAddBtn.disabled = false;
      } else {
        lastParsed = null;
        smsPreview.classList.add("is-err");
        smsPreview.textContent = res.reason === "otp"
          ? "این پیامک رمز پویا / کد تأیید است و نادیده گرفته می‌شود."
          : "مبلغی در این متن شناسایی نشد.";
        smsAddBtn.disabled = true;
      }
    };
    smsInput.addEventListener("input", updatePreview);
    smsAddBtn.addEventListener("click", () => {
      if (!lastParsed) return;
      const _nowD = new Date();
      const todayIso = `${_nowD.getFullYear()}-${String(_nowD.getMonth() + 1).padStart(2, "0")}-${String(_nowD.getDate()).padStart(2, "0")}`;
      const id = "sms_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (lastParsed.type === "income") {
        state.incomes.push({
          id,
          amount: lastParsed.amount,
          source: "سایر",
          note: lastParsed.note,
          date: todayIso,
          createdAt: Date.now(),
          fromSms: true,
          needsCategory: true
        });
      } else {
        state.expenses.push({
          id,
          amount: lastParsed.amount,
          category: "سایر",
          note: lastParsed.note,
          date: todayIso,
          createdAt: Date.now(),
          fromSms: true,
          needsCategory: true
        });
      }
      playTransactionFeedback();
      saveState();
      smsInput.value = "";
      updatePreview();
      setScMsg("ثبت شد! در بالای داشبورد می‌تونی گروهش رو با یک لمس انتخاب کنی.", false);
      if (typeof showToast === "function") showToast("تراکنش پیامکی ثبت شد");
    });
  }
  refreshShortcutsSettingsUI();
})();

// Handle app-shortcut & iOS Shortcut deep links (?action=expense|income or ?quick=1&amount=...&category=...&note=...)
(() => {
  const params = new URLSearchParams(window.location.search);
  const action = params.get("action");
  const quick = params.get("quick");
  if (quick === "1" || action === "expense" || action === "income") {
    const rawType = normalizeFaText(params.get("type") || action || "expense").toLowerCase();
    const mode = (rawType === "income" || rawType === "درآمد" || rawType === "واریز") ? "income" : "expense";
    const amountRaw = normalizeFaText(params.get("amount") || "").replace(/[^\d]/g, "");
    const amount = Number(amountRaw) || 0;
    const cat = normalizeFaText(params.get("category") || params.get("source") || "").trim();
    const note = (params.get("note") || "").trim();
    const autoSave = params.get("autosave") === "1";

    history.replaceState(null, "", window.location.pathname);

    if (autoSave && amount > 0) {
      const _nowD = new Date();
      const todayIso = `${_nowD.getFullYear()}-${String(_nowD.getMonth() + 1).padStart(2, "0")}-${String(_nowD.getDate()).padStart(2, "0")}`;
      const id = "sc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (mode === "income") {
        const src = ["حقوق", "پاداش", "فروش", "هدیه", "سایر"].includes(cat) ? cat : "سایر";
        state.incomes.push({ id, amount, source: src, note, date: todayIso, createdAt: Date.now(), fromShortcut: true });
      } else {
        const matched = (state.categories || []).find((c) => normalizeFaText(c.name) === cat);
        state.expenses.push({ id, amount, category: matched ? matched.name : "سایر", note, date: todayIso, createdAt: Date.now(), fromShortcut: true });
      }
      saveState();
      if (typeof showToast === "function") showToast(`ثبت شد: ${fmtAmount(amount)} تومان`);
    } else {
      setTimeout(() => {
        if (typeof openEntrySheet === "function") openEntrySheet(mode);
        else { switchTab("entry"); setEntryMode(mode); }
        const amtInput = document.getElementById(mode === "income" ? "incomeAmount" : "expenseAmount");
        const noteInput = document.getElementById(mode === "income" ? "incomeNote" : "expenseNote");
        if (amtInput && amount > 0) amtInput.value = amount.toLocaleString("en-US");
        if (noteInput && note) noteInput.value = note;
        if (cat) {
          if (mode === "income") {
            const sel = document.getElementById("incomeSource");
            if (sel && [...sel.options].some((o) => o.value === cat)) sel.value = cat;
          } else {
            const matched = (state.categories || []).find((c) => normalizeFaText(c.name) === cat);
            if (matched) {
              selectedExpenseCategoryName = matched.name;
              renderExpenseCategoryPicker();
            }
          }
        }
      }, 900);
    }
  }
})();

// ==================== Budget Tab ====================


// ---------- Todo ----------

/* ========== تب کارها — پوشه‌ها، موعد، اولویت، ویرایش و برگرداندن ========== */
const PI_COLORS = ["#3B82F6","#F59E0B","#10B981","#06B6D4","#8B5CF6","#EC4899"];
const PI_PRIO_LABELS = { 1: "فوری", 2: "بالا", 3: "عادی", 4: "کم" };
const PI_DAYS = ["یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه","شنبه"];
let _piEditing = null;       // { fid, tid } وقتی در حال ویرایش یک کار هستیم
let _piPendingFolder = null;
let _piPendingPriority = 3;
let _piPendingDue = null;    // "YYYY-MM-DD" یا null
let _piFolderEditing = null; // id پوشه در حال ویرایش، یا null برای پوشه جدید
let _piFolderColor = 0;
let _piToastTimer = null;
let _piUndo = null;

function ensureTodoState() {
  if (!state.todo || typeof state.todo !== "object" || !Array.isArray(state.todo.lists)) {
    state.todo = { lists: [], openId: "all" };
  }
  if (!state.todo.lists.length) {
    state.todo.lists = [
      { id: "f" + Date.now().toString(36) + "a", name: "شخصی", colorIdx: 0, tasks: [] },
      { id: "f" + Date.now().toString(36) + "b", name: "کار", colorIdx: 1, tasks: [] }
    ];
  }
  state.todo.lists.forEach((l, i) => {
    if (!l.id) l.id = "f" + Date.now().toString(36) + i;
    if (!l.name) l.name = "پوشه " + (i + 1);
    if (l.colorIdx == null) l.colorIdx = i % PI_COLORS.length;
    if (!Array.isArray(l.tasks)) l.tasks = [];
    l.tasks.forEach((t, j) => {
      if (!t.id) t.id = "t" + Date.now().toString(36) + i + "_" + j;
      t.done = !!t.done;
      t.priority = Math.min(4, Math.max(1, +t.priority || 3));
      if (!t.due || !/^\d{4}-\d{2}-\d{2}$/.test(t.due)) t.due = null;
      if (!t.createdAt) t.createdAt = Date.now() - (l.tasks.length - j);
    });
  });
  const open = state.todo.openId;
  if (open !== "all" && !state.todo.lists.some((l) => l.id === open)) {
    state.todo.openId = "all";
  }
}

function piEsc(s) {
  return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function piFa(n) { return Number(n).toLocaleString("fa-IR"); }

function piIso(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function piTodayIso() { return piIso(new Date()); }
function piAddDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  return piIso(new Date(y, m - 1, d + n));
}
function piDayDiff(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const now = new Date();
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(y, m - 1, d) - a) / 86400000);
}
function piLongDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const j = toJalaali(y, m, d);
  return PI_DAYS[new Date(y, m - 1, d).getDay()] + "، " + piFa(j.jd) + " " + JALALI_MONTHS[j.jm - 1];
}
// برچسب کوتاه موعد برای ردیف کار
function piDueText(iso) {
  const diff = piDayDiff(iso);
  if (diff === 0) return "امروز";
  if (diff === 1) return "فردا";
  if (diff === 2) return "پس‌فردا";
  if (diff === -1) return "دیروز";
  if (diff < 0) return piFa(-diff) + " روز گذشته";
  const [y, m, d] = iso.split("-").map(Number);
  if (diff < 7) return PI_DAYS[new Date(y, m - 1, d).getDay()];
  const j = toJalaali(y, m, d);
  return piFa(j.jd) + " " + JALALI_MONTHS[j.jm - 1];
}

function piJalaliDate() {
  try { return piLongDate(piTodayIso()); } catch (_) {}
  return new Date().toLocaleDateString("fa-IR");
}

function saveTodoOnly() {
  try {
    state.updatedAt = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (state.syncCode && typeof scheduleSync === "function") scheduleSync();
  } catch (e) {
    console.warn("saveTodoOnly", e);
  }
}

function piFolder(fid) { return state.todo.lists.find((l) => l.id === fid); }
function piColor(folder) { return PI_COLORS[(folder.colorIdx || 0) % PI_COLORS.length]; }

function piTaskRow(folder, t, showFolder) {
  const p = t.priority || 3;
  const meta = [];
  if (t.due) {
    const diff = piDayDiff(t.due);
    const cls = t.done ? "" : diff < 0 ? "is-late" : diff === 0 ? "is-today" : "";
    meta.push(`<span class="tk-due ${cls}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${piDueText(t.due)}</span>`);
  }
  if (p <= 2 && !t.done) meta.push(`<span class="tk-prio p${p}"><i></i>${PI_PRIO_LABELS[p]}</span>`);
  if (showFolder) meta.push(`<span class="tk-folder-tag" style="--fc:${piColor(folder)}">${piEsc(folder.name)}</span>`);
  return `<div class="tk-task p${p} ${t.done ? "is-done" : ""}" style="--fc:${piColor(folder)}" data-fid="${folder.id}" data-tid="${t.id}">
    <button type="button" class="tk-check p${p}" data-act="check" aria-label="${t.done ? "برگرداندن به انجام‌نشده" : "انجام شد"}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
    </button>
    <button type="button" class="tk-task-body" data-act="edit">
      <span class="tk-task-title">${piEsc(t.title)}</span>
      ${t.note ? `<span class="tk-task-note">${piEsc(t.note)}</span>` : ""}
      ${meta.length ? `<span class="tk-task-meta">${meta.join("")}</span>` : ""}
    </button>
  </div>`;
}

function renderTodo(opts = {}) {
  ensureTodoState();
  const dateEl = document.getElementById("piDate");
  if (dateEl) dateEl.textContent = piJalaliDate();
  const stack = document.getElementById("piStack");
  const chipsEl = document.getElementById("tkFolders");
  if (!stack) return;

  const openId = state.todo.openId;
  const isAll = openId === "all";
  const lists = state.todo.lists;
  const scope = isAll ? lists : lists.filter((l) => l.id === openId);
  const items = [];
  scope.forEach((f) => f.tasks.forEach((t) => items.push({ f, t })));

  // ---- پوشه‌ها (چیپ‌ها)
  if (chipsEl) {
    const allLeft = lists.reduce((s, l) => s + l.tasks.filter((t) => !t.done).length, 0);
    let html = `<button type="button" class="tk-chip ${isAll ? "is-active" : ""}" data-act="folder" data-fid="all" role="tab" aria-selected="${isAll}">
      <span>همه</span>${allLeft ? `<b>${piFa(allLeft)}</b>` : ""}</button>`;
    html += lists.map((l) => {
      const left = l.tasks.filter((t) => !t.done).length;
      const act = l.id === openId;
      return `<button type="button" class="tk-chip ${act ? "is-active" : ""}" data-act="folder" data-fid="${l.id}" style="--fc:${piColor(l)}" role="tab" aria-selected="${act}">
        <i class="tk-chip-dot"></i><span>${piEsc(l.name)}</span>${left ? `<b>${piFa(left)}</b>` : ""}${act ? `<em class="tk-chip-edit" aria-label="ویرایش پوشه"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg></em>` : ""}</button>`;
    }).join("");
    html += `<button type="button" class="tk-chip tk-chip-add" data-act="new-folder" aria-label="پوشه جدید"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>پوشه</button>`;
    chipsEl.innerHTML = html;
    const active = chipsEl.querySelector(".tk-chip.is-active");
    if (active && active.scrollIntoView && opts.scrollChip !== false) {
      try { active.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (_) {}
    }
  }

  // ---- خلاصه و حلقه‌ی پیشرفت
  const open = items.filter((x) => !x.t.done);
  const done = items.filter((x) => x.t.done);
  const late = open.filter((x) => x.t.due && piDayDiff(x.t.due) < 0).length;
  const today = open.filter((x) => x.t.due && piDayDiff(x.t.due) === 0).length;
  const pct = items.length ? Math.round((done.length / items.length) * 100) : 0;
  const ringFg = document.getElementById("tkRingFg");
  const ringText = document.getElementById("tkRingText");
  if (ringFg) {
    const c = 2 * Math.PI * 18;
    ringFg.style.strokeDasharray = c.toFixed(1);
    ringFg.style.strokeDashoffset = (c * (1 - pct / 100)).toFixed(1);
  }
  if (ringText) ringText.textContent = piFa(pct) + "٪";
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = piFa(v); };
  setTxt("tkStatOpen", open.length);
  setTxt("tkStatToday", today);
  setTxt("tkStatLate", late);
  setTxt("tkStatDone", done.length);
  const heroEl = document.querySelector(".tk-hero");
  if (heroEl) heroEl.classList.toggle("has-late", late > 0);
  if (typeof updateTodoNavBadge === "function") updateTodoNavBadge();
  if (typeof renderDashPulse === "function") renderDashPulse();
  const sumEl = document.getElementById("tkSummary");
  if (sumEl) {
    const parts = [];
    if (!items.length) parts.push("هنوز کاری ثبت نشده");
    else if (!open.length) parts.push("همه‌ی کارها انجام شد 🎉");
    else {
      parts.push(late ? `<span class="is-late">${piFa(late)} کار عقب‌افتاده داری</span>` : today ? `${piFa(today)} کار برای امروز مونده` : "همه‌چیز طبق برنامه‌ست");
    }
    sumEl.innerHTML = parts.join(" · ");
  }

  // ---- لیست کارها، گروه‌بندی بر اساس موعد
  const byPrio = (a, b) => (a.t.priority - b.t.priority) || ((a.t.due || "9") < (b.t.due || "9") ? -1 : (a.t.due || "9") > (b.t.due || "9") ? 1 : 0) || (a.t.createdAt - b.t.createdAt);
  const groups = [
    { key: "late", title: "عقب‌افتاده", test: (d) => d !== null && d < 0 },
    { key: "today", title: "امروز", test: (d) => d === 0 },
    { key: "soon", title: "فردا", test: (d) => d === 1 },
    { key: "later", title: "آینده", test: (d) => d !== null && d > 1 },
    { key: "none", title: "بدون موعد", test: (d) => d === null }
  ];
  let html = "";
  if (!items.length) {
    html = `<div class="tk-empty">
      <div class="tk-empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <strong>${isAll ? "لیست کارهات خالیه" : "این پوشه خالیه"}</strong>
      <span>از کادر بالا یه کار سریع اضافه کن،<br>یا با دکمه‌ی + جزئیاتش رو تعیین کن.</span>
    </div>`;
  } else {
    const usedGroups = groups.map((g) => ({ g, rows: open.filter((x) => g.test(x.t.due ? piDayDiff(x.t.due) : null)).sort(byPrio) }))
      .filter((x) => x.rows.length);
    const onlyNone = usedGroups.length === 1 && usedGroups[0].g.key === "none";
    usedGroups.forEach(({ g, rows }) => {
      html += `<section class="tk-group tk-group-${g.key}">`;
      if (!onlyNone) html += `<h3 class="tk-group-title">${g.title}<span>${piFa(rows.length)}</span></h3>`;
      html += `<div class="tk-card">${rows.map((x) => piTaskRow(x.f, x.t, isAll)).join("")}</div></section>`;
    });
    if (!open.length) {
      html += `<div class="tk-empty tk-empty-small"><strong>آفرین! کار باقی‌مانده‌ای نداری.</strong></div>`;
    }
    if (done.length) {
      const showDone = !!state.todo.showDone;
      done.sort((a, b) => (b.t.doneAt || 0) - (a.t.doneAt || 0));
      html += `<section class="tk-group tk-group-done ${showDone ? "is-open" : ""}">
        <div class="tk-done-head">
          <button type="button" class="tk-done-toggle" data-act="toggle-done" aria-expanded="${showDone}">
            <svg class="tk-done-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>انجام‌شده<span class="tk-count">${piFa(done.length)}</span>
          </button>
          <button type="button" class="tk-done-clear" data-act="clear-done">پاک کردن</button>
        </div>
        ${showDone ? `<div class="tk-card">${done.map((x) => piTaskRow(x.f, x.t, isAll)).join("")}</div>` : ""}
      </section>`;
    }
  }
  stack.innerHTML = html;
  if (opts.enterAnimate) {
    stack.classList.remove("tk-enter");
    void stack.offsetWidth;
    stack.classList.add("tk-enter");
  }
}

// ---------- Toast با امکان برگرداندن ----------
function piToast(msg, undoFn) {
  const el = document.getElementById("tkToast");
  if (!el) return;
  document.getElementById("tkToastMsg").textContent = msg;
  const undoBtn = document.getElementById("tkToastUndo");
  undoBtn.hidden = !undoFn;
  _piUndo = undoFn || null;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add("show"));
  clearTimeout(_piToastTimer);
  _piToastTimer = setTimeout(piHideToast, 4500);
}
function piHideToast() {
  const el = document.getElementById("tkToast");
  if (!el) return;
  el.classList.remove("show");
  _piUndo = null;
  setTimeout(() => { if (!el.classList.contains("show")) el.hidden = true; }, 250);
}

// ---------- شیت‌ها ----------
function piShowSheet(sheet) {
  if (window.BottomSheet) {
    window.BottomSheet.open(sheet);
  } else {
    sheet.hidden = false;
    document.body.classList.add("sheet-open");
    requestAnimationFrame(() => sheet.classList.add("show"));
  }
}
function piHideSheet(sheet) {
  if (!sheet || sheet.hidden) return;
  if (window.BottomSheet) {
    window.BottomSheet.close(sheet);
  } else {
    sheet.classList.remove("show");
    document.body.classList.remove("sheet-open");
    setTimeout(() => { sheet.hidden = true; }, 200);
  }
}

function piSyncPrioBtns() {
  document.querySelectorAll("#piPrioBtns .seg-btn").forEach((b) => {
    b.classList.toggle("active", +b.getAttribute("data-p") === _piPendingPriority);
  });
}
function piSyncDueBtns() {
  const diff = _piPendingDue ? piDayDiff(_piPendingDue) : null;
  document.querySelectorAll("#piDueBtns .tk-opt").forEach((b) => {
    const v = b.getAttribute("data-due");
    b.classList.toggle("active", v === "none" ? diff === null : diff === +v);
  });
  const label = document.getElementById("piDueLabel");
  if (label) label.textContent = _piPendingDue ? piLongDate(_piPendingDue) : "بدون موعد";
}
function piSyncFolderBtns() {
  const wrap = document.getElementById("piFolderBtns");
  if (!wrap) return;
  wrap.innerHTML = state.todo.lists.map((l) =>
    `<button type="button" class="tk-opt tk-opt-folder ${l.id === _piPendingFolder ? "active" : ""}" data-fid="${l.id}" style="--fc:${piColor(l)}"><i></i>${piEsc(l.name)}</button>`
  ).join("");
}

function piOpenSheet(folderId, taskId) {
  ensureTodoState();
  const sheet = document.getElementById("piTaskSheet");
  if (!sheet) return;
  const input = document.getElementById("piTaskTitle");
  const note = document.getElementById("piTaskNote");
  const folder = folderId && folderId !== "all" ? piFolder(folderId) : null;
  const task = folder && taskId ? folder.tasks.find((t) => t.id === taskId) : null;

  _piEditing = task ? { fid: folder.id, tid: task.id } : null;
  _piPendingFolder = (folder || state.todo.lists[0]).id;
  _piPendingPriority = task ? task.priority : 3;
  _piPendingDue = task ? task.due : null;
  if (input) input.value = task ? task.title : "";
  if (note) note.value = task ? (task.note || "") : "";
  document.getElementById("piSheetTitle").textContent = task ? "ویرایش کار" : "کار جدید";
  document.getElementById("piTaskSave").textContent = task ? "ذخیره" : "افزودن";
  document.getElementById("piTaskDelete").hidden = !task;
  piSyncPrioBtns();
  piSyncDueBtns();
  piSyncFolderBtns();
  piShowSheet(sheet);
  if (input && !task) setTimeout(() => input.focus(), 80);
}

function piCloseSheet() {
  piHideSheet(document.getElementById("piTaskSheet"));
  _piEditing = null;
}

function piSaveTask(e) {
  if (e) e.preventDefault();
  ensureTodoState();
  const input = document.getElementById("piTaskTitle");
  const title = (input && input.value || "").trim();
  if (!title) {
    if (input) { input.focus(); input.classList.add("error"); setTimeout(() => input.classList.remove("error"), 600); }
    return;
  }
  const note = (document.getElementById("piTaskNote").value || "").trim();
  const target = piFolder(_piPendingFolder) || state.todo.lists[0];
  if (!target) return;

  if (_piEditing) {
    const src = piFolder(_piEditing.fid);
    const task = src && src.tasks.find((t) => t.id === _piEditing.tid);
    if (task) {
      Object.assign(task, { title, note, priority: _piPendingPriority, due: _piPendingDue });
      if (src !== target) {
        src.tasks = src.tasks.filter((t) => t !== task);
        target.tasks.push(task);
      }
    }
  } else {
    target.tasks.push({
      id: "t" + Date.now().toString(36),
      title, note,
      done: false,
      priority: _piPendingPriority || 3,
      due: _piPendingDue,
      createdAt: Date.now()
    });
  }
  saveTodoOnly();
  piCloseSheet();
  renderTodo();
}

function piDeleteTask(fid, tid) {
  const folder = piFolder(fid);
  if (!folder) return;
  const idx = folder.tasks.findIndex((t) => t.id === tid);
  if (idx < 0) return;
  const [removed] = folder.tasks.splice(idx, 1);
  saveTodoOnly();
  renderTodo();
  piToast("کار حذف شد", () => {
    const f = piFolder(fid) || state.todo.lists[0];
    if (!f) return;
    f.tasks.splice(Math.min(idx, f.tasks.length), 0, removed);
    saveTodoOnly();
    renderTodo();
  });
}

function piOpenFolderSheet(fid) {
  ensureTodoState();
  const sheet = document.getElementById("piFolderSheet");
  if (!sheet) return;
  const folder = fid ? piFolder(fid) : null;
  _piFolderEditing = folder ? folder.id : null;
  _piFolderColor = folder ? folder.colorIdx % PI_COLORS.length : state.todo.lists.length % PI_COLORS.length;
  const name = document.getElementById("piFolderName");
  name.value = folder ? folder.name : "";
  document.getElementById("piFolderTitle").textContent = folder ? "ویرایش پوشه" : "پوشه جدید";
  const del = document.getElementById("piFolderDelete");
  del.hidden = !folder || state.todo.lists.length < 2;
  piRenderFolderColors();
  piShowSheet(sheet);
  if (!folder) setTimeout(() => name.focus(), 80);
}
function piRenderFolderColors() {
  const wrap = document.getElementById("piFolderColors");
  if (!wrap) return;
  wrap.innerHTML = PI_COLORS.map((c, i) =>
    `<button type="button" class="tk-color ${i === _piFolderColor ? "active" : ""}" data-ci="${i}" style="--fc:${c}" aria-label="رنگ ${piFa(i + 1)}"></button>`
  ).join("");
}
function piSaveFolder(e) {
  if (e) e.preventDefault();
  const input = document.getElementById("piFolderName");
  const name = (input.value || "").trim();
  if (!name) {
    input.focus(); input.classList.add("error"); setTimeout(() => input.classList.remove("error"), 600);
    return;
  }
  if (_piFolderEditing) {
    const f = piFolder(_piFolderEditing);
    if (f) { f.name = name; f.colorIdx = _piFolderColor; }
  } else {
    const id = "f" + Date.now().toString(36);
    state.todo.lists.push({ id, name, colorIdx: _piFolderColor, tasks: [] });
    state.todo.openId = id;
  }
  saveTodoOnly();
  piHideSheet(document.getElementById("piFolderSheet"));
  renderTodo();
}
function piDeleteFolder() {
  const fid = _piFolderEditing;
  const idx = state.todo.lists.findIndex((l) => l.id === fid);
  if (idx < 0 || state.todo.lists.length < 2) return;
  const [removed] = state.todo.lists.splice(idx, 1);
  state.todo.openId = "all";
  saveTodoOnly();
  piHideSheet(document.getElementById("piFolderSheet"));
  renderTodo();
  piToast(`پوشه «${removed.name}» حذف شد`, () => {
    state.todo.lists.splice(Math.min(idx, state.todo.lists.length), 0, removed);
    state.todo.openId = removed.id;
    saveTodoOnly();
    renderTodo();
  });
}

function setupTodoUI() {
  const stack = document.getElementById("piStack");
  if (!stack) return;
  if (stack._todoBound) return;
  stack._todoBound = true;

  function onAction(e) {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    e.preventDefault();
    const act = btn.getAttribute("data-act");
    ensureTodoState();
    const row = btn.closest(".tk-task");
    const fid = row ? row.getAttribute("data-fid") : btn.getAttribute("data-fid");
    const tid = row ? row.getAttribute("data-tid") : null;

    if (act === "folder") {
      if (fid !== "all" && state.todo.openId === fid) { piOpenFolderSheet(fid); return; }
      state.todo.openId = fid;
      saveTodoOnly();
      renderTodo();
    } else if (act === "new-folder") {
      piOpenFolderSheet(null);
    } else if (act === "check") {
      const folder = piFolder(fid);
      const task = folder && folder.tasks.find((t) => t.id === tid);
      if (!task) return;
      task.done = !task.done;
      task.doneAt = task.done ? Date.now() : null;
      saveTodoOnly();
      row.classList.add(task.done ? "is-checking" : "is-unchecking");
      if (task.done && navigator.vibrate) { try { navigator.vibrate(12); } catch (_) {} }
      setTimeout(() => renderTodo({ scrollChip: false }), 320);
    } else if (act === "edit") {
      piOpenSheet(fid, tid);
    } else if (act === "toggle-done") {
      state.todo.showDone = !state.todo.showDone;
      saveTodoOnly();
      renderTodo({ scrollChip: false });
    } else if (act === "clear-done") {
      const scope = state.todo.openId === "all" ? state.todo.lists : [piFolder(state.todo.openId)].filter(Boolean);
      const backup = scope.map((l) => ({ l, tasks: l.tasks.slice() }));
      let n = 0;
      scope.forEach((l) => { n += l.tasks.filter((t) => t.done).length; l.tasks = l.tasks.filter((t) => !t.done); });
      if (!n) return;
      saveTodoOnly();
      renderTodo({ scrollChip: false });
      piToast(`${piFa(n)} کار انجام‌شده پاک شد`, () => {
        backup.forEach(({ l, tasks }) => { l.tasks = tasks; });
        saveTodoOnly();
        renderTodo();
      });
    }
  }
  stack.addEventListener("click", onAction);
  const chips = document.getElementById("tkFolders");
  if (chips) chips.addEventListener("click", onAction);

  const quick = document.getElementById("tkQuickForm");
  if (quick) {
    quick.addEventListener("submit", (e) => {
      e.preventDefault();
      ensureTodoState();
      const input = document.getElementById("tkQuickInput");
      const title = (input.value || "").trim();
      if (!title) { input.focus(); return; }
      const folder = piFolder(state.todo.openId) || state.todo.lists[0];
      folder.tasks.push({ id: "t" + Date.now().toString(36), title, note: "", done: false, priority: 3, due: null, createdAt: Date.now() });
      input.value = "";
      saveTodoOnly();
      renderTodo({ scrollChip: false });
    });
  }

  const fab = document.getElementById("piFab");
  if (fab && !fab._todoBound) {
    fab._todoBound = true;
    fab.addEventListener("click", (e) => {
      e.preventDefault();
      piOpenSheet(state.todo && state.todo.openId);
    });
  }

  // شیت کار
  const sheet = document.getElementById("piTaskSheet");
  if (sheet) {
    sheet.addEventListener("click", (e) => { if (e.target === sheet) piCloseSheet(); });
    if (window.BottomSheet) window.BottomSheet.enableDrag(sheet, piCloseSheet);
    document.getElementById("piTaskCancel").addEventListener("click", (e) => { e.preventDefault(); piCloseSheet(); });
    document.getElementById("piTaskSave").addEventListener("click", piSaveTask);
    document.getElementById("piTaskTitle").addEventListener("keydown", (e) => { if (e.key === "Enter") piSaveTask(e); });
    document.getElementById("piTaskNote").addEventListener("keydown", (e) => { if (e.key === "Enter") piSaveTask(e); });
    document.getElementById("piTaskDelete").addEventListener("click", (e) => {
      e.preventDefault();
      const ed = _piEditing;
      piCloseSheet();
      if (ed) piDeleteTask(ed.fid, ed.tid);
    });
    document.getElementById("piPrioBtns").addEventListener("click", (e) => {
      const b = e.target.closest("[data-p]");
      if (!b) return;
      e.preventDefault();
      _piPendingPriority = +b.getAttribute("data-p");
      piSyncPrioBtns();
    });
    document.getElementById("piDueBtns").addEventListener("click", (e) => {
      const b = e.target.closest("[data-due]");
      if (!b) return;
      e.preventDefault();
      const v = b.getAttribute("data-due");
      _piPendingDue = v === "none" ? null : piAddDays(piTodayIso(), +v);
      piSyncDueBtns();
    });
    sheet.querySelectorAll(".tk-due-step").forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault();
      const step = +b.getAttribute("data-step");
      _piPendingDue = piAddDays(_piPendingDue || piTodayIso(), _piPendingDue ? step : Math.max(0, step));
      piSyncDueBtns();
    }));
    document.getElementById("piFolderBtns").addEventListener("click", (e) => {
      const b = e.target.closest("[data-fid]");
      if (!b) return;
      e.preventDefault();
      _piPendingFolder = b.getAttribute("data-fid");
      piSyncFolderBtns();
    });
  }

  // شیت پوشه
  const fSheet = document.getElementById("piFolderSheet");
  if (fSheet) {
    fSheet.addEventListener("click", (e) => { if (e.target === fSheet) piHideSheet(fSheet); });
    if (window.BottomSheet) window.BottomSheet.enableDrag(fSheet, () => piHideSheet(fSheet));
    document.getElementById("piFolderCancel").addEventListener("click", (e) => { e.preventDefault(); piHideSheet(fSheet); });
    document.getElementById("piFolderSave").addEventListener("click", piSaveFolder);
    document.getElementById("piFolderName").addEventListener("keydown", (e) => { if (e.key === "Enter") piSaveFolder(e); });
    document.getElementById("piFolderDelete").addEventListener("click", (e) => { e.preventDefault(); piDeleteFolder(); });
    document.getElementById("piFolderColors").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ci]");
      if (!b) return;
      e.preventDefault();
      _piFolderColor = +b.getAttribute("data-ci");
      piRenderFolderColors();
    });
  }

  const undo = document.getElementById("tkToastUndo");
  if (undo) undo.addEventListener("click", () => {
    const fn = _piUndo;
    piHideToast();
    if (fn) fn();
  });

  renderTodo();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setupTodoUI);
else setupTodoUI();

function renderBudget() {
  if (!document.getElementById("budgetCategoryList")) return;
  if (!state.budget) state.budget = { total: 0, categories: {} };
  const total = state.budget.total || 0;
  const catBudgets = state.budget.categories || {};

  // Calculate spent per category this month
  const inPeriod = (dateStr) => inViewedMonth(dateStr);
  const expenses = state.expenses.filter((x) => inPeriod(x.date));
  const spentByCat = {};
  expenses.forEach((x) => { spentByCat[x.category] = (spentByCat[x.category] || 0) + x.amount; });
  const totalSpent = expenses.reduce((s, x) => s + x.amount, 0);
  const remain = Math.max(total - totalSpent, 0);
  const pct = total > 0 ? Math.min((totalSpent / total) * 100, 100) : 0;

  // Animate numbers
  const spentEl = document.getElementById("budgetTotalSpent");
  const limitEl = document.getElementById("budgetTotalLimit");
  const remainEl = document.getElementById("budgetRemainStat");
  if (spentEl) { spentEl.textContent = "\u06F0"; requestAnimationFrame(() => animateNumber(spentEl, totalSpent, 600)); }
  if (limitEl) { limitEl.textContent = "\u06F0"; requestAnimationFrame(() => animateNumber(limitEl, total, 600)); }
  if (remainEl) { remainEl.textContent = "\u06F0"; requestAnimationFrame(() => animateNumber(remainEl, remain, 600)); }

  // Donut chart
  const CIRCUMFERENCE = 314; // 2 * PI * 50
  const donutFill = document.getElementById("budgetDonutFill");
  if (donutFill) {
    const dashLen = (pct / 100) * CIRCUMFERENCE;
    donutFill.style.strokeDasharray = `${dashLen} ${CIRCUMFERENCE}`;
    // Color: green → orange → red based on pct
    if (pct > 80) donutFill.setAttribute("stroke", "url(#budgetGradDanger)");
    else if (pct > 60) donutFill.setAttribute("stroke", "url(#budgetGradWarn)");
    else donutFill.setAttribute("stroke", "url(#budgetGrad)");
  }

  // Percentage in donut center
  const pctStat = document.getElementById("budgetPercentStat");
  if (pctStat) pctStat.textContent = Math.round(pct) + "%";

  // Category count
  const catCountEl = document.getElementById("budgetCatCount");
  if (catCountEl) catCountEl.textContent = state.categories.length + " دسته";

  // Render category rows with mini donut + gauge slider
  const CAT_CIRC = 126; // 2 * PI * 20
  const listEl = document.getElementById("budgetCategoryList");
  listEl.innerHTML = state.categories.map((c, i) => {
    const budget = catBudgets[c.name] || 0;
    const spent = spentByCat[c.name] || 0;
    const catPct = budget > 0 ? Math.min((spent / budget) * 100, 100) : 0;
    const color = catColor(c.name);
    const dashLen = (catPct / 100) * CAT_CIRC;
    const statusClass = catPct > 80 ? 'cat-danger' : catPct > 60 ? 'cat-warning' : 'cat-ok';
    return `
      <div class="budget-cat-row" data-cat-idx="${i}">
        <div class="budget-cat-top">
          <div class="budget-cat-mini-donut">
            <svg viewBox="0 0 48 48">
              <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(0,0,0,0.06)" stroke-width="5"/>
              <circle cx="24" cy="24" r="20" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${dashLen} ${CAT_CIRC}" transform="rotate(-90 24 24)" style="transition: stroke-dasharray .6s cubic-bezier(.4,0,.2,1)"/>
            </svg>
            <span class="budget-cat-pct ${statusClass}">${Math.round(catPct)}</span>
          </div>
          <div class="budget-cat-info">
            <div class="budget-cat-head">
              <span class="budget-cat-icon" style="background:${color}">${iconSpanHTML(c.icon, "color:#fff;width:14px;height:14px")}</span>
              <span class="budget-cat-name">${c.name}</span>
            </div>
            <div class="budget-cat-amounts">${fmtAmount(spent)}<small> / ${fmtAmount(budget)}</small></div>
          </div>
        </div>
        <div class="budget-cat-slider-row">
          <span class="budget-cat-slider-label">بودجه:</span>
          <input type="range" class="budget-cat-slider" data-cat="${c.name}" min="0" max="100000000" step="100000" value="${budget || 0}" style="--cat-color:${color}">
          <span class="budget-cat-slider-val" id="sliderVal_${i}">${budget ? fmtAmount(budget) : '−'}</span>
        </div>
      </div>`;
  }).join("");
  // Attach slider listeners
  listEl.querySelectorAll('.budget-cat-slider').forEach((slider, idx) => {
    slider.addEventListener('input', () => {
      const catName = slider.dataset.cat;
      const val = parseInt(slider.value) || 0;
      state.budget.categories[catName] = val;
      const valEl = document.getElementById('sliderVal_' + idx);
      if (valEl) valEl.textContent = val > 0 ? fmtAmount(val) : '−';
    });
    slider.addEventListener('change', () => {
      saveState();
      renderBudget();
    });
  });

  // Set total input
  document.getElementById("budgetTotalInput").value = total || "";
}

// Save total budget
document.getElementById("budgetSaveTotalBtn")?.addEventListener("click", () => {
  const val = getAmountValue(document.getElementById("budgetTotalInput"));
  state.budget.total = val || 0;
  saveState();
  renderBudget();
});

// Save category budgets on input change
document.getElementById("budgetCategoryList")?.addEventListener("input", (e) => {
  if (e.target.classList.contains("budget-cat-input")) {
    const cat = e.target.dataset.cat;
    const val = getAmountValue(e.target);
    if (!state.budget.categories) state.budget.categories = {};
    state.budget.categories[cat] = val || 0;
  }
});

// Save on blur
document.getElementById("budgetCategoryList")?.addEventListener("blur", (e) => {
  if (e.target.classList.contains("budget-cat-input")) {
    saveState();
  }
}, true);

// ═══════════════════════════════════════════════════
// ONBOARDING — Apple-style scroll-driven
// ═══════════════════════════════════════════════════
(function initOnboarding() {
  const KEY = "onboarding_done";
  const overlay = document.getElementById("onboarding");
  if (!overlay || localStorage.getItem(KEY)) return;

  overlay.hidden = false;
  const scroll = document.getElementById("onboardingScroll");
  const sections = overlay.querySelectorAll(".ob-section");
  const progressFill = document.getElementById("obProgressFill");
  let currentIdx = 0;
  const total = sections.length;

  // IntersectionObserver for section reveal
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const idx = parseInt(entry.target.dataset.idx);
        currentIdx = idx;
        sections.forEach(s => s.classList.remove("in-view"));
        entry.target.classList.add("in-view");
      }
    });
  }, { threshold: 0.5 });
  sections.forEach(s => {
    observer.observe(s);
    // Add scroll hint to all sections except the last one (CTA)
    const idx = parseInt(s.dataset.idx);
    if (idx < total - 1) {
      const hint = document.createElement("div");
      hint.className = "ob-scroll-cue-bottom";
      hint.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12l7 7 7-7"/></svg>`;
      s.appendChild(hint);
    }
  });
  sections[0].classList.add("in-view");

  // Scroll progress bar
  scroll.addEventListener("scroll", () => {
    const pct = Math.min(100, (scroll.scrollTop / (scroll.scrollHeight - scroll.clientHeight)) * 100);
    if (progressFill) progressFill.style.width = pct + "%";
    // Parallax on orbs
    const sy = scroll.scrollTop;
    overlay.querySelectorAll(".ob-orb").forEach((orb, i) => {
      const speed = 0.15 + i * 0.08;
      orb.style.transform = `translateY(${sy * speed}px)`;
    });
    // Hero text parallax (fade & shift up as you scroll past)
    const heroTitle = overlay.querySelector(".ob-hero-title");
    const heroSub = overlay.querySelector(".ob-hero-sub");
    if (heroTitle) {
      const p = Math.min(1, sy / (window.innerHeight * 0.5));
      heroTitle.style.opacity = 1 - p;
      heroTitle.style.transform = `translateY(${-p * 60}px) scale(${1 - p * 0.1})`;
    }
    if (heroSub) {
      const p = Math.min(1, sy / (window.innerHeight * 0.5));
      heroSub.style.opacity = 1 - p;
      heroSub.style.transform = `translateY(${-p * 40}px)`;
    }
  });

  // Dismiss
  function dismiss() {
    overlay.style.opacity = "0";
    overlay.style.transition = "opacity .5s cubic-bezier(.4,0,.2,1)";
    setTimeout(() => {
      overlay.hidden = true;
      localStorage.setItem(KEY, "1");
      observer.disconnect();
    }, 500);
  }

  const startBtn = document.getElementById("onboardStartBtn");
  if (startBtn) startBtn.addEventListener("click", dismiss);
  const skipBtn = document.getElementById("onboardSkipBtn");
  if (skipBtn) skipBtn.addEventListener("click", dismiss);
})();

// ═══════════════════════════════════════════════════



(function initMeniscusNav() {
  let tries = 0;
  function placeActiveBead() {
    try {
      const activeTab = document.querySelector(".tab.active");
      const tabId = activeTab ? activeTab.id.replace("tab-", "") : "dashboard";
      const ok = moveNavBead(tabId);
      if (typeof updateTodoNavBadge === "function") updateTodoNavBadge();
      return ok;
    } catch (e) {
      console.warn("meniscus", e);
      return false;
    }
  }
  function boot() {
    try { setupMeniscusNavDrag(); } catch (e) {}
    function attempt() {
      tries += 1;
      const ok = placeActiveBead();
      if (!ok && tries < 20) {
        setTimeout(attempt, 50);
      }
    }
    attempt();
    requestAnimationFrame(attempt);
    window.addEventListener("load", () => {
      placeActiveBead();
      if (typeof positionAnalysisSegThumb === "function") positionAnalysisSegThumb();
    }, { once: true });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        placeActiveBead();
      }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.addEventListener("resize", () => {
    placeActiveBead();
  });
})();
