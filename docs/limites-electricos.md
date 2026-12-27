# Límites eléctricos en Sugar

Para conectar dos puertos I²C de 3,3 V en Sugar basta con indicar el nivel lógico en cada uno. Puedes usar `logicVoltage: 3.3` o `logicVoltageFrom: vcc` si el bloque tiene un puerto POWER con ese identificador y recibe 3,3 V.

```yaml
- id: i2c
  label: I²C
  direction: bidirectional
  protocol: I2C
  logicVoltage: 3.3
```

**Configuración eléctrica avanzada** es opcional. Si necesitas comprobar límites concretos, abre esa sección en **Propiedades → Puertos**, introduce los valores garantizados en voltios y pulsa **Aplicar límites**. Selecciona el cable para ver los márgenes por sentido. Los cambios en un proyecto afectan a la instancia. En la biblioteca, guarda una revisión para actualizar el bloque.

## Ejemplo de una salida y una entrada

Cada puerto pertenece a un bloque diferente. La salida es hipotética. Los datos de la entrada corresponden al [SN74AUP1G17, secciones 6.3 y 6.5](https://www.ti.com/lit/ds/symlink/sn74aup1g17.pdf) en las condiciones indicadas.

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
- id: a
  label: A
  protocol: GPIO
  direction: in
  logicVoltage: 3
  electrical:
    vtPlusMax: 2.29
    vtMinusMin: 0.88
    inputMin: 0
    inputMax: 3.6
    atVoltage: 3
    conditions: SN74AUP1G17, VCC de 3 V, −40 a 85 °C
```

La salida supera el umbral de subida por 0,41 V. El nivel bajo queda 0,68 V por debajo del umbral de bajada. La tensión máxima de salida queda 0,30 V por debajo del límite superior de operación.

## Cómo se evalúa una conexión

- Sin reglas eléctricas se conserva la comparación de niveles nominales. Una referencia a una alimentación desconectada sigue pendiente.
- En una entrada normal, incluidos los pines EN, el margen alto es `vohMin − vihMin`. El bajo es `vilMax − volMax`. En una entrada Schmitt usa `vtPlusMax` y `vtMinusMin` en lugar de VIH y VIL. Para un enlace bidireccional, Sugar repite la comprobación en sentido inverso.
- `outputMin` y `outputMax` delimitan la excursión de la salida. Se comparan con `inputMin` e `inputMax` de operación. Los valores opcionales `absoluteMin` y `absoluteMax` se revisan por separado. Un máximo absoluto nunca sustituye el límite recomendado.
- Un margen negativo indica un fallo. Cero significa que el valor está en el límite, sin reserva. Si faltan datos avanzados y los niveles coinciden, Sugar acepta la conexión por nivel nominal. Sigue señalando los límites explícitos incumplidos. Para conectar niveles diferentes hacen falta garantías suficientes.
- `atVoltage` limita la ficha al nivel lógico indicado, incluido el heredado de otro puerto. Si cambia el nivel, revisa la fila correspondiente de la ficha. Sugar no interpola. El campo `conditions` sirve para documentar carga, temperatura y origen. Es texto informativo.
- La comprobación es estática y depende de los datos introducidos. No verifica automáticamente las condiciones escritas, el funcionamiento sin alimentación, la corriente, el ruido ni los transitorios.

## Drenador abierto

Si quieres comprobar los márgenes del bus, en cada puerto bidireccional especifica `drive: openDrain`, los límites de entrada, VIH, VIL, `volMax` y `outputMin`. El alto procede de un pull-up ideal. En uno de los puertos declara `pullUp: 3.3` o `pullUpFrom: vcc`, donde `vcc` es el identificador de un puerto POWER del mismo bloque. No combines ambas propiedades. Omitir el pull-up en el diagrama no genera un aviso entre niveles iguales. La comprobación nominal no verifica el montaje físico. El modelo no calcula resistencias, fugas, capacitancia ni tiempo de subida.

Comprueba las condiciones de cada variante antes de introducir los valores. Por ejemplo, los umbrales del [INA219](https://www.ti.com/lit/ds/symlink/ina219.pdf) dependen de VS. Los umbrales EN del [TPS61023](https://www.ti.com/lit/ds/symlink/tps61023.pdf) tienen condiciones sobre VIN o VOUT.
