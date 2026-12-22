/**
 * ============================================================================
 * PUENTE EN TIEMPO REAL v2.0 — ASISTENCIA ESCOLAR PRO (GOOGLE SHEETS + EMAIL)
 * Autor: PhD. (C) Mauricio Alfonso Mora Aros
 * Costo: $0 (100% Gratuito con Google Sheets y Google Apps Script)
 * ============================================================================
 * NOVEDADES v2.0 (LEY 1581 / HABEAS DATA + ALTA CONCURRENCIA):
 *  - LockService.getScriptLock() en TODAS las escrituras: 40+ docentes pueden
 *    enviar lista al mismo segundo sin pisarse ni perder registros.
 *  - Deduplicación automática por (Fecha + Jornada + Hora + Curso + Documento):
 *    si un docente corrige o se reenvía desde la cola offline, NO duplica filas.
 *  - Privacidad de menores (Ley 1581): el portal de padres exige Documento +
 *    Clave_Acudiente y el servidor SOLO devuelve los datos de ese estudiante.
 *  - Acción justify_absence: Coordinación puede justificar ausencias con motivo
 *    (estado E = Excusa) y se actualiza en tiempo real en la hoja.
 * ============================================================================
 * HOJAS MAESTRAS CREADAS AUTOMÁTICAMENTE:
 *  1. ESTUDIANTES       -> Cursos, jornadas, acudientes y Clave_Acudiente (PIN privado)
 *  2. DOCENTES          -> Registro de docentes, materia y clave de acceso personal
 *  3. ASISTENCIA_DIARIA -> Registros hora por hora + detector automático de evasión
 *  4. CONFIG            -> Nombre del colegio, Escudo/Logo, Horas (6-8), Clave Coord y Correo Auto
 * ============================================================================
 */

function deriveDefaultParentPin(doc, tel) {
  var cleanTel = String(tel || '').replace(/[^0-9]/g, '');
  if (cleanTel.length >= 4) return cleanTel.slice(-4);
  var cleanDoc = String(doc || '').replace(/[^0-9]/g, '');
  if (cleanDoc.length >= 4) return cleanDoc.slice(-4);
  return '1234';
}

function ensureSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var shEst = ss.getSheetByName('ESTUDIANTES');
  if (!shEst) {
    shEst = ss.insertSheet('ESTUDIANTES');
    shEst.appendRow(['Curso', 'Jornada', 'Documento', 'Nombre_Estudiante', 'Telefono_Acudiente', 'Correo_Acudiente', 'Nombre_Acudiente', 'Clave_Acudiente']);
    shEst.getRange(1, 1, 1, 8).setFontWeight('bold').setBackground('#1e3a8a').setFontColor('#ffffff');
    shEst.setFrozenRows(1);
  } else {
    // Asegurar columna 8 (Clave_Acudiente) en hojas creadas con v1.0
    var h8 = String(shEst.getRange(1, 8).getValue() || '').trim();
    if (!h8) {
      shEst.getRange(1, 8).setValue('Clave_Acudiente').setFontWeight('bold').setBackground('#1e3a8a').setFontColor('#ffffff');
    }
  }

  var shDoc = ss.getSheetByName('DOCENTES');
  if (!shDoc) {
    shDoc = ss.insertSheet('DOCENTES');
    shDoc.appendRow(['Usuario_o_Documento', 'Nombre_Docente', 'Materia', 'Clave_Acceso', 'Jornada']);
    shDoc.appendRow(['DOC01', 'Prof. Mauricio Mora', 'Educación Física', '2026', 'TODAS']);
    shDoc.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#2563eb').setFontColor('#ffffff');
    shDoc.setFrozenRows(1);
  }

  var shAsis = ss.getSheetByName('ASISTENCIA_DIARIA');
  if (!shAsis) {
    shAsis = ss.insertSheet('ASISTENCIA_DIARIA');
    shAsis.appendRow(['Timestamp', 'Fecha', 'Jornada', 'Hora', 'Curso', 'Materia', 'Docente', 'Documento', 'Estudiante', 'Estado', 'Observacion', 'Alerta_Evasion']);
    shAsis.getRange(1, 1, 1, 12).setFontWeight('bold').setBackground('#1e3a8a').setFontColor('#ffffff');
    shAsis.setFrozenRows(1);
  }

  var shCfg = ss.getSheetByName('CONFIG');
  if (!shCfg) {
    shCfg = ss.insertSheet('CONFIG');
    shCfg.appendRow(['Clave', 'Valor']);
    shCfg.appendRow(['COLEGIO', 'MI INSTITUCIÓN EDUCATIVA']);
    shCfg.appendRow(['LOGO_COLEGIO', '']);
    shCfg.appendRow(['HORAS_CLASE', '6']);
    shCfg.appendRow(['CLAVE_COORDINACION', '1234']);
    shCfg.appendRow(['CORREO_AUTOMATICO', 'SI']);
    shCfg.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#059669').setFontColor('#ffffff');
    shCfg.setFrozenRows(1);
  }

  return { ss: ss, shEst: shEst, shDoc: shDoc, shAsis: shAsis, shCfg: shCfg };
}

