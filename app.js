const MANAGERS_ORDER = ["김준호", "최현덕", "이창원", "김태윤", "신광섭"];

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
  activeVcSector: "robot",
  filterSignal: "multi",
  filterSector: "all",
  search: "",
  selectedStock: null,
  calYear: 2026,
  calMonth: 11, // 0-indexed (11 = December)
  selectedDate: null,
};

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
  const calIdx = state.payload?.calendar_index || { daily_dates: {}, weekly_sundays: [] };
  const dailyMap = calIdx.daily_dates || {};
  const weeklySet = new Set(calIdx.weekly_sundays || []);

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
    const hasDaily = Boolean(dailyMap[dtStr]);
    const hasWeekly = isSunday && weeklySet.has(dtStr);
    const isSelected = state.selectedDate === dtStr;

    const cls = [
      "cal-cell",
      isSunday ? "sunday" : "",
      hasWeekly ? "has-weekly" : hasDaily ? "has-daily" : "",
      isSelected ? "selected" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const dots = [];
    if (hasDaily) dots.push(`<i class="dot dot-daily"></i>`);
    if (hasWeekly) dots.push(`<i class="dot dot-weekly"></i>`);

    cells.push(`
      <button class="${cls}" data-date="${dtStr}" data-sunday="${isSunday ? "1" : "0"}" title="${
      isSunday ? `${dtStr} (일요일 · 주간 브리핑)` : `${dtStr} (일간 브리핑)`
    }">
        <span>${day}</span>
        <span class="cal-dots">${dots.join("")}</span>
      </button>
    `);
  }

  const grid = document.getElementById("calGrid");
  grid.innerHTML = cells.join("");

  grid.querySelectorAll("button[data-date]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dt = btn.dataset.date;
      const isSun = btn.dataset.sunday === "1";
      selectCalendarDate(dt, isSun ? "weekly" : "daily", true);
    });
  });

  renderQuickDates();
}

