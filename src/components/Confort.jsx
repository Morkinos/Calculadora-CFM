import { nombreDe, nombreVenta, etiquetaVenta, explicarConfort } from "../lib/calculo.js";
import { FichaModelo, PorQue } from "./Resultados.jsx";

// Parte 2 en un espacio cerrado: ventiladores que dan brisa a las personas (no axiales).
// La renovación del aire la hacen los axiales de la parte 1.
export default function Confort({ resultado }) {
  if (!resultado) return null;
  const mejor = resultado.opciones[0];
  const otras = resultado.opciones.slice(1, 4);
  return (
    <div className="bloque-confort">
      <h3 className="titulo-parte">2. Confort para las personas</h3>
      <p className="nota-titulo">Ventiladores que dan brisa donde está la gente. Se suman a los axiales de la renovación.</p>
      {!mejor ? (
        <p className="aviso">No hay ventiladores de confort que cumplan las condiciones elegidas (ruido, voltaje o tipo de ventilador).</p>
      ) : (
        <div className="recomendado">
          <div className="recomendado-cols">
            <div className="recomendado-principal">
              <span className="etiqueta">Complemento</span>
              <p className="modelo">
                {nombreVenta(mejor)} <span className="x">× {mejor.unidades}</span>
              </p>
              <p className="modelo-codigo">
                {(mejor.linea ?? "industrial") === "domestica" ? "Ventilador doméstico" : "Ventilador industrial"} · Modelo {nombreDe(mejor)}
                {mejor.codigo ? ` · Código ${mejor.codigo}` : ""}
              </p>
              <FichaModelo modelo={mejor} />
              {otras.length > 0 && (
                <p className="confort-otras">
                  También sirven: {otras.map((o) => `${etiquetaVenta(o)} × ${o.unidades}`).join(" · ")}
                </p>
              )}
            </div>
            <PorQue titulo={`Confort VEGGA: ${etiquetaVenta(mejor)} × ${mejor.unidades}`} lineas={explicarConfort({ resultado, opcion: mejor })} />
          </div>
        </div>
      )}
    </div>
  );
}
