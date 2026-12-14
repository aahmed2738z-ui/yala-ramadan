import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, collection, doc, addDoc, updateDoc, setDoc, deleteDoc, writeBatch, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const app = initializeApp({
  apiKey: "AIzaSyCtJa2kKvwjGQlqNCdEg1U_dTCxTKDgygM",
  authDomain: "yala-ramadan.firebaseapp.com",
  projectId: "yala-ramadan",
  storageBucket: "yala-ramadan.firebasestorage.app",
  messagingSenderId: "257511953588",
  appId: "1:257511953588:web:c1ed1cbf174732f35c73e1"
});
const db = getFirestore(app), auth = getAuth(app);
const ADMIN = "ahmed@gmail.com";

const data = { teams: [], players: [], matches: [], settings: [], news: [] };
let admin = false, offset = 0, editId = null, past = false, leagueTab = 0, roundFilter = "all";
let playerMode = "add", playerSearch = "", editPlayerId = "";
let teamMode = "add", teamSearch = "", editTeamId = "";

// مسودة اختيار الفرق لكل نظام قبل التوليد
const draft = {
  g4: { A: ["", "", "", ""], B: ["", "", "", ""], C: ["", "", "", ""], D: ["", "", "", ""] },
  g8: Object.fromEntries([..."ABCDEFGH"].map(g => [g, ["", "", "", ""]])),
  league: ["", "", "", "", "", ""],
  ucl: ["", "", "", "", "", "", "", ""],
  ko: { round: "ربع النهائي", pairs: [["", ""], ["", ""], ["", ""], ["", ""]] }
};

// مسودة تنظيم الجولات (زي يلا شوت)
const roundDraft = {
  roundNum: "1",
  date: new Date().toLocaleDateString("en-CA"),
  slots: [{ matchId: "", time: "21:00" }, { matchId: "", time: "22:00" }, { matchId: "", time: "23:00" }, { matchId: "", time: "00:00" }]
};

const LEAGUE_TABS = ["المباريات", "الترتيب", "الأخبار", "الهدافون", "المساهمون"];
const KO = ["ملحق", "دور الـ16", "ربع النهائي", "نصف النهائي", "النهائي"];
const FORMATS = {
  g4: "4 مجموعات (4 فرق لكل مجموعة)",
  g8: "8 مجموعات (كأس العالم)",
  league: "دوري كامل (الكل ضد الكل)",
  ucl: "نظام الدوري الموحد (دوري الأبطال)",
  ko: "إقصائيات مباشرة (خروج المغلوب)"
};

const format = () => data.settings.find(x => x.id === "main")?.format || "g4";
const leagueTitle = () => data.settings.find(x => x.id === "main")?.title || "دورة رمضان";
const groupNames = () => ({ g4: [..."ABCD"], g8: [..."ABCDEFGH"], league: ["الدوري"], ucl: ["مرحلة الدوري"], ko: KO })[format()] || ["الدوري"];
const label = g => g?.length === 1 ? "مجموعة " + g : g;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const img = (src, cls = "") => src ? `<img class="${cls}" src="${esc(src)}" alt="">` : "";
const team = id => data.teams.find(t => t.id === id) || { name: "فريق محذوف" };
const player = id => data.players.find(p => p.id === id);
const day = d => d.toLocaleDateString("en-CA");
const dateOf = m => m.date || (m.createdAt ? day(m.createdAt.toDate?.() || new Date(m.createdAt)) : "");
const played = m => [m.score1, m.score2].every(v => v !== null && v !== undefined && v !== "");
const roundText = r => !r ? "" : String(r).startsWith("الجولة") ? String(r) : "الجولة " + r;
const isGoalEvent = e => !e.type || e.type === "goal";

const sorted = list => [...list].sort((a, b) =>
  (+a.round || 999) - (+b.round || 999) ||
  dateOf(a).localeCompare(dateOf(b)) ||
  String(a.time || "").localeCompare(String(b.time || ""))
);

function stats(pid) {
  const ev = data.matches.flatMap(m => m.events || []);
  const goals = ev.filter(e => isGoalEvent(e) && e.playerId === pid).length;
  const assists = ev.filter(e => isGoalEvent(e) && e.assistId === pid).length;
  const yellows = ev.filter(e => e.type === "yellow" && e.playerId === pid).length;
  const reds = ev.filter(e => e.type === "red" && e.playerId === pid).length;
  return { goals, assists, yellows, reds, contrib: goals + assists, points: goals * 3 + assists };
}

