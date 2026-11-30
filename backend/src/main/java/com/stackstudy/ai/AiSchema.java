package com.stackstudy.ai;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Esquema da saída da IA (subconjunto pequeno de JSON Schema, sem biblioteca): objeto com campos
 * todos obrigatórios e sem campos extras, lista com mínimo e máximo, texto com tamanho e inteiro
 * com faixa. Serve para duas coisas: pedir ao provedor JSON nesse formato ({@link #toJsonSchema}) e
 * conferir a resposta ({@link #validate}); o que não bate é descartado.
 */
public sealed interface AiSchema {

  /** Problemas encontrados (vazio = válido). Só caminhos e regras; nunca o valor recebido. */
  default List<String> validate(JsonNode node) {
    List<String> errors = new ArrayList<>();
    check(node, "$", errors);
    return errors;
  }

  void check(JsonNode node, String path, List<String> errors);

  /** Formato que o Gemini aceita em {@code responseSchema} (OpenAPI 3, tipos em maiúsculas). */
  Map<String, Object> toJsonSchema();

  static ObjectSchema object(Map<String, AiSchema> properties) {
    return new ObjectSchema(properties);
  }

  static ArraySchema array(AiSchema items, int minItems, int maxItems) {
    return new ArraySchema(items, minItems, maxItems);
  }

  static StringSchema string(int minLength, int maxLength) {
    return new StringSchema(minLength, maxLength);
  }

  static IntegerSchema integer(int min, int max) {
    return new IntegerSchema(min, max);
  }

  /**
   * Lista tolerante: pede ao provedor itens no formato {@code items} (até {@code maxItems}), mas só
   * confere que veio uma lista. Cada item é conferido depois, um a um ({@link #validItem}), e o
   * inválido é descartado em vez de derrubar a resposta inteira (Fase 19).
   */
  static ItemsSchema items(AiSchema items, int maxItems) {
    return new ItemsSchema(items, maxItems);
  }

  record ItemsSchema(AiSchema items, int maxItems) implements AiSchema {

    /** Limite do que se lê de uma lista (o modelo às vezes manda mais do que o pedido). */
    public int readLimit() {
      return maxItems * 2;
    }

    public boolean validItem(JsonNode item) {
      return items.validate(item).isEmpty();
    }

    @Override
    public void check(JsonNode node, String path, List<String> errors) {
      if (node == null || !node.isArray()) {
        errors.add(path + ": expected array");
      }
    }

    @Override
    public Map<String, Object> toJsonSchema() {
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("type", "ARRAY");
      out.put("items", items.toJsonSchema());
      out.put("maxItems", maxItems);
      return out;
    }
  }

  /** Objeto: todos os campos obrigatórios, nenhum extra (a ordem do mapa é a da resposta). */
  record ObjectSchema(Map<String, AiSchema> properties) implements AiSchema {
    public ObjectSchema {
      properties = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(properties));
    }

    @Override
    public void check(JsonNode node, String path, List<String> errors) {
      if (node == null || !node.isObject()) {
        errors.add(path + ": expected object");
        return;
      }
      for (Map.Entry<String, AiSchema> p : properties.entrySet()) {
        JsonNode value = node.get(p.getKey());
        if (value == null || value.isNull()) {
          errors.add(path + "." + p.getKey() + ": required");
        } else {
          p.getValue().check(value, path + "." + p.getKey(), errors);
        }
      }
      for (Iterator<String> names = node.fieldNames(); names.hasNext(); ) {
        String name = names.next();
        if (!properties.containsKey(name)) {
          // Não ecoa o nome recebido (veio do modelo): só a regra.
          errors.add(path + ": unexpected property");
        }
      }
    }

    @Override
    public Map<String, Object> toJsonSchema() {
      Map<String, Object> props = new LinkedHashMap<>();
      properties.forEach((k, v) -> props.put(k, v.toJsonSchema()));
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("type", "OBJECT");
      out.put("properties", props);
      out.put("required", List.copyOf(properties.keySet()));
      out.put("propertyOrdering", List.copyOf(properties.keySet()));
      return out;
    }
  }

  record ArraySchema(AiSchema items, int minItems, int maxItems) implements AiSchema {
    @Override
    public void check(JsonNode node, String path, List<String> errors) {
      if (node == null || !node.isArray()) {
        errors.add(path + ": expected array");
        return;
      }
      if (node.size() < minItems || node.size() > maxItems) {
        errors.add(path + ": expected " + minItems + " to " + maxItems + " items");
      }
      for (int i = 0; i < node.size() && i < maxItems; i++) {
        items.check(node.get(i), path + "[" + i + "]", errors);
      }
    }

    @Override
    public Map<String, Object> toJsonSchema() {
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("type", "ARRAY");
      out.put("items", items.toJsonSchema());
      out.put("minItems", minItems);
      out.put("maxItems", maxItems);
      return out;
    }
  }

  record StringSchema(int minLength, int maxLength) implements AiSchema {
    @Override
    public void check(JsonNode node, String path, List<String> errors) {
      if (node == null || !node.isTextual()) {
        errors.add(path + ": expected string");
        return;
      }
      int length = node.asText().strip().length();
      if (length < minLength || length > maxLength) {
        errors.add(path + ": expected " + minLength + " to " + maxLength + " characters");
      }
    }

    @Override
    public Map<String, Object> toJsonSchema() {
      return Map.of("type", "STRING");
    }
  }

  record IntegerSchema(int min, int max) implements AiSchema {
    @Override
    public void check(JsonNode node, String path, List<String> errors) {
      if (node == null || !node.isIntegralNumber()) {
        errors.add(path + ": expected integer");
        return;
      }
      long value = node.asLong();
      if (value < min || value > max) {
        errors.add(path + ": expected " + min + " to " + max);
      }
    }

    @Override
    public Map<String, Object> toJsonSchema() {
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("type", "INTEGER");
      out.put("minimum", min);
      out.put("maximum", max);
      return out;
    }
  }
}
