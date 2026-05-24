/**
 * Cubo giratorio
 *
 * El objetivo principal es comprender el funcionamiento del pipeline de
 * renderizado, cómo se organiza la geometría en memoria de la GPU, cómo se
 * describen los atributos de vértice al driver y cómo los shaders los consumen
 * para producir píxeles en pantalla.
 *
 * @author Antonio Campos (a.campos.serna@gmail.com)
 * @version 0.1
 * @date 2026-05-24
 * @copyright GNU General Public License v3 (see https://www.gnu.org/licenses/gpl-3.0.html)
 */

import * as mat4 from '../lib/gl-matrix/mat4.js';
import { Logger, LogLevel } from './logger.js';

/**
 * Constantes
 */

// Tamaño de la ventana
const kWidth    = 800;
const kHeight   = 600;

// Velocidad de rotación del cubo
const kRotSpeed = 45.0; // grados por segundo

// Logger de consola
const log = new Logger(LogLevel.TRACE);

/**
 * Geometría del cubo
 *
 * Los lados del cubo tienen longitud 2.0 y el origen de coordenadas está en el centro.
 * Los vértices están en los puntos [-1, 1]³.
 * Cada vértice almacena 6 floats:
 *   [ x       y      z  r    g    b ]
 *     └── posición ──┘  └─ color ─┘
 */
const kVertices = new Float32Array([
    // Frontal (+Z) ─ Rojo
    -1, -1,  1,  1, 0, 0,   // 0: inferior-izquierda
     1, -1,  1,  1, 0, 0,   // 1: inferior-derecha
     1,  1,  1,  1, 0, 0,   // 2: superior-derecha
    -1,  1,  1,  1, 0, 0,   // 3: superior-izquierda
    // Trasera (-Z) ─ Verde
     1, -1, -1,  0, 1, 0,   // 4
    -1, -1, -1,  0, 1, 0,   // 5
    -1,  1, -1,  0, 1, 0,   // 6
     1,  1, -1,  0, 1, 0,   // 7
    // Izquierda (-X) ─ Azul
    -1, -1, -1,  0, 0, 1,   // 8
    -1, -1,  1,  0, 0, 1,   // 9
    -1,  1,  1,  0, 0, 1,   // 10
    -1,  1, -1,  0, 0, 1,   // 11
    // Derecha (+X) ─ Amarillo
     1, -1,  1,  1, 1, 0,   // 12
     1, -1, -1,  1, 1, 0,   // 13
     1,  1, -1,  1, 1, 0,   // 14
     1,  1,  1,  1, 1, 0,   // 15
    // Superior (+Y) ─ Cian
    -1,  1,  1,  0, 1, 1,   // 16
     1,  1,  1,  0, 1, 1,   // 17
     1,  1, -1,  0, 1, 1,   // 18
    -1,  1, -1,  0, 1, 1,   // 19
    // Inferior (-Y) ─ Magenta
    -1, -1, -1,  1, 0, 1,   // 20
     1, -1, -1,  1, 0, 1,   // 21
     1, -1,  1,  1, 0, 1,   // 22
    -1, -1,  1,  1, 0, 1,   // 23
]);

// El EBO (Element Buffer Object) almacena índices en lugar de vértices.
// Cada cara se descompone en 2 triángulos → 6 índices por cara.
// Total: 6 caras × 6 índices = 36 índices.
// El patrón (i, i+1, i+2, i, i+2, i+3) genera los dos triángulos por cara.
const kIndices = new Uint32Array([
     0,  1,  2,   0,  2,  3,  // Frontal
     4,  5,  6,   4,  6,  7,  // Trasera
     8,  9, 10,   8, 10, 11,  // Izquierda
    12, 13, 14,  12, 14, 15,  // Derecha
    16, 17, 18,  16, 18, 19,  // Superior
    20, 21, 22,  20, 22, 23,  // Inferior
]);

