// Getting-started and editor help (#26). Statements must match the real editor behavior and the
// connection rules enforced by api/src/model.js (protocol compatibility, direction, maxConnections).
type Language = 'es' | 'en'
export type HelpSection = { id: string; heading: string; items: string[]; example?: string }

export const gettingStarted: Record<Language, { title: string; intro: string; steps: string[]; templatesTitle: string; templatesHint: string; create: string }> = {
  es: {
    title: 'Primeros pasos',
    intro: 'Crea tu primer diagrama en unos minutos. Puedes empezar desde una plantilla o desde cero.',
    steps: [
      'Crea un proyecto con «Nuevo proyecto» o desde una plantilla.',
      'Añade bloques desde el panel de bloques con «+» o arrastrándolos a la pizarra.',
      'Conecta un puerto de salida con uno de entrada del mismo protocolo arrastrando entre ellos.',
      'Pulsa la nube, añade un resumen opcional y confirma con «Guardar revisión».',
      'Exporta el diagrama en YAML, SVG o PNG, o compártelo desde «Configuración» del proyecto.',
    ],
    templatesTitle: 'Empezar desde una plantilla',
    templatesHint: 'Las plantillas crean un proyecto privado tuyo con bloques de ejemplo; no usan tu biblioteca ni la de otras personas.',
    create: 'Crear',
  },
  en: {
    title: 'Getting started',
    intro: 'Create your first diagram in a few minutes. Start from a template or from scratch.',
    steps: [
      'Create a project with “New project” or from a template.',
      'Add blocks from the blocks panel with “+” or by dragging them onto the board.',
      'Connect an output port to an input port of the same protocol by dragging between them.',
      'Select the cloud icon, add an optional summary and confirm with “Save revision”.',
      'Export the diagram as YAML, SVG or PNG, or share it from the project “Settings”.',
    ],
    templatesTitle: 'Start from a template',
    templatesHint: 'Templates create a private project of yours with example blocks; they do not use your library or anyone else’s.',
    create: 'Create',
  },
}

