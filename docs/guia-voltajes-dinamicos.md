# Sugar · Guía de uso de puertos y voltajes dinámicos

**¿Quieres conectar dos I²C de 3,3 V?** Selecciona cada bloque, abre **Propiedades → Puertos**, despliega el puerto I²C y elige **3.3 V** en **Nivel lógico**. Conecta los dos puertos. Para esta comprobación basta con el nivel nominal. Puedes dejar cerrada **Configuración eléctrica avanzada**.

**¿El nivel depende de la alimentación?** Define el voltaje una sola vez en la fuente. En la señal, elige **Heredar de POWER** y selecciona el pin que fija su nivel, por ejemplo VCC o VDDIO. Si cambia la fuente, Sugar vuelve a calcular los niveles del diagrama.

## Contenido

1. [Configurar un bloque desde el editor](#1-configurar-un-bloque-desde-el-editor)
2. [Elegir el parámetro correcto](#2-elegir-el-parámetro-correcto)
3. [Probar un proyecto completo](#3-probar-un-proyecto-completo)
4. [Conectar protocolos y niveles diferentes](#4-conectar-protocolos-y-niveles-diferentes)
5. [Interpretar los avisos](#5-interpretar-los-avisos)
6. [Configurar límites eléctricos opcionales](#6-configurar-límites-eléctricos-opcionales)
7. [Actualizar componentes y conservar el trabajo](#7-actualizar-componentes-y-conservar-el-trabajo)
8. [Consultar los campos del proyecto YAML](#8-consultar-los-campos-del-proyecto-yaml)

## 1. Configurar un bloque desde el editor

En el tablero, la etiqueta del pin aparece en el centro. El protocolo y el voltaje aparecen a la izquierda para entradas, a la derecha para salidas y en ambos lados para puertos bidireccionales. **↳** identifica un valor heredado.

1. Añade los bloques desde la biblioteca. Selecciona la fuente y abre **Propiedades → Puertos**.
2. Despliega su salida **POWER**. Si aparece **Origen de la salida**, elige **Valor manual**. Escribe `3.3` en **Voltaje de salida (V)** y pulsa **Aplicar voltaje**.
3. En el bloque receptor, abre la entrada POWER. Si conoces el **Rango de entrada**, completa el mínimo y el máximo y pulsa **Aplicar voltaje**. Si los desconoces, deja los dos campos vacíos.
4. Arrastra desde la salida de la fuente hasta la entrada de alimentación del receptor. Comprueba el valor recibido.
5. Abre un puerto digital del receptor. En **Nivel lógico**, elige un valor fijo o selecciona la alimentación de la que depende. Conecta la señal a su destino.
6. Abre **Voltajes** para revisar errores y pendientes. Pulsa la nube y confirma con **Guardar revisión**.

Para quitar un valor o rango manual, borra sus campos y pulsa **Aplicar voltaje**. Para quitar el nivel fijo de una señal, selecciona **Sin definir**.

### Qué representa un voltaje dinámico

Sugar sigue los cables POWER y las referencias que declaras dentro de cada bloque. Recalcula los valores al editar una fuente, cambiar una referencia o desconectar un cable. El resultado heredado se muestra en pantalla. En el YAML se conserva la referencia para que pueda seguir cambiando.

El cálculo es estático. Una batería configurada a 6 V permanece en 6 V hasta que edites su valor. Un interruptor configurado para transmitir VIN representa el estado de conducción. Sugar no calcula cuándo se activa ON, la descarga de una batería, la caída de un regulador bajo carga ni los transitorios de encendido.

## 2. Elegir el parámetro correcto

| Qué quieres representar | Campo del puerto | Ejemplo |
|---|---|---|
| Una fuente o salida regulada de valor conocido | `voltage` | `voltage: 3.3` |
| El intervalo que admite una entrada de alimentación | `voltageRange` | `voltageRange: { min: 1.8, max: 5.5 }` |
| Una salida POWER que sigue a otra alimentación | `voltageFrom` | `voltageFrom: vin` |
| Una señal digital de nivel fijo | `logicVoltage` | `logicVoltage: 1.8` |
| Una señal digital cuyo nivel depende de la alimentación | `logicVoltageFrom` | `logicVoltageFrom: vddio` |
| Una excepción a la coincidencia de protocolos | `compatibleWith` | `compatibleWith: [GPIO, ANALOG]` |
| Umbrales, márgenes y condiciones de la ficha | `electrical` | [Ver la sección avanzada](#6-configurar-límites-eléctricos-opcionales) |

**En YAML escribe números en voltios**, con punto decimal y sin unidad. Usa `3.3`. Evita `3,3`, `"3.3"` y `3.3 V`. Si un valor se desconoce, omite el campo. El texto `? V` pertenece a la interfaz.

### Alimentación y referencia lógica

- **`voltage`** admite un número positivo en una salida POWER o un puerto POWER bidireccional. Puedes indicar 6, 12 o cualquier otro voltaje positivo.
- **`voltageRange`** se usa en entradas POWER o puertos bidireccionales. Los límites son inclusivos. Se exige `0 ≤ min ≤ max` y `max > 0`. El rango permite comprobar lo que llega. Por sí solo no genera ningún voltaje.
- **`voltageFrom`** toma el valor de otro puerto POWER del mismo bloque. Se usa en salidas POWER o puertos bidireccionales. Elige entre `voltage` y `voltageFrom`.
- **`logicVoltage`** admite los niveles fijos `1.2`, `1.5`, `1.8`, `2.5`, `2.8`, `3`, `3.3` y `5`. El nivel nominal describe la interfaz digital. Que una entrada tolere 5 V no significa que su salida genere 5 V.
- **`logicVoltageFrom`** toma el voltaje de otro puerto POWER del mismo bloque. Elige entre `logicVoltage` y `logicVoltageFrom`. Si el componente tiene VCC y VIO independientes, consulta qué alimentación corresponde a cada grupo de señales.

Las referencias usan el **`id` del puerto**, incluido el uso de mayúsculas y minúsculas. Si el pin se llama `label: VCC (5)` y su identificador es `id: vcc`, escribe `logicVoltageFrom: vcc`. Para tomar energía de otro bloque necesitas un cable hasta un puerto local.

### Puerto bidireccional con alimentación de paso

Imagina una batería de 6 V conectada a «Sensor de corriente». Si el mismo pin recibe y entrega la alimentación, selecciona **Automático (desde el cable)**. La entrada y la salida mostrarán **↳ 6 V** y el siguiente bloque recibirá ese valor. En YAML basta con este puerto dentro de `ports`.

```yaml
- id: sensor
  label: Sensor de corriente
  protocol: POWER
  direction: bidirectional
```

Si desconectas la batería y no hay otra fuente, el valor queda pendiente. Evita referenciar el puerto a sí mismo. Si el bloque tiene **dos pines separados** de entrada y salida, usa `voltageFrom` en la salida, como en el siguiente ejemplo.

## 3. Probar un proyecto completo

Crea un **proyecto de prueba vacío**, abre el panel **YAML**, sustituye su contenido por el ejemplo y pulsa **Aplicar YAML**. El ejemplo contiene el diagrama completo. Si lo pegas en un proyecto abierto, sustituirá el contenido que estás editando. Aplicar el YAML y guardar una revisión son pasos separados.

```text
Fuente OUT ──→ VIN [Interruptor] VOUT ──→ VCC [Compuerta]
                                              Y ──→ A [Receptor de 3,3 V]
```

Los bloques son didácticos. Los rangos se eligieron para practicar y no representan especificaciones de un modelo comercial.

```yaml
name: Prueba de voltajes dinámicos
nodes:
  - id: fuente
    position: { x: 40, y: 80 }
    block:
      name: Fuente
      function: Alimentar el circuito
      ports:
        - id: out
          label: OUT
          protocol: POWER
          direction: out
          voltage: 3.3
  - id: interruptor
    position: { x: 360, y: 80 }
    block:
      name: Interruptor
      function: Transmitir VIN en conducción
      ports:
        - id: vin
          label: VIN
          protocol: POWER
          direction: in
          voltageRange: { min: 1, max: 5.5 }
        - id: vout
          label: VOUT
          protocol: POWER
          direction: out
          voltageFrom: vin
          compatibleWith: [GPIO, ANALOG]
  - id: compuerta
    position: { x: 680, y: 80 }
    block:
      name: Compuerta
      function: Entregar una señal referida a VCC
      ports:
        - id: vcc
          label: VCC
          protocol: POWER
          direction: in
          voltageRange: { min: 1.8, max: 3.6 }
        - id: y
          label: Y
          protocol: GPIO
          direction: out
          logicVoltageFrom: vcc
  - id: receptor
    position: { x: 1000, y: 80 }
    block:
      name: Receptor
      function: Recibir una señal de nivel fijo
      ports:
        - id: a
          label: A
          protocol: GPIO
          direction: in
          logicVoltage: 3.3
edges:
  - { id: e1, source: fuente, sourcePort: out, target: interruptor, targetPort: vin }
  - { id: e2, source: interruptor, sourcePort: vout, target: compuerta, targetPort: vcc }
  - { id: e3, source: compuerta, sourcePort: y, target: receptor, targetPort: a }
```

### Cuatro pruebas rápidas

Haz una prueba cada vez. Vuelve al ejemplo original antes de empezar la siguiente.

| Acción | Qué deberías observar |
|---|---|
| Deja la fuente en 3,3 V | VIN, VOUT, VCC e Y heredan 3,3 V. A tiene 3,3 V fijos. |
| Cambia la fuente a 1,8 V | Y sigue a VCC y pasa a 1,8 V. A permanece en 3,3 V. El cable existente queda señalado por la diferencia. |
| Desconecta el cable `e1` | Los valores heredados quedan pendientes. Si quitas también `e3`, tendrás que restablecer la alimentación para volver a conectar Y con A. |
| Quita `e3` y conecta VOUT directamente a A | La excepción `compatibleWith: [GPIO, ANALOG]` permite usar VOUT como GPIO. Sugar toma los 3,3 V de VOUT automáticamente. |

Para comprobar un rango, intenta conectar una fuente de 5 V directamente a VCC. El máximo del ejemplo es 3,6 V. Sugar rechazará el cable nuevo.

## 4. Conectar protocolos y niveles diferentes

### Dirección, protocolo y número de cables

- Arrastra desde una salida (`out`) o un pin bidireccional (`bidirectional`) hasta una entrada (`in`) o un pin bidireccional de **otro bloque**.
- Usa el mismo nombre de protocolo en ambos extremos. Si son distintos, abre **Protocolos compatibles** y añade el protocolo principal del otro extremo en uno de los puertos. La coincidencia distingue mayúsculas y minúsculas. Usa, por ejemplo, `I2C` en ambos, aunque la etiqueta visible sea «I²C».
- `compatibleWith` es una lista de protocolos adicionales, sin duplicados ni el protocolo principal. Que dos puertos admitan un tercer protocolo en común no basta. Si una conexión depende de la excepción, quita el cable antes de retirarla.
- `maxConnections: 1` limita el puerto a un cable. Admite enteros positivos. En un puerto bidireccional cuenta tanto las entradas como las salidas. Omite el campo si no quieres establecer ese límite.

La comparación digital reconoce `GPIO`, `I2C`, `SPI`, `QSPI`, `UART`, `USART`, `PWM`, `I2S`, `DIGITAL`, `1-Wire`, `SWD`, `JTAG`, `ENABLE`, `RESET`, `INTERRUPT` e `IRQ`, entre otras variantes de escritura. Un nombre personalizado puede quedar fuera de esta comprobación.

### Qué pasa al crear una conexión

| Caso | Resultado con la configuración básica |
|---|---|
| Dos señales digitales con el mismo nivel conocido | Se acepta el cable. |
| Dos señales digitales con niveles diferentes | Se rechaza. Revisa las referencias o representa un conversor de nivel. |
| Una señal digital conocida y otra sin definir | Se rechaza hasta completar el extremo pendiente. |
| Dos señales digitales normales sin nivel definido | Se permite con aviso pendiente. La compatibilidad queda sin verificar. |
| Salida POWER automática sin voltaje hacia una entrada digital | Primero define o conecta la alimentación de origen, incluso si el destino está sin definir. |
| POWER hacia POWER | Se transmite el voltaje. Si se conoce, se contrasta con el rango de entrada declarado. |
| POWER hacia ANALOG con compatibilidad explícita | Se permite por protocolo. Comprueba por separado el rango de medida de la entrada analógica. |

La comparación de niveles se realiza al crear el cable. Si una alimentación heredada cambia o desaparece después, Sugar conserva el cable existente y muestra el problema. Una edición directa que deje valores fijos incompatibles o una salida fija fuera del rango de entrada puede ser rechazada al aplicarla.

### Un interruptor de alimentación conectado a GPIO

Si VOUT del TPS22917 sigue a VIN y recibe 3,3 V, una entrada GPIO compatible recibe ese mismo nivel nominal. La salida POWER usa su voltaje de salida al comprobar la conexión. No añadas un segundo `logicVoltage` para forzar otro valor. Si la entrada del receptor toma su nivel de VCC, conecta también su alimentación.

### Un dispositivo de 1,8 V y otro de 3,3 V

Usa un bloque conversor con un puerto para cada lado. Conecta el dispositivo de 1,8 V a **LV** y el de 3,3 V a **HV**. Los dos puertos pertenecen al mismo bloque. Copia el ejemplo en el editor YAML de un bloque de la biblioteca.

```yaml
name: Conversor I2C
function: Adaptar los niveles del bus
ports:
  - { id: lv, label: LV, protocol: I2C, direction: bidirectional, logicVoltage: 1.8 }
  - { id: hv, label: HV, protocol: I2C, direction: bidirectional, logicVoltage: 3.3 }
```

Si las dos alimentaciones son configurables, añade dos entradas POWER y usa `logicVoltageFrom` en cada lado. Añadir `compatibleWith` por sí solo nunca convierte un voltaje.

## 5. Interpretar los avisos

Abre **Voltajes**, elige un error o un pendiente y selecciona el extremo que quieres investigar. En **Recorrido hasta la fuente**, sigue las referencias hasta encontrar el primer valor que falta o es incorrecto. Pulsa **Abrir puerto** para editarlo. También puedes seleccionar un cable y revisar ambos extremos.

| Indicador | Significado | Qué hacer |
|---|---|---|
| `↳ 3.3 V` | Valor heredado | Cambia la fuente si quieres modificarlo. |
| `? V` | Valor sin definir | Comprueba el cable de alimentación y el valor de la fuente. No equivale a 0 V. |
| `✓` | Niveles compatibles según los datos disponibles | Si necesitas confirmar márgenes, consulta los límites eléctricos. |
| `≠` | Niveles nominales diferentes | Revisa VCC, VIO y el nivel fijo del otro extremo. |
| `⚠` | Falta un nivel, hay un valor fuera de rango o se incumple un límite | Lee el detalle del aviso para saber qué puerto corregir. |
| `↻` | Ciclo de alimentación | Busca una referencia o un cable que vuelva al punto de partida. Interrumpe el ciclo. |
| `⇄` | Fuentes contradictorias | Revisa si llegan dos voltajes distintos a la misma entrada. |
| **Faltan garantías** | Los datos avanzados no bastan para justificar niveles diferentes | Completa los límites para las condiciones correctas o usa un conversor. |

**Errores** agrupa incompatibilidades detectadas. **Pendientes** agrupa datos que faltan. «Sin problemas en las conexiones evaluadas» solo se refiere a las comprobaciones que Sugar pudo realizar.

## 6. Configurar límites eléctricos opcionales

Usa **Propiedades → Puertos → Configuración eléctrica avanzada** cuando quieras contrastar límites concretos de la ficha técnica. Pulsa **Aplicar límites** y selecciona el cable para consultar los márgenes. En YAML, estos campos van dentro de `electrical` en el puerto.

Si los niveles coinciden y faltan datos avanzados, Sugar mantiene la comparación nominal. Un límite explícito incumplido sí puede bloquear la conexión. Para justificar niveles distintos, las comprobaciones necesarias deben estar completas y no mostrar fallos.

### Referencia de campos

| Campo en `electrical` | Dónde se usa | Qué indica |
|---|---|---|
| `drive` | Salida | `pushPull` para salida activa en ambos niveles u `openDrain` para drenador abierto. |
| `vohMin`, `volMax` | Salida | Mínimo garantizado del nivel alto y máximo garantizado del bajo. |
| `outputMin`, `outputMax` | Salida | Extremos de la tensión que puede entregar la salida en las condiciones declaradas. |
| `vihMin`, `vilMax` | Entrada | Mínimo reconocido como alto y máximo reconocido como bajo. |
| `vtPlusMax`, `vtMinusMin` | Entrada Schmitt | Umbral máximo de subida y mínimo de bajada. Sustituyen al par VIH/VIL. |
| `inputMin`, `inputMax` | Entrada | Límites de operación recomendados. |
| `absoluteMin`, `absoluteMax` | Entrada | Límites absolutos adicionales. No sustituyen a los de operación. |
| `atVoltage` | Señal | Nivel lógico al que se aplican los datos. Si cambia, Sugar no interpola otra fila de la ficha. |
| `conditions` | Señal | Nota de hasta 500 caracteres para indicar fuente, temperatura, carga o variante. Sugar no interpreta este texto como una regla. |
| `pullUp` | Bus | Voltaje fijo de polarización, por ejemplo `3.3`. Se expresa en voltios. |
| `pullUpFrom` | Bus | Identificador de otro puerto POWER del bloque que alimenta la polarización. Sustituye a `pullUp`. |

Una entrada `in` solo admite los parámetros propios de recepción y los comunes. Una salida `out` solo admite los de transmisión y los comunes. Un puerto `bidirectional` puede tener ambos grupos. Cuando los dos extremos son bidireccionales, Sugar comprueba los dos sentidos.

### Ejemplo de cálculo de márgenes

Estos dos puertos pertenecen a bloques distintos. Los números son hipotéticos. Para probarlos, coloca cada elemento en la lista `ports` de su bloque y conéctalos de Y a A.

```yaml
- id: y
  label: Y
  protocol: GPIO
  direction: out
  logicVoltage: 3.3
  electrical:
    drive: pushPull
    vohMin: 2.7
    volMax: 0.2
    outputMin: 0
    outputMax: 3.3
    atVoltage: 3.3
    conditions: Valores de ejemplo a 3.3 V
- id: a
  label: A
  protocol: GPIO
  direction: in
  logicVoltage: 3.3
  electrical:
    vihMin: 2.0
    vilMax: 0.8
    inputMin: 0
    inputMax: 3.6
    absoluteMin: -0.3
    absoluteMax: 4.0
```

| Comprobación | Cálculo | Margen |
|---|---|---|
| Nivel alto | `vohMin − vihMin` | 2,7 − 2,0 = **0,7 V** |
| Nivel bajo | `vilMax − volMax` | 0,8 − 0,2 = **0,6 V** |
| Límite inferior | `outputMin − inputMin` | 0 − 0 = **0 V** |
| Límite superior | `inputMax − outputMax` | 3,6 − 3,3 = **0,3 V** |

Un margen negativo indica incompatibilidad. Un margen de cero está justo en el límite, sin reserva. En una entrada Schmitt se calculan `vohMin − vtPlusMax` y `vtMinusMin − volMax`. Si cambias `vihMin` a `2.9` en el ejemplo, el margen alto pasa a **−0,2 V** aunque ambos puertos indiquen 3,3 V.

### I²C y drenador abierto

Para una comprobación básica de I²C basta con asignar los niveles. Si necesitas comprobar los márgenes de un bus de drenador abierto, configura los participantes y define la polarización en uno de ellos. Ejemplo de un puerto bidireccional con valores didácticos.

```yaml
- id: bus
  label: I²C
  protocol: I2C
  direction: bidirectional
  logicVoltage: 3.3
  electrical:
    drive: openDrain
    pullUp: 3.3
    volMax: 0.4
    outputMin: 0
    vihMin: 2.3
    vilMax: 0.9
    inputMin: 0
    inputMax: 3.6
```

- En el segundo puerto puedes omitir `pullUp` si el bus ya lo declara. Para una polarización variable, sustituye `pullUp: 3.3` por `pullUpFrom: vcc` y proporciona la entrada POWER correspondiente.
- En `openDrain` el alto procede de la polarización. Omite `vohMin` y `outputMax`. Sugar considera el peor nivel bajo declarado por los otros participantes del bus.
- Dos voltajes de polarización diferentes en el mismo bus o una salida `pushPull` en un bus de drenador abierto producen un conflicto. No combines `pushPull` con `pullUp` o `pullUpFrom`.
- La polarización se modela como ideal. Sugar no dimensiona resistencias ni calcula capacitancia, fugas, corriente, ruido o tiempos de subida. Consulta la ficha y el esquema del circuito para verificar esas condiciones.

## 7. Actualizar componentes y conservar el trabajo

Cada bloque insertado desde la biblioteca guarda una copia de la versión utilizada. **Editar una instancia del proyecto** permite probar otra alimentación sin cambiar la definición que usan otros proyectos. **Guardar una nueva versión en la biblioteca** permite incorporar las reglas a futuras instancias.

Se actualizaron 56 componentes de la biblioteca con rangos, salidas, referencias o límites según el modelo. No todos los componentes tienen los mismos datos. Algunos necesitan conocer la variante, un divisor externo o la alimentación de un banco de pines.

1. En la lista de proyectos, busca el aviso de componentes desactualizados.
2. Abre el proyecto y guarda una revisión si tienes cambios pendientes. Así podrás recuperar los ajustes locales.
3. Selecciona el bloque marcado. En **Propiedades**, revisa la versión y pulsa **Actualizar a la versión…**.
4. La actualización sustituye la definición de esa instancia por la de la biblioteca. Revisa las personalizaciones, los identificadores de los puertos y las conexiones. Si la nueva versión incorpora VIO o VDDIO, comprueba si debes conectarlo.
5. Abre **Voltajes**, corrige los avisos y guarda una nueva revisión. En **Historial** puedes comparar o restaurar una revisión anterior.

**Ejemplos de la biblioteca**

| Componente | Qué revisar |
|---|---|
| TPS22917 | VOUT hereda VIN. ON es una entrada de control independiente. |
| SN74AUP1G17 | A e Y toman el nivel nominal de VCC. La entrada de alimentación tiene su propio rango. |
| RP2040 | Las señales digitales usan IOVDD. Comprueba esta alimentación aunque ya hayas conectado VREG_VIN. |
| BME280 | La interfaz usa VDDIO. Revisa la alimentación de la interfaz y la del sensor. |
| TPS61023 | La salida es ajustable. Define en el proyecto el valor que corresponda a tu circuito. |

## 8. Consultar los campos del proyecto YAML

Un archivo de proyecto contiene `name`, `nodes` y `edges`. Una definición de bloque de biblioteca empieza directamente por `name`, `function` y `ports`. Para pegar un bloque dentro de un proyecto, colócalo bajo `block` en su nodo y respeta la sangría.

| Ubicación | Campos | Uso |
|---|---|---|
| Nodo, dentro de `nodes` | `id`, `position: { x, y }`, `block` | Identificador único en el proyecto, posición en el tablero y definición del componente. |
| Nodo de biblioteca | `libraryId`, `libraryVersion` | Vínculo y versión de origen. Conserva los valores que genera Sugar. |
| Nodo del tablero | `groupId`, `positionLocked` | Grupo del bloque y bloqueo de posición. |
| Nodo del tablero | `visibleProperties` | Lista de claves de `block.properties` que se muestran debajo del modelo. |
| Bloque | `name`, `function`, `model`, `ports` | Nombre, función, modelo opcional y lista de puertos. |
| Bloque | `category`, `subcategory`, `color`, `image` | Categoría y subcategoría de biblioteca, color de cabecera e imagen. Escribe colores entre comillas, por ejemplo `"#147D73"`. |
| Bloque | `properties`, `design_block_kicad` | Datos adicionales y referencia al esquema cargado en Sugar. Conserva la ruta generada al adjuntar el archivo. |
| Puerto, dentro de `block.ports` | `id`, `label`, `protocol`, `direction` | Identificador único dentro del bloque, etiqueta visible, protocolo principal y dirección. |
| Puerto | `color`, `maxConnections`, `compatibleWith` | Color del pin, límite de cables y protocolos adicionales. Para los campos de voltaje, consulta la sección 2. |
| Cable, dentro de `edges` | `id`, `source`, `sourcePort`, `target`, `targetPort` | Identificador único del cable, nodo y puerto de origen, nodo y puerto de destino. |
| Cable | `route: { x, y, targetX }` | Recorrido manual. `targetX` es opcional. Puedes ajustarlo arrastrando los puntos del cable. |

**Conserva los identificadores cuando reordenes los pines.** Puedes mover un puerto dentro de la lista o cambiar su etiqueta. Si cambias su `id`, actualiza también `sourcePort`, `targetPort` y todas las referencias internas que lo usen. Dos instancias diferentes pueden tener un pin llamado `vcc`.

### Mostrar una dirección I²C debajo del modelo

Marca las propiedades que quieras mostrar en el panel del bloque. En YAML, `visibleProperties` va al mismo nivel que `block`. Este fragmento representa un elemento de `nodes`.

```yaml
- id: sensor
  position: { x: 120, y: 80 }
  visibleProperties: [Dirección, Frecuencia]
  block:
    name: Sensor de ejemplo
    function: Medir temperatura
    model: Sensor I2C
    properties:
      Dirección: "0x48"
      Frecuencia: 400 kHz
      notes: Comprobar la configuración del pin de dirección.
    ports:
      - { id: bus, label: I²C, protocol: I2C, direction: bidirectional, logicVoltage: 3.3 }
```

Usa las claves exactas, sin repetirlas. `notes`, `url` y `urls` están reservadas y no se pueden mostrar mediante `visibleProperties`. Las propiedades visibles son informativas. Escribir «3,3 V» en una propiedad de texto no configura el voltaje del puerto.

### Añadir una nota o una imagen

Usa **Texto** para explicar una conexión o **Imagen** para ilustrar, por ejemplo, una forma de onda esperada. Arrastra la anotación y cambia su tamaño desde la esquina inferior derecha. Una anotación es un nodo con `block.ports: []`, sin vínculo de biblioteca ni conexiones.

- `annotation.kind` admite `text` o `image`. `width` y `height` son enteros de 32 a 4096.
- Para texto usa `text`, `fontSize` de 10 a 120, `fontWeight` de 400, 500, 600 o 700, `italic` en `true` o `false`, `align` en `left`, `center` o `right` y `color` en formato `"#RRGGBB"` o `""` para el color automático.
- Para una imagen, elige un archivo de la galería o súbelo desde Sugar. La referencia queda en `block.image`. Conserva esa ruta al editar el YAML.

### Antes de compartir

Abre **Voltajes**, revisa las referencias pendientes y guarda el proyecto con la nube. La marca de verificación indica que se guardó. En **Configuración** puedes crear un enlace de lectura o copiar el código para insertar el diagrama. Los enlaces nuevos no caducan por defecto. Puedes establecer una fecha y hora de caducidad.

Pulsa **?** en el tablero para consultar los atajos. Para conservar una copia editable, exporta el proyecto en YAML. PNG y SVG sirven para compartir una vista del diagrama.
