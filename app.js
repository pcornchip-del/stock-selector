const DEFAULT_MANAGERS_ORDER = ["김동호", "이효근", "이창원", "이형빈", "조기준", "신광섭"];

function getActiveManagers() {
  const cfgs = state.payload?.managers_config || [];
  if (cfgs.length) return cfgs.map((m) => m.name);
  return DEFAULT_MANAGERS_ORDER;
}

const STANCE_META = {
  bullish: { label: "강세", cls: "badge-green" },
  cautious_bullish: { label: "신중 강세", cls: "badge-teal" },
  neutral: { label: "중립", cls: "badge-muted" },
  cautious_bearish: { label: "신중 경계", cls: "badge-yellow" },
  bearish: { label: "리스크 경계", cls: "badge-red" },
};

const ACTION_BADGE = {
  buy: { label: "매수", cls: "badge-green" },
  accumulate: { label: "분할매수", cls: "badge-teal" },
  hold: { label: "보유", cls: "badge-blue" },
  watch: { label: "관찰", cls: "badge-muted" },
  take_profit: { label: "익절/축소", cls: "badge-yellow" },
  avoid: { label: "추격금지", cls: "badge-red" },
};

const SIGNAL_BADGE = {
  strong_consensus: { label: "🟢 강한 합의", cls: "badge-green" },
  mixed_take_profit: { label: "🟡 분할/익절", cls: "badge-yellow" },
  conflict: { label: "🔴 의견 충돌", cls: "badge-red" },
  consensus_avoid: { label: "🔴 경계", cls: "badge-red" },
  single_or_watch: { label: "단독/관찰", cls: "badge-muted" },
};

let state = {
  payload: null,
  valueChains: null,
  staticBundle: null,
  isStaticMode: false,
  activeVcSector: "all",
  vcViewMode: "map",
  vcSearch: "",
  vcQuotes: {},
  vcNewsCache: {},
  vcOpenNews: {},
  filterSignal: "multi",
  filterSector: "all",
  search: "",
  selectedStock: null,
  calYear: 2026,
  calMonth: 11, // 0-indexed (11 = December)
  selectedDate: null,
  selectedKind: "daily",
  portfolio: {},
  scorecardMgr: "all",
  leagueTierFilter: "all",
  recVidFilter: "all",
};

/* ---------- Prices, Sparkline & Portfolio Helpers ---------- */
function getPriceInfo(ticker, stockName = "") {
  const prices = state.payload?.prices?.prices || {};
  if (ticker && prices[ticker]) return prices[ticker];
  if (stockName) {
    const found = Object.values(prices).find((p) => p.name === stockName);
    if (found) return found;
  }
  return null;
}

function formatWon(n) {
  if (!n && n !== 0) return "—";
  return `${Math.round(Number(n)).toLocaleString("ko-KR")}원`;
}

function formatPct(pct) {
  if (pct === null || pct === undefined || Number.isNaN(Number(pct))) return "";
  const v = Number(pct);
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(2)}%`;
}

function priceTrendClass(val) {
  const v = Number(val || 0);
  if (v > 0) return "price-up";
  if (v < 0) return "price-down";
  return "price-flat";
}

function renderSparklineSvg(history, width = 58, height = 18) {
  if (!Array.isArray(history) || history.length < 2) return "";
  const pts = history.slice(-5).map((h) => Number(h.close)).filter((v) => v > 0);
  if (pts.length < 2) return "";
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const pad = 2;
  const coords = pts
    .map((v, idx) => {
      const x = pad + (idx / (pts.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const delta = pts[pts.length - 1] - pts[0];
  const color = delta > 0 ? "var(--price-up)" : delta < 0 ? "var(--price-down)" : "var(--muted)";
  return `<svg class="sparkline-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><polyline fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${coords}" /></svg>`;
}

function initPortfolio(serverPortfolio) {
  let localPf = {};
  try {
    localPf = JSON.parse(localStorage.getItem("stock_selector_portfolio_v2") || "{}");
  } catch {
    localPf = {};
  }
  state.portfolio = state.isStaticMode
    ? { ...(serverPortfolio || {}), ...localPf }
    : { ...localPf, ...(serverPortfolio || {}) };
  try {
    localStorage.setItem("stock_selector_portfolio_v2", JSON.stringify(state.portfolio));
  } catch {
    // ignore storage quota errors
  }
  updatePortfolioChipCount();
}

function updatePortfolioChipCount() {
  const chip = document.getElementById("chipMyPortfolio");
  if (!chip) return;
  const cnt = Object.values(state.portfolio || {}).filter(
    (e) => e && (e.status === "holding" || e.status === "watch")
  ).length;
  chip.textContent = cnt > 0 ? `⭐ 내 보유/관심 (${cnt})` : "⭐ 내 보유/관심";
}

async function savePortfolioEntry(stockName, entry) {
  const cleaned = {
    status: entry.status || "none",
    avg_price: Number(entry.avg_price) > 0 ? Number(entry.avg_price) : 0,
    qty: Number(entry.qty) > 0 ? Number(entry.qty) : 0,
    memo: String(entry.memo || "").trim(),
  };

  if (cleaned.status === "none" && !cleaned.memo && !cleaned.avg_price && !cleaned.qty) {
    delete state.portfolio[stockName];
  } else {
    state.portfolio[stockName] = cleaned;
  }

  try {
    localStorage.setItem("stock_selector_portfolio_v2", JSON.stringify(state.portfolio));
  } catch {
    // ignore
  }

  if (!state.isStaticMode) {
    try {
      const res = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stock: stockName, entry: cleaned }),
      });
      const data = await res.json();
      if (data.ok && data.portfolio) {
        state.portfolio = data.portfolio;
      }
    } catch {
      // localStorage already updated
    }
  }

  updatePortfolioChipCount();
  renderStockTable();
  if (state.selectedStock === stockName) {
    selectStock(stockName);
  }
  showToast(`${stockName} 포트폴리오/메모 저장 완료`);
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/* ---------- Theme (Light / Dark) ---------- */
function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", t);
  localStorage.setItem("stock_selector_theme", t);
  document.getElementById("btnThemeLight").classList.toggle("active", t === "light");
  document.getElementById("btnThemeDark").classList.toggle("active", t === "dark");
}

/* ---------- Rich Markdown -> HTML Renderer ---------- */
function renderInlineMd(raw) {
  let s = escapeHtml(raw);
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return s;
}

function renderMarkdown(md) {
  if (!md) return "<p>표시할 브리핑 내용이 없습니다.</p>";
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      out.push("<hr />");
      i++;
      continue;
    }

    if (line.startsWith("### ")) {
      out.push(`<h3>${renderInlineMd(line.slice(4))}</h3>`);
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      out.push(`<h2>${renderInlineMd(line.slice(3))}</h2>`);
      i++;
      continue;
    }
    if (line.startsWith("# ")) {
      out.push(`<h1>${renderInlineMd(line.slice(2))}</h1>`);
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith(">")) {
      const bqLines = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        bqLines.push(renderInlineMd(lines[i].replace(/^>\s?/, "")));
        i++;
      }
      out.push(`<blockquote>${bqLines.join("<br />")}</blockquote>`);
      continue;
    }

    // Markdown Table
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/.test(lines[i + 1])) {
      const parseCells = (row) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => renderInlineMd(c.trim()));

      const headers = parseCells(line);
      i += 2; // skip header and separator
      const bodyRows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        bodyRows.push(parseCells(lines[i]));
        i++;
      }

      const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      out.push(`<div class="md-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${renderInlineMd(lines[i].replace(/^\s*[-*]\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInlineMd(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph
    out.push(`<p>${renderInlineMd(line)}</p>`);
    i++;
  }

  return out.join("\n");
}

/* ---------- Calendar ---------- */
function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatDateStr(y, mZero, d) {
  return `${y}-${pad2(mZero + 1)}-${pad2(d)}`;
}

function renderCalendar() {
  const calIdx = state.payload?.calendar_index || { daily_dates: {}, weekly_sundays: [], weekly_items: [] };
  const dailyMap = calIdx.daily_dates || {};

  document.getElementById("calMonthLabel").textContent = `${state.calYear}년 ${state.calMonth + 1}월`;

  const firstDay = new Date(state.calYear, state.calMonth, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(state.calYear, state.calMonth + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push(`<div class="cal-cell empty"></div>`);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dtStr = formatDateStr(state.calYear, state.calMonth, day);
    const dow = (firstDay + day - 1) % 7;
    const isSunday = dow === 0;
    const mgrs = dailyMap[dtStr];
    const hasDaily = Boolean(mgrs);
    const isSelected = state.selectedKind === "daily" && state.selectedDate === dtStr;

    const cls = [
      "cal-cell",
      isSunday ? "sunday" : "",
      hasDaily ? "has-daily" : "",
      isSelected ? "selected" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const dots = hasDaily ? `<i class="dot dot-daily"></i>` : "";
    const tooltip = hasDaily
      ? `${dtStr} 일간 브리핑 (${mgrs.join(", ")})`
      : `${dtStr} (일간 브리핑)`;

    cells.push(`
      <button class="${cls}" data-date="${dtStr}" title="${escapeHtml(tooltip)}">
        <span>${day}</span>
        <span class="cal-dots">${dots}</span>
      </button>
    `);
  }

  const grid = document.getElementById("calGrid");
  grid.innerHTML = cells.join("");

  grid.querySelectorAll("button[data-date]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectCalendarDate(btn.dataset.date, "daily", true);
    });
  });

  renderWeeklyList();
  renderQuickDates();
}

function renderWeeklyList() {
  const calIdx = state.payload?.calendar_index || { weekly_sundays: [], weekly_items: [] };
  const list = document.getElementById("weeklyBriefingsList");
  if (!list) return;

  const items =
    calIdx.weekly_items && calIdx.weekly_items.length
      ? calIdx.weekly_items
      : [...(calIdx.weekly_sundays || [])].reverse().map((sun) => ({
          sunday_key: sun,
          range: `${sun} 기준`,
          label: `${sun} 주간 통합`,
        }));

  if (!items.length) {
    list.innerHTML = `<div class="muted" style="font-size:12px;padding:4px 2px;">등록된 주간 통합 브리핑이 없습니다.</div>`;
    return;
  }

  list.innerHTML = items
    .map((it) => {
      const isActive = state.selectedKind === "weekly" && state.selectedDate === it.sunday_key;
      return `
        <button class="weekly-briefing-btn ${isActive ? "active" : ""}" data-sunday="${escapeHtml(it.sunday_key)}">
          <span class="weekly-btn-main">
            <strong>${escapeHtml(it.label)}</strong>
            <small>${escapeHtml(it.range || it.sunday_key)}</small>
          </span>
          <span class="badge badge-weekly">주간</span>
        </button>
      `;
    })
    .join("");

  list.querySelectorAll("button[data-sunday]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectCalendarDate(btn.dataset.sunday, "weekly", true);
    });
  });
}

function renderQuickDates() {
  const calIdx = state.payload?.calendar_index || { daily_dates: {} };
  const items = Object.entries(calIdx.daily_dates || {}).map(([dt, mgrs]) => ({
    date: dt,
    kind: "daily",
    label: `${dt} (${mgrs.join("·")})`,
    badge: "일간",
    cls: "badge-green",
  }));

  items.sort((a, b) => b.date.localeCompare(a.date));

  const list = document.getElementById("quickDatesList");
  if (!items.length) {
    list.innerHTML = `<div class="muted" style="font-size:12px;padding:4px 2px;">등록된 일간 브리핑이 없습니다.</div>`;
    return;
  }

  list.innerHTML = items
    .map(
      (it) => `
      <button class="quick-date-btn ${state.selectedKind === "daily" && state.selectedDate === it.date ? "active" : ""}" data-date="${it.date}" data-kind="${it.kind}">
        <span>${escapeHtml(it.label)}</span>
        <span class="badge ${it.cls}">${it.badge}</span>
      </button>
    `
    )
    .join("");

  list.querySelectorAll("button[data-date]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectCalendarDate(btn.dataset.date, btn.dataset.kind, true);
    });
  });
}

async function selectCalendarDate(dtStr, kind, switchToBriefingTab = true) {
  state.selectedDate = dtStr;
  state.selectedKind = kind;
  const [y, m] = dtStr.split("-").map(Number);
  state.calYear = y;
  state.calMonth = m - 1;
  renderCalendar();

  let briefing;
  if (state.isStaticMode && state.staticBundle) {
    const key = `${dtStr}:${kind}`;
    briefing = state.staticBundle.briefings?.[key] || {
      date: dtStr,
      kind,
      found: false,
      filename: "",
      markdown: `# ${dtStr} ${kind === "weekly" ? "주간" : "일간"} 브리핑 없음\n\n해당 날짜에 등록된 브리핑이 없습니다.`,
      market_views: [],
    };
  } else {
    const res = await fetch(`/api/briefing?date=${encodeURIComponent(dtStr)}&kind=${encodeURIComponent(kind)}`);
    briefing = await res.json();
  }
  renderBriefing(briefing);
  renderThermometer(
    briefing.market_views || [],
    state.payload?.managers_config || [],
    kind === "weekly" ? `${dtStr} 주간 최신 기준` : `${dtStr} 일간 기준`
  );

  const calIdx = state.payload?.calendar_index || { daily_dates: {}, weekly_items: [] };
  const mgrs = calIdx.daily_dates?.[dtStr];
  const wkItem = (calIdx.weekly_items || []).find((w) => w.sunday_key === dtStr);
  document.getElementById("calSelDate").textContent =
    kind === "weekly"
      ? wkItem
        ? `${wkItem.label} (${wkItem.range})`
        : `${dtStr} (주간 통합)`
      : `${dtStr} (일간)`;
  document.getElementById("calSelDesc").textContent =
    kind === "weekly"
      ? briefing.found
        ? "해당 주간의 5인 통합 브리핑을 표시 중입니다."
        : "해당 주의 주간 브리핑이 아직 없습니다."
      : mgrs
      ? `참여 매니저: ${mgrs.join(", ")}`
      : "해당 날짜의 일간 브리핑 데이터가 없습니다.";

  if (switchToBriefingTab) {
    switchTab("briefing");
  }
  const mobLabel = document.getElementById("mobileCalLabel");
  if (mobLabel) {
    mobLabel.textContent = `${dtStr.slice(5)} (${kind === "weekly" ? "주간" : "일간"})`;
  }
  closeMobileCalDrawer();
}

function renderBriefing(briefing) {
  const badge = document.getElementById("briefingKindBadge");
  if (briefing.kind === "weekly") {
    badge.textContent = "주간 통합 브리핑";
    badge.className = "badge badge-weekly";
  } else {
    badge.textContent = `일간 브리핑 (${briefing.date || ""})`;
    badge.className = "badge badge-green";
  }
  document.getElementById("briefingMeta").textContent = briefing.filename || "데이터 없음";
  const bodyEl = document.getElementById("briefingBody");
  bodyEl.innerHTML = renderMarkdown(briefing.markdown || "");
  enhanceBriefingStockLinks(bodyEl);
}

function resolveKnownStock(rawText) {
  const cleaned = String(rawText || "").replace(/\(\d{6}\)/g, "").trim();
  if (!cleaned) return null;
  const stocks = state.payload?.aggregated?.stocks || [];
  const found = stocks.find((s) => s.name === cleaned);
  if (found) return { name: found.name, ticker: found.ticker || "", sector: found.sector || "" };
  const prices = state.payload?.prices?.prices || {};
  for (const [ticker, p] of Object.entries(prices)) {
    if (p && p.name === cleaned) {
      return { name: p.name, ticker, sector: "" };
    }
  }
  return null;
}

function enhanceBriefingStockLinks(container) {
  if (!container) return;

  // 1) Markdown tables with a "종목" column (e.g., 당일 핵심 언급 종목)
  container.querySelectorAll("table").forEach((tbl) => {
    const headers = Array.from(tbl.querySelectorAll("thead th")).map((th) => th.textContent.trim());
    const stockColIdx = headers.findIndex((h) => h.includes("종목"));
    const sectorColIdx = headers.findIndex((h) => h.includes("섹터") || h.includes("업종"));
    if (stockColIdx < 0) return;

    tbl.querySelectorAll("tbody tr").forEach((tr) => {
      const tds = tr.querySelectorAll("td");
      const td = tds[stockColIdx];
      if (!td) return;
      const raw = td.textContent.trim();
      if (!raw || raw === "-") return;
      const info = resolveKnownStock(raw);
      const name = info?.name || raw.replace(/\(\d{6}\)/g, "").trim();
      const ticker = info?.ticker || (raw.match(/(\d{6})/) || [])[1] || "";
      const sector = info?.sector || (sectorColIdx >= 0 && tds[sectorColIdx] ? tds[sectorColIdx].textContent.trim() : "");

      td.innerHTML = `<button type="button" class="brief-stock-btn" data-bs-name="${escapeHtml(name)}" data-bs-ticker="${escapeHtml(ticker)}" data-bs-sector="${escapeHtml(sector)}" title="클릭하여 심층 분석 열기">${escapeHtml(raw)} <span class="brief-stock-ico">🔍</span></button>`;
    });
  });

  // 2) Bold stock names elsewhere in briefing (e.g. weekly summary bullets)
  container.querySelectorAll("strong").forEach((el) => {
    if (el.closest("button.brief-stock-btn")) return;
    const raw = el.textContent.trim();
    const info = resolveKnownStock(raw);
    if (!info) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "brief-stock-btn inline";
    btn.dataset.bsName = info.name;
    btn.dataset.bsTicker = info.ticker;
    btn.dataset.bsSector = info.sector;
    btn.title = "클릭하여 심층 분석 열기";
    btn.innerHTML = `${escapeHtml(raw)}<span class="brief-stock-ico">🔍</span>`;
    el.replaceWith(btn);
  });

  container.querySelectorAll("button.brief-stock-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openStockAnalysisModal(btn.dataset.bsName, btn.dataset.bsTicker, btn.dataset.bsSector);
    });
  });
}

/* ---------- Value Chain & Sector Map (009 고잉 스타일 통합) ---------- */
async function loadValueChains() {
  if (state.isStaticMode && state.staticBundle) {
    state.valueChains = state.staticBundle.value_chains;
    renderValueChain();
    return;
  }
  const res = await fetch("/api/value-chains");
  state.valueChains = await res.json();
  renderValueChain();
}

function getVcRoleRank(role) {
  if (role === "leader") return 0;
  if (role === "sub_leader") return 1;
  return 2;
}

function getVcSectorLiveLeaders(sec) {
  const names = [];
  (sec.sub_sectors || []).forEach((sub) => {
    (sub.stocks || []).forEach((st) => {
      if (st.name && !names.includes(st.name)) names.push(st.name);
    });
  });
  const scored = names
    .map((name) => {
      const q = state.vcQuotes[name];
      if (!q || typeof q.leader_score !== "number") return null;
      return { name, score: q.leader_score, ratio: q.ratio, ratio_str: q.ratio_str, tv_eok: q.tv_eok || 0 };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  const rankMap = {};
  const top3 = scored.slice(0, 3);
  top3.forEach((it, idx) => {
    rankMap[it.name] = idx + 1;
  });
  return { rankMap, top3 };
}

function renderVcDiffBanner() {
  const banner = document.getElementById("vcDiffBanner");
  if (!banner) return;
  const diffs = state.valueChains?.diffs || {};
  const newSecs = diffs.new_sectors || [];
  const unreg = diffs.unregistered_stocks || [];

  if (!newSecs.length && !unreg.length) {
    banner.style.display = "none";
    banner.innerHTML = "";
    return;
  }

  const newSecHtml = newSecs.length
    ? `
      <div class="vc-diff-row">
        <span class="vc-diff-label">🆕 신규 섹터 감지 (${newSecs.length})</span>
        <div class="vc-diff-chips">
          ${newSecs
            .map(
              (ns, idx) => `
              <button type="button" class="vc-diff-chip" data-add-new-sector="${idx}" title="${escapeHtml(ns.thesis || "")}">
                <strong>${escapeHtml(ns.sector)}</strong>
                <span class="muted">(${ns.managers.join("·")} · ${ns.stocks.length}종목)</span>
                ${state.isStaticMode ? "" : `<span class="diff-add-tag">＋ 추가</span>`}
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `
    : "";

  const unregHtml = unreg.length
    ? `
      <div class="vc-diff-row">
        <span class="vc-diff-label">💡 미등록 종목 (${unreg.length})</span>
        <div class="vc-diff-chips">
          ${unreg
            .slice(0, 14)
            .map(
              (us, idx) => `
              <button type="button" class="vc-diff-chip" data-quick-add-stock="${idx}" title="${escapeHtml(us.sector_name)} · ${escapeHtml(us.desc || "")}">
                <span>${escapeHtml(us.name)}</span>
                <span class="muted">${escapeHtml(us.sector_name.replace(/^[^\w가-힣]+/, "").slice(0, 10))}</span>
                ${state.isStaticMode ? "" : `<span class="diff-add-tag">＋ 편입</span>`}
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `
    : "";

  banner.style.display = "flex";
  banner.innerHTML = `
    <div class="vc-diff-head">
      <span class="vc-diff-title">🔔 5인 매니저 최신 방송 대비 지도 미반영 항목 감지</span>
      <span class="muted" style="font-size:11.5px;">클릭하면 바로 섹터 지도에 반영할 수 있습니다</span>
    </div>
    ${newSecHtml}
    ${unregHtml}
  `;

  if (!state.isStaticMode) {
    banner.querySelectorAll("[data-add-new-sector]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ns = newSecs[Number(btn.dataset.addNewSector)];
        if (!ns) return;
        const prefill = {
          id: "",
          name: `✨ ${ns.sector}`,
          badge: `${ns.managers.join("·")} 신규 감지`,
          summary: ns.thesis || `${ns.sector} 신규 강세 섹터`,
          keywords: [ns.sector],
          sub_sectors: [
            {
              id: "main",
              name: "핵심 주도군",
              issue: ns.thesis || `${ns.sector} 주요 이슈`,
              news_query: ns.sector,
              stocks: (ns.stocks || []).map((st, i) => ({
                name: st.name,
                role: i === 0 ? "leader" : i === 1 ? "sub_leader" : "related",
                desc: st.desc || "",
              })),
            },
          ],
        };
        openVcEditorModal(prefill, true);
      });
    });

    banner.querySelectorAll("[data-quick-add-stock]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const us = unreg[Number(btn.dataset.quickAddStock)];
        if (us) openVcQuickAddModal(us);
      });
    });
  }
}