function renderQuickDates() {
  const calIdx = state.payload?.calendar_index || { daily_dates: {}, weekly_sundays: [] };
  const items = [];

  (calIdx.weekly_sundays || []).forEach((sun) => {
    items.push({
      date: sun,
      kind: "weekly",
      label: `${sun} (일) 주간 통합`,
      badge: "주간",
      cls: "badge-weekly",
    });
  });

  Object.entries(calIdx.daily_dates || {}).forEach(([dt, mgrs]) => {
    items.push({
      date: dt,
      kind: "daily",
      label: `${dt} (${mgrs.join("·")})`,
      badge: "일간",
      cls: "badge-green",
    });
  });

  items.sort((a, b) => b.date.localeCompare(a.date));

  const list = document.getElementById("quickDatesList");
  list.innerHTML = items
    .map(
      (it) => `
      <button class="quick-date-btn ${state.selectedDate === it.date ? "active" : ""}" data-date="${it.date}" data-kind="${it.kind}">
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

  const calIdx = state.payload?.calendar_index || { daily_dates: {} };
  const mgrs = calIdx.daily_dates?.[dtStr];
  document.getElementById("calSelDate").textContent = `${dtStr} (${kind === "weekly" ? "일요일 · 주간" : "일간"})`;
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
    badge.textContent = "주간 통합 브리핑 (일요일)";
    badge.className = "badge badge-weekly";
  } else {
    badge.textContent = `일간 브리핑 (${briefing.date || ""})`;
    badge.className = "badge badge-green";
  }
  document.getElementById("briefingMeta").textContent = briefing.filename || "데이터 없음";
  document.getElementById("briefingBody").innerHTML = renderMarkdown(briefing.markdown || "");
}

/* ---------- Value Chain Map ---------- */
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

function renderValueChain() {
  if (!state.valueChains) return;
  const { legend = [], sectors = [] } = state.valueChains;
  if (!sectors.length) return;

  const stockLookup = Object.fromEntries(
    (state.payload?.aggregated?.stocks || []).map((s) => [s.name, s])
  );

  // Legend
  document.getElementById("vcLegend").innerHTML = legend
    .map(
      (l) => `
      <span class="vc-legend-item">
        <i class="vc-swatch ${escapeHtml(l.tier)}"></i>
        <span>${escapeHtml(l.label)}</span>
      </span>
    `
    )
    .join("");

  // Sector pills
  const pillsEl = document.getElementById("vcSectorPills");
  pillsEl.innerHTML = sectors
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

  const activeSec = sectors.find((s) => s.id === state.activeVcSector) || sectors[0];
  document.getElementById("vcSummaryBanner").innerHTML = `
    <div><strong>${escapeHtml(activeSec.name)}</strong> — ${escapeHtml(activeSec.summary)}</div>
    <span class="badge badge-blue">${escapeHtml(activeSec.badge || "")}</span>
  `;

  const canvas = document.getElementById("vcCanvas");
  canvas.innerHTML = (activeSec.groups || [])
    .map((g) => {
      const branchesHtml = (g.branches || [])
        .map((br) => {
          const itemsHtml = (br.items || [])
            .map((it) => {
              const live = stockLookup[it.name];
              let tagHtml = "";
              if (live) {
                const isWarn = live.signal === "conflict" || live.signal === "consensus_avoid" || live.score < 0;
                const sc = live.score > 0 ? `+${live.score.toFixed(1)}` : live.score.toFixed(1);
                tagHtml = `<span class="vc-5m-tag ${isWarn ? "warn" : ""}">${live.mention_count}인 ${sc}</span>`;
              }
              return `
                <div class="vc-node ${escapeHtml(it.tier)} ${live ? "clickable" : ""}" ${
                live ? `data-vc-stock="${escapeHtml(it.name)}" title="클릭하여 5인 교차 분석 보기"` : ""
              }>
                  <div class="vc-node-name">
                    <span>${escapeHtml(it.name)}</span>
                    ${tagHtml}
                  </div>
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
      state.filterSignal = "all";
      state.filterSector = "all";
      state.search = "";
      document.getElementById("stockSearch").value = "";
      document.getElementById("sectorFilter").value = "all";
      document.querySelectorAll("#signalChips .chip").forEach((c) => {
        c.classList.toggle("active", c.dataset.filter === "all");
      });
      switchTab("stocks");
      selectStock(name);
      showToast(`${name} — 5인 교차 분석으로 이동했습니다`);
    });
  });
}

