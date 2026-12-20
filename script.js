// =========================================================
// 로또 대박 - Supabase 연동 + 오프라인 캐시(PWA)
// =========================================================

const CACHE_SETTINGS_KEY = "lottoDaebak.settings.cache";
const CACHE_WINNINGS_KEY = "lottoDaebak.winnings.cache";
const QUEUE_KEY = "lottoDaebak.pendingQueue";
const LEGACY_SETTINGS_KEY = "lottoDaebak.settings";
const LEGACY_WINNINGS_KEY = "lottoDaebak.winnings";
const BACKUP_WINNINGS_KEY = "lottoDaebak.winnings.backup";

const DEFAULT_SETTINGS = {
  startDate: "2026-01-26", // 첫 구매일 (월요일)
  weeklyAmount: 10000,
};

const IS_CONFIGURED =
  typeof SUPABASE_URL === "string" &&
  typeof SUPABASE_ANON_KEY === "string" &&
  !SUPABASE_URL.includes("YOUR_PROJECT_ID") &&
  !SUPABASE_ANON_KEY.includes("YOUR_ANON_PUBLIC_KEY");

const sb = IS_CONFIGURED && window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

// ---------- 유틸 ----------
function formatWon(amount) {
  return amount.toLocaleString("ko-KR") + "원";
}