const table = group => calc(data.matches.filter(m => m.group === group));
function calc(matches) {
  const rows = {};
  matches.forEach(m => {
    [[m.team1Id, m.score1, m.score2], [m.team2Id, m.score2, m.score1]].forEach(([id, f, a]) => {
      if (!id) return;
      const r = rows[id] ||= { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
      if (!played(m)) return;
      f = +f; a = +a; r.p++; r.gf += f; r.ga += a;
      if (f > a) { r.w++; r.pts += 3; } else if (f === a) { r.d++; r.pts++; } else r.l++;
    });
  });
  return Object.values(rows).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
}

const matchCard = m => `<a class="card match" href="#m/${m.id}">
  <small>${esc(label(m.group))}${m.round ? " | " + esc(roundText(m.round)) : ""} | ${dateOf(m)} ${esc(m.time || "")}</small>
  <div>${img(team(m.team1Id).logo)}<br>${esc(team(m.team1Id).name)}</div>
  <div class="score">${played(m) ? `${esc(m.score1)} - ${esc(m.score2)}` : "ضد"}</div>
  <div>${img(team(m.team2Id).logo)}<br>${esc(team(m.team2Id).name)}</div>${m.pen1 ? `<small>ركلات الترجيح ${esc(m.pen1)} - ${esc(m.pen2)}</small>` : ""}</a>`;

const list = a => sorted(a).map(matchCard).join("") || `<p class="card center">مفيش ماتشات</p>`;

const playerRow = p => { const s = stats(p.id); return `<a class="card row" href="#p/${p.id}">
  <span>${img(p.photo)} ${esc(p.name)} (${esc(team(p.teamId).name)})</span>
  <span>⚽ ${s.goals} 🅰️ ${s.assists}${s.yellows ? ` 🟨 ${s.yellows}` : ""}${s.reds ? ` 🟥 ${s.reds}` : ""}</span></a>`; };

function currentDate() { const d = new Date(); d.setDate(d.getDate() + offset); return day(d); }

function setDateByString(dateStr) {
  if (!dateStr) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = dateStr.split("-").map(Number);
  const picked = new Date(y, m - 1, d);
  offset = Math.round((picked - today) / 86400000);
  render();
}

// عرض أحداث الماتش في نص الشاشة بالطول
function renderMatchTimeline(m) {
  const events = m.events || [];
  if (!events.length) return `<p class="card center help">لسه مفيش أحداث مسجلة في الماتش</p>`;

  const pName = pid => esc(player(pid)?.name || "لاعب");

  return `<div class="timeline">${events.map((e, i) => {
    const type = e.type || "goal";
    const sideClass = e.teamId === m.team1Id ? "left" : e.teamId === m.team2Id ? "right" : "center-ev";
    const minBadge = e.minute ? `<span class="ev-min">د ${esc(e.minute)}'</span>` : "";
    const delBtn = admin ? `<button type="button" class="ev-del" data-ungoal="${i}" data-id="${m.id}" title="مسح الحدث">✕</button>` : "";

    if (type === "yellow") {
      return `<div class="ev-wrap ${sideClass}">
        <div class="ev-box ev-yellow">
          <span class="ev-icon">🟨</span>
          <div class="ev-info">
            <span class="ev-name">${pName(e.playerId)} ${minBadge}</span>
            <span class="ev-sub">كارت أصفر • ${esc(team(e.teamId).name)}</span>
          </div>
          ${delBtn}
        </div>
      </div>`;
    }

    if (type === "red") {
      return `<div class="ev-wrap ${sideClass}">
        <div class="ev-box ev-red">
          <span class="ev-icon">🟥</span>
          <div class="ev-info">
            <span class="ev-name">${pName(e.playerId)} ${minBadge}</span>
            <span class="ev-sub">كارت أحمر (طرد) • ${esc(team(e.teamId).name)}</span>
          </div>
          ${delBtn}
        </div>
      </div>`;
    }

    return `<div class="ev-wrap ${sideClass}">
      <div class="ev-box ev-goal">
        <span class="ev-icon">⚽</span>
        <div class="ev-info">
          <span class="ev-name">${pName(e.playerId)} ${minBadge}</span>
          <span class="ev-sub">${e.assistId ? `صناعة: ${pName(e.assistId)}` : `هدف • ${esc(team(e.teamId).name)}`}</span>
        </div>
        ${delBtn}
      </div>
    </div>`;
  }).join("")}</div>`;
}

// استيراد فرق ولعيبة من ملف JSON مرفوع من الجهاز
async function importDataFromJsonFile(file) {
  if (!file) return;
  const text = await file.text();
  const parsed = JSON.parse(text);
  const teamsArr = Array.isArray(parsed) ? parsed : (parsed.teams || []);
  const playersArr = Array.isArray(parsed) ? [] : (parsed.players || []);

  if (!teamsArr.length && !playersArr.length) {
    alert("الملف فاضي أو صيغته غير صحيحة");
    return;
  }

  if (!confirm(`سيتم استيراد ${teamsArr.length} فريق و ${playersArr.length} لاعب إلى قاعدة البيانات. متأكد؟`)) {
    return;
  }

  const batch = writeBatch(db);
  const nameToTeamId = new Map();

  for (const existing of data.teams) {
    if (existing.name) nameToTeamId.set(existing.name.trim(), existing.id);
  }

  for (const t of teamsArr) {
    const cleanName = String(t.name || "").trim();
    if (!cleanName) continue;
    if (nameToTeamId.has(cleanName)) continue;
    const ref = doc(collection(db, "teams"));
    batch.set(ref, {
      name: cleanName,
      logo: t.logo || "",
      coach: t.coach || "",
      coachAge: t.coachAge ? String(t.coachAge) : "",
      town: t.town || "",
      createdAt: serverTimestamp()
    });
    nameToTeamId.set(cleanName, ref.id);
  }

  for (const p of playersArr) {
    const cleanPName = String(p.name || "").trim();
    if (!cleanPName) continue;
    const resolvedTeamId = p.teamId || nameToTeamId.get(String(p.teamName || p.team || "").trim()) || "";
    if (!resolvedTeamId) continue;
    const pref = doc(collection(db, "players"));
    batch.set(pref, {
      name: cleanPName,
      teamId: resolvedTeamId,
      position: p.position || "وسط",
      photo: p.photo || "",
      age: p.age ? String(p.age) : "",
      town: p.town || "",
      createdAt: serverTimestamp()
    });
  }

  await batch.commit();
  alert("تم استيراد الفرق واللعيبة بنجاح!");
  render();
}

function teamSelect(selectedVal, usedIds, attrs) {
  const available = data.teams.filter(t => t.id === selectedVal || !usedIds.has(t.id));
  return `<select ${attrs}>
    <option value="">-- اختار فريق --</option>
    ${available.map(t => `<option value="${t.id}" ${t.id === selectedVal ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
  </select>`;
}

function renderFormatBuilder() {
  const fmt = format();
  const allUsed = new Set();

  if (fmt === "g4" || fmt === "g8") {
    const groups = fmt === "g4" ? [..."ABCD"] : [..."ABCDEFGH"];
    return `<div class="card">
      <h3>تظبيط ${FORMATS[fmt]}</h3>
      <p class="help">اختار فرق كل مجموعة، وبعدين هنولّد كل الماتشات عشان توزعها على الجولات براحتك.</p>
      ${groups.map(g => {
        const slots = draft[fmt][g] || ["", "", "", ""];
        return `<div class="card" style="background:var(--bg)">
          <b>مجموعة ${g}</b>
          <div style="display:grid;gap:6px;margin-top:8px">
            ${slots.map((val, idx) => {
              const sel = teamSelect(val, allUsed, `data-slot="${fmt}|${g}|${idx}"`);
              if (val) allUsed.add(val);
              return `<label style="font-size:.85rem">خانة ${idx + 1}${sel}</label>`;
            }).join("")}
          </div>
        </div>`;
      }).join("")}
      <button id="genMatches" style="background:var(--main);color:var(--bg);font-weight:700">⚡ توليد ماتشات المجموعات</button>
    </div>`;
  }

  if (fmt === "league" || fmt === "ucl") {
    const listArr = draft[fmt];
    return `<div class="card">
      <h3>تظبيط ${FORMATS[fmt]}</h3>
      <p class="help">حدد الفرق المشاركة (كل فريق هيلاعب باقي الفرق المختارة).</p>
      <div style="display:grid;gap:6px;margin:8px 0">
        ${listArr.map((val, idx) => {
          const sel = teamSelect(val, allUsed, `data-slot="${fmt}|main|${idx}"`);
          if (val) allUsed.add(val);
          return `<label style="font-size:.85rem">فريق ${idx + 1}${sel}</label>`;
        }).join("")}
      </div>
      <div class="row">
        <button type="button" data-addslot="${fmt}">+ إضافة خانة فريق</button>
        <button id="genMatches" style="background:var(--main);color:var(--bg);font-weight:700">⚡ توليد ماتشات الدوري</button>
      </div>
    </div>`;
  }

  return `<div class="card">
    <h3>تظبيط ${FORMATS.ko}</h3>
    <label>الدور الإقصائي
      <select id="koRound">
        ${KO.map(r => `<option ${r === draft.ko.round ? "selected" : ""}>${r}</option>`).join("")}
      </select>
    </label>
    <div style="display:grid;gap:8px;margin:8px 0">
      ${draft.ko.pairs.map((pair, pIdx) => {
        const s1 = teamSelect(pair[0], allUsed, `data-ko="${pIdx}|0"`);
        if (pair[0]) allUsed.add(pair[0]);
        const s2 = teamSelect(pair[1], allUsed, `data-ko="${pIdx}|1"`);
        if (pair[1]) allUsed.add(pair[1]);
        return `<div class="card" style="background:var(--bg)">
          <b>مواجهة ${pIdx + 1}</b>
          <div style="display:grid;gap:6px;margin-top:6px">${s1}${s2}</div>
        </div>`;
      }).join("")}
    </div>
    <div class="row">
      <button type="button" data-addslot="ko">+ إضافة مواجهة</button>
      <button id="genMatches" style="background:var(--main);color:var(--bg);font-weight:700">⚡ توليد مواجهات الإقصائيات</button>
    </div>
  </div>`;
}

// توليد الماتشات الخام بدون جولة عشان توزعها أنت في صفحة الجولات
async function generateMatchesForFormat() {
  const fmt = format();
  const todayStr = day(new Date());
  const batch = writeBatch(db);
  let count = 0;

  const pushMatch = (group, team1Id, team2Id) => {
    const ref = doc(collection(db, "matches"));
    batch.set(ref, {
      group,
      team1Id,
      team2Id,
      date: todayStr,
      time: "",
      round: "",
      referee: "",
      score1: null,
      score2: null,
      pen1: "",
      pen2: "",
      events: [],
      createdAt: serverTimestamp()
    });
    count++;
  };

  if (fmt === "g4" || fmt === "g8") {
    const groups = fmt === "g4" ? [..."ABCD"] : [..."ABCDEFGH"];
    for (const g of groups) {
      const teamsInG = (draft[fmt][g] || []).filter(Boolean);
      for (let i = 0; i < teamsInG.length; i++) {
        for (let j = i + 1; j < teamsInG.length; j++) {
          pushMatch(g, teamsInG[i], teamsInG[j]);
        }
      }
    }
  } else if (fmt === "league" || fmt === "ucl") {
    const grpLabel = fmt === "league" ? "الدوري" : "مرحلة الدوري";
    const teamsInL = draft[fmt].filter(Boolean);
    for (let i = 0; i < teamsInL.length; i++) {
      for (let j = i + 1; j < teamsInL.length; j++) {
        pushMatch(grpLabel, teamsInL[i], teamsInL[j]);
      }
    }
  } else if (fmt === "ko") {
    for (const [t1, t2] of draft.ko.pairs) {
      if (t1 && t2 && t1 !== t2) pushMatch(draft.ko.round, t1, t2);
    }
  }

  if (!count) return alert("اختار فريقين على الأقل الأول لتوليد الماتشات");
  await batch.commit();
  alert(`تم توليد ${count} ماتش! روح دلوقتي على "تنظيم الجولات (زي يلا شوت)" عشان تختار ماتشات كل جولة.`);
  location.hash = "admin/rounds";
}

// صفحة تنظيم الجولات (زي يلا شوت)
function renderRoundBuilder() {
  const unassigned = data.matches.filter(m => !m.round || isNaN(+m.round));
  const chosenMatchIds = new Set(roundDraft.slots.map(s => s.matchId).filter(Boolean));
  const busyTeams = new Set();

  data.matches.filter(m => String(m.round) === String(roundDraft.roundNum)).forEach(m => {
    busyTeams.add(m.team1Id);
    busyTeams.add(m.team2Id);
  });
  roundDraft.slots.forEach(s => {
    const m = data.matches.find(x => x.id === s.matchId);
    if (m) { busyTeams.add(m.team1Id); busyTeams.add(m.team2Id); }
  });

  return `${backToAdmin()}
    <h2>📅 تنظيم الجولات (زي يلا شوت)</h2>
    <p class="help">اختار رقم الجولة وتاريخها، وحدد ماتشات اليوم. أي ماتش تختاره بيختفي من القائمة اللي بعدها، وأي فريق عنده ماتش في الجولة دي مش هيظهر تاني.</p>

    <div class="card">
      <div class="row">
        <label style="flex:1">رقم الجولة
          <input id="rDraftNum" type="number" min="1" value="${esc(roundDraft.roundNum)}">
        </label>
        <label style="flex:1">تاريخ يوم الجولة
          <input id="rDraftDate" type="date" value="${esc(roundDraft.date)}">
        </label>
      </div>

      <div style="display:grid;gap:8px;margin:12px 0">
        ${roundDraft.slots.map((slot, idx) => {
          const options = unassigned.filter(m => {
            if (m.id === slot.matchId) return true;
            if (chosenMatchIds.has(m.id)) return false;
            if (busyTeams.has(m.team1Id) || busyTeams.has(m.team2Id)) return false;
            return true;
          });

          return `<div class="card" style="background:var(--bg);margin:0">
            <b>ماتش ${idx + 1} في الجولة ${esc(roundDraft.roundNum)}</b>
            <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:6px">
              <select data-rslot="${idx}">
                <option value="">-- اختار ماتش --</option>
                ${options.map(m => `<option value="${m.id}" ${m.id === slot.matchId ? "selected" : ""}>
                  [${esc(label(m.group))}] ${esc(team(m.team1Id).name)} × ${esc(team(m.team2Id).name)}
                </option>`).join("")}
              </select>
              <input type="time" data-rtime="${idx}" value="${esc(slot.time)}">
            </div>
          </div>`;
        }).join("")}
      </div>

      <div class="row">
        <button type="button" id="addRoundSlot">+ خانة ماتش إضافية</button>
        <button type="button" id="saveRound" style="background:var(--main);color:var(--bg);font-weight:700">✅ حفظ الجولة ${esc(roundDraft.roundNum)}</button>
      </div>
    </div>

    <div class="card">
      <h3>ماتشات متبقية لسه متوزعتش (${unassigned.length})</h3>
      ${unassigned.length ? unassigned.map(m => `<div class="row" style="border-bottom:1px solid #8883;padding:6px 0">
        <span><small style="color:var(--mute)">[${esc(label(m.group))}]</small> ${esc(team(m.team1Id).name)} × ${esc(team(m.team2Id).name)}</span>
      </div>`).join("") : `<p class="help">كل الماتشات اتوزعت على الجولات بنجاح!</p>`}
    </div>`;
}

async function saveRoundSlots() {
  const validSlots = roundDraft.slots.filter(s => s.matchId);
  if (!validSlots.length) return alert("اختار ماتش واحد على الأقل عشان تحفظ الجولة");
  const batch = writeBatch(db);
  for (const s of validSlots) {
    batch.update(doc(db, "matches", s.matchId), {
      round: String(roundDraft.roundNum),
      date: roundDraft.date,
      time: s.time || ""
    });
  }
  await batch.commit();
  alert(`تم حفظ ${validSlots.length} ماتش في الجولة ${roundDraft.roundNum} بتاريخ ${roundDraft.date}!`);
  roundDraft.roundNum = String((+roundDraft.roundNum || 1) + 1);
  const nextD = new Date(roundDraft.date);
  nextD.setDate(nextD.getDate() + 1);
  roundDraft.date = day(nextD);
  roundDraft.slots = roundDraft.slots.map(s => ({ matchId: "", time: s.time }));
  render();
}

function renderMatchesByRounds(matchesArr) {
  if (!matchesArr.length) return `<p class="card center">مفيش ماتشات</p>`;

  const rounds = [...new Set(matchesArr.map(m => m.round).filter(Boolean))].sort((a, b) => (+a || 999) - (+b || 999));

  const filterBar = rounds.length ? `<div class="tabs" style="margin-top:4px">
    <button data-rfilter="all" class="${roundFilter === "all" ? "on" : ""}">كل الجولات</button>
    ${rounds.map(r => `<button data-rfilter="${esc(r)}" class="${roundFilter === String(r) ? "on" : ""}">${esc(roundText(r))}</button>`).join("")}
  </div>` : "";

  const filtered = roundFilter === "all" ? matchesArr : matchesArr.filter(m => String(m.round) === roundFilter);

  if (roundFilter !== "all" || !rounds.length) {
    return filterBar + list(filtered);
  }

  let html = filterBar;
  for (const r of rounds) {
    const rMatches = matchesArr.filter(m => String(m.round) === String(r));
    html += `<h3>📅 ${esc(roundText(r))}</h3>${list(rMatches)}`;
  }
  const noRound = matchesArr.filter(m => !m.round);
  if (noRound.length) {
    html += `<h3>⏳ ماتشات لسه متحددتش جولتها</h3>${list(noRound)}`;
  }
  return html;
}

function renderLeagueTab() {
  if (leagueTab === 0) return renderMatchesByRounds(data.matches);

  if (leagueTab === 1) {
    const groupsHtml = groupNames().map(g => `<div class="card scroll"><h3>${label(g)}</h3><table>
      <tr><th>#</th><th>الفريق</th><th>لعب</th><th>ف</th><th>ت</th><th>خ</th><th>+/-</th><th>ن</th></tr>
      ${table(g).map((r, i) => `<tr><td>${i + 1}</td><td><a href="#t/${r.id}">${esc(team(r.id).name)}</a></td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td dir="ltr">${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`).join("")}
      </table>${format() === "ucl" ? '<p class="help">أول 8 يتأهلوا مباشرة، ومن 9 لـ24 يلعبوا ملحق.</p>' : ""}</div>`).join("");

    const koHtml = format() === "league" ? "" : KO.map(k => {
      const ms = data.matches.filter(m => m.group === k);
      return ms.length ? `<h3>${k}</h3>${list(ms)}` : "";
    }).join("");

    return groupsHtml + koHtml;
  }

  if (leagueTab === 2) {
    const sortedNews = [...data.news].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    return sortedNews.map(n => `<article class="card">
      ${n.image ? `<img class="news-img" src="${esc(n.image)}" alt="">` : ""}
      <h3>${esc(n.title)}</h3>
      <p class="help">${dateOf(n)}</p>
      <p style="margin-top:6px;white-space:pre-line">${esc(n.body)}</p>
      ${admin ? `<button style="margin-top:8px" data-del="news/${n.id}">حذف الخبر</button>` : ""}
    </article>`).join("") || `<p class="card center">مفيش أخبار منشورة حالياً</p>`;
  }

  if (leagueTab === 3) {
    const rows = data.players.map(p => ({ p, ...stats(p.id) })).filter(r => r.goals > 0)
      .sort((a, b) => b.goals - a.goals || b.assists - a.assists);
    return `<div class="card scroll"><table><tr><th>#</th><th>اللاعب</th><th>الفريق</th><th>الأهداف</th></tr>
      ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><a href="#p/${r.p.id}">${img(r.p.photo)} ${esc(r.p.name)}</a></td><td>${esc(team(r.p.teamId).name)}</td><td><b>${r.goals}</b></td></tr>`).join("")}
      </table>${rows.length ? "" : '<p class="center help">لسه مفيش أهداف متسجلة</p>'}</div>`;
  }

  if (leagueTab === 4) {
    const rows = data.players.map(p => ({ p, ...stats(p.id) })).filter(r => r.contrib > 0)
      .sort((a, b) => b.contrib - a.contrib || b.goals - a.goals);
    return `<div class="card scroll"><table><tr><th>#</th><th>اللاعب</th><th>أهداف</th><th>صناعة</th><th>المجموع</th></tr>
      ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><a href="#p/${r.p.id}">${img(r.p.photo)} ${esc(r.p.name)}</a></td><td>${r.goals}</td><td>${r.assists}</td><td><b>${r.contrib}</b></td></tr>`).join("")}
      </table>${rows.length ? "" : '<p class="center help">لسه مفيش مساهمات متسجلة</p>'}</div>`;
  }
}

