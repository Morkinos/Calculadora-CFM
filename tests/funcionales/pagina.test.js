// Pruebas FUNCIONALES (de punta a punta): abren la página compilada (carpeta dist/) en un navegador Chrome
// automático y la usan como lo haría un vendedor: escribe medidas, elige opciones, toca botones y revisa el resultado.
//
// Se corren con: npm run test:funcionales   (compila la página y luego prueba)
// Requisito, una sola vez en la computadora:
//   npm install --save-dev playwright
//   npx playwright install chromium
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const carpeta = process.env.DIST ?? fileURLToPath(new URL("../../dist/", import.meta.url));
const tipos = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".txt": "text/plain" };

let servidor, url, navegador, chromium, motivoSalto;

before(async () => {
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    motivoSalto = "Falta Playwright. Instálelo una vez con: npm install --save-dev playwright  y  npx playwright install chromium";
    return;
  }
  if (!existsSync(join(carpeta, "index.html"))) {
    motivoSalto = "No existe dist/index.html. Corra primero: npm run build";
    return;
  }
  // Servidor web mínimo para la carpeta dist/ (no hace falta instalar nada más).
  servidor = createServer(async (req, res) => {
    const ruta = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
    let archivo = join(carpeta, ruta || "index.html");
    try {
      if ((await stat(archivo)).isDirectory()) archivo = join(archivo, "index.html");
      res.writeHead(200, { "Content-Type": tipos[extname(archivo)] ?? "application/octet-stream" });
      res.end(await readFile(archivo));
    } catch {
      res.writeHead(404).end("No encontrado");
    }
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${servidor.address().port}/`;
  navegador = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
});

after(async () => {
  await navegador?.close();
  servidor?.close();
});

// Abre la página en un tamaño de pantalla y junta los errores de JavaScript que ocurran.
async function abrir(t, { ancho = 1440, alto = 900 } = {}) {
  if (motivoSalto) {
    t.skip(motivoSalto);
    return null;
  }
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto } });
  await contexto.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url });
  const pagina = await contexto.newPage();
  pagina.errores = [];
  pagina.on("pageerror", (e) => pagina.errores.push(e.message));
  // Archivos que no cargan (404, etc.). Se ignora favicon.ico: la página aún no tiene ícono de pestaña (pendiente visual).
  pagina.on("response", (r) => r.status() >= 400 && !r.url().endsWith("/favicon.ico") && pagina.errores.push(`${r.status()} ${r.url()}`));
  await pagina.goto(url);
  t.after(() => contexto.close());
  return pagina;
}

// Llena el formulario como un vendedor.
async function llenar(p, d) {
  if (d.largo != null) await p.fill("#largo", d.largo);
  if (d.ancho != null) await p.fill("#ancho", d.ancho);
  if (d.alto != null) await p.fill("#alto", d.alto);
  if (d.local) await p.selectOption("#local", d.local);
  if (d.contaminante) await p.selectOption("#contaminante", d.contaminante);
  if (d.entradaAire) await p.selectOption("#entradaAire", d.entradaAire);
  if (d.ruido) await p.selectOption("#ruido", d.ruido);
  if (d.personas) await p.fill("#personas", d.personas);
}

const BODEGA = { largo: "20", ancho: "12", alto: "6", local: "Almacén / bodega", contaminante: "ninguno", entradaAire: "si", ruido: "moderado" };
const desplazamiento = (p) => p.evaluate(() => Math.round(window.scrollY));

test("la página carga sin errores y muestra qué falta completar", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  assert.match(await p.title(), /VEGGA/);
  assert.equal(await p.inputValue("#local"), "", "Tipo de local empieza en «Seleccionar…»");
  assert.match(await p.textContent(".ancla-resultado"), /Falta completar/);
  assert.deepEqual(p.errores, []);
});

test("flujo completo: no baja con datos a medias; baja al escribir la cantidad de personas y muestra el resultado", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await p.locator("#largo").scrollIntoViewIfNeeded();
  const inicio = await desplazamiento(p);
  await llenar(p, BODEGA);
  await p.waitForTimeout(1600);
  assert.equal(await desplazamiento(p), inicio, "con personas elegidas pero sin cantidad no debe bajar");

  await p.locator("#personas").pressSequentially("15", { delay: 80 });
  await p.waitForTimeout(1800);
  assert.ok((await desplazamiento(p)) > inicio + 200, "debe bajar al resultado");

  await p.waitForSelector(".recomendado .modelo");
  assert.match(await p.textContent(".recomendado"), /Más apto/);
  assert.match(await p.textContent(".modelo-codigo"), /Modelo .+ · Código \d+/);
  const foto = p.locator(".ficha-modelo img");
  await foto.evaluate((img) => img.decode());
  assert.ok((await foto.evaluate((img) => img.naturalWidth)) > 0, "la foto del modelo carga");
  assert.match(await p.textContent(".porque"), /¿Por qué este modelo\?/);
  assert.deepEqual(p.errores, []);
});

test("la ficha técnica del modelo recomendado existe", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { ...BODEGA, personas: "15" });
  const href = await p.getAttribute(".ficha-enlace", "href");
  const resp = await p.request.get(new URL(href, url).href);
  assert.equal(resp.status(), 200);
  assert.match(resp.headers()["content-type"], /image\/webp/);
});

test("elegir otra opción de la tabla la vuelve principal, y se puede volver a la recomendada", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { ...BODEGA, personas: "15" });
  const antes = await p.textContent(".modelo-codigo");
  await p.locator("tbody tr").first().click();
  assert.notEqual(await p.textContent(".modelo-codigo"), antes);
  assert.match(await p.textContent(".recomendado"), /Seleccionado por usted/);
  await p.getByText("Volver a la recomendada").click();
  assert.equal(await p.textContent(".modelo-codigo"), antes);
});

test("«Ver todas las opciones» muestra más filas", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { largo: "5", ancho: "3", alto: "30", local: "Almacén / bodega", contaminante: "ninguno", entradaAire: "si", ruido: "libre" });
  assert.equal(await p.locator("tbody tr").count(), 6);
  await p.getByText(/Ver todas las opciones/).click();
  assert.ok((await p.locator("tbody tr").count()) > 6);
  assert.ok((await p.locator("tbody tr", { hasText: "DF600" }).count()) === 1, "el DF600 aparece en la lista completa");
});

test("Ajustes avanzados → Tipo de ventilador «Techo» deja solo modelos de techo", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { largo: "10", ancho: "8", alto: "3", local: "Aula", contaminante: "ninguno", entradaAire: "si", ruido: "libre" });
  await p.click("details.avanzado > summary");
  await p.getByRole("group", { name: "Tipo de ventilador" }).getByRole("button", { name: "Techo" }).click();
  assert.match(await p.textContent("details.avanzado > summary"), /1 cambiado/);
  const codigos = [await p.textContent(".modelo-codigo"), ...(await p.locator(".celda-codigo").allTextContents())].join(" ");
  for (const m of ["XDF-45", "UR-623", "VO-16"]) assert.ok(codigos.includes(m), `falta ${m}`);
  for (const m of ["VP-16C", "50T-S", "DF600", "FS-40"]) assert.ok(!codigos.includes(m), `no debería aparecer ${m}`);
});

test("espacio cerrado con personas: muestra «1. Renovación de aire» con axiales y «2. Confort para las personas»", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { largo: "38", ancho: "8", alto: "2,4", local: "Restaurante", contaminante: "ninguno", entradaAire: "no", ruido: "personalizado", personas: "100" });
  await p.waitForSelector(".bloque-confort");
  assert.match(await p.textContent(".ancla-resultado h2"), /1\. Renovación de aire/);
  assert.match(await p.textContent(".modelo-codigo"), /Modelo AIP-/);
  assert.match(await p.textContent(".bloque-confort"), /2\. Confort para las personas/);
  assert.match(await p.textContent(".bloque-confort .porque"), /Los axiales renuevan el aire/);
  assert.deepEqual(p.errores, []);
});

test("«Copiar explicación» copia el texto para el cliente", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { ...BODEGA, personas: "15" });
  await p.click(".boton-copiar");
  await p.waitForSelector("text=Explicación copiada");
  const copiado = await p.evaluate(() => navigator.clipboard.readText());
  assert.match(copiado, /^Recomendación VEGGA: .+ × \d+/);
  assert.match(copiado, /• El local tiene/);
});

test("sin modelos posibles muestra «No se puede calcular por…» con qué modificar", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { ...BODEGA, ruido: "personalizado" });
  await p.selectOption("#ruidoPersonalizado", "1");
  assert.match(await p.textContent(".aviso-bloqueo"), /No se puede calcular por: el nivel de ruido es muy bajo/);
});

test("acepta coma decimal y avisa si la medida no es un número", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { ...BODEGA, ruido: "libre", largo: "12,5" });
  await p.waitForSelector(".recomendado .modelo");
  await p.fill("#largo", "abc");
  assert.match(await p.textContent(".error"), /Escriba un número mayor que 0 en largo/);
});

test("«Limpiar» deja el formulario como al inicio", async (t) => {
  const p = await abrir(t);
  if (!p) return;
  await llenar(p, { ...BODEGA, personas: "15" });
  await p.click("text=Limpiar");
  assert.equal(await p.inputValue("#largo"), "");
  assert.equal(await p.inputValue("#local"), "");
  assert.equal(await p.inputValue("#ruido"), "");
  assert.match(await p.textContent(".ancla-resultado"), /Falta completar/);
});

for (const ancho of [320, 375, 768]) {
  test(`en pantalla de ${ancho} px no hay desplazamiento horizontal`, async (t) => {
    const p = await abrir(t, { ancho, alto: 800 });
    if (!p) return;
    await llenar(p, { ...BODEGA, personas: "15" });
    await p.waitForSelector(".recomendado .modelo");
    const { doc, vista } = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, vista: window.innerWidth }));
    assert.ok(doc <= vista, `el contenido mide ${doc} px y la pantalla ${vista} px`);
  });
}