function renderValueChain() {
  if (!state.valueChains) return;
  const { legend = [], sectors = [] } = state.valueChains;
  if (!sectors.length) return;

  // 뷰 전환 버튼 상태 동기화
  document.querySelectorAll("#vcViewSwitch .vc-view-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.vcView === state.vcViewMode);
  });

  renderVcDiffBanner();

  const stockLookup = Object.fromEntries(
    (state.payload?.aggregated?.stocks || []).map((s) => [s.name, s])
  );

  // Legend (트리 뷰에서만 의미가 크므로 트리 뷰일 때 표시, 지도 뷰에서는 역할 범례 표시)
  const legendEl = document.getElementById("vcLegend");
  if (state.vcViewMode === "tree") {
    legendEl.innerHTML = legend
      .map(
        (l) => `
        <span class="vc-legend-item">
          <i class="vc-swatch ${escapeHtml(l.tier)}"></i>
          <span>${escapeHtml(l.label)}</span>
        </span>
      `
      )
      .join("");
  } else {
    legendEl.innerHTML = `
      <span class="vc-legend-item"><span class="vc-role-badge leader">👑 대장</span> <span>섹터 대표 대장주</span></span>
      <span class="vc-legend-item"><span class="vc-role-badge sub_leader">🥈 부대장</span> <span>핵심 2등주</span></span>
      <span class="vc-legend-item"><span class="vc-live-rank-badge">🔥당일1등</span> <span>실시간 대장판독</span></span>
    `;
  }

  // 트리 뷰인데 activeVcSector가 "all"이면 첫 섹터로 보정
  if (state.vcViewMode === "tree" && state.activeVcSector === "all") {
    state.activeVcSector = sectors[0].id;
  }

  // Sector pills
  const pillsEl = document.getElementById("vcSectorPills");
  const allPillHtml =
    state.vcViewMode === "map"
      ? `<button class="vc-pill ${state.activeVcSector === "all" ? "active" : ""}" data-vc="all">🗺️ 전체 섹터 (${sectors.length})</button>`
      : "";

  pillsEl.innerHTML =
    allPillHtml +
    sectors
      .map(
        (sec) => `
        <button class="vc-pill ${state.activeVcSector === sec.id ? "active" : ""}" data-vc="${escapeHtml(sec.id)}">
          ${escapeHtml(sec.name)}
        </button>
      `
      )
      .join("");

  pillsEl.querySelectorAll("button[data-vc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeVcSector = btn.dataset.vc;
      renderValueChain();
    });
  });

  if (state.vcViewMode === "map") {
    renderVcMapView(sectors, stockLookup);
  } else {
    renderVcTreeView(sectors, stockLookup);
  }
}

function renderVcMapView(sectors, stockLookup) {
  const summaryBanner = document.getElementById("vcSummaryBanner");
  const canvas = document.getElementById("vcCanvas");
  const q = (state.vcSearch || "").trim().toLowerCase();
  const unregAll = state.valueChains?.diffs?.unregistered_stocks || [];

  const filteredSectors = sectors.filter((sec) => {
    if (state.activeVcSector !== "all" && sec.id !== state.activeVcSector) return false;
    if (!q) return true;
    if ((sec.name || "").toLowerCase().includes(q)) return true;
    if ((sec.summary || "").toLowerCase().includes(q)) return true;
    return (sec.sub_sectors || []).some(
      (sub) =>
        (sub.name || "").toLowerCase().includes(q) ||
        (sub.issue || "").toLowerCase().includes(q) ||
        (sub.stocks || []).some(
          (st) =>
            (st.name || "").toLowerCase().includes(q) ||
            (st.desc || "").toLowerCase().includes(q)
        )
    );
  });

  summaryBanner.style.display = "none";

  if (!filteredSectors.length) {
    canvas.innerHTML = `<div class="muted" style="padding:28px;text-align:center;">검색 조건에 맞는 섹터나 종목이 없습니다.</div>`;
    return;
  }

  const isSingle = filteredSectors.length === 1;
  canvas.innerHTML = `
    <div class="vc-map-grid ${isSingle ? "single-col" : ""}">
      ${filteredSectors
        .map((sec) => {
          const { rankMap, top3 } = getVcSectorLiveLeaders(sec);
          const leaderStripHtml = top3.length
            ? `
              <div class="vc-leader-strip">
                <span class="vc-leader-strip-label">👑 당일 대장판독</span>
                ${top3
                  .map((it, idx) => {
                    const lbl = idx === 0 ? "1등" : idx === 1 ? "2등" : "3등";
                    const cls = it.ratio > 0 ? "up" : it.ratio < 0 ? "down" : "";
                    return `
                      <button type="button" class="vc-leader-mini" data-vc-stock="${escapeHtml(it.name)}" title="거래대금 ${it.tv_eok}억 · 클릭하여 심층 분석">
                        <strong>${lbl}</strong>
                        <span>${escapeHtml(it.name)}</span>
                        <span class="vc-chip-rate ${cls}">${escapeHtml(it.ratio_str)}</span>
                      </button>
                    `;
                  })
                  .join("")}
              </div>
            `
            : "";

          const subs = sec.sub_sectors || [];
          const subHtml = subs
            .map((sub) => {
              const newsKey = `${sec.id}::${sub.id}`;
              const isNewsOpen = Boolean(state.vcOpenNews[newsKey]);
              const cachedNews = state.vcNewsCache[newsKey];
              const sortedStocks = [...(sub.stocks || [])].sort(
                (a, b) => getVcRoleRank(a.role) - getVcRoleRank(b.role)
              );

              const chipsHtml = sortedStocks
                .map((st) => {
                  const role = st.role || "related";
                  const live = stockLookup[st.name];
                  const liveQ = state.vcQuotes[st.name];
                  const pInfo = getPriceInfo(live?.ticker || "", st.name);
                  const liveRank = rankMap[st.name] || 0;

                  const roleBadge =
                    role === "leader"
                      ? `<span class="vc-role-badge leader">👑 대장</span>`
                      : role === "sub_leader"
                      ? `<span class="vc-role-badge sub_leader">🥈 부대장</span>`
                      : "";

                  const liveRankBadge =
                    liveRank === 1 ? `<span class="vc-live-rank-badge">🔥당일1등</span>` : "";

                  let scoreBadge = "";
                  if (live) {
                    const isWarn = live.signal === "conflict" || live.signal === "consensus_avoid" || live.score < 0;
                    const sc = live.score > 0 ? `+${live.score.toFixed(1)}` : live.score.toFixed(1);
                    scoreBadge = `<span class="vc-5m-tag ${isWarn ? "warn" : ""}">${live.mention_count}인 ${sc}</span>`;
                  }

                  let rateHtml = "";
                  if (liveQ) {
                    const cls = liveQ.ratio > 0 ? "up" : liveQ.ratio < 0 ? "down" : "";
                    rateHtml = `<span class="vc-chip-rate ${cls}">${escapeHtml(liveQ.ratio_str)}</span>`;
                  } else if (pInfo && typeof pInfo.change_pct === "number") {
                    const cls = pInfo.change_pct > 0 ? "up" : pInfo.change_pct < 0 ? "down" : "";
                    rateHtml = `<span class="vc-chip-rate ${cls}">${formatPct(pInfo.change_pct)}</span>`;
                  }

                  return `
                    <button type="button" class="vc-stock-chip role-${escapeHtml(role)}" data-vc-stock="${escapeHtml(st.name)}" title="${escapeHtml(st.desc || st.name)} · 클릭하여 종목 심층 분석">
                      ${roleBadge}
                      <span>${escapeHtml(st.name)}</span>
                      ${liveRankBadge}
                      ${rateHtml}
                      ${scoreBadge}
                    </button>
                  `;
                })
                .join("");

              let newsBoxHtml = "";
              if (isNewsOpen) {
                if (cachedNews === "loading") {
                  newsBoxHtml = `<div class="vc-subsector-news-box"><span class="muted" style="font-size:12px;">📰 최신 이슈 뉴스를 불러오는 중...</span></div>`;
                } else if (Array.isArray(cachedNews) && cachedNews.length) {
                  newsBoxHtml = `
                    <div class="vc-subsector-news-box">
                      ${cachedNews
                        .map(
                          (n) => `
                          <a href="${escapeHtml(n.url || "#")}" target="_blank" rel="noopener" class="vc-news-item">
                            <span>• [${escapeHtml(n.stock || "")}] ${escapeHtml(n.title)}</span>
                            <span class="vc-news-meta">${escapeHtml(n.office || "")} ${escapeHtml((n.datetime || "").slice(5, 16))}</span>
                          </a>
                        `
                        )
                        .join("")}
                    </div>
                  `;
                } else {
                  newsBoxHtml = `<div class="vc-subsector-news-box"><span class="muted" style="font-size:12px;">표시할 최신 뉴스가 없습니다.</span></div>`;
                }
              }

              const stockNamesCsv = sortedStocks
                .slice(0, 3)
                .map((s) => s.name)
                .join(",");

              return `
                <div class="vc-subsector-block">
                  <div class="vc-subsector-head">
                    <div class="vc-subsector-title-wrap">
                      <span class="vc-subsector-name">▸ ${escapeHtml(sub.name)}</span>
                      ${sub.issue ? `<span class="vc-subsector-issue">— ${escapeHtml(sub.issue)}</span>` : ""}
                    </div>
                    ${
                      state.isStaticMode
                        ? ""
                        : `<button type="button" class="vc-news-toggle-btn" data-news-key="${escapeHtml(newsKey)}" data-news-query="${escapeHtml(sub.news_query || sub.name)}" data-news-stocks="${escapeHtml(stockNamesCsv)}">
                            📰 이슈 뉴스 ${isNewsOpen ? "▲" : "▾"}
                          </button>`
                    }
                  </div>
                  ${newsBoxHtml}
                  <div class="vc-stock-chips">${chipsHtml}</div>
                </div>
              `;
            })
            .join("");

          const secUnreg = unregAll.filter((u) => u.sector_id === sec.id);
          const unregStripHtml =
            secUnreg.length && !state.isStaticMode
              ? `
                <div class="vc-sector-unreg">
                  <span>💡 미등록 방송 종목:</span>
                  ${secUnreg
                    .slice(0, 6)
                    .map(
                      (u) => `
                      <button type="button" class="vc-diff-chip" data-sector-quick-add="${escapeHtml(u.name)}" data-sector-id="${escapeHtml(sec.id)}" data-stock-desc="${escapeHtml(u.desc || "")}">
                        <span>${escapeHtml(u.name)}</span>
                        <span class="diff-add-tag">＋ 편입</span>
                      </button>
                    `
                    )
                    .join("")}
                </div>
              `
              : "";

          return `
            <article class="vc-sector-card">
              <div class="vc-sector-card-head">
                <div style="flex:1;min-width:0;">
                  <div class="vc-sector-title-row">
                    <h3 class="vc-sector-title">${escapeHtml(sec.name)}</h3>
                    ${sec.badge ? `<span class="badge badge-blue">${escapeHtml(sec.badge)}</span>` : ""}
                  </div>
                  ${sec.summary ? `<div class="vc-sector-summary">${escapeHtml(sec.summary)}</div>` : ""}
                </div>
                <div class="vc-sector-actions">
                  ${
                    state.isStaticMode
                      ? ""
                      : `<button type="button" class="btn btn-secondary btn-sm" data-edit-vc-sector="${escapeHtml(sec.id)}">✏️ 편집</button>`
                  }
                </div>
              </div>
              ${leaderStripHtml}
              <div class="vc-subsector-list">${subHtml || `<div class="muted" style="font-size:12.5px;">세부 종류가 아직 없습니다. [✏️ 편집]을 눌러 추가해 보세요.</div>`}</div>
              ${unregStripHtml}
            </article>
          `;
        })
        .join("")}
    </div>
  `;

  // 이벤트 바인딩: 종목 심층 분석
  canvas.querySelectorAll("[data-vc-stock]").forEach((el) => {
    el.addEventListener("click", () => {
      const name = el.dataset.vcStock;
      const sObj = (state.payload?.aggregated?.stocks || []).find((x) => x.name === name);
      openStockAnalysisModal(name, sObj?.ticker || "", sObj?.sector || "");
    });
  });

  // 이벤트 바인딩: 세부종류 이슈 뉴스 펼치기
  canvas.querySelectorAll("[data-news-key]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const key = btn.dataset.newsKey;
      if (state.vcOpenNews[key]) {
        state.vcOpenNews[key] = false;
        renderValueChain();
        return;
      }
      state.vcOpenNews[key] = true;
      if (!state.vcNewsCache[key]) {
        state.vcNewsCache[key] = "loading";
        renderValueChain();
        try {
          const qParam = encodeURIComponent(btn.dataset.newsQuery || "");
          const stParam = encodeURIComponent(btn.dataset.newsStocks || "");
          const res = await fetch(`/api/vc-news?q=${qParam}&stocks=${stParam}`);
          const data = await res.json();
          state.vcNewsCache[key] = data.items || [];
        } catch {
          state.vcNewsCache[key] = [];
        }
      }
      renderValueChain();
    });
  });

  // 이벤트 바인딩: 섹터 편집
  canvas.querySelectorAll("[data-edit-vc-sector]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sec = sectors.find((s) => s.id === btn.dataset.editVcSector);
      if (sec) openVcEditorModal(sec, false);
    });
  });

  // 이벤트 바인딩: 섹터 카드 하단 미등록 종목 편입
  canvas.querySelectorAll("[data-sector-quick-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openVcQuickAddModal({
        name: btn.dataset.sectorQuickAdd,
        sector_id: btn.dataset.sectorId,
        desc: btn.dataset.stockDesc || "",
      });
    });
  });
}

function renderVcTreeView(sectors, stockLookup) {
  const summaryBanner = document.getElementById("vcSummaryBanner");
  const activeSec = sectors.find((s) => s.id === state.activeVcSector) || sectors[0];
  summaryBanner.style.display = "flex";
  summaryBanner.innerHTML = `
    <div><strong>${escapeHtml(activeSec.name)}</strong> — ${escapeHtml(activeSec.summary || "")}</div>
    <span class="badge badge-blue">${escapeHtml(activeSec.badge || "")}</span>
  `;

  const canvas = document.getElementById("vcCanvas");
  const groups = activeSec.groups || [];
  if (!groups.length) {
    canvas.innerHTML = `
      <div class="muted" style="padding:28px;text-align:center;">
        이 섹터는 <strong>🗺️ 섹터 지도 (세부·대장주)</strong> 뷰 중심으로 구성되어 있습니다.
      </div>
    `;
    return;
  }

  canvas.innerHTML = groups
    .map((g) => {
      const branchesHtml = (g.branches || [])
        .map((br) => {
          const itemsHtml = (br.items || [])
            .map((it) => {
              const live = stockLookup[it.name];
              const pInfo = getPriceInfo(live?.ticker || "", it.name);
              let tagHtml = "";
              if (live) {
                const isWarn = live.signal === "conflict" || live.signal === "consensus_avoid" || live.score < 0;
                const sc = live.score > 0 ? `+${live.score.toFixed(1)}` : live.score.toFixed(1);
                tagHtml = `<span class="vc-5m-tag ${isWarn ? "warn" : ""}">${live.mention_count}인 ${sc}</span>`;
              }
              const priceRowHtml = pInfo
                ? `<div class="vc-price-row"><span>${formatWon(pInfo.price)}</span><span class="${priceTrendClass(
                    pInfo.change_pct
                  )}">${formatPct(pInfo.change_pct)}</span></div>`
                : "";
              return `
                <div class="vc-node ${escapeHtml(it.tier)} ${live ? "clickable" : ""}" ${
                live ? `data-vc-stock="${escapeHtml(it.name)}" title="클릭하여 5인 교차 분석 보기"` : ""
              }>
                  <div class="vc-node-name">
                    <span>${escapeHtml(it.name)}</span>
                    ${tagHtml}
                  </div>
                  ${priceRowHtml}
                  <div class="vc-node-desc">${escapeHtml(it.desc)}</div>
                </div>
              `;
            })
            .join("");

          return `
            <div class="vc-branch-row">
              <div class="vc-cat-box">${escapeHtml(br.category)}</div>
              <div class="vc-items-grid">${itemsHtml}</div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="vc-group ${g.highlight ? "highlight" : ""}">
          <div class="vc-root-col">
            <div class="vc-root-box">${escapeHtml(g.root)}</div>
            <div class="vc-root-sub">${escapeHtml(g.root_sub || "")}</div>
          </div>
          <div class="vc-branches">${branchesHtml}</div>
        </div>
      `;
    })
    .join("");

  canvas.querySelectorAll("[data-vc-stock]").forEach((el) => {
    el.addEventListener("click", () => {
      const name = el.dataset.vcStock;
      const sObj = (state.payload?.aggregated?.stocks || []).find((x) => x.name === name);
      openStockAnalysisModal(name, sObj?.ticker || "", sObj?.sector || "");
    });
  });
}

/* ---------- 당일 대장판독기 ---------- */
async function runVcLeaderScan() {
  const btn = document.getElementById("btnVcLeaderScan");
  const sectors = state.valueChains?.sectors || [];
  const names = [];
  sectors.forEach((sec) => {
    (sec.sub_sectors || []).forEach((sub) => {
      (sub.stocks || []).forEach((st) => {
        if (st.name && !names.includes(st.name)) names.push(st.name);
      });
    });
  });
  if (!names.length) return;

  if (btn) {
    btn.disabled = true;
    btn.textContent = "👑 판독 중...";
  }
  try {
    const res = await fetch("/api/vc-quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ names }),
    });
    const data = await res.json();
    if (data.ok) {
      state.vcQuotes = data.quotes || {};
      renderValueChain();
      showToast(`당일 대장판독 완료 (${Object.keys(state.vcQuotes).length}종목 실시간 시세 반영)`);
    } else {
      showToast("대장판독 실패: " + (data.error || ""));
    }
  } catch (err) {
    showToast("대장판독 요청 실패");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "👑 당일 대장판독";
    }
  }
}

/* ---------- 섹터 추가 / 편집 모달 ---------- */
function createVcSubEditorRow(sub = {}) {
  const div = document.createElement("div");
  div.className = "vc-ed-sub-card";
  const stocksText = (sub.stocks || [])
    .map((st) => {
      const roleKr = st.role === "leader" ? "대장" : st.role === "sub_leader" ? "부대장" : "관련주";
      return `${st.name} | ${roleKr} | ${st.desc || ""}`.trim();
    })
    .join("\n");

  div.innerHTML = `
    <div class="vc-ed-sub-top">
      <strong style="font-size:12.5px;color:var(--primary);">세부 종류 블록</strong>
      <button type="button" class="btn btn-secondary btn-sm btn-del-sub">삭제</button>
    </div>
    <input type="hidden" class="ed-sub-id" value="${escapeHtml(sub.id || "")}" />
    <div class="vc-ed-grid-2">
      <label class="vc-ed-field">
        <span>세부 종류명 (예: 기판)</span>
        <input type="text" class="ed-sub-name" value="${escapeHtml(sub.name || "")}" placeholder="예: 기판" />
      </label>
      <label class="vc-ed-field">
        <span>핵심 이슈 한 줄</span>
        <input type="text" class="ed-sub-issue" value="${escapeHtml(sub.issue || "")}" placeholder="예: AI 가속기·SOCAMM 고다층 기판 수요 급증" />
      </label>
    </div>
    <label class="vc-ed-field">
      <span>종목 목록 (한 줄에 하나: <code>종목명 | 대장/부대장/관련주 | 한줄설명</code>)</span>
      <textarea rows="4" class="ed-sub-stocks" placeholder="이수페타시스 | 대장 | AI 가속기 MLB 고다층 기판 대표주&#10;티엘비 | 부대장 | SOCAMM 기판 수혜">${escapeHtml(stocksText)}</textarea>
    </label>
  `;
  div.querySelector(".btn-del-sub").addEventListener("click", () => div.remove());
  return div;
}

function openVcEditorModal(sector = null, isNew = false) {
  const modal = document.getElementById("vcEditorModal");
  if (!modal) return;
  document.getElementById("vcEditorTitle").textContent = isNew ? "＋ 새 섹터 추가" : `✏️ 섹터 편집 — ${sector?.name || ""}`;
  document.getElementById("vcEdId").value = isNew ? "" : sector?.id || "";
  document.getElementById("vcEdName").value = sector?.name || "";
  document.getElementById("vcEdBadge").value = sector?.badge || "";
  document.getElementById("vcEdSummary").value = sector?.summary || "";
  document.getElementById("vcEdKeywords").value = (sector?.keywords || []).join(", ");

  const delBtn = document.getElementById("btnVcDeleteSector");
  if (delBtn) delBtn.style.display = !isNew && sector?.id ? "inline-flex" : "none";

  const listEl = document.getElementById("vcEdSubList");
  listEl.innerHTML = "";
  const subs = sector?.sub_sectors && sector.sub_sectors.length ? sector.sub_sectors : [{ name: "", issue: "", stocks: [] }];
  subs.forEach((sb) => listEl.appendChild(createVcSubEditorRow(sb)));

  modal.style.display = "flex";
}

function parseRoleKr(raw) {
  const s = (raw || "").trim().toLowerCase();
  if (s.includes("부대장") || s.includes("2등") || s === "sub_leader") return "sub_leader";
  if (s.includes("대장") || s.includes("1등") || s === "leader") return "leader";
  return "related";
}