const backToAdmin = () => `<div class="row" style="margin-bottom:10px"><a class="btn" href="#admin">⬅️ رجوع للإعدادات</a></div>`;

function renderTeamsManager(field) {
  const q = teamSearch.trim().toLowerCase();
  const filteredTeams = data.teams.filter(t => {
    if (!q) return true;
    return String(t.name || "").toLowerCase().includes(q)
      || String(t.coach || "").toLowerCase().includes(q)
      || String(t.town || "").toLowerCase().includes(q);
  });

  const selectedT = data.teams.find(t => t.id === editTeamId) || filteredTeams[0] || data.teams[0] || null;
  if (selectedT && editTeamId !== selectedT.id) {
    editTeamId = selectedT.id;
  }

  const modeBar = `<div class="tabs">
    <button type="button" data-tmode="add" class="${teamMode === "add" ? "on" : ""}">➕ إضافة فريق جديد (${data.teams.length}/32)</button>
    <button type="button" data-tmode="edit" class="${teamMode === "edit" ? "on" : ""}">✏️ تعديل فريق (${data.teams.length})</button>
  </div>`;

  const searchBox = `<div class="card">
    <label>🔍 بحث بالكتابة (اسم الفريق، المدرب، أو المنطقة)
      <input id="teamSearchInput" type="search" value="${esc(teamSearch)}" placeholder="اكتب اسم الفريق أو المدرب أو المنطقة هنا...">
    </label>
  </div>`;

  if (teamMode === "add") {
    return `${backToAdmin()}
      <h2>🛡️ إدارة الفرق</h2>
      ${modeBar}
      <form id="team" class="card"><h3>إضافة فريق جديد (${data.teams.length}/32)</h3>
        ${field("اسم الفريق", `<input name="name" required>`)}
        ${field("لوجو الفريق (اختياري)", `<input name="file" type="file" accept="image/*">`)}
        ${field("اسم المدرب", `<input name="coach">`)}
        ${field("سن المدرب", `<input name="coachAge" type="number">`)}
        ${field("منطقة الفريق", `<input name="town">`)}
        <button>إضافة الفريق</button>
      </form>`;
  }

  return `${backToAdmin()}
    <h2>🛡️ تعديل بيانات ولوجو فريق</h2>
    ${modeBar}
    ${searchBox}

    <div class="card">
      <h3>نتائج البحث (${filteredTeams.length})</h3>
      <div style="display:grid;gap:6px;max-height:240px;overflow-y:auto;margin-top:8px">
        ${filteredTeams.length ? filteredTeams.map(t => {
          const active = selectedT && selectedT.id === t.id;
          return `<button type="button" data-pickteam="${t.id}" class="row" style="width:100%;text-align:start;${active ? "background:var(--main);color:var(--bg);font-weight:700" : ""}">
            <span>${img(t.logo)} ${esc(t.name)} <small style="opacity:.85">${t.coach ? "• " + esc(t.coach) : ""}${t.town ? " (" + esc(t.town) + ")" : ""}</small></span>
            <span>${active ? "محدد ✓" : "تعديل"}</span>
          </button>`;
        }).join("") : `<p class="help center">مفيش فريق مطابق للبحث</p>`}
      </div>
    </div>

    ${selectedT ? `<form id="editTeamForm" data-tid="${selectedT.id}" class="card">
      <div class="row" style="margin-bottom:4px">
        <h3>تعديل: ${esc(selectedT.name)}</h3>
        ${selectedT.logo ? img(selectedT.logo, "big") : ""}
      </div>
      ${field("اسم الفريق", `<input name="name" value="${esc(selectedT.name)}" required>`)}
      ${field("تغيير أو إضافة لوجو الفريق", `<input name="file" type="file" accept="image/*">`)}
      <label style="display:flex;align-items:center;gap:8px;font-weight:400">
        <input type="checkbox" name="removeLogo" style="width:auto">
        <span>إزالة اللوجو الحالي</span>
      </label>
      ${field("اسم المدرب", `<input name="coach" value="${esc(selectedT.coach ?? "")}">`)}
      ${field("سن المدرب", `<input name="coachAge" type="number" value="${esc(selectedT.coachAge ?? "")}">`)}
      ${field("منطقة الفريق", `<input name="town" value="${esc(selectedT.town ?? "")}">`)}
      <div class="row">
        <button>حفظ التعديلات</button>
        <button type="button" data-del="teams/${selectedT.id}" style="border-color:#ef4444;color:#ef4444">حذف الفريق</button>
      </div>
    </form>` : `<p class="card center">اختار فريق من البحث عشان تعدل بياناته ولوجوه</p>`}`;
}

