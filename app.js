"use strict";

/* =========================================================
   1. SAMPLE MENU
   Edit this array to change the dishes. Every dish needs:
   - id: a short unique word (no spaces)
   - section: "global", "local" or "grab"
   - name and note: text shown on the page
   ========================================================= */
const MENU = [
  // Global menu
  { id: "katsu",    section: "global", name: "Chicken katsu curry",           note: "With steamed rice" },
  { id: "pasta",    section: "global", name: "Tomato and basil pasta",        note: "Vegetarian" },
  { id: "tacos",    section: "global", name: "Bean and corn tacos",           note: "Vegan" },
  // Local menu
  { id: "roast",    section: "local",  name: "Roast chicken with vegetables", note: "Gravy on the side" },
  { id: "fishpie",  section: "local",  name: "Fish pie",                      note: "Topped with mashed potato" },
  { id: "soup",     section: "local",  name: "Soup of the day with bread",    note: "Vegetarian" },
  // Grab and Go (these are the items you can order ahead)
  { id: "wrap",     section: "grab",   name: "Chicken Caesar wrap",           note: "" },
  { id: "sandwich", section: "grab",   name: "Cheese and pickle sandwich",    note: "Vegetarian" },
  { id: "salad",    section: "grab",   name: "Falafel salad box",             note: "Vegan" },
  { id: "fruit",    section: "grab",   name: "Fruit pot",                     note: "Vegan" },
  { id: "yogurt",   section: "grab",   name: "Yogurt and granola",            note: "Vegetarian" },
];

// The order and titles of the menu sections
const SECTIONS = [
  { key: "global", title: "Global menu" },
  { key: "local",  title: "Local menu" },
  { key: "grab",   title: "Grab and Go" },
];

const MAX_PER_ITEM = 5;                  // most of one item a student can order
// Name of our saved data in localStorage. Changed to v2 when year
// groups were added, so everyone starts again with the new sample data.
const STORAGE_KEY = "schoolLunchDemo.v2";

// IB year groups. Orders without one go in "Year group not given".
const YEAR_GROUPS = ["Year 12", "Year 13"];
const NO_YEAR = "Year group not given";

// Demo list of students and their year groups. A real app would get
// this from the school system. Add usernames here (in lowercase).
// Orders from anyone not listed don't appear in the staff Orders tab.
const DEMO_STUDENTS = {
  "sample.student": "Year 13",
  "alex.demo": "Year 12",
  "mina.demo": "Year 12",
  "jay.demo": "Year 13",
};

// Looks up a student's year group from the list above
function yearGroupFor(username) {
  return DEMO_STUDENTS[username.toLowerCase()] || "";
}
const TABS = ["menu", "order", "orders", "kitchen", "stats", "kiosk"];
const PAPER_CM_PER_RECEIPT = 15; // sample figure: length of one paper receipt

// Which tabs each kind of user can see
const ROLE_TABS = {
  ib:    ["menu", "order", "orders", "kiosk"],   // students order and pay
  staff: ["menu", "orders", "kitchen", "stats"], // staff can't order, they see totals
};
const ROLE_NAMES = { ib: "IB student", staff: "Staff" };

/* =========================================================
   2. SMALL HELPERS
   ========================================================= */

// Shortcut for document.getElementById
function $(id) {
  return document.getElementById(id);
}