/**
 * Utilidades para la gestión de los shaders:
 * 
 * 1. compileShader: Carga y compila el shader.
 * 2. createProgram: Enlaza los shaders compilados y crea el programa para la GPU.
 * 
 * NOTA: La carga del fichero se realiza con fetch().
 */

/**
 * Carga el fichero con el código del shader y extrae el texto del
 * código fuente.
 * 
 * Crea el shader, le vincula el código fuente y lo compila. Comprueba
 * si ha habido errores y si nos los hay devuelve el ID del shader.
 *
 * @param {@} gl Contexto de WebGL.
 * @param {*} type Tipo del shader GL_VERTEX_SHADER o GL_FRAGMENT_SHADER.
 * @param {*} url Ubicación del fichero con el código fuente del shader.
 * @returns Identificador del shader.
 */
async function compileShader(gl, type, url) {
    // Cargamos y leemos el fichero con el código del shader
    const response = await fetch(url);
    if (!response.ok) {
        log.log(LogLevel.ERROR, `Error cargando shader: ${url}`);
        return null;
    }
    const src = await response.text();

    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        log.log(LogLevel.ERROR, `Error compilando shader (${url}): ${gl.getShaderInfoLog(shader)}`);
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}

/**
 * Crea el programa para ejecutar en la GPU.
 * 
 * Llama a la función <code>compileShader()</code> para crear el vertex y fragment shaders.
 * 
 * Crea el programa para la GPU, vincula ambos shaders y linka en programa. Comprueba
 * si ha habido errores y si nos los hay borra los shaders (después del linkado
 * ya no son necesarios) y devuelve el ID del programa.
 * 
 * @param {*} gl Contexto de WebGL.
 * @param {*} vertUrl Ubicación del fichero con el código fuente del vertex shader.
 * @param {*} fragUrl Ubicación del fichero con el código fuente del fragment shader.
 * @returns Identificador del programa.
 */
async function createProgram(gl, vertUrl, fragUrl) {
    const vert = await compileShader(gl, gl.VERTEX_SHADER,   vertUrl);
    const frag = await compileShader(gl, gl.FRAGMENT_SHADER, fragUrl);
    if (!vert || !frag) return null;

    const program = gl.createProgram();
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        log.log(LogLevel.ERROR, `Error en el linkado: ${gl.getProgramInfoLog(program)}`);
        return null;
    }

    // Los shaders ya están linkados en el programa; liberamos los objetos.
    gl.deleteShader(vert);
    gl.deleteShader(frag);

    return program;
}

/**
 * Programa principal de renderizado del cubo.
 */