async function saveVcEditor() {
  const id = document.getElementById("vcEdId").value.trim();
  const name = document.getElementById("vcEdName").value.trim();
  if (!name) {
    showToast("섹터명을 입력해 주세요.");
    return;
  }
  const badge = document.getElementById("vcEdBadge").value.trim();
  const summary = document.getElementById("vcEdSummary").value.trim();
  const keywords = document
    .getElementById("vcEdKeywords")
    .value.split(",")
    .map((x) => x.trim())
    .filter(Boolean);

  const subCards = Array.from(document.querySelectorAll("#vcEdSubList .vc-ed-sub-card"));
  const sub_sectors = subCards
    .map((card, idx) => {
      const subName = card.querySelector(".ed-sub-name").value.trim();
      const subIssue = card.querySelector(".ed-sub-issue").value.trim();
      const subId = card.querySelector(".ed-sub-id").value.trim() || `sub_${idx + 1}`;
      const rawLines = card.querySelector(".ed-sub-stocks").value.split("\n");
      const stocks = rawLines
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.split("|").map((p) => p.trim());
          return {
            name: parts[0] || "",
            role: parseRoleKr(parts[1] || "관련주"),
            desc: parts[2] || "",
          };
        })
        .filter((s) => s.name);
      return {
        id: subId,
        name: subName || `세부분류 ${idx + 1}`,
        issue: subIssue,
        news_query: `${name} ${subName}`.trim(),
        stocks,
      };
    })
    .filter((sb) => sb.name || sb.stocks.length);

  try {
    const res = await fetch("/api/value-chains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_sector",
        sector: { id, name, badge, summary, keywords, sub_sectors },
      }),
    });
    const data = await res.json();
    if (data.ok) {
      state.valueChains = data.value_chains;
      document.getElementById("vcEditorModal").style.display = "none";
      renderValueChain();
      showToast(`'${name}' 섹터가 저장되었습니다.`);
    } else {
      showToast("저장 실패: " + (data.error || ""));
    }
  } catch {
    showToast("섹터 저장 중 오류가 발생했습니다.");
  }
}

async function deleteVcSector() {
  const id = document.getElementById("vcEdId").value.trim();
  if (!id || !confirm("이 섹터를 지도에서 삭제하시겠습니까?")) return;
  try {
    const res = await fetch("/api/value-chains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_sector", sector_id: id }),
    });
    const data = await res.json();
    if (data.ok) {
      state.valueChains = data.value_chains;
      state.activeVcSector = "all";
      document.getElementById("vcEditorModal").style.display = "none";
      renderValueChain();
      showToast("섹터가 삭제되었습니다.");
    }
  } catch {
    showToast("삭제 중 오류가 발생했습니다.");
  }
}

/* ---------- 미등록 종목 원클릭 편입 모달 ---------- */
function populateQuickAddSubSelect(sectorId) {
  const subSel = document.getElementById("vcQaSubSelect");
  const sec = (state.valueChains?.sectors || []).find((s) => s.id === sectorId);
  const subs = sec?.sub_sectors || [];
  subSel.innerHTML = subs.length
    ? subs.map((sb) => `<option value="${escapeHtml(sb.id)}">${escapeHtml(sb.name)}</option>`).join("")
    : `<option value="main">핵심 종목</option>`;
}

function openVcQuickAddModal(item) {
  const modal = document.getElementById("vcQuickAddModal");
  if (!modal) return;
  const sectors = state.valueChains?.sectors || [];
  document.getElementById("vcQaStockName").value = item.name || "";
  document.getElementById("vcQaDesc").value = item.desc || "";
  document.getElementById("vcQaRoleSelect").value = "related";

  const secSel = document.getElementById("vcQaSectorSelect");
  secSel.innerHTML = sectors
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
    .join("");
  const targetId = item.sector_id || sectors[0]?.id || "";
  secSel.value = targetId;
  populateQuickAddSubSelect(targetId);

  modal.style.display = "flex";
}

async function confirmVcQuickAdd() {
  const stockName = document.getElementById("vcQaStockName").value.trim();
  const sectorId = document.getElementById("vcQaSectorSelect").value;
  const subId = document.getElementById("vcQaSubSelect").value;
  const role = document.getElementById("vcQaRoleSelect").value;
  const desc = document.getElementById("vcQaDesc").value.trim();
  if (!stockName || !sectorId) return;

  try {
    const res = await fetch("/api/value-chains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_stock",
        sector_id: sectorId,
        sub_sector_id: subId,
        stock: { name: stockName, role, desc },
      }),
    });
    const data = await res.json();
    if (data.ok) {
      state.valueChains = data.value_chains;
      document.getElementById("vcQuickAddModal").style.display = "none";
      renderValueChain();
      showToast(`'${stockName}' 종목이 지도에 편입되었습니다.`);
    } else {
      showToast("편입 실패: " + (data.error || ""));
    }
  } catch {
    showToast("종목 편입 중 오류가 발생했습니다.");
  }
}

/* ---------- 요약하는 고잉(@one_going) 최신 텔레그램 모달 ---------- */
async function openGoingTelegramModal() {
  const modal = document.getElementById("goingTgModal");
  const body = document.getElementById("goingTgBody");
  if (!modal || !body) return;
  modal.style.display = "flex";
  body.innerHTML = `<div class="muted" style="padding:16px;">📡 요약하는 고잉(@one_going) 최신 포스트를 불러오는 중...</div>`;

  try {
    const res = await fetch("/api/going-telegram");
    const data = await res.json();
    const posts = data.posts || [];
    if (!posts.length) {
      body.innerHTML = `<div class="muted" style="padding:16px;">불러온 포스트가 없습니다.</div>`;
      return;
    }
    body.innerHTML = `
      <div class="going-tg-list">
        ${posts
          .map(
            (p, idx) => `
            <div class="going-tg-item">
              ${p.image ? `<img src="${escapeHtml(p.image)}" class="going-tg-thumb" alt="고잉 그림표" loading="lazy" />` : ""}
              <div class="going-tg-content">
                <div class="going-tg-title">${escapeHtml(p.firstLine)} <span class="muted" style="font-size:11px;font-weight:400;">(${escapeHtml(p.date)})</span></div>
                <div class="going-tg-text">${escapeHtml(p.text)}</div>
                <div class="going-tg-actions">
                  <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">원문 보기 ↗</a>
                  <button type="button" class="btn btn-primary btn-sm" data-tg-create-sector="${idx}">＋ 이 주제로 새 섹터 추가</button>
                </div>
              </div>
            </div>
          `
          )
          .join("")}
      </div>
    `;
    body.querySelectorAll("[data-tg-create-sector]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = posts[Number(btn.dataset.tgCreateSector)];
        modal.style.display = "none";
        openVcEditorModal(
          {
            id: "",
            name: `🗺️ ${p.firstLine.slice(0, 24)}`,
            badge: `고잉 참고 · ${p.date}`,
            summary: (p.text || "").replace(/\n/g, " ").slice(0, 140),
            keywords: [],
            sub_sectors: [{ id: "main", name: "핵심 분류", issue: p.firstLine, stocks: [] }],
          },
          true
        );
      });
    });
  } catch {
    body.innerHTML = `<div class="muted" style="padding:16px;">고잉 텔레그램 채널 연결에 실패했습니다.</div>`;
  }
}

/* ---------- Sector Map Controls Initialization ---------- */
(function initVcControls() {
  document.querySelectorAll("#vcViewSwitch .vc-view-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.vcViewMode = btn.dataset.vcView;
      if (state.vcViewMode === "map") {
        // 지도 뷰로 돌아올 때 현재 선택 유지
      } else if (state.activeVcSector === "all" && state.valueChains?.sectors?.length) {
        state.activeVcSector = state.valueChains.sectors[0].id;
      }
      renderValueChain();
    });
  });

  const searchEl = document.getElementById("vcSearchInput");
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      state.vcSearch = searchEl.value;
      renderValueChain();
    });
  }

  const scanBtn = document.getElementById("btnVcLeaderScan");
  if (scanBtn) scanBtn.addEventListener("click", runVcLeaderScan);

  const tgBtn = document.getElementById("btnGoingTelegram");
  if (tgBtn) tgBtn.addEventListener("click", openGoingTelegramModal);

  const addSecBtn = document.getElementById("btnVcAddSector");
  if (addSecBtn) addSecBtn.addEventListener("click", () => openVcEditorModal(null, true));

  const addSubBtn = document.getElementById("btnVcAddSubRow");
  if (addSubBtn) {
    addSubBtn.addEventListener("click", () => {
      document.getElementById("vcEdSubList").appendChild(createVcSubEditorRow({}));
    });
  }

  const closeEd = () => {
    const m = document.getElementById("vcEditorModal");
    if (m) m.style.display = "none";
  };
  document.getElementById("btnCloseVcEditor")?.addEventListener("click", closeEd);
  document.getElementById("btnCancelVcEditor")?.addEventListener("click", closeEd);
  document.getElementById("btnSaveVcEditor")?.addEventListener("click", saveVcEditor);
  document.getElementById("btnVcDeleteSector")?.addEventListener("click", deleteVcSector);

  const closeQa = () => {
    const m = document.getElementById("vcQuickAddModal");
    if (m) m.style.display = "none";
  };
  document.getElementById("btnCloseVcQuickAdd")?.addEventListener("click", closeQa);
  document.getElementById("btnCancelVcQuickAdd")?.addEventListener("click", closeQa);
  document.getElementById("btnConfirmVcQuickAdd")?.addEventListener("click", confirmVcQuickAdd);
  document.getElementById("vcQaSectorSelect")?.addEventListener("change", (e) => {
    populateQuickAddSubSelect(e.target.value);
  });

  document.getElementById("btnCloseGoingTg")?.addEventListener("click", () => {
    const m = document.getElementById("goingTgModal");
    if (m) m.style.display = "none";
  });
})();

/* ---------- Dashboard Core ---------- */
function applyStaticModeUI() {
  [
    "btnMobileInfo",
    "btnRefreshPrices",
    "btnRefreshPricesInTab",
    "btnRunLeagueScreen",
    "btnSyncNew",
    "btnPublishGithub",
    "btnReaggregate",
    "btnMobileSync",
    "btnSyncNewInTab",
    "btnFetchYoutubeNow",
    "btnVcLeaderScan",
    "btnGoingTelegram",
    "btnVcAddSector",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });
  const ytGrid = document.getElementById("youtubeGrid");
  if (ytGrid && state.payload?.managers_config) {
    ytGrid.innerHTML = state.payload.managers_config
      .map(
        (m) => `
        <div class="info-card">
          <h3>
            <span>${escapeHtml(m.name)}</span>
            <a href="${escapeHtml(m.youtube_playlist_url)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--primary);text-decoration:none;">재생목록 열기 ↗</a>
          </h3>
          <div class="muted">${escapeHtml(m.role || "")}</div>
        </div>
      `
      )
      .join("");
  }
}

async function loadDashboard() {
  try {
    const res = await fetch("/api/dashboard");
    if (!res.ok) throw new Error("API unavailable");
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("application/json")) throw new Error("Not JSON");
    state.payload = await res.json();
    state.isStaticMode = false;
    renderAll();
    loadValueChains();
  } catch {
    const res = await fetch("./bundle.json");
    const bundle = await res.json();
    state.staticBundle = bundle;
    state.isStaticMode = true;
    state.payload = bundle.dashboard;
    applyStaticModeUI();
    renderAll();
    loadValueChains();
  }
}

function renderAll() {
  const { aggregated, managers_config, rules_by_manager, calendar_index, default_briefing } = state.payload;
  const stocks = aggregated.stocks || [];
  const multiCount = stocks.filter((s) => s.mention_count >= 2).length;
  const strongCount = stocks.filter((s) => s.signal === "strong_consensus").length;

  document.getElementById("kpiStrip").innerHTML = `
    <div class="kpi-pill">매니저<strong>${aggregated.manager_count}인</strong></div>
    <div class="kpi-pill">총 종목<strong>${stocks.length}</strong></div>
    <div class="kpi-pill">2인+ 교차<strong>${multiCount}</strong></div>
    <div class="kpi-pill">강한 합의<strong>${strongCount}</strong></div>
  `;

  initPortfolio(state.payload.portfolio || {});
  const activeMgrs = getActiveManagers();
  const titleEl = document.getElementById("appMainTitle");
  const subEl = document.getElementById("appMainSubtitle");
  const badgeEl = document.getElementById("sidebarBrandBadge");
  const sideSubEl = document.getElementById("sidebarSubTitle");
  if (titleEl) titleEl.textContent = `1군 ${activeMgrs.length}인 매니저 종목선정기`;
  if (subEl) subEl.textContent = `${activeMgrs.join(" · ")} 통합 대시보드 (전체 25인 리그)`;
  if (badgeEl) badgeEl.textContent = `${activeMgrs.length}M`;
  if (sideSubEl) sideSubEl.textContent = `1군 ${activeMgrs.length}인 교차검증 · 25인 리그`;

  renderThermometer(aggregated.market_views, managers_config);
  populateSectorFilter(stocks);
  renderStockTable();
  renderScorecard();
  renderRecommendedVideos();
  renderEvents(aggregated.upcoming_events || []);
  renderRules(rules_by_manager || {});

  if (!state.selectedDate && calendar_index?.default_date) {
    const initKind = default_briefing?.kind || calendar_index.default_kind || "daily";
    state.selectedDate = calendar_index.default_date;
    state.selectedKind = initKind;
    const [y, m] = state.selectedDate.split("-").map(Number);
    state.calYear = y;
    state.calMonth = m - 1;
    renderBriefing(default_briefing);
    renderThermometer(
      default_briefing?.market_views || aggregated.market_views,
      managers_config,
      initKind === "weekly" ? `${state.selectedDate} 주간 최신 기준` : `${state.selectedDate} 일간 기준`
    );
    const initMgrs = calendar_index.daily_dates?.[state.selectedDate];
    const initWk = (calendar_index.weekly_items || []).find((w) => w.sunday_key === state.selectedDate);
    document.getElementById("calSelDate").textContent =
      initKind === "weekly"
        ? initWk
          ? `${initWk.label} (${initWk.range})`
          : `${state.selectedDate} (주간 통합)`
        : `${state.selectedDate} (일간)`;
    document.getElementById("calSelDesc").textContent =
      initKind === "weekly"
        ? "해당 주간의 5인 통합 브리핑을 표시 중입니다."
        : initMgrs
        ? `참여 매니저: ${initMgrs.join(", ")}`
        : "해당 날짜의 일간 브리핑을 표시 중입니다.";
    const mobLabel = document.getElementById("mobileCalLabel");
    if (mobLabel) {
      mobLabel.textContent = `${state.selectedDate.slice(5)} (${initKind === "weekly" ? "주간" : "일간"})`;
    }
  }
  renderCalendar();

  if (!state.selectedStock && stocks.length > 0) {
    const first = stocks.find((s) => s.signal === "strong_consensus") || stocks[0];
    selectStock(first.name);
  } else if (state.selectedStock) {
    selectStock(state.selectedStock);
  }
}

function renderThermometer(views, configs, dateLabel = "주간 최신 기준") {
  const badgeEl = document.getElementById("thermoDateBadge");
  if (badgeEl) badgeEl.textContent = dateLabel;

  if (!views || views.length === 0) {
    document.getElementById("stanceBarWrap").innerHTML = `<span class="muted">해당 날짜 데이터 없음</span>`;
    document.getElementById("riskBanner").innerHTML = `ℹ️ 선택한 날짜에 등록된 매니저 방송 캐시가 없습니다. 좌측 캘린더에서 점이 있는 날짜를 선택하세요.`;
    document.getElementById("managerGrid").innerHTML = "";
    return;
  }

  const cfgMap = Object.fromEntries(configs.map((c) => [c.name, c]));
  const bullCount = views.filter((v) => v.stance === "bullish" || v.stance === "cautious_bullish").length;
  const bearCount = views.filter((v) => v.stance === "bearish" || v.stance === "cautious_bearish").length;
  const neutralCount = views.length - bullCount - bearCount;
  const total = Math.max(1, views.length);

  document.getElementById("stanceBarWrap").innerHTML = `
    <span>강세 <strong>${bullCount}</strong>${neutralCount ? ` · 중립 <strong>${neutralCount}</strong>` : ""} vs 경계 <strong>${bearCount}</strong></span>
    <div class="stance-bar">
      <div class="stance-bar-bull" style="width:${(bullCount / total) * 100}%"></div>
      <div class="stance-bar-bear" style="width:${(bearCount / total) * 100}%"></div>
    </div>
  `;

  const bearView = views.find((v) => v.stance === "bearish" || v.stance === "cautious_bearish");
  document.getElementById("riskBanner").innerHTML = bearView
    ? `⚠️ <strong>리스크 브레이크 발동 (${escapeHtml(bearView.manager)} · ${escapeHtml(bearView.date)})</strong>: ${escapeHtml(bearView.summary)}`
    : `✅ ${escapeHtml(dateLabel)} 참여 매니저(${views.length}인) 전원 강세/중립 구간입니다.`;

  const ordered = getActiveManagers().map((name) => views.find((v) => v.manager === name)).filter(Boolean);
  document.getElementById("managerGrid").innerHTML = ordered
    .map((v) => {
      const st = STANCE_META[v.stance] || STANCE_META.neutral;
      const cfg = cfgMap[v.manager] || {};
      const isBear = v.stance === "bearish" || v.stance === "cautious_bearish";
      return `
        <div class="manager-card ${isBear ? "bearish" : ""}">
          <div class="manager-card-top">
            <div>
              <button type="button" class="mgr-name-link" data-open-playlist="${escapeHtml(v.manager)}" title="${escapeHtml(v.manager)} 재생목록 및 최근 영상 보기">
                <span class="manager-name">${escapeHtml(v.manager)}</span>
                <span class="mgr-play-ico">▶</span>
              </button>
              <span class="manager-date">${escapeHtml(v.date)}</span>
            </div>
            <span class="badge ${st.cls}">${st.label}</span>
          </div>
          <div class="manager-role">${escapeHtml(cfg.role || "")}</div>
          <div class="manager-summary">${escapeHtml(v.summary)}</div>
        </div>
      `;
    })
    .join("");

  document.getElementById("managerGrid").querySelectorAll("[data-open-playlist]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openManagerPlaylistModal(btn.dataset.openPlaylist);
    });
  });
}

function populateSectorFilter(stocks) {
  const select = document.getElementById("sectorFilter");
  const current = state.filterSector;
  const sectors = Array.from(new Set(stocks.map((s) => s.sector).filter(Boolean))).sort();
  select.innerHTML =
    `<option value="all">전체 섹터 (${stocks.length})</option>` +
    sectors.map((sec) => `<option value="${escapeHtml(sec)}">${escapeHtml(sec)}</option>`).join("");
  select.value = sectors.includes(current) ? current : "all";
}

