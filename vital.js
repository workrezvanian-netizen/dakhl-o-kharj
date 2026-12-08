/* vital.js — موتور گرافیک و انیمیشن‌های لمسی (v149)
   فقط ظاهر، نورپردازی و حرکت؛ به داده‌ها و منطق برنامه دست نمی‌زند. */
(function () {
  "use strict";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- نورهای اتمسفریک پس‌زمینه (Ambient Aurora) ---------- */
  function initAmbientOrbs() {
    if (reduce || document.querySelector(".vt-ambient")) return;
    var wrap = document.createElement("div");
    wrap.className = "vt-ambient";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = '<span class="vt-orb vt-orb-1"></span><span class="vt-orb vt-orb-2"></span>';
    document.body.insertBefore(wrap, document.body.firstChild);
  }

  /* ---------- موج لمسی شیشه‌ای ظریف روی دکمه‌های نوار پایین و آنالیز ---------- */
  function initPressRipple() {
    if (reduce) return;
    var SEL = ".dock-add-btn, .header-settings-btn, .dash-pulse-card, .quick-amt-chip, .inst-filter-btn, .dash-recent-all, .ai-card-button, .an-cat, .an-seg-btn, .an-td-jump, .an-today-pill, .an-month-btn";
    document.addEventListener("pointerdown", function (e) {
      if (e.button != null && e.button !== 0) return;
      var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
      if (!el || el.disabled) return;
      var r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) return;
      var size = Math.max(r.width, r.height) * 1.35;
      var wave = document.createElement("span");
      wave.className = "vt-ripple";
      wave.style.width = size + "px";
      wave.style.height = size + "px";
      wave.style.left = (e.clientX - r.left - size / 2) + "px";
      wave.style.top = (e.clientY - r.top - size / 2) + "px";
      el.classList.add("vt-rip-host");
      el.appendChild(wave);
      setTimeout(function () { wave.remove(); }, 540);
    }, { passive: true });
  }

  /* ---------- ورود پلکانی عناصر هر تب ---------- */
  function stagger(tab) {
    if (reduce || !tab || tab.id === "tab-analysis") return;
    var roots = [tab];
    var inner = tab.querySelector(".inst-app, .todo-app");
    if (inner) roots.push(inner);
    roots.forEach(function (root) {
      var i = 0;
      Array.prototype.forEach.call(root.children, function (el) {
        if (el.hidden) return;
        el.style.setProperty("--vi", Math.min(i++, 9));
      });
    });
    var c = 0;
    tab.querySelectorAll(".quick-cat-card, .an-kpi, .entry-row, .row, .week-cal-day").forEach(function (el) {
      el.style.setProperty("--vc", Math.min(c++, 14));
    });
    tab.classList.remove("vt-enter");
    void tab.offsetWidth;
    tab.classList.add("vt-enter");
    clearTimeout(tab._vtT);
    tab._vtT = setTimeout(function () { tab.classList.remove("vt-enter"); }, 1400);
  }

  function watchTabs() {
    var tabs = document.querySelectorAll(".tab");
    var obs = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        var t = m.target;
        if (t.classList.contains("active") && !(m.oldValue || "").split(" ").includes("active")) {
          requestAnimationFrame(function () { stagger(t); });
        }
      });
    });
    tabs.forEach(function (t) { obs.observe(t, { attributes: true, attributeFilter: ["class"], attributeOldValue: true }); });
    var active = document.querySelector(".tab.active");
    if (active) stagger(active);
  }

  /* ---------- چیپ‌های درآمد/مخارج داخل کارت موجودی ---------- */
  function buildHeroStats() {
    var card = document.getElementById("dashBalanceCard");
    var inc = document.getElementById("dashIncomeChip");
    var exp = document.getElementById("dashExpenseChip");
    if (!card || !inc || !exp || card.querySelector(".vt-hero-stats")) return;
    var up = '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>';
    var down = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 9v8H9"/></svg>';
    var wrap = document.createElement("div");
    wrap.className = "vt-hero-stats";
    wrap.innerHTML =
      '<div class="vt-stat"><span class="vt-stat-ico">' + up + '</span><span class="vt-stat-t"><small>درآمد این ماه</small><b id="vtStatInc">۰</b></span></div>' +
      '<div class="vt-stat is-expense"><span class="vt-stat-ico">' + down + '</span><span class="vt-stat-t"><small>مخارج این ماه</small><b id="vtStatExp">۰</b></span></div>';
    card.appendChild(wrap);
    function mirror(src, dstId) {
      var dst = wrap.querySelector("#" + dstId);
      var sync = function () { dst.textContent = src.textContent; };
      sync();
      new MutationObserver(sync).observe(src, { childList: true, characterData: true, subtree: true });
    }
    mirror(inc, "vtStatInc");
    mirror(exp, "vtStatExp");
  }

  /* ---------- جشن موفقیت بعد از ثبت ---------- */
  var COLORS = ["#1AA39A", "#F3D77A", "#E0775A", "#5677B8", "#8ED0C7", "#C9A227", "#34A853"];
  function celebrate(kind, amount) {
    if (reduce) return;
    var old = document.querySelector(".vt-celebrate");
    if (old) old.remove();
    var isExp = kind === "expense";
    var el = document.createElement("div");
    el.className = "vt-celebrate";
    var txt = "";
    try { if (typeof fmtAmount === "function") txt = fmtAmount(amount) + " تومان"; } catch (e) {}
    el.innerHTML =
      '<div class="vt-burst' + (isExp ? " is-expense" : "") + '"></div>' +
      '<div class="vt-check' + (isExp ? " is-expense" : "") + '"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
      '<div class="vt-celebrate-t">' + (isExp ? "مخارج ثبت شد" : "درآمد ثبت شد") + (txt ? "<small>" + txt + "</small>" : "") + "</div>";
    for (var i = 0; i < 32; i++) {
      var a = (Math.PI * 2 * i) / 32 + (Math.random() - 0.5) * 0.25;
      var d = 105 + Math.random() * 145;
      var p = document.createElement("i");
      var shape = i % 3 === 0 ? " is-dot" : (i % 3 === 1 ? " is-pill" : "");
      p.className = "vt-conf" + shape;
      p.style.setProperty("--c", COLORS[i % COLORS.length]);
      p.style.setProperty("--x", (Math.cos(a) * d).toFixed(1) + "px");
      p.style.setProperty("--y", (Math.sin(a) * d - 28).toFixed(1) + "px");
      p.style.setProperty("--r", Math.round(Math.random() * 760 - 380) + "deg");
      p.style.setProperty("--d", Math.round(Math.random() * 110) + "ms");
      el.appendChild(p);
    }
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1800);
  }
  window.VitalFX = { celebrate: celebrate, stagger: stagger };

  function init() {
    initAmbientOrbs();
    buildHeroStats();
    watchTabs();
    initPressRipple();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