async function main() {
    log.log(LogLevel.INFO, 'Inicio del programa.');

    // Obtenemos el área para el renderizado.
    const canvas = document.getElementById('canvas');
    const gl = canvas.getContext('webgl2');

    if (!gl) {
        log.log(LogLevel.ERROR, 'WebGL2 no disponible en este navegador.');
        return;
    }

    // Vinculamos el área de dibujo para WebGL
    gl.viewport(0, 0, kWidth, kHeight);

    // Activamos Z-Buffer para descartar los fragmentos tapados por geometría más cercana
    gl.enable(gl.DEPTH_TEST);

    // Activamos Back-face culling para no renderizar triángulos con la normal al revés
    gl.enable(gl.CULL_FACE);

    // Crear el programa para la GPU. Carga, compila y linka los shaders.
    const program = await createProgram(gl, 'shaders/cube.vert', 'shaders/cube.frag');
    if (!program) return;

    // Crear y configurar VBO / EBO / VAO
    // WebGL2 soporta VAOs de forma nativa, igual que OpenGL core profile.
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ebo = gl.createBuffer();

    // Vinculamos el VAO. A partir de aquí "recuerda" todo lo que hacemos.
    gl.bindVertexArray(vao);

    // Cargamos los vértices en la VRAM (STATIC_DRAW = datos inmutables).
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, kVertices, gl.STATIC_DRAW);

    // Cargamos los índices en la VRAM. El EBO queda vinculado al VAO.
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, kIndices, gl.STATIC_DRAW);

    // Layout del vértice en memoria (stride = 6 floats = 24 bytes):
    //   [x  y  z  r  g  b]
    //    └──┬──┘  └──┬──┘
    //  aPos(loc=0) aColor(loc=1)
    //  offset 0     offset 12 B
    const stride = 6 * Float32Array.BYTES_PER_ELEMENT;

    // Atributo 0 → aPos: 3 floats, offset 0
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(0);

    // Atributo 1 → aColor: 3 floats, offset = 3 floats = 12 bytes
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
    gl.enableVertexAttribArray(1);

    // Desvinculamos el VAO para evitar modificaciones accidentales.
    gl.bindVertexArray(null);

    // Matrices de cámara (model, view, projection)
    //
    // El pipeline de transformación 3D→2D usa tres matrices encadenadas:
    //   gl_Position = Proyección × Vista × Modelo × posición_local
    //
    // MODELO (model): transforma del espacio local del objeto al espacio mundo.
    //   En este caso es una rotación que cambia cada fotograma → se calcula
    //   dentro del bucle.
    //
    // VISTA (view): transforma del espacio mundo al espacio cámara.
    //   lookAt(posición_cámara, punto_objetivo, vector_arriba)
    //   Cámara en (0, 1.5, 5) mirando al origen → el cubo aparece ligeramente
    //   desde arriba y desde delante.
    //
    // PROYECCIÓN (projection): aplica perspectiva (objetos lejanos más pequeños).
    //   perspective(fov_vertical, aspecto, plano_cercano, plano_lejano)   
    
    // Las matrices projection y view son constantes en toda la ejecución.
    const projection = mat4.create();
    mat4.perspective(projection, Math.PI / 4, kWidth / kHeight, 0.1, 100.0);

    const view = mat4.create();
    mat4.lookAt(view, [0, 1.5, 5], [0, 0, 0], [0, 1, 0]);

    // Localizaciones de las variables uniform en el vertex shader
    const uModel      = gl.getUniformLocation(program, 'uModel');
    const uView       = gl.getUniformLocation(program, 'uView');
    const uProjection = gl.getUniformLocation(program, 'uProjection');

    // Bucle principal de renderizado

    // Inicialiamos las variables de ángulo de giro y tiempo inicial (para el
    // cálculo de delta time).
    let angle    = 0;
    let prevTime = null;

    // Con la función <code>requestAnimationFrame()</code> el navegador llama a
    // loop() antes de cada repintado de pantalla, pasando el timestamp en ms.
    // El intercambio de buffers es automático.
    function loop(timestamp) {
        // Delta time en segundos: hace la rotación independiente de los FPS.
        if (prevTime === null) prevTime = timestamp;
        const dt = (timestamp - prevTime) / 1000.0;
        prevTime = timestamp;
        angle += kRotSpeed * dt;

        // Limpiamos el color buffer (fondo gris oscuro) y el depth buffer.
        gl.clearColor(0.15, 0.15, 0.15, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        // Cálculo de la matriz modelo: rotación sobre Y (45°/s)
        // compuesta con rotación sobre X (22.5°/s).
        const model    = mat4.create();
        const angleRad = angle * Math.PI / 180;
        mat4.rotateY(model, model, angleRad);
        mat4.rotateX(model, model, angleRad * 0.5);

        // Envío de matrices a los shaders mediante uniforms
        gl.useProgram(program);
        gl.uniformMatrix4fv(uModel,      false, model);
        gl.uniformMatrix4fv(uView,       false, view);
        gl.uniformMatrix4fv(uProjection, false, projection);

        // Dibujamos: 36 índices = 12 triángulos = 6 caras del cubo.
        // g.drawElements usa el EBO vinculado al VAO para leer los índices.
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_INT, 0);
        gl.bindVertexArray(null);

        requestAnimationFrame(loop);
    }

    log.log(LogLevel.INFO, 'Bucle de renderizado iniciado.');
    requestAnimationFrame(loop);
}

// Llamamos al programa principal de renderizado.
main();