function getFilteredStocks() {
  const stocks = state.payload?.aggregated?.stocks || [];
  const q = state.search.trim().toLowerCase();

  return stocks.filter((s) => {
    if (state.filterSignal === "multi" && s.mention_count < 2) return false;
    if (state.filterSignal === "my_portfolio") {
      const pf = state.portfolio?.[s.name];
      if (!pf || (pf.status !== "holding" && pf.status !== "watch")) return false;
    }
    if (state.filterSignal === "strong_consensus" && s.signal !== "strong_consensus") return false;
    if (state.filterSignal === "mixed_take_profit" && s.signal !== "mixed_take_profit") return false;
    if (
      state.filterSignal === "conflict_or_avoid" &&
      s.signal !== "conflict" &&
      s.signal !== "consensus_avoid"
    ) {
      return false;
    }
    if (state.filterSector !== "all" && s.sector !== state.filterSector) return false;

    if (q) {
      const hay = [
        s.name,
        s.ticker,
        s.sector,
        ...s.mentions.map((m) => `${m.manager} ${m.thesis} ${m.price_notes}`),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderStockTable() {
  const activeMgrs = getActiveManagers();
  const headRow = document.getElementById("stockTableHeadRow");
  if (headRow) {
    const tier1Weights = state.payload?.scorecard?.league?.tier1_weights || {};
    const mgrHeaders = activeMgrs
      .map((mgr) => {
        const wInfo = tier1Weights[mgr];
        const tag =
          wInfo?.slot_type === "risk_brake"
            ? " 🛡️"
            : wInfo?.tier1_rank === 1
            ? " 🥇"
            : wInfo?.tier1_rank === 2
            ? " 🥈"
            : wInfo?.tier1_rank === 3
            ? " 🥉"
            : "";
        return `<th>${escapeHtml(mgr)}${tag}</th>`;
      })
      .join("");
    headRow.innerHTML = `
      <th>종목</th>
      <th>섹터</th>
      <th class="num">현재가 / 5일</th>
      <th class="num" title="1군 성적 가중치가 반영된 컨센서스 점수">가중 점수</th>
      <th>시그널</th>
      ${mgrHeaders}
    `;
  }

  const rows = getFilteredStocks();
  const tbody = document.getElementById("stockTableBody");

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="${5 + activeMgrs.length}" style="text-align:center;padding:28px;color:var(--muted);">조건에 맞는 종목이 없습니다.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((s) => {
      const sig = SIGNAL_BADGE[s.signal] || SIGNAL_BADGE.single_or_watch;
      const scoreCls = s.score > 0 ? "score-pos" : s.score < 0 ? "score-neg" : "score-zero";
      const scoreText = s.score > 0 ? `+${s.score.toFixed(1)}` : s.score.toFixed(1);
      const hasWeightDiff =
        typeof s.raw_score === "number" && Math.abs(s.score - s.raw_score) >= 0.05;
      const rawSubHtml = hasWeightDiff
        ? `<div class="score-raw-sub" title="가중치 적용 전 기본 합산 점수">기본 ${s.raw_score > 0 ? "+" : ""}${s.raw_score.toFixed(1)}</div>`
        : "";
      const mentionByMgr = Object.fromEntries(s.mentions.map((m) => [m.manager, m]));
      const isSelected = state.selectedStock === s.name;
      const pf = state.portfolio?.[s.name];
      const pfIcon =
        pf?.status === "holding"
          ? `<span class="pf-tag pf-holding" title="내 보유 종목">💼</span>`
          : pf?.status === "watch"
          ? `<span class="pf-tag pf-watch" title="내 관심 종목">⭐</span>`
          : "";
      const pInfo = getPriceInfo(s.ticker, s.name);
      const priceCellHtml = pInfo
        ? `<div class="price-cell">
            <div class="price-cell-nums">
              <strong>${formatWon(pInfo.price)}</strong>
              <span class="${priceTrendClass(pInfo.change_pct)}">${formatPct(pInfo.change_pct)}</span>
            </div>
            ${renderSparklineSvg(pInfo.history, 54, 16)}
          </div>`
        : `<span class="muted" style="font-size:11.5px;">—</span>`;

      const mgrCells = activeMgrs.map((mgr) => {
        const m = mentionByMgr[mgr];
        if (!m) return `<td style="color:var(--muted);opacity:0.4;">—</td>`;
        const ab = ACTION_BADGE[m.action] || ACTION_BADGE.watch;
        return `<td><span class="badge ${ab.cls}">${ab.label}</span></td>`;
      }).join("");

      return `
        <tr class="${isSelected ? "selected" : ""}" data-stock="${escapeHtml(s.name)}">
          <td>
            ${pfIcon}<span class="stock-title">${escapeHtml(s.name)}</span>
            ${s.ticker ? `<span class="stock-ticker">${escapeHtml(s.ticker)}</span>` : ""}
          </td>
          <td style="color:var(--muted);font-size:12px;">${escapeHtml(s.sector)}</td>
          <td class="num">${priceCellHtml}</td>
          <td class="num ${scoreCls}">${scoreText}${rawSubHtml}</td>
          <td><span class="badge ${sig.cls}">${sig.label}</span></td>
          ${mgrCells}
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("tr[data-stock]").forEach((tr) => {
    const titleEl = tr.querySelector(".stock-title");
    if (titleEl) {
      titleEl.classList.add("clickable-stock-title");
      titleEl.title = "클릭하여 심층 분석 열기";
      titleEl.addEventListener("click", (e) => {
        e.stopPropagation();
        selectStock(tr.dataset.stock);
        const sObj = (state.payload?.aggregated?.stocks || []).find((x) => x.name === tr.dataset.stock);
        openStockAnalysisModal(tr.dataset.stock, sObj?.ticker || "", sObj?.sector || "");
      });
    }
    tr.addEventListener("click", () => {
      selectStock(tr.dataset.stock);
      if (window.innerWidth <= 1200) {
        document.getElementById("stockDetail").scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    tr.addEventListener("dblclick", () => {
      const sObj = (state.payload?.aggregated?.stocks || []).find((x) => x.name === tr.dataset.stock);
      openStockAnalysisModal(tr.dataset.stock, sObj?.ticker || "", sObj?.sector || "");
    });
  });
}

function selectStock(name) {
  state.selectedStock = name;
  renderStockTable();

  const stock = (state.payload?.aggregated?.stocks || []).find((s) => s.name === name);
  const drawer = document.getElementById("stockDetail");
  if (!stock) return;

  const sig = SIGNAL_BADGE[stock.signal] || SIGNAL_BADGE.single_or_watch;
  const scoreText = stock.score > 0 ? `+${stock.score.toFixed(1)}` : stock.score.toFixed(1);
  const rawScoreNote =
    typeof stock.raw_score === "number" && Math.abs(stock.score - stock.raw_score) >= 0.05
      ? ` (기본 ${stock.raw_score > 0 ? "+" : ""}${stock.raw_score.toFixed(1)})`
      : "";
  const tier1Weights = state.payload?.scorecard?.league?.tier1_weights || {};
  const pInfo = getPriceInfo(stock.ticker, stock.name);
  const pf = state.portfolio?.[stock.name] || { status: "none", avg_price: 0, qty: 0, memo: "" };
  const timelineMap = state.payload?.stock_timelines?.[stock.name] || {};

  let priceStripHtml = "";
  if (pInfo) {
    priceStripHtml = `
      <div class="detail-price-strip">
        <div>
          <span class="detail-price-now">${formatWon(pInfo.price)}</span>
          <span class="detail-price-chg ${priceTrendClass(pInfo.change_pct)}">${formatPct(pInfo.change_pct)}</span>
          <span class="muted" style="font-size:11px;margin-left:4px;">(${escapeHtml(pInfo.trade_date || "")})</span>
        </div>
        ${renderSparklineSvg(pInfo.history, 82, 22)}
      </div>
    `;
  }

  let pnlHtml = "";
  if (pf.status === "holding" && pf.avg_price > 0 && pInfo?.price > 0) {
    const retPct = ((pInfo.price - pf.avg_price) / pf.avg_price) * 100;
    const pnlWon = pf.qty > 0 ? Math.round((pInfo.price - pf.avg_price) * pf.qty) : null;
    pnlHtml = `
      <div class="pf-pnl-banner ${priceTrendClass(retPct)}">
        <span>내 수익률 <strong>${formatPct(retPct)}</strong></span>
        ${pnlWon !== null ? `<span>평가손익 <strong>${pnlWon > 0 ? "+" : ""}${pnlWon.toLocaleString("ko-KR")}원</strong></span>` : ""}
      </div>
    `;
  }

  const timelineRows = getActiveManagers().filter((m) => timelineMap[m]?.length)
    .map((mgr) => {
      const steps = timelineMap[mgr]
        .map((st) => {
          const ab = ACTION_BADGE[st.action] || ACTION_BADGE.watch;
          return `<span class="tl-step" title="${escapeHtml(st.thesis)}"><small>${escapeHtml(
            st.date.slice(5)
          )}</small><span class="badge ${ab.cls}">${ab.label}</span></span>`;
        })
        .join(`<span class="tl-arrow">→</span>`);
      return `
        <div class="timeline-row">
          <span class="timeline-mgr">${escapeHtml(mgr)}</span>
          <div class="timeline-steps">${steps}</div>
        </div>
      `;
    })
    .join("");

  const timelineHtml = timelineRows
    ? `<div class="timeline-box">
        <div class="cal-sel-label">📅 매니저별 주간 의견 변화 타임라인</div>
        ${timelineRows}
      </div>`
    : "";

  drawer.innerHTML = `
    <div class="detail-header">
      <div>
        <h3>${escapeHtml(stock.name)} ${stock.ticker ? `<span class="stock-ticker">${escapeHtml(stock.ticker)}</span>` : ""}</h3>
        <div class="subtitle">${escapeHtml(stock.sector)} · 언급 ${stock.mention_count}인 · 가중점수 ${scoreText}${rawScoreNote}</div>
      </div>
      <span class="badge ${sig.cls}">${sig.label}</span>
    </div>
    <button type="button" class="btn btn-primary detail-deep-btn" id="btnOpenDeepModal">
      🔍 심층 분석 팝업 (차트 · 수급 · 뉴스 · MYBOX · 포카라 · AI)
    </button>
    ${priceStripHtml}
    <div class="portfolio-card" id="portfolioEditor">
      <div class="pf-head">
        <span class="cal-sel-label" style="margin:0;">내 관심 / 보유 & 메모</span>
        <div class="pf-status-group">
          <button type="button" class="pf-status-btn ${pf.status === "none" ? "active" : ""}" data-pf-status="none">미지정</button>
          <button type="button" class="pf-status-btn ${pf.status === "watch" ? "active" : ""}" data-pf-status="watch">⭐ 관심</button>
          <button type="button" class="pf-status-btn ${pf.status === "holding" ? "active" : ""}" data-pf-status="holding">💼 보유</button>
        </div>
      </div>
      <div class="pf-inputs-row" id="pfHoldingInputs" style="${pf.status === "holding" ? "" : "display:none;"}">
        <label>평단가(원)<input type="number" id="pfAvgPrice" value="${pf.avg_price || ""}" placeholder="예: 98000" min="0" step="100" /></label>
        <label>수량(주)<input type="number" id="pfQty" value="${pf.qty || ""}" placeholder="예: 50" min="0" step="1" /></label>
      </div>
      ${pnlHtml}
      <div class="pf-memo-row">
        <input type="text" id="pfMemo" class="pf-memo-input" value="${escapeHtml(pf.memo || "")}" placeholder="매수 근거, 목표가, 익절 계획 메모..." />
        <button type="button" class="btn btn-primary btn-sm" id="btnSavePortfolio">저장</button>
      </div>
    </div>
    ${timelineHtml}
    ${stock.mentions
      .map((m) => {
        const ab = ACTION_BADGE[m.action] || ACTION_BADGE.watch;
        const wInfo = tier1Weights[m.manager];
        const wVal = typeof m.weight === "number" ? m.weight : wInfo?.weight || 1.0;
        const rankBadge = wInfo
          ? wInfo.slot_type === "risk_brake"
            ? `<span class="weight-pill weight-risk" title="리스크 브레이크 전담 슬롯">🛡️ 리스크 ${wVal.toFixed(2)}x</span>`
            : `<span class="weight-pill ${wInfo.tier1_rank === 1 ? "weight-gold" : ""}" title="1군 성적 ${wInfo.tier1_rank || "-"}위 · 종합 ${wInfo.composite_score}점">${
                wInfo.tier1_rank === 1 ? "🥇" : wInfo.tier1_rank === 2 ? "🥈" : wInfo.tier1_rank === 3 ? "🥉" : ""
              }${wInfo.tier1_rank ? `${wInfo.tier1_rank}위 · ` : ""}${wVal.toFixed(2)}x</span>`
          : "";
        return `
          <div class="mention-card">
            <div class="mention-top">
              <strong>${escapeHtml(m.manager)} ${rankBadge} <span class="manager-date">${escapeHtml(m.date)}</span></strong>
              <span class="badge ${ab.cls}">${ab.label}</span>
            </div>
            ${m.price_notes ? `<div class="mention-price">💡 ${escapeHtml(m.price_notes)}</div>` : ""}
            <div class="mention-thesis">${escapeHtml(m.thesis)}</div>
          </div>
        `;
      })
      .join("")}
  `;

  let editingStatus = pf.status || "none";
  drawer.querySelectorAll("[data-pf-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editingStatus = btn.dataset.pfStatus;
      drawer.querySelectorAll("[data-pf-status]").forEach((b) => {
        b.classList.toggle("active", b.dataset.pfStatus === editingStatus);
      });
      const holdBox = document.getElementById("pfHoldingInputs");
      if (holdBox) holdBox.style.display = editingStatus === "holding" ? "" : "none";
    });
  });

  document.getElementById("btnSavePortfolio")?.addEventListener("click", () => {
    savePortfolioEntry(stock.name, {
      status: editingStatus,
      avg_price: document.getElementById("pfAvgPrice")?.value || 0,
      qty: document.getElementById("pfQty")?.value || 0,
      memo: document.getElementById("pfMemo")?.value || "",
    });
  });

  document.getElementById("btnOpenDeepModal")?.addEventListener("click", () => {
    openStockAnalysisModal(stock.name, stock.ticker || "", stock.sector || "");
  });
}

/* ---------- Scorecard & Full Manager League (Tier 1 / Tier 2 + Weights) ---------- */
function renderScorecard() {
  const sc = state.payload?.scorecard || { by_manager: [], all_managers: [], by_sector: [], league: {} };
  const league = sc.league || {};
  const settings = league.settings || {};
  const rw = settings.rank_weights || {};
  const allManagers = sc.all_managers?.length ? sc.all_managers : sc.by_manager || [];

  const timeEl = document.getElementById("scorecardPriceTime");
  if (timeEl) {
    timeEl.textContent = state.payload?.prices?.updated_at || "미조회";
  }

  // 1) 승강제 & 가중치 요약 배너
  const bannerEl = document.getElementById("leagueSummaryBanner");
  if (bannerEl) {
    const promoHtml = (league.promotion_candidates || []).length
      ? league.promotion_candidates
          .map(
            (c, i) =>
              `<span class="league-chip promo">${i + 1}. <strong>${escapeHtml(c.manager)}</strong> (${c.composite_score}점 · ${formatPct(
                c.avg_return
              )} · ${c.tracked_count}종목)</span>`
          )
          .join("")
      : `<span class="muted">2군 스크리닝 실행 후 승격 후보가 표시됩니다.</span>`;

    const relegHtml = (league.relegation_watch || []).length
      ? league.relegation_watch
          .map(
            (c) =>
              `<span class="league-chip releg"><strong>${escapeHtml(c.manager)}</strong> (${c.tier1_rank}위 · ${c.composite_score}점)</span>`
          )
          .join("")
      : `<span class="muted">해당 없음</span>`;

    const seasonInfo = league.season || {};
    const seasonTag = seasonInfo.season
      ? `<span class="badge badge-green" style="margin-right:6px;">🏟️ ${escapeHtml(seasonInfo.season)}</span><span class="muted" style="font-size:11.5px;">공식 등록 ${escapeHtml(
          seasonInfo.latest_date || "-"
        )} · 순위 확정 ${league.ranked_count || 0}/${allManagers.length}명</span>`
      : "";

    bannerEl.innerHTML = `
      ${seasonTag ? `<div class="league-season-strip">${seasonTag}</div>` : ""}
      <div class="league-banner-grid">
        <div class="league-banner-box">
          <div class="league-banner-label">⚖️ 1군 성적 가중치 규칙 (상한 ${Number(settings.weight_cap || 1.4).toFixed(2)}x)</div>
          <div class="league-banner-val">
            <span class="weight-pill weight-gold">🥇1위 ${Number(rw["1"] || 1.35).toFixed(2)}x</span>
            <span class="weight-pill">🥈2위 ${Number(rw["2"] || 1.2).toFixed(2)}x</span>
            <span class="weight-pill">🥉3위 ${Number(rw["3"] || 1.1).toFixed(2)}x</span>
            <span class="weight-pill">4~5위 ${Number(rw["4"] || 1.0).toFixed(2)}x</span>
            <span class="weight-pill weight-risk">🛡️리스크 ${Number(rw["risk_brake"] || 1.0).toFixed(2)}x</span>
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:4px;">
            전체 풀 ${allManagers.length}명 (1군 ${league.tier1_count || sc.by_manager.length}명 · 2군 ${league.tier2_count || 0}명, 추적 ${league.tier2_tracked_count || 0}명) · 종합점수 = 보정적중률 40% + 평균수익률 35% + 하방방어 15% + 표본 10%
          </div>
        </div>
        <div class="league-banner-box">
          <div class="league-banner-label">🚀 2군 승격 유력 후보 (Top 3)</div>
          <div class="league-chip-row">${promoHtml}</div>
          <div class="league-banner-label" style="margin-top:8px;">⚠️ 1군 하위 점검 대상</div>
          <div class="league-chip-row">${relegHtml}</div>
        </div>
      </div>
    `;
  }

  // 2) 1군 정예 성적 카드
  const mgrGrid = document.getElementById("scorecardMgrGrid");
  if (!mgrGrid) return;

  if (!sc.by_manager?.length) {
    mgrGrid.innerHTML = `<div class="empty-box">시세 데이터가 없어 적중률을 계산할 수 없습니다. 상단의 <strong>💹 시세 갱신</strong> 버튼을 눌러주세요.</div>`;
    return;
  }

  mgrGrid.innerHTML = sc.by_manager
    .map((m) => {
      const isRisk = m.slot_type === "risk_brake";
      const rankNum = m.tier1_rank;
      const medal = isRisk
        ? "🛡️"
        : rankNum === 1
        ? "🥇"
        : rankNum === 2
        ? "🥈"
        : rankNum === 3
        ? "🥉"
        : `${rankNum || "-"}위`;
      const isSelected = state.scorecardMgr === m.manager;
      const wVal = Number(m.weight || 1.0);
      const weightBadge = isRisk
        ? `<span class="weight-pill weight-risk">리스크 ${wVal.toFixed(2)}x</span>`
        : `<span class="weight-pill ${rankNum === 1 ? "weight-gold" : ""}">${wVal.toFixed(2)}x</span>`;
      const best = m.best_pick
        ? `${escapeHtml(m.best_pick.name)} <strong class="${priceTrendClass(m.best_pick.return_pct)}">${formatPct(
            m.best_pick.return_pct
          )}</strong>`
        : "—";
      const worst = m.worst_pick
        ? `${escapeHtml(m.worst_pick.name)} <strong class="${priceTrendClass(m.worst_pick.return_pct)}">${formatPct(
            m.worst_pick.return_pct
          )}</strong>`
        : "—";
      const d5Text = m.avg_d5_return !== null && m.avg_d5_return !== undefined ? formatPct(m.avg_d5_return) : "—";
      const styleLine = m.style_tag
        ? `<div class="sc-style-row"><span class="style-pill">${escapeHtml(m.style_tag)}</span>${
            (m.top_sectors || []).slice(0, 2).map((sec) => `<span class="sector-mini">${escapeHtml(sec)}</span>`).join("")
          }</div>`
        : "";
      return `
        <div class="scorecard-mgr-card ${isSelected ? "active" : ""}" data-sc-mgr="${escapeHtml(m.manager)}" title="${escapeHtml(m.style_summary || "")}">
          <div class="sc-mgr-top">
            <span class="sc-mgr-name">${medal} ${escapeHtml(m.manager)}</span>
            <div style="display:flex;gap:4px;align-items:center;">
              ${weightBadge}
              <span class="badge badge-blue">${m.tracked_count}종목</span>
            </div>
          </div>
          ${styleLine}
          <div class="sc-kpi-row sc-kpi-row-3">
            <div class="sc-kpi">
              <small>종합점수</small>
              <strong>${Number(m.composite_score || 0).toFixed(1)}</strong>
              <em>100점 만점</em>
            </div>
            <div class="sc-kpi">
              <small>적중률</small>
              <strong>${m.hit_rate.toFixed(1)}%</strong>
              <em>보정 ${Number(m.adjusted_hit_rate ?? m.hit_rate).toFixed(1)}%</em>
            </div>
            <div class="sc-kpi">
              <small>평균 수익률</small>
              <strong class="${priceTrendClass(m.avg_return)}">${formatPct(m.avg_return)}</strong>
              <em>D+5 ${d5Text}</em>
            </div>
          </div>
          <div class="sc-pick-line"><span>최고 / 최대낙폭</span><span>${best} · <span class="price-down">${formatPct(m.avg_mae || 0)}</span></span></div>
          <div class="sc-pick-line"><span>최저</span><span>${worst}</span></div>
        </div>
      `;
    })
    .join("");

  mgrGrid.querySelectorAll("[data-sc-mgr]").forEach((el) => {
    el.addEventListener("click", () => {
      const clicked = el.dataset.scMgr;
      state.scorecardMgr = state.scorecardMgr === clicked ? "all" : clicked;
      renderScorecard();
    });
  });

  // 3) 전체 매니저 리그 순위표 (1군 · 2군)
  const tierFilterWrap = document.getElementById("leagueTierFilter");
  if (tierFilterWrap) {
    tierFilterWrap.querySelectorAll("[data-league-tier]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.leagueTier === state.leagueTierFilter);
      btn.onclick = () => {
        state.leagueTierFilter = btn.dataset.leagueTier;
        renderScorecard();
      };
    });
  }

  const leagueBody = document.getElementById("leagueAllBody");
  if (leagueBody) {
    const filteredLeague = allManagers.filter((m) => {
      if (state.leagueTierFilter === "tier1") return m.tier === "tier1";
      if (state.leagueTierFilter === "tier2") return m.tier === "tier2";
      return true;
    });
    leagueBody.innerHTML = filteredLeague
      .map((m) => {
        const isTier1 = m.tier === "tier1";
        const isRisk = m.slot_type === "risk_brake";
        const rankLabel = m.rank ? (m.rank === 1 ? "🥇 1" : m.rank === 2 ? "🥈 2" : m.rank === 3 ? "🥉 3" : `${m.rank}`) : "—";
        const deltaHtml =
          m.rank_delta === "OPEN"
            ? `<div class="rank-delta rank-open">개막</div>`
            : m.rank_delta === "NEW"
            ? `<div class="rank-delta rank-up">NEW</div>`
            : typeof m.rank_delta === "number" && m.rank_delta > 0
            ? `<div class="rank-delta rank-up">▲${m.rank_delta}</div>`
            : typeof m.rank_delta === "number" && m.rank_delta < 0
            ? `<div class="rank-delta rank-down">▼${Math.abs(m.rank_delta)}</div>`
            : "";
        const styleCell = `
          <div class="league-style-cell" title="${escapeHtml(m.style_summary || "")}">
            <div class="league-style-top">
              ${m.style_tag ? `<span class="style-pill">${escapeHtml(m.style_tag)}</span>` : ""}
              ${m.style_trait ? `<span class="trait-pill">${escapeHtml(m.style_trait)}</span>` : ""}
            </div>
            ${
              (m.top_sectors || []).length
                ? `<div class="league-style-secs">${m.top_sectors
                    .slice(0, 2)
                    .map((sec) => `<span class="sector-mini">${escapeHtml(sec)}</span>`)
                    .join("")}</div>`
                : ""
            }
          </div>
        `;
        const tierBadge = isTier1
          ? `<span class="badge badge-green">1군${m.tier1_rank ? ` #${m.tier1_rank}` : ""}</span>`
          : `<span class="badge badge-muted">2군</span>`;
        const slotBadge = isRisk
          ? `<span class="badge badge-yellow">🛡️ 리스크</span>`
          : `<span class="badge badge-blue">알파</span>`;
        const srcHint = m.source_type === "full" ? "심층" : m.source_type === "screening" ? "RSS" : "대기";
        const d5Cell =
          m.avg_d5_return !== null && m.avg_d5_return !== undefined
            ? `<span class="${priceTrendClass(m.avg_d5_return)}">${formatPct(m.avg_d5_return)}</span>`
            : `<span class="muted">—</span>`;
        const weightCell = isTier1
          ? `<span class="weight-pill ${m.tier1_rank === 1 ? "weight-gold" : ""}">${Number(m.weight || 1).toFixed(2)}x</span>`
          : `<span class="muted">—</span>`;
        const actionBtn = state.staticMode
          ? `<span class="muted" style="font-size:11px;">PC에서 관리</span>`
          : isTier1
          ? `<button type="button" class="btn btn-secondary btn-xs" data-toggle-tier="tier2" data-mgr="${escapeHtml(
              m.manager
            )}">⬇️ 2군</button>`
          : `<button type="button" class="btn btn-accent btn-xs" data-toggle-tier="tier1" data-mgr="${escapeHtml(
              m.manager
            )}">⬆️ 1군 승격</button>`;

        return `
          <tr class="${state.scorecardMgr === m.manager ? "selected" : ""}" data-league-row="${escapeHtml(m.manager)}">
            <td class="num" style="font-weight:800;">${rankLabel}${deltaHtml}</td>
            <td>
              <button type="button" class="mgr-name-link mgr-name-link-sm" data-open-playlist="${escapeHtml(m.manager)}" title="${escapeHtml(m.manager)} 재생목록 및 최근 영상 보기">
                <strong>${escapeHtml(m.manager)}</strong>
                <span class="mgr-play-ico">▶</span>
              </button>
              <span class="muted" style="font-size:11px;margin-left:2px;">(${srcHint})</span>
            </td>
            <td>${styleCell}</td>
            <td>${tierBadge} ${slotBadge}</td>
            <td class="num" style="font-weight:800;">${m.tracked_count ? Number(m.composite_score || 0).toFixed(1) : "—"}</td>
            <td class="num">${
              m.tracked_count
                ? `${m.hit_rate.toFixed(1)}% <span class="muted" style="font-size:11px;">(${Number(
                    m.adjusted_hit_rate || 0
                  ).toFixed(1)}%)</span>`
                : "—"
            }</td>
            <td class="num ${priceTrendClass(m.avg_return)}" style="font-weight:700;">${
              m.tracked_count ? formatPct(m.avg_return) : "—"
            }</td>
            <td class="num">${d5Cell}</td>
            <td class="num price-down">${m.tracked_count ? formatPct(m.avg_mae || 0) : "—"}</td>
            <td class="num">${m.tracked_count}건</td>
            <td class="num">${weightCell}</td>
            <td>${actionBtn}</td>
          </tr>
        `;
      })
      .join("");

    leagueBody.querySelectorAll("tr[data-league-row]").forEach((tr) => {
      tr.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        const clicked = tr.dataset.leagueRow;
        state.scorecardMgr = state.scorecardMgr === clicked ? "all" : clicked;
        renderScorecard();
      });
    });

    leagueBody.querySelectorAll("button[data-open-playlist]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openManagerPlaylistModal(btn.dataset.openPlaylist);
      });
    });

    leagueBody.querySelectorAll("button[data-toggle-tier]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleManagerTier(btn.dataset.mgr, btn.dataset.toggleTier);
      });
    });
  }

  // 4) 섹터별 성적
  const secGrid = document.getElementById("scorecardSectorGrid");
  secGrid.innerHTML = (sc.by_sector || [])
    .slice(0, 12)
    .map(
      (s) => `
      <div class="scorecard-sector-card">
        <div class="sc-sec-top">
          <strong>${escapeHtml(s.sector)}</strong>
          <span class="${priceTrendClass(s.avg_return)}" style="font-weight:800;">${formatPct(s.avg_return)}</span>
        </div>
        <div class="muted" style="font-size:11.5px;">적중률 ${s.hit_rate.toFixed(1)}% (${s.hit_count}/${s.tracked_count}) · 대표 ${escapeHtml(
        s.top_pick?.name || "-"
      )}</div>
      </div>
    `
    )
    .join("");

  // 5) 매니저 필터 칩 (추적 종목이 있는 1군+2군 전체 매니저)
  const filterWrap = document.getElementById("scorecardMgrFilter");
  const mgrNames = ["all", ...allManagers.filter((m) => m.tracked_count > 0).map((m) => m.manager)];
  filterWrap.innerHTML = mgrNames
    .map(
      (n) => `
      <button class="chip ${state.scorecardMgr === n ? "active" : ""}" data-sc-filter="${escapeHtml(n)}">${
        n === "all" ? "전체 매니저" : escapeHtml(n)
      }</button>
    `
    )
    .join("");

  filterWrap.querySelectorAll("[data-sc-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.scorecardMgr = btn.dataset.scFilter;
      renderScorecard();
    });
  });

  // 6) 추천 종목 상세 성적 (1군+2군 통합)
  const allPicks = allManagers
    .filter((m) => state.scorecardMgr === "all" || m.manager === state.scorecardMgr)
    .flatMap((m) => m.picks || [])
    .sort((a, b) => b.return_pct - a.return_pct);

  const tbody = document.getElementById("scorecardDetailBody");
  tbody.innerHTML = allPicks
    .map((p) => {
      const ab = ACTION_BADGE[p.action] || ACTION_BADGE.buy;
      const d5Html =
        p.d5_return !== null && p.d5_return !== undefined
          ? `<span class="${priceTrendClass(p.d5_return)}">${formatPct(p.d5_return)}</span>`
          : `<span class="muted">—</span>`;
      const mfeMaeHtml = `<span class="price-up">${formatPct(p.mfe_pct || 0)}</span> / <span class="price-down">${formatPct(
        p.mae_pct || 0
      )}</span>`;
      const srcTag = p.source === "screening" ? `<span class="muted" style="font-size:10.5px;"> RSS</span>` : "";
      return `
        <tr data-sc-stock="${escapeHtml(p.name)}" style="cursor:pointer;">
          <td><strong>${escapeHtml(p.manager)}</strong>${srcTag}</td>
          <td><span class="stock-title">${escapeHtml(p.name)}</span> <span class="stock-ticker">${escapeHtml(p.ticker)}</span></td>
          <td style="color:var(--muted);font-size:12px;">${escapeHtml(p.sector || "-")}</td>
          <td style="font-size:12px;">${escapeHtml(p.rec_date)} <span class="muted">(${escapeHtml(p.ref_date.slice(5))})</span></td>
          <td><span class="badge ${ab.cls}">${ab.label}</span></td>
          <td class="num">${formatWon(p.ref_price)}</td>
          <td class="num">${formatWon(p.current_price)}</td>
          <td class="num">${d5Html}</td>
          <td class="num" style="font-size:11.5px;">${mfeMaeHtml}</td>
          <td class="num ${priceTrendClass(p.return_pct)}" style="font-weight:800;">${formatPct(p.return_pct)}</td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("tr[data-sc-stock]").forEach((tr) => {
    tr.addEventListener("click", () => {
      const name = tr.dataset.scStock;
      const sObj = (state.payload?.aggregated?.stocks || []).find((s) => s.name === name);
      openStockAnalysisModal(name, sObj?.ticker || "", sObj?.sector || "");
    });
  });
}

function _renderMplModalContent(info) {
  const titleEl = document.getElementById("mplTitle");
  const tagEl = document.getElementById("mplStyleTag");
  const linkEl = document.getElementById("mplYoutubeLink");
  const bodyEl = document.getElementById("mplBody");
  if (!bodyEl) return;

  if (titleEl) titleEl.textContent = `📺 ${info.manager} 재생목록 · 최근 영상`;
  if (tagEl) {
    if (info.style_tag) {
      tagEl.textContent = info.style_tag;
      tagEl.style.display = "";
    } else {
      tagEl.style.display = "none";
    }
  }
  if (linkEl) {
    if (info.playlist_url) {
      linkEl.href = info.playlist_url;
      linkEl.style.display = "";
    } else {
      linkEl.style.display = "none";
    }
  }

  const playlistsHtml =
    (info.playlists || []).length > 1
      ? `<div class="mpl-pl-links">${info.playlists
          .map(
            (pl) =>
              `<a href="${escapeHtml(pl.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-xs">📂 ${escapeHtml(
                pl.title
              )} ↗</a>`
          )
          .join("")}</div>`
      : "";

  const summaryHtml = info.style_summary
    ? `<div class="mpl-summary">${escapeHtml(info.style_summary)}</div>`
    : "";

  const videos = info.videos || [];
  const listHtml = videos.length
    ? `<div class="mpl-video-list">${videos
        .map((v) => {
          const stocksHtml = (v.stocks || [])
            .map(
              (s) =>
                `<button type="button" class="rec-stock-btn" data-mpl-stock="${escapeHtml(s.name)}" data-mpl-ticker="${escapeHtml(
                  s.ticker || ""
                )}">${escapeHtml(s.name)}</button>`
            )
            .join("");
          return `
            <div class="mpl-video-item">
              <a class="mpl-thumb" href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer">
                <img src="${escapeHtml(v.thumbnail || `https://i.ytimg.com/vi/${v.video_id}/mqdefault.jpg`)}" alt="${escapeHtml(
            v.title
          )}" loading="lazy" />
                <span class="mpl-play-overlay">▶</span>
              </a>
              <div class="mpl-vid-info">
                <div class="mpl-vid-meta">
                  <span class="badge badge-blue">${escapeHtml(v.date || "")}</span>
                  ${v.playlist_title ? `<span class="muted" style="font-size:11px;">${escapeHtml(v.playlist_title)}</span>` : ""}
                </div>
                <a class="mpl-vid-title" href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
            v.title
          )}</a>
                ${stocksHtml ? `<div class="rec-stocks" style="margin-top:4px;padding-top:0;">${stocksHtml}</div>` : ""}
              </div>
            </div>
          `;
        })
        .join("")}</div>`
    : `<div class="empty-box">최근 등록된 영상이 없습니다. 상단의 <strong>▶ 유튜브 재생목록 열기</strong> 버튼을 눌러 유튜브에서 직접 확인해 보세요.</div>`;

  bodyEl.innerHTML = `${summaryHtml}${playlistsHtml}${listHtml}`;

  bodyEl.querySelectorAll("button[data-mpl-stock]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const name = btn.dataset.mplStock;
      const ticker = btn.dataset.mplTicker || "";
      const sObj = (state.payload?.aggregated?.stocks || []).find((s) => s.name === name);
      closeManagerPlaylistModal();
      openStockAnalysisModal(name, ticker || sObj?.ticker || "", sObj?.sector || "");
    });
  });
}

