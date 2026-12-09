// Pool de conexión a la base MySQL del tier gratuito (separada de la que use
// el servicio de pago, ver docs/plan-evolucion-plataforma.md del repo
// privado). Este servidor vive en el mismo hosting que la base de datos, así
// que puede usar el mismo host que GitHub Actions (Remote MySQL "Any Host")
// sin el salto extra de una conexión pública — connectionLimit bajo a
// propósito: un pico de tráfico gratuito no debe agotar conexiones que
// necesite el servicio de pago en la misma cuenta de Hostinger.
import mysql from "mysql2/promise";

// Diagnóstico de arranque (sin exponer valores, solo si existen) — el pool es
// perezoso (solo se crea en el primer request), así que un problema de
// variables de entorno faltantes quedaba invisible hasta la primera búsqueda,
// y el error real no se veía en ningún log.
console.log("[db] variables MySQL presentes al arrancar:", {
  SECOP_MYSQL_HOST: Boolean(process.env.SECOP_MYSQL_HOST),
  SECOP_MYSQL_PORT: Boolean(process.env.SECOP_MYSQL_PORT),
  SECOP_MYSQL_USER: Boolean(process.env.SECOP_MYSQL_USER),
  SECOP_MYSQL_PASSWORD: Boolean(process.env.SECOP_MYSQL_PASSWORD),
  SECOP_MYSQL_DATABASE: Boolean(process.env.SECOP_MYSQL_DATABASE),
});

// EL CHARSET ES PARTE DE LA SEGURIDAD (2026-12-09)
// `pool.query` escapa los parámetros mientras son texto de JavaScript y DESPUÉS
// los pasa a bytes en el charset de la conexión. Con un charset que no sea UTF-8
// (latin1, sjis, cp932, ujis, big5, gb2312…) hay caracteres que el escape deja
// pasar y que al codificarse se vuelven `\` o `'` (p. ej. «¥» → 0x5C en sjis,
// «ħ» → 0x27 en latin1): un solo `?` queda inyectable. En UTF-8 no puede pasar:
// todo carácter no ASCII se codifica con bytes ≥ 0x80. Por eso el pool pide
// utf8mb4 al conectarse y, además, cada conexión nueva ejecuta SET NAMES antes de
// que nadie la use: así un servidor que ignore el charset pedido no deja la
// sesión en otro. Si SET NAMES falla, la conexión se destruye. La colación es la
// que mysql2 manda al conectarse con "utf8mb4" (UTF8MB4_GENERAL_CI, 45), para no
// cambiar cómo se comparan los literales.
export const CHARSET_CONEXION = "utf8mb4";
export const COLACION_CONEXION = "utf8mb4_general_ci";
export const SET_NAMES = `SET NAMES ${CHARSET_CONEXION} COLLATE ${COLACION_CONEXION}`;

/** Lo que corre en cada conexión nueva del pool, antes de entregarla. */
export function prepararConexionMysql(c) {
  c.query(SET_NAMES, (e) => { if (e) c.destroy(); });
}

let pool;

export function obtenerPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.SECOP_MYSQL_HOST,
      port: Number(process.env.SECOP_MYSQL_PORT || 3306),
      user: process.env.SECOP_MYSQL_USER,
      password: process.env.SECOP_MYSQL_PASSWORD,
      database: process.env.SECOP_MYSQL_DATABASE,
      connectionLimit: 3,
      waitForConnections: true,
      charset: CHARSET_CONEXION,
    });
    pool.pool.on("connection", prepararConexionMysql);
  }
  return pool;
}
