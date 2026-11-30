/**
 * Camada de IA (Fase 18). O resto do app só fala com {@link com.stackstudy.ai.AiService}; o
 * provedor (Gemini, Claude, Fake) é escolhido pelo {@link com.stackstudy.ai.AiRouter} a partir do
 * plano. Cota mensal com reserva atômica, teto global, consentimento e interruptores. Nunca grava
 * nem registra em log o material, o prompt ou a resposta: só metadados.
 */
package com.stackstudy.ai;
