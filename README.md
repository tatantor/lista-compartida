# Lista compartida

Lista de compras para usar entre varios teléfonos a la vez: tachar, agregar, editar, filtrar por marca y dividir la cuenta. Sin registro.

- **Compartir una lista:** usa el botón *Compartir*. El enlace incluye, después del `#`, la clave de esa lista. Quien tenga el enlace puede verla y modificarla. No lo publiques en este repositorio.
- **Crear otra lista:** abre la página con una clave nueva de 16 a 64 letras minúsculas y números después del `#`.
- **Sincronización:** los cambios viajan cifrados por servidores MQTT públicos y gratuitos (EMQX, HiveMQ, Mosquitto, Eclipse). Cada teléfono guarda una copia completa y funciona sin internet; al reconectar se fusionan los cambios. Esos servidores no ofrecen garantía de servicio.
- `inicio.bin` es el contenido inicial de la primera lista, cifrado.