// Turns special characters into safe codes, so text a user types
// (like "<script>") is shown as plain text and never run as HTML.
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// "2026-11-27T12:05:00Z" -> "12:05"
function formatTime(isoText) {
  return new Date(isoText).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// A date as "2026-11-27" (local time), used to store food waste per day
function dateKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// "2026-11-27" -> "Fri 27 Nov"
function formatDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

// Sample food waste for the 4 school days before today (skips weekends)
function sampleWasteLog() {
  const amounts = [9.6, 12.5, 11.8, 14.2]; // kg, made-up sample numbers
  const log = [];
  const day = new Date();
  while (log.length < amounts.length) {
    day.setDate(day.getDate() - 1);
    const weekday = day.getDay(); // 0 = Sunday, 6 = Saturday
    if (weekday !== 0 && weekday !== 6) log.push({ date: dateKey(day), kg: amounts[log.length] });
  }
  return log;
}

// Just the Grab and Go dishes from the menu
function grabItems() {
  return MENU.filter((dish) => dish.section === "grab");
}

// Shows an error message under a field, or hides it if message is ""
function showError(id, message) {
  const el = $(id);
  el.textContent = message;
  el.hidden = message === "";
}

// Makes a random 4 digit receipt number like "0431" that isn't used yet
function newReceiptNumber() {
  const used = new Set(state.orders.map((order) => order.receipt));
  for (let tries = 0; tries < 10000; tries++) {
    const number = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
    if (!used.has(number)) return number;
  }
  return String(Date.now()).slice(-4); // fallback, practically never needed
}

/* =========================================================
   3. SAVING AND LOADING (localStorage)
   localStorage can fail (private browsing, blocked storage),
   so every use is wrapped in try/catch. If it fails, the app
   still works but forgets everything on reload.
   ========================================================= */

// The starting data, so the Kitchen and Kiosk tabs aren't empty
function makeSampleState() {
  const now = Date.now();
  const minutesAgo = (mins) => new Date(now - mins * 60000).toISOString();
  return {
    signedIn: false, // false means show the home screen
    username: "",    // the username typed on the home screen
    yearGroup: "",   // "Year 12" or "Year 13" (students only)
    role: "ib",
    nextOrderNumber: 103, // so the next new order is G103
    orders: [
      {
        id: "G101", type: "grab", username: "sample.student", yearGroup: "Year 13",
        items: [{ id: "wrap", name: "Chicken Caesar wrap", qty: 1 }, { id: "fruit", name: "Fruit pot", qty: 1 }],
        createdAt: minutesAgo(35), paid: false, receipt: null,
      },
      {
        id: "G102", type: "grab", username: "alex.demo", yearGroup: "Year 12",
        items: [{ id: "salad", name: "Falafel salad box", qty: 2 }, { id: "yogurt", name: "Yogurt and granola", qty: 1 }],
        createdAt: minutesAgo(50), paid: true, receipt: "0431",
      },
      {
        id: "R2718", type: "normal", username: "mina.demo", yearGroup: "Year 12",
        items: [{ id: "normal", name: "Normal lunch from the counter", qty: 1 }],
        createdAt: minutesAgo(20), paid: true, receipt: "2718",
      },
      {
        // "printed: true" means this student asked for a paper receipt
        id: "R5560", type: "normal", username: "jay.demo", yearGroup: "Year 13",
        items: [{ id: "normal", name: "Normal lunch from the counter", qty: 1 }],
        createdAt: minutesAgo(65), paid: true, receipt: "5560", printed: true,
      },
    ],
    wasteLog: sampleWasteLog(), // food waste per day: [{ date, kg }]
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      // Only trust the saved data if it has the shape we expect
      if (saved && Array.isArray(saved.orders)) {
        const role = saved.role === "staff" ? "staff" : "ib";
        const username = typeof saved.username === "string" ? saved.username.slice(0, 40) : "";
        return {
          // Everyone must have a username to count as signed in
          signedIn: saved.signedIn === true && username !== "",
          username: username,
          yearGroup: YEAR_GROUPS.includes(saved.yearGroup) ? saved.yearGroup : "",
          role: role,
          nextOrderNumber: Number(saved.nextOrderNumber) || 101,
          orders: saved.orders,
          // Keep only food waste entries that look right
          wasteLog: Array.isArray(saved.wasteLog)
            ? saved.wasteLog.filter((entry) => entry && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && Number.isFinite(Number(entry.kg)))
            : sampleWasteLog(),
        };
      }
    }
  } catch (err) {
    console.warn("Could not load saved data, using sample data instead.", err);
  }
  return makeSampleState();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("Could not save data (storage may be blocked).", err);
  }
}

// "state" is saved data. "ui" is temporary screen data that isn't saved.
let state = loadState();
const ui = {
  tab: "menu",
  orderMode: "grab", // "grab" or "normal"
  cart: {},          // e.g. { wrap: 2, fruit: 1 }
  kioskUser: "",     // username typed at the kiosk
  kioskPaid: null,   // the order just paid at the kiosk, to show a message
  loginRole: "ib",   // which login button was pressed: "ib" or "staff"
  openYear: null,    // staff Orders tab: which year group is open
};

/* =========================================================
   4. TABS AND ROLE
   ========================================================= */

