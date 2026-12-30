/* ==========================================================================
   NOTAS Y LOGROS PRO — Motor Oficial Apoyo Escolar SED (.xls BIFF8) & Excel
   100% Offline via SheetJS (xlsx.full.min.js)
   Preserva intactas las 3 hojas SED ('Escala Valorativa', 'Plantilla de Evaluación', '_')
   incluyendo la hoja muy oculta '_' (Visible = 2) con IDs internos SED.
   ========================================================================== */

(function (global) {
  'use strict';

  function uint8ToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUint8(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function cleanStr(v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/\s+/g, ' ').trim();
  }

  function normName(s) {
    return cleanStr(s)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cellVal(ws, r, c) {
    if (!ws) return '';
    const addr = XLSX.utils.encode_cell({ r: r, c: c });
    const cell = ws[addr];
    return cell && cell.v !== undefined ? cell.v : '';
  }

  function findSheetByPatterns(wb, patterns) {
    for (const name of wb.SheetNames) {
      const low = normName(name);
      for (const p of patterns) {
        if (low === p || low.includes(p)) return name;
      }
    }
    return null;
  }

  /**
   * Pairs SED achievement columns starting at Col K (index 10) in Row 8 (index 7).
   * Handles both paired columns (e.g., EdufisL1P3 + EdufiL1P3r) and single columns,
   * from 1 up to 5+ dimensions dynamically.
   */
  function detectAchievementPairs(wsPlantilla, wsEscala) {
    const descMap = {};
    let minScore = 1.0;
    let maxScore = 5.0;
    let codeSi = 'SI';
    let codeNo = 'NO';
    let codeTx = 'TX';

    if (wsEscala) {
      const vMin = parseFloat(cellVal(wsEscala, 7, 0));
      const vMax = parseFloat(cellVal(wsEscala, 7, 1));
      if (!isNaN(vMin)) minScore = vMin;
      if (!isNaN(vMax)) maxScore = vMax;

      // Read scale codes in cols E..F (indices 4..5) rows 8..15
      for (let r = 7; r < 20; r++) {
        const abbr = cleanStr(cellVal(wsEscala, r, 4)).toUpperCase();
        const nm = normName(cellVal(wsEscala, r, 5));
        if (abbr) {
          if (nm.includes('TEXTO')) codeTx = abbr;
          else if (nm.includes('NO ALCANZ')) codeNo = abbr;
          else if (nm.includes('SI ALCANZ') || nm === 'ALCANZO') codeSi = abbr;
        }
        // Read achievement descriptions in cols I..K (indices 8..10)
        const logCode = cleanStr(cellVal(wsEscala, r, 8));
        const logText = cleanStr(cellVal(wsEscala, r, 10)) || cleanStr(cellVal(wsEscala, r, 9));
        if (logCode) {
          descMap[logCode] = logText;
          descMap[logCode.toUpperCase()] = logText;
        }
      }
    }

    // Collect non-empty columns from Col K (10) onward in Row 8 (index 7)
    const rawCols = [];
    for (let c = 10; c < 36; c++) {
      const code = cleanStr(cellVal(wsPlantilla, 7, c));
      if (code) {
        rawCols.push({
          col: c,
          code: code,
          text: descMap[code] || descMap[code.toUpperCase()] || ''
        });
      }
    }

    // Group into dimension pairs: if col[i+1] looks like a recovery/recommendation column
    // (ends in 'r'/'R', or contains 'REC'/'TX', or its text differs & rawCols has even count with alternating r)
    const pairs = [];
    let i = 0;
    while (i < rawCols.length) {
      const cur = rawCols[i];
      const nxt = rawCols[i + 1];
      const nxtIsRec = nxt && (
        /r$/i.test(nxt.code) ||
        /rec/i.test(nxt.code) ||
        /tx/i.test(nxt.code) ||
        (cur.code.length >= 4 && nxt.code.toLowerCase().endsWith('r'))
      );
      if (nxtIsRec) {
        pairs.push({
          dimIndex: pairs.length,
          primaryCol: cur.col,
          recCol: nxt.col,
          code: cur.code,
          recCode: nxt.code,
          text: cur.text,
          recText: nxt.text
        });
        i += 2;
      } else {
        pairs.push({
          dimIndex: pairs.length,
          primaryCol: cur.col,
          recCol: null,
          code: cur.code,
          recCode: '',
          text: cur.text,
          recText: ''
        });
        i += 1;
      }
    }

    return { pairs, minScore, maxScore, codeSi, codeNo, codeTx };
  }

  /**
   * Parses either an official Apoyo Escolar SED .xls/.xlsx template OR a general Excel/CSV roster.
   */
  function parseExcelFile(arrayBuffer, fileName) {
    if (typeof XLSX === 'undefined') {
      throw new Error('No se cargó el motor Excel (xlsx.full.min.js).');
    }
    const bytes = new Uint8Array(arrayBuffer);
    const wb = XLSX.read(bytes, { type: 'array', cellStyles: true, cellNF: true, bookVBA: true });

    const plantillaName = findSheetByPatterns(wb, ['PLANTILLA DE EVALUACION', 'PLANTILLA']);
    const escalaName = findSheetByPatterns(wb, ['ESCALA VALORATIVA', 'ESCALA']);
    const hiddenName = wb.SheetNames.includes('_') ? '_' : null;

    // Detect SED Apoyo Escolar template
    const isSed = Boolean(plantillaName && (hiddenName || escalaName));

    if (isSed) {
      const wsP = wb.Sheets[plantillaName];
      const wsE = escalaName ? wb.Sheets[escalaName] : null;
      const wsH = hiddenName ? wb.Sheets[hiddenName] : null;

      const meta = {
        institucion: cleanStr(cellVal(wsP, 2, 1)) || cleanStr(cellVal(wsH, 2, 1)),
        docente: cleanStr(cellVal(wsP, 2, 7)),
        sede: cleanStr(cellVal(wsP, 3, 1)),
        jornada: cleanStr(cellVal(wsP, 3, 4)),
        fecha: cleanStr(cellVal(wsP, 3, 7)),
        grado: cleanStr(cellVal(wsP, 4, 1)),
        grupo: cleanStr(cellVal(wsP, 4, 4)) || cleanStr(cellVal(wsH, 4, 4)),
        metodologia: cleanStr(cellVal(wsP, 4, 7)),
        asignatura: cleanStr(cellVal(wsP, 5, 1)) || cleanStr(cellVal(wsH, 5, 1)),
        periodo: cleanStr(cellVal(wsP, 5, 4)) || cleanStr(cellVal(wsH, 5, 4)) || '1',
        plantillaSheetName: plantillaName,
        escalaSheetName: escalaName,
        hiddenSheetName: hiddenName,
        fileName: fileName || 'Plantilla_SED.xls'
      };

      const ach = detectAchievementPairs(wsP, wsE);

      // Extract students starting at Row 9 (index 8)
      const range = XLSX.utils.decode_range(wsP['!ref'] || 'A1:P100');
      const students = [];
      for (let r = 8; r <= range.e.r; r++) {
        const consec = cleanStr(cellVal(wsP, r, 0));
        const apellidos = cleanStr(cellVal(wsP, r, 1));
        const nombres = cleanStr(cellVal(wsP, r, 4));
        if (!apellidos && !nombres) continue;

        const sedId = wsH ? cleanStr(cellVal(wsH, r, 0)) : consec;
        const rawGrade = cellVal(wsP, r, 7);
        const rawRec = cellVal(wsP, r, 8);
        const rawAbs = cellVal(wsP, r, 9);

        const existingLogros = {};
        ach.pairs.forEach((p, idx) => {
          const val = cleanStr(cellVal(wsP, r, p.primaryCol)).toUpperCase();
          if (val === ach.codeSi || val === ach.codeNo) {
            existingLogros[idx] = val;
          }
        });

        students.push({
          sedRow: r,
          sedConsec: consec,
          sedId: sedId,
          apellidos: apellidos,
          nombres: nombres,
          existingGrade: rawGrade !== '' && !isNaN(parseFloat(rawGrade)) ? parseFloat(rawGrade) : null,
          existingRec: rawRec !== '' && !isNaN(parseFloat(rawRec)) ? parseFloat(rawRec) : null,
          existingAbs: rawAbs !== '' && !isNaN(parseInt(rawAbs, 10)) ? parseInt(rawAbs, 10) : 0,
          existingLogros: existingLogros
        });
      }

      return {
        isSed: true,
        meta: meta,
        achievements: ach,
        students: students,
        rawBase64: uint8ToBase64(bytes)
      };
    }

    // General Excel/CSV roster fallback
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
    let headerIdx = -1;
    let colAp = -1, colNom = -1, colFull = -1;

    for (let r = 0; r < Math.min(15, rows.length); r++) {
      const row = rows[r].map(x => normName(x));
      const iAp = row.findIndex(v => v.includes('APELLIDO'));
      const iNom = row.findIndex(v => v === 'NOMBRE' || v === 'NOMBRES');
      const iFull = row.findIndex(v => v.includes('ESTUDIANTE') || v.includes('ALUMNO') || v.includes('NOMBRE COMPLETO'));
      if (iAp !== -1 || iFull !== -1) {
        headerIdx = r;
        colAp = iAp;
        colNom = iNom;
        colFull = iFull;
        break;
      }
    }

    const students = [];
    const startR = headerIdx >= 0 ? headerIdx + 1 : 0;
    for (let r = startR; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !row.length) continue;
      let apellidos = '', nombres = '';
      if (colAp !== -1 && colNom !== -1) {
        apellidos = cleanStr(row[colAp]);
        nombres = cleanStr(row[colNom]);
      } else if (colFull !== -1) {
        const full = cleanStr(row[colFull]);
        if (!full) continue;
        const parts = full.split(' ');
        if (parts.length >= 3) {
          apellidos = parts.slice(0, 2).join(' ');
          nombres = parts.slice(2).join(' ');
        } else {
          apellidos = parts[0] || '';
          nombres = parts.slice(1).join(' ');
        }
      } else {
        // Guess first non-numeric text column(s)
        const texts = row.map(cleanStr).filter(v => v && isNaN(Number(v)));
        if (!texts.length) continue;
        if (texts.length >= 2) {
          apellidos = texts[0];
          nombres = texts[1];
        } else {
          const parts = texts[0].split(' ');
          apellidos = parts.slice(0, Math.min(2, parts.length)).join(' ');
          nombres = parts.slice(2).join(' ');
        }
      }
      if (apellidos || nombres) {
        students.push({
          sedRow: null,
          sedId: '',
          apellidos: apellidos,
          nombres: nombres,
          existingGrade: null,
          existingRec: null,
          existingAbs: 0,
          existingLogros: {}
        });
      }
    }

    return {
      isSed: false,
      meta: {
        grupo: cleanStr(fileName).replace(/\.(xls|xlsx|csv)$/i, '').slice(0, 24) || 'Curso Importado',
        asignatura: 'Asignatura',
        periodo: '1',
        fileName: fileName
      },
      achievements: null,
      students: students,
      rawBase64: null
    };
  }

  /**
   * Exports genuine BIFF8 .xls preserving ALL 3 SED sheets (including VeryHidden '_')
   * while filling ONLY 'Plantilla de Evaluación' grades, recovery, absences & SI/NO/TX cells.
   */
  function buildSedExportXls(classObj, computedRows, scaleCfg) {
    if (!classObj.sed || !classObj.sed.rawBase64) {
      throw new Error('Esta clase no tiene vinculada una plantilla oficial .xls de Apoyo Escolar SED.');
    }

    const origBytes = base64ToUint8(classObj.sed.rawBase64);
    const wb = XLSX.read(origBytes, { type: 'array', cellStyles: true, cellNF: true, bookVBA: true });
    const plantillaName = classObj.sed.plantillaSheetName || findSheetByPatterns(wb, ['PLANTILLA DE EVALUACION', 'PLANTILLA']);
    const wsP = wb.Sheets[plantillaName];
    if (!wsP) {
      throw new Error('No se encontró la hoja "Plantilla de Evaluación" en la plantilla vinculada.');
    }

    const codeSi = (classObj.sed.codeSi || 'SI');
    const codeNo = (classObj.sed.codeNo || 'NO');
    const codeTx = (classObj.sed.codeTx || 'TX');
    const dec = scaleCfg && typeof scaleCfg.decimals === 'number' ? scaleCfg.decimals : 1;
    const minS = scaleCfg && scaleCfg.min ? scaleCfg.min : 1.0;
    const maxS = scaleCfg && scaleCfg.max ? scaleCfg.max : 5.0;

    let writtenCount = 0;
    const unmatchedManual = [];

    computedRows.forEach(item => {
      const stu = item.student;
      const sedRow = classObj.sed.rowMap ? classObj.sed.rowMap[stu.id] : null;
      if (sedRow === null || sedRow === undefined) {
        if (stu.active !== false) unmatchedManual.push(item);
        return;
      }

      // Col H (7): FIJAR EVALUACIÓN
      const addrH = XLSX.utils.encode_cell({ r: sedRow, c: 7 });
      if (item.finalGrade !== null && !isNaN(item.finalGrade)) {
        const clamped = Math.max(minS, Math.min(maxS, item.finalGrade));
        const valNum = Number(clamped.toFixed(dec));
        wsP[addrH] = Object.assign({}, wsP[addrH] || {}, { t: 'n', v: valNum });
      }

      // Col I (8): RECUPERACIÓN
      const addrI = XLSX.utils.encode_cell({ r: sedRow, c: 8 });
      if (item.recovery !== null && item.recovery !== '' && !isNaN(Number(item.recovery))) {
        const rNum = Number(Math.max(minS, Math.min(maxS, Number(item.recovery))).toFixed(dec));
        wsP[addrI] = Object.assign({}, wsP[addrI] || {}, { t: 'n', v: rNum });
      } else {
        delete wsP[addrI];
      }

      // Col J (9): AUSENCIAS (leave blank if 0, numeric integer if > 0)
      const addrJ = XLSX.utils.encode_cell({ r: sedRow, c: 9 });
      if (item.absences > 0) {
        wsP[addrJ] = Object.assign({}, wsP[addrJ] || {}, { t: 'n', v: item.absences });
      } else {
        delete wsP[addrJ];
      }

      // Cols K+ (10..): FIJAR EVALUACIÓN DE LOGROS
      classObj.dimensions.forEach(dim => {
        if (dim.sedPrimaryCol === null || dim.sedPrimaryCol === undefined) return;
        const dimRes = item.dimResults[dim.id];
        if (!dimRes) return;
        const status = dimRes.logro; // 'SI' or 'NO' or ''
        const addrPrim = XLSX.utils.encode_cell({ r: sedRow, c: dim.sedPrimaryCol });
        if (status === 'SI') {
          wsP[addrPrim] = Object.assign({}, wsP[addrPrim] || {}, { t: 's', v: codeSi });
        } else if (status === 'NO') {
          wsP[addrPrim] = Object.assign({}, wsP[addrPrim] || {}, { t: 's', v: codeNo });
        }
        if (dim.sedRecCol !== null && dim.sedRecCol !== undefined) {
          const addrRec = XLSX.utils.encode_cell({ r: sedRow, c: dim.sedRecCol });
          if (status === 'NO') {
            wsP[addrRec] = Object.assign({}, wsP[addrRec] || {}, { t: 's', v: codeTx });
          } else {
            delete wsP[addrRec];
          }
        }
      });

      writtenCount++;
    });

    // Guarantee '_' hidden sheet remains xlSheetVeryHidden (Hidden = 2)
    if (wb.Workbook && Array.isArray(wb.Workbook.Sheets)) {
      wb.SheetNames.forEach((nm, idx) => {
        if (nm === '_' && wb.Workbook.Sheets[idx]) {
          wb.Workbook.Sheets[idx].Hidden = 2;
        }
      });
    }

    const outArray = XLSX.write(wb, { bookType: 'biff8', type: 'array' });
    const baseName = (classObj.sed.fileName || `Evaluacion_${classObj.subjectName}_P${classObj.periodo}.xls`)
      .replace(/\.xlsx?$/i, '');
    const outFileName = `${baseName}_LISTA_SED.xls`;

    return {
      bytes: new Uint8Array(outArray),
      fileName: outFileName,
      writtenCount: writtenCount,
      unmatchedManual: unmatchedManual
    };
  }

  /**
   * Exports a clean full multi-sheet .xlsx workbook for the teacher's personal archive
   * (Works for BOTH SED and General mode).
   */
  function buildFullArchiveXlsx(courseObj, classObj, computedRows, profile) {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Resumen Definitivas y Logros
    const s1 = [];
    s1.push([profile.institucion || 'INSTITUCIÓN EDUCATIVA', '', '', '', 'NOTAS Y LOGROS PRO']);
    s1.push([`Docente: ${profile.docente || ''}`, '', `Curso: ${courseObj.name}`, `Asignatura: ${classObj.subjectName}`, `Período: ${classObj.periodo}`]);
    s1.push([]);

    const header1 = ['N°', 'APELLIDOS', 'NOMBRES', 'ESTADO'];
    classObj.dimensions.forEach(d => header1.push(`${d.name} (${d.weight}%)`));
    header1.push('DEFINITIVA', 'DESEMPEÑO', 'RECUPERACIÓN', 'AUSENCIAS');
    classObj.dimensions.forEach((d, idx) => {
      header1.push(d.sedCode || `Logro D${idx + 1}`);
      if (d.sedRecCol !== null && d.sedRecCol !== undefined) {
        header1.push(d.sedRecCode || `Rec D${idx + 1}`);
      }
    });
    s1.push(header1);

    computedRows.forEach((item, idx) => {
      const row = [
        idx + 1,
        item.student.apellidos,
        item.student.nombres,
        item.student.active === false ? 'Retirado' : 'Activo'
      ];
      classObj.dimensions.forEach(d => {
        const dr = item.dimResults[d.id];
        row.push(dr && dr.score !== null ? Number(dr.score.toFixed(2)) : '');
      });
      row.push(
        item.finalGrade !== null ? Number(item.finalGrade.toFixed(profile.scale.decimals)) : '',
        item.level || '',
        item.recovery !== null && item.recovery !== '' ? Number(item.recovery) : '',
        item.absences
      );
      classObj.dimensions.forEach(d => {
        const dr = item.dimResults[d.id];
        row.push(dr ? dr.logro : '');
        if (d.sedRecCol !== null && d.sedRecCol !== undefined) {
          row.push(dr && dr.logro === 'NO' ? 'TX' : '');
        }
      });
      s1.push(row);
    });

    const ws1 = XLSX.utils.aoa_to_sheet(s1);
    XLSX.utils.book_append_sheet(wb, ws1, 'Resumen_y_Logros');

    // Sheet 2: Notas por Actividad
    const s2 = [];
    const header2 = ['N°', 'APELLIDOS', 'NOMBRES'];
    const allActs = [];
    classObj.dimensions.forEach(d => {
      (d.activities || []).forEach(act => {
        allActs.push({ dim: d, act: act });
        header2.push(`[${d.name.slice(0, 8)}] ${act.title}`);
      });
    });
    s2.push(header2);
    computedRows.forEach((item, idx) => {
      const row = [idx + 1, item.student.apellidos, item.student.nombres];
      const stuGrades = (classObj.grades && classObj.grades[item.student.id]) || {};
      allActs.forEach(({ act }) => {
        const v = stuGrades[act.id];
        row.push(v !== undefined && v !== '' && v !== null ? Number(v) : '');
      });
      s2.push(row);
    });
    const ws2 = XLSX.utils.aoa_to_sheet(s2);
    XLSX.utils.book_append_sheet(wb, ws2, 'Actividades');

    // Sheet 3: Asistencia
    const dates = Object.keys(classObj.attendance || {}).sort();
    const s3 = [];
    s3.push(['N°', 'APELLIDOS', 'NOMBRES', 'TOTAL FALLAS'].concat(dates));
    computedRows.forEach((item, idx) => {
      const row = [idx + 1, item.student.apellidos, item.student.nombres, item.absences];
      dates.forEach(dt => {
        const code = classObj.attendance[dt] ? (classObj.attendance[dt][item.student.id] || '') : '';
        row.push(code);
      });
      s3.push(row);
    });
    const ws3 = XLSX.utils.aoa_to_sheet(s3);
    XLSX.utils.book_append_sheet(wb, ws3, 'Asistencia');

    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const safeCourse = cleanStr(courseObj.name).replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeSubj = cleanStr(classObj.subjectName).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
    return {
      bytes: new Uint8Array(out),
      fileName: `Planilla_${safeCourse}_${safeSubj}_P${classObj.periodo}.xlsx`
    };
  }

  function triggerDownload(bytes, fileName, mimeType) {
    const blob = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
  }

  global.SEDEngine = {
    normName,
    cleanStr,
    parseExcelFile,
    buildSedExportXls,
    buildFullArchiveXlsx,
    triggerDownload
  };
})(window);