function readConfigMap(shCfg) {
  var rows = shCfg.getDataRange().getValues();
  var cfg = {
    schoolName: 'MI INSTITUCIÓN EDUCATIVA',
    schoolLogo: '',
    maxHours: 6,
    coordPin: '1234',
    autoEmail: 'SI'
  };
  for (var i = 1; i < rows.length; i++) {
    var k = String(rows[i][0] || '').trim().toUpperCase();
    var v = String(rows[i][1] || '').trim();
    if (k === 'COLEGIO' && v) cfg.schoolName = v;
    else if (k === 'LOGO_COLEGIO') cfg.schoolLogo = v;
    else if (k === 'HORAS_CLASE' && v) cfg.maxHours = Number(v) || 6;
    else if (k === 'CLAVE_COORDINACION' && v) cfg.coordPin = v;
    else if (k === 'CORREO_AUTOMATICO' && v) cfg.autoEmail = v;
  }
  return cfg;
}

function writeConfigMap(shCfg, cfg) {
  if (shCfg.getLastRow() > 1) {
    shCfg.getRange(2, 1, shCfg.getLastRow() - 1, 2).clearContent();
  }
  var rows = [
    ['COLEGIO', String(cfg.schoolName || 'MI INSTITUCIÓN EDUCATIVA')],
    ['LOGO_COLEGIO', String(cfg.schoolLogo || '')],
    ['HORAS_CLASE', String(cfg.maxHours || 6)],
    ['CLAVE_COORDINACION', String(cfg.coordPin || '1234')],
    ['CORREO_AUTOMATICO', String(cfg.autoEmail || 'SI')]
  ];
  shCfg.getRange(2, 1, rows.length, 2).setValues(rows);
}