function closeManagerPlaylistModal() {
  const modal = document.getElementById("managerPlaylistModal");
  if (modal) modal.style.display = "none";
}

async function openManagerPlaylistModal(managerName) {
  const modal = document.getElementById("managerPlaylistModal");
  const liveBadge = document.getElementById("mplLiveBadge");
  if (!modal) return;

  const cachedMap = state.payload?.manager_videos_map || {};
  const fallbackCfg = (state.payload?.managers_config || []).find((m) => m.name === managerName) || {};
  const initialInfo = cachedMap[managerName] || {
    manager: managerName,
    style_tag: fallbackCfg.style_tag || "",
    style_summary: fallbackCfg.role || "",
    playlist_url: fallbackCfg.youtube_playlist_url || "",
    playlists: fallbackCfg.youtube_playlist_url
      ? [{ title: managerName, url: fallbackCfg.youtube_playlist_url }]
      : [],
    videos: [],
  };

  modal.style.display = "flex";
  if (liveBadge) liveBadge.textContent = state.staticMode ? "저장된 최신 목록" : "실시간 RSS 확인 중...";
  _renderMplModalContent(initialInfo);

  if (state.staticMode) return;

  try {
    const res = await fetch(`/api/manager/videos?name=${encodeURIComponent(managerName)}`);
    const data = await res.json();
    if (data.ok) {
      if (liveBadge) liveBadge.textContent = `실시간 최신 ${data.videos?.length || 0}편`;
      _renderMplModalContent(data);
    } else if (liveBadge) {
      liveBadge.textContent = "캐시 목록 표시";
    }
  } catch {
    if (liveBadge) liveBadge.textContent = "캐시 목록 표시";
  }
}

document.getElementById("btnCloseMplModal")?.addEventListener("click", closeManagerPlaylistModal);
document.getElementById("managerPlaylistModal")?.addEventListener("click", (e) => {
  if (e.target.id === "managerPlaylistModal") closeManagerPlaylistModal();
});

function renderRecommendedVideos() {
  const rv = state.payload?.recommended_videos || { items: [], total_pool: 0, updated_at: "" };
  const metaEl = document.getElementById("recVidMeta");
  const grid = document.getElementById("recVidGrid");
  if (!grid) return;

  const filterWrap = document.getElementById("recVidFilter");
  if (filterWrap) {
    filterWrap.querySelectorAll("[data-rec-filter]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.recFilter === state.recVidFilter);
      btn.onclick = () => {
        state.recVidFilter = btn.dataset.recFilter;
        renderRecommendedVideos();
      };
    });
  }

  let items = rv.items || [];
  if (state.recVidFilter === "top10") {
    items = items.filter((v) => v.rank && v.rank <= 10);
  } else if (state.recVidFilter === "multi_stocks") {
    items = items.filter((v) => (v.stock_count || 0) >= 2);
  }

  if (metaEl) {
    metaEl.textContent = `최근 ${rv.recent_days || 10}일 전체 ${rv.total_pool || 0}편 중 ${items.length}편 엄선 · 갱신 ${rv.updated_at || "-"}`;
  }

  if (!items.length) {
    grid.innerHTML = `<div class="empty-box">조건에 맞는 추천 동영상이 없습니다. <strong>🏆 적중률 성적표</strong> 탭에서 <strong>📡 전체 25명 스크리닝</strong>을 실행해 주세요.</div>`;
    return;
  }

  grid.innerHTML = items
    .map((v) => {
      const rankBadge = v.rank
        ? `<span class="badge ${v.rank <= 5 ? "badge-yellow" : "badge-blue"}">${
            v.rank === 1 ? "🥇" : v.rank === 2 ? "🥈" : v.rank === 3 ? "🥉" : ""
          }#${v.rank}</span>`
        : "";
      const tierBadge =
        v.tier === "tier1"
          ? `<span class="badge badge-green">1군</span>`
          : `<span class="badge badge-muted">2군</span>`;
      const reasonsHtml = (v.reasons || [])
        .map((r) => `<span class="rec-reason-pill">${escapeHtml(r)}</span>`)
        .join("");
      const breakdownTxt = (v.score_breakdown || [])
        .map((b) => `${b.label} ${b.points > 0 ? "+" : ""}${b.points}`)
        .join(" · ");
      const reasonDescHtml = v.recommend_reason_text
        ? `<div class="rec-reason-desc">💡 ${escapeHtml(v.recommend_reason_text)}</div>`
        : "";
      const breakdownHtml = breakdownTxt
        ? `<div class="rec-breakdown" title="추천 점수 산출 내역">${escapeHtml(breakdownTxt)}</div>`
        : "";
      const stocksHtml = (v.stocks || [])
        .map(
          (s) =>
            `<button type="button" class="rec-stock-btn" data-rec-stock="${escapeHtml(s.name)}" data-rec-ticker="${escapeHtml(
              s.ticker || ""
            )}">${escapeHtml(s.name)}</button>`
        )
        .join("");
      return `
        <article class="rec-vid-card">
          <a class="rec-thumb-wrap" href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(breakdownTxt)}">
            <img src="${escapeHtml(v.thumbnail)}" alt="${escapeHtml(v.title)}" loading="lazy" />
            <span class="rec-score-badge">추천 ${Number(v.recommend_score || 0).toFixed(0)}점</span>
            <span class="rec-date-badge">${escapeHtml(v.date)}</span>
          </a>
          <div class="rec-vid-body">
            <div class="rec-vid-mgr">
              ${rankBadge} ${tierBadge}
              <strong>${escapeHtml(v.manager)}</strong>
              ${v.style_tag ? `<span class="style-pill">${escapeHtml(v.style_tag)}</span>` : ""}
              ${
                v.avg_return
                  ? `<span class="${priceTrendClass(v.avg_return)}" style="font-size:11px;font-weight:700;margin-left:auto;">평균 ${formatPct(
                      v.avg_return
                    )}</span>`
                  : ""
              }
            </div>
            <a class="rec-vid-title" href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
        v.title
      )}</a>
            ${reasonDescHtml}
            ${breakdownHtml}
            <div class="rec-reasons">${reasonsHtml}</div>
            ${stocksHtml ? `<div class="rec-stocks">${stocksHtml}</div>` : ""}
          </div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("button[data-rec-stock]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const name = btn.dataset.recStock;
      const ticker = btn.dataset.recTicker || "";
      const sObj = (state.payload?.aggregated?.stocks || []).find((s) => s.name === name);
      openStockAnalysisModal(name, ticker || sObj?.ticker || "", sObj?.sector || "");
    });
  });
}

async function runLeagueScreening() {
  const btn = document.getElementById("btnRunLeagueScreen");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ 전체 24명 스크리닝 중...";
  }
  try {
    const res = await fetch("/api/league/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days: 28 }),
    });
    const data = await res.json();
    if (data.ok && data.payload) {
      state.payload = data.payload;
      renderAll();
      alert(
        `전체 ${data.screening?.managers_scanned || 24}명 스크리닝 완료!\n추출 종목: ${
          data.screening?.total_picks_extracted || 0
        }건\n시세 갱신 및 1군 가중치가 자동 반영되었습니다.`
      );
    } else {
      alert("스크리닝 실패: " + (data.error || "알 수 없는 오류"));
    }
  } catch (err) {
    alert("스크리닝 중 오류: " + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "📡 전체 24명 스크리닝";
    }
  }
}

async function toggleManagerTier(managerName, targetTier) {
  const label = targetTier === "tier1" ? "1군 정예로 승격" : "2군 예선으로 강등";
  if (!confirm(`${managerName} 매니저를 ${label}하시겠습니까?\n(config/manager_pool.json 및 managers.json이 즉시 갱신됩니다.)`)) {
    return;
  }
  try {
    const res = await fetch("/api/league/toggle-tier", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ manager: managerName, tier: targetTier }),
    });
    const data = await res.json();
    if (data.ok && data.payload) {
      state.payload = data.payload;
      renderAll();
    } else {
      alert("변경 실패: " + (data.error || "알 수 없는 오류"));
    }
  } catch (err) {
    alert("요청 오류: " + err.message);
  }
}

function renderEvents(events) {
  const sorted = [...events].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  document.getElementById("eventsGrid").innerHTML = sorted
    .map((ev) => {
      const impCls =
        ev.importance === "high" ? "badge-red" : ev.importance === "medium" ? "badge-yellow" : "badge-muted";
      return `
        <div class="info-card">
          <h3>
            <span class="event-date">${escapeHtml(ev.date || "일정 미정")}</span>
            <span class="badge ${impCls}">${escapeHtml(ev.manager)} · ${escapeHtml(ev.importance.toUpperCase())}</span>
          </h3>
          <div style="font-weight:700;margin-bottom:6px;">${escapeHtml(ev.event)}</div>
          <div class="muted">${escapeHtml(ev.watch_points)}</div>
        </div>
      `;
    })
    .join("");

  document.getElementById("managerGrid").querySelectorAll("[data-open-playlist]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openManagerPlaylistModal(btn.dataset.openPlaylist);
    });
  });
}

function renderRules(rulesByMgr) {
  document.getElementById("rulesGrid").innerHTML = getActiveManagers().map((mgr) => {
    const item = rulesByMgr[mgr];
    if (!item) return "";
    return `
      <div class="info-card">
        <h3>
          <span>${escapeHtml(mgr)}</span>
          <span class="manager-date">${escapeHtml(item.date)}</span>
        </h3>
        <ul>
          ${item.rules.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}
        </ul>
      </div>
    `;
  }).join("");
}

async function fetchYoutubePlaylists() {
  const grid = document.getElementById("youtubeGrid");
  grid.innerHTML = `<div class="empty-box">5인 유튜브 재생목록 RSS를 불러오는 중...</div>`;
  try {
    const res = await fetch("/api/youtube");
    const data = await res.json();
    grid.innerHTML = (data.playlists || [])
      .map((pl) => {
        const body = pl.error
          ? `<div style="color:var(--red-text);font-size:12px;">불러오기 실패: ${escapeHtml(pl.error)}</div>`
          : `<ul class="yt-video-list">
              ${pl.videos
                .map(
                  (v) => `
                  <li>
                    <a href="${escapeHtml(v.url)}" target="_blank" rel="noopener">${escapeHtml(v.title)}</a>
                    <span class="yt-pub">${escapeHtml(v.published)}</span>
                  </li>`
                )
                .join("")}
            </ul>`;
        return `
          <div class="info-card">
            <h3>
              <span>${escapeHtml(pl.manager)}</span>
              <a href="${escapeHtml(pl.playlist_url)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--primary);text-decoration:none;">재생목록 열기 ↗</a>
            </h3>
            ${body}
          </div>
        `;
      })
      .join("");
    showToast("유튜브 5인 최신 영상 확인 완료");
  } catch (err) {
    grid.innerHTML = `<div class="empty-box">오류 발생: ${escapeHtml(err.message)}</div>`;
  }
}

function switchTab(tabName) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tabName));
  document.querySelectorAll(".mb-nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${tabName}`));
}

/* ---------- Mobile Drawer & Modal ---------- */
function openMobileCalDrawer() {
  document.getElementById("leftSidebar").classList.add("open");
  document.getElementById("drawerBackdrop").classList.add("open");
}

function closeMobileCalDrawer() {
  document.getElementById("leftSidebar").classList.remove("open");
  document.getElementById("drawerBackdrop").classList.remove("open");
}

document.getElementById("btnOpenMobileCal").addEventListener("click", openMobileCalDrawer);
document.getElementById("btnCloseMobileCal").addEventListener("click", closeMobileCalDrawer);
document.getElementById("drawerBackdrop").addEventListener("click", closeMobileCalDrawer);

document.getElementById("btnMobileTheme").addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme") || "dark";
  applyTheme(cur === "dark" ? "light" : "dark");
});

document.getElementById("btnMobileSync").addEventListener("click", runSyncNewBroadcasts);

document.querySelectorAll("#mobileBottomNav .mb-nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchTab(btn.dataset.tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});

document.getElementById("btnMobileInfo").addEventListener("click", async () => {
  const modal = document.getElementById("mobileModal");
  modal.classList.add("open");
  try {
    const res = await fetch("/api/network-info");
    const info = await res.json();
    document.getElementById("mobileUrlText").textContent = info.mobile_url;
  } catch {
    document.getElementById("mobileUrlText").textContent = window.location.href;
  }
});

document.getElementById("btnCloseMobileModal").addEventListener("click", () => {
  document.getElementById("mobileModal").classList.remove("open");
});

document.getElementById("mobileModal").addEventListener("click", (e) => {
  if (e.target.id === "mobileModal") {
    e.target.classList.remove("open");
  }
});

document.getElementById("btnCopyMobileUrl").addEventListener("click", async () => {
  const txt = document.getElementById("mobileUrlText").textContent;
  try {
    await navigator.clipboard.writeText(txt);
    showToast(`모바일 주소 복사 완료: ${txt}`);
  } catch {
    showToast(txt);
  }
});

/* ---------- Event Bindings ---------- */
document.getElementById("btnThemeLight").addEventListener("click", () => applyTheme("light"));
document.getElementById("btnThemeDark").addEventListener("click", () => applyTheme("dark"));

document.getElementById("calPrev").addEventListener("click", () => {
  state.calMonth -= 1;
  if (state.calMonth < 0) {
    state.calMonth = 11;
    state.calYear -= 1;
  }
  renderCalendar();
});

document.getElementById("calNext").addEventListener("click", () => {
  state.calMonth += 1;
  if (state.calMonth > 11) {
    state.calMonth = 0;
    state.calYear += 1;
  }
  renderCalendar();
});

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.getElementById("stockSearch").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderStockTable();
});

