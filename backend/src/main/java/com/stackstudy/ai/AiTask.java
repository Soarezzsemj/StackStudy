package com.stackstudy.ai;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Uma geração: tipo (custo), instruções da tarefa, esquema da saída e leitura do JSON já validado.
 * A Fase 19 acrescenta questionário, resumo de nota e plano de estudo como novas tarefas.
 *
 * @param <T> resultado entregue à feature
 */
public interface AiTask<T> {

  AiKind kind();

  /** O que fazer com o material (vai depois das regras de segurança de {@link AiPrompts}). */
  String instructions();

  AiSchema schema();

  /** Converte a resposta que já passou pelo esquema. Só texto puro: nada é executado. */
  T read(JsonNode valid);
}
