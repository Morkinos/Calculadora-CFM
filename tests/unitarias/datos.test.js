// Pruebas unitarias de los DATOS (src/data/*.json y las imágenes de public/).
// Detectan errores al editar el catálogo a mano: un campo vacío, un nivel fuera de escala,
// una foto con nombre equivocado, un tipo de local sin rangos, etc.
// Se corren con: npm test   (o solo estas: npm run test:unitarias)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const leer = (ruta) => JSON.parse(readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8"));
const existe = (ruta) => existsSync(new URL(`../../${ruta}`, import.meta.url));

const catalogo = leer("src/data/ventiladores.json");
const locales = leer("src/data/locales.json");
const ruido = leer("src/data/ruido.json");
const contaminantes = leer("src/data/contaminantes.json");
const escala = leer("src/data/escalaRuido.json");

test("catálogo: 20 modelos con nombre único", () => {
  assert.equal(catalogo.length, 20);
  const nombres = catalogo.map((f) => f.modelo);
  assert.equal(new Set(nombres).size, nombres.length, "hay modelos repetidos");
});

test("catálogo: cada modelo tiene línea, voltaje, potencia y caudal válidos", () => {
  for (const f of catalogo) {
    assert.ok(["industrial", "domestica"].includes(f.linea), `${f.modelo}: línea "${f.linea}"`);
    assert.ok([110, 120, 220].includes(f.voltaje), `${f.modelo}: voltaje ${f.voltaje}`);
    assert.ok(f.potenciaW > 0, `${f.modelo}: potencia ${f.potenciaW}`);
    assert.ok(f.cfm > 0 || f.m3min > 0, `${f.modelo}: sin caudal (cfm o m3min)`);
  }
});

test("catálogo: nivel de ruido entero entre 1 y 15 en todos los modelos", () => {
  for (const f of catalogo) {
    assert.ok(Number.isInteger(f.nivelRuido) && f.nivelRuido >= 1 && f.nivelRuido <= 15, `${f.modelo}: nivel ${f.nivelRuido}`);
  }
});

test("catálogo: los axiales grandes suenan más que los AIP (criterio de campo)", () => {
  const nivel = (m) => catalogo.find((f) => f.modelo === m).nivelRuido;
  assert.ok(nivel("AXIAL 9,5") > nivel("FAD60-4 (AIP60)"));
  assert.ok(nivel("AXIAL 12,5") > nivel("AXIAL 9,5"));
});

test("catálogo: solo los axiales inyectan y extraen; todos los modelos inyectan", () => {
  for (const f of catalogo) {
    assert.equal(f.inyeccion, true, `${f.modelo} debería inyectar`);
    if (f.extraccion) assert.equal(f.axial, true, `${f.modelo} extrae pero no está marcado como axial`);
  }
});

test("catálogo: cada modelo tiene nombre comercial, código y de 1 a 4 características", () => {
  for (const f of catalogo) {
    assert.ok(f.nombreComercial?.trim(), `${f.modelo}: falta nombreComercial`);
    assert.ok(/^\d+$/.test(f.codigo ?? ""), `${f.modelo}: código "${f.codigo}"`);
    assert.ok(Array.isArray(f.destacados) && f.destacados.length >= 1 && f.destacados.length <= 4, `${f.modelo}: destacados`);
  }
});

test("catálogo: cada foto y ficha existe en public/img/ventiladores", () => {
  for (const f of catalogo) {
    assert.ok(f.foto, `${f.modelo}: falta el campo foto`);
    assert.ok(existe(`public/img/ventiladores/${f.foto}.webp`), `${f.modelo}: no existe ${f.foto}.webp`);
    assert.ok(existe(`public/img/ventiladores/${f.foto}-ficha.webp`), `${f.modelo}: no existe ${f.foto}-ficha.webp`);
  }
});

test("catálogo: los domésticos traen tipo, control y cobertura en m²", () => {
  for (const f of catalogo.filter((x) => x.linea === "domestica")) {
    assert.ok(f.tipo, `${f.modelo}: falta tipo`);
    assert.ok(f.control, `${f.modelo}: falta control`);
    assert.ok(f.coberturaM2 > 0, `${f.modelo}: falta coberturaM2`);
  }
});

test("catálogo: los de techo son UR-623 y VO-16", () => {
  const techo = catalogo.filter((f) => f.techo).map((f) => f.modelo).sort();
  assert.deepEqual(techo, ["UR-623", "VO-16"]);
});