// Shows one tab and hides the others
function showTab(name) {
  // If this user isn't allowed this tab, show the Menu instead
  if (!ROLE_TABS[state.role].includes(name)) name = "menu";
  ui.tab = name;

  TABS.forEach((tab) => {
    $("tab-" + tab).hidden = tab !== name;
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const active = btn.dataset.tab === name;
    btn.classList.toggle("active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  // Redraw the tab so it shows the latest data
  if (name === "menu") renderMenu();
  if (name === "order") renderOrderTab();
  if (name === "orders") renderOrders();
  if (name === "kitchen") renderKitchen();
  if (name === "stats") renderStats();
  if (name === "kiosk") renderKiosk();

  window.scrollTo(0, 0);
}

// Changes what the page shows for an IB student vs a staff member
function applyRole() {
  // textContent always shows text as plain text, so no escaping needed here
  $("user-name").textContent = state.username;
  const year = state.role === "ib" && state.yearGroup ? ", " + state.yearGroup : "";
  $("user-role").textContent = " (" + ROLE_NAMES[state.role] + year + ")";
  // Only show the tab buttons this user is allowed to use
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.hidden = !ROLE_TABS[state.role].includes(btn.dataset.tab);
  });
  showTab(ui.tab);
}

/* =========================================================
   4b. HOME SCREEN AND SIGNING IN
   This is a pretend login: no passwords, nothing is checked
   against a real school system.
   ========================================================= */

// Show the home screen and hide the app
function showPortal() {
  $("app-shell").hidden = true;
  $("portal").hidden = false;
  $("portal-choices").hidden = false;
  $("login-form").hidden = true;
  document.title = "School lunch: sign in (student concept)";
}

// Hide the home screen and show the app
function showApp() {
  $("portal").hidden = true;
  $("app-shell").hidden = false;
  document.title = "School lunch (student concept)";
  // Students get their username filled in for them
  const student = state.role === "ib";
  $("grab-username").value = student ? state.username : "";
  $("kiosk-username").value = student ? state.username : "";
  applyRole();
}

// Login buttons: show the username form for students or staff
function openLoginForm(role) {
  ui.loginRole = role;
  $("login-heading").textContent = role === "staff" ? "Staff login" : "IB student login";
  $("login-username").placeholder = role === "staff" ? "e.g. kitchen.staff" : "e.g. 14jiung.han";
  $("portal-choices").hidden = true;
  $("login-form").hidden = false;
  showError("login-error", "");
  showError("password-error", "");
  clearPassword();
  $("login-username").focus();
}

// Empty the password box and hide the password again
function clearPassword() {
  const box = $("login-password");
  box.value = "";
  box.type = "password";
  box.removeAttribute("aria-invalid");
  $("password-toggle").textContent = "Show";
  $("password-toggle").setAttribute("aria-pressed", "false");
  $("password-toggle").setAttribute("aria-label", "Show password");
}

// The Show/Hide button switches the box between dots and plain text
function togglePassword() {
  const box = $("login-password");
  const showing = box.type === "text";
  box.type = showing ? "password" : "text";
  $("password-toggle").textContent = showing ? "Show" : "Hide";
  $("password-toggle").setAttribute("aria-pressed", String(!showing));
  $("password-toggle").setAttribute("aria-label", showing ? "Show password" : "Hide password");
}

function closeLoginForm() {
  clearPassword();
  $("login-form").hidden = true;
  $("portal-choices").hidden = false;
  document.querySelector(`[data-login="${ui.loginRole}"]`).focus();
}

// Save who signed in, then open the app on the Menu tab
function signIn(role, username, yearGroup) {
  state.signedIn = true;
  state.role = role;
  state.username = username;
  state.yearGroup = role === "ib" ? yearGroup : "";
  saveState();
  ui.tab = role === "staff" ? "kitchen" : "menu"; // first tab after signing in
  showApp();
}

function submitLogin(event) {
  event.preventDefault();
  const input = $("login-username");
  const passwordBox = $("login-password");
  const username = input.value.trim();
  const hasPassword = passwordBox.value !== "";

  // Show a message under each empty box
  showError("login-error", username ? "" : "Please type your school username.");
  input.setAttribute("aria-invalid", String(!username));
  showError("password-error", hasPassword ? "" : "Please type a password.");
  passwordBox.setAttribute("aria-invalid", String(!hasPassword));

  if (!username) { input.focus(); return; }
  if (!hasPassword) { passwordBox.focus(); return; }

  // Demo: any password is accepted. We never store it, we just clear it.
  clearPassword();
  input.removeAttribute("aria-invalid");
  signIn(ui.loginRole, username, yearGroupFor(username));
}

// Sign out: forget who is signed in (orders are kept)
function signOut() {
  state.signedIn = false;
  state.username = "";
  state.yearGroup = "";
  saveState();
  ui.openYear = null;
  ui.cart = {};
  ui.kioskUser = "";
  ui.kioskPaid = null;
  $("login-username").value = "";
  $("grab-confirm").innerHTML = "";
  $("normal-receipt").innerHTML = "";
  $("kiosk-results").innerHTML = "";
  showPortal();
  document.querySelector('[data-login="ib"]').focus();
}

/* =========================================================
   5. MENU TAB
   ========================================================= */
function renderMenu() {
  $("today-date").textContent = new Date().toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });

  $("menu-sections").innerHTML = SECTIONS.map((section) => {
    const dishes = MENU.filter((dish) => dish.section === section.key);
    const rows = dishes.map((dish) => `
      <li>
        <span class="dish-name">${escapeHtml(dish.name)}</span>
        <span class="tag">Sample item</span>
        ${dish.note ? `<span class="dish-note">${escapeHtml(dish.note)}</span>` : ""}
      </li>`).join("");
    return `<div class="card"><h3>${escapeHtml(section.title)}</h3><ul class="dish-list">${rows}</ul></div>`;
  }).join("");
}