function toDateOnly(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatDateDot(dateStr) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function makeTempId() {
  return "tmp_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// 시작일(월요일)부터 오늘까지 몇 번 구매했는지 계산
function countPurchases(startDateStr, todayDate) {
  const start = toDateOnly(new Date(startDateStr));
  const today = toDateOnly(todayDate);
  if (today < start) return 0;
  const diffDays = Math.floor((today - start) / 86400000);
  return Math.floor(diffDays / 7) + 1;
}

// ---------- 로컬 캐시 (오프라인 대비) ----------
function readCache(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function writeCache(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalizeWinning(entry) {
  const win_date = entry.win_date || entry.date;
  const amount = Number(entry.amount) || 0;
  const lottery_type = entry.lottery_type || entry.type || "로또 6/45";
  if (!win_date || amount <= 0) return null;
  return {
    id: entry.id || makeTempId(),
    win_date,
    amount,
    lottery_type,
    pending: !!entry.pending || String(entry.id || "").startsWith("tmp_"),
  };
}

function collectLocalWinnings() {
  const sources = [
    readCache(CACHE_WINNINGS_KEY, []),
    readCache(LEGACY_WINNINGS_KEY, []),
    readCache(BACKUP_WINNINGS_KEY, []),
  ];

  // 오프라인 큐에 남아 있는 추가 요청도 복구
  for (const op of getQueue()) {
    if (op.type === "insertWinning" && op.entry) {
      sources.push([{ id: op.tempId, ...op.entry, pending: true }]);
    }
  }

  const byKey = new Map();
  for (const list of sources) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const entry = normalizeWinning(raw);
      if (!entry) continue;
      const key = `${entry.win_date}|${entry.amount}|${entry.id}`;
      if (!byKey.has(key)) byKey.set(key, entry);
    }
  }
  return [...byKey.values()];
}

function collectLocalSettings() {
  const cached = readCache(CACHE_SETTINGS_KEY, null);
  if (cached?.startDate) return cached;
  const legacy = readCache(LEGACY_SETTINGS_KEY, null);
  if (legacy?.startDate) return legacy;
  return { ...DEFAULT_SETTINGS };
}

function persistLocalWinnings(list) {
  writeCache(CACHE_WINNINGS_KEY, list);
  if (list.length > 0) writeCache(BACKUP_WINNINGS_KEY, list);
}

function getQueue() {
  return readCache(QUEUE_KEY, []);
}

function setQueue(queue) {
  writeCache(QUEUE_KEY, queue);
}

function enqueue(op) {
  const queue = getQueue();
  if (op.type === "upsertSettings") {
    // 설정 변경은 최신 값 하나만 유지하면 충분
    const filtered = queue.filter((q) => q.type !== "upsertSettings");
    filtered.push(op);
    setQueue(filtered);
  } else {
    queue.push(op);
    setQueue(queue);
  }
}

// ---------- 상태 ----------
let settings = collectLocalSettings();
let winnings = collectLocalWinnings();
if (winnings.length > 0) persistLocalWinnings(winnings);
writeCache(CACHE_SETTINGS_KEY, settings);

// ---------- DOM ----------
const configBanner = document.getElementById("configBanner");

const totalPurchaseEl = document.getElementById("totalPurchase");
const purchaseCountEl = document.getElementById("purchaseCount");
const weeklyAmountDisplayEl = document.getElementById("weeklyAmountDisplay");
const startDateDisplayEl = document.getElementById("startDateDisplay");

const settingsToggle = document.getElementById("settingsToggle");
const settingsPanel = document.getElementById("settingsPanel");
const startDateInput = document.getElementById("startDateInput");
const weeklyAmountInput = document.getElementById("weeklyAmountInput");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");

const summaryPurchaseEl = document.getElementById("summaryPurchase");
const summaryWinningEl = document.getElementById("summaryWinning");
const netValueEl = document.getElementById("netValue");

const winningForm = document.getElementById("winningForm");
const winningTypeInput = document.getElementById("winningType");
const winningDateInput = document.getElementById("winningDate");
const winningAmountInput = document.getElementById("winningAmount");
const totalWinningEl = document.getElementById("totalWinning");
const winningListEl = document.getElementById("winningList");
const emptyMessageEl = document.getElementById("emptyMessage");

// ---------- 렌더링 ----------
function renderPurchase() {
  const today = new Date();
  const count = countPurchases(settings.startDate, today);
  const total = count * settings.weeklyAmount;

  totalPurchaseEl.textContent = total.toLocaleString("ko-KR");
  purchaseCountEl.textContent = `${count}회`;
  weeklyAmountDisplayEl.textContent = formatWon(settings.weeklyAmount);
  startDateDisplayEl.textContent = formatDateDot(settings.startDate);

  startDateInput.value = settings.startDate;
  weeklyAmountInput.value = settings.weeklyAmount;

  return total;
}

function renderWinnings() {
  winningListEl.innerHTML = "";

  const sorted = [...winnings].sort((a, b) => new Date(b.win_date) - new Date(a.win_date));

  emptyMessageEl.classList.toggle("hidden", sorted.length !== 0);

  for (const entry of sorted) {
    const li = document.createElement("li");
    li.className = "winning-item" + (entry.pending ? " pending" : "");
    const typeLabel = entry.lottery_type || "로또 6/45";
    li.innerHTML = `
      <div class="item-info">
        <span class="item-type">${typeLabel}</span>
        <span class="item-date">${formatDateDot(entry.win_date)}${entry.pending ? " · 대기중" : ""}</span>
      </div>
      <span class="item-amount">${formatWon(entry.amount)}</span>
      <button class="delete-btn" data-id="${entry.id}" title="삭제">✕</button>
    `;
    winningListEl.appendChild(li);
  }

  const total = winnings.reduce((sum, w) => sum + w.amount, 0);
  totalWinningEl.textContent = formatWon(total);

  return total;
}

function renderSummary(totalPurchase, totalWinning) {
  summaryPurchaseEl.textContent = formatWon(totalPurchase);
  summaryWinningEl.textContent = formatWon(totalWinning);

  const net = totalWinning - totalPurchase;
  const isPositive = net >= 0;
  const sign = net > 0 ? "+" : net < 0 ? "-" : "";
  netValueEl.textContent = sign + Math.abs(net).toLocaleString("ko-KR");
  netValueEl.classList.toggle("positive", isPositive);
  netValueEl.classList.toggle("negative", !isPositive);
  const netResultEl = document.getElementById("netResult");
  if (netResultEl) {
    netResultEl.classList.toggle("positive", isPositive);
    netResultEl.classList.toggle("negative", !isPositive);
  }
}

function renderAll() {
  const totalPurchase = renderPurchase();
  const totalWinning = renderWinnings();
  renderSummary(totalPurchase, totalWinning);
}

// ---------- Supabase 통신 ----------
async function fetchSettingsRemote() {
  const { data, error } = await sb.from("lotto_settings").select("*").eq("id", 1).single();
  if (error) throw error;
  return { startDate: data.start_date, weeklyAmount: data.weekly_amount };
}

async function fetchWinningsRemote() {
  const { data, error } = await sb
    .from("lotto_winnings")
    .select("*")
    .order("win_date", { ascending: false });
  if (error) throw error;
  return data;
}

async function upsertSettingsRemote(newSettings) {
  const { error } = await sb.from("lotto_settings").upsert({
    id: 1,
    start_date: newSettings.startDate,
    weekly_amount: newSettings.weeklyAmount,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

async function insertWinningRemote(entry) {
  const lottery_type = entry.lottery_type || "로또 6/45";
  const fullPayload = {
    win_date: entry.win_date,
    amount: entry.amount,
    lottery_type,
  };

  let { data, error } = await sb.from("lotto_winnings").insert(fullPayload).select().single();

  // lottery_type 컬럼이 아직 없으면 컬럼 없이 저장하고 타입은 로컬에 유지
  if (error && String(error.message || "").includes("lottery_type")) {
    ({ data, error } = await sb
      .from("lotto_winnings")
      .insert({ win_date: entry.win_date, amount: entry.amount })
      .select()
      .single());
    if (!error && data) data = { ...data, lottery_type };
  }

  if (error) throw error;
  return data;
}

async function deleteWinningRemote(id) {
  const { error } = await sb.from("lotto_winnings").delete().eq("id", id);
  if (error) throw error;
}

// ---------- 초기 로드 ----------
async function loadInitialData() {
  if (!IS_CONFIGURED) {
    renderAll();
    return;
  }

  // 화면에 먼저 로컬/복구 데이터 표시
  renderAll();

  try {
    const [remoteSettings, remoteWinnings] = await Promise.all([
      fetchSettingsRemote(),
      fetchWinningsRemote(),
    ]);

    // 원격이 비어 있고 로컬에 데이터가 있으면 → 로컬을 서버로 업로드 (덮어쓰기 방지)
    if (remoteWinnings.length === 0 && winnings.length > 0) {
      const uploaded = [];
      for (const entry of winnings) {
        try {
          const saved = await insertWinningRemote({
            win_date: entry.win_date,
            amount: entry.amount,
            lottery_type: entry.lottery_type || "로또 6/45",
          });
          uploaded.push(saved);
        } catch (err) {
          uploaded.push({ ...entry, pending: true });
          enqueue({
            type: "insertWinning",
            tempId: entry.id,
            entry: {
              win_date: entry.win_date,
              amount: entry.amount,
              lottery_type: entry.lottery_type || "로또 6/45",
            },
          });
        }
      }
      winnings = uploaded;
      persistLocalWinnings(winnings);
      settings = remoteSettings || settings;
      writeCache(CACHE_SETTINGS_KEY, settings);
    } else if (remoteWinnings.length > 0) {
      // 서버 데이터가 있으면 서버 기준으로 동기화
      settings = remoteSettings;
      winnings = remoteWinnings;
      writeCache(CACHE_SETTINGS_KEY, settings);
      persistLocalWinnings(winnings);
    } else {
      settings = remoteSettings || settings;
      writeCache(CACHE_SETTINGS_KEY, settings);
    }
  } catch (e) {
    console.warn("초기 데이터 로드 실패, 로컬 데이터 유지:", e.message);
  }

  renderAll();
  flushQueue();
}

// ---------- 오프라인 큐 동기화 ----------
let flushing = false;

async function flushQueue() {
  if (!IS_CONFIGURED || flushing || !navigator.onLine) return;
  const queue = getQueue();
  if (queue.length === 0) return;

  flushing = true;

  const remaining = [...queue];

  while (remaining.length > 0) {
    const op = remaining[0];
    try {
      if (op.type === "upsertSettings") {
        await upsertSettingsRemote(op.settings);
      } else if (op.type === "insertWinning") {
        const saved = await insertWinningRemote(op.entry);
        const idx = winnings.findIndex((w) => w.id === op.tempId);
        if (idx !== -1) {
          winnings[idx] = saved;
        }
        persistLocalWinnings(winnings);
      } else if (op.type === "deleteWinning") {
        await deleteWinningRemote(op.id);
      }
      remaining.shift();
      setQueue(remaining);
    } catch (e) {
      console.warn("동기화 실패, 나중에 재시도:", e.message);
      break;
    }
  }

  flushing = false;
  renderAll();
}

window.addEventListener("online", () => {
  flushQueue();
});

setInterval(() => {
  if (getQueue().length > 0) flushQueue();
}, 20000);

// ---------- 이벤트 ----------
settingsToggle.addEventListener("click", () => {
  settingsPanel.classList.toggle("hidden");
});

saveSettingsBtn.addEventListener("click", async () => {
  const newStartDate = startDateInput.value || DEFAULT_SETTINGS.startDate;
  const newWeeklyAmount = Number(weeklyAmountInput.value) || 0;

  settings = { startDate: newStartDate, weeklyAmount: newWeeklyAmount };
  writeCache(CACHE_SETTINGS_KEY, settings);
  settingsPanel.classList.add("hidden");
  renderAll();

  if (!IS_CONFIGURED) return;

  try {
    await upsertSettingsRemote(settings);
  } catch (e) {
    enqueue({ type: "upsertSettings", settings });
  }
});

winningForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const date = winningDateInput.value;
  const amount = Number(winningAmountInput.value);
  const lottery_type = winningTypeInput.value || "로또 6/45";

  if (!date || !amount || amount <= 0) return;

  winningForm.reset();
  winningDateInput.value = new Date().toISOString().slice(0, 10);
  winningTypeInput.value = "로또 6/45";

  const payload = { win_date: date, amount, lottery_type };

  if (!IS_CONFIGURED) {
    winnings.push({ id: makeTempId(), ...payload });
    persistLocalWinnings(winnings);
    renderAll();
    return;
  }

  const tempId = makeTempId();
  winnings.push({ id: tempId, ...payload, pending: true });
  persistLocalWinnings(winnings);
  renderAll();

  try {
    const saved = await insertWinningRemote(payload);
    const idx = winnings.findIndex((w) => w.id === tempId);
    if (idx !== -1) winnings[idx] = saved;
    persistLocalWinnings(winnings);
  } catch (err) {
    enqueue({ type: "insertWinning", tempId, entry: payload });
  }
  renderAll();
});

winningListEl.addEventListener("click", async (e) => {
  const btn = e.target.closest(".delete-btn");
  if (!btn) return;
  const id = btn.dataset.id;

  const wasTemp = id.startsWith("tmp_");
  winnings = winnings.filter((w) => w.id !== id);
  persistLocalWinnings(winnings);
  renderAll();

  if (!IS_CONFIGURED) return;

  if (wasTemp) {
    // 아직 서버에 없던 항목이면 큐에서도 제거
    setQueue(getQueue().filter((op) => !(op.type === "insertWinning" && op.tempId === id)));
    return;
  }

  try {
    await deleteWinningRemote(id);
  } catch (err) {
    enqueue({ type: "deleteWinning", id });
  }
});

// 홈 화면 설치 프롬프트 차단
window.addEventListener("beforeinstallprompt", (e) => e.preventDefault());

// ---------- 서비스 워커 등록 ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((err) => {
      console.warn("서비스 워커 등록 실패:", err);
    });
  });
}

// ---------- 초기화 ----------
(function init() {
  winningDateInput.value = new Date().toISOString().slice(0, 10);
  if (configBanner) configBanner.classList.toggle("hidden", IS_CONFIGURED);
  renderAll();
  loadInitialData();
})();
