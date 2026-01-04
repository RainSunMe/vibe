const STORAGE_KEY = "shift-calendar:view";

const ANCHOR = {
  date: { y: 2026, m: 0, d: 1 },
  cycleIndex: 3, // 0:白1 1:白2 2:夜1 3:夜2 4:休1 5:休2
};

const CYCLE = [
  { key: "day", label: "白班", detail: "白班（第 1 天）" },
  { key: "day", label: "白班", detail: "白班（第 2 天）" },
  { key: "night", label: "夜班", detail: "夜班（第 1 天）" },
  { key: "night", label: "夜班", detail: "夜班（第 2 天）" },
  { key: "rest", label: "休息", detail: "休息（第 1 天）" },
  { key: "rest", label: "休息", detail: "休息（第 2 天）" },
];

const weekdayText = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function toUtcMs(y, m, d) {
  return Date.UTC(y, m, d);
}

function daysBetween(dateA, dateB) {
  const a = toUtcMs(dateA.getFullYear(), dateA.getMonth(), dateA.getDate());
  const b = toUtcMs(dateB.getFullYear(), dateB.getMonth(), dateB.getDate());
  return Math.trunc((a - b) / 86400000);
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

function getShiftInfo(date) {
  const anchorDate = new Date(ANCHOR.date.y, ANCHOR.date.m, ANCHOR.date.d);
  const diff = daysBetween(date, anchorDate);
  const idx = mod(ANCHOR.cycleIndex + diff, CYCLE.length);
  return { ...CYCLE[idx], cycleIndex: idx };
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatIsoDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatMonthTitle(year, month) {
  return `${year}年${month + 1}月`;
}

function formatDetailDate(date) {
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const wd = weekdayText[date.getDay()];
  return `${mm}.${dd} ${wd}`;
}

function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getMonthMatrix(year, month) {
  const first = new Date(year, month, 1);
  const firstWeekday = first.getDay();
  const firstCell = new Date(year, month, 1 - firstWeekday);

  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(firstCell);
    d.setDate(firstCell.getDate() + i);
    cells.push(d);
  }
  return cells;
}

function readViewState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return null;
    if (typeof obj.year !== "number" || typeof obj.month !== "number") return null;
    return { year: obj.year, month: obj.month };
  } catch {
    return null;
  }
}

function writeViewState(year, month) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ year, month }));
  } catch {
    // ignore
  }
}

const els = {
  monthTitle: document.getElementById("monthTitle"),
  grid: document.getElementById("calendarGrid"),
  prev: document.getElementById("prevMonthBtn"),
  next: document.getElementById("nextMonthBtn"),
  today: document.getElementById("todayBtn"),
  detailTitle: document.getElementById("detailTitle"),
  detailDate: document.getElementById("detailDate"),
  detailShift: document.getElementById("detailShift"),
  detailMeta: document.getElementById("detailMeta"),
};

const now = new Date();
const saved = readViewState();

let viewYear = saved?.year ?? now.getFullYear();
let viewMonth = saved?.month ?? now.getMonth();
let selectedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());

function setView(year, month) {
  viewYear = year;
  viewMonth = month;
  writeViewState(viewYear, viewMonth);
  render();
}

function addMonths(year, month, delta) {
  const d = new Date(year, month, 1);
  d.setMonth(d.getMonth() + delta);
  return { year: d.getFullYear(), month: d.getMonth() };
}

function setSelected(date) {
  selectedDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  renderDetails();
  renderCalendarSelection();
}

function render() {
  els.monthTitle.textContent = formatMonthTitle(viewYear, viewMonth);
  renderCalendar();
  renderDetails();
}

function renderCalendar() {
  els.grid.innerHTML = "";

  const cells = getMonthMatrix(viewYear, viewMonth);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  for (const date of cells) {
    const inMonth = date.getMonth() === viewMonth;
    const shift = getShiftInfo(date);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `daycell${inMonth ? "" : " out"}`;
    btn.setAttribute("role", "gridcell");
    btn.dataset.iso = formatIsoDate(date);

    if (isSameDay(date, today)) btn.classList.add("today");
    if (isSameDay(date, selectedDate)) btn.classList.add("selected");

    const top = document.createElement("div");
    top.className = "daynum";

    const num = document.createElement("div");
    num.className = "num";
    num.textContent = String(date.getDate());

    top.append(num);

    const pill = document.createElement("div");
    pill.className = `pill ${shift.key}`;
    pill.textContent = shift.label;

    btn.append(top, pill);

    btn.addEventListener("click", () => {
      if (!inMonth) {
        setView(date.getFullYear(), date.getMonth());
      }
      setSelected(date);
    });

    els.grid.appendChild(btn);
  }
}