document.getElementById("sectorFilter").addEventListener("change", (e) => {
  state.filterSector = e.target.value;
  renderStockTable();
});

document.querySelectorAll("#signalChips .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#signalChips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.filterSignal = chip.dataset.filter;
    renderStockTable();
  });
});

document.getElementById("btnPublishGithub").addEventListener("click", async () => {
  const btn = document.getElementById("btnPublishGithub");
  btn.disabled = true;
  btn.textContent = "⏳ 배포 중...";
  try {
    const res = await fetch("/api/publish-github", { method: "POST" });
    const data = await res.json();
    if (data.ok) {
      const upd = data.updated?.length ? `${data.updated.length}개 파일 반영` : "변경 없음(최신)";
      showToast(`🚀 모바일 웹 배포 완료! (${upd}) — 약 1분 뒤 폰에 반영`);
    } else if (data.token_missing) {
      showToast("⚠️ config/github_token.txt에 GitHub 토큰을 먼저 넣어주세요.");
    } else {
      showToast(`배포 오류: ${JSON.stringify(data.errors || data.error)}`);
    }
  } catch (err) {
    showToast(`배포 실패: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = "🚀 모바일 웹 배포";
  }
});

document.getElementById("btnReaggregate").addEventListener("click", async () => {
  const res = await fetch("/api/reaggregate", { method: "POST" });
  const data = await res.json();
  if (data.ok) {
    state.payload = data.payload;
    renderAll();
    showToast("5인 JSON 캐시 재집계 완료!");
  }
});

async function runSyncNewBroadcasts() {
  switchTab("youtube");
  const box = document.getElementById("syncReportBox");
  const btns = [document.getElementById("btnSyncNew"), document.getElementById("btnSyncNewInTab")];
  btns.forEach((b) => {
    if (b) b.disabled = true;
  });

  box.style.display = "block";
  box.innerHTML = `<strong>⏳ 최근 7일 5인 재생목록 신규 방송 확인 및 자막 수집 중...</strong>`;

  try {
    const res = await fetch("/api/sync-new", { method: "POST" });
    const data = await res.json();
    const s = data.sync;

    const fetchedHtml = s.fetched_now.length
      ? `<div><strong>🆕 방금 수집된 자막 (${s.fetched_now.length}건)</strong><ul class="sync-list">${s.fetched_now
          .map(
            (v) =>
              `<li><code>${escapeHtml(v.date)}</code> <strong>${escapeHtml(v.manager)}</strong> — ${escapeHtml(
                v.title
              )} (${v.segments}구간)</li>`
          )
          .join("")}</ul></div>`
      : "";

    const pendingHtml = s.pending_cache.length
      ? `<div style="margin-top:8px;"><strong>📄 자막 수집 완료 · 캐시 추출 대기 (${s.pending_cache.length}건)</strong><ul class="sync-list">${s.pending_cache
          .map(
            (v) =>
              `<li><code>${escapeHtml(v.date)}</code> <strong>${escapeHtml(v.manager)}</strong> — ${escapeHtml(
                v.title
              )}</li>`
          )
          .join("")}</ul></div>`
      : "";

    const upcomingHtml = s.upcoming_or_failed.length
      ? `<div style="margin-top:8px;"><strong>🕒 예정 라이브 / 미수집 (${s.upcoming_or_failed.length}건)</strong><ul class="sync-list">${s.upcoming_or_failed
          .map(
            (v) =>
              `<li><code>${escapeHtml(v.date)}</code> <strong>${escapeHtml(v.manager)}</strong> — ${escapeHtml(
                v.title
              )} <span class="badge badge-yellow">${escapeHtml(v.reason)}</span></li>`
          )
          .join("")}</ul></div>`
      : "";

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <strong>✅ 신규 방송 자동 수집 결과 (${escapeHtml(s.range)})</strong>
        <span class="badge badge-green">종목명 정규화 사전 자동 적용</span>
      </div>
      <div class="sync-stats">
        <span class="kpi-pill">전체 확인<strong>${s.total_checked}건</strong></span>
        <span class="kpi-pill">캐시 완료<strong>${s.already_cached_count}건</strong></span>
        <span class="kpi-pill">방금 수집<strong>${s.fetched_now.length}건</strong></span>
        <span class="kpi-pill">예정/대기<strong>${s.upcoming_or_failed.length}건</strong></span>
      </div>
      ${fetchedHtml || pendingHtml || upcomingHtml || `<div class="muted">모든 최근 방송이 이미 JSON 캐시로 최신 상태입니다!</div>`}
    `;
    showToast(`신규 방송 확인 완료 (방금 수집 ${s.fetched_now.length}건)`);
  } catch (err) {
    box.innerHTML = `<strong style="color:var(--red-text);">수집 오류: ${escapeHtml(err.message)}</strong>`;
  } finally {
    btns.forEach((b) => {
      if (b) b.disabled = false;
    });
  }
}

async function runRefreshPrices() {
  const btns = [document.getElementById("btnRefreshPrices"), document.getElementById("btnRefreshPricesInTab")];
  btns.forEach((b) => {
    if (b) {
      b.disabled = true;
      b.textContent = "⏳ 시세 조회 중...";
    }
  });
  try {
    const res = await fetch("/api/refresh-prices", { method: "POST" });
    const data = await res.json();
    if (data.ok) {
      state.payload.prices = data.prices;
      state.payload.scorecard = data.scorecard;
      renderStockTable();
      if (state.selectedStock) selectStock(state.selectedStock);
      renderValueChain();
      renderScorecard();
      showToast(`💹 ${data.prices.count}개 종목 실시간 시세 갱신 완료 (${data.prices.updated_at.slice(11, 16)})`);
    }
  } catch (err) {
    showToast(`시세 갱신 실패: ${err.message}`);
  } finally {
    btns.forEach((b) => {
      if (b) {
        b.disabled = false;
        b.textContent = "💹 시세 갱신";
      }
    });
  }
}

document.getElementById("btnRefreshPrices")?.addEventListener("click", runRefreshPrices);
document.getElementById("btnRefreshPricesInTab")?.addEventListener("click", runRefreshPrices);
document.getElementById("btnRunLeagueScreen")?.addEventListener("click", runLeagueScreening);
document.getElementById("btnGoRecVideos")?.addEventListener("click", () => {
  switchTab("youtube");
});

document.getElementById("btnSyncNew").addEventListener("click", runSyncNewBroadcasts);
document.getElementById("btnSyncNewInTab").addEventListener("click", runSyncNewBroadcasts);

document.getElementById("btnYoutube").addEventListener("click", () => {
  switchTab("youtube");
  fetchYoutubePlaylists();
});

document.getElementById("btnFetchYoutubeNow").addEventListener("click", fetchYoutubePlaylists);

/* ---------- Thermometer Collapse ---------- */
function applyThermoCollapsed(collapsed) {
  const sec = document.getElementById("thermometerSection");
  const btn = document.getElementById("btnToggleThermo");
  sec.classList.toggle("collapsed", collapsed);
  btn.textContent = collapsed ? "▼ 펼치기" : "▲ 접기";
  localStorage.setItem("stock_selector_thermo_collapsed", collapsed ? "1" : "0");
}

document.getElementById("btnToggleThermo").addEventListener("click", () => {
  const isNowCollapsed = !document.getElementById("thermometerSection").classList.contains("collapsed");
  applyThermoCollapsed(isNowCollapsed);
});

// Init
applyTheme(localStorage.getItem("stock_selector_theme") || "dark");
applyThermoCollapsed(localStorage.getItem("stock_selector_thermo_collapsed") === "1");
loadDashboard();


/* ==================== STOCK DEEP ANALYSIS MODAL (006-GRADE + 012 5-MANAGER) ==================== */
let saState = {
  reqSeq: 0,
  name: "",
  ticker: "",
  sector: "",
  timeframe: "day",
};

function closeStockAnalysisModal() {
  const modal = document.getElementById("stockAnalysisModal");
  if (!modal) return;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

function renderSaTrafficLights(signals) {
  const wrap = document.getElementById("saTrafficLights");
  if (!wrap) return;
  if (!Array.isArray(signals) || !signals.length) {
    wrap.innerHTML = `<div class="sa-loading-inline">판단 신호등 데이터가 없습니다.</div>`;
    return;
  }
  const iconMap = { green: "🟢", yellow: "🟡", red: "🔴" };
  wrap.innerHTML = signals
    .map(
      (s) => `
      <div class="sa-light-box light-${escapeHtml(s.light || "yellow")}">
        <div class="sa-light-label">${escapeHtml(s.label || "")}</div>
        <div class="sa-light-status">${iconMap[s.light] || "⚪"} ${escapeHtml(s.status || "")}</div>
        <div class="sa-light-detail">${escapeHtml(s.detail || "")}</div>
      </div>`
    )
    .join("");
}

function renderSaOnePageBrief(brief) {
  const grid = document.getElementById("saOnePageBrief");
  const badge = document.getElementById("saBriefEngineBadge");
  const btnGen = document.getElementById("btnSaGenBrief");
  const btnForce = document.getElementById("btnSaForceBrief");
  if (!grid) return;

  if (!brief) {
    grid.style.display = "none";
    if (badge) {
      badge.className = "badge badge-muted";
      badge.textContent = "미생성";
    }
    if (btnGen) {
      btnGen.style.display = "";
      btnGen.disabled = false;
      btnGen.textContent = "✨ 상승 이유 1장 브리핑 생성";
    }
    if (btnForce) btnForce.style.display = "none";
    return;
  }

  grid.style.display = "grid";
  document.getElementById("saBriefCatalyst").textContent = brief.catalyst || "-";
  document.getElementById("saBriefContinuity").textContent = brief.continuity || "-";
  document.getElementById("saBriefNumbers").textContent = brief.numbers || "-";
  document.getElementById("saBriefRisks").textContent = brief.risks || "-";

  if (badge) {
    const eng = brief.source_engine || "summary";
    badge.className = eng.startsWith("gemini") ? "badge badge-green" : "badge badge-blue";
    badge.textContent = eng.startsWith("gemini") ? `Gemini AI (${brief.brief_date || "오늘"})` : `정량 요약 (${brief.brief_date || "오늘"})`;
  }
  if (btnGen) btnGen.style.display = "none";
  if (btnForce) {
    btnForce.style.display = state.isStaticMode ? "none" : "";
    btnForce.disabled = false;
  }
}

const SECTOR_STANCE_BADGE = {
  overweight: { label: "섹터 비중확대", cls: "badge-green" },
  positive: { label: "섹터 긍정", cls: "badge-teal" },
  neutral: { label: "섹터 중립", cls: "badge-muted" },
  take_profit: { label: "섹터 익절·경계", cls: "badge-yellow" },
  cautious: { label: "섹터 신중", cls: "badge-yellow" },
  negative: { label: "섹터 부정", cls: "badge-red" },
  avoid: { label: "섹터 회피", cls: "badge-red" },
};

function renderSaManagers(stockObj, tier1Opinions = null, isLoading = false) {
  const sec = document.getElementById("saManagersSection");
  const titleEl = document.getElementById("saManagersTitle");
  const strip = document.getElementById("saManagersStrip");
  const meta = document.getElementById("saManagersMeta");
  const footer = document.getElementById("saManagersFooter");
  if (!sec || !strip) return;

  sec.style.display = "";
  if (footer) {
    footer.style.display = "none";
    footer.innerHTML = "";
  }

  // 1) 서버(또는 스냅샷)에서 1군 전원 의견 데이터가 도착한 경우
  if (tier1Opinions && Array.isArray(tier1Opinions.managers)) {
    const t1Count = tier1Opinions.tier1_count || tier1Opinions.managers.length;
    const directMgrs = tier1Opinions.managers.filter((m) => m.status === "direct");
    const sectorMgrs = tier1Opinions.managers.filter((m) => m.status === "sector");
    const noneMgrs = tier1Opinions.managers.filter((m) => m.status === "none");

    if (titleEl) titleEl.textContent = `🎙️ 1군 ${t1Count}인 매니저 의견 · 방송 근거`;

    const metaParts = [];
    if (directMgrs.length) metaParts.push(`직접 언급 ${directMgrs.length}인`);
    if (sectorMgrs.length) metaParts.push(`동일 섹터 의견 ${sectorMgrs.length}인`);
    if (!directMgrs.length && !sectorMgrs.length) metaParts.push(`직접·섹터 언급 없음`);
    if (stockObj && typeof stockObj.score === "number" && stockObj.mention_count > 0) {
      const scoreText = stockObj.score > 0 ? `+${stockObj.score.toFixed(1)}` : stockObj.score.toFixed(1);
      metaParts.push(`합산 ${scoreText}점`);
    }
    if (meta) meta.textContent = metaParts.join(" · ");

    const cards = [];

    // 1-a) 직접 언급한 1군 매니저 카드
    directMgrs.forEach((m) => {
      const latest = m.direct_mentions?.[0];
      if (!latest) return;
      const ab = ACTION_BADGE[latest.action] || ACTION_BADGE.watch;
      const srcPill =
        latest.source === "full"
          ? `<span class="sa-mgr-src-pill full">정밀분석</span>`
          : `<span class="sa-mgr-src-pill rss">RSS감지</span>`;
      const histDates = (m.direct_mentions || [])
        .slice(1)
        .map((x) => (x.date || "").slice(5))
        .filter(Boolean);
      const histLine =
        m.mention_count_history > 1
          ? `<div class="sa-mgr-history">최근 ${m.mention_count_history}회 언급${histDates.length ? ` (이전: ${histDates.join(", ")})` : ""}</div>`
          : "";
      const linkHtml = latest.url
        ? `<a href="${escapeHtml(latest.url)}" target="_blank" rel="noopener" class="sa-mgr-link">영상 ↗</a>`
        : "";
      const thesisText = latest.thesis || latest.title || "방송에서 종목 언급";

      cards.push(`
        <div class="sa-mgr-mini is-direct">
          <div class="sa-mgr-mini-top">
            <strong>${escapeHtml(m.manager)} <span class="manager-date">${escapeHtml(latest.date || "")}</span></strong>
            <div class="sa-mgr-badges">
              ${srcPill}
              <span class="badge ${ab.cls}">${ab.label}</span>
            </div>
          </div>
          ${m.style_tag ? `<div class="sa-mgr-mini-sub">${escapeHtml(m.style_tag)}${linkHtml ? ` · ${linkHtml}` : ""}</div>` : ""}
          ${latest.price_notes ? `<div class="mention-price" style="margin-bottom:4px;">💡 ${escapeHtml(latest.price_notes)}</div>` : ""}
          <div class="sa-mgr-mini-thesis">${escapeHtml(thesisText)}</div>
          ${histLine}
        </div>`);
    });

    // 1-b) 직접 언급은 없으나 동일 섹터 의견이 있는 1군 매니저 카드
    sectorMgrs.forEach((m) => {
      const so = m.sector_opinion;
      if (!so) return;
      const sb = SECTOR_STANCE_BADGE[so.stance] || SECTOR_STANCE_BADGE.neutral;
      cards.push(`
        <div class="sa-mgr-mini is-sector">
          <div class="sa-mgr-mini-top">
            <strong>${escapeHtml(m.manager)} <span class="manager-date">${escapeHtml(so.date || "")}</span></strong>
            <span class="badge ${sb.cls}">${sb.label}</span>
          </div>
          <div class="sa-mgr-mini-sub">📌 ${escapeHtml(so.sector)} 섹터 의견${so.timeframe ? ` · ${escapeHtml(so.timeframe)}` : ""}</div>
          <div class="sa-mgr-mini-thesis">${escapeHtml(so.thesis || "")}</div>
        </div>`);
    });

    if (cards.length) {
      strip.innerHTML = cards.join("");
    } else {
      strip.innerHTML = `<div class="sa-loading-inline" style="grid-column:1/-1;">현재 1군 매니저 ${t1Count}인 중 최근 방송에서 이 종목·섹터를 언급한 내역이 없습니다.</div>`;
    }

    if (footer && noneMgrs.length) {
      footer.style.display = "";
      const namesText = noneMgrs
        .map((m) => `${escapeHtml(m.manager)}${m.latest_date ? `(${escapeHtml(m.latest_date.slice(5))})` : ""}`)
        .join(" · ");
      footer.innerHTML = `<span class="sa-mgr-unmentioned-label">미언급 1군 (${noneMgrs.length}인):</span> ${namesText}`;
    }
    return;
  }

  // 2) 초기 즉시 렌더(집계 종목인 경우) 또는 조회 중 상태
  const activeCount = (state.payload?.managers_config || []).length;
  if (titleEl && activeCount) {
    titleEl.textContent = `🎙️ 1군 ${activeCount}인 매니저 의견 · 방송 근거`;
  }

  if (stockObj && Array.isArray(stockObj.mentions) && stockObj.mentions.length) {
    const scoreText = stockObj.score > 0 ? `+${stockObj.score.toFixed(1)}` : stockObj.score.toFixed(1);
    if (meta) meta.textContent = `직접 언급 ${stockObj.mention_count}인 · 합산 점수 ${scoreText}`;
    strip.innerHTML = stockObj.mentions
      .map((m) => {
        const ab = ACTION_BADGE[m.action] || ACTION_BADGE.watch;
        return `
          <div class="sa-mgr-mini is-direct">
            <div class="sa-mgr-mini-top">
              <strong>${escapeHtml(m.manager)} <span class="manager-date">${escapeHtml(m.date)}</span></strong>
              <span class="badge ${ab.cls}">${ab.label}</span>
            </div>
            ${m.price_notes ? `<div class="mention-price" style="margin-bottom:4px;">💡 ${escapeHtml(m.price_notes)}</div>` : ""}
            <div class="sa-mgr-mini-thesis">${escapeHtml(m.thesis)}</div>
          </div>`;
      })
      .join("");
    return;
  }

  if (isLoading) {
    if (meta) meta.textContent = "조회 중...";
    strip.innerHTML = `<div class="sa-loading-inline" style="grid-column:1/-1;">1군 매니저 최근 방송·RSS·섹터 의견을 조회하는 중...</div>`;
  } else {
    if (meta) meta.textContent = "직접 언급 없음";
    strip.innerHTML = `<div class="sa-loading-inline" style="grid-column:1/-1;">1군 매니저 최근 방송에서 직접 언급된 내역이 없습니다.</div>`;
  }
}

function renderSaCandles(candleRes) {
  const maEl = document.getElementById("saMaPills");
  const chartEl = document.getElementById("saCandleChart");
  if (!chartEl) return;

  if (!candleRes || !candleRes.ok || !candleRes.candles?.close?.length) {
    if (maEl) maEl.innerHTML = "";
    chartEl.innerHTML = `<div class="sa-loading-inline">${escapeHtml(candleRes?.error || "차트 데이터를 불러올 수 없습니다.")}</div>`;
    return;
  }

  const ms = candleRes.ma_status || {};
  const pills = [];
  const tfUnit = candleRes.timeframe === "week" ? "주" : "일";
  [
    ["ma5", `5${tfUnit}선`, "#f59e0b"],
    ["ma10", `10${tfUnit}선`, "#ec4899"],
    ["ma20", `20${tfUnit}선`, "#22c55e"],
    ["ma60", `60${tfUnit}선`, "#60a5fa"],
  ].forEach(([k, label]) => {
    const m = ms[k];
    if (m && m.value) {
      const cls = m.above ? "good" : "neg";
      const sign = m.gap_pct >= 0 ? "+" : "";
      pills.push(`<span class="sa-pill ${cls}">${label} ${m.value.toLocaleString("ko-KR")} (${sign}${m.gap_pct}%)</span>`);
    }
  });
  if (ms.is_aligned) pills.push(`<span class="sa-pill good">✓ 정배열</span>`);
  if (ms.bearish_rejection) pills.push(`<span class="sa-pill warn">⚠️ 고점 윗꼬리 음봉 경계</span>`);
  if (maEl) maEl.innerHTML = pills.join("");

  const c = candleRes.candles;
  const n = c.close.length;
  const W = 560;
  const H = 225;
  const padL = 8;
  const padR = 54;
  const padT = 10;
  const priceH = 152;
  const volTop = 172;
  const volH = 38;
  const plotW = W - padL - padR;

  const allPriceVals = [
    ...c.high,
    ...c.low,
    ...(c.ma5 || []).filter((v) => v != null),
    ...(c.ma20 || []).filter((v) => v != null),
    ...(c.ma60 || []).filter((v) => v != null),
  ];
  const pMin = Math.min(...allPriceVals);
  const pMax = Math.max(...allPriceVals);
  const pSpan = pMax - pMin || 1;
  const vMax = Math.max(...c.volume, 1);

  const xOf = (i) => padL + ((i + 0.5) / n) * plotW;
  const yOf = (val) => padT + (1 - (val - pMin) / pSpan) * priceH;
  const barW = Math.max(2, Math.min(8, (plotW / n) * 0.68));

  // Grid lines & right price labels
  const gridParts = [];
  for (let g = 0; g <= 3; g++) {
    const frac = g / 3;
    const y = padT + frac * priceH;
    const val = Math.round(pMax - frac * pSpan);
    gridParts.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="2,3" stroke-width="0.8" />`
    );
    gridParts.push(
      `<text x="${W - padR + 4}" y="${(y + 3).toFixed(1)}" fill="var(--muted)" font-size="9.5">${val.toLocaleString("ko-KR")}</text>`
    );
  }

  // Candlesticks & Volume bars
  const candleParts = [];
  const volParts = [];
  for (let i = 0; i < n; i++) {
    const x = xOf(i);
    const o = c.open[i];
    const h = c.high[i];
    const l = c.low[i];
    const cl = c.close[i];
    const isUp = cl >= o;
    const col = isUp ? "var(--price-up)" : "var(--price-down)";
    const yH = yOf(h);
    const yL = yOf(l);
    const yO = yOf(o);
    const yC = yOf(cl);
    const bodyTop = Math.min(yO, yC);
    const bodyH = Math.max(1.2, Math.abs(yC - yO));
    const tip = `${c.dates[i]} | 시:${Math.round(o).toLocaleString()} 고:${Math.round(h).toLocaleString()} 저:${Math.round(l).toLocaleString()} 종:${Math.round(cl).toLocaleString()} | 거래량:${Math.round(c.volume[i]).toLocaleString()}`;

    candleParts.push(
      `<g><title>${tip}</title><line x1="${x.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${x.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${col}" stroke-width="1.1" /><rect x="${(x - barW / 2).toFixed(1)}" y="${bodyTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${bodyH.toFixed(1)}" fill="${col}" rx="0.5" /></g>`
    );

    const vh = Math.max(1, (c.volume[i] / vMax) * volH);
    volParts.push(
      `<rect x="${(x - barW / 2).toFixed(1)}" y="${(volTop + volH - vh).toFixed(1)}" width="${barW.toFixed(1)}" height="${vh.toFixed(1)}" fill="${col}" opacity="0.45" />`
    );
  }

  // MA Lines
  const maLine = (arr, color) => {
    if (!Array.isArray(arr)) return "";
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (arr[i] != null) pts.push(`${xOf(i).toFixed(1)},${yOf(arr[i]).toFixed(1)}`);
    }
    return pts.length > 1
      ? `<polyline fill="none" stroke="${color}" stroke-width="1.35" points="${pts.join(" ")}" />`
      : "";
  };

  // Date ticks
  const tickIdxs = [0, Math.floor(n / 2), n - 1];
  const dateTicks = tickIdxs
    .map((idx) => `<text x="${xOf(idx).toFixed(1)}" y="${H - 2}" fill="var(--muted)" font-size="9" text-anchor="${idx === 0 ? "start" : idx === n - 1 ? "end" : "middle"}">${c.dates[idx].slice(2)}</text>`)
    .join("");

  chartEl.innerHTML = `
    <div class="sa-chart-legend">
      <span><i style="background:#f59e0b"></i>MA5</span>
      <span><i style="background:#ec4899"></i>MA10</span>
      <span><i style="background:#22c55e"></i>MA20</span>
      <span><i style="background:#60a5fa"></i>MA60</span>
    </div>
    <svg class="sa-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      ${gridParts.join("")}
      ${volParts.join("")}
      ${candleParts.join("")}
      ${maLine(c.ma5, "#f59e0b")}
      ${maLine(c.ma10, "#ec4899")}
      ${maLine(c.ma20, "#22c55e")}
      ${maLine(c.ma60, "#60a5fa")}
      ${dateTicks}
    </svg>`;
}

function renderSaFlow(intel, taerin) {
  const kpiEl = document.getElementById("saFlowKpis");
  const chartEl = document.getElementById("saFlowChart");
  const oscWrap = document.getElementById("saOscGaugeWrap");
  if (!chartEl) return;

  const trends = intel?.deal_trends || [];
  const sum = intel?.deal_summary || {};
  const supply = taerin?.supply || null;
  const metaEl = document.getElementById("saFlowMeta");
  if (metaEl) metaEl.textContent = trends.length ? `최근 ${trends.length}거래일` : "수급 데이터 없음";

  const kpis = [];
  if (trends.length) {
    const f5 = sum.foreign_5d_eok || 0;
    const i5 = sum.inst_5d_eok || 0;
    const s5 = sum.sum_5d_eok || 0;
    kpis.push(`<span class="sa-pill ${f5 >= 0 ? "pos" : "neg"}">외인 5일 ${f5 >= 0 ? "+" : ""}${f5.toFixed(1)}억</span>`);
    kpis.push(`<span class="sa-pill ${i5 >= 0 ? "pos" : "neg"}">기관 5일 ${i5 >= 0 ? "+" : ""}${i5.toFixed(1)}억</span>`);
    kpis.push(`<span class="sa-pill ${s5 >= 0 ? "good" : "neg"}">양매수 합 ${s5 >= 0 ? "+" : ""}${s5.toFixed(1)}억</span>`);
  }
  if (supply && supply.rs_avg != null) {
    kpis.push(`<span class="sa-pill ${supply.is_rs70 ? "good" : ""}">006 RS 평균 ${Number(supply.rs_avg).toFixed(1)}</span>`);
  }
  if (kpiEl) kpiEl.innerHTML = kpis.join("");

  if (oscWrap && supply && supply.osc_pct != null) {
    oscWrap.style.display = "";
    const pct = Math.max(0, Math.min(100, Number(supply.osc_pct)));
    document.getElementById("saOscText").textContent = `${pct.toFixed(1)}% (${supply.osc_zone || "-"})`;
    document.getElementById("saOscMarker").style.left = `${pct}%`;
  } else if (oscWrap) {
    oscWrap.style.display = "none";
  }

  if (!trends.length) {
    chartEl.innerHTML = `<div class="sa-loading-inline">외국인·기관 수급 데이터가 없습니다.</div>`;
    return;
  }

  const W = 540;
  const H = 205;
  const padL = 10;
  const padR = 46;
  const padT = 14;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxAbs = Math.max(
    1,
    ...trends.flatMap((t) => [Math.abs(t.foreign_eok || 0), Math.abs(t.inst_eok || 0)])
  );
  const zeroY = padT + plotH / 2;
  const halfH = plotH / 2 - 4;
  const step = plotW / trends.length;
  const bw = Math.max(3, Math.min(11, step * 0.34));

  const bars = trends
    .map((t, idx) => {
      const cx = padL + (idx + 0.5) * step;
      const fh = (Math.abs(t.foreign_eok) / maxAbs) * halfH;
      const ih = (Math.abs(t.inst_eok) / maxAbs) * halfH;
      const fy = t.foreign_eok >= 0 ? zeroY - fh : zeroY;
      const iy = t.inst_eok >= 0 ? zeroY - ih : zeroY;
      const tip = `${t.date} | 외인: ${t.foreign_eok >= 0 ? "+" : ""}${t.foreign_eok}억 | 기관: ${t.inst_eok >= 0 ? "+" : ""}${t.inst_eok}억 | 외인비중: ${t.foreign_ratio || "-"}`;
      const showLbl = idx === 0 || idx === Math.floor(trends.length / 2) || idx === trends.length - 1;
      return `<g><title>${tip}</title>
        <rect x="${(cx - bw - 0.8).toFixed(1)}" y="${fy.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, fh).toFixed(1)}" fill="#f87171" rx="1" />
        <rect x="${(cx + 0.8).toFixed(1)}" y="${iy.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, ih).toFixed(1)}" fill="#38bdf8" rx="1" />
        ${showLbl ? `<text x="${cx.toFixed(1)}" y="${H - 5}" fill="var(--muted)" font-size="9" text-anchor="middle">${t.date.slice(5)}</text>` : ""}
      </g>`;
    })
    .join("");

  chartEl.innerHTML = `
    <div class="sa-chart-legend">
      <span><i style="background:#f87171"></i>외국인 (억원)</span>
      <span><i style="background:#38bdf8"></i>기관 (억원)</span>
    </div>
    <svg class="sa-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border)" stroke-width="1.2" />
      <text x="${W - padR + 4}" y="${padT + 8}" fill="var(--muted)" font-size="9">+${Math.round(maxAbs)}억</text>
      <text x="${W - padR + 4}" y="${(zeroY + 3).toFixed(1)}" fill="var(--muted)" font-size="9">0</text>
      <text x="${W - padR + 4}" y="${(padT + plotH).toFixed(1)}" fill="var(--muted)" font-size="9">-${Math.round(maxAbs)}억</text>
      ${bars}
    </svg>`;
}

function renderSaIntel(intel) {
  const p = intel?.price || {};
  const c = intel?.consensus || {};

  const priceEl = document.getElementById("saLivePrice");
  if (priceEl) {
    if (p.close) {
      const dir = p.direction === "RISING" ? "up" : p.direction === "FALLING" ? "down" : "";
      const arrow = p.direction === "RISING" ? "▲" : p.direction === "FALLING" ? "▼" : "";
      priceEl.className = `sa-live-pill ${dir}`;
      priceEl.textContent = `${p.close}원 (${arrow}${p.ratio || "0"}%)`;
    } else {
      priceEl.className = "sa-live-pill";
      priceEl.textContent = "시세 미제공";
    }
  }

  const consEl = document.getElementById("saConsensusPill");
  if (consEl) {
    if (c.target_price) {
      const up = c.upside_pct !== null && c.upside_pct !== undefined ? ` (${c.upside_pct >= 0 ? "+" : ""}${c.upside_pct}%)` : "";
      consEl.textContent = `목표가 ${c.target_price}원${up}`;
    } else {
      consEl.textContent = "컨센서스 없음";
    }
  }

  document.getElementById("saOverview").textContent =
    intel?.overview || intel?.error || "등록된 기업 개요가 없습니다. 상단 '네이버 증권'에서 확인해 주세요.";

  const chips = [];
  if (p.market_value) chips.push(`<span class="sa-pill">시총 ${escapeHtml(p.market_value)}</span>`);
  if (p.per) chips.push(`<span class="sa-pill">PER ${escapeHtml(p.per)}</span>`);
  if (p.pbr) chips.push(`<span class="sa-pill">PBR ${escapeHtml(p.pbr)}</span>`);
  if (p.high_52w) chips.push(`<span class="sa-pill">52주 최고 ${escapeHtml(p.high_52w)}원</span>`);
  if (p.low_52w) chips.push(`<span class="sa-pill">52주 최저 ${escapeHtml(p.low_52w)}원</span>`);
  if (p.foreign_ratio) chips.push(`<span class="sa-pill">외인 ${escapeHtml(p.foreign_ratio)}</span>`);
  if (p.dividend_yield) chips.push(`<span class="sa-pill">배당 ${escapeHtml(p.dividend_yield)}</span>`);
  if (c.recomm_label) chips.push(`<span class="sa-pill good">${escapeHtml(c.recomm_label)}</span>`);
  if (intel?.ir_note) chips.push(`<span class="sa-pill warn">IR: ${escapeHtml(intel.ir_note)}</span>`);
  document.getElementById("saValChips").innerHTML = chips.join("");

  const tags = intel?.momentum_tags || [];
  document.getElementById("saMomentumTags").innerHTML = tags.length
    ? tags.map((t) => `<span class="badge badge-blue">#${escapeHtml(t)}</span>`).join("")
    : `<span class="badge badge-muted">일반 종목</span>`;

  const bullets = intel?.momentum_bullets || [];
  document.getElementById("saMomentumBullets").innerHTML = bullets.length
    ? bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")
    : `<li>최근 감지된 주요 리포트/뉴스 모멘텀이 없습니다.</li>`;

  const news = intel?.news || [];
  document.getElementById("saNewsCount").textContent = `${news.length}건`;
  document.getElementById("saNewsList").innerHTML = news.length
    ? news
        .map(
          (n) => `
          <a class="sa-feed-item" href="${escapeHtml(n.url)}" target="_blank" rel="noopener">
            <div class="sa-feed-title">${escapeHtml(n.title)}</div>
            ${n.body ? `<div class="sa-feed-body">${escapeHtml(n.body)}</div>` : ""}
            <div class="sa-feed-meta"><span>${escapeHtml(n.office)}</span><span>${escapeHtml(n.datetime)}</span></div>
          </a>`
        )
        .join("")
    : `<div class="muted" style="font-size:12.5px;">최근 뉴스가 없습니다.</div>`;

  const reps = intel?.reports || [];
  document.getElementById("saReportCount").textContent = `${reps.length}건`;
  document.getElementById("saReportList").innerHTML = reps.length
    ? reps
        .map(
          (r) => `
          <a class="sa-feed-item" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">
            <div class="sa-feed-title">${escapeHtml(r.title)}</div>
            <div class="sa-feed-meta"><strong>${escapeHtml(r.broker)}</strong><span>${escapeHtml(r.date)}</span></div>
          </a>`
        )
        .join("")
    : `<div class="muted" style="font-size:12.5px;">최근 증권사 리포트가 없습니다.</div>`;

  const peers = intel?.peers || [];
  const peersEl = document.getElementById("saPeersList");
  if (peersEl) {
    peersEl.innerHTML = peers.length
      ? peers
          .map(
            (pr) => `
            <button type="button" class="sa-peer-btn" data-peer-code="${escapeHtml(pr.code)}" data-peer-name="${escapeHtml(pr.name)}">
              <div style="font-weight:700;font-size:13px;">${escapeHtml(pr.name)}</div>
              <div class="muted" style="font-size:11px;margin:2px 0;">${escapeHtml(pr.code)} · ${escapeHtml(pr.market_value || "")}</div>
              <div style="font-size:12px;font-weight:700;" class="${priceTrendClass(parseFloat(pr.ratio))}">
                ${escapeHtml(pr.close)}원 (${escapeHtml(pr.ratio)}%)
              </div>
            </button>`
          )
          .join("")
      : `<div class="muted" style="font-size:12.5px;">동종업종 비교 정보가 없습니다.</div>`;

    peersEl.querySelectorAll("button[data-peer-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openStockAnalysisModal(btn.dataset.peerName, btn.dataset.peerCode, saState.sector);
      });
    });
  }
}

function renderSaTaerin(taerin) {
  const mbSum = document.getElementById("saMyboxSummary");
  const mbWrap = document.getElementById("saMyboxTableWrap");
  const mbTbody = document.getElementById("saMyboxTbody");
  const mbEmpty = document.getElementById("saMyboxEmpty");
  const tgList = document.getElementById("saTgList");
  const tgCount = document.getElementById("saTgCount");

  if (!taerin || !taerin.available) {
    if (mbSum) mbSum.style.display = "none";
    if (mbWrap) mbWrap.style.display = "none";
    if (mbEmpty) {
      mbEmpty.style.display = "";
      mbEmpty.textContent = "006 태린이아빠 로컬 DB가 연결되지 않았습니다 (로컬 PC 환경에서 자동 연동).";
    }
    if (tgList) tgList.innerHTML = `<div class="muted" style="font-size:12.5px;">006 로컬 DB 미연결</div>`;
    return;
  }

  const mb = taerin.mybox || {};
  const upgrades = mb.upgrades || [];
  const reports = mb.reports || [];
  const backlog = mb.backlog;
  const accel = mb.accel;

  const chips = [];
  if (backlog) {
    chips.push(
      `<span class="sa-pill ${backlog.is_ath ? "good" : ""}">수주잔고 ${escapeHtml(backlog.latest_quarter || "")}: ${escapeHtml(backlog.latest_val)}${escapeHtml(backlog.unit || "")} (YoY ${backlog.yoy_pct ?? "-"}%${backlog.is_ath ? " · 신고가🔥" : ""})</span>`
    );
  }
  if (accel) {
    chips.push(
      `<span class="sa-pill good">가속모멘텀 #${accel.rank_no} (1M ${accel.r1m ?? "-"}% · 3M ${accel.r3m ?? "-"}%)</span>`
    );
  }
  if (mbSum) {
    mbSum.style.display = chips.length ? "flex" : "none";
    mbSum.innerHTML = chips.join("");
  }

  const rows = [];
  upgrades.forEach((u) => {
    const dual = u.is_dual_upgrade ? `<span class="badge badge-green">동시상향</span> ` : "";
    const nums = `영익 ${escapeHtml(u.op_action || "-")} (${u.op_chg_pct ?? "-"}%) / 목표가 ${escapeHtml(u.tp_action || "-")} ${u.tp_new ? escapeHtml(u.tp_new) : ""}`;
    rows.push(`<tr>
      <td>${dual}<br/><span class="muted">${escapeHtml(u.report_date || "")}</span></td>
      <td>${escapeHtml(u.broker || "")}</td>
      <td>${nums}</td>
      <td>${escapeHtml(u.reason || "")}${u.risk_note ? `<div class="muted" style="font-size:11px;margin-top:2px;">⚠ ${escapeHtml(u.risk_note)}</div>` : ""}</td>
    </tr>`);
  });
  reports.forEach((r) => {
    rows.push(`<tr>
      <td><span class="badge badge-blue">리포트</span><br/><span class="muted">${escapeHtml(r.report_date || "")}</span></td>
      <td>${escapeHtml(r.broker || "")}</td>
      <td>${escapeHtml(r.opinion || "-")} ${r.target_price ? `· 목표 ${escapeHtml(r.target_price)}` : ""}</td>
      <td><strong>${escapeHtml(r.title || "")}</strong>${r.summary ? `<div class="muted" style="font-size:11.5px;margin-top:2px;">${escapeHtml(r.summary)}</div>` : ""}</td>
    </tr>`);
  });

  if (rows.length) {
    if (mbTbody) mbTbody.innerHTML = rows.join("");
    if (mbWrap) mbWrap.style.display = "";
    if (mbEmpty) mbEmpty.style.display = "none";
  } else {
    if (mbWrap) mbWrap.style.display = "none";
    if (mbEmpty) {
      mbEmpty.style.display = "";
      mbEmpty.textContent = chips.length ? "상단 요약 외 추가 리포트/상향 내역은 없습니다." : "MYBOX DB에 이 종목의 최근 상향·리포트·수주잔고 내역이 없습니다.";
    }
  }

  const tgs = taerin.telegram || [];
  if (tgCount) tgCount.textContent = `${tgs.length}건`;
  if (tgList) {
    tgList.innerHTML = tgs.length
      ? tgs
          .map(
            (t) => `
            <div class="sa-feed-item">
              <div class="sa-feed-meta" style="margin-bottom:4px;">
                <span class="badge ${t.match_type === "종목" ? "badge-green" : "badge-muted"}">${escapeHtml(t.match_type)} 매칭</span>
                <span>${escapeHtml(t.posted_at)}</span>
              </div>
              <div class="sa-feed-body" style="margin:0;">${escapeHtml(t.content)}</div>
            </div>`
          )
          .join("")
      : `<div class="muted" style="font-size:12.5px;">저장된 텔레그램 메시지 중 관련 언급이 없습니다.</div>`;
  }
}

async function openStockAnalysisModal(stockName, ticker = "", sector = "") {
  const modal = document.getElementById("stockAnalysisModal");
  if (!modal) return;

  const stockObj = (state.payload?.aggregated?.stocks || []).find(
    (s) => s.name === stockName || (ticker && s.ticker === ticker)
  );
  const resolvedName = stockName || stockObj?.name || ticker;
  const resolvedTicker = ticker || stockObj?.ticker || "";
  const resolvedSector = sector || stockObj?.sector || "미분류";

  saState.reqSeq += 1;
  const mySeq = saState.reqSeq;
  saState.name = resolvedName;
  saState.ticker = resolvedTicker;
  saState.sector = resolvedSector;
  saState.timeframe = "day";

  // Header immediate paint
  document.getElementById("saName").textContent = resolvedName;
  document.getElementById("saTicker").textContent = resolvedTicker || "코드없음";
  document.getElementById("saSector").textContent = resolvedSector;
  const sigEl = document.getElementById("saSignal");
  if (sigEl) {
    if (stockObj) {
      const sig = SIGNAL_BADGE[stockObj.signal] || SIGNAL_BADGE.single_or_watch;
      sigEl.className = `badge ${sig.cls}`;
      sigEl.textContent = sig.label;
    } else {
      sigEl.className = "badge badge-muted";
      sigEl.textContent = "외부 비교 종목";
    }
  }
  const naverLink = document.getElementById("saNaverLink");
  if (naverLink) {
    naverLink.href = /^\d{6}$/.test(resolvedTicker)
      ? `https://finance.naver.com/item/main.naver?code=${resolvedTicker}`
      : `https://finance.naver.com/search/search.naver?query=${encodeURIComponent(resolvedName)}`;
  }

  // Reset UI sections
  document.getElementById("saLivePrice").className = "sa-live-pill";
  document.getElementById("saLivePrice").textContent = "시세 조회 중...";
  document.getElementById("saTrafficLights").innerHTML = `<div class="sa-loading-inline">4대 판단 기준 계산 중...</div>`;
  document.getElementById("saCandleChart").innerHTML = `<div class="sa-loading-inline">캔들차트를 불러오는 중...</div>`;
  document.getElementById("saFlowChart").innerHTML = `<div class="sa-loading-inline">수급 데이터를 불러오는 중...</div>`;
  document.getElementById("saMaPills").innerHTML = "";
  document.getElementById("saFlowKpis").innerHTML = "";
  document.getElementById("saOscGaugeWrap").style.display = "none";
  document.getElementById("saNewsList").innerHTML = `<div class="sa-loading-inline">최신 뉴스를 불러오는 중...</div>`;
  document.getElementById("saReportList").innerHTML = `<div class="sa-loading-inline">최신 리포트를 불러오는 중...</div>`;
  document.getElementById("saPokaraSummary").style.display = "none";
  document.getElementById("saPokaraTableWrap").style.display = "none";
  document.getElementById("saPokaraEmpty").style.display = "";
  document.getElementById("saPokaraEmpty").textContent =
    "[🟢 포카라 분석 불러오기]를 누르면 포카라 채널에서 이 종목(또는 업종) 최신 글을 검색해 핵심 투자포인트·리스크를 요약합니다.";
  document.getElementById("btnSaPokara").disabled = state.isStaticMode;
  document.getElementById("btnSaPokara").textContent = "🟢 포카라 분석 불러오기";

  document.querySelectorAll(".sa-tf-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tf === "day");
  });

  renderSaManagers(stockObj, null, !state.isStaticMode);
  renderSaOnePageBrief(null);

  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  document.getElementById("saModalBody").scrollTop = 0;

  if (state.isStaticMode) {
    const snap = state.staticBundle?.stock_snapshots?.[resolvedTicker] || null;
    if (snap) {
      renderSaManagers(stockObj, snap.tier1_opinions || null, false);
      renderSaTrafficLights(snap.judgment?.signals || []);
      renderSaOnePageBrief(snap.cached_brief || null);
      renderSaCandles(snap.candles);
      renderSaFlow(snap.intel, snap.taerin);
      renderSaIntel(snap.intel);
      renderSaTaerin(snap.taerin);
    } else {
      renderSaManagers(stockObj, null, false);
      document.getElementById("saTrafficLights").innerHTML =
        `<div class="sa-loading-inline">모바일 정적 웹(GitHub Pages) 모드입니다. 실시간 캔들·뉴스·MYBOX·포카라·AI 브리핑은 PC 로컬 앱에서 자동 조회됩니다.</div>`;
      document.getElementById("saCandleChart").innerHTML = `<div class="sa-loading-inline">PC 로컬 실행 시 실시간 차트 표시</div>`;
      document.getElementById("saFlowChart").innerHTML = `<div class="sa-loading-inline">PC 로컬 실행 시 실시간 수급 표시</div>`;
      document.getElementById("saNewsList").innerHTML = `<div class="sa-loading-inline">상단 '네이버 증권 ↗'에서 실시간 뉴스 확인</div>`;
      document.getElementById("saReportList").innerHTML = `<div class="sa-loading-inline">상단 '네이버 증권 ↗'에서 리포트 확인</div>`;
      document.getElementById("saMyboxEmpty").textContent = "PC 로컬 실행 시 006 MYBOX DB 자동 연동";
      document.getElementById("saTgList").innerHTML = `<div class="muted" style="font-size:12.5px;">PC 로컬 실행 시 006 텔레그램 DB 자동 연동</div>`;
    }
    return;
  }

  try {
    const qs = new URLSearchParams({
      ticker: resolvedTicker,
      name: resolvedName,
      sector: resolvedSector,
    });
    const res = await fetch(`/api/stock/analysis?${qs.toString()}`);
    const data = await res.json();
    if (mySeq !== saState.reqSeq) return;

    renderSaManagers(stockObj, data.tier1_opinions || null, false);
    renderSaTrafficLights(data.judgment?.signals || []);
    renderSaOnePageBrief(data.cached_brief || null);
    renderSaCandles(data.candles);
    renderSaFlow(data.intel, data.taerin);
    renderSaIntel(data.intel);
    renderSaTaerin(data.taerin);
  } catch (err) {
    if (mySeq !== saState.reqSeq) return;
    renderSaManagers(stockObj, null, false);
    document.getElementById("saTrafficLights").innerHTML =
      `<div class="sa-loading-inline" style="color:var(--red-text);">분석 데이터 조회 오류: ${escapeHtml(err.message)}</div>`;
  }
}