/* =========================================================
   6. ORDER TAB
   ========================================================= */

// Shows either the Grab and Go panel or the Normal lunch panel
function renderOrderTab() {
  const isGrab = ui.orderMode === "grab";
  $("grab-panel").hidden = !isGrab;
  $("normal-panel").hidden = isGrab;
  document.querySelectorAll(".choice-btn").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.mode === ui.orderMode));
  });
  if (isGrab) renderGrabItems();
}

// Draws the list of Grab and Go items with - and + buttons
function renderGrabItems() {
  $("grab-items").innerHTML = grabItems().map((item) => {
    const qty = ui.cart[item.id] || 0;
    const name = escapeHtml(item.name);
    return `
      <li class="qty-row">
        <div>
          <span class="dish-name">${name}</span><br>
          <span class="tag">Sample item</span>
        </div>
        <div class="stepper">
          <button type="button" class="step-btn" data-item="${item.id}" data-change="-1"
                  aria-label="Remove one ${name}" ${qty === 0 ? "disabled" : ""}>&minus;</button>
          <span class="qty" id="qty-${item.id}" aria-live="polite" aria-label="${name}: ${qty}">${qty}</span>
          <button type="button" class="step-btn" data-item="${item.id}" data-change="1"
                  aria-label="Add one ${name}" ${qty >= MAX_PER_ITEM ? "disabled" : ""}>+</button>
        </div>
      </li>`;
  }).join("");
}

// Handles a click on + or -. We update just that row (instead of
// redrawing everything) so keyboard focus stays on the button.
function changeQty(button) {
  const id = button.dataset.item;
  const change = Number(button.dataset.change);
  const qty = Math.min(MAX_PER_ITEM, Math.max(0, (ui.cart[id] || 0) + change));
  ui.cart[id] = qty;

  const row = button.closest(".qty-row");
  const [minus, plus] = row.querySelectorAll(".step-btn");
  const qtyEl = $("qty-" + id);
  qtyEl.textContent = qty;
  qtyEl.setAttribute("aria-label", qtyEl.getAttribute("aria-label").replace(/\d+$/, qty));
  minus.disabled = qty === 0;
  plus.disabled = qty >= MAX_PER_ITEM;

  // A disabled button loses focus, so move focus to the other button
  if (button.disabled) (button === plus ? minus : plus).focus();
  showError("grab-items-error", "");
}

// Checks the form and creates a Grab and Go order
function placeGrabOrder(event) {
  event.preventDefault(); // stop the browser reloading the page

  const input = $("grab-username");
  const username = input.value.trim();
  const items = grabItems()
    .filter((item) => (ui.cart[item.id] || 0) > 0)
    .map((item) => ({ id: item.id, name: item.name, qty: ui.cart[item.id] }));

  showError("grab-username-error", username ? "" : "Please type your school username.");
  input.setAttribute("aria-invalid", String(!username));
  showError("grab-items-error", items.length ? "" : "Add at least one item with the + button.");

  if (!username) { input.focus(); return; }
  if (!items.length) return;

  const order = {
    id: "G" + state.nextOrderNumber,
    type: "grab",
    username: username,
    yearGroup: state.yearGroup,
    items: items,
    createdAt: new Date().toISOString(),
    paid: false,
    receipt: null,
  };
  state.nextOrderNumber += 1;
  state.orders.push(order);
  saveState();

  ui.cart = {};      // empty the basket for the next order
  renderGrabItems();
  showGrabConfirmation(order);
}

// Shows the "order placed" card (all user text is escaped)
function showGrabConfirmation(order) {
  const itemList = order.items.map((it) => `<li>${it.qty} &times; ${escapeHtml(it.name)}</li>`).join("");
  $("grab-confirm").innerHTML = `
    <div class="card success" id="grab-confirm-card" tabindex="-1">
      <h3>Order placed</h3>
      <p class="big-number">${escapeHtml(order.id)}</p>
      <dl class="details">
        <dt>Username</dt><dd>${escapeHtml(order.username)}</dd>
        <dt>Items</dt><dd><ul>${itemList}</ul></dd>
      </dl>
      <p class="instruction">At the kiosk, type in your school username to find this order and pay</p>
      <p class="small">Nothing is printed.</p>
    </div>`;
  $("grab-confirm-card").focus(); // move focus so screen readers announce it
  window.scrollTo(0, 0);
}

// Normal lunch: open the pretend scanner
function openScanner() {
  $("scan-screen").hidden = false;
  $("scan-btn").disabled = true;
  $("normal-receipt").innerHTML = "";
  $("scan-heading").focus();
}