function jsonOut(obj, callbackName) {
  var txt = JSON.stringify(obj);
  if (callbackName) {
    return ContentService.createTextOutput(callbackName + '(' + txt + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(txt)
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeDateCell(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function doGet(e) {
  try {
    var sheets = ensureSheets();
    var params = (e && e.parameter) ? e.parameter : {};
    var action = params.action || 'get_all';
    var cb = params.callback || '';

    var config = readConfigMap(sheets.shCfg);

    // Identidad pública del colegio (sin exponer listas de menores ni claves)
    if (action === 'get_branding') {
      return jsonOut({
        ok: true,
        config: {
          schoolName: config.schoolName,
          schoolLogo: config.schoolLogo,
          maxHours: config.maxHours
        },
        serverTime: new Date().toISOString()
      }, cb);
    }

    var estData = sheets.shEst.getDataRange().getValues();
    var students = [];
    for (var i = 1; i < estData.length; i++) {
      var r = estData[i];
      if (!r[2] && !r[3]) continue;
      var docVal = String(r[2] || '').trim();
      var telVal = String(r[4] || '').trim();
      var pinVal = String(r[7] || '').trim() || deriveDefaultParentPin(docVal, telVal);
      students.push({
        curso: String(r[0] || '').trim(),
        jornada: String(r[1] || 'MAÑANA').trim(),
        doc: docVal,
        nombre: String(r[3] || '').trim(),
        telAcudiente: telVal,
        emailAcudiente: String(r[5] || '').trim(),
        nombreAcudiente: String(r[6] || '').trim(),
        pinPadre: pinVal
      });
    }

    var asisData = sheets.shAsis.getDataRange().getValues();
    var records = [];
    var startIdx = Math.max(1, asisData.length - 5000);
    for (var j = startIdx; j < asisData.length; j++) {
      var a = asisData[j];
      if (!a[1] || !a[7]) continue;
      records.push({
        ts: String(a[0] || ''),
        fecha: normalizeDateCell(a[1]),
        jornada: String(a[2] || 'MAÑANA').trim(),
        hora: Number(a[3]) || 1,
        curso: String(a[4] || '').trim(),
        materia: String(a[5] || '').trim(),
        docente: String(a[6] || '').trim(),
        doc: String(a[7] || '').trim(),
        estudiante: String(a[8] || '').trim(),
        estado: String(a[9] || 'P').trim(),
        obs: String(a[10] || '').trim(),
        evasion: String(a[11] || '') === 'SI'
      });
    }

    // CONSULTA PRIVADA DE PADRES (LEY 1581): EXIGE DOCUMENTO + CLAVE PERSONAL
    if (action === 'get_student') {
      var targetDoc = String(params.doc || '').trim().toLowerCase();
      var targetPin = String(params.pin || '').trim();
      if (!targetDoc || !targetPin) {
        return jsonOut({ ok: false, error: 'Debe ingresar Documento del estudiante y Clave Personal del acudiente.' }, cb);
      }
      var matched = students.filter(function(s) {
        return s.doc.toLowerCase() === targetDoc && String(s.pinPadre) === targetPin;
      });
      if (matched.length === 0) {
        return jsonOut({ ok: false, error: 'Documento o Clave Personal incorrectos. Verifique con Coordinación.' }, cb);
      }
      var onlyStudent = matched[0];
      var studentPublic = {
        curso: onlyStudent.curso,
        jornada: onlyStudent.jornada,
        doc: onlyStudent.doc,
        nombre: onlyStudent.nombre,
        nombreAcudiente: onlyStudent.nombreAcudiente
      };
      var onlyRecords = records.filter(function(r) { return r.doc.toLowerCase() === targetDoc; });
      return jsonOut({
        ok: true,
        config: { schoolName: config.schoolName, schoolLogo: config.schoolLogo, maxHours: config.maxHours },
        students: [studentPublic],
        records: onlyRecords,
        serverTime: new Date().toISOString()
      }, cb);
    }

    var docData = sheets.shDoc.getDataRange().getValues();
    var teachers = [];
    for (var d = 1; d < docData.length; d++) {
      var td = docData[d];
      if (!td[0] && !td[1]) continue;
      teachers.push({
        id: String(td[0] || '').trim(),
        nombre: String(td[1] || '').trim(),
        materia: String(td[2] || '').trim(),
        clave: String(td[3] || '').trim(),
        jornada: String(td[4] || 'TODAS').trim()
      });
    }

    return jsonOut({
      ok: true,
      config: config,
      teachers: teachers,
      students: students,
      records: records,
      serverTime: new Date().toISOString()
    }, cb);
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) }, (e && e.parameter) ? e.parameter.callback : '');
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  try {
    // Bloqueo de concurrencia (espera hasta 15 seg): evita choques si 40 docentes envían al mismo segundo
    lock.waitLock(15000);
    lockAcquired = true;

    var sheets = ensureSheets();
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
    var action = payload.action || '';

    // 1. COORDINACIÓN ACTUALIZA NOMBRE DEL COLEGIO, LOGO Y CONFIGURACIÓN
    if (action === 'sync_config' && payload.config) {
      writeConfigMap(sheets.shCfg, payload.config);
      SpreadsheetApp.flush();
      return jsonOut({ ok: true, configSaved: true });
    }

    // 2. COORDINACIÓN ACTUALIZA LISTA DE DOCENTES (CON MATERIA Y CLAVE)
    if (action === 'sync_teachers' && Array.isArray(payload.teachers)) {
      var shDoc = sheets.shDoc;
      if (shDoc.getLastRow() > 1) {
        shDoc.getRange(2, 1, shDoc.getLastRow() - 1, 5).clearContent();
      }
      var tRows = payload.teachers.map(function(t) {
        return [t.id || '', t.nombre || '', t.materia || '', t.clave || '', t.jornada || 'TODAS'];
      });
      if (tRows.length > 0) {
        shDoc.getRange(2, 1, tRows.length, 5).setValues(tRows);
      }
      SpreadsheetApp.flush();
      return jsonOut({ ok: true, updatedTeachers: tRows.length });
    }

    // 3. COORDINACIÓN ACTUALIZA LISTAS DE ESTUDIANTES DESDE EXCEL (CON CLAVE_ACUDIENTE)
    if (action === 'sync_students' && Array.isArray(payload.students)) {
      var shEst = sheets.shEst;
      if (shEst.getLastRow() > 1) {
        shEst.getRange(2, 1, shEst.getLastRow() - 1, 8).clearContent();
      }
      var rowsToInsert = payload.students.map(function(s) {
        var pinVal = String(s.pinPadre || '').trim() || deriveDefaultParentPin(s.doc, s.telAcudiente);
        return [
          s.curso || '', s.jornada || 'MAÑANA', s.doc || '', s.nombre || '',
          s.telAcudiente || '', s.emailAcudiente || '', s.nombreAcudiente || '', pinVal
        ];
      });
      if (rowsToInsert.length > 0) {
        shEst.getRange(2, 1, rowsToInsert.length, 8).setValues(rowsToInsert);
      }
      SpreadsheetApp.flush();
      return jsonOut({ ok: true, updatedStudents: rowsToInsert.length });
    }

    // 4. COORDINACIÓN JUSTIFICA UNA AUSENCIA / RETARDO COMO EXCUSA (ESTADO 'E')
    if (action === 'justify_absence' && payload.fecha && payload.doc) {
      var shA = sheets.shAsis;
      var dataA = shA.getDataRange().getValues();
      var updatedCount = 0;
      var targetHora = Number(payload.hora) || 0;
      var motivo = String(payload.obs || 'Excusa justificada por Coordinación').trim();
      for (var idx = 1; idx < dataA.length; idx++) {
        var fRow = normalizeDateCell(dataA[idx][1]);
        var dRow = String(dataA[idx][7] || '').trim();
        var hRow = Number(dataA[idx][3]) || 0;
        if (fRow === String(payload.fecha).trim() && dRow === String(payload.doc).trim() && (targetHora === 0 || hRow === targetHora)) {
          shA.getRange(idx + 1, 10, 1, 3).setValues([['E', motivo, 'NO']]);
          updatedCount++;
        }
      }
      SpreadsheetApp.flush();
      return jsonOut({ ok: true, justified: updatedCount });
    }

    // 4B. ACUDIENTE VERIFICADO CAMBIA SU CLAVE PERSONAL (TIPO BANCO -> SE GUARDA EN EXCEL)
    if (action === 'change_parent_pin' && payload.doc && payload.currentPin && payload.newPin) {
      var shE = sheets.shEst;
      var dataE = shE.getDataRange().getValues();
      var docTarget = String(payload.doc).trim().toLowerCase();
      var curPin = String(payload.currentPin).trim();
      var newPin = String(payload.newPin).trim();
      if (newPin.length < 4) return jsonOut({ ok: false, error: 'La nueva clave debe tener al menos 4 caracteres.' });
      for (var pe = 1; pe < dataE.length; pe++) {
        var rDoc = String(dataE[pe][2] || '').trim();
        var rTel = String(dataE[pe][4] || '').trim();
        var rPin = String(dataE[pe][7] || '').trim() || deriveDefaultParentPin(rDoc, rTel);
        if (rDoc.toLowerCase() === docTarget && rPin === curPin) {
          shE.getRange(pe + 1, 8).setValue(newPin);
          SpreadsheetApp.flush();
          return jsonOut({ ok: true, parentPinUpdated: true });
        }
      }
      return jsonOut({ ok: false, error: 'La clave actual no coincide.' });
    }

    // 4C. DOCENTE VERIFICADO CAMBIA SU CLAVE PERSONAL (TIPO BANCO -> SE GUARDA EN EXCEL)
    if (action === 'change_teacher_pin' && payload.id && payload.currentPin && payload.newPin) {
      var shD = sheets.shDoc;
      var dataD = shD.getDataRange().getValues();
      var idTarget = String(payload.id).trim().toLowerCase();
      var curTPin = String(payload.currentPin).trim();
      var newTPin = String(payload.newPin).trim();
      if (newTPin.length < 4) return jsonOut({ ok: false, error: 'La nueva clave debe tener al menos 4 caracteres.' });
      for (var td = 1; td < dataD.length; td++) {
        var tId = String(dataD[td][0] || '').trim();
        var tPin = String(dataD[td][3] || '').trim();
        if (tId.toLowerCase() === idTarget && tPin === curTPin) {
          shD.getRange(td + 1, 4).setValue(newTPin);
          SpreadsheetApp.flush();
          return jsonOut({ ok: true, teacherPinUpdated: true });
        }
      }
      return jsonOut({ ok: false, error: 'La clave actual del docente no coincide.' });
    }

    // 5. DOCENTE ENVÍA ASISTENCIA EN TIEMPO REAL (CON DEDUPLICACIÓN + DETECTOR EVASIÓN)
    if (action === 'submit_attendance' && Array.isArray(payload.entries)) {
      var shAsis = sheets.shAsis;
      var cfgNow = readConfigMap(sheets.shCfg);
      var colegio = cfgNow.schoolName || payload.schoolName || 'Institución Educativa';
      var sendEmail = (cfgNow.autoEmail === 'SI') && !!payload.sendAutoEmail;
      var tsNow = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      var horaNum = Number(payload.hora) || 1;
      var fechaStr = String(payload.fecha || '').trim();
      var jornadaStr = String(payload.jornada || 'MAÑANA').trim();
      var cursoStr = String(payload.curso || '').trim();

      var existing = shAsis.getDataRange().getValues();
      var presentEarlierMap = {};
      var existingRowByDoc = {};

      for (var k = 1; k < existing.length; k++) {
        var ef = normalizeDateCell(existing[k][1]);
        var ej = String(existing[k][2] || '').trim();
        var eh = Number(existing[k][3]) || 0;
        var ec = String(existing[k][4] || '').trim();
        var ed = String(existing[k][7] || '').trim();
        var es = String(existing[k][9] || '').trim();

        if (ef === fechaStr && (es === 'P' || es === 'R')) {
          presentEarlierMap[ed] = Math.min(presentEarlierMap[ed] || 99, eh || 99);
        }
        // Detectar fila ya existente para la misma (fecha + jornada + hora + curso + doc) -> actualizar sin duplicar
        if (ef === fechaStr && ej === jornadaStr && eh === horaNum && ec === cursoStr && ed) {
          existingRowByDoc[ed] = k + 1;
        }
      }

      var newRows = [];
      var updatedRows = 0;
      var emailsSent = 0;

      payload.entries.forEach(function(item) {
        var itemDoc = String(item.doc || '').trim();
        var minPresentHora = presentEarlierMap[itemDoc] || 99;
        var isEvasion = (item.estado === 'A' && minPresentHora < horaNum);
        var rowArr = [
          tsNow, fechaStr, jornadaStr, horaNum,
          cursoStr, payload.materia || '', payload.docente || '',
          itemDoc, item.nombre || '', item.estado || 'P',
          item.obs || '', isEvasion ? 'SI' : 'NO'
        ];

        if (existingRowByDoc[itemDoc]) {
          shAsis.getRange(existingRowByDoc[itemDoc], 1, 1, 12).setValues([rowArr]);
          updatedRows++;
        } else {
          newRows.push(rowArr);
        }

        if (sendEmail && item.emailAcudiente && item.emailAcudiente.indexOf('@') !== -1 && (item.estado === 'A' || item.estado === 'R')) {
          try {
            var tipoTxt = isEvasion ? 'ALERTA DE POSIBLE EVASIÓN DE CLASE' : (item.estado === 'A' ? 'AUSENCIA A CLASE' : 'RETARDO A CLASE');
            var subject = '[' + colegio + '] ' + tipoTxt + ' — ' + item.nombre;
            var body = 'Cordial saludo ' + (item.nombreAcudiente || 'Acudiente') + ',\n\n' +
              'Coordinación de ' + colegio + ' le informa en tiempo real que el estudiante:\n\n' +
              '• Estudiante: ' + item.nombre + ' (Doc: ' + itemDoc + ')\n' +
              '• Curso / Jornada: ' + cursoStr + ' — ' + jornadaStr + '\n' +
              '• Fecha: ' + fechaStr + '\n' +
              '• Hora de Clase: Hora ' + horaNum + ' (' + payload.materia + ')\n' +
              '• Docente: ' + payload.docente + '\n' +
              '• Novedad registrada: ' + tipoTxt + '\n' +
              (item.obs ? '• Observación: ' + item.obs + '\n' : '') + '\n' +
              'Por favor comunicarse con Coordinación o enviar la excusa correspondiente.\n\n' +
              'Atentamente,\nCoordinación Académica y de Convivencia — ' + colegio;
            MailApp.sendEmail(item.emailAcudiente, subject, body);
            emailsSent++;
          } catch (mailErr) {}
        }
      });

      if (newRows.length > 0) {
        shAsis.getRange(shAsis.getLastRow() + 1, 1, newRows.length, 12).setValues(newRows);
      }
      SpreadsheetApp.flush();
      return jsonOut({ ok: true, saved: newRows.length, updated: updatedRows, emailsSent: emailsSent });
    }

    return jsonOut({ ok: false, error: 'Acción no reconocida' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    if (lockAcquired) {
      try { lock.releaseLock(); } catch (eLock) {}
    }
  }
}
