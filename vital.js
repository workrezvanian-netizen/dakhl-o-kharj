/* vital.js — انیمیشن‌ها و جزئیات طراحی جدید (v147)
   فقط ظاهر و حرکت؛ به داده‌ها و منطق برنامه دست نمی‌زند. */
(function () {
  "use strict";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- ورود پلکانی عناصر هر تب ---------- */
  function stagger(tab) {
    if (reduce || !tab) return;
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
    tab._vtT = setTimeout(function () { tab.classList.remove("vt-enter"); }, 1500);
  }

  function watchTabs() {
    var tabs = document.querySelectorAll(".tab");
    var obs = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        var t = m.target;
        if (t.classList.contains("active") && !(m.oldValue || "").split(" ").includes("active")) {
          // یک فریم صبر تا رندر خود تب (count-up و ...) تمام شود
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
  var COLORS = ["#1AA39A", "#F3D77A", "#E0775A", "#5B86F2", "#8ED0C7", "#C9A227"];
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
      '<div class="vt-check' + (isExp ? " is-expense" : "") + '"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
      '<div class="vt-celebrate-t">' + (isExp ? "مخارج ثبت شد" : "درآمد ثبت شد") + (txt ? "<small>" + txt + "</small>" : "") + "</div>";
    var check = el.firstChild;
    for (var i = 0; i < 26; i++) {
      var a = Math.random() * Math.PI * 2, d = 110 + Math.random() * 130;
      var p = document.createElement("i");
      p.className = "vt-conf";
      p.style.setProperty("--c", COLORS[i % COLORS.length]);
      p.style.setProperty("--x", Math.cos(a) * d + "px");
      p.style.setProperty("--y", Math.sin(a) * d - 30 + "px");
      p.style.setProperty("--r", Math.round(Math.random() * 720 - 360) + "deg");
      p.style.setProperty("--d", Math.round(Math.random() * 120) + "ms");
      p.style.cssText += ";left:50%;top:50%";
      // مرکز بر اساس کنترل مرکز صفحه است
      el.appendChild(p);
    }
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1750);
  }
  window.VitalFX = { celebrate: celebrate, stagger: stagger };

  function init() { buildHeroStats(); watchTabs(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
