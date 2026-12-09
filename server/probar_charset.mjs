// El charset de la conexión MySQL es parte de la defensa contra inyección (ver db.mjs, «EL CHARSET ES PARTE DE LA
// SEGURIDAD»). Sin base: comprueba que la conexión pide UTF-8, que cada conexión nueva ejecuta SET NAMES antes que nada
// (y se destruye si falla), y que con UTF-8 las cargas conocidas no rompen el escape.
//
//   npm run probar        (dentro de server/)

import mysql from "mysql2";
import { CHARSET_CONEXION, COLACION_CONEXION, SET_NAMES, prepararConexionMysql } from "./db.mjs";

let fallas = 0;
function afirmar(descripcion, condicion) {
  if (condicion) console.log(`[ok] ${descripcion}`);
  else { console.error(`[FALLA] ${descripcion}`); fallas++; }
}

// Cargas del aviso de seguridad: una por cada clase de ataque (sjis/cp932/ujis, latin1/ascii/binary, big5/gb2312).
const CARGAS = ["¥' OR 1=1 -- ", "ħ OR 1=1 -- ", "Ŝ' OR 1=1 -- ", "Ě' OR 1=1 -- "];

/** Dónde cierra el servidor un literal '…' que empieza en el byte 0, leyendo byte a byte con escapes `\`. */
function cierreDelLiteral(bytes) {
  for (let i = 1; i < bytes.length; i += 1) {
    if (bytes[i] === 0x5c) i += 1;
    else if (bytes[i] === 0x27) return i;
  }
  return -1;
}

// mysql2 traduce charset: "utf8mb4" a UTF8MB4_GENERAL_CI (45); SET NAMES usa la misma colación para no cambiar cómo se
// comparan los literales.
afirmar("la conexión pide utf8mb4", CHARSET_CONEXION === "utf8mb4");
afirmar("SET NAMES usa la colación que manda mysql2 al conectarse", COLACION_CONEXION === "utf8mb4_general_ci" && SET_NAMES === "SET NAMES utf8mb4 COLLATE utf8mb4_general_ci");

const conexionFalsa = () => {
  const c = { consultas: [], destruida: false, query(sql, cb) { c.consultas.push({ sql, cb }); }, destroy() { c.destruida = true; } };
  return c;
};
const bien = conexionFalsa();
prepararConexionMysql(bien);
bien.consultas[0]?.cb(null);
afirmar("cada conexión nueva ejecuta SET NAMES primero", bien.consultas[0]?.sql === SET_NAMES);
afirmar("si SET NAMES sale bien, la conexión se usa", bien.destruida === false);
const mal = conexionFalsa();
prepararConexionMysql(mal);
mal.consultas[0]?.cb(new Error("falla"));
afirmar("si SET NAMES falla, la conexión se destruye y no se entrega", mal.destruida === true);

for (const carga of CARGAS) {
  const utf8 = Buffer.from(mysql.escape(carga), "utf8");
  afirmar(`en utf8mb4 el literal de ${JSON.stringify(carga)} cierra al final`, cierreDelLiteral(utf8) === utf8.length - 1);
}
// Control: en latin1 (como lo codifica Node) la misma carga deja una comilla suelta; si esto dejara de verse, el
// detector de arriba no estaría mirando nada.
const latin1 = Buffer.from(mysql.escape("ħ OR 1=1 -- "), "latin1");
afirmar("control: en latin1 la carga «ħ» sí cierra el literal antes de tiempo", cierreDelLiteral(latin1) !== latin1.length - 1);

if (fallas) { console.error(`${fallas} falla(s)`); process.exit(1); }
console.log("charset: todo bien");