async function switchSaCandleTimeframe(tf) {
  if (state.isStaticMode || !saState.ticker) return;
  saState.timeframe = tf;
  document.querySelectorAll(".sa-tf-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tf === tf);
  });
  document.getElementById("saCandleChart").innerHTML = `<div class="sa-loading-inline">${tf === "week" ? "주봉" : "일봉"} 차트를 불러오는 중...</div>`;
  try {
    const res = await fetch(`/api/stock/candles?ticker=${encodeURIComponent(saState.ticker)}&timeframe=${encodeURIComponent(tf)}`);
    const data = await res.json();
    if (saState.timeframe !== tf) return;
    renderSaCandles(data);
  } catch (err) {
    document.getElementById("saCandleChart").innerHTML = `<div class="sa-loading-inline">차트 오류: ${escapeHtml(err.message)}</div>`;
  }
}

async function requestSaOnePageBrief(force = false) {
  if (state.isStaticMode) {
    showToast("AI 1장 브리핑 생성은 PC 로컬 모드에서 지원됩니다.");
    return;
  }
  const btnGen = document.getElementById("btnSaGenBrief");
  const btnForce = document.getElementById("btnSaForceBrief");
  const badge = document.getElementById("saBriefEngineBadge");
  if (btnGen) {
    btnGen.disabled = true;
    btnGen.textContent = "⏳ AI 1장 브리핑 생성 중...";
  }
  if (btnForce) btnForce.disabled = true;
  if (badge) {
    badge.className = "badge badge-yellow";
    badge.textContent = "분석 중...";
  }

  try {
    const res = await fetch("/api/stock/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticker: saState.ticker,
        name: saState.name,
        sector: saState.sector,
        force,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      renderSaOnePageBrief(data);
      showToast(data.cached ? "당일 캐시된 1장 브리핑을 불러왔습니다." : "✨ 상승 이유 1장 브리핑 생성 완료");
    } else {
      showToast(`브리핑 생성 실패: ${data.error || "알 수 없는 오류"}`);
      renderSaOnePageBrief(null);
    }
  } catch (err) {
    showToast(`브리핑 오류: ${err.message}`);
    renderSaOnePageBrief(null);
  }
}