function renderPlayersManager(opts, field) {
  const q = playerSearch.trim().toLowerCase();
  const filteredPlayers = data.players.filter(p => {
    if (!q) return true;
    const tName = team(p.teamId).name.toLowerCase();
    return String(p.name || "").toLowerCase().includes(q)
      || tName.includes(q)
      || String(p.position || "").toLowerCase().includes(q);
  });

  const selectedP = player(editPlayerId) || filteredPlayers[0] || data.players[0] || null;
  if (selectedP && editPlayerId !== selectedP.id) {
    editPlayerId = selectedP.id;
  }

  const modeBar = `<div class="tabs">
    <button type="button" data-pmode="add" class="${playerMode === "add" ? "on" : ""}">➕ إضافة لاعب جديد</button>
    <button type="button" data-pmode="edit" class="${playerMode === "edit" ? "on" : ""}">✏️ تعديل لاعب (${data.players.length})</button>
  </div>`;

  const searchBox = `<div class="card">
    <label>🔍 بحث بالكتابة (اسم اللاعب، الفريق، أو المركز)
      <input id="playerSearchInput" type="search" value="${esc(playerSearch)}" placeholder="اكتب اسم اللاعب أو الفريق هنا...">
    </label>
  </div>`;

  if (playerMode === "add") {
    return `${backToAdmin()}
      <h2>👟 إدارة اللعيبة</h2>
      ${modeBar}
      <form id="player" class="card"><h3>إضافة لاعب جديد</h3>
        ${field("اسم اللاعب", `<input name="name" required>`)}
        ${field("الفريق", `<select name="teamId" required>${opts()}</select>`)}
        ${field("المركز", `<select name="position"><option>حارس</option><option>دفاع</option><option>وسط</option><option>هجوم</option></select>`)}
        ${field("صورة اللاعب (اختياري)", `<input name="file" type="file" accept="image/*">`)}
        ${field("السن", `<input name="age" type="number">`)}
        ${field("المنطقة", `<input name="town">`)}
        <button>إضافة اللاعب</button>
      </form>`;
  }

  return `${backToAdmin()}
    <h2>👟 تعديل بيانات وصورة لاعب</h2>
    ${modeBar}
    ${searchBox}

    <div class="card">
      <h3>نتائج البحث (${filteredPlayers.length})</h3>
      <div style="display:grid;gap:6px;max-height:240px;overflow-y:auto;margin-top:8px">
        ${filteredPlayers.length ? filteredPlayers.map(p => {
          const active = selectedP && selectedP.id === p.id;
          return `<button type="button" data-pickplayer="${p.id}" class="row" style="width:100%;text-align:start;${active ? "background:var(--main);color:var(--bg);font-weight:700" : ""}">
            <span>${img(p.photo)} ${esc(p.name)} <small style="opacity:.85">(${esc(team(p.teamId).name)} • ${esc(p.position || "")})</small></span>
            <span>${active ? "محدد ✓" : "تعديل"}</span>
          </button>`;
        }).join("") : `<p class="help center">مفيش لاعب مطابق للبحث</p>`}
      </div>
    </div>

    ${selectedP ? `<form id="editPlayerForm" data-pid="${selectedP.id}" class="card">
      <div class="row" style="margin-bottom:4px">
        <h3>تعديل: ${esc(selectedP.name)}</h3>
        ${selectedP.photo ? img(selectedP.photo, "big") : ""}
      </div>
      ${field("اسم اللاعب", `<input name="name" value="${esc(selectedP.name)}" required>`)}
      ${field("الفريق", `<select name="teamId" required>${opts(selectedP.teamId)}</select>`)}
      ${field("المركز", `<select name="position">
        ${["حارس", "دفاع", "وسط", "هجوم"].map(pos => `<option ${selectedP.position === pos ? "selected" : ""}>${pos}</option>`).join("")}
      </select>`)}
      ${field("تغيير أو إضافة صورة اللاعب", `<input name="file" type="file" accept="image/*">`)}
      <label style="display:flex;align-items:center;gap:8px;font-weight:400">
        <input type="checkbox" name="removePhoto" style="width:auto">
        <span>إزالة الصورة الحالية</span>
      </label>
      ${field("السن", `<input name="age" type="number" value="${esc(selectedP.age ?? "")}">`)}
      ${field("المنطقة", `<input name="town" value="${esc(selectedP.town ?? "")}">`)}
      <div class="row">
        <button>حفظ التعديلات</button>
        <button type="button" data-del="players/${selectedP.id}" style="border-color:#ef4444;color:#ef4444">حذف اللاعب</button>
      </div>
    </form>` : `<p class="card center">اختار لاعب من البحث عشان تعدل بياناته وصورته</p>`}`;
}

