/**
 * Utilidad que proporciona una interfaz unificada para los mensajes
 * de log en la consola.
 * 
 * El formato de escritura del log es: "[LEVEL] [DD/MM/AAAA HH:MM:SS] mensaje".
 * 
 * Existe un nivel mínimo de severidad para que el mensaje se escriba en la consola.
 * 

 * Si el nivel de severidad es ERROR o FATAL se escribe con <code>console.error()</code>,
 * si es WARN usa <code>console.warn()</code> y para el resto <code>console.log()</code>.
 * 
 * @author Antonio Campos (a.campos.serna@gmail.com)
 * @version 0.1
 * @date 2026-05-24
 * @copyright GNU General Public License v3 (see https://www.gnu.org/licenses/gpl-3.0.html)

 */
const LogLevel = {
    TRACE: 0,
    DEBUG: 1,
    INFO:  2,
    WARN:  3,
    ERROR: 4,
    FATAL: 5,
};

const LogLevelName = ['TRACE', 'DEBUG', 'INFO ', 'WARN ', 'ERROR', 'FATAL'];

class Logger {
    #minLevel;

    constructor(minLevel = LogLevel.DEBUG) {
        this.#minLevel = minLevel;
    }

    log(level, message) {
        if (level < this.#minLevel) return;

        const now  = new Date();
        const dd   = String(now.getDate()).padStart(2, '0');
        const mm   = String(now.getMonth() + 1).padStart(2, '0');
        const yyyy = now.getFullYear();
        const hh   = String(now.getHours()).padStart(2, '0');
        const min  = String(now.getMinutes()).padStart(2, '0');
        const ss   = String(now.getSeconds()).padStart(2, '0');

        const line = `[${LogLevelName[level]}] [${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}] ${message}`;

        if (level >= LogLevel.ERROR) {
            console.error(line);
        } else if (level === LogLevel.WARN) {
            console.warn(line);
        } else {
            console.log(line);
        }
    }
}

export { Logger, LogLevel };
