// Pruebas de INTEGRACIÓN: los componentes de React + la lógica de cálculo + los datos reales, juntos.
// No abren un navegador: dibujan cada componente como HTML y revisan lo que mostraría la página.
// Se corren con: npm test   (o solo estas: npm run test:integracion)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { cargarComponente, aHtml, texto } from "../ayudas/cargar-componente.js";
import { calcular, aNumero, renovacionesDe, explicarEleccion, diagnosticarSinOpciones, nombreVenta, nombreDe } from "../../src/lib/calculo.js";

const leer = (ruta) => JSON.parse(readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8"));
const catalogo = leer("src/data/ventiladores.json");
const locales = leer("src/data/locales.json");
const nivelesRuido = leer("src/data/ruido.json");
const contaminantes = leer("src/data/contaminantes.json");
const escalaRuido = leer("src/data/escalaRuido.json");

let App, Formulario, Resultados;
before(async () => {
  App = (await cargarComponente("src/App.jsx")).default;
  Formulario = (await cargarComponente("src/components/Formulario.jsx")).default;
  Resultados = (await cargarComponente("src/components/Resultados.jsx")).default;
});

// Arma la entrada de cálculo igual que App.jsx, a partir de lo que escribe el vendedor (textos con coma decimal).
function entradaDesde(form) {
  const local = locales.find((l) => l.nombre === form.local);
  const factor = contaminantes.find((c) => c.id === form.contaminante).factor;
  const renovaciones = renovacionesDe(local, form.calor) * factor;
  const nivelRuidoMax = nivelesRuido.find((r) => r.id === form.ruido).maxNivel ?? Infinity;
  const entrada = {
    largo: aNumero(form.largo),
    ancho: aNumero(form.ancho),
    alto: aNumero(form.alto),
    renovaciones,
    linea: "todas",
    voltaje: "Cualquiera",
    funcion: "cualquiera",
    entradaAire: form.entradaAire === "si",
    nivelRuidoMax,
    preferirLinea: local.preferencia ?? null,
    personas: aNumero(form.personas),
    m3hPorPersona: local.rpp,
    m3hPorM2: local.rm2,
  };
  return { entrada, renovaciones, nivelRuidoMax };
}

const propsResultados = (extra) => ({ escalaRuido, funcion: "cualquiera", entradaAire: true, voltajeElegido: "Cualquiera", ...extra });

test("App al abrir: listas en «Seleccionar…», sin resultado y con la lista de lo que falta", async () => {
  const t = texto(await aHtml(h(App)));
  assert.ok((t.match(/Seleccionar…/g) ?? []).length >= 4, "deben verse 4 listas en «Seleccionar…»");
  assert.match(t, /Falta completar:/);
  for (const falta of ["Largo, ancho y altura", "Tipo de local", "Contaminantes", "Entrada de aire", "Personas en el local"]) {
    assert.ok(t.includes(falta), `debe decir que falta: ${falta}`);
  }
  assert.ok(!t.includes("Más apto"), "no debe haber recomendación sin datos");
  assert.match(t, /VEGGA/);
});

test("Formulario: sugiere la opción de personas según el tipo de local y oculta la cantidad hasta elegir", async () => {
  const form = { largo: "20", ancho: "12", alto: "6", altoMin: "", local: "Almacén / bodega", calor: "medio", renovacionesManual: "", contaminante: "", entradaAire: "", ruido: "", ruidoPersonalizado: "", personas: "", linea: "todas", voltaje: "Cualquiera", funcion: "cualquiera", cobertura: 100 };
  const props = { setForm: () => {}, locales, nivelesRuido, escalaRuido, contaminantes, factorContaminante: 1, renovaciones: 7, onLimpiar: () => {} };
  const t1 = texto(await aHtml(h(Formulario, { ...props, form })));
  assert.match(t1, /Sugerido para almacén \/ bodega: «Sí, trabajando»/);
  assert.ok(!t1.includes("Cantidad de personas"), "sin elegir personas no se pide la cantidad");

  const t2 = texto(await aHtml(h(Formulario, { ...props, form: { ...form, ruido: "moderado" } })));
  assert.match(t2, /Cantidad de personas/);

  const t3 = texto(await aHtml(h(Formulario, { ...props, form: { ...form, largo: "abc" } })));
  assert.match(t3, /Escriba un número mayor que 0 en largo/);
});

test("Flujo completo: bodega 20 × 12 × 6 m con 15 personas → resultado con nombre comercial, foto, ficha y explicación", async () => {
  const form = { largo: "20", ancho: "12", alto: "6", local: "Almacén / bodega", calor: "medio", contaminante: "ninguno", entradaAire: "si", ruido: "moderado", personas: "15" };
  const { entrada, renovaciones, nivelRuidoMax } = entradaDesde(form);
  const resultado = calcular(entrada, catalogo);
  assert.ok(resultado.opciones.length > 0);
  assert.ok(resultado.caudalPersonas > 0, "las personas suman aire");

  const mejor = resultado.opciones[0];
  const html = await aHtml(h(Resultados, propsResultados({ resultado, renovaciones, nivelRuidoMax })));
  const t = texto(html);
  assert.match(t, /Más apto/);
  assert.ok(t.includes(`${nombreVenta(mejor)} × ${mejor.unidades}`), "título con el nombre comercial");
  assert.ok(t.includes(`Modelo ${nombreDe(mejor)}`), "código del modelo debajo del nombre");
  assert.ok(html.includes(`img/ventiladores/${mejor.foto}.webp`), "foto del modelo");
  assert.ok(html.includes(`img/ventiladores/${mejor.foto}-ficha.webp`), "enlace a la ficha técnica");
  assert.match(t, /¿Por qué este modelo\?/);
  for (const linea of explicarEleccion({ resultado, opcion: mejor, renovaciones, nivelRuidoMax })) {
    assert.ok(texto(linea) && t.includes(texto(linea).slice(0, 40)), `falta en la explicación: ${linea}`);
  }
  assert.ok(mejor.nivelRuido <= 10, "con personas trabajando no recomienda modelos de más de nivel 10");
});

test("Tabla de otras opciones: muestra 6 y ofrece «Ver todas»", async () => {
  const { entrada, renovaciones } = entradaDesde({ largo: "5", ancho: "3", alto: "30", local: "Almacén / bodega", calor: "medio", contaminante: "ninguno", entradaAire: "si", ruido: "libre", personas: "" });
  const resultado = calcular(entrada, catalogo);
  const t = texto(await aHtml(h(Resultados, propsResultados({ resultado, renovaciones, nivelRuidoMax: Infinity }))));
  const filas = (t.match(/›|Más apto/g) ?? []).length;
  assert.ok(filas >= 1);
  assert.match(t, new RegExp(`Ver todas las opciones \\(${resultado.opciones.length - 1}\\)`));
});

test("Sin opciones: mensaje «No se puede calcular por» con la causa y qué recomendaría", async () => {
  const entrada = { largo: 30, ancho: 10, alto: 10, renovaciones: 30, linea: "todas", nivelRuidoMax: 10, voltaje: "220V" };
  const resultado = calcular(entrada, catalogo);
  assert.equal(resultado.opciones.length, 0);
  const sugerencias = diagnosticarSinOpciones(entrada, catalogo);
  const t = texto(await aHtml(h(Resultados, propsResultados({ resultado, renovaciones: 30, nivelRuidoMax: 10, voltajeElegido: "220V", sugerencias }))));
  assert.match(t, /No se puede calcular por: el nivel de ruido es muy bajo y no cumple las condiciones/);
  assert.match(t, /Modifique el nivel de ruido o la conexión eléctrica/);
  assert.match(t, /Si modifica el nivel de ruido: .+ × \d+/);
});

test("Aviso de 220 V cuando la conexión está en «Cualquiera» y el modelo es axial grande", async () => {
  const resultado = calcular({ largo: 60, ancho: 30, alto: 8, renovaciones: 15, linea: "todas" }, catalogo);
  assert.equal(resultado.opciones[0].voltaje, 220);
  const t = texto(await aHtml(h(Resultados, propsResultados({ resultado, renovaciones: 15, nivelRuidoMax: Infinity }))));
  assert.match(t, /Este modelo funciona a 220 V/);
});

test("Resultado vacío: lista solo lo que falta", async () => {
  const t = texto(await aHtml(h(Resultados, propsResultados({ resultado: null, renovaciones: NaN, nivelRuidoMax: Infinity, faltan: ["Tipo de local"] }))));
  assert.match(t, /Falta completar: Tipo de local/);
});
