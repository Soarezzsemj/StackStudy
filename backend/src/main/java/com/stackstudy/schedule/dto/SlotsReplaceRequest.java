package com.stackstudy.schedule.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** Troca todos os horários da matéria (lista vazia apaga todos). */
public record SlotsReplaceRequest(
    @NotNull @Size(max = 6) List<@Valid @NotNull SlotGroupRequest> groups) {}