function closeScanner() {
  $("scan-screen").hidden = true;
  $("scan-btn").disabled = false;
}

// "Demo: code scanned" creates a paid digital receipt
function finishScan() {
  const receipt = newReceiptNumber();
  const order = {
    id: "R" + receipt,
    type: "normal",
    username: state.username, // the student who scanned it
    yearGroup: state.yearGroup,
    printed: false,
    items: [{ id: "normal", name: "Normal lunch from the counter", qty: 1 }],
    createdAt: new Date().toISOString(),
    paid: true,
    receipt: receipt,
  };
  state.orders.push(order);
  saveState();
  closeScanner();

  $("normal-receipt").innerHTML = `
    <div class="card success" id="normal-receipt-card" tabindex="-1">
      <h3>Digital receipt</h3>
      <p class="big-number">${escapeHtml(receipt)}</p>
      <dl class="details">
        <dt>Lunch</dt><dd>Normal lunch from the counter</dd>
        <dt>Time</dt><dd>${formatTime(order.createdAt)}</dd>
      </dl>
      <p class="small">Saved in the Orders tab. No paper receipt was printed.</p>
    </div>`;
  $("normal-receipt-card").focus();
}

/* =========================================================
   7. ORDERS TAB
   ========================================================= */
// Newest first: sort by time, biggest (latest) first
function newestFirst(orders) {
  return [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

// The year group an order belongs to (or "Year group not given")
function yearOf(order) {
  return YEAR_GROUPS.includes(order.yearGroup) ? order.yearGroup : NO_YEAR;
}

// HTML for one order. "boxed" = its own card (student view),
// otherwise a simple row inside a year group (staff view).
function orderHtml(order, boxed) {
  const isGrab = order.type === "grab";
  const status = order.paid
    ? `Paid, receipt ${escapeHtml(order.receipt)}${order.printed ? " (paper)" : ""}`
    : "Not paid yet: pay at the kiosk";
  const items = order.items.map((it) => `<li>${Number(it.qty)} &times; ${escapeHtml(it.name)}</li>`).join("");
  return `
    <li class="${boxed ? "card" : "order-item"}">
      <div class="order-top">
        <div>
          <span class="order-type">${isGrab ? "Grab and Go" : "Normal lunch"}</span>
          ${isGrab ? `<span class="order-no">${escapeHtml(order.id)}</span>` : ""}
        </div>
        <span class="status ${order.paid ? "paid" : "unpaid"}">${status}</span>
      </div>
      <ul class="item-lines">${items}</ul>
      <p class="meta">${formatTime(order.createdAt)}</p>
    </li>`;
}

function renderOrders() {
  const isStaff = state.role === "staff";
  $("orders-heading").textContent = isStaff ? "Orders by year group" : "My orders and receipts";
  $("clear-card").hidden = !isStaff; // only staff can clear demo orders

  if (isStaff) {
    renderStaffOrders();
  } else {
    // Students only see their own orders
    const me = state.username.toLowerCase();
    const mine = newestFirst(state.orders.filter((order) => String(order.username).toLowerCase() === me));
    $("orders-list").innerHTML = mine.length
      ? mine.map((order) => orderHtml(order, true)).join("")
      : `<li class="card muted">You have no orders yet. Place one in the Order tab.</li>`;
  }

  // Only offer "Restore sample orders" when there are no orders at all
  $("restore-btn").hidden = state.orders.length > 0;
  $("clear-btn").disabled = state.orders.length === 0;
}

// Staff view: a button for each year group. Pressing one shows the
// students in that year, and each student's orders under their name.
function renderStaffOrders() {
  if (state.orders.length === 0) {
    $("orders-list").innerHTML = `<li class="card muted">No orders yet.</li>`;
    return;
  }

  // Only Year 12 and Year 13 are shown. Orders without a year group
  // are left out here (they still count in the Kitchen and Stats tabs).
  $("orders-list").innerHTML = YEAR_GROUPS.map((groupName, index) => {
    const orders = newestFirst(state.orders.filter((order) => yearOf(order) === groupName));

    // Group this year's orders by student username
    const byStudent = new Map();
    orders.forEach((order) => {
      const name = order.username || "No username";
      if (!byStudent.has(name)) byStudent.set(name, []);
      byStudent.get(name).push(order);
    });
    const students = [...byStudent.keys()].sort((a, b) => a.localeCompare(b)); // A to Z

    const open = ui.openYear === groupName;
    const panelId = "year-panel-" + index;
    const orderWord = orders.length === 1 ? "order" : "orders";
    const studentWord = students.length === 1 ? "student" : "students";

    const panel = students.length === 0
      ? `<p class="muted small section-gap">No orders from this year group yet.</p>`
      : students.map((name) => `
          <h3 class="student-name">${escapeHtml(name)}</h3>
          <ul class="plain-list">${byStudent.get(name).map((order) => orderHtml(order, false)).join("")}</ul>`
        ).join("");

    return `
      <li class="card year-card">
        <button type="button" class="year-btn" data-year="${escapeHtml(groupName)}"
                aria-expanded="${open}" aria-controls="${panelId}">
          <span class="year-text">
            <span class="year-name">${escapeHtml(groupName)}</span>
            <span class="year-count">${orders.length} ${orderWord} from ${students.length} ${studentWord}</span>
          </span>
          <span class="chevron" aria-hidden="true"></span>
        </button>
        <div id="${panelId}" class="year-panel" ${open ? "" : "hidden"}>${panel}</div>
      </li>`;
  }).join("");
}

// Open a year group, or close it if it's already open
function toggleYear(button) {
  const groupName = button.dataset.year;
  ui.openYear = ui.openYear === groupName ? null : groupName;
  renderStaffOrders();
  // Redrawing replaces the buttons, so put focus back on the same one
  const again = [...document.querySelectorAll(".year-btn")].find((b) => b.dataset.year === groupName);
  if (again) again.focus();
}

// Step 1: show the in-page "Are you sure?" box
function askToClear() {
  $("clear-confirm").hidden = false;
  $("clear-btn").hidden = true;
  $("clear-no").focus();
}

// Step 2: hide the box again (after Yes or Cancel)
function closeClearBox() {
  $("clear-confirm").hidden = true;
  $("clear-btn").hidden = false;
}

function clearOrders() {
  state.orders = [];
  saveState();
  // Also remove old confirmations on other tabs
  $("grab-confirm").innerHTML = "";
  $("normal-receipt").innerHTML = "";
  ui.kioskUser = "";
  ui.kioskPaid = null;
  closeClearBox();
  renderOrders();
  $("restore-btn").focus();
}

function restoreSamples() {
  const fresh = makeSampleState();
  state.orders = fresh.orders; // keep the person signed in, only reset orders
  state.nextOrderNumber = fresh.nextOrderNumber;
  saveState();
  renderOrders();
  $("clear-btn").focus();
}

/* =========================================================
   8. KITCHEN TAB
   ========================================================= */
function renderKitchen() {
  const grabOrders = state.orders.filter((order) => order.type === "grab");

  // Count portions for each item. Start every menu item at 0 so it
  // shows even if nobody ordered it.
  const portions = new Map();
  grabItems().forEach((item) => portions.set(item.id, { name: item.name, qty: 0 }));
  grabOrders.forEach((order) => {
    order.items.forEach((it) => {
      const entry = portions.get(it.id) || { name: it.name, qty: 0 };
      entry.qty += Number(it.qty) || 0;
      portions.set(it.id, entry);
    });
  });

  const rows = [...portions.values()];
  const total = rows.reduce((sum, row) => sum + row.qty, 0);
  const biggest = Math.max(1, ...rows.map((row) => row.qty)); // longest bar = 100%

  $("k-orders").textContent = grabOrders.length;
  $("k-portions").textContent = total;

  $("kitchen-bars").innerHTML = rows.map((row) => `
    <li class="bar-row">
      <div class="bar-label"><span>${escapeHtml(row.name)}</span><strong>${row.qty}</strong></div>
      <div class="bar-track" aria-hidden="true">
        <div class="bar-fill" style="width:${(row.qty / biggest) * 100}%"></div>
      </div>
    </li>`).join("");
}

/* =========================================================
   8b. STATS TAB (staff only)
   ========================================================= */

// 45 -> "45 cm", 150 -> "1.5 m"
function formatLength(cm) {
  return cm < 100 ? `${cm} cm` : `${(cm / 100).toFixed(1)} m`;
}

function renderStats() {
  // --- Receipts: every order with a receipt number is one receipt ---
  const receipts = state.orders.filter((order) => order.receipt);
  const printed = receipts.filter((order) => order.printed).length;
  const digital = receipts.length - printed;
  const digitalPercent = receipts.length ? Math.round((digital / receipts.length) * 100) : 0;

  $("s-digital").textContent = digital;
  $("s-printed").textContent = printed;
  $("s-receipt-summary").textContent = receipts.length
    ? `${digital} of ${receipts.length} receipts were digital (${digitalPercent}%).`
    : "No receipts yet.";
  $("s-bar-digital").style.width = receipts.length ? `${digitalPercent}%` : "0";
  $("s-bar-printed").style.width = receipts.length ? `${100 - digitalPercent}%` : "0";
  $("s-paper-used").textContent = formatLength(printed * PAPER_CM_PER_RECEIPT);
  $("s-paper-saved").textContent = formatLength(digital * PAPER_CM_PER_RECEIPT);

  // --- Food waste: the 5 most recent days that were logged ---
  const today = dateKey(new Date());
  const days = [...state.wasteLog].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-5);
  const total = days.reduce((sum, day) => sum + Number(day.kg), 0);
  const most = Math.max(1, ...days.map((day) => Number(day.kg))); // longest bar = 100%

  $("s-waste-total").textContent = `${Math.round(total * 10) / 10} kg`;
  $("waste-bars").innerHTML = days.length === 0
    ? `<li class="muted">No food waste logged yet.</li>`
    : days.map((day) => `
      <li class="bar-row">
        <div class="bar-label">
          <span>${escapeHtml(formatDay(day.date))}${day.date === today ? " (today)" : ""}</span>
          <strong>${escapeHtml(Number(day.kg))} kg</strong>
        </div>
        <div class="bar-track" aria-hidden="true">
          <div class="bar-fill waste" style="width:${(Number(day.kg) / most) * 100}%"></div>
        </div>
      </li>`).join("");
}

// Staff type in how many kg of food was thrown away today
function saveWaste(event) {
  event.preventDefault();
  const input = $("waste-kg");
  const kg = Number(input.value);

  if (input.value.trim() === "" || !Number.isFinite(kg) || kg < 0 || kg > 500) {
    showError("waste-error", "Type a number of kilograms between 0 and 500.");
    input.setAttribute("aria-invalid", "true");
    input.focus();
    return;
  }

  const rounded = Math.round(kg * 10) / 10; // one decimal place
  const today = dateKey(new Date());
  const existing = state.wasteLog.find((entry) => entry.date === today);
  if (existing) existing.kg = rounded; // saving again replaces today's number
  else state.wasteLog.push({ date: today, kg: rounded });
  saveState();

  input.value = "";
  input.removeAttribute("aria-invalid");
  showError("waste-error", "");
  renderStats();
  $("waste-saved").textContent = `Saved ${rounded} kg for today.`;
}

/* =========================================================
   9. KIOSK TAB
   ========================================================= */
function findOrder(event) {
  event.preventDefault();
  ui.kioskUser = $("kiosk-username").value.trim();
  ui.kioskPaid = null;
  renderKiosk();
}

function renderKiosk() {
  const box = $("kiosk-results");
  if (!ui.kioskUser) {
    box.innerHTML = "";
    return;
  }

  const safeName = escapeHtml(ui.kioskUser);
  const key = ui.kioskUser.toLowerCase(); // match "Sample.Student" too
  const unpaid = state.orders.filter((order) =>
    order.type === "grab" && !order.paid && String(order.username).toLowerCase() === key);

  let html = "";

  // Message after paying
  if (ui.kioskPaid) {
    html += `
      <div class="card success" id="kiosk-paid-card" tabindex="-1">
        <h3>Paid: order ${escapeHtml(ui.kioskPaid.id)}</h3>
        <p class="big-number">Receipt ${escapeHtml(ui.kioskPaid.receipt)}</p>
        ${ui.kioskPaid.printed
          ? `<p class="instruction">Paper receipt printed (demo). This counts as receipt waste.</p>`
          : `<p class="instruction">Receipt sent to the app. No paper was printed.</p>
             <button type="button" class="btn section-gap" data-print="${escapeHtml(ui.kioskPaid.id)}">Print a paper receipt instead (demo)</button>`}
      </div>`;
  }

  if (unpaid.length === 0) {
    html += ui.kioskPaid
      ? `<div class="card"><p>No more unpaid orders for <strong>${safeName}</strong>.</p></div>`
      : `<div class="card notice">
           <p><strong>No unpaid Grab and Go orders found for "${safeName}".</strong></p>
           <p class="small">Check the spelling of your username, or place an order in the Order tab first.</p>
         </div>`;
  } else {
    html += unpaid.map((order) => {
      const items = order.items.map((it) => `<li>${Number(it.qty)} &times; ${escapeHtml(it.name)}</li>`).join("");
      return `
        <div class="card">
          <div class="order-top">
            <span class="order-type">Order <span class="order-no">${escapeHtml(order.id)}</span></span>
            <span class="status unpaid">Not paid yet</span>
          </div>
          <ul class="item-lines">${items}</ul>
          <p class="meta">Ordered at ${formatTime(order.createdAt)} by ${escapeHtml(order.username)}</p>
          <button type="button" class="btn primary section-gap" data-pay="${escapeHtml(order.id)}">Pay at kiosk (demo)</button>
        </div>`;
    }).join("");
  }

  box.innerHTML = html;
  if (ui.kioskPaid) $("kiosk-paid-card").focus();
}

// Pretend payment: mark the order as paid and give it a receipt number
function payOrder(orderId) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order || order.paid) return;
  order.paid = true;
  order.receipt = newReceiptNumber();
  order.paidAt = new Date().toISOString();
  saveState();
  order.printed = false;
  ui.kioskPaid = { id: order.id, receipt: order.receipt, printed: false };
  renderKiosk();
}