test("tipos de local: rangos de renovaciones, aire por persona y sugerencia de personas válidos", () => {
  const idsRuido = ruido.map((r) => r.id);
  assert.ok(locales.length >= 9);
  for (const l of locales) {
    assert.ok(l.min > 0 && l.max >= l.min, `${l.nombre}: rango ${l.min}-${l.max}`);
    if (l.media != null) assert.ok(l.media >= l.min && l.media <= l.max, `${l.nombre}: media fuera del rango`);
    assert.ok(l.rpp > 0 && l.rm2 > 0, `${l.nombre}: aire por persona o por m²`);
    assert.ok(idsRuido.includes(l.personas), `${l.nombre}: personas "${l.personas}"`);
  }
});

test("personas: las 4 opciones y sus límites de ruido", () => {
  const por = Object.fromEntries(ruido.map((r) => [r.id, r]));
  assert.deepEqual(Object.keys(por).sort(), ["bajo", "libre", "moderado", "personalizado"]);
  assert.equal(por.moderado.maxNivel, 10);
  assert.equal(por.bajo.maxNivel, 8);
  assert.equal(por.libre.maxNivel, null);
  for (const r of ruido) assert.ok(!/\(/.test(r.etiqueta), `"${r.etiqueta}" no debe llevar paréntesis`);
});

test("contaminantes: 'ninguno' con factor 1 y factores crecientes", () => {
  assert.equal(contaminantes[0].id, "ninguno");
  assert.equal(contaminantes[0].factor, 1);
  for (let i = 1; i < contaminantes.length; i++) assert.ok(contaminantes[i].factor > contaminantes[i - 1].factor);
});

test("escala de ruido: 15 niveles consecutivos con nombre", () => {
  assert.equal(escala.length, 15);
  escala.forEach((e, i) => {
    assert.equal(e.nivel, i + 1);
    assert.ok(e.nombre);
  });
});

test("catálogo: cada modelo indica su tipo de instalación (pared, piso o techo)", () => {
  for (const f of catalogo) {
    assert.ok(Array.isArray(f.montaje) && f.montaje.length >= 1, `${f.modelo}: falta montaje`);
    for (const m of f.montaje) assert.ok(["pared", "piso", "techo"].includes(m), `${f.modelo}: montaje "${m}"`);
    if (f.techo) assert.ok(f.montaje.includes("techo"), `${f.modelo}: es de techo pero su montaje no lo dice`);
  }
});

test("cobertura: domésticos según la ficha e industriales estimados con la misma fórmula (flujo en m³/min × 0,4)", () => {
  for (const f of catalogo) {
    const formula = (f.cfm / 35.3147) * 0.4;
    assert.ok(f.coberturaM2 > 0, `${f.modelo}: falta coberturaM2`);
    if (f.linea === "industrial") {
      assert.equal(f.coberturaEstimada, true, `${f.modelo}: debe marcarse como estimada`);
      assert.equal(f.coberturaM2, Math.round(formula), `${f.modelo}: no coincide con la fórmula`);
    } else {
      assert.ok(Math.abs(f.coberturaM2 - formula) <= 1.5, `${f.modelo}: la ficha (${f.coberturaM2}) se aleja de la fórmula (${formula.toFixed(1)})`);
    }
  }
});

test("alcance: los 4 axiales traen alcance y separación (estimados) y nadie más", () => {
  const con = catalogo.filter((f) => f.alcanceM != null);
  assert.deepEqual(con.map((f) => f.modelo).sort(), ["AXIAL 12,5", "AXIAL 9,5", "FAD50-4 (AIP50)", "FAD60-4 (AIP60)"]);
  for (const f of con) {
    assert.ok(f.axial && f.alcanceEstimado, f.modelo);
    assert.ok(f.alcanceM > f.separacionM && f.separacionM > 0, `${f.modelo}: alcance ${f.alcanceM}, separación ${f.separacionM}`);
  }
});

test("uso: cada modelo y cada tipo de local indican su uso (hogar, comercial o industrial)", () => {
  const usos = ["hogar", "comercial", "industrial"];
  for (const f of catalogo) {
    assert.ok(Array.isArray(f.uso) && f.uso.length > 0 && f.uso.every((u) => usos.includes(u)), `${f.modelo}: uso ${f.uso}`);
  }
  for (const l of locales) assert.ok(usos.includes(l.uso), `${l.nombre}: uso ${l.uso}`);
  const solo = (u) => catalogo.filter((f) => f.uso.length === 1 && f.uso[0] === u).map((f) => f.modelo).sort();
  assert.deepEqual(solo("hogar"), ["FS-40", "FS-45", "TF-40"]);
  assert.deepEqual(solo("industrial"), ["AXIAL 12,5", "AXIAL 9,5"]);
  assert.ok(locales.some((l) => l.uso === "hogar"), "debe existir un tipo de local de hogar");
});

test("preferencia doméstica solo en Habitación / casa, Oficina y Aula", () => {
  const con = locales.filter((l) => l.preferencia === "domestica").map((l) => l.nombre).sort();
  assert.deepEqual(con, ["Aula", "Habitación / casa", "Oficina"]);
});
