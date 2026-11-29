package com.stackstudy.task.dto;

import com.stackstudy.task.TaskEnums.Status;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * Mover no quadro: coluna (status) de destino e a tarefa que fica logo abaixo.
 *
 * @param status coluna de destino (pode ser a mesma, para reordenar)
 * @param beforeTaskId tarefa da coluna de destino que fica logo depois; null = fim da coluna
 */
public record TaskMoveRequest(@NotNull Status status, UUID beforeTaskId) {}