// If a student still wants paper, count it as a printed receipt
function printReceipt(orderId) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return;
  order.printed = true;
  saveState();
  ui.kioskPaid.printed = true;
  renderKiosk();
}

/* =========================================================
   10. PRETEND QR CODE
   Draws a QR-looking picture as SVG. It is random squares plus
   the three corner squares, so it can't actually be scanned.
   ========================================================= */
function fakeQrSvg(seed) {
  const size = 25;
  let x = seed;
  // Simple repeatable random numbers, so the picture is the same every time
  const random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const inCorner = (r, c) => (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);

  let squares = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!inCorner(r, c) && random() < 0.5) squares += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
    }
  }
  // The three big corner squares that every QR code has
  const corner = (cx, cy) => `
    <rect x="${cx}" y="${cy}" width="7" height="7" fill="#111"/>
    <rect x="${cx + 1}" y="${cy + 1}" width="5" height="5" fill="#fff"/>
    <rect x="${cx + 2}" y="${cy + 2}" width="3" height="3" fill="#111"/>`;

  return `<svg viewBox="-2 -2 29 29" xmlns="http://www.w3.org/2000/svg">
    <rect x="-2" y="-2" width="29" height="29" fill="#fff"/>
    <g fill="#111">${squares}</g>
    ${corner(0, 0)}${corner(size - 7, 0)}${corner(0, size - 7)}
  </svg>`;
}