function renderCalendarSelection() {
  const cells = els.grid.querySelectorAll(".daycell");
  const iso = formatIsoDate(selectedDate);
  for (const el of cells) {
    el.classList.toggle("selected", el.dataset.iso === iso);
  }
}

function renderDetails() {
  const shift = getShiftInfo(selectedDate);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isToday = isSameDay(selectedDate, today);

  els.detailTitle.textContent = isToday ? "今日" : "已选";
  els.detailDate.textContent = formatDetailDate(selectedDate);
  els.detailShift.textContent = shift.label;

  const anchor = new Date(ANCHOR.date.y, ANCHOR.date.m, ANCHOR.date.d);
  const diff = daysBetween(selectedDate, anchor);
  const line1 = `循环：白×2 → 夜×2 → 休×2（第 ${shift.cycleIndex + 1} / 6 天）`;
  const line2 = `距锚点 2026-01-01（夜班第 2 天）：${diff >= 0 ? "+" : ""}${diff} 天`;
  const line3 = `详细：${shift.detail}`;

  els.detailMeta.textContent = `${line1}\n${line2}\n${line3}`;
}

els.prev.addEventListener("click", () => {
  const next = addMonths(viewYear, viewMonth, -1);
  setView(next.year, next.month);
});

els.next.addEventListener("click", () => {
  const next = addMonths(viewYear, viewMonth, +1);
  setView(next.year, next.month);
});

els.today.addEventListener("click", () => {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  setView(t.getFullYear(), t.getMonth());
  setSelected(t);
});

// 触摸滑动切换月份功能
let touchStartX = 0;
let touchEndX = 0;
const swipeThreshold = 80; // 滑动阈值
let isSwiping = false;

// 监听日历区域的触摸事件
const calendarCard = document.querySelector('.calendar')?.parentElement;

if (calendarCard) {
  calendarCard.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].screenX;
    isSwiping = true;
  }, { passive: true });

  calendarCard.addEventListener('touchmove', (e) => {
    if (!isSwiping) return;
    // 阻止默认滚动行为，防止页面滚动
    // 只在水平滑动时阻止
    const deltaX = Math.abs(e.changedTouches[0].screenX - touchStartX);
    const deltaY = Math.abs(e.changedTouches[0].screenY - touchStartX);
    if (deltaX > deltaY && deltaX > 10) {
      e.preventDefault();
    }
  }, { passive: false });

  calendarCard.addEventListener('touchend', (e) => {
    if (!isSwiping) return;
    touchEndX = e.changedTouches[0].screenX;
    handleSwipe();
    isSwiping = false;
  }, { passive: true });
}

function handleSwipe() {
  const deltaX = touchEndX - touchStartX;
  // 向左滑动（touchEndX < touchStartX），显示下个月
  if (deltaX < -swipeThreshold) {
    const next = addMonths(viewYear, viewMonth, 1);
    setView(next.year, next.month);
  }
  // 向右滑动（touchEndX > touchStartX），显示上个月
  else if (deltaX > swipeThreshold) {
    const prev = addMonths(viewYear, viewMonth, -1);
    setView(prev.year, prev.month);
  }
}

// 支持鼠标拖拽滑动（桌面端）
let mouseStartX = 0;
let mouseIsDown = false;

if (calendarCard) {
  calendarCard.addEventListener('mousedown', (e) => {
    mouseStartX = e.clientX;
    mouseIsDown = true;
    calendarCard.style.cursor = 'grabbing';
    e.preventDefault();
  });

  calendarCard.addEventListener('mousemove', (e) => {
    if (!mouseIsDown) return;
    e.preventDefault();
  });

  calendarCard.addEventListener('mouseup', (e) => {
    if (!mouseIsDown) return;
    mouseIsDown = false;
    calendarCard.style.cursor = '';
    
    const deltaX = e.clientX - mouseStartX;
    if (deltaX < -swipeThreshold) {
      const next = addMonths(viewYear, viewMonth, 1);
      setView(next.year, next.month);
    } else if (deltaX > swipeThreshold) {
      const prev = addMonths(viewYear, viewMonth, -1);
      setView(prev.year, prev.month);
    }
  });

  calendarCard.addEventListener('mouseleave', () => {
    mouseIsDown = false;
    calendarCard.style.cursor = '';
  });
}

render();
