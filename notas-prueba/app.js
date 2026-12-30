/* ==========================================================================
   NOTAS Y LOGROS PRO — Core Application Logic (100% Offline)
   By PhD. (C) Mauricio Alfonso Mora Aros
   Supports: Primaria, Primaria Rotativa, Bachillerato, Modo SED & Modo General
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'notas_y_logros_pro_v1';
  const DIM_COLORS = ['#059669', '#1d4ed8', '#7c3aed', '#d97706', '#0891b2'];
  const DAYS_ES = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes' };

  let state = null;
  let ui = {
    view: 'today',
    gbTab: 'attendance',
    courseGroupMode: 'course', // 'course' (Primaria) | 'subject' (Bachillerato)
    activeClassId: null,
    selectedDate: todayISO(),
    selectedAttCode: '1',
    selectedDimFilter: 'ALL',
    pendingSedParse: null,
    syncTargetClassId: null
  };

  /* ==================== UTILITIES ==================== */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isLite() {
    return window.NL_EDITION === 'LITE';
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function openModal(title, html) {
    document.getElementById('modal-title').innerHTML = title;
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('app-modal').classList.add('open');
  }

  function closeModal() {
    document.getElementById('app-modal').classList.remove('open');
  }
  window.closeModal = closeModal;

  /* ==================== DEFAULT DATA & DEMO (100% FICTIONAL) ==================== */
  function defaultAttendanceCodes() {
    return [
      { code: '1', label: 'Asistió', countsAsAbsence: false, attWeight: 1.0, quickAccess: true },
      { code: 'X', label: 'Falla / Inasistencia', countsAsAbsence: true, attWeight: 0.0, quickAccess: true },
      { code: 'R', label: 'Retardo', countsAsAbsence: false, attWeight: 0.8, quickAccess: true },
      { code: 'EX', label: 'Excusa justificada', countsAsAbsence: false, attWeight: 1.0, quickAccess: true },
      { code: 'U', label: 'Sin uniforme / Presentación', countsAsAbsence: false, attWeight: 0.85, quickAccess: true },
      { code: 'EV', label: 'Evadió clase', countsAsAbsence: true, attWeight: 0.0, quickAccess: true },
      { code: 'CO', label: 'Convivencia / Obs.', countsAsAbsence: false, attWeight: 0.7, quickAccess: true }
    ];
  }

  function defaultDimensions() {
    return [
      {
        id: uid('dim'),
        name: 'Socio-Afectivo',
        weight: 20,
        color: DIM_COLORS[0],
        includeAttendance: true,
        sedPrimaryCol: null,
        sedRecCol: null,
        sedCode: 'Logro 1',
        sedRecCode: 'Rec 1',
        sedText: 'Cumple con las normas de convivencia, asistencia, presentación personal y participación en clase.',
        sedRecText: 'Presenta compromiso y actividades de nivelación socio-afectiva.',
        activities: [
          { id: uid('act'), title: 'Autoevaluación y Actitud', date: todayISO() }
        ]
      },
      {
        id: uid('dim'),
        name: 'Cognitivo',
        weight: 40,
        color: DIM_COLORS[1],
        includeAttendance: false,
        sedPrimaryCol: null,
        sedRecCol: null,
        sedCode: 'Logro 2',
        sedRecCode: 'Rec 2',
        sedText: 'Comprende y aplica los conceptos teóricos fundamentales del período.',
        sedRecText: 'Presenta y sustenta taller escrito de refuerzo conceptual.',
        activities: [
          { id: uid('act'), title: 'Taller / Memorias', date: todayISO() },
          { id: uid('act'), title: 'Evaluación Período', date: todayISO() }
        ]
      },
      {
        id: uid('dim'),
        name: 'Corporo-Expresivo / Procedimental',
        weight: 40,
        color: DIM_COLORS[2],
        includeAttendance: false,
        sedPrimaryCol: null,
        sedRecCol: null,
        sedCode: 'Logro 3',
        sedRecCode: 'Rec 3',
        sedText: 'Ejecuta las actividades prácticas y proyectos con calidad y responsabilidad.',
        sedRecText: 'Demuestra y sustenta las actividades prácticas pendientes.',
        activities: [
          { id: uid('act'), title: 'Trabajo en Clase', date: todayISO() },
          { id: uid('act'), title: 'Ejecución Práctica', date: todayISO() }
        ]
      }
    ];
  }

  function createEmptyState() {
    return {
      isDemo: false,
      darkMode: false,
      profile: {
        docente: 'Docente',
        institucion: 'Institución Educativa',
        scale: { min: 1.0, max: 5.0, pass: 3.0, alto: 4.0, superior: 4.6, decimals: 1 }
      },
      attendanceCodes: defaultAttendanceCodes(),
      courses: [],
      classes: [],
      schedule: []
    };
  }

  /**
   * 100% FICTIONAL sample students (Ley 1581 compliant — zero real student data!)
   */
  function createDemoState() {
    const st = createEmptyState();
    st.isDemo = true;
    st.profile.docente = 'Prof. Ejemplo (Editable)';
    st.profile.institucion = 'I.E.D. Demo Pedagógico';

    // Course 1: Bachillerato 1001 (10 fictional students)
    const c1001Id = 'course_demo_1001';
    const stu1001 = [
      ['ALVARADO GÓMEZ', 'SOFÍA'],
      ['BENÍTEZ ROJAS', 'MATEO'],
      ['CASTAÑEDA VARGAS', 'VALENTINA'],
      ['DUARTE MORENO', 'SANTIAGO'],
      ['ESPINOSA TORRES', 'MARIANA'],
      ['FUENTES CASTILLO', 'DANIEL FELIPE'],
      ['GUTIÉRREZ SALAZAR', 'CAMILA ANDREA'],
      ['HERRERA CÁRDENAS', 'NICOLÁS'],
      ['JIMÉNEZ PARDO', 'LAURA NATALIA'],
      ['LÓPEZ MENDOZA', 'JUAN SEBASTIÁN']
    ].map((p, i) => ({ id: 'stu1001_' + (i + 1), apellidos: p[0], nombres: p[1], active: true }));

    // Course 2: Primaria 301 (8 fictional students, shared by 2 subjects!)
    const c301Id = 'course_demo_301';
    const stu301 = [
      ['ARÉVALO DÍAZ', 'EMILIANO'],
      ['BERNAL SUÁREZ', 'SALOMÉ'],
      ['CORREA PÉREZ', 'LUCAS'],
      ['DELGADO RÍOS', 'ISABELLA'],
      ['GARZÓN LEÓN', 'TOMÁS'],
      ['MONTOYA SILVA', 'ANTONELLA'],
      ['NAVARRO CRUZ', 'SAMUEL'],
      ['OSORIO VEGA', 'EMMA LUCÍA']
    ].map((p, i) => ({ id: 'stu301_' + (i + 1), apellidos: p[0], nombres: p[1], active: true }));

    st.courses = [
      { id: c1001Id, name: '1001', grado: 'Décimo', jornada: 'Tarde', students: stu1001 },
      { id: c301Id, name: '301', grado: 'Tercero (Primaria)', jornada: 'Mañana', students: stu301 }
    ];

    // Class 1: 1001 - Educación Física
    const dimsEF = defaultDimensions();
    dimsEF[0].sedCode = 'DemoL1P3'; dimsEF[0].sedRecCode = 'DemoL1P3r'; dimsEF[0].sedPrimaryCol = 10; dimsEF[0].sedRecCol = 11;
    dimsEF[1].sedCode = 'DemoL2P3'; dimsEF[1].sedRecCode = 'DemoL2P3r'; dimsEF[1].sedPrimaryCol = 12; dimsEF[1].sedRecCol = 13;
    dimsEF[2].sedCode = 'DemoL3P3'; dimsEF[2].sedRecCode = 'DemoL3P3r'; dimsEF[2].sedPrimaryCol = 14; dimsEF[2].sedRecCol = 15;

    const gradesEF = {};
    const sampleScores = [
      [4.5, 4.4, 4.6, 4.7, 4.8],
      [2.6, 2.8, 2.9, 3.6, 3.8],
      [4.8, 4.7, 4.9, 4.8, 4.7],
      [3.8, 3.5, 3.9, 4.0, 4.2],
      [4.2, 4.0, 4.1, 4.3, 4.4],
      [2.5, 2.6, 2.4, 2.8, 2.9],
      [4.6, 4.5, 4.7, 4.6, 4.5],
      [3.4, 3.2, 3.5, 3.7, 3.6],
      [4.0, 4.1, 4.2, 4.3, 4.0],
      [3.1, 2.7, 2.9, 3.8, 3.9]
    ];
    const d1 = todayISO();
    const attEF = {};
    attEF[d1] = {};
    stu1001.forEach((s, i) => {
      const sc = sampleScores[i];
      gradesEF[s.id] = {
        [dimsEF[0].activities[0].id]: sc[0],
        [dimsEF[1].activities[0].id]: sc[1],
        [dimsEF[1].activities[1].id]: sc[2],
        [dimsEF[2].activities[0].id]: sc[3],
        [dimsEF[2].activities[1].id]: sc[4]
      };
      attEF[d1][s.id] = i === 1 ? 'X' : (i === 5 ? 'X' : (i === 9 ? 'R' : '1'));
    });

    const clsEF = {
      id: 'cls_demo_ef',
      courseId: c1001Id,
      subjectName: 'Educación Física',
      periodo: '3',
      mode: 'GENERAL',
      dimensions: dimsEF,
      grades: gradesEF,
      attendance: attEF,
      sed: null
    };

    // Class 2 & 3: Primaria 301 sharing same roster!
    const dimsMat = defaultDimensions();
    dimsMat[2].name = 'Procedimental';
    const clsMat = {
      id: 'cls_demo_mat',
      courseId: c301Id,
      subjectName: 'Matemáticas',
      periodo: '3',
      mode: 'GENERAL',
      dimensions: dimsMat,
      grades: {},
      attendance: { [d1]: Object.fromEntries(stu301.map((s, i) => [s.id, i === 3 ? 'X' : '1'])) },
      sed: null
    };
    stu301.forEach((s, i) => {
      clsMat.grades[s.id] = {
        [dimsMat[0].activities[0].id]: 4.2,
        [dimsMat[1].activities[0].id]: i === 4 ? 2.7 : 4.1,
        [dimsMat[1].activities[1].id]: i === 4 ? 2.8 : 4.3,
        [dimsMat[2].activities[0].id]: 4.0,
        [dimsMat[2].activities[1].id]: 4.4
      };
    });

    const dimsLen = defaultDimensions();
    dimsLen[2].name = 'Comunicativo';
    const clsLen = {
      id: 'cls_demo_len',
      courseId: c301Id,
      subjectName: 'Lenguaje',
      periodo: '3',
      mode: 'GENERAL',
      dimensions: dimsLen,
      grades: {},
      attendance: {},
      sed: null
    };

    st.classes = [clsEF, clsMat, clsLen];

    const dow = new Date().getDay();
    const todayNum = (dow >= 1 && dow <= 5) ? dow : 1;
    st.schedule = [
      { id: uid('sch'), day: todayNum, start: '07:00', end: '08:00', classId: clsMat.id },
      { id: uid('sch'), day: todayNum, start: '08:00', end: '09:00', classId: clsLen.id },
      { id: uid('sch'), day: todayNum, start: '13:30', end: '15:00', classId: clsEF.id }
    ];

    return st;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.courses) && Array.isArray(parsed.classes)) {
          state = parsed;
          if (!state.attendanceCodes || !state.attendanceCodes.length) {
            state.attendanceCodes = defaultAttendanceCodes();
          } else {
            state.attendanceCodes.forEach(a => {
              if (a.quickAccess === undefined) a.quickAccess = true;
            });
          }
          return;
        }
      }
    } catch (e) {
      console.warn('Error cargando estado:', e);
    }
    state = createDemoState();
    saveState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('⚠️ Memoria local llena. Exporta un respaldo JSON en Ajustes.');
    }
  }

  function getCourse(courseId) {
    return state.courses.find(c => c.id === courseId) || null;
  }

  function getClass(classId) {
    return state.classes.find(c => c.id === classId) || null;
  }

  function getActiveClass() {
    if (!state.classes.length) return null;
    let cls = getClass(ui.activeClassId);
    if (!cls) {
      cls = state.classes[0];
      ui.activeClassId = cls.id;
    }
    return cls;
  }

  /* ==================== CALCULATION ENGINE ==================== */
  function getAttCodeObj(codeStr) {
    const up = String(codeStr || '').trim().toUpperCase();
    return state.attendanceCodes.find(a => a.code.toUpperCase() === up) || null;
  }

  function computeStudentRow(cls, stu) {
    const scale = state.profile.scale;
    const minS = scale.min || 1.0;
    const maxS = scale.max || 5.0;
    const passS = scale.pass || 3.0;

    // 1. Attendance counts & optional attendance grade
    let absences = 0;
    let attTotalWeight = 0;
    let attDaysCount = 0;
    const attDates = Object.keys(cls.attendance || {});
    attDates.forEach(dt => {
      const code = cls.attendance[dt] ? cls.attendance[dt][stu.id] : '';
      if (!code) return;
      const obj = getAttCodeObj(code);
      if (obj) {
        if (obj.countsAsAbsence) absences++;
        attTotalWeight += (typeof obj.attWeight === 'number' ? obj.attWeight : 1.0);
        attDaysCount++;
      } else if (String(code).toUpperCase() === 'X') {
        absences++;
        attDaysCount++;
      }
    });

    const attScore = attDaysCount > 0
      ? (minS + (maxS - minS) * (attTotalWeight / attDaysCount))
      : null;

    // 2. Dimension grades & SI/NO logros
    const stuGrades = (cls.grades && cls.grades[stu.id]) || {};
    const overrides = stuGrades._dimOverride || {};
    const dimResults = {};

    let weightedSum = 0;
    let weightUsed = 0;

    cls.dimensions.forEach(dim => {
      const vals = [];
      if (dim.includeAttendance && attScore !== null) {
        vals.push(attScore);
      }
      (dim.activities || []).forEach(act => {
        const raw = stuGrades[act.id];
        if (raw !== undefined && raw !== '' && raw !== null && !isNaN(Number(raw))) {
          vals.push(Number(raw));
        }
      });

      const score = vals.length > 0
        ? vals.reduce((a, b) => a + b, 0) / vals.length
        : null;

      let autoLogro = '';
      if (score !== null) {
        const roundedDim = Number(score.toFixed(scale.decimals));
        autoLogro = roundedDim >= passS ? 'SI' : 'NO';
      }
      const manual = overrides[dim.id] || null;
      const logro = manual || autoLogro;

      dimResults[dim.id] = {
        score: score,
        autoLogro: autoLogro,
        manualOverride: manual,
        logro: logro
      };

      if (score !== null && dim.weight > 0) {
        weightedSum += score * (dim.weight / 100);
        weightUsed += (dim.weight / 100);
      }
    });

    // If all dimensions have scores, use exact weightedSum; if partial, normalize by weightUsed
    let finalGrade = null;
    const totalConfiguredWeight = cls.dimensions.reduce((s, d) => s + (Number(d.weight) || 0), 0) / 100;
    if (weightUsed > 0) {
      finalGrade = Math.abs(weightUsed - totalConfiguredWeight) < 0.001 && Math.abs(totalConfiguredWeight - 1) < 0.01
        ? weightedSum
        : (weightedSum / weightUsed);
      finalGrade = Math.max(minS, Math.min(maxS, finalGrade));
    } else if (stuGrades._importedGrade !== undefined && stuGrades._importedGrade !== null) {
      finalGrade = Number(stuGrades._importedGrade);
    }

    let level = '';
    if (finalGrade !== null) {
      const r = Number(finalGrade.toFixed(scale.decimals));
      if (r >= (scale.superior || 4.6)) level = 'Superior';
      else if (r >= (scale.alto || 4.0)) level = 'Alto';
      else if (r >= passS) level = 'Básico';
      else level = 'Bajo';
    }

    return {
      student: stu,
      absences: absences,
      attScore: attScore,
      dimResults: dimResults,
      finalGrade: finalGrade,
      recovery: stuGrades._recovery !== undefined ? stuGrades._recovery : '',
      level: level
    };
  }

  function computeClassRows(cls) {
    const course = getCourse(cls.courseId);
    if (!course) return [];
    return course.students.map(stu => computeStudentRow(cls, stu));
  }

  /* ==================== NAVIGATION & THEME ==================== */
  function switchView(viewName) {
    ui.view = viewName;
    document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
    const sec = document.getElementById('view-' + viewName);
    if (sec) sec.classList.add('active');

    document.querySelectorAll('.dnav-btn, .bnav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  window.switchView = switchView;

  function renderCurrentView() {
    document.getElementById('demo-banner').style.display = state.isDemo ? 'flex' : 'none';
    document.getElementById('header-sub').textContent =
      `${state.profile.institucion || 'Offline'} · ${state.courses.length} curso(s) · ${state.classes.length} clase(s)`;

    if (ui.view === 'today') renderToday();
    else if (ui.view === 'courses') renderCourses();
    else if (ui.view === 'gradebook') renderGradebook();
    else if (ui.view === 'export') renderExportView();
    else if (ui.view === 'settings') renderSettingsView();
  }

  function toggleTheme() {
    state.darkMode = !state.darkMode;
    applyTheme();
    saveState();
  }
  window.toggleTheme = toggleTheme;

  function applyTheme() {
    document.body.classList.toggle('dark', Boolean(state.darkMode));
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = state.darkMode ? '☀️' : '🌙';
  }

  /* ==================== VIEW 1: MI DÍA ==================== */
  function renderToday() {
    const totalStudents = state.courses.reduce((s, c) => s + c.students.filter(st => st.active !== false).length, 0);
    const sedCount = state.classes.filter(c => c.sed && c.sed.rawBase64).length;

    document.getElementById('home-kpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-ico" style="background:var(--primary-soft); color:var(--primary);">🏫</div>
        <div><div class="kpi-val">${state.courses.length}</div><div class="kpi-lbl">Cursos</div></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-ico" style="background:var(--purple-soft); color:var(--purple);">📚</div>
        <div><div class="kpi-val">${state.classes.length}</div><div class="kpi-lbl">Clases / Materias</div></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-ico" style="background:var(--cyan-soft); color:var(--cyan);">👥</div>
        <div><div class="kpi-val">${totalStudents}</div><div class="kpi-lbl">Estudiantes</div></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-ico" style="background:var(--emerald-soft); color:var(--emerald);">📗</div>
        <div><div class="kpi-val">${sedCount}</div><div class="kpi-lbl">Plantillas SED .xls</div></div>
      </div>
    `;

    const selDay = Number(document.getElementById('today-day-select').value || 1);
    document.getElementById('today-day-label').textContent = DAYS_ES[selDay] || 'Lunes';

    const now = new Date();
    const curDow = now.getDay();
    const curMin = now.getHours() * 60 + now.getMinutes();

    const slots = (state.schedule || [])
      .filter(s => Number(s.day) === selDay)
      .sort((a, b) => (a.start || '').localeCompare(b.start || ''));

    const listEl = document.getElementById('today-schedule-list');
    if (!slots.length) {
      listEl.innerHTML = `
        <div class="empty-box" style="padding:18px 10px;">
          <div style="font-size:1.6rem; margin-bottom:5px;">🕒</div>
          <div style="font-weight:700; margin-bottom:4px;">Sin bloques configurados para el ${DAYS_ES[selDay]}</div>
          <div style="font-size:0.82rem; margin-bottom:10px;">Configura tu horario semanal (Primaria o Bachillerato) para entrar a cada clase en 1 toque.</div>
          <button type="button" class="btn btn-sm btn-primary" onclick="openScheduleModal()">➕ Configurar Horario</button>
        </div>
      `;
    } else {
      listEl.innerHTML = slots.map(slot => {
        const cls = getClass(slot.classId);
        if (!cls) return '';
        const course = getCourse(cls.courseId);
        const [sh, sm] = (slot.start || '00:00').split(':').map(Number);
        const [eh, em] = (slot.end || '00:00').split(':').map(Number);
        const isNow = (curDow === selDay) && (curMin >= sh * 60 + sm) && (curMin <= eh * 60 + em);
        return `
          <div class="slot-card ${isNow ? 'now' : ''}">
            <div>
              <div class="slot-time">
                ${isNow ? '🟢 EN CLASE AHORA · ' : '🕒 '}${esc(slot.start)} – ${esc(slot.end)}
              </div>
              <div class="slot-title">${esc(course ? course.name : '')} · ${esc(cls.subjectName)}</div>
              <div class="slot-meta">
                Período ${esc(cls.periodo)} · ${course ? course.students.filter(x => x.active !== false).length : 0} estudiantes
                ${cls.sed ? ' · <span class="badge b-green">SED .xls ✓</span>' : ''}
              </div>
            </div>
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-emerald" onclick="jumpToClass('${cls.id}', 'attendance')">✅ Asistencia</button>
              <button type="button" class="btn btn-sm btn-primary" onclick="jumpToClass('${cls.id}', 'grades')">📝 Notas</button>
            </div>
          </div>
        `;
      }).join('');
    }

    // Quick classes list
    const quickEl = document.getElementById('home-quick-classes');
    if (!state.classes.length) {
      quickEl.innerHTML = `<div class="empty-box" style="padding:14px;">Aún no hay clases. Toca <b>📂 Importar Plantilla SED (.xls)</b> o <b>➕ Nuevo Curso / Materia</b>.</div>`;
    } else {
      quickEl.innerHTML = state.classes.slice(0, 8).map(cls => {
        const course = getCourse(cls.courseId);
        return `
          <div class="class-row">
            <div class="class-row-info">
              <div class="class-row-title">${esc(course ? course.name : 'Curso')} — ${esc(cls.subjectName)}</div>
              <div class="class-row-meta">
                <span>Período ${esc(cls.periodo)}</span>
                <span>• ${cls.dimensions.length} dim.</span>
                <span>• ${course ? course.students.filter(x => x.active !== false).length : 0} est.</span>
                ${cls.sed ? '<span class="badge b-green">SED .xls ✓</span>' : '<span class="badge b-gray">Modo General</span>'}
              </div>
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-sm btn-soft-green" onclick="jumpToClass('${cls.id}', 'attendance')">✅</button>
              <button type="button" class="btn btn-sm btn-primary" onclick="jumpToClass('${cls.id}', 'grades')">Abrir</button>
            </div>
          </div>
        `;
      }).join('');
    }
  }
  window.renderToday = renderToday;

  function jumpToClass(classId, subTab) {
    ui.activeClassId = classId;
    ui.gbTab = subTab || 'attendance';
    ui.selectedDimFilter = 'ALL';
    switchView('gradebook');
  }
  window.jumpToClass = jumpToClass;

  /* ==================== VIEW 2: CURSOS Y MATERIAS ==================== */
  function setCourseGroupMode(mode) {
    ui.courseGroupMode = mode;
    document.getElementById('seg-by-course').classList.toggle('active', mode === 'course');
    document.getElementById('seg-by-subject').classList.toggle('active', mode === 'subject');
    renderCourses();
  }
  window.setCourseGroupMode = setCourseGroupMode;

  function renderCourses() {
    const el = document.getElementById('courses-container');
    if (!state.courses.length) {
      el.innerHTML = `
        <div class="empty-box" style="grid-column:1/-1;">
          <div class="empty-ico">🏫</div>
          <h3>Todavía no tienes cursos registrados</h3>
          <p>Importa una plantilla <b>.xls</b> de Apoyo Escolar SED o crea un curso manual.</p>
          <button type="button" class="btn btn-emerald" onclick="openSedImportPicker()">📂 Importar Plantilla SED (.xls)</button>
        </div>
      `;
      return;
    }

    if (ui.courseGroupMode === 'course') {
      // PRIMARIA / GROUPED BY COURSE
      el.innerHTML = state.courses.map(course => {
        const clsList = state.classes.filter(c => c.courseId === course.id);
        const activeCount = course.students.filter(s => s.active !== false).length;
        return `
          <div class="group-card">
            <div class="group-header">
              <div>
                <h3 class="group-name">🏫 Curso ${esc(course.name)}</h3>
                <div class="card-sub">${esc(course.grado || '')} ${course.jornada ? '· ' + esc(course.jornada) : ''} · <b>${activeCount} estudiantes</b></div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="btn btn-xs btn-outline" onclick="openStudentsModal('${course.id}')">👥 Lista</button>
                <button type="button" class="btn btn-xs btn-soft-blue" onclick="openNewClassModal('${course.id}')">➕ Materia</button>
              </div>
            </div>
            <div class="class-chip-list">
              ${clsList.length ? clsList.map(cls => `
                <div class="class-row">
                  <div class="class-row-info">
                    <div class="class-row-title">📚 ${esc(cls.subjectName)} <span class="badge b-blue">P${esc(cls.periodo)}</span></div>
                    <div class="class-row-meta">
                      <span>${cls.dimensions.length} dimensiones</span>
                      ${cls.sed ? '<span class="badge b-green">SED .xls vinculada</span>' : '<span class="badge b-gray">Sin .xls SED</span>'}
                    </div>
                  </div>
                  <div style="display:flex; gap:5px;">
                    <button type="button" class="btn btn-xs btn-emerald" onclick="jumpToClass('${cls.id}', 'attendance')">✅</button>
                    <button type="button" class="btn btn-xs btn-primary" onclick="jumpToClass('${cls.id}', 'grades')">Notas</button>
                    <button type="button" class="btn btn-xs btn-soft-red" onclick="deleteClass('${cls.id}')" title="Eliminar materia">🗑️</button>
                  </div>
                </div>
              `).join('') : '<div style="font-size:0.82rem; color:var(--text-3); padding:6px;">Sin materias todavía. Toca <b>➕ Materia</b> o importa un .xls SED.</div>'}
            </div>
          </div>
        `;
      }).join('');
    } else {
      // BACHILLERATO / GROUPED BY SUBJECT
      const bySubj = {};
      state.classes.forEach(cls => {
        const key = (cls.subjectName || 'Sin nombre').trim();
        if (!bySubj[key]) bySubj[key] = [];
        bySubj[key].push(cls);
      });
      const keys = Object.keys(bySubj).sort();
      if (!keys.length) {
        el.innerHTML = `<div class="empty-box" style="grid-column:1/-1;">Crea o importa una materia para ver esta vista.</div>`;
        return;
      }
      el.innerHTML = keys.map(subj => `
        <div class="group-card">
          <div class="group-header">
            <div>
              <h3 class="group-name">📚 ${esc(subj)}</h3>
              <div class="card-sub">${bySubj[subj].length} curso(s) asignado(s)</div>
            </div>
            <button type="button" class="btn btn-xs btn-soft-blue" onclick="openNewClassModal(null, '${esc(subj)}')">➕ Otro curso</button>
          </div>
          <div class="class-chip-list">
            ${bySubj[subj].map(cls => {
              const course = getCourse(cls.courseId);
              const activeCount = course ? course.students.filter(s => s.active !== false).length : 0;
              return `
                <div class="class-row">
                  <div class="class-row-info">
                    <div class="class-row-title">🏫 Curso ${esc(course ? course.name : '')} <span class="badge b-blue">P${esc(cls.periodo)}</span></div>
                    <div class="class-row-meta">
                      <span>${activeCount} est.</span>
                      ${cls.sed ? '<span class="badge b-green">SED .xls ✓</span>' : '<span class="badge b-gray">General</span>'}
                    </div>
                  </div>
                  <div style="display:flex; gap:5px;">
                    <button type="button" class="btn btn-xs btn-emerald" onclick="jumpToClass('${cls.id}', 'attendance')">✅</button>
                    <button type="button" class="btn btn-xs btn-primary" onclick="jumpToClass('${cls.id}', 'grades')">Notas</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `).join('');
    }
  }

  /* ==================== VIEW 3: PLANILLA ACTIVA ==================== */
  function selectActiveClass(classId) {
    ui.activeClassId = classId;
    ui.selectedDimFilter = 'ALL';
    renderGradebook();
  }
  window.selectActiveClass = selectActiveClass;

  function switchGbTab(sub) {
    ui.gbTab = sub;
    document.querySelectorAll('.subtab').forEach(b => b.classList.toggle('active', b.dataset.sub === sub));
    document.querySelectorAll('.gb-panel').forEach(p => p.style.display = 'none');
    const panel = document.getElementById('gb-tab-' + sub);
    if (panel) panel.style.display = 'block';
    renderGbPanel();
  }
  window.switchGbTab = switchGbTab;

  function renderGradebook() {
    const cls = getActiveClass();
    const emptyEl = document.getElementById('gradebook-empty');
    const wsEl = document.getElementById('gradebook-workspace');
    const selEl = document.getElementById('active-class-select');
    const badgeEl = document.getElementById('active-class-sed-badge');

    if (!cls) {
      emptyEl.style.display = 'block';
      wsEl.style.display = 'none';
      selEl.innerHTML = '<option>Sin clases</option>';
      badgeEl.innerHTML = '';
      return;
    }

    emptyEl.style.display = 'none';
    wsEl.style.display = 'block';

    selEl.innerHTML = state.classes.map(c => {
      const co = getCourse(c.courseId);
      const label = `${co ? co.name : ''} · ${c.subjectName} (P${c.periodo})${c.sed ? ' [SED]' : ''}`;
      return `<option value="${c.id}" ${c.id === cls.id ? 'selected' : ''}>${esc(label)}</option>`;
    }).join('');

    badgeEl.innerHTML = cls.sed
      ? `<span class="badge b-green" style="background:rgba(16,185,129,0.22); color:#6ee7b7;">📗 SED .xls vinculada</span>`
      : `<span class="badge b-gray" style="background:rgba(255,255,255,0.14); color:#e2e8f0; border:none;">📝 Modo General</span>`;

    switchGbTab(ui.gbTab);
  }

  function renderGbPanel() {
    const cls = getActiveClass();
    if (!cls) return;
    if (ui.gbTab === 'attendance') renderAttendancePanel(cls);
    else if (ui.gbTab === 'grades') renderGradesPanel(cls);
    else if (ui.gbTab === 'summary') renderSummaryPanel(cls);
    else if (ui.gbTab === 'dims') renderDimsPanel(cls);
  }

  /* ---------- SUBTAB A: ASISTENCIA ---------- */
  function renderAttendancePanel(cls) {
    const course = getCourse(cls.courseId);
    const panel = document.getElementById('gb-tab-attendance');
    const dates = Object.keys(cls.attendance || {}).sort().reverse();
    const dayMap = (cls.attendance && cls.attendance[ui.selectedDate]) || {};
    const rows = computeClassRows(cls);
    const siblingClasses = state.classes.filter(c => c.courseId === cls.courseId && c.id !== cls.id);
    const quickCodes = state.attendanceCodes.filter(a => a.quickAccess !== false);

    panel.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">✅ Toma de Asistencia — ${esc(course.name)} · ${esc(cls.subjectName)}</h3>
            <p class="card-sub">Usa los botones de <b>Acceso rápido</b> en cada fila o selecciona un pincel arriba.</p>
          </div>
          <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center;">
            <input type="date" class="input" style="width:auto; padding:6px 10px;" value="${esc(ui.selectedDate)}" onchange="changeAttDate(this.value)" />
            <button type="button" class="btn btn-sm btn-emerald" onclick="markAllPresent()">✓ Todos (1)</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="openQuickAttConfigModal()">⚙️ Accesos rápidos (${quickCodes.length})</button>
            ${siblingClasses.length ? `<button type="button" class="btn btn-sm btn-soft-blue" onclick="replicateAttendanceToSiblings()" title="Ideal para Primaria">📋 Copiar hoy a ${siblingClasses.length} materia(s) de ${esc(course.name)}</button>` : ''}
          </div>
        </div>

        <div class="att-palette">
          <span style="font-size:0.76rem; font-weight:800; color:var(--text-3); margin-right:4px;">PINCEL:</span>
          ${state.attendanceCodes.map(a => `
            <button type="button" class="att-chip ${ui.selectedAttCode === a.code ? 'selected' : ''}" onclick="selectAttBrush('${esc(a.code)}')">
              <strong>${esc(a.code)}</strong> <span style="font-weight:600; color:var(--text-2);">${esc(a.label)}</span>
              ${a.countsAsAbsence ? '<span class="badge b-red" style="padding:1px 5px; font-size:0.65rem;">Falla</span>' : ''}
            </button>
          `).join('')}
        </div>

        ${dates.length ? `
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:10px;">
            <span style="font-size:0.75rem; font-weight:700; color:var(--text-3);">Fechas registradas:</span>
            ${dates.slice(0, 8).map(dt => `
              <button type="button" class="btn btn-xs ${dt === ui.selectedDate ? 'btn-primary' : 'btn-outline'}" onclick="changeAttDate('${dt}')">${dt}</button>
            `).join('')}
          </div>
        ` : ''}

        <div class="table-wrap">
          <table class="grid-table">
            <thead>
              <tr>
                <th style="width:42px;">#</th>
                <th class="sticky-col">Estudiante</th>
                <th style="text-align:center;">Hoy (${esc(ui.selectedDate)})</th>
                <th style="text-align:center;">Acceso rápido</th>
                <th style="text-align:center;">Total Fallas</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((item, idx) => {
                const s = item.student;
                const code = dayMap[s.id] || '';
                const codeCls = code ? 'code-' + code.replace(/[^A-Z0-9]/gi, '') : '';
                return `
                  <tr class="${s.active === false ? 'retired-row' : ''}">
                    <td style="color:var(--text-3); font-weight:700;">${idx + 1}</td>
                    <td class="sticky-col">
                      <div class="stu-name">${esc(s.apellidos)} ${esc(s.nombres)}</div>
                      ${s.active === false ? '<div class="stu-sub">Retirado</div>' : ''}
                    </td>
                    <td style="text-align:center;">
                      <button type="button" class="att-code-btn ${codeCls}" onclick="applyAttBrush('${s.id}')" title="Tocar para marcar ${esc(ui.selectedAttCode)}">
                        ${esc(code || '—')}
                      </button>
                    </td>
                    <td style="text-align:center; white-space:nowrap;">
                      ${quickCodes.length ? quickCodes.map(q => {
                        const isSel = code === q.code;
                        let qCls = 'btn-outline';
                        if (isSel) {
                          if (q.code === '1') qCls = 'btn-emerald';
                          else if (q.countsAsAbsence) qCls = 'btn-red';
                          else if (q.code === 'EX') qCls = 'btn-primary';
                          else qCls = 'btn-amber';
                        }
                        return `<button type="button" class="btn btn-xs ${qCls}" style="min-width:30px; margin:1px;" title="${esc(q.label)}" onclick="setStudentAtt('${s.id}', '${esc(q.code)}')">${esc(q.code)}</button>`;
                      }).join('') : '<span style="font-size:0.74rem; color:var(--text-3);">Activa en ⚙️</span>'}
                    </td>
                    <td style="text-align:center;">
                      <span class="badge ${item.absences >= 3 ? 'b-red' : (item.absences > 0 ? 'b-amber' : 'b-gray')}">${item.absences}</span>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function changeAttDate(dt) {
    if (!dt) return;
    ui.selectedDate = dt;
    renderGbPanel();
  }
  window.changeAttDate = changeAttDate;

  function selectAttBrush(code) {
    ui.selectedAttCode = code;
    renderGbPanel();
  }
  window.selectAttBrush = selectAttBrush;

  function setStudentAtt(studentId, code) {
    const cls = getActiveClass();
    if (!cls) return;
    if (!cls.attendance) cls.attendance = {};
    if (!cls.attendance[ui.selectedDate]) cls.attendance[ui.selectedDate] = {};
    if (cls.attendance[ui.selectedDate][studentId] === code) {
      delete cls.attendance[ui.selectedDate][studentId];
    } else {
      cls.attendance[ui.selectedDate][studentId] = code;
    }
    saveState();
    renderGbPanel();
  }
  window.setStudentAtt = setStudentAtt;

  function applyAttBrush(studentId) {
    setStudentAtt(studentId, ui.selectedAttCode);
  }
  window.applyAttBrush = applyAttBrush;

  function markAllPresent() {
    const cls = getActiveClass();
    const course = cls ? getCourse(cls.courseId) : null;
    if (!cls || !course) return;
    if (!cls.attendance) cls.attendance = {};
    if (!cls.attendance[ui.selectedDate]) cls.attendance[ui.selectedDate] = {};
    course.students.forEach(s => {
      if (s.active !== false) cls.attendance[ui.selectedDate][s.id] = '1';
    });
    saveState();
    renderGbPanel();
    showToast(`✓ Todos marcados presentes (1) el ${ui.selectedDate}`);
  }
  window.markAllPresent = markAllPresent;

  function replicateAttendanceToSiblings() {
    const cls = getActiveClass();
    if (!cls) return;
    const dayMap = (cls.attendance && cls.attendance[ui.selectedDate]) || {};
    if (!Object.keys(dayMap).length) {
      showToast('Primero marca la asistencia de hoy antes de copiarla.');
      return;
    }
    const siblings = state.classes.filter(c => c.courseId === cls.courseId && c.id !== cls.id);
    siblings.forEach(sib => {
      if (!sib.attendance) sib.attendance = {};
      sib.attendance[ui.selectedDate] = Object.assign({}, dayMap);
    });
    saveState();
    showToast(`📋 Asistencia del ${ui.selectedDate} copiada a ${siblings.length} materia(s) del curso.`);
  }
  window.replicateAttendanceToSiblings = replicateAttendanceToSiblings;

  function openQuickAttConfigModal() {
    openModal('⚙️ Configurar Casillas de Acceso Rápido', `
      <p style="font-size:0.84rem; color:var(--text-2); margin-top:0;">
        Activa o desactiva qué códigos aparecen en la columna <b>Acceso rápido</b> de Asistencia. También puedes editar sus siglas, descripción o agregar nuevos.
      </p>
      <div class="table-wrap" style="margin-bottom:12px;">
        <table class="grid-table">
          <thead>
            <tr>
              <th style="text-align:center;">Mostrar</th>
              <th>Código</th>
              <th>Descripción</th>
              <th style="text-align:center;">¿Falla?</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${state.attendanceCodes.map((a, idx) => `
              <tr>
                <td style="text-align:center;">
                  <input type="checkbox" ${a.quickAccess !== false ? 'checked' : ''} onchange="toggleAttQuick(${idx}, this.checked)" />
                </td>
                <td><input type="text" class="input" style="width:58px; text-align:center; font-weight:800; padding:5px;" value="${esc(a.code)}" onchange="updateAttCodeFromModal(${idx}, 'code', this.value.toUpperCase())" /></td>
                <td><input type="text" class="input" style="padding:5px 8px;" value="${esc(a.label)}" onchange="updateAttCodeFromModal(${idx}, 'label', this.value)" /></td>
                <td style="text-align:center;">
                  <input type="checkbox" ${a.countsAsAbsence ? 'checked' : ''} onchange="updateAttCodeFromModal(${idx}, 'countsAsAbsence', this.checked)" />
                </td>
                <td>${state.attendanceCodes.length > 2 ? `<button type="button" class="btn btn-xs btn-soft-red" onclick="removeAttCodeFromModal(${idx})">🗑️</button>` : ''}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-sm btn-outline" onclick="addAttCodeFromModal()">➕ Agregar Código</button>
        <div style="display:flex; gap:7px;">
          <button type="button" class="btn btn-sm btn-soft-blue" onclick="setAllAttQuick(true)">✓ Activar todos</button>
          <button type="button" class="btn btn-sm btn-primary" onclick="closeModal()">Listo</button>
        </div>
      </div>
    `);
  }
  window.openQuickAttConfigModal = openQuickAttConfigModal;

  function toggleAttQuick(idx, checked) {
    if (!state.attendanceCodes[idx]) return;
    state.attendanceCodes[idx].quickAccess = checked;
    saveState();
    renderGbPanel();
  }
  window.toggleAttQuick = toggleAttQuick;

  function setAllAttQuick(val) {
    state.attendanceCodes.forEach(a => { a.quickAccess = val; });
    saveState();
    openQuickAttConfigModal();
    renderGbPanel();
  }
  window.setAllAttQuick = setAllAttQuick;

  function updateAttCodeFromModal(idx, k, v) {
    if (!state.attendanceCodes[idx]) return;
    state.attendanceCodes[idx][k] = v;
    saveState();
    renderGbPanel();
  }
  window.updateAttCodeFromModal = updateAttCodeFromModal;

  function addAttCodeFromModal() {
    state.attendanceCodes.push({ code: 'N', label: 'Nuevo código', countsAsAbsence: false, attWeight: 1.0, quickAccess: true });
    saveState();
    openQuickAttConfigModal();
    renderGbPanel();
  }
  window.addAttCodeFromModal = addAttCodeFromModal;

  function removeAttCodeFromModal(idx) {
    state.attendanceCodes.splice(idx, 1);
    saveState();
    openQuickAttConfigModal();
    renderGbPanel();
  }
  window.removeAttCodeFromModal = removeAttCodeFromModal;

  /* ---------- SUBTAB B: CALIFICACIONES ---------- */
  function renderGradesPanel(cls) {
    const course = getCourse(cls.courseId);
    const panel = document.getElementById('gb-tab-grades');
    const rows = computeClassRows(cls);
    const scale = state.profile.scale;

    const visibleDims = ui.selectedDimFilter === 'ALL'
      ? cls.dimensions
      : cls.dimensions.filter(d => d.id === ui.selectedDimFilter);

    const cols = [];
    visibleDims.forEach(d => {
      (d.activities || []).forEach(a => cols.push({ dim: d, act: a }));
    });

    const totalActsAll = cls.dimensions.reduce((s, d) => s + (d.activities ? d.activities.length : 0), 0);

    panel.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">📝 Calificaciones por Dimensión — ${esc(course.name)} · ${esc(cls.subjectName)}</h3>
            <p class="card-sub">Escala ${scale.min.toFixed(1)} a ${scale.max.toFixed(1)} · Aprueba con ${scale.pass.toFixed(1)} · Presiona <b>Enter</b> para bajar al siguiente estudiante.</p>
          </div>
          <button type="button" class="btn btn-sm btn-primary" onclick="openActivityModal('${ui.selectedDimFilter !== 'ALL' ? ui.selectedDimFilter : ''}')">➕ Nueva Actividad</button>
        </div>

        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
          <button type="button" class="btn btn-xs ${ui.selectedDimFilter === 'ALL' ? 'btn-primary' : 'btn-outline'}" onclick="setDimFilter('ALL')">Todas (${totalActsAll} act.)</button>
          ${cls.dimensions.map(d => `
            <button type="button" class="btn btn-xs ${ui.selectedDimFilter === d.id ? 'btn-primary' : 'btn-outline'}" onclick="setDimFilter('${d.id}')" style="border-left:4px solid ${d.color || '#1d4ed8'};">
              ${esc(d.name)} (${d.weight}%) · ${(d.activities || []).length}
            </button>
          `).join('')}
        </div>
        ${cols.length > 4 ? `<div style="font-size:0.74rem; color:var(--text-3); margin-bottom:8px;">↔️ Hay <b>${cols.length} actividades</b> visibles: desliza la tabla hacia la derecha para ver todas las columnas y promedios.</div>` : ''}

        ${cols.length === 0 ? `
          <div class="empty-box" style="padding:18px;">
            <p>Esta dimensión no tiene actividades creadas aún.</p>
            <button type="button" class="btn btn-sm btn-primary" onclick="openActivityModal('${ui.selectedDimFilter !== 'ALL' ? ui.selectedDimFilter : ''}')">➕ Agregar Actividad</button>
          </div>
        ` : `
          <div class="table-wrap">
            <table class="grid-table">
              <thead>
                <tr>
                  <th style="width:36px;">#</th>
                  <th class="sticky-col">Estudiante</th>
                  ${cols.map(({ dim, act }) => `
                    <th style="text-align:center; border-top:3px solid ${dim.color || '#1d4ed8'};">
                      <div style="font-size:0.68rem; color:${dim.color};">${esc(dim.name.slice(0, 16))}</div>
                      <div style="font-size:0.78rem; color:var(--text); margin:2px 0;">${esc(act.title)}</div>
                      <div style="display:flex; justify-content:center; gap:3px; margin-top:3px;">
                        <button type="button" class="btn btn-xs btn-ghost" style="padding:1px 5px;" onclick="bulkFillActivity('${act.id}', '${esc(act.title)}')" title="Poner misma nota a vacíos">⚡</button>
                        <button type="button" class="btn btn-xs btn-ghost" style="padding:1px 5px;" onclick="openActivityModal('${dim.id}', '${act.id}')" title="Editar o mover de dimensión">✏️</button>
                        <button type="button" class="btn btn-xs btn-ghost" style="padding:1px 5px; color:var(--red);" onclick="deleteActivity('${dim.id}', '${act.id}')" title="Eliminar actividad">🗑️</button>
                      </div>
                    </th>
                  `).join('')}
                  ${visibleDims.map(d => `<th style="text-align:center; background:var(--primary-soft); color:var(--primary);">Prom.<br>${esc(d.name.slice(0, 10))}</th>`).join('')}
                  <th style="text-align:center; background:var(--emerald-soft); color:var(--emerald);">DEF.</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((item, rIdx) => {
                  const s = item.student;
                  const stuG = (cls.grades && cls.grades[s.id]) || {};
                  return `
                    <tr class="${s.active === false ? 'retired-row' : ''}">
                      <td style="color:var(--text-3); font-weight:700;">${rIdx + 1}</td>
                      <td class="sticky-col">
                        <div class="stu-name">${esc(s.apellidos)} ${esc(s.nombres)}</div>
                      </td>
                      ${cols.map(({ act }, cIdx) => {
                        const raw = stuG[act.id];
                        const val = raw !== undefined && raw !== null && raw !== '' ? raw : '';
                        const clsGrade = val !== '' ? (Number(val) < scale.pass ? 'low' : (Number(val) >= scale.alto ? 'high' : '')) : '';
                        return `
                          <td style="text-align:center;">
                            <input
                              type="number"
                              step="0.1"
                              min="${scale.min}"
                              max="${scale.max}"
                              class="grade-input ${clsGrade}"
                              data-r="${rIdx}"
                              data-c="${cIdx}"
                              value="${esc(val)}"
                              placeholder="—"
                              onchange="saveGradeCell('${s.id}', '${act.id}', this.value, this)"
                              onkeydown="handleGradeKey(event, ${rIdx}, ${cIdx})"
                            />
                          </td>
                        `;
                      }).join('')}
                      ${visibleDims.map(d => {
                        const dr = item.dimResults[d.id];
                        const txt = dr && dr.score !== null ? dr.score.toFixed(scale.decimals) : '—';
                        const rDim = dr && dr.score !== null ? Number(dr.score.toFixed(scale.decimals)) : null;
                        const clr = rDim !== null ? (rDim < scale.pass ? 'var(--red)' : 'var(--emerald)') : 'var(--text-3)';
                        return `<td id="dimavg_${s.id}_${d.id}" style="text-align:center; font-weight:800; color:${clr};">${txt}</td>`;
                      }).join('')}
                      <td id="def_${s.id}" style="text-align:center; font-weight:900; font-size:0.92rem; color:${item.finalGrade !== null && Number(item.finalGrade.toFixed(scale.decimals)) < scale.pass ? 'var(--red)' : 'var(--text)'};">
                        ${item.finalGrade !== null ? item.finalGrade.toFixed(scale.decimals) : '—'}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  function setDimFilter(dimId) {
    ui.selectedDimFilter = dimId;
    renderGbPanel();
  }
  window.setDimFilter = setDimFilter;

  function saveGradeCell(studentId, actId, valStr, inputEl) {
    const cls = getActiveClass();
    if (!cls) return;
    const scale = state.profile.scale;
    if (!cls.grades) cls.grades = {};
    if (!cls.grades[studentId]) cls.grades[studentId] = {};

    const trimmed = String(valStr).replace(',', '.').trim();
    if (trimmed === '') {
      delete cls.grades[studentId][actId];
      if (inputEl) inputEl.className = 'grade-input';
    } else {
      let num = parseFloat(trimmed);
      if (isNaN(num)) return;
      num = Math.max(scale.min, Math.min(scale.max, num));
      cls.grades[studentId][actId] = num;
      if (inputEl) {
        inputEl.value = num;
        inputEl.className = 'grade-input ' + (num < scale.pass ? 'low' : (num >= scale.alto ? 'high' : ''));
      }
    }
    saveState();

    // Update row averages immediately without losing focus!
    const course = getCourse(cls.courseId);
    const stu = course && course.students.find(x => x.id === studentId);
    if (stu) {
      const item = computeStudentRow(cls, stu);
      cls.dimensions.forEach(d => {
        const cell = document.getElementById(`dimavg_${studentId}_${d.id}`);
        if (cell) {
          const dr = item.dimResults[d.id];
          const rDim = dr && dr.score !== null ? Number(dr.score.toFixed(scale.decimals)) : null;
          cell.textContent = dr && dr.score !== null ? dr.score.toFixed(scale.decimals) : '—';
          cell.style.color = rDim !== null ? (rDim < scale.pass ? 'var(--red)' : 'var(--emerald)') : 'var(--text-3)';
        }
      });
      const defCell = document.getElementById(`def_${studentId}`);
      if (defCell) {
        const rDef = item.finalGrade !== null ? Number(item.finalGrade.toFixed(scale.decimals)) : null;
        defCell.textContent = item.finalGrade !== null ? item.finalGrade.toFixed(scale.decimals) : '—';
        defCell.style.color = rDef !== null && rDef < scale.pass ? 'var(--red)' : 'var(--text)';
      }
    }
  }
  window.saveGradeCell = saveGradeCell;

  function handleGradeKey(e, rIdx, cIdx) {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = document.querySelector(`.grade-input[data-r="${rIdx + 1}"][data-c="${cIdx}"]`);
      if (next) { next.focus(); next.select(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = document.querySelector(`.grade-input[data-r="${rIdx - 1}"][data-c="${cIdx}"]`);
      if (prev) { prev.focus(); prev.select(); }
    }
  }
  window.handleGradeKey = handleGradeKey;

  function bulkFillActivity(actId, title) {
    const scale = state.profile.scale;
    openModal(`⚡ Nota rápida — ${esc(title)}`, `
      <p style="font-size:0.86rem; color:var(--text-2); margin-top:0;">
        Escribe una nota (ej. <b>4.0</b>) para llenarla automáticamente en todos los estudiantes activos que aún tengan esta actividad vacía.
      </p>
      <div class="field" style="margin-bottom:14px;">
        <label>Nota a asignar (${scale.min.toFixed(1)} – ${scale.max.toFixed(1)})</label>
        <input type="number" step="0.1" min="${scale.min}" max="${scale.max}" id="bulk-grade-val" class="input" value="4.0" />
      </div>
      <div style="display:flex; gap:8px; justify-content:flex-end;">
        <button type="button" class="btn btn-outline" onclick="closeModal()">Cancelar</button>
        <button type="button" class="btn btn-primary" onclick="confirmBulkFill('${actId}')">Aplicar a vacíos</button>
      </div>
    `);
  }
  window.bulkFillActivity = bulkFillActivity;

  function confirmBulkFill(actId) {
    const cls = getActiveClass();
    const course = cls ? getCourse(cls.courseId) : null;
    if (!cls || !course) return;
    const scale = state.profile.scale;
    const num = Math.max(scale.min, Math.min(scale.max, parseFloat(document.getElementById('bulk-grade-val').value)));
    if (isNaN(num)) return;
    if (!cls.grades) cls.grades = {};
    let count = 0;
    course.students.forEach(s => {
      if (s.active === false) return;
      if (!cls.grades[s.id]) cls.grades[s.id] = {};
      if (cls.grades[s.id][actId] === undefined || cls.grades[s.id][actId] === '') {
        cls.grades[s.id][actId] = num;
        count++;
      }
    });
    saveState();
    closeModal();
    renderGbPanel();
    showToast(`⚡ Nota ${num.toFixed(1)} aplicada a ${count} estudiante(s).`);
  }
  window.confirmBulkFill = confirmBulkFill;

  /* ---------- SUBTAB C: RESUMEN SED Y LOGROS ---------- */
  function renderSummaryPanel(cls) {
    const course = getCourse(cls.courseId);
    const panel = document.getElementById('gb-tab-summary');
    const rows = computeClassRows(cls);
    const scale = state.profile.scale;

    const graded = rows.filter(r => r.student.active !== false && r.finalGrade !== null);
    const avg = graded.length ? (graded.reduce((s, r) => s + r.finalGrade, 0) / graded.length) : null;
    const stats = { Superior: 0, Alto: 0, 'Básico': 0, Bajo: 0 };
    graded.forEach(r => { if (stats[r.level] !== undefined) stats[r.level]++; });

    panel.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-ico" style="background:var(--primary-soft); color:var(--primary);">📊</div>
          <div><div class="kpi-val">${avg !== null ? avg.toFixed(scale.decimals) : '—'}</div><div class="kpi-lbl">Promedio Curso</div></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-ico" style="background:var(--emerald-soft); color:var(--emerald);">🏆</div>
          <div><div class="kpi-val">${stats.Superior + stats.Alto}</div><div class="kpi-lbl">Sup (${stats.Superior}) · Alto (${stats.Alto})</div></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-ico" style="background:var(--amber-soft); color:var(--amber);">📘</div>
          <div><div class="kpi-val">${stats['Básico']}</div><div class="kpi-lbl">Desempeño Básico</div></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-ico" style="background:var(--red-soft); color:var(--red);">⚠️</div>
          <div><div class="kpi-val">${stats.Bajo}</div><div class="kpi-lbl">Desempeño Bajo</div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">🏆 Vista Previa Apoyo Escolar SED — ${esc(course.name)} · ${esc(cls.subjectName)}</h3>
            <p class="card-sub">Así se exportará a <b>FIJAR EVALUACIÓN</b>, <b>RECUPERACIÓN</b>, <b>AUSENCIAS</b> y <b>LOGROS (SI / NO + TX)</b>. Toca un logro si deseas cambiarlo manualmente.</p>
          </div>
          <button type="button" class="btn btn-sm btn-emerald" onclick="switchView('export')">📤 Exportar ahora →</button>
        </div>

        <div class="table-wrap">
          <table class="grid-table">
            <thead>
              <tr>
                <th style="width:36px;">#</th>
                <th class="sticky-col">Estudiante</th>
                <th style="text-align:center;">Fijar Eval.</th>
                <th style="text-align:center;">Desemp.</th>
                <th style="text-align:center;">Recup.</th>
                <th style="text-align:center;">Aus.</th>
                ${cls.dimensions.map((d, i) => `
                  <th style="text-align:center;" title="${esc(d.sedText || d.name)}">
                    ${esc(d.sedCode || ('D' + (i + 1)))}<br>
                    <span style="font-weight:600; font-size:0.65rem; color:var(--text-3);">${esc(d.name.slice(0, 12))} (${d.weight}%)</span>
                  </th>
                `).join('')}
              </tr>
            </thead>
            <tbody>
              ${rows.map((item, idx) => {
                const s = item.student;
                const lvlCls = item.level === 'Superior' ? 'b-green' : (item.level === 'Alto' ? 'b-blue' : (item.level === 'Básico' ? 'b-amber' : (item.level === 'Bajo' ? 'b-red' : 'b-gray')));
                const inSed = !cls.sed || (cls.sed.rowMap && cls.sed.rowMap[s.id] !== undefined);
                return `
                  <tr class="${s.active === false ? 'retired-row' : ''}">
                    <td style="color:var(--text-3); font-weight:700;">${idx + 1}</td>
                    <td class="sticky-col">
                      <div class="stu-name">${esc(s.apellidos)} ${esc(s.nombres)}</div>
                      ${!inSed ? '<div class="stu-sub" style="color:var(--amber);">⚠️ Manual (aún no en plantilla SED)</div>' : ''}
                    </td>
                    <td style="text-align:center; font-weight:900; font-size:0.95rem; color:${item.finalGrade !== null && Number(item.finalGrade.toFixed(scale.decimals)) < scale.pass ? 'var(--red)' : 'var(--text)'};">
                      ${item.finalGrade !== null ? item.finalGrade.toFixed(scale.decimals) : '—'}
                    </td>
                    <td style="text-align:center;"><span class="badge ${lvlCls}">${item.level || '—'}</span></td>
                    <td style="text-align:center;">
                      <input type="number" step="0.1" min="${scale.min}" max="${scale.max}" class="grade-input" style="width:54px;" value="${esc(item.recovery)}" placeholder="—" onchange="saveRecoveryCell('${s.id}', this.value)" />
                    </td>
                    <td style="text-align:center;">
                      <span class="badge ${item.absences > 0 ? 'b-amber' : 'b-gray'}">${item.absences}</span>
                    </td>
                    ${cls.dimensions.map(d => {
                      const dr = item.dimResults[d.id];
                      const st = dr ? dr.logro : '';
                      const scoreTxt = dr && dr.score !== null ? dr.score.toFixed(1) : '—';
                      if (!st) return `<td style="text-align:center; color:var(--text-3);">—</td>`;
                      return `
                        <td style="text-align:center;">
                          <span class="logro-pill ${st === 'SI' ? 'logro-si' : 'logro-no'}" onclick="toggleManualLogro('${s.id}', '${d.id}')" title="Nota dim: ${scoreTxt}. Clic para alternar SI / NO / Auto">
                            ${st}${st === 'NO' && d.sedRecCol !== null ? '<span class="logro-tx">TX</span>' : ''}${dr.manualOverride ? '*' : ''}
                          </span>
                          <div style="font-size:0.68rem; color:var(--text-3); margin-top:2px;">${scoreTxt}</div>
                        </td>
                      `;
                    }).join('')}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function saveRecoveryCell(studentId, valStr) {
    const cls = getActiveClass();
    if (!cls) return;
    if (!cls.grades) cls.grades = {};
    if (!cls.grades[studentId]) cls.grades[studentId] = {};
    const t = String(valStr).replace(',', '.').trim();
    if (t === '') delete cls.grades[studentId]._recovery;
    else {
      const n = parseFloat(t);
      if (!isNaN(n)) cls.grades[studentId]._recovery = Math.max(state.profile.scale.min, Math.min(state.profile.scale.max, n));
    }
    saveState();
  }
  window.saveRecoveryCell = saveRecoveryCell;

  function toggleManualLogro(studentId, dimId) {
    const cls = getActiveClass();
    if (!cls) return;
    if (!cls.grades) cls.grades = {};
    if (!cls.grades[studentId]) cls.grades[studentId] = {};
    if (!cls.grades[studentId]._dimOverride) cls.grades[studentId]._dimOverride = {};
    const cur = cls.grades[studentId]._dimOverride[dimId];
    if (!cur) cls.grades[studentId]._dimOverride[dimId] = 'SI';
    else if (cur === 'SI') cls.grades[studentId]._dimOverride[dimId] = 'NO';
    else delete cls.grades[studentId]._dimOverride[dimId];
    saveState();
    renderGbPanel();
  }
  window.toggleManualLogro = toggleManualLogro;

  /* ---------- SUBTAB D: DIMENSIONES Y SED ---------- */
  function renderDimsPanel(cls) {
    const panel = document.getElementById('gb-tab-dims');
    const sumW = cls.dimensions.reduce((s, d) => s + (Number(d.weight) || 0), 0);
    const weightOk = Math.abs(sumW - 100) < 0.1;

    panel.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">⚙️ Dimensiones y Porcentajes (1 a 5 dimensiones)</h3>
            <p class="card-sub">
              Suma actual: <b style="color:${weightOk ? 'var(--emerald)' : 'var(--red)'};">${sumW}%</b>
              ${weightOk ? '✓ Perfecto (100%)' : '⚠️ Debe sumar 100%'}
            </p>
          </div>
          <div style="display:flex; gap:7px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-outline" onclick="equalizeWeights()">⚖️ Repartir igual</button>
            ${cls.dimensions.length < 5 ? `<button type="button" class="btn btn-sm btn-primary" onclick="addDimension()">➕ Dimensión</button>` : ''}
          </div>
        </div>

        ${cls.dimensions.map((d, idx) => `
          <div class="dim-card" style="border-left-color:${d.color || DIM_COLORS[idx % 5]};">
            <div class="form-grid cols-3" style="margin-bottom:8px;">
              <div class="field">
                <label>Nombre Dimensión ${idx + 1}</label>
                <input type="text" class="input" value="${esc(d.name)}" onchange="updateDimField('${d.id}', 'name', this.value)" />
              </div>
              <div class="field">
                <label>Porcentaje (%)</label>
                <input type="number" min="0" max="100" class="input" value="${d.weight}" onchange="updateDimField('${d.id}', 'weight', Number(this.value))" />
              </div>
              <div class="field">
                <label>Código Logro SED</label>
                <input type="text" class="input" value="${esc(d.sedCode || '')}" placeholder="Ej. EdufisL1P3" onchange="updateDimField('${d.id}', 'sedCode', this.value)" />
              </div>
            </div>
            <div class="field" style="margin-bottom:8px;">
              <label>Descripción del Logro (Hoja 3 SED / Reportes)</label>
              <input type="text" class="input" value="${esc(d.sedText || '')}" onchange="updateDimField('${d.id}', 'sedText', this.value)" />
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <label style="display:inline-flex; align-items:center; gap:7px; font-size:0.82rem; font-weight:700; cursor:pointer;">
                <input type="checkbox" ${d.includeAttendance ? 'checked' : ''} onchange="updateDimField('${d.id}', 'includeAttendance', this.checked)" />
                Incluir asistencia diaria automáticamente en esta dimensión
              </label>
              <div style="display:flex; gap:6px; align-items:center;">
                ${d.sedPrimaryCol !== null && d.sedPrimaryCol !== undefined ? `<span class="badge b-green">Columna SED #${d.sedPrimaryCol + 1}${d.sedRecCol !== null ? ' + TX' : ''}</span>` : ''}
                ${cls.dimensions.length > 1 ? `<button type="button" class="btn btn-xs btn-soft-red" onclick="removeDimension('${d.id}')">🗑️ Quitar</button>` : ''}
              </div>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">📗 Vinculación con Plantilla Apoyo Escolar SED (.xls)</h3>
            <p class="card-sub">Si empezaste esta clase manualmente al inicio de año, puedes vincularle ahora la plantilla oficial <code>.xls</code> sin perder tus notas.</p>
          </div>
          <button type="button" class="btn btn-sm btn-emerald" onclick="openSedImportPicker('${cls.id}')">📂 Vincular / Actualizar .xls SED</button>
        </div>
        ${cls.sed ? `
          <ul class="check-list">
            <li>✅ <div><b>Archivo original guardado:</b> ${esc(cls.sed.fileName)} (Hoja oculta <code>_</code> preservada)</div></li>
            <li>✅ <div><b>Datos SED:</b> ${esc(cls.sed.institucion || '')} · Grado ${esc(cls.sed.grado || '')} · Grupo ${esc(cls.sed.grupo || '')} · Período ${esc(cls.sed.periodo || '')}</div></li>
            <li>✅ <div><b>Estudiantes emparejados con SED:</b> ${Object.keys(cls.sed.rowMap || {}).length} estudiante(s)</div></li>
          </ul>
        ` : `
          <p style="font-size:0.85rem; color:var(--text-2); margin:0;">
            Esta clase está en <b>Modo General</b>. Cuando descargues tu plantilla <code>.xls</code> de Apoyo Escolar SED, toca el botón verde de arriba para vincularla y conservar todas las notas que ya hayas digitado.
          </p>
        `}
      </div>
    `;
  }

  function updateDimField(dimId, key, val) {
    const cls = getActiveClass();
    const dim = cls && cls.dimensions.find(d => d.id === dimId);
    if (!dim) return;
    dim[key] = val;
    saveState();
    if (key === 'weight') renderGbPanel();
  }
  window.updateDimField = updateDimField;

  function addDimension() {
    const cls = getActiveClass();
    if (!cls || cls.dimensions.length >= 5) return;
    const idx = cls.dimensions.length;
    cls.dimensions.push({
      id: uid('dim'),
      name: `Dimensión ${idx + 1}`,
      weight: 0,
      color: DIM_COLORS[idx % DIM_COLORS.length],
      includeAttendance: false,
      sedPrimaryCol: null,
      sedRecCol: null,
      sedCode: `Logro ${idx + 1}`,
      sedRecCode: '',
      sedText: '',
      sedRecText: '',
      activities: [{ id: uid('act'), title: 'Actividad 1', date: todayISO() }]
    });
    saveState();
    renderGbPanel();
  }
  window.addDimension = addDimension;

  function removeDimension(dimId) {
    const cls = getActiveClass();
    if (!cls || cls.dimensions.length <= 1) return;
    if (!confirm('¿Eliminar esta dimensión y sus actividades?')) return;
    cls.dimensions = cls.dimensions.filter(d => d.id !== dimId);
    saveState();
    renderGbPanel();
  }
  window.removeDimension = removeDimension;

  function equalizeWeights() {
    const cls = getActiveClass();
    if (!cls || !cls.dimensions.length) return;
    const n = cls.dimensions.length;
    const base = Math.floor(100 / n);
    let rem = 100 - base * n;
    cls.dimensions.forEach(d => {
      d.weight = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
    });
    saveState();
    renderGbPanel();
    showToast('⚖️ Porcentajes repartidos al 100%.');
  }
  window.equalizeWeights = equalizeWeights;

  /* ==================== VIEW 4: EXPORTAR SED Y PDF ==================== */
  function renderExportView() {
    const container = document.getElementById('export-container');
    const cls = getActiveClass();
    if (!cls) {
      container.innerHTML = `<div class="card empty-box"><h3>Primero crea o importa un curso</h3><button type="button" class="btn btn-emerald" onclick="openSedImportPicker()">📂 Importar Plantilla SED (.xls)</button></div>`;
      return;
    }
    const course = getCourse(cls.courseId);
    const rows = computeClassRows(cls);
    const activeRows = rows.filter(r => r.student.active !== false);
    const gradedCount = activeRows.filter(r => r.finalGrade !== null).length;
    const sumW = cls.dimensions.reduce((s, d) => s + (Number(d.weight) || 0), 0);
    const hasSed = Boolean(cls.sed && cls.sed.rawBase64);
    const matchedCount = hasSed ? rows.filter(r => cls.sed.rowMap && cls.sed.rowMap[r.student.id] !== undefined).length : 0;
    const unmatchedCount = hasSed ? activeRows.filter(r => !cls.sed.rowMap || cls.sed.rowMap[r.student.id] === undefined).length : 0;

    container.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">📤 Centro de Exportación</h2>
            <p class="card-sub">Elige la clase que deseas exportar a Apoyo Escolar SED, Excel completo o Boletín PDF.</p>
          </div>
          <select class="input" style="width:auto; min-width:240px;" onchange="uiSelectExportClass(this.value)">
            ${state.classes.map(c => {
              const co = getCourse(c.courseId);
              return `<option value="${c.id}" ${c.id === cls.id ? 'selected' : ''}>${esc(co ? co.name : '')} · ${esc(c.subjectName)} (P${esc(c.periodo)}) ${c.sed ? '[SED]' : ''}</option>`;
            }).join('')}
          </select>
        </div>

        <ul class="check-list" style="margin-bottom:14px;">
          <li>${hasSed ? '✅' : 'ℹ️'} <div><b>Plantilla oficial SED (.xls):</b> ${hasSed ? `Vinculada (${esc(cls.sed.fileName)}) — 3 hojas intactas incluida hoja oculta <code>_</code>.` : 'No vinculada aún (Modo General). Puedes vincularla en cualquier momento sin perder notas.'}</div></li>
          <li>${gradedCount > 0 ? '✅' : '⚠️'} <div><b>Estudiantes calificados:</b> ${gradedCount} de ${activeRows.length} estudiantes activos tienen nota definitiva calculada.</div></li>
          <li>${Math.abs(sumW - 100) < 0.1 ? '✅' : '⚠️'} <div><b>Suma de dimensiones:</b> ${sumW}% (${cls.dimensions.length} dimensiones configuradas).</div></li>
          ${hasSed && unmatchedCount > 0 ? `<li>⚠️ <div><b>${unmatchedCount} estudiante(s) manual(es)</b> no figuran aún en la plantilla SED: se respetará el archivo oficial y se te mostrará su resumen aparte.</div></li>` : ''}
        </ul>

        <div class="form-grid cols-2">
          <div class="card" style="margin:0; border:2px solid var(--emerald); background:var(--emerald-soft);">
            <h3 class="card-title" style="color:var(--emerald);">📗 1. Plantilla Oficial Apoyo Escolar SED (.xls)</h3>
            <p class="card-sub" style="margin-bottom:12px;">
              Genera el archivo binario <b>Excel 97-2003 (.xls)</b> con las 3 hojas originales intactas, llenando Definitiva, Recuperación, Ausencias y Logros (SI / NO + TX).
            </p>
            ${hasSed
              ? `<button type="button" class="btn btn-emerald btn-full" onclick="runSedExport()">📥 Descargar .xls Listo para Apoyo Escolar</button>`
              : `<button type="button" class="btn btn-emerald btn-full" onclick="openSedImportPicker('${cls.id}')">📂 Vincular Plantilla .xls de Apoyo Escolar</button>`
            }
            <a href="https://apoyoescolar.educacionbogota.edu.co" target="_blank" rel="noopener" class="btn btn-outline btn-full" style="margin-top:8px;">
              🌐 Abrir Portal Apoyo Escolar SED (en tu navegador)
            </a>
          </div>

          <div class="card" style="margin:0;">
            <h3 class="card-title">📊 2. Archivo Completo y Boletín PDF</h3>
            <p class="card-sub" style="margin-bottom:12px;">
              Ideal para colegios privados, otros municipios, coordinación académica o archivo personal del docente.
            </p>
            <button type="button" class="btn btn-primary btn-full" onclick="runFullExcelExport()">📊 Descargar Planilla Completa (.xlsx)</button>
            <button type="button" class="btn btn-outline btn-full" style="margin-top:8px;" onclick="runPrintPdf()">🖨️ Imprimir / Guardar Boletín en PDF</button>
          </div>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title">💡 ¿Cómo subir tu archivo a Apoyo Escolar SED en 10 segundos?</h3>
        <ol style="font-size:0.86rem; color:var(--text-2); padding-left:20px; margin:8px 0 0; line-height:1.65;">
          <li>Toca <b>📥 Descargar .xls Listo para Apoyo Escolar</b> (se guarda en tu carpeta <i>Descargas</i>).</li>
          <li>Toca <b>🌐 Abrir Portal Apoyo Escolar SED</b> e ingresa normalmente con tu usuario y clave.</li>
          <li>Ve a <b>Importar / Subir Plantilla de Evaluación</b> y selecciona el archivo descargado (<code>..._LISTA_SED.xls</code>).</li>
          <li>¡Listo! Quedan cargadas todas las definitivas, ausencias y logros <code>SI / NO / TX</code> del curso sin digitar a mano.</li>
        </ol>
      </div>
    `;
  }

  function uiSelectExportClass(classId) {
    ui.activeClassId = classId;
    renderExportView();
  }
  window.uiSelectExportClass = uiSelectExportClass;

  function runSedExport() {
    const cls = getActiveClass();
    if (!cls) return;
    try {
      const rows = computeClassRows(cls);
      const res = SEDEngine.buildSedExportXls(cls, rows, state.profile.scale);
      SEDEngine.triggerDownload(res.bytes, res.fileName, 'application/vnd.ms-excel');
      showToast(`✅ ¡Descargado ${res.fileName}! (${res.writtenCount} estudiantes escritos)`);

      if (res.unmatchedManual.length > 0) {
        const dec = state.profile.scale.decimals;
        openModal('⚠️ Estudiantes manuales no incluidos en SED', `
          <p style="font-size:0.86rem; color:var(--text-2); margin-top:0;">
            Tu archivo oficial <b>${esc(res.fileName)}</b> se generó limpio con los <b>${res.writtenCount}</b> estudiantes matriculados en Apoyo Escolar.
            Los siguientes estudiantes agregados manualmente aún no figuraban en esa plantilla (anótalos cuando sean matriculados en SIMAT):
          </p>
          <div class="table-wrap">
            <table class="grid-table">
              <thead><tr><th>Estudiante</th><th>Def.</th><th>Aus.</th></tr></thead>
              <tbody>
                ${res.unmatchedManual.map(it => `
                  <tr>
                    <td><b>${esc(it.student.apellidos)} ${esc(it.student.nombres)}</b></td>
                    <td><b>${it.finalGrade !== null ? it.finalGrade.toFixed(dec) : '—'}</b></td>
                    <td>${it.absences}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div style="margin-top:14px; text-align:right;">
            <button type="button" class="btn btn-primary" onclick="closeModal()">Entendido</button>
          </div>
        `);
      }
    } catch (err) {
      alert('Error al exportar plantilla SED: ' + err.message);
    }
  }
  window.runSedExport = runSedExport;

  function runFullExcelExport() {
    const cls = getActiveClass();
    const course = cls ? getCourse(cls.courseId) : null;
    if (!cls || !course) return;
    try {
      const rows = computeClassRows(cls);
      const res = SEDEngine.buildFullArchiveXlsx(course, cls, rows, state.profile);
      SEDEngine.triggerDownload(res.bytes, res.fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      showToast(`📊 Planilla completa descargada: ${res.fileName}`);
    } catch (err) {
      alert('Error al exportar Excel: ' + err.message);
    }
  }
  window.runFullExcelExport = runFullExcelExport;

  function runPrintPdf() {
    const cls = getActiveClass();
    const course = cls ? getCourse(cls.courseId) : null;
    if (!cls || !course) return;
    const rows = computeClassRows(cls);
    const scale = state.profile.scale;
    const active = rows.filter(r => r.student.active !== false);
    const graded = active.filter(r => r.finalGrade !== null);
    const avg = graded.length ? (graded.reduce((s, r) => s + r.finalGrade, 0) / graded.length).toFixed(scale.decimals) : '—';
    const sup = graded.filter(r => r.level === 'Superior').length;
    const alto = graded.filter(r => r.level === 'Alto').length;
    const bas = graded.filter(r => r.level === 'Básico').length;
    const bajo = graded.filter(r => r.level === 'Bajo').length;

    document.getElementById('print-area').innerHTML = `
      <div class="pdf-head">
        <div>
          <h1 class="pdf-title">${esc(state.profile.institucion || 'INSTITUCIÓN EDUCATIVA')}</h1>
          <div class="pdf-meta">
            <b>Docente:</b> ${esc(state.profile.docente)} ·
            <b>Curso:</b> ${esc(course.name)} (${esc(course.grado || '')}) ·
            <b>Asignatura:</b> ${esc(cls.subjectName)} ·
            <b>Período:</b> ${esc(cls.periodo)}
          </div>
        </div>
        <div style="text-align:right; font-size:8pt; color:#475569;">
          <b>NOTAS Y LOGROS PRO</b><br>Fecha: ${todayISO()}
        </div>
      </div>

      <div class="pdf-stats">
        <div class="pdf-stat-box"><b>Promedio Curso</b><br>${avg}</div>
        <div class="pdf-stat-box"><b>Superior</b><br>${sup}</div>
        <div class="pdf-stat-box"><b>Alto</b><br>${alto}</div>
        <div class="pdf-stat-box"><b>Básico</b><br>${bas}</div>
        <div class="pdf-stat-box"><b>Bajo</b><br>${bajo}</div>
      </div>

      <table class="pdf-table">
        <thead>
          <tr>
            <th>#</th>
            <th>APELLIDOS Y NOMBRES</th>
            ${cls.dimensions.map(d => `<th style="text-align:center;">${esc(d.name.slice(0, 12))}<br>(${d.weight}%)</th>`).join('')}
            <th style="text-align:center;">DEF.</th>
            <th style="text-align:center;">DESEMP.</th>
            <th style="text-align:center;">AUS.</th>
            ${cls.dimensions.map((d, i) => `<th style="text-align:center;">${esc(d.sedCode || ('L' + (i + 1)))}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${active.map((item, i) => `
            <tr>
              <td>${i + 1}</td>
              <td><b>${esc(item.student.apellidos)}</b> ${esc(item.student.nombres)}</td>
              ${cls.dimensions.map(d => {
                const dr = item.dimResults[d.id];
                return `<td style="text-align:center;">${dr && dr.score !== null ? dr.score.toFixed(scale.decimals) : '—'}</td>`;
              }).join('')}
              <td style="text-align:center;"><b>${item.finalGrade !== null ? item.finalGrade.toFixed(scale.decimals) : '—'}</b></td>
              <td style="text-align:center;">${esc(item.level || '—')}</td>
              <td style="text-align:center;">${item.absences}</td>
              ${cls.dimensions.map(d => {
                const dr = item.dimResults[d.id];
                const txt = dr ? (dr.logro === 'NO' && d.sedRecCol !== null ? 'NO / TX' : dr.logro) : '—';
                return `<td style="text-align:center;">${txt || '—'}</td>`;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="margin-top:10px; font-size:7.5pt; color:#334155;">
        <b>Logros evaluados:</b>
        ${cls.dimensions.map((d, i) => `<div>• <b>${esc(d.sedCode || ('Dim ' + (i + 1)))} (${d.weight}%):</b> ${esc(d.sedText || d.name)}</div>`).join('')}
      </div>

      <div class="pdf-sign">
        <div class="pdf-sign-line">Firma Docente: ${esc(state.profile.docente)}</div>
        <div class="pdf-sign-line">Coordinación Académica</div>
      </div>
    `;
    window.print();
  }
  window.runPrintPdf = runPrintPdf;

  /* ==================== VIEW 5: AJUSTES Y RESPALDO ==================== */
  function renderSettingsView() {
    const el = document.getElementById('settings-container');
    const sc = state.profile.scale;
    el.innerHTML = `
      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">👤 Perfil Docente e Institución</h3>
        <div class="form-grid cols-2">
          <div class="field">
            <label>Nombre del Docente</label>
            <input type="text" class="input" value="${esc(state.profile.docente)}" onchange="updateProfile('docente', this.value)" />
          </div>
          <div class="field">
            <label>Institución Educativa / Colegio</label>
            <input type="text" class="input" value="${esc(state.profile.institucion)}" onchange="updateProfile('institucion', this.value)" />
          </div>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:12px;">📏 Escala de Valoración (SIEE)</h3>
        <div class="form-grid cols-3">
          <div class="field">
            <label>Nota Mínima</label>
            <input type="number" step="0.1" class="input" value="${sc.min}" onchange="updateScale('min', Number(this.value))" />
          </div>
          <div class="field">
            <label>Nota Máxima</label>
            <input type="number" step="0.1" class="input" value="${sc.max}" onchange="updateScale('max', Number(this.value))" />
          </div>
          <div class="field">
            <label>Mínima Aprobatoria (SI)</label>
            <input type="number" step="0.1" class="input" value="${sc.pass}" onchange="updateScale('pass', Number(this.value))" />
          </div>
          <div class="field">
            <label>Inicio Desempeño Alto</label>
            <input type="number" step="0.1" class="input" value="${sc.alto}" onchange="updateScale('alto', Number(this.value))" />
          </div>
          <div class="field">
            <label>Inicio Desempeño Superior</label>
            <input type="number" step="0.1" class="input" value="${sc.superior}" onchange="updateScale('superior', Number(this.value))" />
          </div>
          <div class="field">
            <label>Decimales al redondear</label>
            <select class="input" onchange="updateScale('decimals', Number(this.value))">
              <option value="1" ${sc.decimals === 1 ? 'selected' : ''}>1 decimal (ej. 4.1)</option>
              <option value="2" ${sc.decimals === 2 ? 'selected' : ''}>2 decimales (ej. 4.06)</option>
            </select>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">✅ Códigos de Asistencia Personalizables</h3>
            <p class="card-sub">Edita o agrega códigos rápidos para el registro diario.</p>
          </div>
          <button type="button" class="btn btn-sm btn-primary" onclick="addAttCode()">➕ Código</button>
        </div>
        <div class="table-wrap">
          <table class="grid-table">
            <thead><tr><th>Código</th><th>Descripción</th><th style="text-align:center;">¿Acceso rápido?</th><th style="text-align:center;">¿Suma Falla?</th><th></th></tr></thead>
            <tbody>
              ${state.attendanceCodes.map((a, idx) => `
                <tr>
                  <td><input type="text" class="input" style="width:66px; text-align:center; font-weight:800;" value="${esc(a.code)}" onchange="updateAttCode(${idx}, 'code', this.value.toUpperCase())" /></td>
                  <td><input type="text" class="input" value="${esc(a.label)}" onchange="updateAttCode(${idx}, 'label', this.value)" /></td>
                  <td style="text-align:center;"><input type="checkbox" ${a.quickAccess !== false ? 'checked' : ''} onchange="updateAttCode(${idx}, 'quickAccess', this.checked)" /></td>
                  <td style="text-align:center;"><input type="checkbox" ${a.countsAsAbsence ? 'checked' : ''} onchange="updateAttCode(${idx}, 'countsAsAbsence', this.checked)" /></td>
                  <td>${state.attendanceCodes.length > 2 ? `<button type="button" class="btn btn-xs btn-soft-red" onclick="removeAttCode(${idx})">🗑️</button>` : ''}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:10px;">💾 Copia de Seguridad y Privacidad (100 % Offline)</h3>
        <p class="card-sub" style="margin-bottom:12px;">
          Todos los datos se guardan únicamente en tu dispositivo (cumplimiento Ley 1581 de 2012). Exporta un respaldo JSON para pasarlo a otro celular o computador.
        </p>
        <div style="display:flex; gap:9px; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" onclick="exportJsonBackup()">⬇️ Guardar Respaldo (.json)</button>
          <button type="button" class="btn btn-outline" onclick="document.getElementById('file-backup-input').click()">⬆️ Restaurar Respaldo</button>
          <button type="button" class="btn btn-soft-red" onclick="resetAllData()">🧹 Borrar todo y empezar limpio</button>
        </div>
        <p style="font-size:0.76rem; color:var(--text-3); margin-top:14px; margin-bottom:0;">
          <b>NOTAS Y LOGROS PRO</b> · Diseñado por <b>PhD. (C) Mauricio Alfonso Mora Aros</b> · Herramienta docente independiente, no afiliada oficialmente a la Secretaría de Educación.
        </p>
      </div>
    `;
  }

  function updateProfile(k, v) { state.profile[k] = v; saveState(); renderCurrentView(); }
  window.updateProfile = updateProfile;
  function updateScale(k, v) { state.profile.scale[k] = v; saveState(); showToast('✓ Escala SIEE actualizada.'); }
  window.updateScale = updateScale;
  function updateAttCode(idx, k, v) { state.attendanceCodes[idx][k] = v; saveState(); }
  window.updateAttCode = updateAttCode;
  function addAttCode() {
    state.attendanceCodes.push({ code: 'N', label: 'Nuevo código', countsAsAbsence: false, attWeight: 1.0, quickAccess: true });
    saveState();
    renderSettingsView();
  }
  window.addAttCode = addAttCode;
  function removeAttCode(idx) {
    state.attendanceCodes.splice(idx, 1);
    saveState();
    renderSettingsView();
  }
  window.removeAttCode = removeAttCode;

  /* ==================== SED .XLS / EXCEL IMPORT WIZARD ==================== */
  function openSedImportPicker(targetClassId) {
    ui.syncTargetClassId = targetClassId || null;
    const inp = document.getElementById('file-sed-input');
    inp.value = '';
    inp.click();
  }
  window.openSedImportPicker = openSedImportPicker;

  function handleSedFileChange(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      try {
        const parsed = SEDEngine.parseExcelFile(ev.target.result, file.name);
        ui.pendingSedParse = parsed;
        showImportWizardModal(parsed);
      } catch (err) {
        alert('No se pudo leer el archivo Excel: ' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function showImportWizardModal(parsed) {
    const meta = parsed.meta || {};
    const pairs = parsed.achievements ? parsed.achievements.pairs : [];
    const existingCourses = state.courses;
    const matchingCourse = existingCourses.find(c => SEDEngine.normName(c.name) === SEDEngine.normName(meta.grupo));
    const syncClass = ui.syncTargetClassId ? getClass(ui.syncTargetClassId) : null;

    openModal(
      parsed.isSed ? '📗 Plantilla Oficial Apoyo Escolar SED Detectada' : '📊 Lista Excel Detectada',
      `
        <ul class="check-list" style="margin-bottom:12px;">
          <li>✅ <div><b>Archivo:</b> ${esc(meta.fileName)}</div></li>
          ${parsed.isSed ? `
            <li>✅ <div><b>Colegio / Grupo:</b> ${esc(meta.institucion || '')} · Grado <b>${esc(meta.grado || '')}</b> · Curso <b>${esc(meta.grupo || '')}</b></div></li>
            <li>✅ <div><b>Asignatura / Período:</b> <b>${esc(meta.asignatura || '')}</b> · Período <b>${esc(meta.periodo || '1')}</b></div></li>
            <li>✅ <div><b>Logros detectados (${pairs.length} dimensiones):</b> ${pairs.map(p => `<code>${esc(p.code)}${p.recCode ? '/' + esc(p.recCode) : ''}</code>`).join(', ')}</div></li>
            <li>✅ <div><b>Hoja oculta SED (<code>_</code>):</b> Detectada y protegida para exportación exacta.</div></li>
          ` : ''}
          <li>✅ <div><b>Estudiantes encontrados:</b> ${parsed.students.length} estudiante(s)</div></li>
        </ul>

        <div class="form-grid cols-2" style="margin-bottom:12px;">
          <div class="field">
            <label>Nombre del Curso</label>
            <input type="text" id="imp-course-name" class="input" value="${esc(meta.grupo || 'Nuevo Curso')}" />
          </div>
          <div class="field">
            <label>Nombre de la Asignatura</label>
            <input type="text" id="imp-subject-name" class="input" value="${esc(meta.asignatura || 'Asignatura')}" />
          </div>
          <div class="field">
            <label>Período</label>
            <input type="text" id="imp-periodo" class="input" value="${esc(meta.periodo || '1')}" />
          </div>
          <div class="field">
            <label>¿Dónde cargarlo?</label>
            <select id="imp-target-mode" class="input">
              ${syncClass ? `<option value="SYNC:${syncClass.id}" selected>🔗 Vincular a clase actual (${esc(syncClass.subjectName)})</option>` : ''}
              ${matchingCourse ? `<option value="COURSE:${matchingCourse.id}" ${!syncClass ? 'selected' : ''}>🏫 Agregar materia al curso existente ${esc(matchingCourse.name)} (Primaria)</option>` : ''}
              <option value="NEW" ${!syncClass && !matchingCourse ? 'selected' : ''}>➕ Crear curso y materia nueva</option>
              ${existingCourses.filter(c => !matchingCourse || c.id !== matchingCourse.id).map(c =>
                `<option value="COURSE:${c.id}">🏫 Agregar materia al curso ${esc(c.name)}</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:0.83rem; font-weight:700; margin-bottom:14px; cursor:pointer;">
          <input type="checkbox" id="imp-bring-grades" checked />
          Traer también notas/ausencias previas si la plantilla ya tiene algunas diligenciadas
        </label>

        <div style="display:flex; gap:8px; justify-content:flex-end;">
          <button type="button" class="btn btn-outline" onclick="closeModal()">Cancelar</button>
          <button type="button" class="btn btn-emerald" onclick="confirmSedImport()">✅ Importar y Abrir Planilla</button>
        </div>
      `
    );
  }

  function confirmSedImport() {
    const parsed = ui.pendingSedParse;
    if (!parsed) return;

    const courseName = document.getElementById('imp-course-name').value.trim() || 'Curso';
    const subjectName = document.getElementById('imp-subject-name').value.trim() || 'Asignatura';
    const periodo = document.getElementById('imp-periodo').value.trim() || '1';
    const targetVal = document.getElementById('imp-target-mode').value;
    const bringGrades = document.getElementById('imp-bring-grades').checked;

    if (state.isDemo) {
      // Auto-clear demo banner once user imports their real file? Keep demo optionally or switch off flag
      state.isDemo = false;
    }

    if (parsed.meta && parsed.meta.institucion && (state.profile.institucion === 'Institución Educativa' || state.profile.institucion.includes('Demo'))) {
      state.profile.institucion = parsed.meta.institucion;
    }

    let courseObj = null;
    let clsObj = null;
    const rowMap = {};

    if (targetVal.startsWith('SYNC:')) {
      const targetId = targetVal.slice(5);
      clsObj = getClass(targetId);
      courseObj = clsObj ? getCourse(clsObj.courseId) : null;
    } else if (targetVal.startsWith('COURSE:')) {
      courseObj = getCourse(targetVal.slice(7));
    }

    if (!courseObj) {
      courseObj = {
        id: uid('course'),
        name: courseName,
        grado: (parsed.meta && parsed.meta.grado) || '',
        jornada: (parsed.meta && parsed.meta.jornada) || '',
        students: []
      };
      state.courses.push(courseObj);
    }

    // Match or add students into courseObj.students (preserving existing manual students!)
    parsed.students.forEach(impStu => {
      const targetKey = SEDEngine.normName(impStu.apellidos + ' ' + impStu.nombres);
      let existing = courseObj.students.find(s => SEDEngine.normName(s.apellidos + ' ' + s.nombres) === targetKey);
      if (!existing) {
        existing = {
          id: uid('stu'),
          apellidos: impStu.apellidos,
          nombres: impStu.nombres,
          active: true
        };
        courseObj.students.push(existing);
      }
      if (impStu.sedRow !== null && impStu.sedRow !== undefined) {
        rowMap[existing.id] = impStu.sedRow;
      }
    });

    // Build dimensions from SED pairs (1..5+ dynamically!)
    const pairs = (parsed.achievements && parsed.achievements.pairs) || [];
    function buildDimsFromSed() {
      if (!pairs.length) return defaultDimensions();
      const n = pairs.length;
      const defaultNames3 = ['Socio-Afectivo', 'Cognitivo', 'Corporo-Expresivo'];
      const defaultWeights3 = [20, 40, 40];
      const baseW = Math.floor(100 / n);
      let rem = 100 - baseW * n;

      return pairs.map((p, idx) => {
        const w = (n === 3) ? defaultWeights3[idx] : (baseW + (rem-- > 0 ? 1 : 0));
        return {
          id: uid('dim'),
          name: (n === 3) ? defaultNames3[idx] : `Dimensión ${idx + 1}`,
          weight: w,
          color: DIM_COLORS[idx % DIM_COLORS.length],
          includeAttendance: idx === 0,
          sedPrimaryCol: p.primaryCol,
          sedRecCol: p.recCol,
          sedCode: p.code,
          sedRecCode: p.recCode,
          sedText: p.text,
          sedRecText: p.recText,
          activities: [{ id: uid('act'), title: 'Actividad 1', date: todayISO() }]
        };
      });
    }

    if (!clsObj) {
      clsObj = {
        id: uid('cls'),
        courseId: courseObj.id,
        subjectName: subjectName,
        periodo: periodo,
        mode: parsed.isSed ? 'SED' : 'GENERAL',
        dimensions: buildDimsFromSed(),
        grades: {},
        attendance: {},
        sed: null
      };
      state.classes.push(clsObj);
    } else if (pairs.length) {
      // Sync SED columns onto existing class dimensions!
      pairs.forEach((p, idx) => {
        if (clsObj.dimensions[idx]) {
          clsObj.dimensions[idx].sedPrimaryCol = p.primaryCol;
          clsObj.dimensions[idx].sedRecCol = p.recCol;
          clsObj.dimensions[idx].sedCode = p.code;
          clsObj.dimensions[idx].sedRecCode = p.recCode;
          if (p.text) clsObj.dimensions[idx].sedText = p.text;
          if (p.recText) clsObj.dimensions[idx].sedRecText = p.recText;
        } else {
          clsObj.dimensions.push({
            id: uid('dim'),
            name: `Dimensión ${idx + 1}`,
            weight: 0,
            color: DIM_COLORS[idx % DIM_COLORS.length],
            includeAttendance: false,
            sedPrimaryCol: p.primaryCol,
            sedRecCol: p.recCol,
            sedCode: p.code,
            sedRecCode: p.recCode,
            sedText: p.text,
            sedRecText: p.recText,
            activities: [{ id: uid('act'), title: 'Actividad 1', date: todayISO() }]
          });
        }
      });
    }

    if (parsed.isSed) {
      clsObj.mode = 'SED';
      clsObj.sed = {
        rawBase64: parsed.rawBase64,
        fileName: parsed.meta.fileName,
        institucion: parsed.meta.institucion,
        grado: parsed.meta.grado,
        grupo: parsed.meta.grupo,
        asignatura: parsed.meta.asignatura,
        periodo: parsed.meta.periodo,
        plantillaSheetName: parsed.meta.plantillaSheetName,
        codeSi: parsed.achievements.codeSi,
        codeNo: parsed.achievements.codeNo,
        codeTx: parsed.achievements.codeTx,
        rowMap: rowMap
      };
    }

    if (bringGrades) {
      parsed.students.forEach(impStu => {
        const key = SEDEngine.normName(impStu.apellidos + ' ' + impStu.nombres);
        const stu = courseObj.students.find(s => SEDEngine.normName(s.apellidos + ' ' + s.nombres) === key);
        if (!stu) return;
        if (!clsObj.grades[stu.id]) clsObj.grades[stu.id] = {};
        if (impStu.existingGrade !== null) clsObj.grades[stu.id]._importedGrade = impStu.existingGrade;
        if (impStu.existingRec !== null) clsObj.grades[stu.id]._recovery = impStu.existingRec;
      });
    }

    ui.pendingSedParse = null;
    ui.syncTargetClassId = null;
    ui.activeClassId = clsObj.id;
    ui.gbTab = 'grades';
    saveState();
    closeModal();
    switchView('gradebook');
    showToast(`✅ ¡Importado! ${courseObj.name} · ${clsObj.subjectName} (${parsed.students.length} estudiantes)`);
  }
  window.confirmSedImport = confirmSedImport;

  /* ==================== MODALS: NEW CLASS, STUDENTS, ACTIVITIES, SCHEDULE ==================== */
  function openNewClassModal(preCourseId, preSubject) {
    if (isLite() && state.classes.length >= 1) {
      openModal('🔒 Versión NOTAS Y LOGROS PRO', `
        <p style="font-size:0.88rem; color:var(--text-2);">
          La edición <b>LITE gratuita</b> permite manejar 1 curso y 1 materia para probar la app completa.
          Adquiere <b>NOTAS Y LOGROS PRO</b> (pago único) para cursos, materias y exportaciones ilimitadas.
        </p>
        <button type="button" class="btn btn-primary btn-full" onclick="closeModal()">Entendido</button>
      `);
      return;
    }

    openModal('➕ Nuevo Curso / Materia', `
      <div class="form-grid" style="margin-bottom:14px;">
        <div class="field">
          <label>¿En qué curso?</label>
          <select id="nc-course-sel" class="input" onchange="document.getElementById('nc-new-course-wrap').style.display = this.value === '__NEW__' ? 'grid' : 'none'">
            <option value="__NEW__" ${!preCourseId ? 'selected' : ''}>➕ Crear curso nuevo</option>
            ${state.courses.map(c => `<option value="${c.id}" ${c.id === preCourseId ? 'selected' : ''}>🏫 Usar curso existente: ${esc(c.name)} (${c.students.length} est.)</option>`).join('')}
          </select>
        </div>

        <div id="nc-new-course-wrap" class="form-grid cols-2" style="display:${preCourseId ? 'none' : 'grid'};">
          <div class="field">
            <label>Nombre del Curso (ej. 301, 1002)</label>
            <input type="text" id="nc-course-name" class="input" placeholder="Ej. 1002 o 401" />
          </div>
          <div class="field">
            <label>Grado / Nivel (opcional)</label>
            <input type="text" id="nc-course-grado" class="input" placeholder="Ej. Cuarto Primaria / Décimo" />
          </div>
        </div>

        <div class="form-grid cols-2">
          <div class="field">
            <label>Asignatura / Materia</label>
            <input type="text" id="nc-subject" class="input" value="${esc(preSubject || '')}" placeholder="Ej. Matemáticas, Ed. Física..." />
          </div>
          <div class="field">
            <label>Período</label>
            <select id="nc-periodo" class="input">
              <option value="1">Período 1</option>
              <option value="2">Período 2</option>
              <option value="3" selected>Período 3</option>
              <option value="4">Período 4</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label>Número de Dimensiones (editables luego)</label>
          <select id="nc-dims" class="input">
            <option value="3" selected>3 Dimensiones (Socio-Afectivo 20% · Cognitivo 40% · Procedimental 40%)</option>
            <option value="4">4 Dimensiones (25% cada una)</option>
            <option value="5">5 Dimensiones (20% cada una)</option>
          </select>
        </div>
      </div>

      <div style="display:flex; gap:8px; justify-content:flex-end;">
        <button type="button" class="btn btn-outline" onclick="closeModal()">Cancelar</button>
        <button type="button" class="btn btn-primary" onclick="confirmNewClass()">✅ Crear Clase</button>
      </div>
    `);
  }
  window.openNewClassModal = openNewClassModal;

  function confirmNewClass() {
    const sel = document.getElementById('nc-course-sel').value;
    const subject = document.getElementById('nc-subject').value.trim();
    const periodo = document.getElementById('nc-periodo').value;
    const dimCount = Number(document.getElementById('nc-dims').value || 3);

    if (!subject) { showToast('Escribe el nombre de la asignatura.'); return; }

    let courseObj = null;
    if (sel === '__NEW__') {
      const cName = document.getElementById('nc-course-name').value.trim();
      const cGrado = document.getElementById('nc-course-grado').value.trim();
      if (!cName) { showToast('Escribe el nombre del curso (ej. 301 o 1002).'); return; }
      courseObj = { id: uid('course'), name: cName, grado: cGrado, jornada: '', students: [] };
      state.courses.push(courseObj);
    } else {
      courseObj = getCourse(sel);
    }

    let dims = defaultDimensions();
    if (dimCount > 3) {
      const w = Math.floor(100 / dimCount);
      dims = Array.from({ length: dimCount }, (_, i) => ({
        id: uid('dim'),
        name: `Dimensión ${i + 1}`,
        weight: i === dimCount - 1 ? 100 - w * (dimCount - 1) : w,
        color: DIM_COLORS[i % DIM_COLORS.length],
        includeAttendance: i === 0,
        sedPrimaryCol: null,
        sedRecCol: null,
        sedCode: `Logro ${i + 1}`,
        sedRecCode: '',
        sedText: '',
        sedRecText: '',
        activities: [{ id: uid('act'), title: 'Actividad 1', date: todayISO() }]
      }));
    }

    const newCls = {
      id: uid('cls'),
      courseId: courseObj.id,
      subjectName: subject,
      periodo: periodo,
      mode: 'GENERAL',
      dimensions: dims,
      grades: {},
      attendance: {},
      sed: null
    };
    state.classes.push(newCls);
    ui.activeClassId = newCls.id;
    saveState();
    closeModal();
    switchView('gradebook');
    showToast(`✅ Creada: ${courseObj.name} · ${subject}`);
    if (!courseObj.students.length) {
      setTimeout(() => openStudentsModal(courseObj.id), 250);
    }
  }
  window.confirmNewClass = confirmNewClass;

  function deleteClass(classId) {
    if (!confirm('¿Eliminar esta materia y sus notas? (La lista del curso se conserva para las demás materias)')) return;
    state.classes = state.classes.filter(c => c.id !== classId);
    state.schedule = (state.schedule || []).filter(s => s.classId !== classId);
    if (ui.activeClassId === classId) ui.activeClassId = state.classes[0] ? state.classes[0].id : null;
    saveState();
    renderCurrentView();
    showToast('🗑️ Materia eliminada.');
  }
  window.deleteClass = deleteClass;

  /* ---------- STUDENTS MODAL (Add / Bulk Paste / Retire) ---------- */
  function openStudentsModal(courseId) {
    const cls = getActiveClass();
    const course = courseId ? getCourse(courseId) : (cls ? getCourse(cls.courseId) : null);
    if (!course) return;

    openModal(`👥 Estudiantes — Curso ${esc(course.name)} (${course.students.length})`, `
      <div class="form-grid cols-2" style="margin-bottom:10px;">
        <div class="field">
          <label>Apellidos</label>
          <input type="text" id="st-add-ap" class="input" placeholder="Ej. PÉREZ GÓMEZ" />
        </div>
        <div class="field">
          <label>Nombres</label>
          <input type="text" id="st-add-nom" class="input" placeholder="Ej. LAURA SOFÍA" />
        </div>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
        <button type="button" class="btn btn-sm btn-primary" onclick="addSingleStudent('${course.id}')">➕ Agregar Estudiante</button>
        <button type="button" class="btn btn-sm btn-outline" onclick="toggleBulkPasteBox()">📋 Pegar varios nombres</button>
      </div>

      <div id="bulk-paste-box" style="display:none; margin-bottom:14px; padding:10px; background:var(--bg-soft); border-radius:10px; border:1px solid var(--border);">
        <label style="font-size:0.78rem; font-weight:700; display:block; margin-bottom:5px;">Pega un estudiante por línea (Ej: <code>APELLIDOS, NOMBRES</code> o nombre completo):</label>
        <textarea id="st-bulk-text" class="input" rows="4" placeholder="GÓMEZ RUIZ, MATEO&#10;TORRES DÍAZ, VALERIA"></textarea>
        <button type="button" class="btn btn-sm btn-emerald" style="margin-top:7px;" onclick="addBulkStudents('${course.id}')">✅ Agregar lista pegada</button>
      </div>

      <div class="table-wrap" style="max-height:300px; overflow-y:auto;">
        <table class="grid-table">
          <thead><tr><th>#</th><th>Apellidos y Nombres</th><th style="text-align:center;">Estado</th></tr></thead>
          <tbody>
            ${course.students.length ? course.students.map((s, i) => `
              <tr class="${s.active === false ? 'retired-row' : ''}">
                <td>${i + 1}</td>
                <td><b>${esc(s.apellidos)}</b> ${esc(s.nombres)}</td>
                <td style="text-align:center; white-space:nowrap;">
                  <button type="button" class="btn btn-xs ${s.active === false ? 'btn-soft-green' : 'btn-outline'}" onclick="toggleStudentActive('${course.id}', '${s.id}')">
                    ${s.active === false ? 'Reactivar' : 'Retirar'}
                  </button>
                </td>
              </tr>
            `).join('') : '<tr><td colspan="3" style="text-align:center; color:var(--text-3); padding:16px;">Aún no hay estudiantes en este curso.</td></tr>'}
          </tbody>
        </table>
      </div>
    `);
  }
  window.openStudentsModal = openStudentsModal;

  function toggleBulkPasteBox() {
    const b = document.getElementById('bulk-paste-box');
    b.style.display = b.style.display === 'none' ? 'block' : 'none';
  }
  window.toggleBulkPasteBox = toggleBulkPasteBox;

  function addSingleStudent(courseId) {
    const course = getCourse(courseId);
    if (!course) return;
    const ap = document.getElementById('st-add-ap').value.trim().toUpperCase();
    const nom = document.getElementById('st-add-nom').value.trim().toUpperCase();
    if (!ap && !nom) return;
    course.students.push({ id: uid('stu'), apellidos: ap, nombres: nom, active: true });
    course.students.sort((a, b) => (a.apellidos + a.nombres).localeCompare(b.apellidos + b.nombres));
    saveState();
    openStudentsModal(courseId);
    renderCurrentView();
    showToast('✓ Estudiante agregado al curso.');
  }
  window.addSingleStudent = addSingleStudent;

  function addBulkStudents(courseId) {
    const course = getCourse(courseId);
    if (!course) return;
    const lines = document.getElementById('st-bulk-text').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let added = 0;
    lines.forEach(line => {
      let ap = '', nom = '';
      if (line.includes(',')) {
        const p = line.split(',');
        ap = p[0].trim().toUpperCase();
        nom = p.slice(1).join(' ').trim().toUpperCase();
      } else {
        const parts = line.split(/\s+/);
        if (parts.length >= 3) {
          ap = parts.slice(0, 2).join(' ').toUpperCase();
          nom = parts.slice(2).join(' ').toUpperCase();
        } else {
          ap = (parts[0] || '').toUpperCase();
          nom = parts.slice(1).join(' ').toUpperCase();
        }
      }
      if (ap || nom) {
        course.students.push({ id: uid('stu'), apellidos: ap, nombres: nom, active: true });
        added++;
      }
    });
    course.students.sort((a, b) => (a.apellidos + a.nombres).localeCompare(b.apellidos + b.nombres));
    saveState();
    openStudentsModal(courseId);
    renderCurrentView();
    showToast(`✅ ${added} estudiante(s) agregados.`);
  }
  window.addBulkStudents = addBulkStudents;

  function toggleStudentActive(courseId, stuId) {
    const course = getCourse(courseId);
    const stu = course && course.students.find(s => s.id === stuId);
    if (!stu) return;
    stu.active = stu.active === false ? true : false;
    saveState();
    openStudentsModal(courseId);
    renderCurrentView();
  }
  window.toggleStudentActive = toggleStudentActive;

  /* ---------- ACTIVITY MODAL ---------- */
  function openActivityModal(dimId, actId) {
    const cls = getActiveClass();
    if (!cls) return;
    const preferredDimId = dimId || (ui.selectedDimFilter !== 'ALL' ? ui.selectedDimFilter : '');
    const targetDim = preferredDimId ? cls.dimensions.find(d => d.id === preferredDimId) : cls.dimensions[0];
    const existingAct = (targetDim && actId) ? (targetDim.activities || []).find(a => a.id === actId) : null;

    openModal(existingAct ? '✏️ Editar o Mover Actividad' : '➕ Nueva Actividad Evaluativa', `
      <div class="form-grid" style="margin-bottom:14px;">
        <div class="field">
          <label>Dimensión ${existingAct ? '(puedes cambiarla para mover la actividad sin perder notas)' : ''}</label>
          <select id="act-dim-sel" class="input">
            ${cls.dimensions.map(d => `<option value="${d.id}" ${targetDim && d.id === targetDim.id ? 'selected' : ''}>${esc(d.name)} (${d.weight}%)</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Nombre de la Actividad (ej. Quiz 1, Circuito, Taller...)</label>
          <input type="text" id="act-title" class="input" value="${esc(existingAct ? existingAct.title : '')}" placeholder="Ej. Trabajo en Clase #2" />
        </div>
        <div class="field">
          <label>Fecha</label>
          <input type="date" id="act-date" class="input" value="${esc(existingAct ? existingAct.date : todayISO())}" />
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; gap:8px;">
        <div>
          ${existingAct ? `<button type="button" class="btn btn-soft-red" onclick="deleteActivity('${targetDim.id}', '${existingAct.id}')">🗑️ Eliminar</button>` : ''}
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-outline" onclick="closeModal()">Cancelar</button>
          <button type="button" class="btn btn-primary" onclick="saveActivity('${existingAct ? existingAct.id : ''}', '${existingAct && targetDim ? targetDim.id : ''}')">✅ Guardar</button>
        </div>
      </div>
    `);
  }
  window.openActivityModal = openActivityModal;

  function saveActivity(existingId, origDimId) {
    const cls = getActiveClass();
    if (!cls) return;
    const dimId = document.getElementById('act-dim-sel').value;
    const title = document.getElementById('act-title').value.trim();
    const date = document.getElementById('act-date').value || todayISO();
    if (!title) { showToast('Escribe el nombre de la actividad.'); return; }
    const targetDim = cls.dimensions.find(d => d.id === dimId);
    if (!targetDim) return;
    if (!targetDim.activities) targetDim.activities = [];

    if (existingId) {
      const sourceDim = (origDimId && cls.dimensions.find(d => d.id === origDimId)) || targetDim;
      const act = (sourceDim.activities || []).find(a => a.id === existingId);
      if (act) {
        act.title = title;
        act.date = date;
        if (sourceDim.id !== targetDim.id) {
          sourceDim.activities = sourceDim.activities.filter(a => a.id !== existingId);
          targetDim.activities.push(act);
          showToast(`✓ Actividad movida a ${targetDim.name} (notas conservadas).`);
        } else {
          showToast('✓ Actividad actualizada.');
        }
      }
    } else {
      targetDim.activities.push({ id: uid('act'), title: title, date: date });
      showToast(`✓ Actividad agregada a ${targetDim.name}.`);
    }
    saveState();
    closeModal();
    renderGbPanel();
  }
  window.saveActivity = saveActivity;

  function deleteActivity(dimId, actId) {
    const cls = getActiveClass();
    const dim = cls && cls.dimensions.find(d => d.id === dimId);
    if (!dim) return;
    const act = (dim.activities || []).find(a => a.id === actId);
    if (!confirm(`¿Eliminar la actividad "${act ? act.title : ''}" y sus notas?`)) return;
    dim.activities = dim.activities.filter(a => a.id !== actId);
    if (cls.grades) {
      Object.keys(cls.grades).forEach(stuId => {
        if (cls.grades[stuId] && cls.grades[stuId][actId] !== undefined) {
          delete cls.grades[stuId][actId];
        }
      });
    }
    saveState();
    closeModal();
    renderGbPanel();
    showToast('🗑️ Actividad eliminada.');
  }
  window.deleteActivity = deleteActivity;

  /* ---------- SCHEDULE MODAL ---------- */
  function openScheduleModal() {
    openModal('🕒 Mi Horario Semanal (Primaria / Bachillerato)', `
      <div class="form-grid cols-2" style="margin-bottom:10px;">
        <div class="field">
          <label>Día</label>
          <select id="sch-day" class="input">
            ${Object.entries(DAYS_ES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Clase (Curso · Materia)</label>
          <select id="sch-cls" class="input">
            ${state.classes.map(c => {
              const co = getCourse(c.courseId);
              return `<option value="${c.id}">${esc(co ? co.name : '')} · ${esc(c.subjectName)}</option>`;
            }).join('')}
          </select>
        </div>
        <div class="field">
          <label>Hora Inicio</label>
          <input type="time" id="sch-start" class="input" value="07:00" />
        </div>
        <div class="field">
          <label>Hora Fin</label>
          <input type="time" id="sch-end" class="input" value="08:00" />
        </div>
      </div>
      <button type="button" class="btn btn-sm btn-primary" style="margin-bottom:14px;" onclick="addScheduleSlot()">➕ Agregar bloque al horario</button>

      <div class="table-wrap" style="max-height:260px; overflow-y:auto;">
        <table class="grid-table">
          <thead><tr><th>Día</th><th>Hora</th><th>Clase</th><th></th></tr></thead>
          <tbody>
            ${(state.schedule || []).length ? state.schedule
              .slice().sort((a, b) => a.day - b.day || (a.start || '').localeCompare(b.start || ''))
              .map(s => {
                const c = getClass(s.classId);
                const co = c ? getCourse(c.courseId) : null;
                return `
                  <tr>
                    <td><b>${DAYS_ES[s.day] || ''}</b></td>
                    <td>${esc(s.start)} – ${esc(s.end)}</td>
                    <td>${c ? `${esc(co ? co.name : '')} · ${esc(c.subjectName)}` : '—'}</td>
                    <td><button type="button" class="btn btn-xs btn-soft-red" onclick="removeScheduleSlot('${s.id}')">🗑️</button></td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="4" style="text-align:center; color:var(--text-3); padding:14px;">Sin bloques configurados.</td></tr>'}
          </tbody>
        </table>
      </div>
    `);
  }
  window.openScheduleModal = openScheduleModal;

  function addScheduleSlot() {
    if (!state.classes.length) { showToast('Primero crea o importa al menos una clase.'); return; }
    const day = Number(document.getElementById('sch-day').value);
    const classId = document.getElementById('sch-cls').value;
    const start = document.getElementById('sch-start').value;
    const end = document.getElementById('sch-end').value;
    if (!state.schedule) state.schedule = [];
    state.schedule.push({ id: uid('sch'), day, classId, start, end });
    saveState();
    openScheduleModal();
    renderToday();
  }
  window.addScheduleSlot = addScheduleSlot;

  function removeScheduleSlot(id) {
    state.schedule = (state.schedule || []).filter(s => s.id !== id);
    saveState();
    openScheduleModal();
    renderToday();
  }
  window.removeScheduleSlot = removeScheduleSlot;

  /* ==================== BACKUP / RESET ==================== */
  function exportJsonBackup() {
    const json = JSON.stringify(state, null, 2);
    const bytes = new TextEncoder().encode(json);
    SEDEngine.triggerDownload(bytes, `Respaldo_NotasYLogros_${todayISO()}.json`, 'application/json');
    showToast('💾 Respaldo JSON descargado.');
  }
  window.exportJsonBackup = exportJsonBackup;

  function handleBackupRestore(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!Array.isArray(parsed.courses) || !Array.isArray(parsed.classes)) throw new Error('Archivo inválido');
        state = parsed;
        ui.activeClassId = state.classes[0] ? state.classes[0].id : null;
        saveState();
        applyTheme();
        renderCurrentView();
        showToast('✅ Respaldo restaurado correctamente.');
      } catch (err) {
        alert('Error al restaurar respaldo: ' + err.message);
      }
    };
    reader.readAsText(file);
  }

  function clearDemoData() {
    if (!confirm('¿Quitar los cursos de demostración y empezar con tu espacio limpio?')) return;
    state = createEmptyState();
    ui.activeClassId = null;
    saveState();
    renderCurrentView();
    showToast('🧹 Espacio limpio. ¡Importa tu primera plantilla .xls SED o crea un curso!');
  }
  window.clearDemoData = clearDemoData;

  function resetAllData() {
    if (!confirm('¿Seguro que deseas borrar TODOS los cursos, notas y horarios de este dispositivo?')) return;
    state = createEmptyState();
    ui.activeClassId = null;
    saveState();
    switchView('today');
    showToast('🧹 Todos los datos fueron borrados.');
  }
  window.resetAllData = resetAllData;

  /* ==================== INIT ==================== */
  function init() {
    loadState();
    applyTheme();

    const badge = document.getElementById('edition-badge');
    if (isLite()) {
      badge.textContent = 'LITE';
      badge.classList.add('lite');
      document.title = 'NOTAS Y LOGROS LITE — Cuaderno Docente y SED';
    }

    const dow = new Date().getDay();
    const todaySel = document.getElementById('today-day-select');
    if (todaySel) todaySel.value = String((dow >= 1 && dow <= 5) ? dow : 1);

    document.getElementById('file-sed-input').addEventListener('change', handleSedFileChange);
    document.getElementById('file-backup-input').addEventListener('change', handleBackupRestore);

    if (state.classes.length) ui.activeClassId = state.classes[0].id;
    renderCurrentView();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