/* ---------- Dashboard Core ---------- */
function applyStaticModeUI() {
  [
    "btnMobileInfo",
    "btnSyncNew",
    "btnPublishGithub",
    "btnReaggregate",
    "btnMobileSync",
    "btnSyncNewInTab",
    "btnFetchYoutubeNow",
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

  renderThermometer(aggregated.market_views, managers_config);
  populateSectorFilter(stocks);
  renderStockTable();
  renderEvents(aggregated.upcoming_events || []);
  renderRules(rules_by_manager || {});

  if (!state.selectedDate && calendar_index?.default_date) {
    state.selectedDate = calendar_index.default_date;
    const [y, m] = state.selectedDate.split("-").map(Number);
    state.calYear = y;
    state.calMonth = m - 1;
    renderBriefing(default_briefing);
    document.getElementById("calSelDate").textContent = `${state.selectedDate} (${
      default_briefing.kind === "weekly" ? "일요일 · 주간" : "일간"
    })`;
    document.getElementById("calSelDesc").textContent =
      default_briefing.kind === "weekly"
        ? "해당 주간의 5인 통합 브리핑을 표시 중입니다."
        : "해당 날짜의 일간 브리핑을 표시 중입니다.";
    const mobLabel = document.getElementById("mobileCalLabel");
    if (mobLabel) {
      mobLabel.textContent = `${state.selectedDate.slice(5)} (${default_briefing.kind === "weekly" ? "주간" : "일간"})`;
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

  const ordered = MANAGERS_ORDER.map((name) => views.find((v) => v.manager === name)).filter(Boolean);
  document.getElementById("managerGrid").innerHTML = ordered
    .map((v) => {
      const st = STANCE_META[v.stance] || STANCE_META.neutral;
      const cfg = cfgMap[v.manager] || {};
      const isBear = v.stance === "bearish" || v.stance === "cautious_bearish";
      return `
        <div class="manager-card ${isBear ? "bearish" : ""}">
          <div class="manager-card-top">
            <div>
              <span class="manager-name">${escapeHtml(v.manager)}</span>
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
  const rows = getFilteredStocks();
  const tbody = document.getElementById("stockTableBody");

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:28px;color:var(--muted);">조건에 맞는 종목이 없습니다.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((s) => {
      const sig = SIGNAL_BADGE[s.signal] || SIGNAL_BADGE.single_or_watch;
      const scoreCls = s.score > 0 ? "score-pos" : s.score < 0 ? "score-neg" : "score-zero";
      const scoreText = s.score > 0 ? `+${s.score.toFixed(1)}` : s.score.toFixed(1);
      const mentionByMgr = Object.fromEntries(s.mentions.map((m) => [m.manager, m]));
      const isSelected = state.selectedStock === s.name;

      const mgrCells = MANAGERS_ORDER.map((mgr) => {
        const m = mentionByMgr[mgr];
        if (!m) return `<td style="color:var(--muted);opacity:0.4;">—</td>`;
        const ab = ACTION_BADGE[m.action] || ACTION_BADGE.watch;
        return `<td><span class="badge ${ab.cls}">${ab.label}</span></td>`;
      }).join("");

      return `
        <tr class="${isSelected ? "selected" : ""}" data-stock="${escapeHtml(s.name)}">
          <td>
            <span class="stock-title">${escapeHtml(s.name)}</span>
            ${s.ticker ? `<span class="stock-ticker">${escapeHtml(s.ticker)}</span>` : ""}
          </td>
          <td style="color:var(--muted);font-size:12px;">${escapeHtml(s.sector)}</td>
          <td class="num ${scoreCls}">${scoreText}</td>
          <td><span class="badge ${sig.cls}">${sig.label}</span></td>
          ${mgrCells}
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("tr[data-stock]").forEach((tr) => {
    tr.addEventListener("click", () => {
      selectStock(tr.dataset.stock);
      if (window.innerWidth <= 1200) {
        document.getElementById("stockDetail").scrollIntoView({ behavior: "smooth", block: "start" });
      }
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

  drawer.innerHTML = `
    <div class="detail-header">
      <div>
        <h3>${escapeHtml(stock.name)} ${stock.ticker ? `<span class="stock-ticker">${escapeHtml(stock.ticker)}</span>` : ""}</h3>
        <div class="subtitle">${escapeHtml(stock.sector)} · 언급 ${stock.mention_count}인 · 점수 ${scoreText}</div>
      </div>
      <span class="badge ${sig.cls}">${sig.label}</span>
    </div>
    ${stock.mentions
      .map((m) => {
        const ab = ACTION_BADGE[m.action] || ACTION_BADGE.watch;
        return `
          <div class="mention-card">
            <div class="mention-top">
              <strong>${escapeHtml(m.manager)} <span class="manager-date">${escapeHtml(m.date)}</span></strong>
              <span class="badge ${ab.cls}">${ab.label}</span>
            </div>
            ${m.price_notes ? `<div class="mention-price">💡 ${escapeHtml(m.price_notes)}</div>` : ""}
            <div class="mention-thesis">${escapeHtml(m.thesis)}</div>
          </div>
        `;
      })
      .join("")}
  `;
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
}

function renderRules(rulesByMgr) {
  document.getElementById("rulesGrid").innerHTML = MANAGERS_ORDER.map((mgr) => {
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
