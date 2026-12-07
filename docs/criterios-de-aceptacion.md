# Criterios de aceptación oficiales

Texto literal del briefing de Kodarvia para Cooperativa Comuna, con su numeración original (recibido en la Fase 3.9).
La matriz de verificación está en `docs/modelo-de-datos.md`, sección 21.

CA-01. El formulario rechaza un nombre de organización repetido sin importar mayúsculas ni tildes y una fecha de último contacto futura.

CA-02. Una organización en Propuesta enviada con más de 15 días sin contacto aparece en «Sin contacto», y una en Consulta con más de 30.

CA-03. Las organizaciones en Finalizado o En pausa nunca aparecen en «Sin contacto».

CA-04. «Registrar contacto» guarda la fecha de hoy y saca a la organización de la lista sin abrir el formulario.

CA-05. Cambiar la etapa actualiza los contadores del panel sin recargar.

CA-06. Los filtros por etapa y tipo funcionan juntos con el buscador y muestran un estado vacío sin resultados.

CA-07. Archivar pide confirmación y la organización desaparece también del panel.

CA-08. Los datos siguen ahí al recargar y las pantallas del alcance se usan bien en un celular de 360 px de ancho.

CA-09. El caso de dominio «Propuesta comercial y cambios de estado» reproduce este resultado: Una propuesta rechazada no pasa directamente a aceptada mediante edición genérica. Una nueva revisión se vincula a la anterior y mantiene la decisión histórica.

CA-10. Un mismo id de comando con los mismos datos produce un solo efecto y devuelve el mismo resultado. Si cambian los datos, se rechaza sin escrituras.

CA-11. Una operación con revisión desactualizada o requisito inválido conserva íntegro el estado confirmado y muestra la condición que falló.

CA-12. Un fallo real del adaptador de guardado conserva el estado y el borrador. La migración válida preserva ids y una copia inválida no restaura parcialmente.

CA-13. Los registros confirmados conservan historial y valores aplicados. Una corrección autorizada crea un ajuste vinculado y no reescribe antecedentes.

CA-14. Los resúmenes y exportaciones previstos en alcance concilian con sus registros de origen y filtros. En indicadores, no se muestra 0% ni promedio 0 cuando no existen datos aplicables.

CA-15. Una propuesta no mueve recursos y su creador no puede aprobarla. Revisor y Auditor cumplen sus permisos de demo también invocando el motor sin pasar por botones.

CA-16. Repositorio en GitHub o proyecto en Lovable compartido con partners@kodarvia.com, con README completo (instrucciones para correrlo, cómo se preparan los datos sintéticos, cómo cambiar la clave del panel) y URL de previsualización funcionando.