export const editorHelp: Record<Language, { title: string; sections: HelpSection[] }> = {
  es: {
    title: 'Ayuda del editor',
    sections: [
      { id: 'blocks', heading: 'Bloques', items: [
        'Añade bloques desde el panel de bloques con «+» o arrastrándolos a la pizarra. Cada bloque guarda una copia de la versión de la biblioteca que usaste.',
        'Selecciona un bloque (clic, o Tab y Enter) para editar sus datos en «Propiedades». Con el teclado puedes moverlo con las flechas.',
        'Con el bloque seleccionado en el tablero, pulsa Ctrl+D o ⌘D para duplicarlo sin conexiones. También puedes usar «Duplicar bloque» en Propiedades.',
        'Suprimir o Retroceso (⌫ en Mac) elimina la conexión o el bloque seleccionado. Al borrar un bloque también se eliminan sus conexiones.',
      ] },
      { id: 'ports', heading: 'Puertos', items: [
        'Cada puerto tiene un protocolo (por ejemplo POWER, SPI o I2C) y una dirección: entrada (in), salida (out) o bidireccional.',
        'Un puerto puede limitar cuántas conexiones admite (maxConnections).',
      ] },
      { id: 'connections', heading: 'Conexiones', items: [
        'Arrastra desde un puerto de salida o bidireccional hasta uno de entrada o bidireccional.',
        'Los protocolos deben coincidir o un puerto debe admitir el protocolo principal del otro. En Propiedades o en la biblioteca, abre el puerto y añade protocolos compatibles (compatibleWith).',
        'En un puerto POWER indica la salida de la fuente (voltage: 3.3) o el rango de entrada (voltageRange: { min: 0.8, max: 3.6 }). Pulsa Aplicar voltaje y guarda. En el proyecto solo cambia esa instancia. Una salida puede heredar de otra alimentación del bloque mediante voltageFrom: vin.',
        'En Puertos, elige el nivel lógico de cada señal digital. En YAML usa un valor numérico en voltios, por ejemplo logicVoltage: 3.3. Usa logicVoltageFrom: vcc para seguir la alimentación del puerto vcc. Si ambos extremos están sin definir (? V), puedes conectarlos con advertencia. Si solo falta uno, defínelo antes de conectar. Si cambia la alimentación, ⚠ indica un problema y el cable se conserva.',
        'Si ambos puertos usan el mismo nivel lógico, basta con definirlo o heredarlo de POWER. Por ejemplo, dos I²C de 3.3 V se conectan sin indicar tolerancias ni pull-up en Sugar.',
        'Configuración eléctrica avanzada es opcional. Los límites declarados pueden revelar una incompatibilidad o justificar niveles diferentes. Selecciona el cable para consultar los márgenes. Sugar no simula corrientes ni tiempos de subida.',
        'Abre Voltajes para revisar errores y datos pendientes. Elige un extremo del cable y sigue el recorrido hasta la fuente. ↳ indica un valor heredado, ≠ indica niveles distintos, ↻ un ciclo y ⇄ fuentes contradictorias. Pulsa Abrir puerto para corregir el origen.',
        'Por defecto, ambos extremos deben tener el mismo nivel lógico. Para unir 1.8 V con 3.3 V, usa un conversor de nivel con un puerto de cada voltaje. Sugar compara los valores declarados y no comprueba la tolerancia eléctrica del componente.',
        'Selecciona una línea y arrastra sus puntos para cambiar el recorrido. Sin ratón, añade la conexión en el panel YAML.',
      ] },
      { id: 'yaml', heading: 'YAML', items: [
        'El panel YAML muestra el diagrama completo: name, nodes (bloques con su posición) y edges (conexiones). Pulsa «Aplicar YAML» para usar tus cambios.',
      ], example: 'edges:\n  - id: mcu-imu\n    source: mcu\n    sourcePort: spi\n    target: imu\n    targetPort: spi' },
      { id: 'save', heading: 'Guardar y revisiones', items: [
        'La flecha en la nube indica cambios pendientes. Pulsa la nube, añade un resumen opcional y confirma con «Guardar revisión». La marca de verificación indica que el proyecto está guardado.',
        'Si otra persona guardó mientras editabas, Sugar combina los cambios compatibles. Con «Sincronizar» los revisas antes de guardar. Si hay cambios incompatibles, «Resolver diferencias» muestra cada valor original, tuyo y del servidor para que elijas. No se guarda nada hasta que confirmes.',
        'En «Historial» puedes ver, comparar y restaurar revisiones anteriores.',
      ] },
      { id: 'share', heading: 'Publicar y compartir', items: [
        'Los proyectos nacen privados. En «Configuración» puedes hacerlo público, invitar colaboradores o crear un enlace privado de solo lectura sin caducidad por defecto. Puedes fijar una fecha y hora de caducidad para el enlace y el código embebido.',
      ] },
      { id: 'export', heading: 'Exportar e importar', items: [
        'Usa los botones YAML, SVG y PNG de la barra superior para descargar el diagrama.',
        'Desde la lista de proyectos, «Importar YAML» crea un proyecto nuevo a partir de un archivo exportado.',
      ] },
    ],
  },
  en: {
    title: 'Editor help',
    sections: [
      { id: 'blocks', heading: 'Blocks', items: [
        'Add blocks from the blocks panel with “+” or by dragging them onto the board. Each block keeps a copy of the library version you used.',
        'Select a block (click, or Tab and Enter) to edit it under “Properties”. With the keyboard you can move it with the arrow keys.',
        'With a block selected on the canvas, press Ctrl+D or ⌘D to duplicate it without connections. You can also choose “Duplicate block” in Properties.',
        'Delete or Backspace (⌫ on Mac) removes the selected connection or block. Removing a block also removes its connections.',
      ] },
      { id: 'ports', heading: 'Ports', items: [
        'Each port has a protocol (for example POWER, SPI or I2C) and a direction: input (in), output (out) or bidirectional.',
        'A port can limit how many connections it accepts (maxConnections).',
      ] },
      { id: 'connections', heading: 'Connections', items: [
        'Drag from an output or bidirectional port to an input or bidirectional port.',
        'Protocols must match or one port must allow the other’s main protocol. In Properties or the library, expand a port to add compatible protocols (compatibleWith).',
        'On POWER ports, set the output (voltage: 3.3) or input limits (voltageRange: { min: 0.8, max: 3.6 }). Click Apply voltage and save. Project edits affect only this instance. An output can inherit another supply on the block using voltageFrom: vin.',
        'In Ports, set the logic voltage for each digital signal. In YAML use a number in volts, for example logicVoltage: 3.3. Use logicVoltageFrom: vcc to follow the supply on vcc. Two unrated signals (? V) can connect with a warning. If only one is missing, set its level first. A warning (⚠) after changing a supply keeps the wire intact.',
        'For matching logic levels, set the voltage or inherit it from POWER. For example, two 3.3 V I²C ports connect without entering tolerances or pull-ups in Sugar.',
        'Advanced electrical settings are optional. Declared limits may reveal a mismatch or justify different levels. Select a wire to inspect margins. Sugar does not simulate current or rise times.',
        'Open Voltages to review errors and missing data. Choose an endpoint to trace its supply. ↳ marks an inherited value, ≠ a mismatch, ↻ a cycle and ⇄ conflicting supplies. Choose Open port to edit the source.',
        'By default, both ends need the same logic voltage. To connect 1.8 V to 3.3 V, use a level shifter with a port at each voltage. Sugar compares declared levels and does not verify component tolerances.',
        'Select a line and drag its handles to change its route. Without a mouse, add the connection in the YAML panel.',
      ] },
      { id: 'yaml', heading: 'YAML', items: [
        'The YAML panel shows the whole diagram: name, nodes (blocks with their position) and edges (connections). Press “Apply YAML” to use your changes.',
      ], example: 'edges:\n  - id: mcu-imu\n    source: mcu\n    sourcePort: spi\n    target: imu\n    targetPort: spi' },
      { id: 'save', heading: 'Saving and revisions', items: [
        'An arrow in the cloud means you have unsaved changes. Select the cloud, add an optional summary and confirm with “Save revision”. A check mark means your project is saved.',
        'If someone else saved while you were editing, Sugar combines compatible changes. Use “Sync” to review them before saving. If some changes are incompatible, “Resolve differences” shows the original value, your edit and the server value for each difference. Nothing is saved until you confirm.',
        'Under “History” you can view, compare and restore earlier revisions.',
      ] },
      { id: 'share', heading: 'Publishing and sharing', items: [
        'Projects start private. Under “Settings” you can make them public, invite collaborators or create a private read-only link with no expiration by default. You can set an expiration date and time for the link and embed code.',
      ] },
      { id: 'export', heading: 'Export and import', items: [
        'Use the YAML, SVG and PNG buttons in the top bar to download the diagram.',
        'From the project list, “Import YAML” creates a new project from an exported file.',
      ] },
    ],
  },
}