const pages = {
  "": () => `<div class="cal-bar">
      <div class="cal-picker">
        <span>📅</span>
        <input id="topCal" type="date" value="${currentDate()}" aria-label="اختار التاريخ">
      </div>
      <div class="row" style="margin:0;gap:4px">
        <button data-step="-1" title="اليوم السابق">◀</button>
        <button data-day="0" class="${offset === 0 ? "on" : ""}" style="${offset === 0 ? "background:var(--main);color:var(--bg);font-weight:700" : ""}">النهارده</button>
        <button data-step="1" title="اليوم التالي">▶</button>
      </div>
    </div>
    <div class="days">${[[-1, "أمس"], [0, "النهارده"], [1, "بكرة"]].map(([n, t]) =>
      `<button data-day="${n}" class="${offset === n ? "on" : ""}">${t}</button>`).join("")}</div>
    ${list(data.matches.filter(m => dateOf(m) === currentDate()))}`,

  leagues: () => `<h2>🏆 الدوريات والبطولات</h2>
    <a class="card row" href="#league">
      <div>
        <b style="font-size:1.1rem">🌙 ${esc(leagueTitle())}</b>
        <div class="help">${esc(FORMATS[format()])} • ${data.teams.length} فريق</div>
      </div>
      <span>⬅️</span>
    </a>`,

  league: () => `<h2>🌙 ${esc(leagueTitle())}</h2>
    <div class="tabs">
      ${LEAGUE_TABS.map((t, i) => `<button data-ltab="${i}" class="${leagueTab === i ? "on" : ""}">${t}</button>`).join("")}
    </div>
    ${renderLeagueTab()}`,

  m: id => {
    const m = data.matches.find(x => x.id === id);
    if (!m) return "الماتش مش موجود";
    return `${matchCard(m)}<div class="card"><p>البطولة: ${esc(leagueTitle())}</p><p>الحكم: ${esc(m.referee) || "لم يحدد"}</p></div>
      <h3>أحداث الماتش</h3>
      ${renderMatchTimeline(m)}
      ${admin ? goalForm(m) + `<div class="row"><button data-edit="${m.id}">تعديل الماتش</button> <button data-del="matches/${m.id}">حذف الماتش</button></div>` : ""}`;
  },

  t: id => {
    const t = team(id), ms = data.matches.filter(m => [m.team1Id, m.team2Id].includes(id));
    const r = calc(ms).find(x => x.id === id) || { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    const ranks = groupNames().map(g => [g, table(g).findIndex(x => x.id === id)]).filter(x => x[1] >= 0)
      .map(([g, i]) => `المركز ${i + 1} في ${label(g)}`).join("، ") || "لسه ملوش ترتيب";
    return `<div class="center">${img(t.logo, "big")}<h2>${esc(t.name)}</h2>
      <p>المدرب: ${esc(t.coach) || "غير محدد"}${t.coachAge ? "، " + esc(t.coachAge) + " سنة" : ""}</p><p>المنطقة: ${esc(t.town) || "غير محددة"}</p></div>
      <a class="card center" href="#league" onclick="window._goRank=1">الترتيب: ${ranks}</a>
      <p class="card center">لعب ${r.p} | فاز ${r.w} | تعادل ${r.d} | خسر ${r.l} | له ${r.gf} | عليه ${r.ga}</p>
      <div class="days"><button data-past="0" class="${past ? "" : "on"}">الماتشات الجاية</button><button data-past="1" class="${past ? "on" : ""}">الماتشات الفائتة</button></div>
      ${list(ms.filter(m => played(m) === past))}
      <h3>اللعيبة</h3>${data.players.filter(p => p.teamId === id).map(playerRow).join("") || "<p>لسه مفيش</p>"}
      ${admin ? infoForm("teams", t, id, [["coach", "اسم المدرب"], ["coachAge", "سن المدرب"], ["town", "منطقة الفريق"]]) : ""}`;
  },

  p: id => {
    const p = player(id);
    if (!p) return "اللاعب مش موجود";
    const s = stats(id);
    return `<div class="center">${img(p.photo, "big")}<h2>${esc(p.name)}</h2><p>${esc(p.position)} | <a href="#t/${p.teamId}">${esc(team(p.teamId).name)}</a></p>
      <p>السن: ${esc(p.age) || "غير محدد"} | منين: ${esc(p.town) || "غير محدد"}</p></div>
      <p class="card center">أهداف ${s.goals} | أسيست ${s.assists} | مساهمات ${s.contrib}${s.yellows ? ` | أصفر ${s.yellows}` : ""}${s.reds ? ` | أحمر ${s.reds}` : ""}</p>
      <h3>ماتشات شارك بأحداث فيها</h3>${list(data.matches.filter(m => (m.events || []).some(e => e.playerId === id || e.assistId === id)))}
      ${admin ? infoForm("players", p, id, [["age", "السن"], ["town", "منين"]]) + `<button data-del="players/${id}">حذف اللاعب</button>` : ""}`;
  },

  admin: sub => {
    if (!admin) return `<form id="login" class="card"><h3>تسجيل الدخول</h3>
      <input name="email" type="email" placeholder="الإيميل" required>
      <input name="pass" type="password" placeholder="الباسورد" required><button>دخول</button></form>`;

    const opts = sel => `<option value="">اختار الفريق</option>` + data.teams.map(t => `<option value="${t.id}" ${t.id === sel ? "selected" : ""}>${esc(t.name)}</option>`).join("");
    const field = (title, input) => `<label>${title}${input}</label>`;

    if (sub === "system") {
      return `${backToAdmin()}
        <h2>⚙️ نظام البطولة وتوليد الماتشات</h2>
        <label class="card">اختار نظام البطولة
          <select id="format">
            ${Object.entries(FORMATS).map(([k, v]) => `<option value="${k}" ${k === format() ? "selected" : ""}>${v}</option>`).join("")}
          </select>
        </label>
        ${renderFormatBuilder()}`;
    }

    if (sub === "rounds") {
      return renderRoundBuilder();
    }

    if (sub === "teams") {
      return renderTeamsManager(field);
    }

    if (sub === "players") {
      return renderPlayersManager(opts, field);
    }

    if (sub === "matches") {
      const m = data.matches.find(x => x.id === editId) || {};
      return `${backToAdmin()}
        <h2>⚽ إدارة الماتشات والجولات</h2>
        <div class="row">
          <a class="btn" href="#admin/rounds" style="background:var(--main);color:var(--bg);font-weight:700">📅 تنظيم الجولات (زي يلا شوت)</a>
          <button id="wipeMatches" style="border-color:#ef4444;color:#ef4444">🗑️ مسح كل الماتشات (${data.matches.length})</button>
        </div>
        <form id="match" class="card"><h3>${editId ? "عدّل الماتش (الجولة/الوقت/التاريخ/النتيجة)" : "ضيف ماتش يدوي"}</h3>
          ${field("المجموعة أو الدور", `<select name="group">${[...groupNames(), ...(format() === "league" ? [] : KO)].map(g => `<option ${g === m.group ? "selected" : ""}>${g}</option>`).join("")}</select>`)}
          ${field("رقم الجولة (1، 2، 3...)", `<input name="round" type="number" min="1" value="${esc(!isNaN(+m.round) ? m.round : "")}">`)}
          ${field("الفريق الأول", `<select name="team1Id" required>${opts(m.team1Id)}</select>`)}${field("الفريق التاني", `<select name="team2Id" required>${opts(m.team2Id)}</select>`)}
          ${field("يوم الماتش", `<input name="date" type="date" value="${editId ? dateOf(m) : day(new Date())}" required>`)}${field("الساعة", `<input name="time" type="time" value="${esc(m.time || "")}">`)}
          ${field("الحكم", `<input name="referee" value="${esc(m.referee || "")}">`)}
          <p class="help">سيب النتيجة فاضية، وهي هتزيد لوحدها لما تسجل الأجوان.</p>
          ${field("أجوان الفريق الأول", `<input name="score1" type="number" min="0" value="${esc(m.score1 ?? "")}">`)}${field("أجوان الفريق التاني", `<input name="score2" type="number" min="0" value="${esc(m.score2 ?? "")}">`)}<p class="help">ركلات الترجيح: للإقصائيات بس لو خلص تعادل.</p>${field("ركلات الأول", `<input name="pen1" type="number" min="0" value="${esc(m.pen1 ?? "")}">`)}${field("ركلات التاني", `<input name="pen2" type="number" min="0" value="${esc(m.pen2 ?? "")}">`)}<button>حفظ الماتش</button></form>
        <div class="card"><h3>قائمة الماتشات بالجولات (اضغط لتسجيل هدف أو تعديل الموعد)</h3>${renderMatchesByRounds(data.matches)}</div>`;
    }

    if (sub === "news") {
      return `${backToAdmin()}
        <h2>📰 إدارة الأخبار</h2>
        <form id="newsForm" class="card"><h3>انشر خبر جديد</h3>
          ${field("عنوان الخبر", `<input name="title" required>`)}
          ${field("التفاصيل", `<textarea name="body" rows="3" required style="font:inherit;padding:8px;border-radius:10px;border:1px solid #8885;background:var(--card);color:var(--text)"></textarea>`)}
          ${field("صورة للخبر (اختياري)", `<input name="file" type="file" accept="image/*">`)}
          <button>نشر الخبر</button></form>`;
    }

    return `<div class="row">
      <button id="logout">خروج</button>
      <button id="wipeMatches">🗑️ مسح كل الماتشات</button>
      <button id="wipe">مسح كل البيانات</button>
    </div>

    <div class="card">
      <h3>📂 استيراد فرق ولاعيبة من ملف</h3>
      <p class="help">ارفع ملف JSON يحتوي على الفرق واللعيبة عشان يتضافوا تلقائياً لقاعدة البيانات.</p>
      <label style="margin-top:8px">اختار ملف البيانات (JSON)
        <input id="importJsonFile" type="file" accept=".json,application/json">
      </label>
    </div>

    <div class="card">
      <h3>إعدادات البطولة المنفصلة</h3>
      <p class="help">اختار القسم اللي عايز تظبطه في صفحة مستقلة:</p>
      <div style="display:grid;gap:8px;margin-top:10px">
        <a class="btn card" style="margin:0" href="#admin/system">⚙️ 1. نظام البطولة وتوليد الماتشات (${esc(FORMATS[format()])})</a>
        <a class="btn card" style="margin:0" href="#admin/rounds">📅 2. تنظيم الجولات (اختار ماتشات كل جولة زي يلا شوت)</a>
        <a class="btn card" style="margin:0" href="#admin/teams">🛡️ الفرق (${data.teams.length})</a>
        <a class="btn card" style="margin:0" href="#admin/players">👟 اللعيبة (${data.players.length})</a>
        <a class="btn card" style="margin:0" href="#admin/matches">⚽ كل الماتشات (${data.matches.length})</a>
        <a class="btn card" style="margin:0" href="#admin/news">📰 الأخبار (${data.news.length})</a>
      </div>
    </div>`;
  }
};

const infoForm = (col, item, id, fields) => `<form id="info" data-path="${col}/${id}" class="card"><h3>تعديل البيانات</h3>
  ${fields.map(([k, title]) => `<label>${title}<input name="${k}" value="${esc(item[k] ?? "")}"></label>`).join("")}<button>حفظ</button></form>`;

function goalForm(m) {
  const squad = data.players.filter(p => [m.team1Id, m.team2Id].includes(p.teamId));
  if (!squad.length) return `<p class="card">عشان تسجل حدث أو جول، ضيف لعيبة الفريقين الأول من صفحة الأدمن.</p>`;
  const opts = squad.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(team(p.teamId).name)})</option>`).join("");
  return `<form id="goal" data-id="${m.id}" class="card"><h3>تسجيل حدث في الماتش</h3>
    <label>نوع الحدث
      <select name="type">
        <option value="goal">⚽ هدف</option>
        <option value="yellow">🟨 كارت أصفر</option>
        <option value="red">🟥 كارت أحمر (طرد)</option>
      </select>
    </label>
    <label>اللاعب<select name="playerId" required><option value="">اختار اللاعب</option>${opts}</select></label>
    <label>مين صنعه (للأهداف فقط)<select name="assistId"><option value="">محدش</option>${opts}</select></label>
    <label>الدقيقة (مش لازم)<input name="minute" type="number" min="1"></label><button>إضافة الحدث</button></form>`;
}

const score = (m, teamId, n) => ({
  score1: Math.max(0, (+m.score1 || 0) + (teamId === m.team1Id ? n : 0)),
  score2: Math.max(0, (+m.score2 || 0) + (teamId === m.team2Id ? n : 0))
});

function updateBottomNav(page) {
  document.querySelectorAll(".bottom-nav a").forEach(a => a.classList.remove("on"));
  if (!page || page === "m") $('[data-nav="matches"]')?.classList.add("on");
  else if (["leagues", "league", "t", "p"].includes(page)) $('[data-nav="leagues"]')?.classList.add("on");
}

function render() {
  if (window._goRank) { leagueTab = 1; window._goRank = 0; }
  const [page, id] = location.hash.slice(1).split("/");
  updateBottomNav(page);
  $("#app").innerHTML = (pages[page] || pages[""])(id);
}

const refresh = () => { if (!$("#app form:focus-within")) render(); };

async function compress(file, maxDim = 200) {
  const bmp = await createImageBitmap(file), k = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/webp", 0.8);
}

document.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f)), btn = f.querySelector("button");
  btn.disabled = true;
  try {
    if (f.id === "login") await signInWithEmailAndPassword(auth, v.email, v.pass);
    else if (f.id === "team" || f.id === "player") {
      const image = v.file?.size ? await compress(v.file) : "";
      delete v.file;
      await addDoc(collection(db, f.id + "s"), { ...v, [f.id === "team" ? "logo" : "photo"]: image, createdAt: serverTimestamp() });
    }
    else if (f.id === "editTeamForm") {
      const tid = f.dataset.tid;
      const currentT = data.teams.find(t => t.id === tid);
      let logoVal = currentT?.logo || "";
      if (v.removeLogo) logoVal = "";
      else if (v.file?.size) logoVal = await compress(v.file);
      delete v.file;
      delete v.removeLogo;
      await updateDoc(doc(db, "teams", tid), {
        name: v.name,
        coach: v.coach || "",
        coachAge: v.coachAge || "",
        town: v.town || "",
        logo: logoVal
      });
      alert("تم تحديث بيانات الفريق بنجاح");
    }
    else if (f.id === "editPlayerForm") {
      const pid = f.dataset.pid;
      const currentP = player(pid);
      let photoVal = currentP?.photo || "";
      if (v.removePhoto) photoVal = "";
      else if (v.file?.size) photoVal = await compress(v.file);
      delete v.file;
      delete v.removePhoto;
      await updateDoc(doc(db, "players", pid), {
        name: v.name,
        teamId: v.teamId,
        position: v.position,
        age: v.age || "",
        town: v.town || "",
        photo: photoVal
      });
      alert("تم تحديث بيانات اللاعب بنجاح");
    }
    else if (f.id === "newsForm") {
      const image = v.file?.size ? await compress(v.file, 600) : "";
      delete v.file;
      await addDoc(collection(db, "news"), { ...v, image, date: day(new Date()), createdAt: serverTimestamp() });
    }
    else if (f.id === "match") {
      if (v.team1Id === v.team2Id) { alert("اختار فريقين مختلفين"); return; }
      v.score1 = v.score1 === "" ? null : +v.score1;
      v.score2 = v.score2 === "" ? null : +v.score2;
      if (editId) await updateDoc(doc(db, "matches", editId), v);
      else await addDoc(collection(db, "matches"), { ...v, events: [], createdAt: serverTimestamp() });
      editId = null;
    }
    else if (f.id === "info") await updateDoc(doc(db, ...f.dataset.path.split("/")), v);
    else if (f.id === "goal") {
      const m = data.matches.find(x => x.id === f.dataset.id);
      if (!m) return;
      const evType = v.type || "goal";
      const actor = player(v.playerId);
      if (!actor) return;
      const cleanAssist = evType === "goal" ? (v.assistId || "") : "";
      if (cleanAssist && v.playerId === cleanAssist) { alert("اللاعب مينفعش يصنع لنفسه"); return; }
      const newEvent = {
        type: evType,
        playerId: v.playerId,
        assistId: cleanAssist,
        minute: v.minute || "",
        teamId: actor.teamId
      };
      const nextScore = evType === "goal" ? score(m, actor.teamId, 1) : {};
      await updateDoc(doc(db, "matches", m.id), {
        events: [...(m.events || []), newEvent],
        ...nextScore
      });
    }
    if (f.id !== "editPlayerForm" && f.id !== "editTeamForm") f.reset();
    document.activeElement?.blur();
    render();
  } catch (err) { alert("حصلت مشكلة: " + err.message); }
  finally { btn.disabled = false; }
});

document.addEventListener("input", e => {
  if (e.target.id === "teamSearchInput") {
    teamSearch = e.target.value;
    render();
    const inp = $("#teamSearchInput");
    if (inp) {
      inp.focus();
      const len = inp.value.length;
      inp.setSelectionRange(len, len);
    }
  }
  else if (e.target.id === "playerSearchInput") {
    playerSearch = e.target.value;
    render();
    const inp = $("#playerSearchInput");
    if (inp) {
      inp.focus();
      const len = inp.value.length;
      inp.setSelectionRange(len, len);
    }
  }
});

document.addEventListener("click", async e => {
  if (e.target.closest('a[href="#"]')) offset = 0;

  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  try {
    if (d.tmode) { teamMode = d.tmode; render(); return; }
    if (d.pickteam) { editTeamId = d.pickteam; render(); return; }
    if (d.pmode) { playerMode = d.pmode; render(); return; }
    if (d.pickplayer) { editPlayerId = d.pickplayer; render(); return; }
    if (d.ltab !== undefined) { leagueTab = +d.ltab; render(); }
    if (d.rfilter !== undefined) { roundFilter = d.rfilter; render(); }
    if (d.past) { past = d.past === "1"; render(); }
    if (d.day !== undefined) { offset = +d.day; render(); }
    if (d.step) { offset += +d.step; render(); }
    if (d.addslot) {
      if (d.addslot === "league" || d.addslot === "ucl") draft[d.addslot].push("");
      if (d.addslot === "ko") draft.ko.pairs.push(["", ""]);
      render();
    }
    if (b.id === "addRoundSlot") {
      roundDraft.slots.push({ matchId: "", time: "21:00" });
      render();
    }
    if (b.id === "saveRound") {
      b.disabled = true;
      try { await saveRoundSlots(); } finally { b.disabled = false; }
    }
    if (b.id === "genMatches") {
      b.disabled = true;
      try { await generateMatchesForFormat(); } finally { b.disabled = false; }
    }
    if (b.id === "logout") {
      await signOut(auth);
      location.hash = "";
    }
    if (b.id === "wipeMatches" && confirm("هتمسح كل الماتشات نهائياً (الفرق واللعيبة هيفضلوا). متأكد؟")) {
      b.disabled = true;
      try {
        const batch = writeBatch(db);
        for (const m of data.matches) batch.delete(doc(db, "matches", m.id));
        await batch.commit();
        editId = null;
        render();
        alert("تم مسح كل الماتشات");
      } finally { b.disabled = false; }
    }
    if (b.id === "wipe" && confirm("هتمسح كل الفرق والماتشات واللعيبة والأخبار نهائياً. متأكد؟")) {
      b.disabled = true;
      try {
        const batch = writeBatch(db);
        for (const col of ["matches", "players", "teams", "news"])
          for (const item of data[col]) batch.delete(doc(db, col, item.id));
        await batch.commit();
        editId = null;
        render();
        alert("اتمسح كل حاجة");
      } finally { b.disabled = false; }
    }
    if (d.edit) { editId = d.edit; location.hash = "admin/matches"; }
    if (d.ungoal) {
      const m = data.matches.find(x => x.id === d.id);
      const idx = +d.ungoal;
      const ev = m?.events?.[idx];
      if (!m || !ev) return;
      const nextScore = isGoalEvent(ev) ? score(m, ev.teamId, -1) : {};
      await updateDoc(doc(db, "matches", m.id), {
        events: m.events.filter((_, i) => i !== idx),
        ...nextScore
      });
    }
    if (d.del && confirm("متأكد من الحذف؟")) {
      const [col, id] = d.del.split("/");
      if (col === "teams" && data.matches.some(m => [m.team1Id, m.team2Id].includes(id))) {
        alert("الفريق ليه ماتشات، احذفها الأول");
        return;
      }
      await deleteDoc(doc(db, col, id));
      if (col === "players" && editPlayerId === id) editPlayerId = "";
      if (col === "teams" && editTeamId === id) editTeamId = "";
    }
  } catch (err) { alert("حصلت مشكلة: " + err.message); }
});

document.addEventListener("change", async e => {
  const el = e.target;
  if (el.id === "importJsonFile") {
    try { await importDataFromJsonFile(el.files?.[0]); }
    catch (err) { alert("حصلت مشكلة في قراءة الملف: " + err.message); }
    finally { el.value = ""; }
    return;
  }
  if (el.id === "topCal") {
    setDateByString(el.value);
    return;
  }
  if (el.id === "format") {
    try { await setDoc(doc(db, "settings", "main"), { format: el.value }, { merge: true }); el.blur(); render(); }
    catch (err) { alert("حصلت مشكلة: " + err.message); }
    return;
  }
  if (el.id === "koRound") {
    draft.ko.round = el.value;
    return;
  }
  if (el.id === "rDraftNum") {
    roundDraft.roundNum = el.value;
    render();
    return;
  }
  if (el.id === "rDraftDate") {
    roundDraft.date = el.value;
    return;
  }
  if (el.dataset.rslot !== undefined) {
    roundDraft.slots[+el.dataset.rslot].matchId = el.value;
    render();
    return;
  }
  if (el.dataset.rtime !== undefined) {
    roundDraft.slots[+el.dataset.rtime].time = el.value;
    return;
  }
  if (el.dataset.slot) {
    const [fmt, grp, idx] = el.dataset.slot.split("|");
    if (grp === "main") draft[fmt][+idx] = el.value;
    else draft[fmt][grp][+idx] = el.value;
    render();
  }
  if (el.dataset.ko) {
    const [pIdx, side] = el.dataset.ko.split("|");
    draft.ko.pairs[+pIdx][+side] = el.value;
    render();
  }
});

// السحب يمين وشمال
let x = 0, y = 0;
addEventListener("touchstart", e => { x = e.touches[0].clientX; y = e.touches[0].clientY; });
addEventListener("touchend", e => {
  const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
  const page = location.hash.slice(1).split("/")[0];

  if (!page) {
    offset += dx > 0 ? 1 : -1;
    render();
  } else if (page === "league") {
    if (dx > 0 && leagueTab < LEAGUE_TABS.length - 1) { leagueTab++; render(); }
    else if (dx < 0 && leagueTab > 0) { leagueTab--; render(); }
  }
});

function applyTheme() {
  const t = localStorage.getItem("theme") || "auto", h = new Date().getHours();
  $("#theme").value = t;
  document.documentElement.dataset.theme = t !== "auto" ? t : h >= 6 && h < 16 ? "day" : h >= 16 && h < 19 ? "sunset" : "night";
}
$("#theme").onchange = e => { localStorage.setItem("theme", e.target.value); applyTheme(); };
applyTheme();

addEventListener("hashchange", () => { if (!location.hash.startsWith("#admin")) editId = null; render(); scrollTo(0, 0); });
onAuthStateChanged(auth, u => { admin = u?.email === ADMIN; render(); });
Object.keys(data).forEach(k => onSnapshot(collection(db, k),
  s => { data[k] = s.docs.map(d => ({ id: d.id, ...d.data() })); refresh(); },
  err => $("#app").textContent = "مش قادر أقرأ البيانات: " + err.message));