async function requestSaPokara(force = false) {
  if (state.isStaticMode) {
    showToast("포카라 실시간 분석은 PC 로컬 모드에서 지원됩니다.");
    return;
  }
  const btn = document.getElementById("btnSaPokara");
  const empty = document.getElementById("saPokaraEmpty");
  const sumEl = document.getElementById("saPokaraSummary");
  const wrap = document.getElementById("saPokaraTableWrap");
  const tbody = document.getElementById("saPokaraTbody");
  const meta = document.getElementById("saPokaraMeta");

  btn.disabled = true;
  btn.textContent = "⏳ 포카라 검색 중... (10~20초)";
  if (empty) {
    empty.style.display = "";
    empty.textContent = "네이버 프리미엄 포카라 채널에서 최신 글을 검색·요약하는 중입니다...";
  }

  try {
    const qs = new URLSearchParams({ name: saState.name, sector: saState.sector });
    if (force) qs.set("force", "1");
    const res = await fetch(`/api/stock/pokara?${qs.toString()}`);
    const data = await res.json();

    if (!data.ok) {
      empty.textContent = `포카라 조회 실패: ${data.error || "오류"}`;
      return;
    }
    if (meta) {
      meta.textContent = `검색어: ${data.matched_query} · ${data.logged_in ? "✅ 로그인 세션 OK" : "미로그인(미리보기)"}`;
    }

    const arts = data.articles || [];
    if (!arts.length) {
      sumEl.style.display = "none";
      wrap.style.display = "none";
      empty.style.display = "";
      empty.innerHTML = `포카라 채널에서 '${escapeHtml(saState.name)}' 관련 글을 찾지 못했습니다. <a href="${escapeHtml(data.search_url)}" target="_blank" rel="noopener">직접 검색 ↗</a>`;
      return;
    }

    empty.style.display = "none";
    const feat = data.featured;
    if (feat && feat.summary) {
      const s = feat.summary;
      sumEl.style.display = "";
      sumEl.innerHTML = `
        <h4>📌 <a href="${escapeHtml(feat.url)}" target="_blank" rel="noopener">${escapeHtml(feat.title)}</a> <span class="muted" style="font-size:11.5px;">(${escapeHtml(feat.date || "")})</span></h4>
        ${data.paywalled ? `<div class="sa-pill warn" style="margin-bottom:6px;">구독 세션 만료/미리보기 상태 — 우측 상단 [🔑 네이버 로그인]을 눌러 로그인하면 전체 본문이 요약됩니다.</div>` : ""}
        ${s.lead ? `<p style="margin:0 0 6px;">${escapeHtml(s.lead)}</p>` : ""}
        ${s.highlights?.length ? `<strong>핵심 포인트</strong><ul>${s.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("")}</ul>` : ""}
        ${s.risks?.length ? `<strong style="display:block;margin-top:6px;color:var(--yellow-text);">주의/리스크</strong><ul>${s.risks.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>` : ""}
      `;
    } else {
      sumEl.style.display = "none";
    }

    wrap.style.display = "";
    tbody.innerHTML = arts
      .map(
        (a) => `
        <tr>
          <td class="muted">${escapeHtml(a.date || "-")}</td>
          <td><a href="${escapeHtml(a.href)}" target="_blank" rel="noopener">${escapeHtml(a.title)}</a></td>
          <td class="muted">${escapeHtml((a.snippet || "").slice(0, 110))}</td>
        </tr>`
      )
      .join("");
  } catch (err) {
    empty.textContent = `포카라 호출 오류: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = "🟢 포카라 분석 새로고침";
  }
}

let naverQrPollTimer = null;

function closeNaverQrModal(cancelBackend = true) {
  if (naverQrPollTimer) {
    clearInterval(naverQrPollTimer);
    naverQrPollTimer = null;
  }
  const modal = document.getElementById("naverQrModal");
  if (modal) modal.style.display = "none";
  if (cancelBackend && !state.isStaticMode) {
    fetch("/api/pokara/qr/cancel", { method: "POST" }).catch(() => {});
  }
}

async function startNaverQrFlow() {
  const modal = document.getElementById("naverQrModal");
  const msgEl = document.getElementById("naverQrMsg");
  const imgBox = document.getElementById("naverQrImgBox");
  const cWrap = document.getElementById("naverQrConfirmWrap");
  const cNum = document.getElementById("naverQrConfirmNum");
  const meta = document.getElementById("saPokaraMeta");
  if (!modal) return;

  if (naverQrPollTimer) {
    clearInterval(naverQrPollTimer);
    naverQrPollTimer = null;
  }

  modal.style.display = "flex";
  if (msgEl) msgEl.textContent = "네이버 QR 로그인 코드를 생성하는 중입니다 (약 3~5초)...";
  if (cWrap) cWrap.style.display = "none";
  if (imgBox) imgBox.innerHTML = `<div class="sa-loading-inline">⏳ QR 코드 불러오는 중...</div>`;

  try {
    const res = await fetch("/api/pokara/qr/start", { method: "POST" });
    const data = await res.json();
    if (!data.ok) {
      if (msgEl) msgEl.textContent = data.error || "QR 시작 실패";
      return;
    }
  } catch (err) {
    if (msgEl) msgEl.textContent = `QR 요청 오류: ${err.message}`;
    return;
  }

  const poll = async () => {
    try {
      const res = await fetch("/api/pokara/qr/status");
      const st = await res.json();
      if (msgEl && st.message) msgEl.textContent = st.message;

      if (st.confirm_num && cWrap && cNum) {
        cNum.textContent = st.confirm_num;
        cWrap.style.display = "";
      } else if (cWrap) {
        cWrap.style.display = "none";
      }

      if (st.qr_b64 && imgBox) {
        imgBox.innerHTML = `<img src="data:image/png;base64,${st.qr_b64}" alt="네이버 QR 로그인" class="naver-qr-img" />`;
      }

      if (st.state === "logged_in") {
        closeNaverQrModal(false);
        showToast("✅ 네이버 QR 로그인 완료! 포카라 전체 본문을 불러옵니다.");
        if (meta) meta.textContent = "✅ 로그인 세션 OK";
        await requestSaPokara(true);
      } else if (st.state === "error") {
        if (naverQrPollTimer) {
          clearInterval(naverQrPollTimer);
          naverQrPollTimer = null;
        }
        if (imgBox && !st.qr_b64) {
          imgBox.innerHTML = `<div class="sa-loading-inline" style="color:var(--red-text);">${escapeHtml(st.message || "QR 오류")}</div>`;
        }
      }
    } catch {
      // transient poll error ignored
    }
  };

  setTimeout(poll, 1200);
  naverQrPollTimer = setInterval(poll, 1800);
}

async function requestSaNaverLogin() {
  if (state.isStaticMode) {
    showToast("네이버 QR 로그인은 PC 로컬 모드에서 지원됩니다.");
    return;
  }
  await startNaverQrFlow();
}

document.getElementById("btnCloseNaverQr")?.addEventListener("click", () => closeNaverQrModal(true));
document.getElementById("btnCancelNaverQr")?.addEventListener("click", () => closeNaverQrModal(true));
document.getElementById("btnRetryNaverQr")?.addEventListener("click", () => startNaverQrFlow());
document.getElementById("naverQrModal")?.addEventListener("click", (e) => {
  if (e.target.id === "naverQrModal") closeNaverQrModal(true);
});

document.getElementById("btnCloseSaModal")?.addEventListener("click", closeStockAnalysisModal);
document.getElementById("stockAnalysisModal")?.addEventListener("click", (e) => {
  if (e.target.id === "stockAnalysisModal") closeStockAnalysisModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeStockAnalysisModal();
});
document.querySelectorAll(".sa-tf-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchSaCandleTimeframe(btn.dataset.tf));
});
document.getElementById("btnSaGenBrief")?.addEventListener("click", () => requestSaOnePageBrief(false));
document.getElementById("btnSaForceBrief")?.addEventListener("click", () => requestSaOnePageBrief(true));
document.getElementById("btnSaPokara")?.addEventListener("click", () => requestSaPokara(false));
document.getElementById("btnSaNaverLogin")?.addEventListener("click", requestSaNaverLogin);


/* ==================== GLOBAL STOCK SEARCH BAR ==================== */
(function initGlobalStockSearch() {
  const input = document.getElementById("globalStockSearch");
  const dropdown = document.getElementById("globalStockDropdown");
  const wrap = document.getElementById("globalSearchWrap");
  if (!input || !dropdown || !wrap) return;

  let timer = null;
  let items = [];
  let activeIdx = -1;
  let reqSeq = 0;

  function closeDrop() {
    dropdown.classList.remove("open");
    activeIdx = -1;
  }

  function pickItem(item) {
    if (!item) return;
    closeDrop();
    input.value = "";
    openStockAnalysisModal(item.name, item.code, item.sector || "");
  }

  function renderDrop() {
    if (!items.length) {
      dropdown.innerHTML = `<div class="gs-empty">일치하는 종목이 없습니다.</div>`;
      dropdown.classList.add("open");
      return;
    }
    dropdown.innerHTML = items
      .map(
        (it, idx) => `
        <button type="button" class="gs-item ${idx === activeIdx ? "active" : ""}" data-gs-idx="${idx}">
          <span class="gs-item-left">
            <span class="gs-item-name">${escapeHtml(it.name)}</span>
            <span class="stock-ticker">${escapeHtml(it.code)}</span>
          </span>
          <span class="gs-item-meta">${escapeHtml(it.sector || it.market || "")}</span>
        </button>`
      )
      .join("");
    dropdown.classList.add("open");
    dropdown.querySelectorAll("[data-gs-idx]").forEach((btn) => {
      btn.addEventListener("click", () => pickItem(items[Number(btn.dataset.gsIdx)]));
    });
  }

  async function doSearch(q) {
    const trimmed = q.trim();
    if (!trimmed) {
      closeDrop();
      return;
    }
    reqSeq += 1;
    const mySeq = reqSeq;

    if (state.isStaticMode) {
      const ql = trimmed.toLowerCase();
      const map = new Map();
      (state.payload?.aggregated?.stocks || []).forEach((s) => {
        if (s.name.toLowerCase().includes(ql) || (s.ticker || "").includes(ql)) {
          map.set(s.ticker || s.name, { code: s.ticker || "", name: s.name, sector: s.sector || "", market: "KRX" });
        }
      });
      Object.entries(state.payload?.prices?.prices || {}).forEach(([code, p]) => {
        if (p?.name && (p.name.toLowerCase().includes(ql) || code.includes(ql)) && !map.has(code)) {
          map.set(code, { code, name: p.name, sector: "", market: "KRX" });
        }
      });
      items = Array.from(map.values()).slice(0, 12);
      activeIdx = items.length ? 0 : -1;
      renderDrop();
      return;
    }

    try {
      const res = await fetch(`/api/stock/search?q=${encodeURIComponent(trimmed)}`);
      const data = await res.json();
      if (mySeq !== reqSeq) return;
      items = data.items || [];
      activeIdx = items.length ? 0 : -1;
      renderDrop();
    } catch {
      if (mySeq !== reqSeq) return;
      items = [];
      renderDrop();
    }
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => doSearch(input.value), 160);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      if (!items.length) return;
      e.preventDefault();
      activeIdx = (activeIdx + 1) % items.length;
      renderDrop();
    } else if (e.key === "ArrowUp") {
      if (!items.length) return;
      e.preventDefault();
      activeIdx = (activeIdx - 1 + items.length) % items.length;
      renderDrop();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIdx >= 0 && items[activeIdx]) {
        pickItem(items[activeIdx]);
      } else if (/^\d{6}$/.test(input.value.trim())) {
        pickItem({ code: input.value.trim(), name: input.value.trim(), sector: "" });
      }
    } else if (e.key === "Escape") {
      closeDrop();
      input.blur();
    }
  });

  document.addEventListener("click", (e) => {
    if (!wrap.contains(e.target)) closeDrop();
  });
})();

/* ---------- AI Q&A Assistant Tab (💬 질문하기) ---------- */
(function initAskAssistant() {
  const form = document.getElementById("askForm");
  const input = document.getElementById("askInput");
  const sendBtn = document.getElementById("btnAskSend");
  const clearBtn = document.getElementById("btnAskClear");
  const messagesEl = document.getElementById("askMessages");
  const engineBadge = document.getElementById("askEngineBadge");
  const sidebarBtn = document.getElementById("btnSidebarAsk");
  const suggWrap = document.getElementById("askSuggestions");
  if (!form || !input || !messagesEl) return;

  let askHistory = [];
  let isSending = false;

  function renderWelcome() {
    messagesEl.innerHTML = `
      <div class="ask-msg ask-msg-ai">
        <div class="ask-msg-meta"><strong>🤖 종목선정기 AI 어시스턴트</strong> · <span>대기 중</span></div>
        <div class="ask-msg-body md-report">
          <p>안녕하세요! 1군·2군 매니저 방송 근거, 리그 성적표, 섹터 컨센서스, 밸류체인 데이터를 바탕으로 궁금한 점을 바로 분석해 드립니다.</p>
          <p>위의 <strong>추천 질문 버튼</strong>을 눌러보거나, 아래 입력창에 매니저 이름·섹터·종목명을 넣어 자유롭게 질문해 보세요.</p>
        </div>
      </div>`;
  }

  function appendUserMsg(text) {
    const div = document.createElement("div");
    div.className = "ask-msg ask-msg-user";
    div.innerHTML = `
      <div class="ask-msg-meta"><strong>나</strong></div>
      <div class="ask-msg-body">${escapeHtml(text).replace(/\n/g, "<br>")}</div>`;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function appendLoadingMsg() {
    const div = document.createElement("div");
    div.className = "ask-msg ask-msg-ai ask-msg-loading";
    div.innerHTML = `
      <div class="ask-msg-meta"><strong>🤖 종목선정기 AI 어시스턴트</strong> · <span>분석 중...</span></div>
      <div class="ask-msg-body">1군 매니저 방송 근거·랭킹·섹터 데이터를 조회하고 있습니다...</div>`;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  function renderAiMsg(targetEl, data) {
    targetEl.classList.remove("ask-msg-loading");
    const isGemini = String(data.engine || "").startsWith("gemini");
    const engLabel = isGemini ? `✨ ${data.engine}` : "📊 자체 데이터 분석 엔진";
    if (engineBadge) {
      engineBadge.className = `badge ${isGemini ? "badge-green" : "badge-blue"}`;
      engineBadge.textContent = isGemini ? "Gemini AI 활성" : "데이터 분석 엔진";
    }

    const bodyHtml = typeof renderMarkdown === "function"
      ? renderMarkdown(data.answer_md || "")
      : `<p>${escapeHtml(data.answer_md || "")}</p>`;

    const stocks = Array.isArray(data.mentioned_stocks) ? data.mentioned_stocks : [];
    const chipsHtml = stocks.length
      ? `<div class="ask-stock-chips">
          <span class="ask-stock-chips-label">📊 심층분석 바로열기:</span>
          ${stocks
            .map((st) => {
              const chg = typeof st.change_pct === "number"
                ? ` <em class="${st.change_pct >= 0 ? "price-up" : "price-down"}">${st.change_pct >= 0 ? "+" : ""}${st.change_pct.toFixed(1)}%</em>`
                : "";
              return `<button type="button" class="ask-stock-chip" data-name="${escapeHtml(st.name)}" data-ticker="${escapeHtml(st.ticker || "")}" data-sector="${escapeHtml(st.sector || "")}">${escapeHtml(st.name)}${chg}</button>`;
            })
            .join("")}
        </div>`
      : "";

    const geminiHint = !isGemini && !state.isStaticMode
      ? `<div class="ask-engine-hint">💡 <code>.env</code>에 <code>GEMINI_API_KEY</code>를 설정하면 자연어 대화형 Gemini AI 모드가 자동으로 활성화됩니다.</div>`
      : "";

    targetEl.innerHTML = `
      <div class="ask-msg-meta"><strong>🤖 종목선정기 AI 어시스턴트</strong> · <span>${escapeHtml(engLabel)}</span></div>
      <div class="ask-msg-body md-report">${bodyHtml}</div>
      ${chipsHtml}
      ${geminiHint}`;

    targetEl.querySelectorAll(".ask-stock-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        openStockAnalysisModal(btn.dataset.name, btn.dataset.ticker, btn.dataset.sector);
      });
    });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function submitQuestion(rawText) {
    const q = (rawText || "").trim();
    if (!q || isSending) return;

    if (state.isStaticMode) {
      appendUserMsg(q);
      const loadingEl = appendLoadingMsg();
      renderAiMsg(loadingEl, {
        engine: "static_notice",
        answer_md: "모바일 정적 웹(GitHub Pages) 모드에서는 실시간 AI Q&A 서버가 동작하지 않습니다. PC 로컬 앱(`run_app.bat`)에서 이용해 주세요.",
        mentioned_stocks: [],
      });
      return;
    }

    isSending = true;
    input.value = "";
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = "분석 중...";
    }

    appendUserMsg(q);
    const loadingEl = appendLoadingMsg();

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history: askHistory.slice(-6) }),
      });
      const data = await res.json();
      if (!data.ok) {
        renderAiMsg(loadingEl, {
          engine: "error",
          answer_md: `⚠️ 답변 생성 중 오류가 발생했습니다: ${data.error || "알 수 없는 오류"}`,
          mentioned_stocks: [],
        });
      } else {
        renderAiMsg(loadingEl, data);
        askHistory.push({ role: "user", text: q });
        askHistory.push({ role: "ai", text: (data.answer_md || "").slice(0, 500) });
      }
    } catch (err) {
      renderAiMsg(loadingEl, {
        engine: "error",
        answer_md: `⚠️ 서버 통신 오류: ${err.message}`,
        mentioned_stocks: [],
      });
    } finally {
      isSending = false;
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.textContent = "질문 보내기 ↵";
      }
      input.focus();
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitQuestion(input.value);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submitQuestion(input.value);
    }
  });

  if (suggWrap) {
    suggWrap.querySelectorAll(".ask-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        submitQuestion(btn.dataset.q || btn.textContent);
      });
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      askHistory = [];
      renderWelcome();
      input.focus();
    });
  }

  if (sidebarBtn) {
    sidebarBtn.addEventListener("click", () => {
      switchTab("ask");
      if (typeof closeMobileCalDrawer === "function") closeMobileCalDrawer();
      setTimeout(() => input.focus(), 60);
    });
  }

  renderWelcome();
})();
