---
title: "UART para el router OpenWRT Flint2"
pubDatetime: 2026-12-25T18:40:35-03:00
tags:
  - openwrt
  - embedded
  - electrónica
irony: true
ogBackground: media:UART_SOLDERING
description: "Cómo añadir UART a un router y hacerlo con estilo"
---

Intento automatizar al máximo tanto mi trabajo como mis pasatiempos. No me gusta perder el tiempo por una errata trivial o un fallo tonto cuando el cerebro se bloquea de repente y la vista se nubla tras horas dándole vueltas a algo lo bastante complejo. Así que me estoy montando un banco de pruebas para el testeo automático de firmwares y servicios — y de tal forma que las pruebas se ejecuten exactamente igual tanto en un dispositivo virtualizado (QEMU/KVM) como en uno real.

Para ello necesito controlar el router real (en mi caso, un Flint 2) por UART. Y, como era de esperar, no trae ningún conector UART externo...

![Módulo](media:UART_USB_MODULE)

Para empezar, elegí el módulo. Evidentemente, su uso tiene que ser lo más sencillo y fiable posible. La conexión con la estación de trabajo va por USB, así que lo más cómodo es conectar el router con un cable USB normal y corriente. Por lo tanto, cojo un módulo USB-UART basado en CP2102. Ya lo he probado a 921600 baudios y funciona de forma estable, así que como UART para el router cumple de sobra.

![Soldadura](media:UART_SOLDERING)

Quiero que el router siga siendo desmontable, es decir, que el módulo se pueda desconectar fácilmente de la placa. Por eso soldé un conector de 3 pines en la placa y, al propio módulo, un cable de 3 hilos con el conector hembra correspondiente. De tres hilos porque la alimentación va por separado y la referencia común es únicamente la masa.

![Instalación](media:UART_INSTALL)

Fijé el módulo junto a la pared de la carcasa, donde hay espacio libre suficiente, y recorté con cuidado una abertura para el puerto USB-C.

![Puerto USB magnético](media:UART_MAGNETIC_PORT)

No me hace ninguna gracia cuando los cables acaban arrancando los delicados conectores USB, así que en el puerto USB-C del módulo puse un adaptador magnético. Ya he comprobado varias veces lo acertado de esa decisión ;-)

![Funciona](media:UART_IT_WORKS)

Como era previsible, todo arrancó a la primera y funciona de maravilla. Se puede interrumpir U-Boot, analizar el arranque del kernel e iniciar sesión en el router. En resumen, hace todo lo que necesito.
