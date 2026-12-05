/*
 * Pruebas de src/config.js: de dónde salen los scripts maestros de la base.
 *  - Desde 2026-12-05 los maestros están versionados en bd/ (antes vivían solo en
 *    ~/recursos_temporales y un instalador viejo se coló sin PKG_USUARIOS).
 * Uso: npm test.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { leerConfig, RAIZ } from '../../src/config.js';

test('sin RUTA_SCRIPTS_BD los scripts maestros se leen de bd/ del repo', () => {
  const antes = process.env.RUTA_SCRIPTS_BD;
  process.env.RUTA_SCRIPTS_BD = '';
  try {
    assert.equal(leerConfig().rutaScriptsBd, join(RAIZ, 'bd'));
  } finally {
    if (antes === undefined) delete process.env.RUTA_SCRIPTS_BD; else process.env.RUTA_SCRIPTS_BD = antes;
  }
});

test('bd/ trae los maestros, el LEEME y el generador del instalador', () => {
  for (const f of ['CANDYLINE_script_completo.sql', 'CANDYLINE_datos_iniciales.sql', 'CANDYLINE_LEEME.md', 'generar-instalacion.sh']) {
    assert.ok(existsSync(join(RAIZ, 'bd', f)), `falta bd/${f}`);
  }
});