/* =========================================================
   11. START THE APP: connect buttons to functions
   ========================================================= */
function init() {
  // Home screen buttons and form
  document.querySelector('[data-login="ib"]').addEventListener("click", () => openLoginForm("ib"));
  document.querySelector('[data-login="staff"]').addEventListener("click", () => openLoginForm("staff"));
  $("login-form").addEventListener("submit", submitLogin);
  $("login-back").addEventListener("click", closeLoginForm);
  $("password-toggle").addEventListener("click", togglePassword);
  $("login-password").addEventListener("input", () => {
    showError("password-error", "");
    $("login-password").removeAttribute("aria-invalid");
  });
  $("login-username").addEventListener("input", () => {
    showError("login-error", "");
    $("login-username").removeAttribute("aria-invalid");
  });
  $("signout-btn").addEventListener("click", signOut);

  // Bottom tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => showTab(btn.dataset.tab));
  });

  // Order tab
  document.querySelectorAll(".choice-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.orderMode = btn.dataset.mode;
      renderOrderTab();
    });
  });
  // One listener for all + and - buttons ("event delegation")
  $("grab-items").addEventListener("click", (event) => {
    const button = event.target.closest(".step-btn");
    if (button && !button.disabled) changeQty(button);
  });
  $("grab-form").addEventListener("submit", placeGrabOrder);
  $("grab-username").addEventListener("input", () => {
    showError("grab-username-error", "");
    $("grab-username").removeAttribute("aria-invalid");
  });
  $("scan-btn").addEventListener("click", openScanner);
  $("scan-done-btn").addEventListener("click", finishScan);
  $("scan-cancel-btn").addEventListener("click", () => {
    closeScanner();
    $("scan-btn").focus();
  });

  // Orders tab
  $("orders-list").addEventListener("click", (event) => {
    const yearButton = event.target.closest(".year-btn");
    if (yearButton) toggleYear(yearButton);
  });
  $("clear-btn").addEventListener("click", askToClear);
  $("clear-yes").addEventListener("click", clearOrders);
  $("clear-no").addEventListener("click", () => {
    closeClearBox();
    $("clear-btn").focus();
  });
  $("restore-btn").addEventListener("click", restoreSamples);

  // Kiosk tab
  $("kiosk-form").addEventListener("submit", findOrder);
  $("kiosk-results").addEventListener("click", (event) => {
    const payButton = event.target.closest("[data-pay]");
    if (payButton) payOrder(payButton.dataset.pay);
    const printButton = event.target.closest("[data-print]");
    if (printButton) printReceipt(printButton.dataset.print);
  });

  // Stats tab
  $("waste-form").addEventListener("submit", saveWaste);
  $("waste-kg").addEventListener("input", () => {
    showError("waste-error", "");
    $("waste-kg").removeAttribute("aria-invalid");
  });

  // Draw the pretend QR codes once
  $("scan-qr").innerHTML = fakeQrSvg(42);
  $("kiosk-qr").innerHTML = fakeQrSvg(42);

  // Start on the home screen, unless someone is still signed in from last time
  if (state.signedIn) showApp();
  else showPortal();
}

init();
